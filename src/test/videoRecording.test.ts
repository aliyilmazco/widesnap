import { beforeEach, describe, expect, it, vi } from "vitest";

const storageMocks = vi.hoisted(() => ({
  getVideoRecording: vi.fn(),
}));

vi.mock("@/shared/videoStorage", () => ({
  getVideoRecording: storageMocks.getVideoRecording,
}));

import {
  abandonVideoRegionSelectionForTab,
  cancelVideoRegionSelection,
  completeVideoRecording,
  completeVideoRegionSelection,
  controlVideoRecording,
  failVideoRecording,
  getVideoEditorUrl,
  isVideoRecordingExpired,
  mirrorVideoRecordingStatus,
  reconcileVideoRecordingState,
  startVideoRegionSelection,
  startVideoRecording,
  updateVideoRecordingStatus,
  VIDEO_ABORT_ACK_TIMEOUT_MS,
  VIDEO_RECONCILE_STORAGE_TIMEOUT_MS,
  VIDEO_STATE_PROBE_TIMEOUT_MS,
  VIDEO_START_BOOTSTRAP_TIMEOUT_MS,
  VIDEO_TERMINAL_HANDOFF_TIMEOUT_MS,
} from "@/background/videoRecording";
import {
  getVideoRecordingSession,
  getVideoRegionSelectionSession,
  saveVideoRecordingSession,
  saveVideoRegionSelectionSession,
  VIDEO_REGION_SELECTION_JOURNAL_PREFIX,
  VIDEO_SESSION_STORAGE_TIMEOUT_MS,
} from "@/shared/videoSession";
import { VIDEO_MAX_DURATION_MS } from "@/shared/videoCapture";
import { MessageType } from "@/shared/types";

const sessionStorage = new Map<string, unknown>();

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, reject, resolve };
}

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  storageMocks.getVideoRecording.mockResolvedValue(null);

  Object.assign(chrome, {
    tabs: {
      ...chrome.tabs,
      query: vi.fn().mockResolvedValue([{
        id: 7,
        windowId: 3,
        title: "Example page",
        url: "https://example.com/video",
        incognito: false,
      }]),
      create: vi.fn().mockResolvedValue({}),
      sendMessage: vi.fn((_: number, message: { type: MessageType }) => (
        message.type === MessageType.PING
          ? Promise.resolve({ status: "ready", documentToken: "document-1" })
          : Promise.resolve(true)
      )),
    },
    permissions: {
      contains: vi.fn().mockResolvedValue(true),
    },
    runtime: {
      ...chrome.runtime,
      getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      getContexts: vi.fn().mockResolvedValue([]),
      sendMessage: vi.fn().mockResolvedValue({ ok: true }),
    },
    offscreen: {
      createDocument: vi.fn().mockResolvedValue(undefined),
      closeDocument: vi.fn().mockResolvedValue(undefined),
    },
    tabCapture: {
      getMediaStreamId: vi.fn().mockResolvedValue("stream-1"),
    },
    storage: {
      ...chrome.storage,
      session: {
        get: vi.fn(async (key: string | string[] | null) => {
          if (key === null) return Object.fromEntries(sessionStorage.entries());
          const keys = Array.isArray(key) ? key : [key];
          return Object.fromEntries(keys.map((entry) => [entry, sessionStorage.get(entry)]));
        }),
        set: vi.fn(async (values: Record<string, unknown>) => {
          Object.entries(values).forEach(([key, value]) => sessionStorage.set(key, structuredClone(value)));
        }),
        remove: vi.fn(async (key: string | string[]) => {
          (Array.isArray(key) ? key : [key]).forEach((entry) => sessionStorage.delete(entry));
        }),
      },
    },
  });
});

describe("video recording coordinator", () => {
  it("creates the offscreen recorder and sends a one-use tab stream id", async () => {
    const session = await startVideoRecording(
      { quality: "720p", includeAudio: true },
      undefined,
      undefined,
      undefined,
      "popup-video-request",
    );

    expect(session).toMatchObject({
      tabId: 7,
      windowId: 3,
      title: "Example page",
      options: { quality: "720p", includeAudio: true },
      status: "recording",
      requestId: "popup-video-request",
    });
    expect(chrome.offscreen.createDocument).toHaveBeenCalledWith({
      url: "src/offscreen/index.html",
      reasons: ["USER_MEDIA"],
      justification: "Record a user-selected active tab locally as a WebM video.",
    });
    expect(chrome.tabCapture.getMediaStreamId).toHaveBeenCalledWith({ targetTabId: 7 });
    expect(
      (chrome.offscreen.createDocument as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0],
    ).toBeLessThan(
      (chrome.tabCapture.getMediaStreamId as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0],
    );
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      target: "offscreen",
      streamId: "stream-1",
      title: "Example page",
      url: "https://example.com/video",
    }));
  });

  it.each([undefined, {}, { ok: "yes" }])(
    "fails closed when offscreen startup returns a malformed acknowledgement %#",
    async (response) => {
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(response)
        .mockResolvedValue({ ok: true });

      await expect(startVideoRecording({ quality: "720p", includeAudio: false }))
        .rejects.toThrow("did not acknowledge");

      expect(await getVideoRecordingSession()).toBeNull();
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
        type: MessageType.OFFSCREEN_ABORT_VIDEO,
      }));
    },
  );

  it("rejects unavailable tabs and already active recordings", async () => {
    (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: 7, windowId: 3, url: "chrome://settings" }]);
    await expect(startVideoRecording({ quality: "1080p", includeAudio: false })).rejects.toThrow(
      "not available",
    );

    (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: 7, windowId: 3, url: "https://example.com" }]);
    await startVideoRecording({ quality: "1080p", includeAudio: false });
    await expect(startVideoRecording({ quality: "1080p", includeAudio: false })).rejects.toThrow(
      "already active",
    );
  });

  it("serializes concurrent recording starts that both initially observe no session", async () => {
    const firstSessionRead = deferred<void>();
    const releaseFirstSessionRead = deferred<void>();
    let sessionReadCount = 0;
    (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(async (key: string) => {
      const snapshot = structuredClone(sessionStorage.get(key));
      if (sessionReadCount++ === 0) {
        firstSessionRead.resolve();
        await releaseFirstSessionRead.promise;
      }
      return { [key]: snapshot };
    });

    const firstStart = startVideoRecording({ quality: "1080p", includeAudio: false });
    await firstSessionRead.promise;
    const secondStart = startVideoRecording({ quality: "720p", includeAudio: true });
    releaseFirstSessionRead.resolve();

    await expect(firstStart).resolves.toMatchObject({ status: "recording" });
    await expect(secondStart).rejects.toThrow("already active");
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
    expect(chrome.tabCapture.getMediaStreamId).toHaveBeenCalledTimes(1);
  });

  it("sends controls only for the valid active status", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "recording");
    await expect(controlVideoRecording("pause", session.id)).resolves.toBe("paused");
    expect(chrome.runtime.sendMessage).toHaveBeenLastCalledWith(expect.objectContaining({ action: "pause" }));
    expect((await getVideoRecordingSession())?.status).toBe("paused");

    await expect(controlVideoRecording("resume", session.id)).resolves.toBe("recording");
    expect((await getVideoRecordingSession())?.status).toBe("recording");
    await expect(controlVideoRecording("stop", session.id)).resolves.toBe("finalizing");
    expect((await getVideoRecordingSession())?.status).toBe("finalizing");
    await expect(controlVideoRecording("pause")).rejects.toThrow("cannot be paused");
  });

  it("rejects a delayed control intended for a replaced recording", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    const replacement = {
      ...session,
      id: "video-replacement",
      status: "recording" as const,
    };
    await saveVideoRecordingSession(replacement);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();

    await expect(controlVideoRecording("stop", session.id)).rejects.toThrow(
      "no longer active",
    );

    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("lets the user cancel a recording while it is still starting", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "starting");
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();

    await expect(controlVideoRecording("stop")).resolves.toBeNull();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: session.id,
    });
    expect(await getVideoRecordingSession()).toBeNull();
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("honors an exact starting-stop intent after a recording event advances the session", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();

    await expect(controlVideoRecording("stop", session.id, true)).resolves.toBeNull();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: session.id,
    });
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
    }));
    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("finishes startup cancellation even when the offscreen abort reply is lost", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "starting");
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Receiving end does not exist"),
    );

    await expect(controlVideoRecording("stop")).resolves.toBeNull();

    expect(await getVideoRecordingSession()).toBeNull();
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("bounds startup cancellation when the offscreen abort reply never settles", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
      await updateVideoRecordingStatus(session.id, "starting");
      (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise(() => {}));

      const cancellation = controlVideoRecording("stop");
      await vi.advanceTimersByTimeAsync(VIDEO_ABORT_ACK_TIMEOUT_MS);

      await expect(cancellation).resolves.toBeNull();
      expect(await getVideoRecordingSession()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("retains and reuses the idle offscreen document after startup cancellation", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);

    await expect(controlVideoRecording("stop", session.id, true)).resolves.toBeNull();
    const replacement = await startVideoRecording({ quality: "720p", includeAudio: false });

    expect(replacement).toMatchObject({ status: "recording" });
    expect(replacement.id).not.toBe(session.id);
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    expect(chrome.offscreen.createDocument).toHaveBeenCalledOnce();
  });

  it("cancels a slow background bootstrap without waiting for the Chrome API", async () => {
    const offscreenCreation = deferred<void>();
    (chrome.offscreen.createDocument as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => offscreenCreation.promise);
    const controller = new AbortController();
    const start = startVideoRecording(
      { quality: "1080p", includeAudio: false },
      undefined,
      undefined,
      controller.signal,
    );
    await vi.waitFor(async () => {
      expect((await getVideoRecordingSession())?.status).toBe("starting");
    });

    controller.abort(new DOMException("Canceled", "AbortError"));

    await expect(start).rejects.toMatchObject({ name: "AbortError" });
    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("times out a background bootstrap under one bounded deadline", async () => {
    vi.useFakeTimers();
    try {
      (chrome.offscreen.createDocument as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise(() => {}));
      const start = startVideoRecording({ quality: "1080p", includeAudio: false });
      const startResult = expect(start).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.waitFor(async () => {
        expect((await getVideoRecordingSession())?.status).toBe("starting");
      });

      await vi.advanceTimersByTimeAsync(VIDEO_START_BOOTSTRAP_TIMEOUT_MS);

      await startResult;
      expect(await getVideoRecordingSession()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("preserves a replacement session saved while an older startup abort is pending", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "starting");
    const abortDelivery = deferred<void>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => abortDelivery.promise);
    const cancellation = controlVideoRecording("stop");
    await vi.waitFor(() => {
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        type: MessageType.OFFSCREEN_ABORT_VIDEO,
        target: "offscreen",
        recordingId: session.id,
      });
    });
    const replacement = {
      ...session,
      id: "video-replacement",
      status: "recording" as const,
    };
    await saveVideoRecordingSession(replacement);

    abortDelivery.resolve();

    await expect(cancellation).resolves.toBe("recording");
    expect(await getVideoRecordingSession()).toEqual(replacement);
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("keeps a replacement session when an older start fails late", async () => {
    const startMessage = deferred<void>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockImplementationOnce(
      () => startMessage.promise,
    );
    const oldStart = startVideoRecording({ quality: "720p", includeAudio: false });
    await vi.waitFor(async () => {
      expect((await getVideoRecordingSession())?.status).toBe("starting");
    });
    const oldSession = (await getVideoRecordingSession())!;
    const replacement = { ...oldSession, id: "video-replacement" };
    await saveVideoRecordingSession(replacement);
    startMessage.reject(new Error("offscreen startup failed"));

    await expect(oldStart).rejects.toThrow("offscreen startup failed");
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("rejects startup when the final status CAS loses recording ownership", async () => {
    const startAcknowledgement = deferred<{ ok: true }>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => startAcknowledgement.promise);

    const start = startVideoRecording({ quality: "720p", includeAudio: false });
    const result = expect(start).rejects.toThrow("no longer owns the active session");
    await vi.waitFor(async () => {
      expect((await getVideoRecordingSession())?.status).toBe("starting");
    });
    const original = (await getVideoRecordingSession())!;
    const replacement = {
      ...original,
      id: "video-replacement",
      status: "recording" as const,
    };
    await saveVideoRecordingSession(replacement);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();
    startAcknowledgement.resolve({ ok: true });

    await result;
    expect(await getVideoRecordingSession()).toEqual(replacement);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
    }));
  });

  it("does not report startup success after cancellation during the final status CAS", async () => {
    const statusWriteStarted = deferred<void>();
    const releaseStatusWrite = deferred<void>();
    let writeCount = 0;
    (chrome.storage.session.set as ReturnType<typeof vi.fn>).mockImplementation(
      async (values: Record<string, unknown>) => {
        Object.entries(values).forEach(([key, value]) => {
          sessionStorage.set(key, structuredClone(value));
        });
        if (writeCount++ === 1) {
          statusWriteStarted.resolve();
          await releaseStatusWrite.promise;
        }
      },
    );
    const controller = new AbortController();

    const start = startVideoRecording(
      { quality: "1080p", includeAudio: false },
      undefined,
      undefined,
      controller.signal,
    );
    const result = expect(start).rejects.toMatchObject({ name: "AbortError" });
    await statusWriteStarted.promise;
    controller.abort(new DOMException("Canceled", "AbortError"));
    releaseStatusWrite.resolve();

    await result;
    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("aborts exact live media when the acknowledged status promotion times out", async () => {
    vi.useFakeTimers();
    try {
      let writeCount = 0;
      (chrome.storage.session.set as ReturnType<typeof vi.fn>).mockImplementation(
        async (values: Record<string, unknown>) => {
          Object.entries(values).forEach(([key, value]) => {
            sessionStorage.set(key, structuredClone(value));
          });
          if (writeCount++ === 1) await new Promise(() => {});
        },
      );

      const start = startVideoRecording({ quality: "1080p", includeAudio: false });
      const result = expect(start).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(VIDEO_SESSION_STORAGE_TIMEOUT_MS);

      await result;
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
        type: MessageType.OFFSCREEN_ABORT_VIDEO,
      }));
      expect(await getVideoRecordingSession()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores stale status, completion, and failure events for a replacement session", async () => {
    const oldSession = await startVideoRecording({ quality: "720p", includeAudio: false });
    const replacement = { ...oldSession, id: "video-replacement" };
    await saveVideoRecordingSession(replacement);
    storageMocks.getVideoRecording.mockResolvedValue({ id: oldSession.id });

    await expect(updateVideoRecordingStatus(oldSession.id, "paused")).resolves.toBeNull();
    await completeVideoRecording(oldSession.id);
    await failVideoRecording(oldSession.id);

    expect(await getVideoRecordingSession()).toEqual(replacement);
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it("retries an exact failed session until its terminal marker is durable", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({
        quality: "720p",
        includeAudio: false,
      });
      const firstTombstone = deferred<void>();
      (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => firstTombstone.promise);

      const firstFailure = failVideoRecording(session.id);
      const firstFailureResult = expect(firstFailure).rejects.toMatchObject({
        name: "TimeoutError",
      });
      await vi.advanceTimersByTimeAsync(VIDEO_SESSION_STORAGE_TIMEOUT_MS);
      await firstFailureResult;

      await expect(failVideoRecording(session.id)).resolves.toBe(true);
      const replacement = {
        ...session,
        id: "video-after-durable-failure-retry",
      };
      await saveVideoRecordingSession(replacement);

      firstTombstone.resolve();
      await firstTombstone.promise;
      await expect(getVideoRecordingSession()).resolves.toEqual(replacement);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the active status when stop delivery to the offscreen recorder fails", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "paused");
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Receiving end does not exist"),
    );

    await expect(controlVideoRecording("stop")).rejects.toThrow("Receiving end does not exist");

    expect((await getVideoRecordingSession())?.status).toBe("paused");
  });

  it("surfaces an offscreen control rejection without changing the active session", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "recording");
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      error: "offscreen control failed",
    });

    await expect(controlVideoRecording("pause", session.id)).rejects.toThrow(
      "offscreen control failed",
    );

    expect((await getVideoRecordingSession())?.status).toBe("recording");
  });

  it.each([undefined, {}, { ok: "yes" }])(
    "fails closed when an offscreen control returns a malformed acknowledgement %#",
    async (response) => {
      const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValueOnce(response);

      await expect(controlVideoRecording("pause", session.id))
        .rejects.toThrow("did not acknowledge");

      expect((await getVideoRecordingSession())?.status).toBe("recording");
    },
  );

  it("ignores detached inverse nonterminal status events after acknowledged controls", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });

    await expect(controlVideoRecording("pause", session.id)).resolves.toBe("paused");
    await expect(mirrorVideoRecordingStatus(session.id, "recording")).resolves.toMatchObject({
      id: session.id,
      status: "paused",
    });
    await expect(controlVideoRecording("resume", session.id)).resolves.toBe("recording");
    await expect(mirrorVideoRecordingStatus(session.id, "paused")).resolves.toMatchObject({
      id: session.id,
      status: "recording",
    });
  });

  it("accepts the first detached recording event for a rehydrated starting session", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "starting");

    await expect(mirrorVideoRecordingStatus(session.id, "recording")).resolves.toMatchObject({
      id: session.id,
      status: "recording",
    });
    expect((await getVideoRecordingSession())?.status).toBe("recording");
  });

  it("keeps a local bootstrap authoritative when its detached recording event arrives first", async () => {
    const startAcknowledgement = deferred<{ ok: true }>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => startAcknowledgement.promise);

    const start = startVideoRecording({ quality: "1080p", includeAudio: false });
    await vi.waitFor(async () => {
      expect((await getVideoRecordingSession())?.status).toBe("starting");
    });
    const startingSession = (await getVideoRecordingSession())!;

    await expect(mirrorVideoRecordingStatus(startingSession.id, "recording"))
      .resolves.toMatchObject({ status: "starting" });
    expect((await getVideoRecordingSession())?.status).toBe("starting");

    startAcknowledgement.resolve({ ok: true });
    await expect(start).resolves.toMatchObject({ status: "recording" });
  });

  it("keeps a local bootstrap starting when reconciliation observes recording before its ack", async () => {
    const startAcknowledgement = deferred<{ ok: true }>();
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
      (message: { type: MessageType }) => {
        if (message.type === MessageType.OFFSCREEN_START_VIDEO) {
          return startAcknowledgement.promise;
        }
        if (message.type === MessageType.OFFSCREEN_GET_VIDEO_STATE) {
          return getVideoRecordingSession().then((current) => ({
            recordingId: current!.id,
            status: "recording" as const,
          }));
        }
        return Promise.resolve({ ok: true });
      },
    );

    const start = startVideoRecording({ quality: "1080p", includeAudio: false });
    await vi.waitFor(async () => {
      expect((await getVideoRecordingSession())?.status).toBe("starting");
    });

    await expect(reconcileVideoRecordingState()).resolves.toMatchObject({
      activeStatus: "starting",
    });
    expect((await getVideoRecordingSession())?.status).toBe("starting");

    startAcknowledgement.resolve({ ok: true });
    await expect(start).resolves.toMatchObject({ status: "recording" });
  });

  it("does not let a late startup acknowledgement regress a finalizing session", async () => {
    const startAcknowledgement = deferred<{ ok: true }>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => startAcknowledgement.promise);

    const start = startVideoRecording({ quality: "1080p", includeAudio: false });
    await vi.waitFor(async () => {
      expect((await getVideoRecordingSession())?.status).toBe("starting");
    });
    const startingSession = (await getVideoRecordingSession())!;
    await expect(mirrorVideoRecordingStatus(startingSession.id, "recording"))
      .resolves.toMatchObject({ status: "starting" });
    await updateVideoRecordingStatus(startingSession.id, "finalizing");
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();

    startAcknowledgement.resolve({ ok: true });

    await expect(start).rejects.toThrow("no longer owns the active session");
    expect(await getVideoRecordingSession()).toMatchObject({
      id: startingSession.id,
      status: "finalizing",
    });
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
    }));
  });

  it("does not abort a finalized result after its late startup acknowledgement", async () => {
    const startAcknowledgement = deferred<{ ok: true }>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => startAcknowledgement.promise);

    const start = startVideoRecording({ quality: "720p", includeAudio: false });
    await vi.waitFor(async () => {
      expect((await getVideoRecordingSession())?.status).toBe("starting");
    });
    const startingSession = (await getVideoRecordingSession())!;
    await expect(mirrorVideoRecordingStatus(startingSession.id, "recording"))
      .resolves.toMatchObject({ status: "starting" });
    await updateVideoRecordingStatus(startingSession.id, "finalizing");
    storageMocks.getVideoRecording.mockResolvedValue({ id: startingSession.id });
    await expect(completeVideoRecording(startingSession.id)).resolves.toBe(true);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();

    startAcknowledgement.resolve({ ok: true });

    await expect(start).rejects.toThrow("no longer owns the active session");
    expect(await getVideoRecordingSession()).toBeNull();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
    }));
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: getVideoEditorUrl(startingSession.id) });
  });

  it("serializes pause and stop without allowing a late pause to regress finalizing", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    const pauseAcknowledgement = deferred<{ ok: true }>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
      (control: { action?: string }) => control.action === "pause"
        ? pauseAcknowledgement.promise
        : Promise.resolve({ ok: true }),
    );

    const pause = controlVideoRecording("pause", session.id);
    await vi.waitFor(() => {
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
        action: "pause",
      }));
    });
    const stop = controlVideoRecording("stop", session.id);
    await Promise.resolve();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      action: "stop",
    }));

    pauseAcknowledgement.resolve({ ok: true });
    await expect(pause).resolves.toBe("paused");
    await expect(stop).resolves.toBe("finalizing");
    await expect(updateVideoRecordingStatus(session.id, "paused")).resolves.toMatchObject({
      id: session.id,
      status: "finalizing",
    });
    expect((await getVideoRecordingSession())?.status).toBe("finalizing");
  });

  it.each([
    ["pause", "recording"],
    ["resume", "paused"],
    ["stop", "recording"],
  ] as const)(
    "bounds a never-settling %s acknowledgement without changing session ownership",
    async (action, status) => {
      vi.useFakeTimers();
      try {
        const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
        await updateVideoRecordingStatus(session.id, status);
        (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
          .mockImplementationOnce(() => new Promise(() => {}));

        const control = controlVideoRecording(action, session.id);
        const result = expect(control).rejects.toMatchObject({ name: "TimeoutError" });
        await vi.advanceTimersByTimeAsync(VIDEO_ABORT_ACK_TIMEOUT_MS);

        await result;
        expect(await getVideoRecordingSession()).toMatchObject({
          id: session.id,
          status,
        });
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("opens only a finalized local recording result and handles duration bounds", async () => {
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    await startVideoRecording({ quality: "480p", includeAudio: false });
    const active = await getVideoRecordingSession();
    storageMocks.getVideoRecording.mockResolvedValue({ id: active!.id });
    await completeVideoRecording(active!.id);
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: getVideoEditorUrl(active!.id) });
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    expect(await getVideoRecordingSession()).toBeNull();
    expect(isVideoRecordingExpired(1_000, 1_000 + VIDEO_MAX_DURATION_MS - 1)).toBe(false);
    expect(isVideoRecordingExpired(1_000, 1_000 + VIDEO_MAX_DURATION_MS)).toBe(true);
  });

  it("keeps the session when the finalized result cannot be read yet", async () => {
    const session = await startVideoRecording({ quality: "480p", includeAudio: false });
    storageMocks.getVideoRecording.mockResolvedValue(null);

    await expect(completeVideoRecording(session.id)).rejects.toThrow("could not be finalized");

    expect(await getVideoRecordingSession()).toEqual(session);
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("keeps the session when the finalized result tab cannot be opened", async () => {
    const session = await startVideoRecording({ quality: "480p", includeAudio: false });
    storageMocks.getVideoRecording.mockResolvedValue({ id: session.id });
    (chrome.tabs.create as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("tab handoff failed"),
    );

    await expect(completeVideoRecording(session.id)).resolves.toBe(true);

    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("clears a verified terminal session before a never-settling result tab launch", async () => {
    const session = await startVideoRecording({ quality: "480p", includeAudio: false });
    storageMocks.getVideoRecording.mockResolvedValue({ id: session.id });
    (chrome.tabs.create as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => new Promise(() => {}));

    await expect(completeVideoRecording(session.id)).resolves.toBe(true);
    expect(await getVideoRecordingSession()).toBeNull();

    storageMocks.getVideoRecording.mockResolvedValue(null);
    await expect(startVideoRecording({ quality: "720p", includeAudio: false }))
      .resolves.toMatchObject({ status: "recording" });
  });

  it("bounds a stalled finalized-result read while retaining the session", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "480p", includeAudio: false });
      const resultRead = deferred<never>();
      storageMocks.getVideoRecording.mockImplementationOnce(() => resultRead.promise);

      const completion = completeVideoRecording(session.id);
      const result = expect(completion).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(VIDEO_TERMINAL_HANDOFF_TIMEOUT_MS);

      await result;
      expect(await getVideoRecordingSession()).toEqual(session);
      expect(chrome.tabs.create).not.toHaveBeenCalled();
      resultRead.reject(new Error("late read failure"));
      await Promise.resolve();
    } finally {
      vi.useRealTimers();
    }
  });

  it("evicts a timed-out result read so a retry can hand off without late side effects", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "480p", includeAudio: false });
      const staleRead = deferred<{ id: string }>();
      storageMocks.getVideoRecording
        .mockImplementationOnce(() => staleRead.promise)
        .mockResolvedValue({ id: session.id });

      const firstCompletion = completeVideoRecording(session.id);
      const firstResult = expect(firstCompletion).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(VIDEO_TERMINAL_HANDOFF_TIMEOUT_MS);
      await firstResult;

      await expect(completeVideoRecording(session.id)).resolves.toBe(true);
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
      expect(await getVideoRecordingSession()).toBeNull();

      staleRead.resolve({ id: session.id });
      await Promise.resolve();
      await Promise.resolve();
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not relaunch a pending result tab after the exact session is cleared", async () => {
    const session = await startVideoRecording({ quality: "480p", includeAudio: false });
    storageMocks.getVideoRecording.mockResolvedValue({ id: session.id });
    (chrome.tabs.create as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => new Promise(() => {}));

    await expect(completeVideoRecording(session.id)).resolves.toBe(true);
    await expect(completeVideoRecording(session.id)).resolves.toBe(false);

    expect(chrome.tabs.create).toHaveBeenCalledOnce();
    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("retains the idle offscreen document without delaying a replacement save", async () => {
    const session = await startVideoRecording({ quality: "720p", includeAudio: false });
    storageMocks.getVideoRecording.mockResolvedValue({ id: session.id });
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockClear();
    await expect(completeVideoRecording(session.id)).resolves.toBe(true);
    const replacement = {
      ...session,
      id: "video-replacement",
      status: "starting" as const,
    };
    await saveVideoRecordingSession(replacement);

    expect(chrome.runtime.getContexts).not.toHaveBeenCalled();
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("reuses a retained idle offscreen document for a later recording", async () => {
    const session = await startVideoRecording({ quality: "720p", includeAudio: false });
    storageMocks.getVideoRecording.mockResolvedValue({ id: session.id });
    await expect(completeVideoRecording(session.id)).resolves.toBe(true);
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    storageMocks.getVideoRecording.mockResolvedValue(null);

    await expect(startVideoRecording({ quality: "480p", includeAudio: false }))
      .resolves.toMatchObject({ status: "recording" });

    expect(chrome.offscreen.createDocument).toHaveBeenCalledOnce();
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("clears a stale session when its offscreen recorder no longer exists", async () => {
    await startVideoRecording({ quality: "720p", includeAudio: false });
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    await reconcileVideoRecordingState();

    expect(await getVideoRecordingSession()).toBeNull();
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("retains a finalizing session when its offscreen context is gone but result is missing", async () => {
    const session = await startVideoRecording({ quality: "720p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "finalizing");
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    storageMocks.getVideoRecording.mockResolvedValue(null);

    await expect(reconcileVideoRecordingState()).rejects.toMatchObject({
      name: "VideoRecordingTerminalRecoveryError",
    });

    expect(await getVideoRecordingSession()).toMatchObject({
      id: session.id,
      status: "finalizing",
    });
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("retains a finalizing session after a confirmed null state with no readable result", async () => {
    const session = await startVideoRecording({ quality: "720p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "finalizing");
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    storageMocks.getVideoRecording.mockResolvedValue(null);

    await expect(reconcileVideoRecordingState()).rejects.toMatchObject({
      name: "VideoRecordingTerminalRecoveryError",
    });

    expect(await getVideoRecordingSession()).toMatchObject({
      id: session.id,
      status: "finalizing",
    });
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", null],
    ["unreadable", new Error("result read failed")],
  ] as const)(
    "aborts a mismatched orphan but retains finalizing ownership when the result is %s",
    async (_kind, result) => {
      const session = await startVideoRecording({ quality: "720p", includeAudio: false });
      await updateVideoRecordingStatus(session.id, "finalizing");
      (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        async (message: { type: MessageType }) => (
          message.type === MessageType.OFFSCREEN_GET_VIDEO_STATE
            ? { recordingId: "video-orphan", status: "recording" }
            : { ok: true }
        ),
      );
      if (result instanceof Error) {
        storageMocks.getVideoRecording.mockRejectedValueOnce(result);
      } else {
        storageMocks.getVideoRecording.mockResolvedValueOnce(result);
      }

      await expect(reconcileVideoRecordingState()).rejects.toMatchObject({
        name: "VideoRecordingTerminalRecoveryError",
      });

      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        type: MessageType.OFFSCREEN_ABORT_VIDEO,
        target: "offscreen",
        recordingId: "video-orphan",
      });
      expect(await getVideoRecordingSession()).toMatchObject({
        id: session.id,
        status: "finalizing",
      });
      expect(chrome.tabs.create).not.toHaveBeenCalled();
    },
  );

  it("hands off the exact finalizing result after aborting a mismatched orphan", async () => {
    const session = await startVideoRecording({ quality: "720p", includeAudio: false });
    await updateVideoRecordingStatus(session.id, "finalizing");
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
      async (message: { type: MessageType }) => (
        message.type === MessageType.OFFSCREEN_GET_VIDEO_STATE
          ? { recordingId: "video-orphan", status: "recording" }
          : { ok: true }
      ),
    );
    storageMocks.getVideoRecording.mockResolvedValue({ id: session.id });

    await reconcileVideoRecordingState();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      recordingId: "video-orphan",
    }));
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: getVideoEditorUrl(session.id) });
    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("opens a completed result recovered after the offscreen recorder exits", async () => {
    const active = await startVideoRecording({ quality: "720p", includeAudio: false });
    storageMocks.getVideoRecording.mockResolvedValue({ id: active.id });
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    await reconcileVideoRecordingState();

    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: getVideoEditorUrl(active.id) });
    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("aborts an orphan recorder while retaining its reusable offscreen document", async () => {
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
      async (message: { type: MessageType }) => message.type === MessageType.OFFSCREEN_GET_VIDEO_STATE
        ? { recordingId: "orphan-video", status: "recording" }
        : { ok: true },
    );

    await reconcileVideoRecordingState();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: "orphan-video",
    });
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("keeps a matching recorder and refreshes its persisted status", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValue({
      recordingId: session.id,
      status: "paused",
    });

    await reconcileVideoRecordingState();

    expect((await getVideoRecordingSession())?.status).toBe("paused");
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("fails closed when the offscreen state probe rejects", async () => {
    const session = await startVideoRecording({ quality: "1080p", includeAudio: false });
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("offscreen transport unavailable"),
    );

    await expect(reconcileVideoRecordingState()).rejects.toThrow(
      "offscreen transport unavailable",
    );

    expect(await getVideoRecordingSession()).toEqual(session);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
    }));
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
  });

  it("bounds an unresponsive offscreen state probe and preserves the live session", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "720p", includeAudio: false });
      (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise(() => {}));

      const reconciliation = reconcileVideoRecordingState();
      const result = expect(reconciliation).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(VIDEO_STATE_PROBE_TIMEOUT_MS);

      await result;
      expect(await getVideoRecordingSession()).toEqual(session);
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
        type: MessageType.OFFSCREEN_ABORT_VIDEO,
      }));
      expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds an unresponsive offscreen context probe and preserves the live session", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "720p", includeAudio: false });
      (chrome.runtime.getContexts as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise(() => {}));
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();

      const reconciliation = reconcileVideoRecordingState();
      const result = expect(reconciliation).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(VIDEO_STATE_PROBE_TIMEOUT_MS);

      await result;
      expect(await getVideoRecordingSession()).toEqual(session);
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
      expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds a stalled persisted-session read during reconciliation", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "720p", includeAudio: false });
      (chrome.storage.session.get as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise(() => {}));

      const reconciliation = reconcileVideoRecordingState();
      const result = expect(reconciliation).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(VIDEO_RECONCILE_STORAGE_TIMEOUT_MS);

      await result;
      expect(await getVideoRecordingSession()).toEqual(session);
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
        type: MessageType.OFFSCREEN_ABORT_VIDEO,
      }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds a stalled recovery-result read and retains finalizing ownership", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "720p", includeAudio: false });
      await updateVideoRecordingStatus(session.id, "finalizing");
      (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      storageMocks.getVideoRecording.mockImplementationOnce(() => new Promise(() => {}));

      const reconciliation = reconcileVideoRecordingState();
      const result = expect(reconciliation).rejects.toMatchObject({
        name: "VideoRecordingTerminalRecoveryError",
      });
      await vi.advanceTimersByTimeAsync(VIDEO_RECONCILE_STORAGE_TIMEOUT_MS);

      await result;
      expect(await getVideoRecordingSession()).toMatchObject({
        id: session.id,
        status: "finalizing",
      });
      expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds a stalled reconciliation cleanup CAS without losing the live session", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "720p", includeAudio: false });
      (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      const storageGet = chrome.storage.session.get as ReturnType<typeof vi.fn>;
      storageGet
        .mockImplementationOnce(async (key: string) => ({
          [key]: structuredClone(sessionStorage.get(key)),
        }))
        .mockImplementationOnce(() => new Promise(() => {}));

      const reconciliation = reconcileVideoRecordingState();
      const result = expect(reconciliation).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(VIDEO_RECONCILE_STORAGE_TIMEOUT_MS);

      await result;
      expect(await getVideoRecordingSession()).toEqual(session);
      expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds a stalled reconciliation status CAS without regressing ownership", async () => {
    vi.useFakeTimers();
    try {
      const session = await startVideoRecording({ quality: "720p", includeAudio: false });
      (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        recordingId: session.id,
        status: "paused",
      });
      const storageGet = chrome.storage.session.get as ReturnType<typeof vi.fn>;
      storageGet
        .mockImplementationOnce(async (key: string) => ({
          [key]: structuredClone(sessionStorage.get(key)),
        }))
        .mockImplementationOnce(() => new Promise(() => {}));

      const reconciliation = reconcileVideoRecordingState();
      const result = expect(reconciliation).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(VIDEO_RECONCILE_STORAGE_TIMEOUT_MS);

      await result;
      expect(await getVideoRecordingSession()).toEqual(session);
      expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears a live session only after a confirmed null offscreen state", async () => {
    const session = await startVideoRecording({ quality: "720p", includeAudio: false });
    (chrome.runtime.getContexts as ReturnType<typeof vi.fn>).mockResolvedValue([{}]);
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockClear();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);

    await reconcileVideoRecordingState();

    expect(await getVideoRecordingSession()).toBeNull();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
    }));
    expect(chrome.offscreen.closeDocument).not.toHaveBeenCalled();
    expect(storageMocks.getVideoRecording).toHaveBeenCalledWith(session.id);
  });

  it("starts a selected-area recording only after a matching page selection", async () => {
    const selection = await startVideoRegionSelection(
      { quality: "720p", includeAudio: true },
      ["content-script.js"],
      undefined,
      "region-popup-request",
    );

    expect(chrome.tabs.sendMessage).toHaveBeenLastCalledWith(7, {
      type: MessageType.START_VIDEO_REGION_SELECTION,
      attemptId: selection.id,
      documentToken: "document-1",
    });
    expect(await getVideoRegionSelectionSession()).toEqual(selection);
    expect(selection.requestId).toBe("region-popup-request");

    const recording = await completeVideoRegionSelection({
      type: MessageType.VIDEO_REGION_SELECTED,
      attemptId: selection.id,
      documentToken: "document-1",
      region: { x: 100, y: 120, width: 400, height: 300 },
      viewport: { width: 1_000, height: 600, devicePixelRatio: 2 },
    });

    expect(recording.region).toEqual({ x: 0.1, y: 0.2, width: 0.4, height: 0.5 });
    expect(await getVideoRegionSelectionSession()).toBeNull();
    expect(chrome.runtime.sendMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      target: "offscreen",
      region: { x: 0.1, y: 0.2, width: 0.4, height: 0.5 },
    }));
  });

  it("does not start when the exact selected-area session cannot be atomically consumed", async () => {
    const selection = await startVideoRegionSelection(
      { quality: "720p", includeAudio: false },
      ["content-script.js"],
    );
    const replacement = {
      ...selection,
      id: "video-region-replacement",
      documentToken: "document-replacement",
      createdAt: selection.createdAt,
    };
    (chrome.storage.session.get as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(async (key: string) => {
        const snapshot = structuredClone(sessionStorage.get(key));
        const activeEvent = [...sessionStorage.entries()]
          .filter(([storedKey]) => storedKey.startsWith(VIDEO_REGION_SELECTION_JOURNAL_PREFIX))
          .map(([, value]) => value as { ownerGeneration?: unknown })
          .find((value) => typeof value.ownerGeneration === "number");
        if (!activeEvent || typeof activeEvent.ownerGeneration !== "number") {
          throw new Error("Expected an active region journal event.");
        }
        sessionStorage.set(
          `${VIDEO_REGION_SELECTION_JOURNAL_PREFIX}replacement-owner`,
          {
            version: 1,
            ownerId: replacement.id,
            ownerGeneration: activeEvent.ownerGeneration + 1,
            revision: 1,
            kind: "snapshot",
            session: structuredClone(replacement),
          },
        );
        return { [key]: snapshot };
      })
      .mockImplementationOnce(async (key: string | null) => (
        key === null
          ? Object.fromEntries(sessionStorage.entries())
          : { [key]: structuredClone(sessionStorage.get(key)) }
      ));

    await expect(completeVideoRegionSelection({
      type: MessageType.VIDEO_REGION_SELECTED,
      attemptId: selection.id,
      documentToken: selection.documentToken,
      region: { x: 100, y: 120, width: 400, height: 300 },
      viewport: { width: 1_000, height: 600, devicePixelRatio: 2 },
    })).rejects.toThrow("no longer active");

    expect(await getVideoRegionSelectionSession()).toEqual(replacement);
    expect(chrome.tabCapture.getMediaStreamId).not.toHaveBeenCalled();
  });

  it("rejects selected-area startup canceled at the delivery boundary", async () => {
    const delivery = deferred<boolean>();
    (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
      (_tabId: number, sent: { type: MessageType }) => sent.type === MessageType.PING
        ? Promise.resolve({ status: "ready", documentToken: "document-1" })
        : sent.type === MessageType.START_VIDEO_REGION_SELECTION
          ? delivery.promise
          : Promise.resolve(true),
    );
    const controller = new AbortController();
    const start = startVideoRegionSelection(
      { quality: "720p", includeAudio: false },
      ["content-script.js"],
      controller.signal,
    );
    const result = expect(start).rejects.toMatchObject({ name: "AbortError" });
    await vi.waitFor(() => {
      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ type: MessageType.START_VIDEO_REGION_SELECTION }),
      );
    });

    delivery.resolve(true);
    queueMicrotask(() => {
      controller.abort(new DOMException("Canceled", "AbortError"));
    });

    await result;
    expect(await getVideoRegionSelectionSession()).toBeNull();
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ type: MessageType.CANCEL_REGION_SELECTION }),
    );
  });

  it("terminalizes a timed-out region save before its late commit and allows later starts", async () => {
    vi.useFakeTimers();
    try {
      const lateSet = deferred<void>();
      let applyLateSet = () => {};
      (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mockImplementationOnce((values: Record<string, unknown>) => {
          applyLateSet = () => {
            Object.entries(values).forEach(([key, value]) => {
              sessionStorage.set(key, structuredClone(value));
            });
          };
          return lateSet.promise;
        });

      const firstStart = startVideoRegionSelection(
        { quality: "720p", includeAudio: false },
        ["content-script.js"],
      );
      await vi.waitFor(() => {
        expect(chrome.storage.session.set).toHaveBeenCalledOnce();
      });
      const firstStartResult = expect(firstStart).rejects.toMatchObject({
        name: "TimeoutError",
      });
      await vi.advanceTimersByTimeAsync(VIDEO_SESSION_STORAGE_TIMEOUT_MS + 1);
      await firstStartResult;

      expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(
        7,
        expect.objectContaining({ type: MessageType.START_VIDEO_REGION_SELECTION }),
      );

      applyLateSet();
      lateSet.resolve();
      await lateSet.promise;

      await expect(getVideoRegionSelectionSession()).resolves.toBeNull();

      const direct = await startVideoRecording({
        quality: "480p",
        includeAudio: false,
      });
      await expect(failVideoRecording(direct.id)).resolves.toBe(true);

      const retry = await startVideoRegionSelection(
        { quality: "1080p", includeAudio: true },
        ["content-script.js"],
      );
      expect(await getVideoRegionSelectionSession()).toEqual(retry);
      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
        7,
        expect.objectContaining({
          type: MessageType.START_VIDEO_REGION_SELECTION,
          attemptId: retry.id,
        }),
      );
      await cancelVideoRegionSelection(retry.id, retry.documentToken);
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears a matching selected-area recording selection without starting a recording", async () => {
    const selection = await startVideoRegionSelection(
      { quality: "480p", includeAudio: false },
      ["content-script.js"],
    );
    await cancelVideoRegionSelection(selection.id, selection.documentToken);

    expect(await getVideoRegionSelectionSession()).toBeNull();
    expect(chrome.tabCapture.getMediaStreamId).not.toHaveBeenCalled();
  });

  it("clears an abandoned selected-area selection only for its originating tab", async () => {
    await startVideoRegionSelection(
      { quality: "480p", includeAudio: false },
      ["content-script.js"],
    );

    await abandonVideoRegionSelectionForTab(99);
    expect(await getVideoRegionSelectionSession()).not.toBeNull();

    await abandonVideoRegionSelectionForTab(7);
    expect(await getVideoRegionSelectionSession()).toBeNull();
  });

  it("does not delete a replacement selection saved while abandoned-tab cleanup is pending", async () => {
    await startVideoRegionSelection(
      { quality: "480p", includeAudio: false },
      ["content-script.js"],
    );
    const readStarted = deferred<void>();
    const releaseRead = deferred<void>();
    (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementationOnce(async (key: string) => {
      const snapshot = structuredClone(sessionStorage.get(key));
      readStarted.resolve();
      await releaseRead.promise;
      return { [key]: snapshot };
    });
    const replacement = {
      id: "video-region-replacement",
      tabId: 99,
      windowId: 4,
      incognito: false,
      title: "Replacement",
      url: "https://example.com/replacement",
      documentToken: "document-2",
      options: { quality: "720p" as const, includeAudio: false },
      createdAt: Date.now(),
    };

    const cleanup = abandonVideoRegionSelectionForTab(7);
    await readStarted.promise;
    const replacementSave = saveVideoRegionSelectionSession(replacement);
    releaseRead.resolve();
    await Promise.all([cleanup, replacementSave]);

    expect(await getVideoRegionSelectionSession()).toEqual(replacement);
  });

  it("releases the selected-area lock when the page returns invalid coordinates", async () => {
    const selection = await startVideoRegionSelection(
      { quality: "480p", includeAudio: false },
      ["content-script.js"],
    );

    await expect(completeVideoRegionSelection({
      type: MessageType.VIDEO_REGION_SELECTED,
      attemptId: selection.id,
      documentToken: selection.documentToken,
      region: { x: 900, y: 0, width: 200, height: 100 },
      viewport: { width: 1_000, height: 600, devicePixelRatio: 1 },
    })).rejects.toThrow("outside the viewport");

    expect(await getVideoRegionSelectionSession()).toBeNull();
  });
});
