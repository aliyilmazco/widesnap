import type { AnnotationNode } from "@/shared/types";
import type { LayerAttrsPatch } from "./layerAttrs";
import {
  getCombinedBounds,
  getLayerBounds,
  translateLayerAttrs,
  type LayerBounds,
  type LayerRect,
} from "./layerGeometry";

export interface LayerUpdateInstruction {
  id: string;
  updates: LayerAttrsPatch;
}

export type LayerAlignment = "left" | "center-x" | "right" | "top" | "center-y" | "bottom";
export type LayerDistributionAxis = "horizontal" | "vertical";

export function getAlignmentUpdates(
  layer: AnnotationNode,
  rect: LayerRect,
  alignment: LayerAlignment
): LayerAttrsPatch | null {
  const bounds = getLayerBounds(layer);
  if (!bounds) return null;

  let dx = 0;
  let dy = 0;

  switch (alignment) {
    case "left":
      dx = rect.x - bounds.x;
      break;
    case "center-x":
      dx = rect.x + rect.width / 2 - (bounds.x + bounds.width / 2);
      break;
    case "right":
      dx = rect.x + rect.width - (bounds.x + bounds.width);
      break;
    case "top":
      dy = rect.y - bounds.y;
      break;
    case "center-y":
      dy = rect.y + rect.height / 2 - (bounds.y + bounds.height / 2);
      break;
    case "bottom":
      dy = rect.y + rect.height - (bounds.y + bounds.height);
      break;
  }

  if (dx === 0 && dy === 0) {
    return null;
  }

  return translateLayerAttrs(layer, dx, dy);
}

export function getBatchAlignmentUpdates(
  layers: AnnotationNode[],
  alignment: LayerAlignment
): LayerUpdateInstruction[] {
  const selectionBounds = getCombinedBounds(layers);
  if (!selectionBounds) {
    return [];
  }

  return layers
    .map((layer) => {
      const updates = getAlignmentUpdates(layer, selectionBounds, alignment);
      if (!updates) {
        return null;
      }

      return { id: layer.id, updates };
    })
    .filter((entry): entry is LayerUpdateInstruction => Boolean(entry));
}

export function getBatchTranslationUpdates(
  layers: AnnotationNode[],
  dx: number,
  dy: number
): LayerUpdateInstruction[] {
  return layers
    .map((layer) => {
      const updates = translateLayerAttrs(layer, dx, dy);
      if (Object.keys(updates).length === 0) {
        return null;
      }

      return { id: layer.id, updates };
    })
    .filter((entry): entry is LayerUpdateInstruction => Boolean(entry));
}

export function getDistributionUpdates(
  layers: AnnotationNode[],
  axis: LayerDistributionAxis
): LayerUpdateInstruction[] {
  if (layers.length < 3) {
    return [];
  }

  const sortable = layers
    .map((layer) => {
      const bounds = getLayerBounds(layer);
      if (!bounds) return null;

      const center = axis === "horizontal"
        ? bounds.x + bounds.width / 2
        : bounds.y + bounds.height / 2;

      return { layer, bounds, center };
    })
    .filter((entry): entry is { layer: AnnotationNode; bounds: LayerBounds; center: number } => Boolean(entry))
    .sort((left, right) => left.center - right.center);

  if (sortable.length < 3) {
    return [];
  }

  const first = sortable[0];
  const last = sortable[sortable.length - 1];
  const step = (last.center - first.center) / (sortable.length - 1);

  return sortable
    .slice(1, -1)
    .map((entry, index) => {
      const targetCenter = first.center + step * (index + 1);
      const delta = targetCenter - entry.center;
      const updates = axis === "horizontal"
        ? translateLayerAttrs(entry.layer, delta, 0)
        : translateLayerAttrs(entry.layer, 0, delta);

      if (Object.keys(updates).length === 0) {
        return null;
      }

      return { id: entry.layer.id, updates };
    })
    .filter((entry): entry is LayerUpdateInstruction => Boolean(entry));
}
