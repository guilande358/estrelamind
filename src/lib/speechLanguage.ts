import type { SupportedLanguage } from "@/i18n";

export const EXPLICIT_SPEECH_LANGUAGE_KEY = "mindflow_language_explicit";
export const DEFAULT_SPEECH_LANGUAGE: SupportedLanguage = "pt-BR";
const SPEECH_LANGUAGES: readonly SupportedLanguage[] = ["pt-BR", "en-US", "fr-FR", "es-ES"];

export const resolveSpeechLanguage = (preference: string | null | undefined): SupportedLanguage => {
  if (preference && (SPEECH_LANGUAGES as readonly string[]).includes(preference)) {
    return preference as SupportedLanguage;
  }
  return DEFAULT_SPEECH_LANGUAGE;
};

export const getPreferredSpeechLanguage = (): SupportedLanguage => {
  if (typeof window === "undefined") return DEFAULT_SPEECH_LANGUAGE;
  try {
    return resolveSpeechLanguage(window.localStorage.getItem(EXPLICIT_SPEECH_LANGUAGE_KEY));
  } catch {
    return DEFAULT_SPEECH_LANGUAGE;
  }
};