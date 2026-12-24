import { afterEach, describe, expect, it, vi } from "vitest";
import { createCaptureLease } from "@/content/captureLease";

describe("captureLease", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps scroll ownership attempt-scoped and rejects stale attempts", () => {
    const restoreFixedElements = vi.fn();
    const scrollTo = vi.fn();
    const restoreWindowScroll = vi.fn().mockReturnValue({ x: 4, y: 8 });
    const windowScrollTo = vi.fn();
    const lease = createCaptureLease({
      getScrollY: () => 12,
      getWindowScroll: () => ({ x: 4, y: 8 }),
      restoreFixedElements,
      restoreWindowScroll,
      scrollTo,
      windowScrollTo,
    });

    expect(lease.save("attempt-1")).toBe(true);
    expect(lease.touch("attempt-2")).toBe(false);
    expect(lease.restore("attempt-2")).toBe(false);
    expect(lease.restore("attempt-1")).toBe(true);

    expect(scrollTo).toHaveBeenCalledWith(12);
    expect(restoreFixedElements).toHaveBeenCalledTimes(1);
  });

  it("restores page state when the owner stops heartbeating", () => {
    vi.useFakeTimers();
    const restoreFixedElements = vi.fn();
    const scrollTo = vi.fn();
    const lease = createCaptureLease({
      getScrollY: () => 20,
      getWindowScroll: () => ({ x: 0, y: 0 }),
      restoreFixedElements,
      restoreWindowScroll: () => ({ x: 0, y: 0 }),
      scrollTo,
      timeoutMs: 10_000,
      windowScrollTo: vi.fn(),
    });

    lease.save("attempt-1");
    vi.advanceTimersByTime(9_999);
    expect(restoreFixedElements).not.toHaveBeenCalled();

    lease.touch("attempt-1");
    vi.advanceTimersByTime(9_999);
    expect(restoreFixedElements).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(restoreFixedElements).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(20);
    expect(lease.getOwner()).toBeNull();
  });
});
