import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acquireVideoMedia,
  createRegionRenderer,
  createTabConstraints,
  waitForVideoMetadata,
} from "@/offscreen/videoMedia";
import { MessageType, type OffscreenStartVideoMessage } from "@/shared/types";

class FakeTrack {
  stop = vi.fn();
}

class FakeStream {
  readonly videoTracks: FakeTrack[];
  readonly audioTracks: FakeTrack[];

  constructor(tracks: FakeTrack[] = [], audioTracks: FakeTrack[] = []) {
    this.videoTracks = tracks;
    this.audioTracks = audioTracks;
  }

  getTracks() {
    return [...this.videoTracks, ...this.audioTracks];
  }

  getVideoTracks() {
    return this.videoTracks;
  }

  getAudioTracks() {
    return this.audioTracks;
  }

  addTrack(track: FakeTrack) {
    this.audioTracks.push(track);
  }
}

class FakeRecorder extends EventTarget {
  static isTypeSupported = vi.fn(() => true);
  static instances: FakeRecorder[] = [];
  state: RecordingState = "inactive";
  mimeType: string;
  readonly stream: MediaStream;

  constructor(stream: MediaStream, options?: MediaRecorderOptions) {
    super();
    this.stream = stream;
    this.mimeType = options?.mimeType ?? "";
    FakeRecorder.instances.push(this);
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  destination = {} as AudioDestinationNode;
  close = vi.fn().mockResolvedValue(undefined);
  connect = vi.fn();
  createMediaStreamSource = vi.fn(() => ({ connect: this.connect }));

  constructor() {
    FakeAudioContext.instances.push(this);
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

const message: OffscreenStartVideoMessage = {
  type: MessageType.OFFSCREEN_START_VIDEO,
  target: "offscreen",
  recordingId: "video-1",
  streamId: "stream-1",
  options: { quality: "720p", includeAudio: false },
  title: "Example",
  url: "https://example.com",
};

describe("offscreen video media", () => {
  beforeEach(() => {
    FakeRecorder.instances = [];
    FakeRecorder.isTypeSupported.mockReturnValue(true);
    FakeAudioContext.instances = [];
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("MediaStream", FakeStream);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("creates tab-capture constraints for every quality and optional audio", () => {
    expect(createTabConstraints(message)).toEqual({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: "stream-1",
          maxHeight: 720,
        },
      },
    });
    expect(createTabConstraints({
      ...message,
      options: { quality: "480p", includeAudio: true },
    })).toEqual(expect.objectContaining({
      audio: { mandatory: expect.objectContaining({ maxHeight: 480 }) },
    }));
    expect(createTabConstraints({
      ...message,
      options: { quality: "1080p", includeAudio: false },
    })).toEqual(expect.objectContaining({
      video: { mandatory: expect.objectContaining({ maxHeight: 1080 }) },
    }));
  });

  it("acquires an active-tab recorder and disposes shared tracks once", async () => {
    const videoTrack = new FakeTrack();
    const stream = new FakeStream([videoTrack]);
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });

    const resources = await acquireVideoMedia(message, new AbortController().signal);

    expect(getUserMedia).toHaveBeenCalledWith(createTabConstraints(message));
    expect(resources.recordingStream).toBe(stream);
    expect(resources.mimeType).toContain("video/webm");
    resources.dispose();
    resources.dispose();
    expect(videoTrack.stop).toHaveBeenCalledOnce();
  });

  it("preserves tab audio locally and tolerates an already-closed audio context", async () => {
    const audioTrack = new FakeTrack();
    const stream = new FakeStream([new FakeTrack()], [audioTrack]);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });

    const resources = await acquireVideoMedia({
      ...message,
      options: { quality: "720p", includeAudio: true },
    }, new AbortController().signal);

    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].createMediaStreamSource).toHaveBeenCalledWith(stream);
    expect(FakeAudioContext.instances[0].connect).toHaveBeenCalledWith(
      FakeAudioContext.instances[0].destination,
    );
    FakeAudioContext.instances[0].close.mockRejectedValueOnce(
      new Error("audio context already closed"),
    );
    resources.dispose();
    await Promise.resolve();
    expect(FakeAudioContext.instances[0].close).toHaveBeenCalledOnce();
  });

  it("stops a stream that resolves after startup was aborted", async () => {
    const acquisition = deferred<MediaStream>();
    const track = new FakeTrack();
    const stream = new FakeStream([track]);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(() => acquisition.promise) },
    });
    const controller = new AbortController();
    const pending = acquireVideoMedia(message, controller.signal);

    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    acquisition.resolve(stream as unknown as MediaStream);
    await vi.waitFor(() => expect(track.stop).toHaveBeenCalledOnce());
  });

  it("stops a late stream when acquisition begins with an already-aborted signal", async () => {
    const acquisition = deferred<MediaStream>();
    const track = new FakeTrack();
    const stream = new FakeStream([track]);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(() => acquisition.promise) },
    });
    const controller = new AbortController();
    controller.abort("user cancelled");

    const pending = acquireVideoMedia(message, controller.signal);

    await expect(pending).rejects.toMatchObject({
      name: "AbortError",
      message: "Video recording startup was canceled.",
    });
    acquisition.resolve(stream as unknown as MediaStream);
    await vi.waitFor(() => expect(track.stop).toHaveBeenCalledOnce());
  });

  it("falls back to the recorder-reported MIME type", async () => {
    FakeRecorder.isTypeSupported.mockReturnValue(false);
    const stream = new FakeStream([new FakeTrack()]);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });

    const resources = await acquireVideoMedia(message, new AbortController().signal);

    expect(resources.mimeType).toBe("video/webm");
    resources.dispose();
  });

  it("renders the selected crop and carries the optional audio track", async () => {
    const videoTrack = new FakeTrack();
    const audioTrack = new FakeTrack();
    const source = new FakeStream([videoTrack], [audioTrack]);
    const output = new FakeStream([new FakeTrack()]);
    const drawImage = vi.fn();
    let nextVideoFrame: VideoFrameRequestCallback | undefined;
    const video = Object.assign(new EventTarget(), {
      muted: false,
      playsInline: false,
      srcObject: null as MediaStream | null,
      readyState: HTMLMediaElement.HAVE_METADATA,
      videoWidth: 1_000,
      videoHeight: 600,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      requestVideoFrameCallback: vi.fn((callback: VideoFrameRequestCallback) => {
        nextVideoFrame = callback;
        return 42;
      }),
      cancelVideoFrameCallback: vi.fn(),
    });
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage })),
      captureStream: vi.fn(() => output),
    };
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => (
      tagName === "video" ? video : canvas
    ) as never);

    const renderer = await createRegionRenderer(
      source as unknown as MediaStream,
      { x: 0.1, y: 0.2, width: 0.5, height: 0.25 },
      true,
      new AbortController().signal,
    );

    expect(canvas.width).toBe(500);
    expect(canvas.height).toBe(150);
    expect(drawImage).toHaveBeenCalledWith(
      video,
      100,
      120,
      500,
      150,
      0,
      0,
      500,
      150,
    );
    expect(output.audioTracks).toContain(audioTrack);
    expect(drawImage).toHaveBeenCalledOnce();
    nextVideoFrame?.(0, {} as VideoFrameCallbackMetadata);
    expect(drawImage).toHaveBeenCalledTimes(2);
    renderer.dispose();
    nextVideoFrame?.(1, {} as VideoFrameCallbackMetadata);
    renderer.dispose();
    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(42);
  });

  it("stops the cropped output when copying an audio track fails", async () => {
    const source = new FakeStream([new FakeTrack()], [new FakeTrack()]);
    const outputTrack = new FakeTrack();
    const output = new FakeStream([outputTrack]);
    output.addTrack = vi.fn(() => {
      throw new Error("audio copy failed");
    });
    const video = Object.assign(new EventTarget(), {
      muted: false,
      playsInline: false,
      srcObject: null as MediaStream | null,
      readyState: HTMLMediaElement.HAVE_METADATA,
      videoWidth: 100,
      videoHeight: 100,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
    });
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage: vi.fn() })),
      captureStream: vi.fn(() => output),
    };
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => (
      tagName === "video" ? video : canvas
    ) as never);
    vi.spyOn(window, "requestAnimationFrame").mockReturnValue(9);

    await expect(createRegionRenderer(
      source as unknown as MediaStream,
      { x: 0, y: 0, width: 1, height: 1 },
      true,
      new AbortController().signal,
    )).rejects.toThrow("audio copy failed");

    expect(outputTrack.stop).toHaveBeenCalledOnce();
    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
  });

  it("uses requestAnimationFrame when video-frame callbacks are unavailable", async () => {
    const source = new FakeStream([new FakeTrack()]);
    const output = new FakeStream([new FakeTrack()]);
    const video = Object.assign(new EventTarget(), {
      muted: false,
      playsInline: false,
      srcObject: null as MediaStream | null,
      readyState: HTMLMediaElement.HAVE_METADATA,
      videoWidth: 100,
      videoHeight: 100,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
    });
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage: vi.fn() })),
      captureStream: vi.fn(() => output),
    };
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => (
      tagName === "video" ? video : canvas
    ) as never);
    const requestFrame = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(7);
    const cancelFrame = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const renderer = await createRegionRenderer(
      source as unknown as MediaStream,
      { x: 0, y: 0, width: 1, height: 1 },
      false,
      new AbortController().signal,
    );
    renderer.dispose();

    expect(requestFrame).toHaveBeenCalled();
    expect(cancelFrame).toHaveBeenCalledWith(7);
  });

  it("rejects missing tracks, invalid dimensions, and missing canvas contexts", async () => {
    await expect(createRegionRenderer(
      new FakeStream() as unknown as MediaStream,
      { x: 0, y: 0, width: 1, height: 1 },
      false,
      new AbortController().signal,
    )).rejects.toThrow("unavailable");

    const video = Object.assign(new EventTarget(), {
      muted: false,
      playsInline: false,
      srcObject: null as MediaStream | null,
      readyState: HTMLMediaElement.HAVE_METADATA,
      videoWidth: 0,
      videoHeight: 0,
      play: vi.fn(),
      pause: vi.fn(),
    });
    vi.spyOn(document, "createElement").mockReturnValue(video as never);
    await expect(createRegionRenderer(
      new FakeStream([new FakeTrack()]) as unknown as MediaStream,
      { x: 0, y: 0, width: 1, height: 1 },
      false,
      new AbortController().signal,
    )).rejects.toThrow("invalid dimensions");

    const validVideo = Object.assign(video, { videoWidth: 100, videoHeight: 100 });
    const canvas = { width: 0, height: 0, getContext: vi.fn(() => null) };
    (document.createElement as ReturnType<typeof vi.fn>).mockImplementation((tagName: string) => (
      tagName === "video" ? validVideo : canvas
    ));
    await expect(createRegionRenderer(
      new FakeStream([new FakeTrack()]) as unknown as MediaStream,
      { x: 0, y: 0, width: 1, height: 1 },
      false,
      new AbortController().signal,
    )).rejects.toThrow("renderer");
  });

  it("cleans metadata listeners after success, error, and abort", async () => {
    const ready = Object.assign(new EventTarget(), {
      readyState: 0,
    }) as HTMLVideoElement;
    const success = waitForVideoMetadata(ready, new AbortController().signal);
    ready.dispatchEvent(new Event("loadedmetadata"));
    await expect(success).resolves.toBeUndefined();

    const failed = Object.assign(new EventTarget(), {
      readyState: 0,
    }) as HTMLVideoElement;
    const error = waitForVideoMetadata(failed, new AbortController().signal);
    failed.dispatchEvent(new Event("error"));
    await expect(error).rejects.toThrow("initialized");

    const canceled = Object.assign(new EventTarget(), {
      readyState: 0,
    }) as HTMLVideoElement;
    const controller = new AbortController();
    const aborted = waitForVideoMetadata(canceled, controller.signal);
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: "AbortError" });
  });
});
