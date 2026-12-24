import { type ExportPresentation } from "@/shared/storage";
import { CaptureMode } from "@/shared/types";
import { formatUiDateTime, t } from "@/shared/i18n";

export function formatCaptureMode(mode: string): string {
  switch (mode) {
    case CaptureMode.FullPage:
      return t("captureModeFullPage");
    case CaptureMode.VisibleArea:
      return t("captureModeVisibleArea");
    case CaptureMode.Region:
      return t("captureModeRegion");
    default:
      return t("captureModeFallback");
  }
}

export function formatTimestamp(timestamp: number): string {
  return formatUiDateTime(timestamp, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatPresentation(presentation: ExportPresentation): string {
  switch (presentation) {
    case "raw":
      return t("presentationRaw");
    case "studio":
      return t("presentationStudio");
    case "paper":
      return t("presentationPaper");
    case "spotlight":
      return t("presentationSpotlight");
    default:
      return t("presentationFallback");
  }
}
