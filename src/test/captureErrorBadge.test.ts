import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

describe("captureErrorBadge", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    Object.assign(chrome, {
      action: {
        setBadgeBackgroundColor: vi.fn().mockResolvedValue(undefined),
        setBadgeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("lets the same generation retry after its first text write never settles", async () => {
    const neverSettles = new Promise<void>(() => undefined);
    vi.mocked(chrome.action.setBadgeText)
      .mockImplementationOnce(() => neverSettles)
      .mockResolvedValue(undefined);
    const { reapplyCurrentActionBadge, setActionBadge } = await import(
      "@/background/captureErrorBadge"
    );

    const firstApply = setActionBadge({ text: "REC", color: "#c6283e" });
    await vi.advanceTimersByTimeAsync(500);
    await expect(firstApply).resolves.toBe(1);

    await expect(reapplyCurrentActionBadge()).resolves.toBe(1);

    expect(chrome.action.setBadgeText).toHaveBeenCalledTimes(2);
    expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "REC" });
    expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledOnce();
    expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledWith({
      color: "#c6283e",
    });
  });

  it("runs exactly one text and one color write when each step settles after 600ms", async () => {
    vi.mocked(chrome.action.setBadgeText).mockImplementation(
      () => new Promise<void>((resolve) => setTimeout(resolve, 600)),
    );
    vi.mocked(chrome.action.setBadgeBackgroundColor).mockImplementation(
      () => new Promise<void>((resolve) => setTimeout(resolve, 600)),
    );
    const { setActionBadge } = await import("@/background/captureErrorBadge");

    const apply = setActionBadge({ text: "!", color: "#EF4444" });
    await vi.advanceTimersByTimeAsync(500);
    await expect(apply).resolves.toBe(1);
    await vi.advanceTimersByTimeAsync(1_300);

    expect(chrome.action.setBadgeText).toHaveBeenCalledOnce();
    expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledOnce();
  });

  it("reasserts the latest generation after an older timed-out write lands", async () => {
    const oldText = deferred();
    vi.mocked(chrome.action.setBadgeText)
      .mockImplementationOnce(() => oldText.promise)
      .mockResolvedValue(undefined);
    const { setActionBadge } = await import("@/background/captureErrorBadge");

    const oldApply = setActionBadge({ text: "!", color: "#EF4444" });
    await vi.advanceTimersByTimeAsync(500);
    await oldApply;
    await setActionBadge({ text: "REC", color: "#c6283e" });

    oldText.resolve();
    await vi.waitFor(() => {
      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "REC" });
      expect(chrome.action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({
        color: "#c6283e",
      });
    });
  });
});
