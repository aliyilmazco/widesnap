import {
  getPreferredVideoMimeType,
  getVideoQualityHeight,
} from "@/shared/videoCapture";
import type {
  OffscreenStartVideoMessage,
  VideoCaptureRegion,
} from "@/shared/types";

export interface RegionRenderer {
  readonly recordingStream: MediaStream;
  dispose: () => void;
}

export interface VideoMediaResources {
  readonly recorder: MediaRecorder;
  readonly stream: MediaStream;
  readonly recordingStream: MediaStream;
  readonly regionRenderer: RegionRenderer | null;
  readonly audioContext: AudioContext | null;
  readonly mimeType: string;
  dispose: () => void;
}

export function createTabConstraints(
  message: OffscreenStartVideoMessage,
): MediaStreamConstraints {
  const mandatory = {
    chromeMediaSource: "tab",
    chromeMediaSourceId: message.streamId,
    maxHeight: getVideoQualityHeight(message.options.quality),
  };
  return {
    audio: message.options.includeAudio
      ? { mandatory } as MediaTrackConstraints
      : false,
    video: { mandatory } as MediaTrackConstraints,
  };
}

export async function acquireVideoMedia(
  message: OffscreenStartVideoMessage,
  signal: AbortSignal,
): Promise<VideoMediaResources> {
  let stream: MediaStream | null = null;
  let recordingStream: MediaStream | null = null;
  let regionRenderer: RegionRenderer | null = null;
  let audioContext: AudioContext | null = null;

  try {
    stream = await waitForAbortable(
      navigator.mediaDevices.getUserMedia(createTabConstraints(message)),
      signal,
      stopStream,
    );
    throwIfAborted(signal);

    regionRenderer = message.region
      ? await createRegionRenderer(
          stream,
          message.region,
          message.options.includeAudio,
          signal,
        )
      : null;
    recordingStream = regionRenderer?.recordingStream ?? stream;
    const mimeType = getPreferredVideoMimeType(
      MediaRecorder.isTypeSupported.bind(MediaRecorder),
    );
    const recorder = mimeType
      ? new MediaRecorder(recordingStream, { mimeType })
      : new MediaRecorder(recordingStream);
    audioContext = message.options.includeAudio
      ? preserveAudioPlayback(stream)
      : null;

    let disposed = false;
    return {
      recorder,
      stream,
      recordingStream,
      regionRenderer,
      audioContext,
      mimeType: recorder.mimeType || mimeType || "video/webm",
      dispose: () => {
        if (disposed) return;
        disposed = true;
        stopStreams(stream, recordingStream);
        regionRenderer?.dispose();
        void audioContext?.close().catch(() => {});
      },
    };
  } catch (error) {
    stopStreams(stream, recordingStream);
    regionRenderer?.dispose();
    void audioContext?.close().catch(() => {});
    throw error;
  }
}

export async function createRegionRenderer(
  sourceStream: MediaStream,
  region: VideoCaptureRegion,
  includeAudio: boolean,
  signal: AbortSignal,
): Promise<RegionRenderer> {
  const sourceVideoTrack = sourceStream.getVideoTracks()[0];
  if (!sourceVideoTrack) {
    throw new Error("The tab video stream is unavailable.");
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([sourceVideoTrack]);

  let stopped = false;
  let animationFrame = 0;
  let videoFrameCallback = 0;
  let recordingStream: MediaStream | null = null;
  const dispose = () => {
    if (stopped) return;
    stopped = true;
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
    if (videoFrameCallback && "cancelVideoFrameCallback" in video) {
      video.cancelVideoFrameCallback(videoFrameCallback);
    }
    video.pause();
    video.srcObject = null;
  };

  try {
    await waitForVideoMetadata(video, signal);
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (sourceWidth <= 0 || sourceHeight <= 0) {
      throw new Error("The selected video region has invalid dimensions.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sourceWidth * region.width));
    canvas.height = Math.max(1, Math.round(sourceHeight * region.height));
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not create the selected-area video renderer.");
    }

    const draw = () => {
      if (stopped || video.videoWidth <= 0 || video.videoHeight <= 0) return;
      const sourceX = Math.round(video.videoWidth * region.x);
      const sourceY = Math.round(video.videoHeight * region.y);
      const cropWidth = Math.max(1, Math.round(video.videoWidth * region.width));
      const cropHeight = Math.max(1, Math.round(video.videoHeight * region.height));
      context.drawImage(
        video,
        sourceX,
        sourceY,
        cropWidth,
        cropHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      if ("requestVideoFrameCallback" in video) {
        videoFrameCallback = video.requestVideoFrameCallback(() => draw());
      } else {
        animationFrame = window.requestAnimationFrame(draw);
      }
    };

    await waitForAbortable(video.play(), signal);
    throwIfAborted(signal);
    draw();
    recordingStream = canvas.captureStream(30);
    if (includeAudio) {
      sourceStream.getAudioTracks().forEach((track) => {
        recordingStream?.addTrack(track);
      });
    }
    return { recordingStream, dispose };
  } catch (error) {
    recordingStream?.getTracks().forEach((track) => track.stop());
    dispose();
    throw error;
  }
}

export function waitForVideoMetadata(
  video: HTMLVideoElement,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return Promise.reject(createAbortError(signal));
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const onLoadedMetadata = () => settle(resolve);
    const onError = () => settle(() => {
      reject(new Error("The selected video region could not be initialized."));
    });
    const onAbort = () => settle(() => reject(createAbortError(signal)));
    const cleanup = () => {
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("error", onError);
      signal.removeEventListener("abort", onAbort);
    };
    const settle = (finish: () => void) => {
      cleanup();
      finish();
    };

    video.addEventListener("loadedmetadata", onLoadedMetadata, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function preserveAudioPlayback(stream: MediaStream): AudioContext | null {
  if (stream.getAudioTracks().length === 0) return null;
  const audioContext = new AudioContext();
  audioContext.createMediaStreamSource(stream).connect(audioContext.destination);
  return audioContext;
}

function waitForAbortable<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  onAbortedResolution?: (value: T) => void,
): Promise<T> {
  if (signal.aborted) {
    void promise.then((value) => onAbortedResolution?.(value), () => {});
    return Promise.reject(createAbortError(signal));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createAbortError(signal));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    void promise.then(
      (value) => {
        if (settled) {
          onAbortedResolution?.(value);
          return;
        }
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

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw createAbortError(signal);
}

function createAbortError(signal: AbortSignal): DOMException {
  return signal.reason instanceof DOMException
    ? signal.reason
    : new DOMException("Video recording startup was canceled.", "AbortError");
}

function stopStream(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

function stopStreams(...streams: Array<MediaStream | null>): void {
  const tracks = new Set<MediaStreamTrack>();
  streams.forEach((stream) => {
    stream?.getTracks().forEach((track) => tracks.add(track));
  });
  tracks.forEach((track) => track.stop());
}
