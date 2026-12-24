import {
  appendVideoChunk,
  deleteVideoRecording,
  finalizeVideoRecording,
} from "@/shared/videoStorage";
import { createVideoThumbnail } from "./videoThumbnail";
import {
  VIDEO_CHUNK_TIMESLICE_MS,
  VIDEO_MAX_DURATION_MS,
} from "@/shared/videoCapture";
import {
  MessageType,
  type OffscreenAbortVideoMessage,
  type OffscreenControlVideoMessage,
  type OffscreenStartVideoMessage,
  type OffscreenVideoEventMessage,
  type OffscreenVideoState,
} from "@/shared/types";
import {
  acquireVideoMedia,
  type VideoMediaResources,
} from "./videoMedia";
import { publishOffscreenVideoEvent } from "./videoRecorderMessaging";

export const VIDEO_STARTUP_TIMEOUT_MS = 15_000;
export const VIDEO_ABORT_CLEANUP_TIMEOUT_MS = 2_000;
export const VIDEO_STOP_EVENT_TIMEOUT_MS = 5_000;
export const VIDEO_TERMINAL_CLEANUP_TIMEOUT_MS = 60_000;
export const VIDEO_TERMINAL_EVENT_ACK_TIMEOUT_MS = 2_000;
export const VIDEO_TERMINAL_ERROR_RETRY_DELAY_MS = 1_000;
const VIDEO_TERMINAL_ERROR_ACK_ATTEMPTS = 2;

export interface VideoRecorderPorts {
  acquireMedia: (
    message: OffscreenStartVideoMessage,
    signal: AbortSignal,
  ) => Promise<VideoMediaResources>;
  appendChunk: typeof appendVideoChunk;
  createThumbnail: typeof createVideoThumbnail;
  finalizeRecording: typeof finalizeVideoRecording;
  deleteRecording: typeof deleteVideoRecording;
  publishEvent: (message: OffscreenVideoEventMessage) => Promise<void>;
  now: () => number;
  setTimer: (callback: () => void, delay: number) => number;
  clearTimer: (timer: number) => void;
}

export interface VideoRecorderController {
  abort: (message: OffscreenAbortVideoMessage) => Promise<void>;
  control: (message: OffscreenControlVideoMessage) => Promise<void>;
  fail: (recordingId: string, error: unknown) => Promise<void>;
  getState: () => OffscreenVideoState | null;
  start: (message: OffscreenStartVideoMessage) => Promise<void>;
}

interface ActiveRecorder {
  readonly id: string;
  readonly message: OffscreenStartVideoMessage;
  readonly media: VideoMediaResources;
  readonly startedAt: number;
  readonly pendingWrites: Set<Promise<void>>;
  maxDurationTimer: number;
  stopEventTimer: number;
  terminalErrorRetryTimer: number;
  nextSequence: number;
  stopping: boolean;
  stopEventReceived: boolean;
  finalizingStarted: boolean;
  postCommitCleanup: "idle" | "scheduled" | "started";
  failed: boolean;
  disposed: boolean;
}

interface PendingRecorder {
  readonly id: string;
  readonly controller: AbortController;
  completion: Promise<void>;
  startupTimer: number;
  abortKind: "user" | "timeout" | null;
}

const defaultPorts: VideoRecorderPorts = {
  acquireMedia: acquireVideoMedia,
  appendChunk: appendVideoChunk,
  createThumbnail: createVideoThumbnail,
  finalizeRecording: finalizeVideoRecording,
  deleteRecording: deleteVideoRecording,
  publishEvent: publishOffscreenVideoEvent,
  now: Date.now,
  setTimer: (callback, delay) => window.setTimeout(callback, delay),
  clearTimer: (timer) => window.clearTimeout(timer),
};

export function createVideoRecorderController(
  overrides: Partial<VideoRecorderPorts> = {},
): VideoRecorderController {
  const ports = { ...defaultPorts, ...overrides };
  let activeRecorder: ActiveRecorder | null = null;
  let pendingRecorder: PendingRecorder | null = null;

  function getState(): OffscreenVideoState | null {
    if (pendingRecorder) {
      return { recordingId: pendingRecorder.id, status: "starting" };
    }
    if (!activeRecorder) return null;
    return {
      recordingId: activeRecorder.id,
      status: activeRecorder.stopping
        ? "finalizing"
        : activeRecorder.media.recorder.state === "paused"
          ? "paused"
          : "recording",
    };
  }

  function start(message: OffscreenStartVideoMessage): Promise<void> {
    if (activeRecorder || pendingRecorder) {
      const error = new Error("A video recorder is already active.");
      publishError(message.recordingId, error);
      return Promise.reject(error);
    }

    const pending: PendingRecorder = {
      id: message.recordingId,
      controller: new AbortController(),
      completion: Promise.resolve(),
      startupTimer: 0,
      abortKind: null,
    };
    pendingRecorder = pending;
    pending.startupTimer = ports.setTimer(() => {
      if (pendingRecorder !== pending || pending.controller.signal.aborted) return;
      pending.abortKind = "timeout";
      pending.controller.abort(
        new DOMException("Video recording startup timed out.", "TimeoutError"),
      );
    }, VIDEO_STARTUP_TIMEOUT_MS);
    pending.completion = initializeRecording(message, pending);
    return pending.completion;
  }

  async function initializeRecording(
    message: OffscreenStartVideoMessage,
    pending: PendingRecorder,
  ): Promise<void> {
    let media: VideoMediaResources | null = null;
    let active: ActiveRecorder | null = null;
    try {
      media = await acquireMediaAbortably(message, pending);
      if (pending.controller.signal.aborted) {
        throw pending.controller.signal.reason;
      }

      active = {
        id: message.recordingId,
        message,
        media,
        startedAt: ports.now(),
        pendingWrites: new Set(),
        maxDurationTimer: 0,
        stopEventTimer: 0,
        terminalErrorRetryTimer: 0,
        nextSequence: 0,
        stopping: false,
        stopEventReceived: false,
        finalizingStarted: false,
        postCommitCleanup: "idle",
        failed: false,
        disposed: false,
      };
      activeRecorder = active;
      bindRecorderEvents(active);
      media.recorder.start(VIDEO_CHUNK_TIMESLICE_MS);
      armMaxDurationTimer(active);
      // Recorder ownership is established by the OFFSCREEN_START_VIDEO reply.
      // This event only mirrors status into session/UI state and must never
      // destroy media when the service worker transport is briefly unavailable.
      publishStatus(active.id, "recording");
    } catch (error) {
      if (active) {
        active.failed = true;
        active.stopping = true;
        ports.clearTimer(active.maxDurationTimer);
        try {
          await cleanupFailedActive(active);
          if (pending.abortKind !== "user") {
            publishError(active.id, startupError(pending, error));
          }
        } finally {
          disposeActive(active);
        }
      } else {
        media?.dispose();
        await deleteRecordingBounded(message.recordingId);
        if (pending.abortKind !== "user") {
          publishError(message.recordingId, startupError(pending, error));
        }
      }
      throw error;
    } finally {
      ports.clearTimer(pending.startupTimer);
      if (pendingRecorder === pending) pendingRecorder = null;
    }
  }

  function bindRecorderEvents(active: ActiveRecorder): void {
    const recorder = active.media.recorder;
    recorder.addEventListener("dataavailable", (event) => {
      if (active.failed || active.disposed || activeRecorder !== active) return;
      if (!event.data || event.data.size === 0) return;
      const sequence = active.nextSequence++;
      const write = ports.appendChunk(
        active.id,
        sequence,
        event.data,
        active.startedAt,
      )
        .catch((error) => {
          void failActive(active, error);
        })
        .finally(() => active.pendingWrites.delete(write));
      active.pendingWrites.add(write);
    });
    recorder.addEventListener("stop", () => {
      if (active.failed || active.disposed || activeRecorder !== active) return;
      active.stopEventReceived = true;
      ports.clearTimer(active.stopEventTimer);
      const wasStopping = active.stopping;
      active.stopping = true;
      ports.clearTimer(active.maxDurationTimer);
      if (!wasStopping) publishStatus(active.id, "finalizing");
      if (active.finalizingStarted) return;
      active.finalizingStarted = true;
      void finalizeActive(active);
    });
    recorder.addEventListener("error", (event) => {
      if (active.failed || active.disposed || activeRecorder !== active) return;
      void failActive(
        active,
        event.error || new Error("Video recorder failed."),
      );
    });
  }

  async function control(message: OffscreenControlVideoMessage): Promise<void> {
    const active = activeRecorder;
    if (!active || active.id !== message.recordingId) {
      throw new Error("The active video recorder is unavailable.");
    }

    if (message.action === "pause" && active.media.recorder.state === "recording") {
      active.media.recorder.pause();
      publishStatus(active.id, "paused");
      return;
    }
    if (message.action === "resume" && active.media.recorder.state === "paused") {
      active.media.recorder.resume();
      publishStatus(active.id, "recording");
      return;
    }
    if (message.action === "stop") await stopRecording(active);
  }

  async function abort(message: OffscreenAbortVideoMessage): Promise<void> {
    const pending = pendingRecorder;
    if (pending?.id === message.recordingId) {
      if (!pending.controller.signal.aborted) {
        pending.abortKind = "user";
        ports.clearTimer(pending.startupTimer);
        pending.controller.abort(
          new DOMException("Video recording startup was canceled.", "AbortError"),
        );
      }
      const completed = await waitForCleanupWithin(pending.completion);
      if (!completed) {
        const active = activeRecorder;
        if (active?.id === message.recordingId) {
          active.failed = true;
          disposeActive(active);
        }
        if (pendingRecorder === pending) pendingRecorder = null;
      }
      return;
    }

    const active = activeRecorder;
    if (!active || active.id !== message.recordingId) {
      await waitForCleanupWithin(ports.deleteRecording(message.recordingId));
      return;
    }
    active.failed = true;
    active.stopping = true;
    ports.clearTimer(active.maxDurationTimer);
    try {
      await cleanupFailedActive(active);
    } finally {
      disposeActive(active);
    }
  }

  async function acquireMediaAbortably(
    message: OffscreenStartVideoMessage,
    pending: PendingRecorder,
  ): Promise<VideoMediaResources> {
    const acquisition = ports.acquireMedia(message, pending.controller.signal);
    try {
      return await waitForAbortable(acquisition, pending.controller.signal);
    } catch (error) {
      if (pending.controller.signal.aborted) {
        void acquisition.then(
          (lateMedia) => lateMedia.dispose(),
          () => undefined,
        );
      }
      throw error;
    }
  }

  async function stopRecording(active: ActiveRecorder): Promise<void> {
    if (active.stopping || active.media.recorder.state === "inactive") return;
    active.stopping = true;
    active.stopEventReceived = false;
    ports.clearTimer(active.maxDurationTimer);
    try {
      active.media.recorder.stop();
      publishStatus(active.id, "finalizing");
      if (!active.stopEventReceived) {
        active.stopEventTimer = ports.setTimer(() => {
          if (
            activeRecorder !== active
            || active.failed
            || active.stopEventReceived
          ) return;
          void failActive(
            active,
            new Error("The video recorder did not finish stopping."),
          );
        }, VIDEO_STOP_EVENT_TIMEOUT_MS);
      }
    } catch (error) {
      active.stopping = false;
      active.stopEventReceived = false;
      ports.clearTimer(active.stopEventTimer);
      const elapsed = Math.max(0, ports.now() - active.startedAt);
      armMaxDurationTimer(
        active,
        Math.max(0, VIDEO_MAX_DURATION_MS - elapsed),
      );
      throw error;
    }
  }

  function armMaxDurationTimer(
    active: ActiveRecorder,
    delay = VIDEO_MAX_DURATION_MS,
  ): void {
    active.maxDurationTimer = ports.setTimer(() => {
      void stopRecording(active).catch((error) => failActive(active, error));
    }, delay);
  }

  async function finalizeActive(active: ActiveRecorder): Promise<void> {
    if (active.failed || activeRecorder !== active) return;
    const terminalWork = persistActiveRecording(active);
    let dispose = true;
    try {
      const outcome = await waitForWorkWithin(
        terminalWork,
        VIDEO_TERMINAL_CLEANUP_TIMEOUT_MS,
      );
      if (!outcome.completed) {
        active.failed = true;
        if (active.postCommitCleanup === "idle") {
          schedulePostCommitDelete(active, terminalWork);
          await deleteRecordingBounded(active.id);
        }
        dispose = await acknowledgeTerminalError(
          active,
          new Error("Video recording finalization timed out."),
        );
        return;
      }
      if (!outcome.value || active.failed || activeRecorder !== active) return;
      // The first finalizing event is published after MediaRecorder accepts stop().
      // This post-persistence duplicate is best-effort and must not prevent handoff.
      publishStatus(active.id, "finalizing");
      publishStatus(active.id, "stopped");
    } catch (error) {
      active.failed = true;
      await deleteRecordingBounded(active.id);
      dispose = await acknowledgeTerminalError(active, error);
    } finally {
      if (dispose) disposeActive(active);
    }
  }

  async function persistActiveRecording(active: ActiveRecorder): Promise<boolean> {
    await Promise.all(active.pendingWrites);
    if (active.failed || active.disposed || activeRecorder !== active) return false;
    await ports.finalizeRecording({
      id: active.id,
      createdAt: active.startedAt,
      completedAt: ports.now(),
      title: active.message.title,
      url: active.message.url,
      options: active.message.options,
    }, active.media.mimeType, ports.createThumbnail);
    if (active.failed || active.disposed || activeRecorder !== active) {
      await deletePostCommitRecordingOnce(active);
      return false;
    }
    return true;
  }

  async function fail(recordingId: string, error: unknown): Promise<void> {
    const active = activeRecorder;
    if (active?.id === recordingId) {
      await failActive(active, error);
      return;
    }
    publishError(recordingId, error);
  }

  async function failActive(active: ActiveRecorder, error: unknown): Promise<void> {
    if (active.failed) return;
    active.failed = true;
    active.stopping = true;
    ports.clearTimer(active.maxDurationTimer);
    let dispose = true;
    try {
      await cleanupFailedActive(active);
      dispose = await acknowledgeTerminalError(active, error);
    } finally {
      if (dispose) disposeActive(active);
    }
  }

  async function acknowledgeTerminalError(
    active: ActiveRecorder,
    error: unknown,
  ): Promise<boolean> {
    const acknowledged = await publishTerminalErrorWithRetry(active, error);
    if (!acknowledged) scheduleTerminalErrorRecovery(active, error);
    return acknowledged;
  }

  async function publishTerminalErrorWithRetry(
    active: ActiveRecorder,
    error: unknown,
  ): Promise<boolean> {
    const message = createErrorEvent(active.id, error);
    for (let attempt = 0; attempt < VIDEO_TERMINAL_ERROR_ACK_ATTEMPTS; attempt += 1) {
      if (active.disposed || activeRecorder !== active) return false;
      try {
        const publication = ports.publishEvent(message);
        const outcome = await waitForWorkWithin(
          publication,
          VIDEO_TERMINAL_EVENT_ACK_TIMEOUT_MS,
        );
        if (outcome.completed) return true;
      } catch {
        // The background rejected or could not durably acknowledge this event.
      }
    }
    return false;
  }

  function scheduleTerminalErrorRecovery(
    active: ActiveRecorder,
    error: unknown,
  ): void {
    if (
      active.terminalErrorRetryTimer
      || active.disposed
      || activeRecorder !== active
    ) return;
    active.terminalErrorRetryTimer = ports.setTimer(() => {
      active.terminalErrorRetryTimer = 0;
      if (active.disposed || activeRecorder !== active) return;
      void publishTerminalErrorWithRetry(active, error).then((acknowledged) => {
        if (active.disposed || activeRecorder !== active) return;
        if (acknowledged) {
          disposeActive(active);
          return;
        }
        scheduleTerminalErrorRecovery(active, error);
      });
    }, VIDEO_TERMINAL_ERROR_RETRY_DELAY_MS);
  }

  async function stopRecorderForFailure(recorder: MediaRecorder): Promise<void> {
    if (recorder.state === "inactive") return;
    await waitForCleanupWithin(new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
      try {
        recorder.stop();
      } catch {
        resolve();
      }
    }));
  }

  async function cleanupFailedActive(active: ActiveRecorder): Promise<void> {
    const cleanup = (async () => {
      await stopRecorderForFailure(active.media.recorder);
      await Promise.allSettled(active.pendingWrites);
      await ports.deleteRecording(active.id).catch(() => {});
    })();
    if (await waitForCleanupWithin(cleanup)) return;
    await deleteRecordingBounded(active.id);
    void cleanup.catch(() => {});
  }

  async function deleteRecordingBounded(recordingId: string): Promise<void> {
    await waitForCleanupWithin(ports.deleteRecording(recordingId));
  }

  function schedulePostCommitDelete(
    active: ActiveRecorder,
    terminalWork: Promise<unknown>,
  ): void {
    if (active.postCommitCleanup !== "idle") return;
    active.postCommitCleanup = "scheduled";
    void terminalWork.then(
      () => deletePostCommitRecordingOnce(active),
      () => deletePostCommitRecordingOnce(active),
    );
  }

  async function deletePostCommitRecordingOnce(active: ActiveRecorder): Promise<void> {
    if (active.postCommitCleanup === "started") return;
    active.postCommitCleanup = "started";
    await deleteRecordingBounded(active.id);
  }

  function disposeActive(active: ActiveRecorder): void {
    ports.clearTimer(active.maxDurationTimer);
    ports.clearTimer(active.stopEventTimer);
    ports.clearTimer(active.terminalErrorRetryTimer);
    if (!active.disposed) {
      active.disposed = true;
      active.media.dispose();
    }
    if (activeRecorder === active) activeRecorder = null;
  }

  async function waitForCleanupWithin(promise: Promise<unknown>): Promise<boolean> {
    let timer = 0;
    const completed = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      timer = ports.setTimer(
        () => finish(false),
        VIDEO_ABORT_CLEANUP_TIMEOUT_MS,
      );
      void promise.then(
        () => finish(true),
        () => finish(true),
      );
    });
    ports.clearTimer(timer);
    return completed;
  }

  async function waitForWorkWithin<T>(
    promise: Promise<T>,
    timeoutMs: number,
  ): Promise<{ completed: true; value: T } | { completed: false }> {
    let timer = 0;
    const timeout = Symbol("timeout");
    try {
      const result = await Promise.race([
        promise,
        new Promise<typeof timeout>((resolve) => {
          timer = ports.setTimer(() => resolve(timeout), timeoutMs);
        }),
      ]);
      return result === timeout
        ? { completed: false }
        : { completed: true, value: result as T };
    } finally {
      ports.clearTimer(timer);
    }
  }

  function publishStatus(
    recordingId: string,
    status: "recording" | "paused" | "finalizing" | "stopped",
  ): void {
    void ports.publishEvent({
      type: MessageType.OFFSCREEN_VIDEO_EVENT,
      recordingId,
      status,
    }).catch(() => {});
  }

  function publishError(recordingId: string, error: unknown): void {
    void ports.publishEvent(createErrorEvent(recordingId, error)).catch(() => {});
  }

  function createErrorEvent(
    recordingId: string,
    error: unknown,
  ): OffscreenVideoEventMessage {
    return {
      type: MessageType.OFFSCREEN_VIDEO_EVENT,
      recordingId,
      status: "error",
      error: error instanceof Error ? error.message : "Video recording failed.",
    };
  }

  return { abort, control, fail, getState, start };
}

function startupError(pending: PendingRecorder, error: unknown): unknown {
  return pending.abortKind === "timeout"
    ? new Error("Video recording did not start within 15 seconds.")
    : error;
}

function waitForAbortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    void promise.catch(() => {});
    return Promise.reject(signal.reason);
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(signal.reason);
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
