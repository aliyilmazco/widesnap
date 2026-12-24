import { CAPTURE_RETRY_DELAY_MS, MAX_CAPTURE_RETRIES } from "@/shared/constants";

const CAPTURE_VISIBLE_TAB_RATE_LIMIT = "MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND";

type CaptureVisibleTab = (windowId: number, options: { format: "png" }) => Promise<string>;

const defaultCaptureVisibleTab: CaptureVisibleTab = (windowId, options) =>
  chrome.tabs.captureVisibleTab(windowId, options);

export async function captureVisibleTabWithRetry(
  windowId: number,
  captureVisibleTab: CaptureVisibleTab = defaultCaptureVisibleTab,
): Promise<string> {
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_CAPTURE_RETRIES; attempt++) {
    try {
      return await captureVisibleTab(windowId, { format: "png" });
    } catch (error) {
      lastError = error;

      if (attempt < MAX_CAPTURE_RETRIES - 1 && isRetryableCaptureError(error)) {
        await delay(CAPTURE_RETRY_DELAY_MS);
        continue;
      }

      throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("captureVisibleTab failed");
}

export function isRetryableCaptureError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes(CAPTURE_VISIBLE_TAB_RATE_LIMIT);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
