import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { detectLang, LANG_TAGS } from '@/lib/detectLang';

interface SpeechSynthesisHook {
  /** Resolves true when the text finished playing, false when it could not play. */
  speak: (text: string) => Promise<boolean>;
  stop: () => void;
  isSpeaking: boolean;
  isSupported: boolean;
}

// Known female voice names (any language), matched case-insensitively.
const FEMALE_NAMES = [
  'luciana', 'francisca', 'maria', 'joana', 'helena', 'camila', 'letícia', 'leticia',
  'fernanda', 'milena', 'carmit', 'paulina', 'ailís', 'amelie', 'amélie', 'anna',
  'karen', 'moira', 'tessa', 'samantha', 'victoria', 'zira', 'elsa', 'eva', 'female',
];
const MALE_HINTS = ['male', 'homem', 'daniel', 'ricardo', 'jorge', 'thomas', 'diego', 'alex', 'fred', 'rishi'];

/** Splits text into short chunks so long replies never get cut off mid-way. */
const splitChunks = (text: string, max = 180): string[] => {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?…;:])\s+/);
  const chunks: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if (!s) continue;
    if ((cur ? cur + ' ' + s : s).length <= max) {
      cur = cur ? cur + ' ' + s : s;
      continue;
    }
    if (cur) chunks.push(cur);
    if (s.length <= max) {
      cur = s;
      continue;
    }
    // Very long sentence: split by words
    let piece = '';
    for (const w of s.split(' ')) {
      if ((piece ? piece + ' ' + w : w).length <= max) {
        piece = piece ? piece + ' ' + w : w;
      } else {
        if (piece) chunks.push(piece);
        piece = w;
      }
    }
    cur = piece;
  }
  if (cur) chunks.push(cur);
  return chunks.filter(Boolean);
};

export const useSpeechSynthesis = (): SpeechSynthesisHook => {
  const { i18n } = useTranslation();
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const finishRef = useRef<((ok: boolean) => void) | null>(null);
  const cancelledRef = useRef(false);
  const generationRef = useRef(0);
  const delayRef = useRef<number | null>(null);
  const watchdogRef = useRef<number | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const keepAliveRef = useRef<number | null>(null);

  const isSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  // Chrome sometimes needs voices loaded before they can be selected.
  useEffect(() => {
    if (!isSupported) return;
    const load = () => {
      try {
        const v = window.speechSynthesis.getVoices();
        if (v.length) setVoices(v);
      } catch { /* Some WebViews expose an unavailable synthesis service. */ }
    };
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    const t = window.setTimeout(load, 500);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', load);
      window.clearTimeout(t);
    };
  }, [isSupported]);

  const pickVoice = useCallback((base: string): SpeechSynthesisVoice | undefined => {
    if (!voices.length) return undefined;
    // Only voices of the spoken language — a foreign voice reading it causes a strong accent.
    const inLang = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(base));
    if (!inLang.length) return undefined;
    const prefer = base === 'pt' ? ['pt-br', 'pt-pt', 'pt-mz'] : [];
    const pool = [...inLang].sort((a, b) => {
      const ia = prefer.indexOf(a.lang.toLowerCase().replace('_', '-'));
      const ib = prefer.indexOf(b.lang.toLowerCase().replace('_', '-'));
      const sa = (a.localService ? 0 : -1) + (ia === -1 ? 9 : ia);
      const sb = (b.localService ? 0 : -1) + (ib === -1 ? 9 : ib);
      return sa - sb;
    });
    const female = pool.find((v) => {
      const n = v.name.toLowerCase();
      return FEMALE_NAMES.some((f) => n.includes(f)) && !MALE_HINTS.some((m) => n.includes(m));
    });
    if (female) return female;
    const notMale = pool.find(
      (v) => !MALE_HINTS.some((m) => v.name.toLowerCase().includes(m)) && v.name.toLowerCase() !== 'male'
    );
    return notMale || pool[0];
  }, [voices]);

  const clearKeepAlive = () => {
    if (keepAliveRef.current !== null) {
      window.clearInterval(keepAliveRef.current);
      keepAliveRef.current = null;
    }
  };

  const finish = useCallback((ok: boolean) => {
    const f = finishRef.current;
    finishRef.current = null;
    clearKeepAlive();
    if (delayRef.current !== null) window.clearTimeout(delayRef.current);
    if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current);
    delayRef.current = null;
    watchdogRef.current = null;
    if (utteranceRef.current) {
      utteranceRef.current.onend = null;
      utteranceRef.current.onerror = null;
      utteranceRef.current = null;
    }
    setIsSpeaking(false);
    f?.(ok);
  }, []);

  const stop = useCallback(() => {
    cancelledRef.current = true;
    generationRef.current += 1;
    try { if (isSupported) window.speechSynthesis.cancel(); }
    catch { /* Reset state even if the native service throws. */ }
    finally { finish(false); }
  }, [isSupported, finish]);

  // Chrome bug: long speech gets paused after ~15s — a periodic resume keeps it alive.
  const startKeepAlive = () => {
    clearKeepAlive();
    keepAliveRef.current = window.setInterval(() => {
      try { if (window.speechSynthesis.speaking) window.speechSynthesis.resume(); } catch { finish(false); }
    }, 5000);
  };

  const speak = useCallback(
    (text: string): Promise<boolean> => {
      if (!isSupported || !text.trim()) return Promise.resolve(false);
      stop();
      cancelledRef.current = false;
      const generation = generationRef.current;

      const chunks = splitChunks(text);
      const uiBase = (i18n.language || 'pt').toLowerCase().split(/[-_]/)[0];
      const base = detectLang(text, LANG_TAGS[uiBase] ? uiBase : 'pt');
      const voice = pickVoice(base);
      const langTag = voice?.lang || LANG_TAGS[base] || 'pt-BR';

      return new Promise<boolean>((resolve) => {
        finishRef.current = resolve;
        setIsSpeaking(true);
        startKeepAlive();
        let i = 0;
        const speakNext = () => {
          if (generation !== generationRef.current || cancelledRef.current || !finishRef.current) return;
          if (i >= chunks.length) {
            finish(true);
            return;
          }
          try {
            const u = new SpeechSynthesisUtterance(chunks[i++]);
            utteranceRef.current = u;
            u.lang = langTag;
            if (voice) u.voice = voice;
            u.rate = 1;
            u.onend = () => {
              if (generation !== generationRef.current) return;
              if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current);
              u.onend = null;
              u.onerror = null;
              speakNext();
            };
            u.onerror = () => { if (generation === generationRef.current) stop(); };
            watchdogRef.current = window.setTimeout(() => {
              if (generation === generationRef.current) stop();
            }, 45000);
            window.speechSynthesis.speak(u);
          } catch { if (generation === generationRef.current) stop(); }
        };
        // Chrome drops the first utterance if spoken right after cancel()
        delayRef.current = window.setTimeout(speakNext, 120);
      });
    },
    [isSupported, stop, pickVoice, i18n.language, finish]
  );

  useEffect(() => {
    const interrupt = () => { if (document.visibilityState === 'hidden') stop(); };
    document.addEventListener('visibilitychange', interrupt);
    return () => { document.removeEventListener('visibilitychange', interrupt); stop(); };
  }, [stop]);

  return { speak, stop, isSpeaking, isSupported };
};
