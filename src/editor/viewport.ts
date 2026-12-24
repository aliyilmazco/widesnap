import type { LayerRect } from "./layerUtils";

export interface ViewportSize {
  width: number;
  height: number;
}

export interface StagePosition {
  x: number;
  y: number;
}

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 5;

export function clampZoom(zoom: number, min = MIN_ZOOM, max = MAX_ZOOM): number {
  return Math.min(max, Math.max(min, zoom));
}

export function getViewportTransform(
  targetRect: LayerRect,
  viewportSize: ViewportSize,
  options: {
    padding?: number;
    maxZoom?: number;
    zoom?: number;
  } = {}
): { zoom: number; stagePos: StagePosition } {
  const { padding = 48, maxZoom = MAX_ZOOM, zoom } = options;
  const safeWidth = Math.max(targetRect.width, 1);
  const safeHeight = Math.max(targetRect.height, 1);

  const nextZoom = zoom !== undefined
    ? clampZoom(zoom, MIN_ZOOM, maxZoom)
    : clampZoom(
        Math.min(
          Math.max(viewportSize.width - padding * 2, 1) / safeWidth,
          Math.max(viewportSize.height - padding * 2, 1) / safeHeight,
          maxZoom
        )
      );

  return {
    zoom: nextZoom,
    stagePos: {
      x: viewportSize.width / 2 - (targetRect.x + targetRect.width / 2) * nextZoom,
      y: viewportSize.height / 2 - (targetRect.y + targetRect.height / 2) * nextZoom,
    },
  };
}

export function getZoomAnchoredStagePos(
  stagePos: StagePosition,
  anchor: { x: number; y: number },
  prevZoom: number,
  nextZoom: number
): StagePosition {
  const safePrevZoom = Math.max(prevZoom, MIN_ZOOM);
  const safeNextZoom = Math.max(nextZoom, MIN_ZOOM);
  const worldX = (anchor.x - stagePos.x) / safePrevZoom;
  const worldY = (anchor.y - stagePos.y) / safePrevZoom;

  return {
    x: anchor.x - worldX * safeNextZoom,
    y: anchor.y - worldY * safeNextZoom,
  };
}

export function getViewportCenter(viewportSize: ViewportSize): { x: number; y: number } {
  return {
    x: viewportSize.width / 2,
    y: viewportSize.height / 2,
  };
}

export function getStagePosForViewportResize(
  stagePos: StagePosition,
  zoom: number,
  previousViewportSize: ViewportSize,
  nextViewportSize: ViewportSize
): StagePosition {
  const safeZoom = Math.max(zoom, MIN_ZOOM);
  const worldX = (previousViewportSize.width / 2 - stagePos.x) / safeZoom;
  const worldY = (previousViewportSize.height / 2 - stagePos.y) / safeZoom;

  return {
    x: nextViewportSize.width / 2 - worldX * safeZoom,
    y: nextViewportSize.height / 2 - worldY * safeZoom,
  };
}
