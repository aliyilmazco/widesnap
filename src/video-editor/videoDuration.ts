export const VIDEO_DURATION_PROBE_TIMEOUT_MS = 5_000;

export async function resolveFiniteVideoDuration(
  video: HTMLVideoElement,
  signal?: AbortSignal,
): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  if (video.duration !== Number.POSITIVE_INFINITY) {
    throw new Error("The video duration is unavailable.");
  }

  const restoreTime = Number.isFinite(video.currentTime) ? Math.max(0, video.currentTime) : 0;
  await seekVideo(video, Number.MAX_SAFE_INTEGER, signal);

  const duration = video.duration;
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("The video duration is unavailable.");
  }

  await seekVideo(video, Math.min(restoreTime, duration), signal);
  return duration;
}

function seekVideo(
  video: HTMLVideoElement,
  time: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError());
  if (Math.abs(video.currentTime - time) < 0.01) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let timeout = 0;
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("The video duration is unavailable."));
    };
    const onAbort = () => {
      cleanup();
      reject(createAbortError());
    };
    const onTimeout = () => {
      cleanup();
      reject(new Error("The video duration is unavailable."));
    };

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    timeout = window.setTimeout(onTimeout, VIDEO_DURATION_PROBE_TIMEOUT_MS);
    try {
      video.currentTime = time;
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

function createAbortError(): DOMException {
  return new DOMException("Video duration resolution was cancelled.", "AbortError");
}
