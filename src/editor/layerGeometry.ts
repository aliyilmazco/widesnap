import { ToolType, type AnnotationNode } from "@/shared/types";
import type { LayerAttrsPatch } from "./layerAttrs";
import { getLayerVisualBounds } from "./layerTransform";

export interface LayerBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayerRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_SHAPE_SIZE = 2;
const MIN_LINE_LENGTH = 2;

export function translateLayerAttrs(layer: AnnotationNode, dx: number, dy: number): LayerAttrsPatch {
  const updates: LayerAttrsPatch = {};

  if (Array.isArray(layer.attrs.points)) {
    updates.points = layer.attrs.points.map((point, index) => point + (index % 2 === 0 ? dx : dy));
  }

  if (typeof layer.attrs.x === "number") {
    updates.x = layer.attrs.x + dx;
  }

  if (typeof layer.attrs.y === "number") {
    updates.y = layer.attrs.y + dy;
  }

  return updates;
}

export function getLayerBounds(layer: AnnotationNode): LayerBounds | null {
  return getLayerVisualBounds(layer);
}

export function hasMeaningfulLayerGeometry(layer: AnnotationNode): boolean {
  switch (layer.type) {
    case ToolType.NumberLabel:
      return true;
    case ToolType.Text:
      return typeof layer.attrs.text === "string" && layer.attrs.text.trim().length > 0;
    case ToolType.Freehand:
    case ToolType.Arrow:
    case ToolType.Measure: {
      const bounds = getLayerBounds(layer);
      return Boolean(bounds && Math.max(bounds.width, bounds.height) >= MIN_LINE_LENGTH);
    }
    case ToolType.Rectangle:
    case ToolType.Highlight:
    case ToolType.Blur:
    case ToolType.Spotlight:
    case ToolType.Ellipse: {
      const bounds = getLayerBounds(layer);
      return Boolean(bounds && bounds.width >= MIN_SHAPE_SIZE && bounds.height >= MIN_SHAPE_SIZE);
    }
    case ToolType.Magnifier:
    case ToolType.Stamp:
      return true;
    default:
      return true;
  }
}

export function getCombinedBounds(layers: AnnotationNode[]): LayerBounds | null {
  const bounds = layers
    .map((layer) => getLayerBounds(layer))
    .filter((entry): entry is LayerBounds => Boolean(entry));

  if (bounds.length === 0) {
    return null;
  }

  const minX = Math.min(...bounds.map((entry) => entry.x));
  const minY = Math.min(...bounds.map((entry) => entry.y));
  const maxX = Math.max(...bounds.map((entry) => entry.x + entry.width));
  const maxY = Math.max(...bounds.map((entry) => entry.y + entry.height));

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function getIntersectingLayerIds(layers: AnnotationNode[], rect: LayerRect): string[] {
  const normalizedRect = normalizeRect(rect.x, rect.y, rect.width, rect.height);

  return layers
    .filter((layer) => layer.visible)
    .map((layer) => {
      const bounds = getLayerBounds(layer);
      if (!bounds || !rectsIntersect(bounds, normalizedRect)) {
        return null;
      }

      return layer.id;
    })
    .filter((id): id is string => Boolean(id));
}

function normalizeRect(x: number, y: number, width: number, height: number): LayerBounds {
  return {
    x: width >= 0 ? x : x + width,
    y: height >= 0 ? y : y + height,
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

function rectsIntersect(a: LayerBounds, b: LayerBounds): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function getPointsBounds(points: unknown, minEntries = 4): LayerBounds | null {
  if (!Array.isArray(points) || points.length < minEntries) {
    return null;
  }

  const xs: number[] = [];
  const ys: number[] = [];

  points.forEach((point, index) => {
    if (typeof point !== "number") return;
    if (index % 2 === 0) xs.push(point);
    else ys.push(point);
  });

  if (xs.length === 0 || ys.length === 0) {
    return null;
  }

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
