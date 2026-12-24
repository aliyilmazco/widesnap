import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clampTrimRange,
  getEditedGifFilename,
  getEditedVideoFilename,
  getGifFrameTimes,
  renderTrimmedGif,
  renderTrimmedVideo,
  VIDEO_GIF_EXPORT_FPS,
  VIDEO_GIF_MAX_DURATION_SECONDS,
  VIDEO_GIF_MAX_FRAMES,
  VIDEO_GIF_MAX_WIDTH,
} from "@/video-editor/videoRender";
import { GifEncoder } from "@/video-editor/gifEncoder";

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

interface TestTrack {
  kind: "audio" | "video";
  stop: ReturnType<typeof vi.fn>;
}

function createTrack(kind: TestTrack["kind"]): TestTrack {
  return { kind, stop: vi.fn() };
}

class TestMediaStream {
  constructor(private readonly tracks: TestTrack[] = []) {}

  getTracks(): TestTrack[] {
    return [...this.tracks];
  }

  getVideoTracks(): TestTrack[] {
    return this.tracks.filter((track) => track.kind === "video");
  }

  getAudioTracks(): TestTrack[] {
    return this.tracks.filter((track) => track.kind === "audio");
  }
}

class TestMediaRecorder extends EventTarget {
  static instances: TestMediaRecorder[] = [];
  static supported = true;
  static isTypeSupported = vi.fn(() => TestMediaRecorder.supported);

  readonly mimeType: string;
  state: RecordingState = "inactive";
  readonly start = vi.fn((timeslice?: number) => {
    void timeslice;
    this.state = "recording";
  });
  readonly stop = vi.fn(() => {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.emitData(new Blob([], { type: this.mimeType }));
    this.emitData(new Blob(["edited-video"], { type: this.mimeType }));
    this.dispatchEvent(new Event("stop"));
  });

  constructor(
    readonly stream: TestMediaStream,
    options?: MediaRecorderOptions,
  ) {
    super();
    this.mimeType = options?.mimeType ?? "";
    TestMediaRecorder.instances.push(this);
  }

  emitError(): void {
    this.dispatchEvent(new Event("error"));
  }

  private emitData(data: Blob): void {
    const event = new Event("dataavailable") as Event & { data: Blob };
    Object.defineProperty(event, "data", { value: data });
    this.dispatchEvent(event);
  }
}

class TestAudioContext {
  static instances: TestAudioContext[] = [];
  static resumePromise: Promise<void> | null = null;

  readonly audioTrack = createTrack("audio");
  readonly destination = {
    stream: new TestMediaStream([this.audioTrack]),
  };
  readonly connect = vi.fn();
  readonly createMediaStreamDestination = vi.fn(() => this.destination);

  readonly createGain = vi.fn(() => ({
    gain: { value: 1 },
    connect: this.connect,
  }));
  readonly createMediaElementSource = vi.fn(() => ({ connect: this.connect }));
  readonly resume = vi.fn(() => TestAudioContext.resumePromise ?? Promise.resolve());
  readonly close = vi.fn().mockResolvedValue(undefined);

  constructor() {
    TestAudioContext.instances.push(this);
  }
}


interface RenderHarnessOptions {
  audioResume?: Promise<void> | null;
  autoSeek?: boolean;
  canvasContext?: boolean;
  duration?: number;
  ended?: boolean;
  frameMode?: "animation" | "video";
  height?: number;
  metadataReady?: boolean;
  mimeSupported?: boolean;
  playError?: unknown;
  width?: number;
}

function installRenderHarness({
  audioResume = null,
  autoSeek = true,
  canvasContext = true,
  duration = 4,
  ended = false,
  frameMode = "video",
  height = 360,
  metadataReady = true,
  mimeSupported = true,
  playError,
  width = 640,
}: RenderHarnessOptions = {}) {
  TestMediaRecorder.instances = [];
  TestMediaRecorder.supported = mimeSupported;
  TestMediaRecorder.isTypeSupported.mockClear();
  TestAudioContext.instances = [];
  TestAudioContext.resumePromise = audioResume;
  vi.stubGlobal("MediaStream", TestMediaStream);
  vi.stubGlobal("MediaRecorder", TestMediaRecorder);
  vi.stubGlobal("AudioContext", TestAudioContext);

  const source = document.createElement("video");
  const canvas = document.createElement("canvas");
  const videoTrack = createTrack("video");
  const canvasStream = new TestMediaStream([videoTrack]);
  const context = canvasContext
    ? ({
        drawImage: vi.fn(),
        getImageData: vi.fn(() => ({
          data: new Uint8ClampedArray(64 * 64 * 4),
          width: 64,
          height: 64,
        })),
      } as unknown as CanvasRenderingContext2D)
    : null;
  let currentTime = 0;
  let nextFrameId = 1;
  const videoFrames = new Map<number, VideoFrameRequestCallback>();
  const animationFrames = new Map<number, FrameRequestCallback>();

  Object.defineProperties(source, {
    currentTime: {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => {
        currentTime = value;
        if (autoSeek) {
          queueMicrotask(() => source.dispatchEvent(new Event("seeked")));
        }
      },
    },
    duration: { configurable: true, value: duration },
    ended: { configurable: true, value: ended },
    readyState: {
      configurable: true,
      value: metadataReady ? HTMLMediaElement.HAVE_METADATA : 0,
    },
    videoHeight: { configurable: true, value: height },
    videoWidth: { configurable: true, value: width },
  });
  Object.defineProperties(source, {
    load: { configurable: true, value: vi.fn() },
    pause: { configurable: true, value: vi.fn() },
    play: {
      configurable: true,
      value: vi.fn(() => playError === undefined
        ? Promise.resolve()
        : Promise.reject(playError)),
    },
  });
  if (frameMode === "video") {
    Object.defineProperties(source, {
      cancelVideoFrameCallback: {
        configurable: true,
        value: vi.fn((id: number) => videoFrames.delete(id)),
      },
      requestVideoFrameCallback: {
        configurable: true,
        value: vi.fn((callback: VideoFrameRequestCallback) => {
          const id = nextFrameId++;
          videoFrames.set(id, callback);
          return id;
        }),
      },
    });
  }

  Object.defineProperties(canvas, {
    captureStream: {
      configurable: true,
      value: vi.fn(() => canvasStream),
    },
    getContext: { configurable: true, value: vi.fn(() => context) },
  });
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tagName, options) => {
    if (tagName === "video") return source;
    if (tagName === "canvas") return canvas;
    return createElement(tagName, options);
  });
  vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => {
    const id = nextFrameId++;
    animationFrames.set(id, callback);
    return id;
  }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn((id: number) => {
    animationFrames.delete(id);
  }));

  return {
    animationFrames,
    canvas,
    canvasStream,
    context,
    runAnimationFrame(mediaTime: number) {
      currentTime = mediaTime;
      const [entry] = animationFrames.entries();
      if (!entry) throw new Error("No animation frame is pending.");
      animationFrames.delete(entry[0]);
      entry[1](16);
    },
    runVideoFrame(mediaTime: number) {
      currentTime = mediaTime;
      const [entry] = videoFrames.entries();
      if (!entry) throw new Error("No video frame is pending.");
      videoFrames.delete(entry[0]);
      entry[1](16, { mediaTime } as VideoFrameCallbackMetadata);
    },
    source,
    videoFrames,
    videoTrack,
  };
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:trim-source");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

describe("video trim helpers", () => {
  it("keeps the trim inside the source duration and preserves a minimum renderable range", () => {
    expect(clampTrimRange({ start: -1, end: 8 }, 5)).toEqual({ start: 0, end: 5 });
    expect(clampTrimRange({ start: 4.99, end: 4.99 }, 5)).toEqual({ start: 4.9, end: 5 });
    expect(clampTrimRange({ start: Number.NaN, end: Number.NaN }, 10)).toEqual({ start: 0, end: 0.1 });
  });

  it("makes the edited output distinguishable from the original local WebM", () => {
    expect(getEditedVideoFilename(Date.UTC(2026, 7, 6, 12, 0, 0))).toBe(
      "widesnap-recording-2026-08-06T12-00-00-000Z-trimmed.webm",
    );
  });
});

describe("renderTrimmedVideo", () => {
  it("renders video-frame callbacks with audio and releases every local resource", async () => {
    const harness = installRenderHarness({ metadataReady: false });
    const onProgress = vi.fn();
    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 2,
      includeAudio: true,
      onProgress,
    });
    harness.source.dispatchEvent(new Event("loadedmetadata"));

    await vi.waitFor(() => {
      expect(TestMediaRecorder.instances[0]?.start).toHaveBeenCalledWith(1_000);
      expect(harness.videoFrames.size).toBe(1);
    });
    harness.runVideoFrame(2);

    const output = await render;
    const recorder = TestMediaRecorder.instances[0];
    const audio = TestAudioContext.instances[0];
    expect(output.type).toBe("video/webm;codecs=vp9,opus");
    expect(output.size).toBeGreaterThan(0);
    expect(onProgress).toHaveBeenNthCalledWith(1, 0);
    expect(onProgress).toHaveBeenLastCalledWith(1);
    expect(recorder.stream.getTracks()).toEqual([
      harness.videoTrack,
      audio.audioTrack,
    ]);
    expect(audio.createMediaElementSource).toHaveBeenCalledWith(harness.source);
    expect(audio.connect).toHaveBeenCalledWith(audio.destination);
    expect(audio.resume).toHaveBeenCalledOnce();
    expect(audio.close).toHaveBeenCalledOnce();
    expect(harness.videoTrack.stop).toHaveBeenCalledOnce();
    expect(harness.source.pause).toHaveBeenCalled();
    expect(harness.source.load).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:trim-source");
  });

  it("applies the selected playback speed and audio gain to the rendered output", async () => {
    const harness = installRenderHarness();
    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 2,
      includeAudio: true,
      playbackRate: 2,
      volume: 1.2,
    });

    await vi.waitFor(() => expect(harness.videoFrames.size).toBe(1));
    expect(harness.source.playbackRate).toBe(2);
    expect(TestAudioContext.instances[0].createGain.mock.results[0].value.gain.value).toBe(1.2);
    harness.runVideoFrame(2);

    await expect(render).resolves.toBeInstanceOf(Blob);
  });

  it("renders through animation frames without audio or an explicit MIME type", async () => {
    const harness = installRenderHarness({
      frameMode: "animation",
      mimeSupported: false,
    });
    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: false,
    });

    await vi.waitFor(() => {
      expect(TestMediaRecorder.instances[0]?.start).toHaveBeenCalledOnce();
      expect(harness.animationFrames.size).toBe(1);
    });
    harness.runAnimationFrame(1);

    await expect(render).resolves.toMatchObject({
      size: expect.any(Number),
      type: "video/webm",
    });
    expect(TestAudioContext.instances).toHaveLength(0);
    expect(cancelAnimationFrame).toHaveBeenCalled();
  });

  it("stops immediately when the source has already ended", async () => {
    const harness = installRenderHarness({ ended: true });

    await expect(renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: false,
    })).resolves.toBeInstanceOf(Blob);

    expect(harness.videoFrames.size).toBe(0);
    expect(TestMediaRecorder.instances[0].stop).toHaveBeenCalledOnce();
  });

  it("rejects cancellation while the hidden source is still loading metadata", async () => {
    const harness = installRenderHarness({ metadataReady: false });
    const controller = new AbortController();
    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: false,
      signal: controller.signal,
    });

    controller.abort();

    await expect(render).rejects.toMatchObject({ name: "AbortError" });
    expect(harness.videoTrack.stop).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:trim-source");
  });

  it("rejects cancellation while seeking before MediaRecorder starts", async () => {
    const harness = installRenderHarness({ autoSeek: false });
    const controller = new AbortController();
    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 1,
      end: 2,
      includeAudio: false,
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(harness.source.currentTime).toBe(1));

    controller.abort();

    await expect(render).rejects.toMatchObject({ name: "AbortError" });
    expect(TestMediaRecorder.instances[0].start).not.toHaveBeenCalled();
  });

  it("rejects metadata and seek failures with their specific errors", async () => {
    const metadataHarness = installRenderHarness({ metadataReady: false });
    const metadataRender = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: false,
    });
    metadataHarness.source.dispatchEvent(new Event("error"));
    await expect(metadataRender).rejects.toThrow("video could not be loaded");

    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const seekHarness = installRenderHarness({ autoSeek: false });
    const seekRender = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 1,
      end: 2,
      includeAudio: false,
    });
    await vi.waitFor(() => expect(seekHarness.source.currentTime).toBe(1));
    seekHarness.source.dispatchEvent(new Event("error"));

    await expect(seekRender).rejects.toThrow("positioned for editing");
  });

  it.each([
    ["a duration below the minimum", { duration: 0.05 }, "Choose at least"],
    ["a missing canvas context", { canvasContext: false }, "prepared for editing"],
    ["zero-sized video metadata", { width: 0 }, "prepared for editing"],
  ] as const)("rejects %s", async (_label, options, message) => {
    installRenderHarness(options);

    await expect(renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: false,
    })).rejects.toThrow(message);
  });

  it("stops the recorder and rejects when playback cannot begin", async () => {
    const failure = new Error("playback failed");
    installRenderHarness({ playError: failure });

    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: false,
    });

    await expect(render).rejects.toBe(failure);
    expect(TestMediaRecorder.instances[0].stop).toHaveBeenCalledOnce();
  });

  it("stops and rejects when MediaRecorder reports an error", async () => {
    installRenderHarness();
    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: false,
    });
    await vi.waitFor(() => {
      expect(TestMediaRecorder.instances[0]?.start).toHaveBeenCalledOnce();
    });

    TestMediaRecorder.instances[0].emitError();

    await expect(render).rejects.toThrow("could not be rendered");
    expect(TestMediaRecorder.instances[0].stop).toHaveBeenCalledOnce();
  });

  it("stops an active recorder when the caller aborts", async () => {
    installRenderHarness();
    const controller = new AbortController();
    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: false,
      signal: controller.signal,
    });
    await vi.waitFor(() => {
      expect(TestMediaRecorder.instances[0]?.start).toHaveBeenCalledOnce();
    });

    controller.abort();

    await expect(render).rejects.toMatchObject({ name: "AbortError" });
    expect(TestMediaRecorder.instances[0].stop).toHaveBeenCalledOnce();
  });

  it("cancels while the audio context is still resuming and releases resources", async () => {
    const audioResume = new Promise<void>(() => {});
    const harness = installRenderHarness({ audioResume });
    const controller = new AbortController();
    const render = renderTrimmedVideo({
      blob: new Blob(["video"], { type: "video/webm" }),
      start: 0,
      end: 1,
      includeAudio: true,
      signal: controller.signal,
    });
    await vi.waitFor(() => {
      expect(TestAudioContext.instances[0]?.resume).toHaveBeenCalledOnce();
    });

    controller.abort();

    await expect(render).rejects.toMatchObject({ name: "AbortError" });
    expect(TestAudioContext.instances[0].close).toHaveBeenCalledOnce();
    expect(harness.videoTrack.stop).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:trim-source");
  });

  describe("getEditedGifFilename", () => {
    it("formats an ISO timestamp for edited GIF output", () => {
      const createdAt = Date.UTC(2026, 7, 25, 12, 30, 45, 500);
      expect(getEditedGifFilename(createdAt)).toBe(
        "widesnap-recording-2026-08-25T12-30-45-500Z-trimmed.gif",
      );
    });
  });

  describe("GifEncoder", () => {
    it("encodes frames into a valid GIF blob", () => {
      const encoder = new GifEncoder(10, 10, 0);
      const data = new Uint8ClampedArray(10 * 10 * 4);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = 255;     // R
        data[i + 1] = 128; // G
        data[i + 2] = 0;   // B
        data[i + 3] = 255; // A
      }
      encoder.addFrame(data, { delayMs: 100 });
      const blob = encoder.finish();
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe("image/gif");
      expect(blob.size).toBeGreaterThan(0);
    });
  });

  describe("renderTrimmedGif", () => {
    it("renders end-exclusive frames into an animated GIF and reports progress", async () => {
      installRenderHarness({ duration: 4, width: 64, height: 36 });
      const onProgress = vi.fn();
      const addFrame = vi.spyOn(GifEncoder.prototype, "addFrame");
      const blob = await renderTrimmedGif({
        blob: new Blob(["video"], { type: "video/webm" }),
        start: 1,
        end: 2,
        onProgress,
      });

      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe("image/gif");
      expect(addFrame).toHaveBeenCalledTimes(10);
      expect(onProgress).toHaveBeenCalled();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:trim-source");
    });

    it("publishes a fixed bounded GIF export budget", () => {
      expect(VIDEO_GIF_EXPORT_FPS).toBe(10);
      expect(VIDEO_GIF_MAX_FRAMES).toBe(150);
      expect(VIDEO_GIF_MAX_DURATION_SECONDS).toBe(15);
      expect(VIDEO_GIF_MAX_WIDTH).toBe(720);
      expect(getGifFrameTimes({ start: 2, end: 3 })).toEqual([
        2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9,
      ]);
      const exactLimitFrames = getGifFrameTimes({ start: 1.1, end: 16.1 });
      expect(exactLimitFrames).toHaveLength(VIDEO_GIF_MAX_FRAMES);
      expect(exactLimitFrames[exactLimitFrames.length - 1]).toBe(16);
    });

    it("rejects a GIF selection that exceeds the frame budget before rendering", async () => {
      const harness = installRenderHarness({ duration: 20 });

      await expect(renderTrimmedGif({
        blob: new Blob(["video"], { type: "video/webm" }),
        start: 0,
        end: 15.1,
      })).rejects.toThrow("limited to 15 seconds");

      expect(harness.context?.drawImage).not.toHaveBeenCalled();
    });

    it("rejects when the trim duration is too short", async () => {
      installRenderHarness({ duration: 0.05 });
      await expect(
        renderTrimmedGif({
          blob: new Blob(["video"], { type: "video/webm" }),
          start: 0,
          end: 0.05,
        }),
      ).rejects.toThrow("Choose at least 0.1 seconds of video to export.");
    });

    it("rejects when the canvas 2d context is unavailable", async () => {
      installRenderHarness({ duration: 4, canvasContext: false });
      await expect(
        renderTrimmedGif({
          blob: new Blob(["video"], { type: "video/webm" }),
          start: 0,
          end: 1,
        }),
      ).rejects.toThrow("The video could not be prepared for GIF export.");
    });

    it("aborts when signal is cancelled", async () => {
      installRenderHarness({ duration: 4 });
      const controller = new AbortController();
      controller.abort();
      await expect(
        renderTrimmedGif({
          blob: new Blob(["video"], { type: "video/webm" }),
          start: 0,
          end: 1,
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ name: "AbortError" });
    });
  });
});
