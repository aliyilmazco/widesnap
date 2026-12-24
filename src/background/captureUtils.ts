import { CaptureMode } from "@/shared/types";
import { MAX_STITCH_PIXELS } from "./captureBudget";

const MAX_CANVAS_DIMENSION = 32767;

export interface CanvasScaleInfo {
  scale: number;
  width: number;
  height: number;
}

export function normalizeCaptureScrollOffsets(offsets: number[], maxScrollY: number): number[] {
  const clampedMax = Math.max(0, maxScrollY);
  let previous = 0;

  return offsets.map((offset, index) => {
    const rounded = Math.round(offset);
    const clamped = Math.min(clampedMax, Math.max(0, rounded));
    const normalized = index === 0 ? clamped : Math.max(previous, clamped);
    previous = normalized;
    return normalized;
  });
}

export function getCapturePlacementOffsets(offsets: number[], devicePixelRatio: number, maxScrollY: number): number[] {
  const normalized = normalizeCaptureScrollOffsets(offsets, maxScrollY);
  const baseOffset = normalized[0] ?? 0;
  return normalized.map((offset) => Math.round((offset - baseOffset) * devicePixelRatio));
}

export function getCanvasScaleInfo(width: number, height: number): CanvasScaleInfo {
  if (width <= 0 || height <= 0) {
    return { scale: 1, width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  }

  const dimensionScale = Math.min(1, MAX_CANVAS_DIMENSION / width, MAX_CANVAS_DIMENSION / height);
  const areaScale = Math.min(1, Math.sqrt(MAX_STITCH_PIXELS / (width * height)));
  const scale = Math.min(dimensionScale, areaScale);
  const scaledWidth = width * scale;
  const scaledHeight = height * scale;

  return {
    scale,
    width: Math.max(1, Math.floor(scaledWidth)),
    height: Math.max(1, Math.floor(scaledHeight)),
  };
}

export function getCaptureModeForCommand(command: string): CaptureMode | null {
  switch (command) {
    case "capture-full-page":
      return CaptureMode.FullPage;
    case "capture-visible-area":
      return CaptureMode.VisibleArea;
    case "capture-region":
      return CaptureMode.Region;
    default:
      return null;
  }
}
