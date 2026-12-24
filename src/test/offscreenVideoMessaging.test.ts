import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  handleOffscreenVideoMessage,
  publishOffscreenVideoEvent,
} from "@/offscreen/videoRecorderMessaging";
import type { VideoRecorderController } from "@/offscreen/videoRecorderController";
import { MessageType, type OffscreenVideoEventMessage } from "@/shared/types";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, reject, resolve };
}

describe("offscreen video messaging", () => {
  let controller: VideoRecorderController;

  beforeEach(() => {
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
      .mockReset()
      .mockResolvedValue({ ok: true });
    controller = {
      abort: vi.fn().mockResolvedValue(undefined),
      control: vi.fn().mockResolvedValue(undefined),
      fail: vi.fn().mockResolvedValue(undefined),
      getState: vi.fn().mockReturnValue({ recordingId: "video-1", status: "recording" }),
      start: vi.fn().mockResolvedValue(undefined),
    };
  });

  it("accepts only an explicit successful background acknowledgement for terminal events", async () => {
    const event: OffscreenVideoEventMessage = {
      type: MessageType.OFFSCREEN_VIDEO_EVENT,
      recordingId: "video-terminal",
      status: "error" as const,
      error: "finalization failed",
    };

    await expect(publishOffscreenVideoEvent(event)).resolves.toBeUndefined();

    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      error: "session tombstone failed",
    });
    await expect(publishOffscreenVideoEvent(event)).rejects.toThrow(
      "session tombstone failed",
    );

    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined);
    await expect(publishOffscreenVideoEvent(event)).rejects.toThrow(
      "did not acknowledge",
    );
  });

  it("ignores unrelated messages and returns recorder state synchronously", () => {
    expect(handleOffscreenVideoMessage(controller, { type: "OTHER" })).toBe(false);

    const sendResponse = vi.fn();
    expect(handleOffscreenVideoMessage(controller, {
      type: MessageType.OFFSCREEN_GET_VIDEO_STATE,
      target: "offscreen",
    }, sendResponse)).toBe(false);

    expect(sendResponse).toHaveBeenCalledWith({
      recordingId: "video-1",
      status: "recording",
    });
  });

  it("keeps startup open until recorder ownership is established", async () => {
    const startup = deferred<void>();
    (controller.start as ReturnType<typeof vi.fn>).mockReturnValueOnce(startup.promise);
    const sendResponse = vi.fn();

    expect(handleOffscreenVideoMessage(controller, {
      type: MessageType.OFFSCREEN_START_VIDEO,
      target: "offscreen",
      recordingId: "video-1",
      streamId: "stream-1",
      options: { quality: "720p", includeAudio: false },
      title: "Example",
      url: "https://example.com",
    }, sendResponse)).toBe(true);

    await Promise.resolve();
    expect(sendResponse).not.toHaveBeenCalled();
    startup.resolve();

    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ ok: true }));
  });

  it("returns recorder startup failures to the background request", async () => {
    (controller.start as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("startup failed"),
    );
    const sendResponse = vi.fn();

    expect(handleOffscreenVideoMessage(controller, {
      type: MessageType.OFFSCREEN_START_VIDEO,
      target: "offscreen",
      recordingId: "video-1",
      streamId: "stream-1",
      options: { quality: "720p", includeAudio: false },
      title: "Example",
      url: "https://example.com",
    }, sendResponse)).toBe(true);

    await vi.waitFor(() => {
      expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: "startup failed" });
    });
  });

  it("keeps the channel open until a control really completes", async () => {
    const control = deferred<void>();
    (controller.control as ReturnType<typeof vi.fn>).mockReturnValueOnce(control.promise);
    const sendResponse = vi.fn();

    expect(handleOffscreenVideoMessage(controller, {
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: "video-1",
      action: "pause",
    }, sendResponse)).toBe(true);
    await Promise.resolve();
    expect(sendResponse).not.toHaveBeenCalled();

    control.resolve();
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ ok: true }));
  });

  it("returns a control error without deleting the active recording", async () => {
    (controller.control as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("control failed"),
    );
    const sendResponse = vi.fn();

    expect(handleOffscreenVideoMessage(controller, {
      type: MessageType.OFFSCREEN_CONTROL_VIDEO,
      target: "offscreen",
      recordingId: "video-1",
      action: "stop",
    }, sendResponse)).toBe(true);

    await vi.waitFor(() => {
      expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: "control failed" });
    });
    expect(controller.fail).not.toHaveBeenCalled();
  });

  it("acknowledges abort completion and reports abort failures", async () => {
    const sendResponse = vi.fn();
    expect(handleOffscreenVideoMessage(controller, {
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: "video-1",
    }, sendResponse)).toBe(true);
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ ok: true }));

    (controller.abort as ReturnType<typeof vi.fn>).mockRejectedValueOnce("abort failed");
    const failedResponse = vi.fn();
    handleOffscreenVideoMessage(controller, {
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: "video-2",
    }, failedResponse);
    await vi.waitFor(() => {
      expect(failedResponse).toHaveBeenCalledWith({ ok: false, error: "abort failed" });
    });
  });
});
