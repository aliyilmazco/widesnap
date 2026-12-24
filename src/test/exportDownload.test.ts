import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadBlob } from "@/editor/exportDownload";

interface DownloadsMock {
  download: ReturnType<typeof vi.fn>;
  onChanged: {
    addListener: ReturnType<typeof vi.fn>;
    removeListener: ReturnType<typeof vi.fn>;
  };
}

const chromeGlobal = globalThis.chrome as unknown as { downloads?: DownloadsMock };
const originalDownloads = chromeGlobal.downloads;
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;

const blob = new Blob(["x"], { type: "image/png" });

function installDownloads(overrides: Partial<DownloadsMock> = {}): { listeners: Array<(delta: unknown) => void> } {
  const listeners: Array<(delta: unknown) => void> = [];
  chromeGlobal.downloads = {
    download: vi.fn().mockResolvedValue(42),
    onChanged: {
      addListener: vi.fn((cb: (delta: unknown) => void) => listeners.push(cb)),
      removeListener: vi.fn(),
    },
    ...overrides,
  };
  return { listeners };
}

beforeEach(() => {
  vi.useFakeTimers();
  URL.createObjectURL = vi.fn(() => "blob:mock");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
  chromeGlobal.downloads = originalDownloads;
});

describe("downloadBlob (chrome.downloads path)", () => {
  it("creates a Save As download and revokes the URL when it completes", async () => {
    const { listeners } = installDownloads();

    const outcomePromise = downloadBlob(blob, "shot.png");
    await vi.advanceTimersByTimeAsync(0);

    expect(chromeGlobal.downloads?.download).toHaveBeenCalledWith({
      url: "blob:mock",
      filename: "shot.png",
      saveAs: true,
    });

    listeners[0]({ id: 42, state: { current: "complete" } });
    await expect(outcomePromise).resolves.toEqual({ downloadId: 42, state: "complete" });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
    expect(chromeGlobal.downloads?.onChanged.removeListener).toHaveBeenCalled();
  });

  it("reports an interrupted download and keeps its reason", async () => {
    const { listeners } = installDownloads();
    const outcomePromise = downloadBlob(blob, "shot.png");
    await vi.advanceTimersByTimeAsync(0);

    listeners[0]({
      id: 42,
      error: { current: "USER_CANCELED" },
      state: { current: "interrupted" },
    });
    await expect(outcomePromise).resolves.toEqual({
      downloadId: 42,
      reason: "USER_CANCELED",
      state: "interrupted",
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
  });

  it("reports an unverified outcome when Chrome never emits a terminal state", async () => {
    installDownloads();
    const outcomePromise = downloadBlob(blob, "shot.png");

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(outcomePromise).resolves.toEqual({ downloadId: 42, state: "unverified" });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
  });

  it("throws when Chrome does not return a numeric download id", async () => {
    installDownloads({ download: vi.fn().mockResolvedValue(undefined) });
    await expect(downloadBlob(blob, "shot.png")).rejects.toThrow(
      "Export failed: Chrome did not create the download."
    );
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
  });

  it("wraps a Chrome download rejection as an export failure", async () => {
    installDownloads({ download: vi.fn().mockRejectedValue(new Error("user cancelled")) });
    await expect(downloadBlob(blob, "shot.png")).rejects.toThrow("Export failed: user cancelled");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
  });
});

describe("downloadBlob (anchor fallback path)", () => {
  it("clicks a temporary anchor and revokes the URL on a timer", async () => {
    chromeGlobal.downloads = undefined;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await expect(downloadBlob(blob, "shot.png")).resolves.toEqual({ state: "unverified" });

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(document.querySelector("a[download]")).toBeNull();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(10_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");

    clickSpy.mockRestore();
  });
});
