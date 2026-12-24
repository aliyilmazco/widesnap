import type { StampKind } from "@/shared/types";
import {
  DEFAULT_NUMBER_LABEL_RADIUS,
  MAX_NUMBER_LABEL_RADIUS,
  MIN_NUMBER_LABEL_RADIUS,
} from "./numberLabelMetrics";

export interface ToolSettings {
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  fontSize: number;
  fontFamily: string;
  opacity: number;
  highlightOpacity: number;
  blurIntensity: number;
  blurMode: "blur" | "pixelate";
  markerRadius: number;
  spotlightOpacity: number;
  spotlightRadius: number;
  magnifierZoom: number;
  magnifierRadius: number;
  stampKind: StampKind;
  stampRadius: number;
  textBackgroundFill: string;
  textBackgroundPadding: number;
  textBackgroundRadius: number;
  textBackgroundOpacity: number;
}

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  strokeColor: "#FF0000",
  fillColor: "transparent",
  strokeWidth: 3,
  fontSize: 20,
  fontFamily: "sans-serif",
  opacity: 1,
  highlightOpacity: 0.28,
  blurIntensity: 10,
  blurMode: "pixelate",
  markerRadius: DEFAULT_NUMBER_LABEL_RADIUS,
  spotlightOpacity: 0.6,
  spotlightRadius: 8,
  magnifierZoom: 2,
  magnifierRadius: 50,
  stampKind: "check",
  stampRadius: 28,
  textBackgroundFill: "transparent",
  textBackgroundPadding: 6,
  textBackgroundRadius: 4,
  textBackgroundOpacity: 1,
};

function toToolSettingsInput(value: unknown): Partial<ToolSettings> {
  if (!value || typeof value !== "object") {
    return {};
  }

  return value as Partial<ToolSettings>;
}

function isColorValue(value: unknown): value is string {
  return typeof value === "string" && (
    value === "transparent" ||
    /^#[0-9a-f]{6}$/i.test(value) ||
    /^rgba?\(/i.test(value)
  );
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, value));
}

export function normalizeToolSettings(value: unknown): ToolSettings {
  const input = toToolSettingsInput(value);
  const blurMode = input.blurMode === "blur" || input.blurMode === "pixelate" ? input.blurMode : DEFAULT_TOOL_SETTINGS.blurMode;
  const stampKinds: StampKind[] = ["check", "cross", "warning", "question", "star", "thumbUp", "heart"];
  const stampKind = typeof input.stampKind === "string" && stampKinds.includes(input.stampKind as StampKind)
    ? (input.stampKind as StampKind)
    : DEFAULT_TOOL_SETTINGS.stampKind;

  return {
    strokeColor: isColorValue(input.strokeColor) ? input.strokeColor : DEFAULT_TOOL_SETTINGS.strokeColor,
    fillColor: isColorValue(input.fillColor) ? input.fillColor : DEFAULT_TOOL_SETTINGS.fillColor,
    strokeWidth: clampNumber(input.strokeWidth, DEFAULT_TOOL_SETTINGS.strokeWidth, 1, 20),
    fontSize: clampNumber(input.fontSize, DEFAULT_TOOL_SETTINGS.fontSize, 8, 120),
    fontFamily: typeof input.fontFamily === "string" && input.fontFamily ? input.fontFamily : DEFAULT_TOOL_SETTINGS.fontFamily,
    opacity: clampNumber(input.opacity, DEFAULT_TOOL_SETTINGS.opacity, 0.1, 1),
    highlightOpacity: clampNumber(input.highlightOpacity, DEFAULT_TOOL_SETTINGS.highlightOpacity, 0.1, 0.8),
    blurIntensity: clampNumber(input.blurIntensity, DEFAULT_TOOL_SETTINGS.blurIntensity, 4, 24),
    blurMode,
    markerRadius: clampNumber(
      input.markerRadius,
      DEFAULT_TOOL_SETTINGS.markerRadius,
      MIN_NUMBER_LABEL_RADIUS,
      MAX_NUMBER_LABEL_RADIUS,
    ),
    spotlightOpacity: clampNumber(input.spotlightOpacity, DEFAULT_TOOL_SETTINGS.spotlightOpacity, 0.1, 0.95),
    spotlightRadius: clampNumber(input.spotlightRadius, DEFAULT_TOOL_SETTINGS.spotlightRadius, 0, 48),
    magnifierZoom: clampNumber(input.magnifierZoom, DEFAULT_TOOL_SETTINGS.magnifierZoom, 1.2, 5),
    magnifierRadius: clampNumber(input.magnifierRadius, DEFAULT_TOOL_SETTINGS.magnifierRadius, 20, 200),
    stampKind,
    stampRadius: clampNumber(input.stampRadius, DEFAULT_TOOL_SETTINGS.stampRadius, 14, 100),
    textBackgroundFill: isColorValue(input.textBackgroundFill) ? input.textBackgroundFill : DEFAULT_TOOL_SETTINGS.textBackgroundFill,
    textBackgroundPadding: clampNumber(input.textBackgroundPadding, DEFAULT_TOOL_SETTINGS.textBackgroundPadding, 0, 32),
    textBackgroundRadius: clampNumber(input.textBackgroundRadius, DEFAULT_TOOL_SETTINGS.textBackgroundRadius, 0, 24),
    textBackgroundOpacity: clampNumber(input.textBackgroundOpacity, DEFAULT_TOOL_SETTINGS.textBackgroundOpacity, 0.1, 1),
  };
}
