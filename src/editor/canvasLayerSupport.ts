import { ToolType } from "@/shared/types";

export type TransformerAnchor =
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-right"
  | "bottom-right"
  | "bottom-center"
  | "bottom-left"
  | "middle-left";

const BOX_ANCHORS: TransformerAnchor[] = [
  "top-left",
  "top-center",
  "top-right",
  "middle-right",
  "bottom-right",
  "bottom-center",
  "bottom-left",
  "middle-left",
];

const CORNER_ANCHORS: TransformerAnchor[] = ["top-left", "top-right", "bottom-right", "bottom-left"];

const MIN_ZOOM = 0.1;
const WIDE_VIEW_ZOOM_THRESHOLD = 0.4;
const DEFAULT_HANDLE_SCREEN_SIZE = 8;
const MIN_HANDLE_HIT_SCREEN_SIZE = 10;
const DEFAULT_PADDING_SCREEN_SIZE = 10;
const DEFAULT_ROTATE_ANCHOR_OFFSET_SCREEN_SIZE = 26;
const DEFAULT_BORDER_STROKE_SCREEN_SIZE = 2;
const DEFAULT_ANCHOR_STROKE_SCREEN_SIZE = 1.5;
const DEFAULT_ANCHOR_CORNER_RADIUS_SCREEN_SIZE = 3;
const MAX_HANDLE_CANVAS_SIZE = DEFAULT_HANDLE_SCREEN_SIZE / Math.sqrt(WIDE_VIEW_ZOOM_THRESHOLD);

export function getTransformerHandleMetrics(zoom: number) {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? Math.max(zoom, MIN_ZOOM) : MIN_ZOOM;
  const screenAnchorSize = DEFAULT_HANDLE_SCREEN_SIZE * Math.sqrt(Math.min(safeZoom, 1));
  const anchorSize = Math.min(screenAnchorSize / safeZoom, MAX_HANDLE_CANVAS_SIZE);
  const visibleMetricScale = 1 / Math.max(safeZoom, WIDE_VIEW_ZOOM_THRESHOLD);

  return {
    anchorSize,
    anchorHitStrokeWidth: Math.max(0, MIN_HANDLE_HIT_SCREEN_SIZE / safeZoom - anchorSize),
    padding: DEFAULT_PADDING_SCREEN_SIZE * visibleMetricScale,
    rotateAnchorOffset: DEFAULT_ROTATE_ANCHOR_OFFSET_SCREEN_SIZE * visibleMetricScale,
    borderStrokeWidth: DEFAULT_BORDER_STROKE_SCREEN_SIZE * visibleMetricScale,
    anchorStrokeWidth: DEFAULT_ANCHOR_STROKE_SCREEN_SIZE * visibleMetricScale,
    anchorCornerRadius: DEFAULT_ANCHOR_CORNER_RADIUS_SCREEN_SIZE * visibleMetricScale,
  };
}

export function supportsTransformerResize(type: ToolType): boolean {
  return [
    ToolType.Rectangle,
    ToolType.Ellipse,
    ToolType.Highlight,
    ToolType.Blur,
    ToolType.Spotlight,
    ToolType.Magnifier,
    ToolType.Stamp,
    ToolType.Text,
    ToolType.NumberLabel,
    ToolType.Freehand,
    ToolType.Arrow,
    ToolType.Measure,
  ].includes(type);
}

export function isPointBasedLayer(type: ToolType): boolean {
  return [ToolType.Freehand, ToolType.Arrow, ToolType.Measure].includes(type);
}

export function keepsTransformerAspectRatio(type: ToolType): boolean {
  return [ToolType.Text, ToolType.NumberLabel, ToolType.Freehand, ToolType.Magnifier, ToolType.Stamp].includes(type);
}

export function getTransformerAnchors(type: ToolType): TransformerAnchor[] {
  return [ToolType.Text, ToolType.NumberLabel, ToolType.Freehand, ToolType.Arrow, ToolType.Measure, ToolType.Magnifier, ToolType.Stamp].includes(type)
    ? CORNER_ANCHORS
    : BOX_ANCHORS;
}
