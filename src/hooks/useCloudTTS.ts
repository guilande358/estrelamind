import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getAudioPlaybackContext, unlockAudioPlayback } from "@/lib/audioPlayback";
import { detectLang, LANG_TAGS } from "@/lib/detectLang";
import { getPreferredSpeechLanguage } from "@/lib/speechLanguage";

interface UseCloudTTSReturn {
  speak: (text: string) => Promise<boolean>;
  isSpeaking: boolean;
  isLoading: boolean;
  stop: () => void;
}

export const useCloudTTS = (): UseCloudTTSReturn => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const cleanupRef = useRef<((ok: boolean) => void) | null>(null);
  const generationRef = useRef(0);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);

  const stop = useCallback(() => {
    generationRef.current += 1;
    cleanupRef.current?.(false);
    cleanupRef.current = null;
    setIsSpeaking(false);
    setIsLoading(false);
  }, []);

  const speak = useCallback((text: string): Promise<boolean> => {
    stop();
    if (!text.trim()) return Promise.resolve(false);

    const generation = generationRef.current;
    const controller = new AbortController();
    let source: AudioBufferSourceNode | null = null;
    let settled = false;
    let resolveDone: (ok: boolean) => void = () => {};
    const done = new Promise<boolean>((resolve) => {
      resolveDone = resolve;
    });
    const current = () => generation === generationRef.current && !settled;
    const cleanup = (ok: boolean) => {
      if (settled) return;
      settled = true;
      controller.abort();

      if (source) {
        source.onended = null;
        try {
          source.stop();
        } catch {
          // A source that already ended cannot be stopped again.
        }
        try {
          source.disconnect();
        } catch {
          // Releasing an already-disconnected source is harmless.
        }
      }

      if (sourceRef.current === source) sourceRef.current = null;
      source = null;
      if (cleanupRef.current === cleanup) {
        cleanupRef.current = null;
        setIsSpeaking(false);
        setIsLoading(false);
      }
      resolveDone(ok);
    };

    cleanupRef.current = cleanup;
    setIsLoading(true);

    const run = async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!current()) return;
        const token = sessionData.session?.access_token;
        if (!token) throw new Error("An authenticated session is required for voice playback.");

        const preferredLanguage = getPreferredSpeechLanguage();
        const fallbackLanguage = preferredLanguage.split("-")[0];
        const language = LANG_TAGS[detectLang(text, fallbackLanguage)] || preferredLanguage;
        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lovable-tts`, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text, language }),
        });
        if (!current()) return;
        if (!response.ok) throw new Error(`Cloud speech request failed (${response.status}).`);

        const audio = await response.blob();
        if (!current()) return;
        if (!audio.size) throw new Error("Cloud speech returned empty audio.");

        const context = getAudioPlaybackContext();
        if (!context) throw new Error("Web Audio playback is unavailable.");
        if (!(await unlockAudioPlayback()) || !current()) {
          if (current()) throw new Error("Audio playback is not unlocked.");
          return;
        }

        const decoded = await context.decodeAudioData(await audio.arrayBuffer());
        if (!current()) return;

        source = context.createBufferSource();
        source.buffer = decoded;
        source.connect(context.destination);
        source.onended = () => cleanup(true);
        sourceRef.current = source;
        setIsLoading(false);
        setIsSpeaking(true);
        source.start();
      } catch (error) {
        if (current()) {
          console.warn("Lovable cloud TTS unavailable:", error);
          cleanup(false);
        }
      }
    };

    void run();
    return done;
  }, [stop]);

  useEffect(() => {
    const interrupt = () => {
      if (document.visibilityState === "hidden") stop();
    };
    document.addEventListener("visibilitychange", interrupt);
    return () => {
      document.removeEventListener("visibilitychange", interrupt);
      stop();
    };
  }, [stop]);

  return { speak, isSpeaking, isLoading, stop };
};