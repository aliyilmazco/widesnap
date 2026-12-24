import { describe, expect, it } from "vitest";
import {
  CaptureModeUnavailableError,
  getCaptureErrorMessage,
  getSuccessMessage,
  getVideoErrorMessage,
} from "@/background/captureFeedbackMessages";
import { CaptureMode } from "@/shared/types";

describe("captureFeedbackMessages", () => {
  it("formats success messages by resolved capture mode", () => {
    expect(getSuccessMessage(CaptureMode.FullPage)).toBe("Full page capture opened in the editor.");
    expect(getSuccessMessage(CaptureMode.Region)).toBe("Region capture opened in the editor.");
    expect(getSuccessMessage(CaptureMode.VisibleArea)).toBe("Visible area capture opened in the editor.");
  });

  it("keeps internal errors out of localized user-facing failures", () => {
    expect(getCaptureErrorMessage(new Error("No active tab"))).toBe(
      "Capture failed. Please try again.",
    );
    expect(getCaptureErrorMessage("rate limited")).toBe("Capture failed. Please try again.");

    for (const actionableMessage of [
      "Finish the active video start before capturing a screenshot.",
      "A screenshot capture is already active.",
      "Finish the active video recording before capturing a screenshot.",
      "Finish the active video region selection before capturing a screenshot.",
    ]) {
      expect(getCaptureErrorMessage(new Error(actionableMessage))).toBe(actionableMessage);
    }

    expect(getVideoErrorMessage()).toBe("The video action could not be completed.");
  });

  it("keeps typed capture availability failures specific", () => {
    expect(getCaptureErrorMessage(new CaptureModeUnavailableError(CaptureMode.FullPage))).toBe(
      "Full page capture is not available on this tab.",
    );
    expect(getCaptureErrorMessage(new CaptureModeUnavailableError(CaptureMode.VisibleArea))).toBe(
      "Visible area capture is not available on this tab.",
    );
    expect(getCaptureErrorMessage(new CaptureModeUnavailableError(CaptureMode.Region))).toBe(
      "Region capture is not available on this tab.",
    );
  });
});
