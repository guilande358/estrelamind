import { Window } from 'happy-dom';
import { beforeEach, afterEach, describe, expect, mock, test } from 'bun:test';

const dom = new Window({ url: 'http://localhost:8080' });
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node', 'MutationObserver']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: key === 'window' ? dom : (dom as any)[key] });
}
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(dom, 'isSecureContext', { configurable: true, value: true });
mock.module('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'pt-BR' } }) }));
mock.module('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'test-only' } } }) } } }));
const { renderHook, act, cleanup } = await import('@testing-library/react');
const { useSpeechRecognition } = await import('../src/hooks/useSpeechRecognition');
const { useSpeechSynthesis } = await import('../src/hooks/useSpeechSynthesis');
const { useCloudTTS } = await import('../src/hooks/useCloudTTS');
const { getPreferredSpeechLanguage, EXPLICIT_SPEECH_LANGUAGE_KEY } = await import('../src/lib/speechLanguage');
const { scheduleVoiceSilence, VOICE_CAPTURE_SILENCE_MS } = await import('../src/lib/voiceSilence');
const { acquireMicrophone, stopStream, canUseMicrophone } = await import('../src/lib/audioStreams');
const { wrapPcmAsWav, hasWaveHeader } = await import('../supabase/functions/_shared/audio');

const stream = () => {
  const stopA = mock(() => {}), stopB = mock(() => {});
  return { value: { getTracks: () => [{ stop: stopA }, { stop: stopB }] } as unknown as MediaStream, stopA, stopB };
};
class Recognition {
  static latest: Recognition;
  onresult: any; onerror: any; onend: any; onabort: any;
  start = mock(() => {}); abort = mock(() => {}); stop = mock(() => {});
  constructor() { Recognition.latest = this; }
}
class Utterance {
  onend: any; onerror: any;
  constructor(public text: string) {}
}
let synth: any;
beforeEach(() => {
  dom.localStorage.clear();
  Object.defineProperty(dom, 'isSecureContext', { configurable: true, value: true });
  Object.defineProperty(dom.navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: mock(async () => stream().value) } });
  (dom as any).SpeechRecognition = Recognition;
  synth = { getVoices: () => [], addEventListener: () => {}, removeEventListener: () => {}, cancel: mock(() => {}), speak: mock(() => {}), resume: () => {}, speaking: false };
  (dom as any).speechSynthesis = synth;
  (globalThis as any).SpeechSynthesisUtterance = Utterance;
});
afterEach(() => { cleanup(); });

describe('microphone ownership', () => {
  test('stops all tracks and clears the matching global reference', () => {
    const s = stream(); (dom as any).localStream = s.value;
    stopStream(s.value);
    expect(s.stopA).toHaveBeenCalledTimes(1); expect(s.stopB).toHaveBeenCalledTimes(1);
    expect((dom as any).localStream).toBeNull();
  });
  test('old cleanup cannot clear a newer stream', () => {
    const old = stream(), next = stream(); (dom as any).localStream = next.value;
    stopStream(old.value);
    expect((dom as any).localStream).toBe(next.value); expect(next.stopA).not.toHaveBeenCalled();
  });
  test('closing during permission releases the late stream', async () => {
    const s = stream(); let resolve: (s: MediaStream) => void = () => {};
    (dom.navigator.mediaDevices as any).getUserMedia = () => new Promise<MediaStream>(r => { resolve = r; });
    const controller = new AbortController(); const result = acquireMicrophone(controller.signal);
    controller.abort(); expect(await result).toBeNull();
    resolve(s.value); await Promise.resolve();
    expect(s.stopA).toHaveBeenCalledTimes(1); expect(s.stopB).toHaveBeenCalledTimes(1);
  });
  test('insecure WebView never requests the microphone', async () => {
    Object.defineProperty(dom, 'isSecureContext', { configurable: true, value: false });
    expect(canUseMicrophone()).toBe(false); expect(await acquireMicrophone()).toBeNull();
    expect(dom.navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });
});

describe('recognition lifecycle', () => {
  test('defaults speech recognition to Portuguese when the device language was only auto-detected', () => {
    dom.localStorage.setItem('mindflow_language', 'en-US');
    expect(getPreferredSpeechLanguage()).toBe('pt-BR');
  });
  test('respects a language explicitly selected in the app', () => {
    dom.localStorage.setItem(EXPLICIT_SPEECH_LANGUAGE_KEY, 'fr-FR');
    expect(getPreferredSpeechLanguage()).toBe('fr-FR');
  });
  test('starts browser recognition in the configured speech language', () => {
    dom.localStorage.setItem(EXPLICIT_SPEECH_LANGUAGE_KEY, 'en-US');
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => { result.current.start(); });
    expect(Recognition.latest.lang).toBe('en-US');
  });
  test('does not open a second media stream for speech recognition', () => {
    const getUserMedia = dom.navigator.mediaDevices.getUserMedia;
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => { result.current.start(); });
    expect(getUserMedia).not.toHaveBeenCalled();
  });
  for (const event of ['onend', 'onerror', 'onabort']) {
    test(`${event} releases the recognizer and resets listening`, () => {
      const ended = mock(() => {}); const { result } = renderHook(() => useSpeechRecognition(ended));
      act(() => { result.current.start(); }); expect(result.current.isListening).toBe(true);
      const rec = Recognition.latest; act(() => { rec[event as keyof Recognition]?.({ error: 'aborted' }); });
      expect(result.current.isListening).toBe(false); expect(rec.abort).toHaveBeenCalled(); expect(ended).toHaveBeenCalledTimes(1);
    });
  }
  test('a thrown start cannot leave listening active', () => {
    class Broken extends Recognition { start = mock(() => { throw new Error('WebView service unavailable'); }); }
    (dom as any).SpeechRecognition = Broken;
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => { expect(result.current.start()).toBe(false); });
    expect(result.current.isListening).toBe(false); expect(result.current.error).toBe('start-failed');
    expect(Recognition.latest.abort).toHaveBeenCalled();
  });
  test('a late end from an older session does not stop a newer one', () => {
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => { result.current.start(); }); const lateEnd = Recognition.latest.onend;
    act(() => { result.current.start(); lateEnd(); }); expect(result.current.isListening).toBe(true);
  });
});

describe('synthesis lifecycle', () => {
  test('cancelling settles speech and removes delayed playback', async () => {
    const { result } = renderHook(() => useSpeechSynthesis()); let completion: Promise<boolean> = Promise.resolve(true);
    act(() => { completion = result.current.speak('Olá'); result.current.stop(); });
    expect(await completion).toBe(false); expect(result.current.isSpeaking).toBe(false);
    await new Promise(r => setTimeout(r, 160)); expect(synth.speak).not.toHaveBeenCalled();
  });
  test('synthesis errors settle false rather than reporting successful speech', async () => {
    const { result } = renderHook(() => useSpeechSynthesis()); let completion: Promise<boolean> = Promise.resolve(true);
    act(() => { completion = result.current.speak('Olá'); });
    await act(async () => { await new Promise(r => setTimeout(r, 160)); });
    const u = synth.speak.mock.calls[0][0]; act(() => { u.onerror(); });
    expect(await completion).toBe(false); expect(result.current.isSpeaking).toBe(false);
  });
  test('cloud TTS cancellation settles while its request is pending', async () => {
    const originalFetch = globalThis.fetch; let signal: AbortSignal | undefined;
    globalThis.fetch = mock((_input: any, init: any) => { signal = init.signal; return new Promise<Response>(() => {}); }) as any;
    try {
      const { result } = renderHook(() => useCloudTTS()); let completion: Promise<boolean> = Promise.resolve(true);
      await act(async () => { completion = result.current.speak('Olá'); await Promise.resolve(); });
      act(() => { result.current.stop(); });
      expect(await completion).toBe(false); expect(signal?.aborted).toBe(true);
      expect(result.current.isSpeaking).toBe(false); expect(result.current.isLoading).toBe(false);
    } finally { globalThis.fetch = originalFetch; }
  });
});

describe('Offload silence completion', () => {
  test('uses the expected natural pause before automatic submission', () => {
    expect(VOICE_CAPTURE_SILENCE_MS).toBe(1800);
  });
  test('completes after silence and can be cancelled by continued speech', async () => {
    let completed = false;
    let cancel = scheduleVoiceSilence(() => { completed = true; }, 25);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(completed).toBe(true);

    completed = false;
    cancel = scheduleVoiceSilence(() => { completed = true; }, 25);
    cancel();
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(completed).toBe(false);
  });
});

describe('cloud audio compatibility', () => {
  test('wraps mono 24 kHz PCM in a valid WAV header for WebViews', () => {
    const wav = wrapPcmAsWav(new Uint8Array([1, 2, 3, 4]));
    const view = new DataView(wav.buffer);
    expect(hasWaveHeader(wav)).toBe(true);
    expect(wav.length).toBe(48);
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(40, true)).toBe(4);
  });
  test('trims an incomplete final PCM sample before writing WAV sizes', () => {
    const wav = wrapPcmAsWav(new Uint8Array([10, 11, 12]));
    expect(wav.length).toBe(46);
    expect(new DataView(wav.buffer).getUint32(40, true)).toBe(2);
  });
});
