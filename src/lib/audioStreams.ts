/** Microphone ownership and cancellation helpers for browsers and Capacitor WebViews. */
declare global {
  interface Window { localStream?: MediaStream | null; }
}

export const canUseMicrophone = (): boolean =>
  typeof window !== 'undefined' && window.isSecureContext === true &&
  typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';

export const stopStream = (stream?: MediaStream | null) => {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try { track.stop(); } catch { /* Continue releasing the other tracks. */ }
  }
  if (typeof window !== 'undefined' && window.localStream === stream) window.localStream = null;
};

export const releaseGlobalStream = () => {
  if (typeof window === 'undefined') return;
  const stream = window.localStream;
  window.localStream = null;
  stopStream(stream);
};

/** A cancelled permission request may still resolve: release that late stream immediately. */
export const acquireMicrophone = async (signal?: AbortSignal): Promise<MediaStream | null> => {
  if (!canUseMicrophone() || signal?.aborted) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelled = false;
  let cancel = () => {};
  const cancellation = new Promise<null>((resolve) => {
    cancel = () => { cancelled = true; resolve(null); };
    signal?.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(cancel, 20000);
  });
  try {
    const request = navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      if (cancelled || signal?.aborted) { stopStream(stream); return null; }
      window.localStream = stream;
      return stream;
    });
    return await Promise.race([request, cancellation]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
};
