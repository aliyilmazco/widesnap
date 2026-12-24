import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createVideoRecorderController,
  VIDEO_ABORT_CLEANUP_TIMEOUT_MS,
  VIDEO_STARTUP_TIMEOUT_MS,
  VIDEO_STOP_EVENT_TIMEOUT_MS,
  VIDEO_TERMINAL_CLEANUP_TIMEOUT_MS,
  VIDEO_TERMINAL_ERROR_RETRY_DELAY_MS,
  VIDEO_TERMINAL_EVENT_ACK_TIMEOUT_MS,
  type VideoRecorderPorts,
} from "@/offscreen/videoRecorderController";
import { VIDEO_MAX_DURATION_MS } from "@/shared/videoCapture";
import { MessageType, type OffscreenStartVideoMessage } from "@/shared/types";
import type { VideoMediaResources } from "@/offscreen/videoMedia";

class FakeMediaRecorder extends EventTarget {
  state: RecordingState = "inactive";
  readonly mimeType = "video/webm;codecs=vp9";

  start = vi.fn(() => {
    this.state = "recording";
  });

  pause = vi.fn(() => {
    this.state = "paused";
  });

  resume = vi.fn(() => {
    this.state = "recording";
  });

  stop = vi.fn(() => {
    this.state = "inactive";
    this.dispatchEvent(new Event("stop"));
  });

  emitData(blob: Blob) {
    const event = new Event("dataavailable") as BlobEvent;
    Object.defineProperty(event, "data", { value: blob });
    this.dispatchEvent(event);
  }

  emitError(error: Error) {
    const event = new Event("error") as Event & { error: Error };
    Object.defineProperty(event, "error", { value: error });
    this.dispatchEvent(event);
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, reject, resolve };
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

describe("video recorder controller", () => {
  let recorder: FakeMediaRecorder;
  let resources: VideoMediaResources;
  let events: Array<Record<string, unknown>>;
  let timers: Map<number, { callback: () => void; delay: number }>;
  let nextTimer: number;
  let ports: VideoRecorderPorts;

  beforeEach(() => {
    recorder = new FakeMediaRecorder();
    resources = {
      recorder: recorder as unknown as MediaRecorder,
      stream: {} as MediaStream,
      recordingStream: {} as MediaStream,
      regionRenderer: null,
      audioContext: null,
      mimeType: recorder.mimeType,
      dispose: vi.fn(),
    };
    events = [];
    timers = new Map();
    nextTimer = 1;
    ports = {
      acquireMedia: vi.fn().mockResolvedValue(resources),
      appendChunk: vi.fn().mockResolvedValue(undefined),
      createThumbnail: vi.fn().mockResolvedValue("data:image/jpeg;base64,preview"),
      finalizeRecording: vi.fn().mockResolvedValue(undefined),
      deleteRecording: vi.fn().mockResolvedValue(undefined),
      publishEvent: vi.fn(async (event) => {
        events.push(event as unknown as Record<string, unknown>);
      }),
      now: vi.fn()
        .mockReturnValueOnce(1_000)
        .mockReturnValue(2_000),
      setTimer: vi.fn((callback: () => void, delay: number) => {
        const id = nextTimer++;
        timers.set(id, { callback, delay });
        return id;
      }),
      clearTimer: vi.fn((id: number) => {
        timers.delete(id);
      }),
    };
  });

  it("reports starting synchronously and transitions to recording", async () => {
    const acquisition = deferred<VideoMediaResources>();
    ports.acquireMedia = vi.fn(() => acquisition.promise);
    const controller = createVideoRecorderController(ports);

    const start = controller.start(message);
    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "starting",
    });
    acquisition.resolve(resources);
    await start;

    expect(recorder.start).toHaveBeenCalledWith(1_000);
    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "recording",
    });
    expect(events).toContainEqual(expect.objectContaining({ status: "recording" }));
  });

  it("rejects a concurrent start without replacing the active recorder", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await expect(controller.start({ ...message, recordingId: "video-2" }))
      .rejects.toThrow("already active");
    expect(controller.getState()?.recordingId).toBe(message.recordingId);
    expect(events).toContainEqual(expect.objectContaining({
      recordingId: "video-2",
      status: "error",
    }));
  });

  it("routes pause, resume, and stop through the active recorder", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "pause",
    });
    expect(controller.getState()?.status).toBe("paused");
    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "resume",
    });
    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });

    await vi.waitFor(() => {
      expect(ports.finalizeRecording).toHaveBeenCalledOnce();
      expect(resources.dispose).toHaveBeenCalledOnce();
    });
    expect(events.map((event) => event.status)).toEqual([
      "recording",
      "paused",
      "recording",
      "finalizing",
      "finalizing",
      "stopped",
    ]);
    expect(ports.finalizeRecording).toHaveBeenCalledWith(
      expect.objectContaining({ id: message.recordingId }),
      recorder.mimeType,
      ports.createThumbnail,
    );
    expect(controller.getState()).toBeNull();
  });

  it("keeps recording controls successful when status publication is unavailable", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    const publish = ports.publishEvent as ReturnType<typeof vi.fn>;
    publish.mockRejectedValue(new Error("worker publish failed"));

    await expect(controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "pause",
    })).resolves.toBeUndefined();
    expect(recorder.state).toBe("paused");

    await expect(controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "resume",
    })).resolves.toBeUndefined();
    expect(recorder.state).toBe("recording");

    await expect(controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    })).resolves.toBeUndefined();
    await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());

    expect(recorder.stop).toHaveBeenCalledOnce();
    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
  });

  it.each([
    ["pause", "paused"],
    ["resume", "recording"],
  ] as const)(
    "does not wait for a hung %s status publication",
    async (action, expectedState) => {
      const controller = createVideoRecorderController(ports);
      await controller.start(message);
      if (action === "resume") recorder.pause();
      const statusPublication = deferred<void>();
      (ports.publishEvent as ReturnType<typeof vi.fn>)
        .mockImplementation(() => statusPublication.promise);

      let settled = false;
      void controller.control({
        type: MessageType.OFFSCREEN_CONTROL_VIDEO,
        target: "offscreen",
        recordingId: message.recordingId,
        action,
      }).then(() => {
        settled = true;
      });
      await Promise.resolve();
      await Promise.resolve();

      expect(settled).toBe(true);
      expect(recorder.state).toBe(expectedState);
      expect(resources.dispose).not.toHaveBeenCalled();
      expect(ports.deleteRecording).not.toHaveBeenCalled();
    },
  );

  it("stops and finalizes without waiting for hung finalizing publications", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    const finalizingPublication = deferred<void>();
    (ports.publishEvent as ReturnType<typeof vi.fn>)
      .mockImplementation(async (event) => {
        events.push(event as unknown as Record<string, unknown>);
        if (event.status === "finalizing") return finalizingPublication.promise;
      });

    let settled = false;
    void controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    }).then(() => {
      settled = true;
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(settled).toBe(true);
    expect(recorder.stop).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.finalizeRecording).toHaveBeenCalledOnce();
    expect(ports.publishEvent).toHaveBeenCalledWith(expect.objectContaining({
      status: "stopped",
    }));
    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(controller.getState()).toBeNull();
  });

  it("disposes a finalized recording without waiting for a hung stopped publication", async () => {
    const stoppedPublication = deferred<void>();
    ports.publishEvent = vi.fn(async (event) => {
      events.push(event as unknown as Record<string, unknown>);
      if (event.status === "stopped") return stoppedPublication.promise;
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });

    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.finalizeRecording).toHaveBeenCalledOnce();
    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
    expect(controller.getState()).toBeNull();
  });

  it("restores a retryable recording when MediaRecorder.stop throws", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    recorder.stop.mockImplementationOnce(() => {
      throw new Error("recorder stop failed");
    });

    await expect(controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    })).rejects.toThrow("recorder stop failed");

    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "recording",
    });
    expect([...timers.values()]).toContainEqual({
      callback: expect.any(Function),
      delay: VIDEO_MAX_DURATION_MS - 1_000,
    });
    expect(resources.dispose).not.toHaveBeenCalled();
    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(events).not.toContainEqual(expect.objectContaining({
      status: "finalizing",
    }));

    await expect(controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    })).resolves.toBeUndefined();
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());

    expect(recorder.stop).toHaveBeenCalledTimes(2);
    expect(ports.finalizeRecording).toHaveBeenCalledOnce();
    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(controller.getState()).toBeNull();
  });

  it("fails a normal stop deterministically when MediaRecorder never emits stop", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    recorder.stop.mockImplementationOnce(() => {
      recorder.state = "inactive";
    });

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    const stopTimeout = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_STOP_EVENT_TIMEOUT_MS,
    );
    stopTimeout?.callback();

    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).toContainEqual(expect.objectContaining({
      recordingId: message.recordingId,
      status: "error",
    }));
    expect(controller.getState()).toBeNull();
  });

  it("marks an automatic recorder stop as finalizing while persistence is pending", async () => {
    const finalization = deferred<void>();
    (ports.finalizeRecording as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => finalization.promise);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    recorder.state = "inactive";
    recorder.dispatchEvent(new Event("stop"));
    await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());

    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "finalizing",
    });
    expect(events).toContainEqual(expect.objectContaining({ status: "finalizing" }));
    expect([...timers.values()]).not.toContainEqual(expect.objectContaining({
      delay: VIDEO_MAX_DURATION_MS,
    }));

    finalization.resolve();
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
  });

  it("orders non-empty chunks and waits for writes before finalizing", async () => {
    const firstWrite = deferred<void>();
    (ports.appendChunk as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => firstWrite.promise)
      .mockResolvedValue(undefined);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    recorder.emitData(new Blob([]));
    recorder.emitData(new Blob(["first"]));
    recorder.emitData(new Blob(["second"]));
    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await Promise.resolve();
    expect(ports.finalizeRecording).not.toHaveBeenCalled();

    firstWrite.resolve();
    await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());
    expect(ports.appendChunk).toHaveBeenNthCalledWith(
      1,
      message.recordingId,
      0,
      expect.any(Blob),
      1_000,
    );
    expect(ports.appendChunk).toHaveBeenNthCalledWith(
      2,
      message.recordingId,
      1,
      expect.any(Blob),
      1_000,
    );
  });

  it("stops automatically at the maximum duration", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    const timer = [...timers.values()].find(({ delay }) => delay === VIDEO_MAX_DURATION_MS);

    timer?.callback();

    await vi.waitFor(() => {
      expect(recorder.stop).toHaveBeenCalledOnce();
      expect(events).toContainEqual(expect.objectContaining({ status: "stopped" }));
    });
  });

  it("fails deterministically when the automatic maximum-duration stop throws", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    recorder.stop.mockImplementationOnce(() => {
      throw new Error("automatic stop failed");
    });
    const timer = [...timers.values()].find(({ delay }) => delay === VIDEO_MAX_DURATION_MS);

    timer?.callback();

    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).toContainEqual(expect.objectContaining({
      status: "error",
      error: "automatic stop failed",
    }));
    expect(controller.getState()).toBeNull();
  });

  it("cancels a pending start without publishing an error", async () => {
    ports.acquireMedia = vi.fn((_message, signal) => new Promise<VideoMediaResources>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }));
    const controller = createVideoRecorderController(ports);
    const start = controller.start(message);

    await controller.abort({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
    });

    await expect(start).rejects.toMatchObject({ name: "AbortError" });
    expect(controller.getState()).toBeNull();
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
  });

  it("handles a start canceled synchronously while media acquisition is registered", async () => {
    const acquisition = deferred<VideoMediaResources>();
    const controllerRef: {
      current: ReturnType<typeof createVideoRecorderController> | null;
    } = { current: null };
    ports.acquireMedia = vi.fn((_message, signal) => {
      void controllerRef.current!.abort({
        type: MessageType.OFFSCREEN_ABORT_VIDEO,
        target: "offscreen",
        recordingId: message.recordingId,
      });
      expect(signal.aborted).toBe(true);
      return acquisition.promise;
    });
    const controller = createVideoRecorderController(ports);
    controllerRef.current = controller;

    await expect(controller.start(message)).rejects.toMatchObject({ name: "AbortError" });
    acquisition.reject(new Error("late acquisition failure"));
    await Promise.resolve();

    expect(controller.getState()).toBeNull();
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
  });

  it("reports a media acquisition rejection before recorder ownership", async () => {
    ports.acquireMedia = vi.fn().mockRejectedValueOnce(new Error("screen permission denied"));
    const controller = createVideoRecorderController(ports);

    await expect(controller.start(message)).rejects.toThrow("screen permission denied");

    expect(resources.dispose).not.toHaveBeenCalled();
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).toContainEqual(expect.objectContaining({
      recordingId: message.recordingId,
      status: "error",
      error: "screen permission denied",
    }));
    expect(controller.getState()).toBeNull();
  });

  it.each(["resolves", "rejects"] as const)(
    "bounds pre-active startup cleanup and ignores it when it later %s",
    async (lateOutcome) => {
      const startupFailure = new Error("screen permission denied");
      const cleanup = deferred<void>();
      (ports.acquireMedia as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(startupFailure)
        .mockResolvedValue(resources);
      ports.deleteRecording = vi.fn(() => cleanup.promise);
      const controller = createVideoRecorderController(ports);
      const start = controller.start(message);

      await vi.waitFor(() => expect(ports.deleteRecording).toHaveBeenCalledOnce());
      const cleanupTimeout = [...timers.values()].find(
        ({ delay }) => delay === VIDEO_ABORT_CLEANUP_TIMEOUT_MS,
      );
      expect(cleanupTimeout).toBeDefined();
      cleanupTimeout?.callback();

      await expect(start).rejects.toBe(startupFailure);
      expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
      expect(controller.getState()).toBeNull();

      await expect(controller.start({
        ...message,
        recordingId: "video-2",
      })).resolves.toBeUndefined();

      if (lateOutcome === "resolves") cleanup.resolve();
      else cleanup.reject(new Error("late storage cleanup failure"));
      await new Promise((resolve) => window.setTimeout(resolve, 0));

      expect(ports.deleteRecording).toHaveBeenCalledTimes(1);
      expect(ports.deleteRecording).toHaveBeenNthCalledWith(1, message.recordingId);
      expect(controller.getState()).toEqual({
        recordingId: "video-2",
        status: "recording",
      });
    },
  );

  it("does not let a hung startup error publication block recovery", async () => {
    const startupFailure = new Error("screen permission denied");
    const errorPublication = deferred<void>();
    (ports.acquireMedia as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(startupFailure)
      .mockResolvedValue(resources);
    ports.publishEvent = vi.fn(async (event) => {
      events.push(event as unknown as Record<string, unknown>);
      if (event.status === "error") return errorPublication.promise;
    });
    const controller = createVideoRecorderController(ports);
    let receivedError: unknown;

    void controller.start(message).catch((error) => {
      receivedError = error;
    });

    await vi.waitFor(() => expect(receivedError).toBe(startupFailure));
    expect(controller.getState()).toBeNull();
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    await expect(controller.start({
      ...message,
      recordingId: "video-2",
    })).resolves.toBeUndefined();
    expect(controller.getState()).toEqual({
      recordingId: "video-2",
      status: "recording",
    });
  });

  it("times out a pending start, publishes one error, and permits another start", async () => {
    (ports.acquireMedia as ReturnType<typeof vi.fn>)
      .mockImplementationOnce((_message: OffscreenStartVideoMessage, signal: AbortSignal) => (
        new Promise<VideoMediaResources>((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        })
      ))
      .mockResolvedValue(resources);
    const controller = createVideoRecorderController(ports);
    const start = controller.start(message);
    const timeout = [...timers.values()].find(({ delay }) => delay === VIDEO_STARTUP_TIMEOUT_MS);

    timeout?.callback();

    await expect(start).rejects.toMatchObject({ name: "TimeoutError" });
    expect(events.filter((event) => event.status === "error")).toEqual([
      expect.objectContaining({
        recordingId: message.recordingId,
        error: "Video recording did not start within 15 seconds.",
      }),
    ]);
    await expect(controller.start({ ...message, recordingId: "video-2" })).resolves.toBeUndefined();
  });

  it("does not let a hung initial status publication block recorder startup", async () => {
    const recordingStatus = deferred<void>();
    ports.publishEvent = vi.fn(async (event) => {
      if (event.status === "recording") return recordingStatus.promise;
      events.push(event as unknown as Record<string, unknown>);
    });
    const controller = createVideoRecorderController(ports);
    await expect(controller.start(message)).resolves.toBeUndefined();

    expect(recorder.start).toHaveBeenCalledOnce();
    expect(resources.dispose).not.toHaveBeenCalled();
    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "recording",
    });
    expect([...timers.values()]).not.toContainEqual(expect.objectContaining({
      delay: VIDEO_STARTUP_TIMEOUT_MS,
    }));
  });

  it("cancels active media even when the initial status publication is still pending", async () => {
    const recordingStatus = deferred<void>();
    ports.publishEvent = vi.fn(async (event) => {
      if (event.status === "recording") return recordingStatus.promise;
      events.push(event as unknown as Record<string, unknown>);
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await controller.abort({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
    });

    expect(resources.dispose).toHaveBeenCalledOnce();
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
    expect(controller.getState()).toBeNull();
  });

  it("finishes active cancellation when delayed storage cleanup eventually settles", async () => {
    const recordingStatus = deferred<void>();
    const cleanup = deferred<void>();
    ports.publishEvent = vi.fn(async (event) => {
      if (event.status === "recording") return recordingStatus.promise;
      events.push(event as unknown as Record<string, unknown>);
    });
    ports.deleteRecording = vi.fn(() => cleanup.promise);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    const abort = controller.abort({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
    });
    await vi.waitFor(() => expect(ports.deleteRecording).toHaveBeenCalledOnce());
    cleanup.resolve();

    await abort;
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
  });

  it("disposes media that arrives after startup cancellation even when storage cleanup fails", async () => {
    const acquisition = deferred<VideoMediaResources>();
    ports.acquireMedia = vi.fn(() => acquisition.promise);
    (ports.deleteRecording as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("storage cleanup failed"));
    const controller = createVideoRecorderController(ports);
    const start = controller.start(message);
    const startResult = expect(start).rejects.toMatchObject({ name: "AbortError" });

    const abort = controller.abort({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
    });
    acquisition.resolve(resources);

    await abort;
    await startResult;
    expect(resources.dispose).toHaveBeenCalledOnce();
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
    expect(controller.getState()).toBeNull();
  });

  it("disposes an initialized recorder when MediaRecorder startup fails", async () => {
    recorder.start.mockImplementationOnce(() => {
      throw new Error("recorder start failed");
    });
    (ports.deleteRecording as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("storage cleanup failed"));
    const controller = createVideoRecorderController(ports);

    await expect(controller.start(message)).rejects.toThrow("recorder start failed");

    expect(resources.dispose).toHaveBeenCalledOnce();
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).toContainEqual(expect.objectContaining({
      recordingId: message.recordingId,
      status: "error",
      error: "recorder start failed",
    }));
    expect(controller.getState()).toBeNull();
  });

  it("keeps media when the initial recording status publication fails", async () => {
    ports.publishEvent = vi.fn(async (event) => {
      if (event.status === "recording") throw new Error("worker publish failed");
      events.push(event as unknown as Record<string, unknown>);
    });
    const controller = createVideoRecorderController(ports);

    await expect(controller.start(message)).resolves.toBeUndefined();

    expect(recorder.stop).not.toHaveBeenCalled();
    expect(resources.dispose).not.toHaveBeenCalled();
    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
    expect(controller.getState()?.status).toBe("recording");
  });

  it("fails and cleans up when a chunk write rejects", async () => {
    (ports.appendChunk as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("chunk storage failed"));
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    recorder.emitData(new Blob(["chunk"]));

    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).toContainEqual(expect.objectContaining({
      recordingId: message.recordingId,
      status: "error",
      error: "chunk storage failed",
    }));
    expect(controller.getState()).toBeNull();
  });

  it("bounds recorder-failure cleanup when stop never emits and writes never settle", async () => {
    const write = deferred<void>();
    (ports.appendChunk as ReturnType<typeof vi.fn>).mockImplementationOnce(() => write.promise);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    recorder.emitData(new Blob(["pending"]));
    recorder.stop.mockImplementationOnce(() => {
      recorder.state = "inactive";
    });

    recorder.emitError(new Error("recorder failed"));
    for (const timer of [...timers.values()].filter(
      ({ delay }) => delay === VIDEO_ABORT_CLEANUP_TIMEOUT_MS,
    )) {
      timer.callback();
    }
    await Promise.resolve();
    for (const timer of [...timers.values()].filter(
      ({ delay }) => delay === VIDEO_ABORT_CLEANUP_TIMEOUT_MS,
    )) {
      timer.callback();
    }

    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(controller.getState()).toBeNull();

    write.resolve();
    await vi.waitFor(() => {
      expect(ports.deleteRecording).toHaveBeenCalledTimes(2);
    });
  });

  it.each(["recorder", "chunk"] as const)(
    "bounds a hung %s failure publication and disposes after a durable retry ACK",
    async (failureKind) => {
      const errorPublication = deferred<void>();
      let errorPublications = 0;
      ports.publishEvent = vi.fn(async (event) => {
        events.push(event as unknown as Record<string, unknown>);
        if (event.status !== "error") return;
        errorPublications += 1;
        if (errorPublications === 1) return errorPublication.promise;
      });
      if (failureKind === "chunk") {
        (ports.appendChunk as ReturnType<typeof vi.fn>)
          .mockRejectedValueOnce(new Error("chunk storage failed"));
      }
      const controller = createVideoRecorderController(ports);
      await controller.start(message);

      if (failureKind === "recorder") {
        recorder.emitError(new Error("recorder failed"));
        recorder.emitError(new Error("duplicate recorder failure"));
      } else {
        recorder.emitData(new Blob(["chunk"]));
      }

      await vi.waitFor(() => expect(errorPublications).toBe(1));
      expect(resources.dispose).not.toHaveBeenCalled();
      expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
      expect(events).toContainEqual(expect.objectContaining({
        recordingId: message.recordingId,
        status: "error",
      }));

      const acknowledgementTimeout = [...timers.values()].find(
        ({ delay }) => delay === VIDEO_TERMINAL_EVENT_ACK_TIMEOUT_MS,
      );
      acknowledgementTimeout?.callback();

      await vi.waitFor(() => expect(errorPublications).toBe(2));
      await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
      expect(controller.getState()).toBeNull();
      errorPublication.resolve();
    },
  );

  it("retains stop-watchdog terminal ownership until the error is durably acknowledged", async () => {
    const firstAcknowledgement = deferred<void>();
    let errorPublications = 0;
    ports.publishEvent = vi.fn(async (event) => {
      events.push(event as unknown as Record<string, unknown>);
      if (event.status !== "error") return;
      errorPublications += 1;
      if (errorPublications === 1) return firstAcknowledgement.promise;
    });
    recorder.stop.mockImplementationOnce(() => {
      recorder.state = "inactive";
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    const stopEventTimeout = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_STOP_EVENT_TIMEOUT_MS,
    );
    stopEventTimeout?.callback();

    await vi.waitFor(() => expect(errorPublications).toBe(1));
    expect(resources.dispose).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "finalizing",
    });

    const acknowledgementTimeout = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_EVENT_ACK_TIMEOUT_MS,
    );
    acknowledgementTimeout?.callback();

    await vi.waitFor(() => expect(errorPublications).toBe(2));
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(controller.getState()).toBeNull();
    firstAcknowledgement.resolve();
  });

  it("still finalizes at maximum duration when status publication fails", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    const publish = ports.publishEvent as ReturnType<typeof vi.fn>;
    publish.mockImplementation(async (event: { status: string }) => {
      if (event.status === "finalizing") throw new Error("status publish failed");
      events.push(event);
    });
    const timer = [...timers.values()].find(({ delay }) => delay === VIDEO_MAX_DURATION_MS);

    timer?.callback();

    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(recorder.stop).toHaveBeenCalledOnce();
    expect(ports.finalizeRecording).toHaveBeenCalledOnce();
    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
    expect(events).toContainEqual(expect.objectContaining({ status: "stopped" }));
    expect(controller.getState()).toBeNull();
  });

  it("aborts an active recorder and deletes its partial storage", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    (ports.deleteRecording as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("storage cleanup failed"));

    await controller.abort({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
    });

    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(resources.dispose).toHaveBeenCalledOnce();
    expect(controller.getState()).toBeNull();
  });

  it("bounds active abort cleanup when MediaRecorder never emits stop", async () => {
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    recorder.stop.mockImplementationOnce(() => {
      recorder.state = "inactive";
    });

    const abort = controller.abort({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
    });
    const cleanupTimeout = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_ABORT_CLEANUP_TIMEOUT_MS,
    );
    cleanupTimeout?.callback();

    await expect(abort).resolves.toBeUndefined();
    expect(resources.dispose).toHaveBeenCalledOnce();
    expect(controller.getState()).toBeNull();
  });

  it("keeps the recorder finalizing until storage completes and cleans up a finalize failure", async () => {
    const finalization = deferred<void>();
    (ports.finalizeRecording as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => finalization.promise);
    (ports.deleteRecording as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("storage cleanup failed"));
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());
    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "finalizing",
    });

    finalization.reject(new Error("finalization failed"));
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(events).toContainEqual(expect.objectContaining({
      recordingId: message.recordingId,
      status: "error",
      error: "finalization failed",
    }));
    expect(controller.getState()).toBeNull();
  });

  it("keeps terminal ownership until a retried error event receives a durable acknowledgement", async () => {
    const finalization = deferred<void>();
    const firstErrorAcknowledgement = deferred<void>();
    let errorPublications = 0;
    (ports.finalizeRecording as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => finalization.promise);
    ports.publishEvent = vi.fn(async (event) => {
      events.push(event as unknown as Record<string, unknown>);
      if (event.status !== "error") return;
      errorPublications += 1;
      if (errorPublications === 1) return firstErrorAcknowledgement.promise;
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());

    finalization.reject(new Error("finalization failed"));
    await vi.waitFor(() => expect(errorPublications).toBe(1));
    expect(resources.dispose).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "finalizing",
    });

    const acknowledgementTimeout = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_EVENT_ACK_TIMEOUT_MS,
    );
    acknowledgementTimeout?.callback();

    await vi.waitFor(() => expect(errorPublications).toBe(2));
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(controller.getState()).toBeNull();

    firstErrorAcknowledgement.resolve();
    await Promise.resolve();
    expect(errorPublications).toBe(2);
  });

  it("retains a failed finalization and retries later when the bounded ACK round fails", async () => {
    const finalization = deferred<void>();
    const stalledAcknowledgements = [deferred<void>(), deferred<void>()];
    let errorPublications = 0;
    (ports.finalizeRecording as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => finalization.promise);
    ports.publishEvent = vi.fn(async (event) => {
      events.push(event as unknown as Record<string, unknown>);
      if (event.status !== "error") return;
      const publication = errorPublications++;
      if (publication < stalledAcknowledgements.length) {
        return stalledAcknowledgements[publication].promise;
      }
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());

    finalization.reject(new Error("finalization failed"));
    await vi.waitFor(() => expect(errorPublications).toBe(1));
    [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_EVENT_ACK_TIMEOUT_MS,
    )?.callback();
    await vi.waitFor(() => expect(errorPublications).toBe(2));
    [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_EVENT_ACK_TIMEOUT_MS,
    )?.callback();

    expect(resources.dispose).not.toHaveBeenCalled();
    expect(controller.getState()?.status).toBe("finalizing");
    await vi.waitFor(() => {
      expect([...timers.values()].find(
        ({ delay }) => delay === VIDEO_TERMINAL_ERROR_RETRY_DELAY_MS,
      )).toBeDefined();
    });
    const recoveryTimer = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_ERROR_RETRY_DELAY_MS,
    );
    recoveryTimer?.callback();

    await vi.waitFor(() => expect(errorPublications).toBe(3));
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(controller.getState()).toBeNull();
  });

  it.each(["abort", "fail"] as const)(
    "deletes a recording again when finalization commits after %s",
    async (termination) => {
      const finalization = deferred<void>();
      (ports.finalizeRecording as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => finalization.promise);
      const controller = createVideoRecorderController(ports);
      await controller.start(message);

      await controller.control({
        type: MessageType.OFFSCREEN_CONTROL_VIDEO,
        target: "offscreen",
        recordingId: message.recordingId,
        action: "stop",
      });
      await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());

      if (termination === "abort") {
        await controller.abort({
          type: MessageType.OFFSCREEN_ABORT_VIDEO,
          target: "offscreen",
          recordingId: message.recordingId,
        });
      } else {
        await controller.fail(message.recordingId, new Error("recording failed"));
      }
      expect(ports.deleteRecording).toHaveBeenCalledTimes(1);

      finalization.resolve();

      await vi.waitFor(() => expect(ports.deleteRecording).toHaveBeenCalledTimes(2));
      expect(ports.deleteRecording).toHaveBeenNthCalledWith(1, message.recordingId);
      expect(ports.deleteRecording).toHaveBeenNthCalledWith(2, message.recordingId);
      expect(events).not.toContainEqual(expect.objectContaining({ status: "stopped" }));
      expect(controller.getState()).toBeNull();
    },
  );

  it.each(["abort", "fail"] as const)(
    "ignores data emitted after an active recorder is disposed by %s",
    async (termination) => {
      const controller = createVideoRecorderController(ports);
      await controller.start(message);

      if (termination === "abort") {
        await controller.abort({
          type: MessageType.OFFSCREEN_ABORT_VIDEO,
          target: "offscreen",
          recordingId: message.recordingId,
        });
      } else {
        await controller.fail(message.recordingId, new Error("recording failed"));
      }
      (ports.appendChunk as ReturnType<typeof vi.fn>).mockClear();

      recorder.emitData(new Blob(["late chunk"]));
      await Promise.resolve();

      expect(ports.appendChunk).not.toHaveBeenCalled();
      expect(controller.getState()).toBeNull();
    },
  );

  it("ignores data from a disposed recorder after a new recorder becomes active", async () => {
    const nextRecorder = new FakeMediaRecorder();
    const nextResources: VideoMediaResources = {
      recorder: nextRecorder as unknown as MediaRecorder,
      stream: {} as MediaStream,
      recordingStream: {} as MediaStream,
      regionRenderer: null,
      audioContext: null,
      mimeType: nextRecorder.mimeType,
      dispose: vi.fn(),
    };
    (ports.acquireMedia as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(resources)
      .mockResolvedValueOnce(nextResources);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    await controller.start({ ...message, recordingId: "video-2" });
    (ports.appendChunk as ReturnType<typeof vi.fn>).mockClear();

    recorder.emitData(new Blob(["late chunk"]));
    await Promise.resolve();

    expect(ports.appendChunk).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      recordingId: "video-2",
      status: "recording",
    });
  });

  it("ignores data while failure cleanup is still pending on the current recorder", async () => {
    const cleanup = deferred<void>();
    ports.deleteRecording = vi.fn(() => cleanup.promise);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    const failure = controller.fail(message.recordingId, new Error("recording failed"));
    await vi.waitFor(() => expect(ports.deleteRecording).toHaveBeenCalledOnce());
    expect(resources.dispose).not.toHaveBeenCalled();
    (ports.appendChunk as ReturnType<typeof vi.fn>).mockClear();

    recorder.emitData(new Blob(["late chunk"]));
    await Promise.resolve();

    expect(ports.appendChunk).not.toHaveBeenCalled();
    cleanup.resolve();
    await failure;
  });

  it("ignores data emitted reentrantly while the current recorder is being disposed", async () => {
    resources.dispose = vi.fn(() => {
      recorder.emitData(new Blob(["late chunk"]));
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    (ports.appendChunk as ReturnType<typeof vi.fn>).mockClear();

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());

    expect(ports.appendChunk).not.toHaveBeenCalled();
    expect(ports.deleteRecording).not.toHaveBeenCalled();
  });

  it("ignores a recorder error emitted reentrantly after successful finalization", async () => {
    resources.dispose = vi.fn(() => {
      recorder.emitError(new Error("late recorder error"));
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
    expect(controller.getState()).toBeNull();
  });

  it("ignores an old recorder error after its replacement becomes active", async () => {
    const nextRecorder = new FakeMediaRecorder();
    const nextResources: VideoMediaResources = {
      recorder: nextRecorder as unknown as MediaRecorder,
      stream: {} as MediaStream,
      recordingStream: {} as MediaStream,
      regionRenderer: null,
      audioContext: null,
      mimeType: nextRecorder.mimeType,
      dispose: vi.fn(),
    };
    (ports.acquireMedia as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(resources)
      .mockResolvedValueOnce(nextResources);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    await controller.start({ ...message, recordingId: "video-2" });
    (ports.deleteRecording as ReturnType<typeof vi.fn>).mockClear();

    recorder.emitError(new Error("late recorder error"));
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    expect(ports.deleteRecording).not.toHaveBeenCalled();
    expect(events).not.toContainEqual(expect.objectContaining({
      recordingId: message.recordingId,
      status: "error",
    }));
    expect(controller.getState()).toEqual({
      recordingId: "video-2",
      status: "recording",
    });
  });

  it("does not duplicate cleanup when a post-commit delete crosses the terminal deadline", async () => {
    const finalization = deferred<void>();
    const postCommitDelete = deferred<void>();
    (ports.finalizeRecording as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => finalization.promise);
    (ports.deleteRecording as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(() => postCommitDelete.promise)
      .mockResolvedValue(undefined);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());
    await controller.abort({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
    });
    expect(ports.deleteRecording).toHaveBeenCalledOnce();

    finalization.resolve();
    await vi.waitFor(() => expect(ports.deleteRecording).toHaveBeenCalledTimes(2));
    const terminalTimeout = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_CLEANUP_TIMEOUT_MS,
    );
    terminalTimeout?.callback();
    await Promise.resolve();
    await Promise.resolve();
    expect(events).not.toContainEqual(expect.objectContaining({
      status: "error",
    }));

    expect(ports.deleteRecording).toHaveBeenCalledTimes(2);
    postCommitDelete.resolve();
    await postCommitDelete.promise;
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    expect(ports.deleteRecording).toHaveBeenCalledTimes(2);
    expect(ports.deleteRecording).toHaveBeenNthCalledWith(1, message.recordingId);
    expect(ports.deleteRecording).toHaveBeenNthCalledWith(2, message.recordingId);
  });

  it("bounds finalization when a chunk write never settles and cleans up late writes", async () => {
    const write = deferred<void>();
    (ports.appendChunk as ReturnType<typeof vi.fn>).mockImplementationOnce(() => write.promise);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);
    recorder.emitData(new Blob(["pending"]));

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    const terminalTimeout = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_CLEANUP_TIMEOUT_MS,
    );
    terminalTimeout?.callback();

    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.finalizeRecording).not.toHaveBeenCalled();
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).toContainEqual(expect.objectContaining({ status: "error" }));
    expect(controller.getState()).toBeNull();

    write.resolve();
    await vi.waitFor(() => expect(ports.deleteRecording).toHaveBeenCalledTimes(2));
  });

  it.each(["resolves", "rejects"] as const)(
    "bounds a hung finalization and deletes storage when it later %s",
    async (lateOutcome) => {
    const finalization = deferred<void>();
    (ports.finalizeRecording as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => finalization.promise);
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: message.recordingId,
      action: "stop",
    });
    await vi.waitFor(() => expect(ports.finalizeRecording).toHaveBeenCalledOnce());
    const terminalTimeout = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_CLEANUP_TIMEOUT_MS,
    );
    terminalTimeout?.callback();

    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.deleteRecording).toHaveBeenCalledOnce();
    expect(events).toContainEqual(expect.objectContaining({ status: "error" }));
    expect(controller.getState()).toBeNull();

    if (lateOutcome === "resolves") finalization.resolve();
    else finalization.reject(new Error("late finalization failure"));
    await vi.waitFor(() => expect(ports.deleteRecording).toHaveBeenCalledTimes(2));
    expect(events).not.toContainEqual(expect.objectContaining({ status: "stopped" }));
    },
  );

  it.each(["finalizing", "stopped"] as const)(
    "retains a completed recording when the terminal %s publication fails",
    async (failedStatus) => {
      let finalizingCount = 0;
      let failureTriggered = false;
      ports.publishEvent = vi.fn(async (event) => {
        if (event.status === "finalizing") {
          finalizingCount += 1;
          if (failedStatus === "finalizing" && finalizingCount === 2) {
            failureTriggered = true;
            throw new Error("terminal publish failed");
          }
        }
        if (failedStatus === "stopped" && event.status === "stopped") {
          failureTriggered = true;
          throw new Error("terminal publish failed");
        }
        events.push(event as unknown as Record<string, unknown>);
      });
      const controller = createVideoRecorderController(ports);
      await controller.start(message);

      await controller.control({
        type: MessageType.OFFSCREEN_CONTROL_VIDEO,
        target: "offscreen",
        recordingId: message.recordingId,
        action: "stop",
      });
      await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());

      expect(ports.finalizeRecording).toHaveBeenCalledOnce();
      expect(failureTriggered).toBe(true);
      expect(ports.publishEvent).toHaveBeenCalledWith(expect.objectContaining({
        status: failedStatus,
      }));
      expect(ports.deleteRecording).not.toHaveBeenCalled();
      expect(events).not.toContainEqual(expect.objectContaining({ status: "error" }));
      if (failedStatus === "finalizing") {
        expect(events).toContainEqual(expect.objectContaining({ status: "stopped" }));
      }
      expect(controller.getState()).toBeNull();
    },
  );

  it("still disposes an active recorder when MediaRecorder.stop throws during failure", async () => {
    recorder.stop.mockImplementationOnce(() => {
      throw new Error("recorder stop failed");
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    await controller.fail(message.recordingId, "non-error failure");

    expect(resources.dispose).toHaveBeenCalledOnce();
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(events).toContainEqual(expect.objectContaining({
      recordingId: message.recordingId,
      status: "error",
      error: "Video recording failed.",
    }));
    expect(controller.getState()).toBeNull();
  });

  it("retains failure ownership until a later error publication succeeds", async () => {
    const publish = ports.publishEvent as ReturnType<typeof vi.fn>;
    let errorPublications = 0;
    publish.mockImplementation(async (event: { status: string }) => {
      if (event.status === "error") {
        errorPublications += 1;
        if (errorPublications <= 2) throw new Error("worker unavailable");
      }
      events.push(event);
    });
    const controller = createVideoRecorderController(ports);
    await controller.start(message);

    recorder.emitError(new Error("recorder failed"));

    await vi.waitFor(() => expect(errorPublications).toBe(2));
    expect(resources.dispose).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      recordingId: message.recordingId,
      status: "finalizing",
    });
    const retryTimer = [...timers.values()].find(
      ({ delay }) => delay === VIDEO_TERMINAL_ERROR_RETRY_DELAY_MS,
    );
    retryTimer?.callback();

    await vi.waitFor(() => expect(errorPublications).toBe(3));
    await vi.waitFor(() => expect(resources.dispose).toHaveBeenCalledOnce());
    expect(ports.deleteRecording).toHaveBeenCalledWith(message.recordingId);
    expect(controller.getState()).toBeNull();
  });

  it("reports command failures and deletes orphan abort targets", async () => {
    const controller = createVideoRecorderController(ports);

    await expect(controller.control({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: "missing",
      action: "stop",
    })).rejects.toThrow("unavailable");
    await controller.fail("missing", new Error("control failed"));
    (ports.deleteRecording as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("storage cleanup failed"));
    await controller.abort({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: "orphan",
    });

    expect(events).toContainEqual(expect.objectContaining({
      recordingId: "missing",
      status: "error",
    }));
    expect(ports.deleteRecording).toHaveBeenCalledWith("orphan");
  });
});
