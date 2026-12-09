export const VOICE_CAPTURE_SILENCE_MS = 1800;

export const scheduleVoiceSilence = (
  onSilence: () => void,
  delayMs = VOICE_CAPTURE_SILENCE_MS,
): (() => void) => {
  const timer = globalThis.setTimeout(onSilence, delayMs);
  return () => globalThis.clearTimeout(timer);
};