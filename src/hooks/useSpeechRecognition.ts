import { useState, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { canUseMicrophone } from '@/lib/audioStreams';

interface SpeechRecognitionHook {
  transcript: string;
  interimTranscript: string;
  isListening: boolean;
  isSupported: boolean;
  error: string | null;
  start: () => boolean;
  stop: () => void;
  reset: () => void;
}

const langMap: Record<string, string> = {
  'pt-BR': 'pt-BR',
  'en-US': 'en-US',
  'fr-FR': 'fr-FR',
  'es-ES': 'es-ES',
};

const getRecognitionCtor = (): any =>
  typeof window !== 'undefined'
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null
    : null;

export const useSpeechRecognition = (onSessionEnd?: (error?: string) => void): SpeechRecognitionHook => {
  const { i18n } = useTranslation();
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef(onSessionEnd);
  endRef.current = onSessionEnd;
  const recognitionRef = useRef<any>(null);

  const SpeechRecognition = getRecognitionCtor();
  const isSupported = !!SpeechRecognition && canUseMicrophone();

  /** Detaches handlers and stops/aborts the recognizer, always resetting state. */
  const teardown = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.onabort = null;
      try { rec.abort?.(); } catch { /* ignore */ }
      try { rec.stop?.(); } catch { /* ignore */ }
    }
    setIsListening(false);
  }, []);

  const stop = useCallback(() => {
    teardown();
  }, [teardown]);

  const start = useCallback(() => {
    teardown();
    setError(null);
    if (!SpeechRecognition || !canUseMicrophone()) {
      setError("unsupported");
      endRef.current?.();
      return false;
    }

    let recognition: any;
    try {
      recognition = new SpeechRecognition();
      recognition.lang = langMap[i18n.language] || 'pt-BR';
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (event: any) => {
        if (recognitionRef.current !== recognition) return;
        let final = '';
        let interim = '';
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) final += result[0].transcript;
          else interim += result[0].transcript;
        }
        setTranscript(final);
        setInterimTranscript(interim);
      };

      const finishSession = (error?: string) => {
        if (recognitionRef.current !== recognition) return;
        teardown();
        endRef.current?.(error);
      };
      recognition.onerror = (event: any) => {
        if (recognitionRef.current !== recognition) return;
        if (event?.error !== 'no-speech') setError(event?.error || 'audio-error');
        if (event?.error !== 'aborted' && event?.error !== 'no-speech') {
          console.error('Speech recognition error:', event?.error);
        }
        finishSession(event?.error || "audio-error");
      };
      recognition.onend = () => finishSession();
      recognition.onabort = () => finishSession("aborted");

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(recognitionRef.current === recognition);
      return recognitionRef.current === recognition;
    } catch (e) {
      console.error('Speech recognition failed to start:', e);
      teardown();
      setError("start-failed");
      endRef.current?.();
      return false;
    }
  }, [SpeechRecognition, i18n.language, teardown]);

  const reset = useCallback(() => {
    setTranscript('');
    setInterimTranscript('');
  }, []);

  useEffect(() => {
    const interrupt = () => {
      if (recognitionRef.current && document.visibilityState === 'hidden') {
        teardown();
        endRef.current?.();
      }
    };
    document.addEventListener('visibilitychange', interrupt);
    return () => { document.removeEventListener('visibilitychange', interrupt); teardown(); };
  }, [teardown]);

  return { transcript, interimTranscript, isListening, isSupported, error, start, stop, reset };
};
