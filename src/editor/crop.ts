import type { AnnotationNode } from "@/shared/types";
import { isPointBasedLayer } from "./canvasLayerSupport";
import { cloneLayer } from "./layerAttrs";
import { getLayerBounds, getPointsBounds, translateLayerAttrs } from "./layerGeometry";

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CropBounds {
  width: number;
  height: number;
}

export function clampCropRect(rect: CropRect, bounds: CropBounds): CropRect | null {
  if (bounds.width <= 0 || bounds.height <= 0) {
    return null;
  }

  const left = clampNumber(Math.min(rect.x, rect.x + rect.w), 0, bounds.width);
  const top = clampNumber(Math.min(rect.y, rect.y + rect.h), 0, bounds.height);
  const right = clampNumber(Math.max(rect.x, rect.x + rect.w), 0, bounds.width);
  const bottom = clampNumber(Math.max(rect.y, rect.y + rect.h), 0, bounds.height);

  if (right <= left || bottom <= top) {
    return null;
  }

  return {
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
  };
}

export function cropLayerSnapshot(layers: AnnotationNode[], rect: CropRect): AnnotationNode[] {
  return layers.flatMap((layer) => {
    if (!intersectsCrop(layer, rect)) {
      return [];
    }

    const next = cloneLayer(layer);
    Object.assign(next.attrs, translateLayerAttrs(next, -rect.x, -rect.y));
    return [next];
  });
}

function intersectsCrop(layer: AnnotationNode, crop: CropRect): boolean {
  // getLayerBounds ignores point arrays shorter than two coordinate pairs; a
  // degenerate single-point line layer still has a position, so measure it
  // here to keep dropping it when it falls fully outside the crop.
  const bounds = getLayerBounds(layer)
    ?? (isPointBasedLayer(layer.type) ? getPointsBounds(layer.attrs.points, 2) : null);
  if (!bounds) return true;

  return !(
    bounds.x + bounds.width <= crop.x ||
    bounds.y + bounds.height <= crop.y ||
    bounds.x >= crop.x + crop.w ||
    bounds.y >= crop.y + crop.h
  );
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
