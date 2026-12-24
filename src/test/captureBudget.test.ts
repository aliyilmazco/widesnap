import { describe, expect, it } from "vitest";
import {
  MAX_CAPTURE_DATA_URL_CHARS,
  MAX_CAPTURE_STEPS,
  MAX_STITCH_PIXELS,
  isCaptureStepBudgetExceeded,
  wouldExceedCaptureDataBudget,
} from "@/background/captureBudget";

describe("captureBudget", () => {
  it("exposes the approved capture resource ceilings", () => {
    expect(MAX_CAPTURE_STEPS).toBe(60);
    expect(MAX_CAPTURE_DATA_URL_CHARS).toBe(48 * 1024 * 1024);
    expect(MAX_STITCH_PIXELS).toBe(32_000_000);
  });

  it("allows exactly 60 viewports and rejects a 61st", () => {
    expect(isCaptureStepBudgetExceeded(60_000, 1_000)).toBe(false);
    expect(isCaptureStepBudgetExceeded(60_001, 1_000)).toBe(true);
  });

  it("rejects invalid page dimensions", () => {
    expect(isCaptureStepBudgetExceeded(Number.NaN, 1_000)).toBe(true);
    expect(isCaptureStepBudgetExceeded(1_000, 0)).toBe(true);
  });

  it("allows the exact data-url budget and rejects the next character", () => {
    expect(
      wouldExceedCaptureDataBudget(MAX_CAPTURE_DATA_URL_CHARS - 4, "1234"),
    ).toBe(false);
    expect(
      wouldExceedCaptureDataBudget(MAX_CAPTURE_DATA_URL_CHARS - 4, "12345"),
    ).toBe(true);
  });
});
