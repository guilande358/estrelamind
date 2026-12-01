import { useState, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/integrations/supabase/client';
import { detectLang, LANG_TAGS } from '@/lib/detectLang';

interface UseElevenLabsReturn {
  speak: (text: string) => Promise<boolean>;
  isSpeaking: boolean;
  isLoading: boolean;
  stop: () => void;
}

export const useElevenLabs = (): UseElevenLabsReturn => {
  const { i18n } = useTranslation();
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const cleanupRef = useRef<((ok: boolean) => void) | null>(null);
  const generationRef = useRef(0);

  const stop = useCallback(() => {
    generationRef.current += 1;
    cleanupRef.current?.(false);
    cleanupRef.current = null;
    setIsSpeaking(false);
    setIsLoading(false);
  }, []);

  const speak = useCallback(async (text: string): Promise<boolean> => {
    stop();
    if (!text.trim()) return false;
    const generation = generationRef.current;
    const controller = new AbortController();
    let audio: HTMLAudioElement | null = null;
    let url: string | null = null;
    let settled = false;
    let resolveDone: (ok: boolean) => void = () => {};
    const done = new Promise<boolean>((resolve) => { resolveDone = resolve; });
    const current = () => generation === generationRef.current && !settled;
    const cleanup = (ok: boolean) => {
      if (settled) return;
      settled = true;
      controller.abort();
      clearTimeout(timeout);
      if (audio) {
        audio.onplay = null;
        audio.onended = null;
        audio.onerror = null;
        audio.onabort = null;
        try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch { /* Release URL below. */ }
        audio = null;
      }
      if (url) { URL.revokeObjectURL(url); url = null; }
      if (cleanupRef.current === cleanup) {
        cleanupRef.current = null;
        setIsSpeaking(false);
        setIsLoading(false);
      }
      resolveDone(ok);
    };
    const timeout = setTimeout(() => cleanup(false), 120000);
    cleanupRef.current = cleanup;
    setIsLoading(true);
    // Race the entire pipeline with cancellation, not only the fetch or playback.
    const run = async () => {
      try {
        const { data: s } = await supabase.auth.getSession();
        if (!current()) return;
        const token = s.session?.access_token;
        if (!token) throw new Error('no session');
        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/elevenlabs-tts`, {
          method: 'POST', signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text, language: LANG_TAGS[detectLang(text, (i18n.language || 'pt').split(/[-_]/)[0])] || 'pt-BR' }),
        });
        if (!current()) return;
        if (!response.ok) throw new Error(`TTS failed ${response.status}`);
        const blob = await response.blob();
        if (!current()) return;
        if (!blob.size) throw new Error('empty audio');
        url = URL.createObjectURL(blob);
        audio = new Audio(url);
        audio.onplay = () => { if (current()) { setIsSpeaking(true); setIsLoading(false); } };
        audio.onended = () => cleanup(true);
        audio.onerror = () => cleanup(false);
        audio.onabort = () => cleanup(false);
        await audio.play();
        await done;
      } catch (e) {
        if (current()) console.warn('ElevenLabs TTS unavailable:', e);
      } finally { cleanup(false); }
    };
    void run();
    return done;
  }, [i18n.language, stop]);

  useEffect(() => {
    const interrupt = () => { if (document.visibilityState === 'hidden') stop(); };
    document.addEventListener('visibilitychange', interrupt);
    return () => { document.removeEventListener('visibilitychange', interrupt); stop(); };
  }, [stop]);
  return { speak, isSpeaking, isLoading, stop };
};
