import { afterEach, describe, expect, it, vi } from "vitest";
import { captureVisibleTabWithRetry, isRetryableCaptureError } from "@/background/visibleTabCapture";

describe("visibleTabCapture", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retries rate-limited visible-tab captures before succeeding", async () => {
    vi.useFakeTimers();
    const rateLimitError = new Error("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND");
    const captureVisibleTab = vi.fn()
      .mockRejectedValueOnce(rateLimitError)
      .mockRejectedValueOnce(rateLimitError)
      .mockResolvedValueOnce("data:image/png;base64,capture");

    const resultPromise = captureVisibleTabWithRetry(7, captureVisibleTab);
    await vi.advanceTimersByTimeAsync(1200);

    await expect(resultPromise).resolves.toBe("data:image/png;base64,capture");
    expect(captureVisibleTab).toHaveBeenCalledTimes(3);
    expect(captureVisibleTab).toHaveBeenNthCalledWith(1, 7, { format: "png" });
  });

  it("does not retry non-rate-limit capture failures", async () => {
    const error = new Error("capture blocked");
    const captureVisibleTab = vi.fn().mockRejectedValue(error);

    await expect(captureVisibleTabWithRetry(7, captureVisibleTab)).rejects.toThrow("capture blocked");
    expect(captureVisibleTab).toHaveBeenCalledTimes(1);
  });

  it("detects retryable browser rate-limit errors", () => {
    expect(isRetryableCaptureError(new Error("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND"))).toBe(true);
    expect(isRetryableCaptureError("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND")).toBe(true);
    expect(isRetryableCaptureError(new Error("Cannot capture tab"))).toBe(false);
  });
});
