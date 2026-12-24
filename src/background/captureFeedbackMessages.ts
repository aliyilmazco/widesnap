import { CaptureMode } from "@/shared/types";
import { t } from "@/shared/i18n";

export class CaptureModeUnavailableError extends Error {
  constructor(readonly mode: CaptureMode) {
    super(`Capture mode is unavailable: ${mode}`);
    this.name = "CaptureModeUnavailableError";
  }
}

export function getSuccessMessage(mode: CaptureMode): string {
  switch (mode) {
    case CaptureMode.FullPage:
      return t("captureSuccessFullPage");
    case CaptureMode.Region:
      return t("captureSuccessRegion");
    case CaptureMode.VisibleArea:
    default:
      return t("captureSuccessVisibleArea");
  }
}

export function getCaptureErrorMessage(error: unknown): string {
  if (error instanceof CaptureModeUnavailableError) {
    switch (error.mode) {
      case CaptureMode.FullPage:
        return t("captureUnavailableFullPage");
      case CaptureMode.Region:
        return t("captureUnavailableRegion");
      case CaptureMode.VisibleArea:
      default:
        return t("captureUnavailableVisibleArea");
    }
  }

  if (error instanceof Error) {
    switch (error.message) {
      case "Finish the active video start before capturing a screenshot.":
        return t("captureFinishVideoStart");
      case "A screenshot capture is already active.":
        return t("captureAlreadyActive");
      case "Finish the active video recording before capturing a screenshot.":
        return t("captureFinishVideoRecording");
      case "Finish the active video region selection before capturing a screenshot.":
        return t("captureFinishVideoRegionSelection");
    }
  }
  return t("captureFailed");
}

export function getVideoErrorMessage(): string {
  return t("videoActionFailed");
}
