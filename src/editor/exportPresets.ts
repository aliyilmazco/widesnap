import type { ExportPresentation } from "@/shared/storage";
import { t } from "@/shared/i18n";

export interface ExportFrameAppearance {
  presentation: ExportPresentation;
  padding: number;
}

export interface ExportFramePreset {
  id: "raw" | "social-card" | "review-sheet" | "spotlight";
  label: string;
  kicker: string;
  description: string;
  appearance: ExportFrameAppearance;
}

export const EXPORT_FRAME_PRESETS: ExportFramePreset[] = [
  {
    id: "raw",
    label: t("exportPresetRawLabel"),
    kicker: t("exportPresetRawKicker"),
    description: t("exportPresetRawDescription"),
    appearance: { presentation: "raw", padding: 0 },
  },
  {
    id: "social-card",
    label: t("exportPresetSocialLabel"),
    kicker: t("exportPresetSocialKicker"),
    description: t("exportPresetSocialDescription"),
    appearance: { presentation: "studio", padding: 88 },
  },
  {
    id: "review-sheet",
    label: t("exportPresetReviewLabel"),
    kicker: t("exportPresetReviewKicker"),
    description: t("exportPresetReviewDescription"),
    appearance: { presentation: "paper", padding: 64 },
  },
  {
    id: "spotlight",
    label: t("exportPresetSpotlightLabel"),
    kicker: t("exportPresetSpotlightKicker"),
    description: t("exportPresetSpotlightDescription"),
    appearance: { presentation: "spotlight", padding: 104 },
  },
];

export function getMatchingExportPreset(
  appearance: ExportFrameAppearance
): ExportFramePreset | null {
  return (
    EXPORT_FRAME_PRESETS.find(
      (preset) =>
        preset.appearance.presentation === appearance.presentation &&
        preset.appearance.padding === appearance.padding
    ) ?? null
  );
}

export function getExportOutputSize(
  bounds: { width: number; height: number },
  appearance: ExportFrameAppearance
): { width: number; height: number } {
  const padding = Math.max(0, Math.round(appearance.padding));
  return {
    width: Math.max(1, Math.round(bounds.width) + padding * 2),
    height: Math.max(1, Math.round(bounds.height) + padding * 2),
  };
}
