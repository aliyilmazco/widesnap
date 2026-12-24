import { getPreferredVideoMimeType } from "@/shared/videoCapture";
import { resolveFiniteVideoDuration } from "./videoDuration";
import { GifEncoder } from "./gifEncoder";

export const VIDEO_TRIM_STEP_SECONDS = 0.1;
export const VIDEO_MIN_TRIM_DURATION_SECONDS = 0.1;
export const VIDEO_GIF_EXPORT_FPS = 10;
export const VIDEO_GIF_MAX_FRAMES = 150;
export const VIDEO_GIF_MAX_DURATION_SECONDS = 15;
export const VIDEO_GIF_MAX_WIDTH = 720;

export interface VideoTrimRange {
  start: number;
  end: number;
}

export interface RenderTrimmedVideoOptions extends VideoTrimRange {
  blob: Blob;
  includeAudio: boolean;
  playbackRate?: number;
  volume?: number;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

export interface RenderTrimmedGifOptions extends VideoTrimRange {
  blob: Blob;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

export function clampTrimRange(
  range: VideoTrimRange,
  duration: number,
): VideoTrimRange {
  const safeDuration = Math.max(0, Number.isFinite(duration) ? duration : 0);
  const maxStart = Math.max(0, safeDuration - VIDEO_MIN_TRIM_DURATION_SECONDS);
  const start = clamp(roundTrimTime(range.start), 0, maxStart);
  const end = clamp(
    roundTrimTime(range.end),
    Math.min(safeDuration, start + VIDEO_MIN_TRIM_DURATION_SECONDS),
    safeDuration,
  );
  return { start, end: Math.max(end, start) };
}

export function getEditedVideoFilename(createdAt: number): string {
  const stamp = new Date(createdAt).toISOString().replace(/[:.]/g, "-");
  return `widesnap-recording-${stamp}-trimmed.webm`;
}

export function getEditedGifFilename(createdAt: number): string {
  const stamp = new Date(createdAt).toISOString().replace(/[:.]/g, "-");
  return `widesnap-recording-${stamp}-trimmed.gif`;
}

export function getGifFrameTimes(range: VideoTrimRange): number[] {
  const duration = getNormalizedGifDuration(range);
  const frameCount = Math.max(1, Math.ceil(duration * VIDEO_GIF_EXPORT_FPS - Number.EPSILON));
  if (!isGifExportRangeWithinBudget(range)) {
    throw new Error(`GIF export is limited to ${VIDEO_GIF_MAX_DURATION_SECONDS} seconds.`);
  }

  return Array.from(
    { length: frameCount },
    (_, index) => Number((range.start + index / VIDEO_GIF_EXPORT_FPS).toFixed(6)),
  );
}

export function isGifExportRangeWithinBudget(range: VideoTrimRange): boolean {
  const duration = getNormalizedGifDuration(range);
  const frameCount = Math.max(1, Math.ceil(duration * VIDEO_GIF_EXPORT_FPS - Number.EPSILON));
  return (
    duration <= VIDEO_GIF_MAX_DURATION_SECONDS
    && frameCount <= VIDEO_GIF_MAX_FRAMES
  );
}

function getNormalizedGifDuration(range: VideoTrimRange): number {
  return Math.max(0, Number((range.end - range.start).toFixed(6)));
}

export async function renderTrimmedGif({
  blob,
  start,
  end,
  onProgress,
  signal,
}: RenderTrimmedGifOptions): Promise<Blob> {
  if (signal?.aborted) throw new DOMException("GIF render was cancelled.", "AbortError");

  const sourceUrl = URL.createObjectURL(blob);
  const source = document.createElement("video");
  source.playsInline = true;
  source.preload = "auto";
  source.src = sourceUrl;

  try {
    await waitForMetadata(source, signal);
    const duration = await resolveFiniteVideoDuration(source, signal);
    const trim = clampTrimRange({ start, end }, duration);
    const trimDuration = trim.end - trim.start;
    if (trimDuration < VIDEO_MIN_TRIM_DURATION_SECONDS) {
      throw new Error("Choose at least 0.1 seconds of video to export.");
    }
    const frameTimes = getGifFrameTimes(trim);

    const scale = source.videoWidth > VIDEO_GIF_MAX_WIDTH
      ? VIDEO_GIF_MAX_WIDTH / source.videoWidth
      : 1;
    const width = Math.max(1, Math.round((source.videoWidth || 640) * scale));
    const height = Math.max(1, Math.round((source.videoHeight || 360) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("The video could not be prepared for GIF export.");

    const encoder = new GifEncoder(width, height, 0);
    const frameDelayMs = Math.round(1_000 / VIDEO_GIF_EXPORT_FPS);

    for (const [index, time] of frameTimes.entries()) {
      if (signal?.aborted) throw createRenderAbortError();
      await seekVideo(source, time, signal);
      context.drawImage(source, 0, 0, width, height);
      const imageData = context.getImageData(0, 0, width, height);
      encoder.addFrame(imageData, { delayMs: frameDelayMs });
      onProgress?.(clamp((index + 1) / frameTimes.length, 0, 1));
    }

    return encoder.finish();
  } finally {
    source.pause();
    source.removeAttribute("src");
    source.load();
    URL.revokeObjectURL(sourceUrl);
  }
}

export async function renderTrimmedVideo({
  blob,
  start,
  end,
  includeAudio,
  playbackRate = 1,
  volume = 1,
  onProgress,
  signal,
}: RenderTrimmedVideoOptions): Promise<Blob> {
  if (signal?.aborted) throw new DOMException("Video render was cancelled.", "AbortError");

  const sourceUrl = URL.createObjectURL(blob);
  const source = document.createElement("video");
  source.playsInline = true;
  source.preload = "auto";
  source.src = sourceUrl;
  if (playbackRate && playbackRate > 0) {
    source.playbackRate = playbackRate;
  }
  let audioContext: AudioContext | null = null;
  let canvasStream: MediaStream | null = null;
  let animationFrame = 0;
  let videoFrameCallback = 0;

  try {
    await waitForMetadata(source, signal);
    const duration = await resolveFiniteVideoDuration(source, signal);
    const trim = clampTrimRange({ start, end }, duration);
    if (trim.end - trim.start < VIDEO_MIN_TRIM_DURATION_SECONDS) {
      throw new Error("Choose at least 0.1 seconds of video to export.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = source.videoWidth;
    canvas.height = source.videoHeight;
    const context = canvas.getContext("2d");
    if (!context || canvas.width <= 0 || canvas.height <= 0) {
      throw new Error("The video could not be prepared for editing.");
    }

    canvasStream = canvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];
    if (includeAudio) {
      audioContext = new AudioContext();
      const destination = audioContext.createMediaStreamDestination();
      const sourceNode = audioContext.createMediaElementSource(source);
      const gainNode = audioContext.createGain();
      gainNode.gain.value = Math.max(0, volume);
      sourceNode.connect(gainNode);
      gainNode.connect(destination);
      destination.stream.getAudioTracks().forEach((track) => tracks.push(track));
      await waitForAbortable(audioContext.resume(), signal);
    }

    const outputStream = new MediaStream(tracks);
    const mimeType = getPreferredVideoMimeType(MediaRecorder.isTypeSupported.bind(MediaRecorder));
    const recorder = mimeType
      ? new MediaRecorder(outputStream, { mimeType })
      : new MediaRecorder(outputStream);
    const chunks: Blob[] = [];
    let hasStopped = false;

    const stopRender = () => {
      if (hasStopped) return;
      hasStopped = true;
      source.pause();
      if (animationFrame) cancelAnimationFrame(animationFrame);
      if (videoFrameCallback && "cancelVideoFrameCallback" in source) {
        source.cancelVideoFrameCallback(videoFrameCallback);
      }
      if (recorder.state !== "inactive") recorder.stop();
    };

    return await new Promise<Blob>((resolve, reject) => {
      let settled = false;
      const cleanup = () => signal?.removeEventListener("abort", abort);
      const rejectOnce = (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };
      const resolveOnce = (result: Blob) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };
      const abort = () => {
        const recorderWasInactive = recorder.state === "inactive";
        stopRender();
        if (recorderWasInactive) rejectOnce(createRenderAbortError());
      };
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      recorder.addEventListener("error", () => {
        rejectOnce(new Error("The edited video could not be rendered."));
        stopRender();
      }, { once: true });
      recorder.addEventListener("stop", () => {
        if (signal?.aborted) {
          rejectOnce(createRenderAbortError());
          return;
        }
        const result = new Blob(chunks, { type: recorder.mimeType || mimeType || "video/webm" });
        if (result.size === 0) {
          rejectOnce(new Error("The edited video contains no rendered media."));
          return;
        }
        resolveOnce(result);
      }, { once: true });
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) {
        abort();
        return;
      }

      const renderFrame = (mediaTime = source.currentTime) => {
        if (hasStopped) return;
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
        onProgress?.(clamp((mediaTime - trim.start) / (trim.end - trim.start), 0, 1));
        if (mediaTime >= trim.end || source.ended) {
          stopRender();
          return;
        }
        const frameVideo = source as HTMLVideoElement & {
          requestVideoFrameCallback?: (callback: (now: number, metadata: VideoFrameCallbackMetadata) => void) => number;
        };
        if (typeof frameVideo.requestVideoFrameCallback === "function") {
          videoFrameCallback = frameVideo.requestVideoFrameCallback((_now, metadata) => renderFrame(metadata.mediaTime));
        } else {
          animationFrame = requestAnimationFrame(() => renderFrame(source.currentTime));
        }
      };

      const startPlayback = async () => {
        try {
          await seekVideo(source, trim.start, signal);
          if (signal?.aborted) {
            abort();
            return;
          }
          recorder.start(1_000);
          await source.play();
          renderFrame(trim.start);
        } catch (error) {
          rejectOnce(
            signal?.aborted
              ? createRenderAbortError()
              : error instanceof Error
                ? error
                : new Error("The edited video could not be rendered."),
          );
          stopRender();
        }
      };
      void startPlayback();
    });
  } finally {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (videoFrameCallback && "cancelVideoFrameCallback" in source) {
      source.cancelVideoFrameCallback(videoFrameCallback);
    }
    canvasStream?.getTracks().forEach((track) => track.stop());
    await audioContext?.close().catch(() => {});
    source.pause();
    source.removeAttribute("src");
    source.load();
    URL.revokeObjectURL(sourceUrl);
  }
}

function waitForMetadata(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createRenderAbortError());
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve();
  return waitForEvent(video, "loadedmetadata", "The video could not be loaded.", signal);
}

function seekVideo(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createRenderAbortError());
  if (Math.abs(video.currentTime - time) < 0.01) return Promise.resolve();
  const seek = waitForEvent(video, "seeked", "The video could not be positioned for editing.", signal);
  video.currentTime = time;
  return seek;
}

function waitForEvent(
  target: EventTarget,
  successEvent: string,
  errorMessage: string,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      target.removeEventListener(successEvent, onSuccess);
      target.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const onSuccess = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(errorMessage));
    };
    const onAbort = () => {
      cleanup();
      reject(createRenderAbortError());
    };
    target.addEventListener(successEvent, onSuccess, { once: true });
    target.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

function createRenderAbortError(): DOMException {
  return new DOMException("Video render was cancelled.", "AbortError");
}

function waitForAbortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    void promise.catch(() => {});
    return Promise.reject(createRenderAbortError());
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createRenderAbortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    void promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
  });
}

function roundTrimTime(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) / VIDEO_TRIM_STEP_SECONDS)
    * VIDEO_TRIM_STEP_SECONDS;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
