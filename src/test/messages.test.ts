import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  CAPTURE_SESSION_TTL_MS,
  cleanupExpiredCapturedImageSessions,
  createCapturedImageSession,
  getCapturedImage,
  clearCapturedImage,
  getEditorUrl,
} from "@/shared/messages";

describe("messages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("createCapturedImageSession stores image under a unique session key", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const captureId = await createCapturedImageSession("data:image/png;base64,session");

    expect(captureId).toMatch(/^capture-/);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      [`capturedImage:${captureId}`]: {
        dataUrl: "data:image/png;base64,session",
        createdAt: 1_700_000_000_000,
      },
    });
  });

  it("getCapturedImage retrieves data from chrome.storage.local", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      capturedImage: "data:image/png;base64,xyz",
    });

    const result = await getCapturedImage();
    expect(result).toBe("data:image/png;base64,xyz");
  });

  it("getCapturedImage reads session-scoped captures before falling back to legacy storage", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      "capturedImage:capture-123": {
        dataUrl: "data:image/png;base64,session-xyz",
        createdAt: 1_700_000_000_000,
      },
    });

    const result = await getCapturedImage("capture-123");
    expect(result).toBe("data:image/png;base64,session-xyz");
    expect(chrome.storage.local.get).toHaveBeenCalledWith("capturedImage:capture-123");
  });

  it("keeps reading legacy string-valued capture sessions", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      "capturedImage:capture-legacy": "data:image/png;base64,legacy-session",
    });

    await expect(getCapturedImage("capture-legacy")).resolves.toBe("data:image/png;base64,legacy-session");
  });

  it("getCapturedImage does not fall back to legacy storage when a session id is requested", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      capturedImage: "data:image/png;base64,legacy",
    });

    const result = await getCapturedImage("capture-missing");
    expect(result).toBeNull();
    expect(chrome.storage.local.get).toHaveBeenCalledTimes(1);
    expect(chrome.storage.local.get).toHaveBeenCalledWith("capturedImage:capture-missing");
  });

  it("getCapturedImage returns null when no image stored", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({});

    const result = await getCapturedImage();
    expect(result).toBeNull();
  });

  it("clearCapturedImage removes data from storage", async () => {
    await clearCapturedImage();
    expect(chrome.storage.local.remove).toHaveBeenCalledWith("capturedImage");
  });

  it("clearCapturedImage removes session-scoped data when capture id is provided", async () => {
    await clearCapturedImage("capture-456");
    expect(chrome.storage.local.remove).toHaveBeenCalledWith("capturedImage:capture-456");
  });

  it("removes expired session objects while preserving fresh and legacy-global values", async () => {
    const now = 1_700_000_000_000;
    const staleKey = "capturedImage:capture-stale";
    const freshKey = "capturedImage:capture-fresh";
    const localStorage = chrome.storage.local as typeof chrome.storage.local & {
      getKeys?: ReturnType<typeof vi.fn>;
    };
    localStorage.getKeys = vi.fn().mockResolvedValue([staleKey, freshKey, "capturedImage"]);
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      [staleKey]: {
        dataUrl: "data:image/png;base64,stale",
        createdAt: now - CAPTURE_SESSION_TTL_MS - 1,
      },
      [freshKey]: {
        dataUrl: "data:image/png;base64,fresh",
        createdAt: now - CAPTURE_SESSION_TTL_MS + 1,
      },
      capturedImage: "data:image/png;base64,legacy",
    });

    await cleanupExpiredCapturedImageSessions(now);

    expect(chrome.storage.local.remove).toHaveBeenCalledWith([staleKey]);
  });

  it("removes future-dated objects and legacy sessions without a parseable timestamp", async () => {
    const now = 1_700_000_000_000;
    const futureKey = "capturedImage:capture-future";
    const malformedLegacyKey = "capturedImage:legacy-without-timestamp";
    const localStorage = chrome.storage.local as typeof chrome.storage.local & {
      getKeys?: ReturnType<typeof vi.fn>;
    };
    localStorage.getKeys = vi
      .fn()
      .mockResolvedValue([futureKey, malformedLegacyKey]);
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      [futureKey]: {
        dataUrl: "data:image/png;base64,future",
        createdAt: now + 1,
      },
      [malformedLegacyKey]: "data:image/png;base64,legacy",
    });

    await cleanupExpiredCapturedImageSessions(now);

    expect(chrome.storage.local.remove).toHaveBeenCalledWith([
      futureKey,
      malformedLegacyKey,
    ]);
  });

  it("rejects and removes a future-dated capture session on direct read", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      "capturedImage:capture-future": {
        dataUrl: "data:image/png;base64,future",
        createdAt: 1_700_000_000_001,
      },
    });

    await expect(getCapturedImage("capture-future")).resolves.toBeNull();
    expect(chrome.storage.local.remove).toHaveBeenCalledWith(
      "capturedImage:capture-future",
    );
  });

  it("getEditorUrl appends captureId query parameter when present", () => {
    expect(getEditorUrl("capture-789")).toBe("chrome-extension://mock-id/src/editor/index.html?captureId=capture-789");
  });

  it("getEditorUrl appends historyId query parameter when present", () => {
    expect(getEditorUrl(undefined, "ss-123")).toBe("chrome-extension://mock-id/src/editor/index.html?historyId=ss-123");
  });

  it("getEditorUrl appends both capture and history parameters in order", () => {
    expect(getEditorUrl("capture-789", "ss-123")).toBe(
      "chrome-extension://mock-id/src/editor/index.html?captureId=capture-789&historyId=ss-123",
    );
  });
});
