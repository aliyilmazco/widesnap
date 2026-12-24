import type { AnnotationNode } from "@/shared/types";
import { getLayerBounds, type LayerRect } from "./layerGeometry";

export interface SnapGuide {
  orientation: "vertical" | "horizontal";
  position: number;
  kind: "edge" | "center";
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

export function getSnappedDragState(
  layer: AnnotationNode,
  rect: LayerRect,
  dx: number,
  dy: number,
  threshold: number,
  otherRects: LayerRect[] = []
): SnapResult {
  const bounds = getLayerBounds(layer);
  if (!bounds) {
    return { dx, dy, guides: [] };
  }

  const proposed = {
    x: bounds.x + dx,
    y: bounds.y + dy,
    width: bounds.width,
    height: bounds.height,
  };
  const guides: SnapGuide[] = [];

  const verticalCandidates = getCanvasSnapCandidates(proposed, rect);
  const horizontalCandidates = getCanvasSnapCandidates(proposed, rect, "horizontal");

  otherRects.forEach((otherRect) => {
    verticalCandidates.push(...getLayerSnapCandidates(proposed, otherRect));
    horizontalCandidates.push(...getLayerSnapCandidates(proposed, otherRect, "horizontal"));
  });

  const snapX = getBestSnap(verticalCandidates, threshold);
  const snapY = getBestSnap(horizontalCandidates, threshold);

  if (snapX) {
    dx += snapX.delta;
    guides.push({ orientation: snapX.orientation, position: snapX.position, kind: snapX.kind });
  }

  if (snapY) {
    dy += snapY.delta;
    guides.push({ orientation: snapY.orientation, position: snapY.position, kind: snapY.kind });
  }

  return { dx, dy, guides };
}

function getCanvasSnapCandidates(
  proposed: LayerRect,
  rect: LayerRect,
  orientation: "vertical" | "horizontal" = "vertical"
): Array<{
  position: number;
  delta: number;
  orientation: "vertical" | "horizontal";
  kind: "edge" | "center";
}> {
  if (orientation === "vertical") {
    return [
      { position: rect.x, delta: rect.x - proposed.x, orientation, kind: "edge" },
      { position: rect.x + rect.width / 2, delta: rect.x + rect.width / 2 - (proposed.x + proposed.width / 2), orientation, kind: "center" },
      { position: rect.x + rect.width, delta: rect.x + rect.width - (proposed.x + proposed.width), orientation, kind: "edge" },
    ];
  }

  return [
    { position: rect.y, delta: rect.y - proposed.y, orientation, kind: "edge" },
    { position: rect.y + rect.height / 2, delta: rect.y + rect.height / 2 - (proposed.y + proposed.height / 2), orientation, kind: "center" },
    { position: rect.y + rect.height, delta: rect.y + rect.height - (proposed.y + proposed.height), orientation, kind: "edge" },
  ];
}

function getLayerSnapCandidates(
  proposed: LayerRect,
  rect: LayerRect,
  orientation: "vertical" | "horizontal" = "vertical"
): Array<{
  position: number;
  delta: number;
  orientation: "vertical" | "horizontal";
  kind: "edge" | "center";
}> {
  if (orientation === "vertical") {
    return [
      { position: rect.x, delta: rect.x - proposed.x, orientation, kind: "edge" },
      { position: rect.x + rect.width / 2, delta: rect.x + rect.width / 2 - (proposed.x + proposed.width / 2), orientation, kind: "center" },
      { position: rect.x + rect.width, delta: rect.x + rect.width - (proposed.x + proposed.width), orientation, kind: "edge" },
      { position: rect.x, delta: rect.x - (proposed.x + proposed.width), orientation, kind: "edge" },
      { position: rect.x + rect.width, delta: rect.x + rect.width - proposed.x, orientation, kind: "edge" },
    ];
  }

  return [
    { position: rect.y, delta: rect.y - proposed.y, orientation, kind: "edge" },
    { position: rect.y + rect.height / 2, delta: rect.y + rect.height / 2 - (proposed.y + proposed.height / 2), orientation, kind: "center" },
    { position: rect.y + rect.height, delta: rect.y + rect.height - (proposed.y + proposed.height), orientation, kind: "edge" },
    { position: rect.y, delta: rect.y - (proposed.y + proposed.height), orientation, kind: "edge" },
    { position: rect.y + rect.height, delta: rect.y + rect.height - proposed.y, orientation, kind: "edge" },
  ];
}

function getBestSnap<
  T extends {
    delta: number;
    position: number;
    orientation: "vertical" | "horizontal";
    kind: "edge" | "center";
  },
>(candidates: T[], threshold: number): T | null {
  let best: T | null = null;

  candidates.forEach((candidate) => {
    if (Math.abs(candidate.delta) > threshold) {
      return;
    }

    if (!best || Math.abs(candidate.delta) < Math.abs(best.delta)) {
      best = candidate;
    }
  });

  return best;
}
