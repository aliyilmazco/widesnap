import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepareEditorLaunchState } from "@/background/editorLaunch";

describe("editor launch preparation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the durable history image without duplicating the capture session", async () => {
    const updateThumbnail = vi.fn().mockResolvedValue(undefined);
    const createCaptureSession = vi.fn().mockResolvedValue("capture-1");

    const result = await prepareEditorLaunchState(
      "data:image/png;base64,full",
      "full-page",
      {
        url: "https://example.com",
        title: "Example",
      },
      {
        persistHistory: vi.fn().mockResolvedValue("ss-1"),
        createCaptureSession,
        persistThumbnail: updateThumbnail,
        log: { error: vi.fn() },
      },
    );

    expect(result).toEqual({
      historyId: "ss-1",
      captureId: undefined,
    });
    expect(createCaptureSession).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(updateThumbnail).toHaveBeenCalledWith("ss-1", "data:image/png;base64,full");
  });

  it("still returns a capture-session launch when history save fails", async () => {
    const result = await prepareEditorLaunchState("data:image/png;base64,full", "full-page", {
      url: "https://example.com",
      title: "Example",
    }, {
      persistHistory: vi.fn().mockRejectedValue(new Error("history failed")),
      createCaptureSession: vi.fn().mockResolvedValue("capture-2"),
      persistThumbnail: vi.fn().mockResolvedValue(undefined),
      log: { error: vi.fn() },
    });

    expect(result).toEqual({
      historyId: undefined,
      captureId: "capture-2",
    });
  });

  it("throws when both persistence paths fail", async () => {
    await expect(
      prepareEditorLaunchState("data:image/png;base64,full", "full-page", {}, {
        persistHistory: vi.fn().mockRejectedValue(new Error("history failed")),
        createCaptureSession: vi.fn().mockRejectedValue(new Error("session failed")),
        persistThumbnail: vi.fn().mockResolvedValue(undefined),
        log: { error: vi.fn() },
      })
    ).rejects.toThrow("session failed");
  });
});
