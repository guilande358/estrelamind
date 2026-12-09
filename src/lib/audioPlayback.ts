let playbackContext: AudioContext | null = null;

type WindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export const getAudioPlaybackContext = (): AudioContext | null => {
  if (typeof window === "undefined") return null;

  const browserWindow = window as WindowWithWebkitAudio;
  const AudioContextConstructor = window.AudioContext || browserWindow.webkitAudioContext;
  if (!AudioContextConstructor) return null;

  if (!playbackContext || playbackContext.state === "closed") {
    playbackContext = new AudioContextConstructor();
  }

  return playbackContext;
};

export const unlockAudioPlayback = async (): Promise<boolean> => {
  const context = getAudioPlaybackContext();
  if (!context) return false;

  try {
    if (context.state !== "running") await context.resume();
    return context.state === "running";
  } catch {
    return false;
  }
};