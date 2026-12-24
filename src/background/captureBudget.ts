export const MAX_CAPTURE_STEPS = 60;
export const MAX_CAPTURE_DATA_URL_CHARS = 48 * 1024 * 1024;
export const MAX_STITCH_PIXELS = 32_000_000;

export function isCaptureStepBudgetExceeded(
  scrollHeight: number,
  clientHeight: number,
): boolean {
  if (
    !Number.isFinite(scrollHeight) ||
    !Number.isFinite(clientHeight) ||
    scrollHeight <= 0 ||
    clientHeight <= 0
  ) {
    return true;
  }

  return Math.ceil(scrollHeight / clientHeight) > MAX_CAPTURE_STEPS;
}

export function wouldExceedCaptureDataBudget(
  currentChars: number,
  nextDataUrl: string,
): boolean {
  if (!Number.isFinite(currentChars) || currentChars < 0) return true;
  return currentChars + nextDataUrl.length > MAX_CAPTURE_DATA_URL_CHARS;
}
