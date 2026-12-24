import { ToolType, type AnnotationNode } from "@/shared/types";
import type { LayerAttrsPatch } from "./layerAttrs";
import { getNumberLabelMetrics } from "./numberLabelMetrics";

export interface LayerTransformBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayerTransformPoint {
  x: number;
  y: number;
}

export interface KonvaLayerTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

export const MIN_TRANSFORM_SIZE = 5;
const MIN_STROKE_WIDTH = 1;
const MAX_STROKE_WIDTH = 20;
const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 120;

export function normalizeRotation(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const normalized = value % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

export function getLayerRotation(layer: AnnotationNode): number {
  return normalizeRotation(layer.attrs.rotation);
}

export function snapRotationToIncrement(value: unknown, increment = 15): number {
  if (typeof increment !== "number" || !Number.isFinite(increment) || increment <= 0) {
    return normalizeRotation(value);
  }
  return normalizeRotation(Math.round(normalizeRotation(value) / increment) * increment);
}

export function getLayerIntrinsicBounds(layer: AnnotationNode): LayerTransformBounds | null {
  switch (layer.type) {
    case ToolType.Rectangle:
    case ToolType.Highlight:
    case ToolType.Blur:
    case ToolType.Spotlight:
      return getRectBounds(layer.attrs.x, layer.attrs.y, layer.attrs.width, layer.attrs.height);
    case ToolType.Ellipse: {
      const x = numberValue(layer.attrs.x);
      const y = numberValue(layer.attrs.y);
      const radiusX = numberValue(layer.attrs.radiusX);
      const radiusY = numberValue(layer.attrs.radiusY);
      if (x === null || y === null || radiusX === null || radiusY === null) return null;
      return {
        x: x - Math.abs(radiusX),
        y: y - Math.abs(radiusY),
        width: Math.abs(radiusX) * 2,
        height: Math.abs(radiusY) * 2,
      };
    }
    case ToolType.NumberLabel: {
      const x = numberValue(layer.attrs.x);
      const y = numberValue(layer.attrs.y);
      if (x === null || y === null) return null;
      const metrics = getNumberLabelMetrics(layer.attrs.number, layer.attrs.radius);
      return {
        x: x - metrics.effectiveRadius,
        y: y - metrics.effectiveRadius,
        width: metrics.diameter,
        height: metrics.diameter,
      };
    }
    case ToolType.Magnifier:
    case ToolType.Stamp: {
      const x = numberValue(layer.attrs.x);
      const y = numberValue(layer.attrs.y);
      const radius = numberValue(layer.attrs.radius) ?? (layer.type === ToolType.Magnifier ? 50 : 30);
      if (x === null || y === null) return null;
      return {
        x: x - radius,
        y: y - radius,
        width: radius * 2,
        height: radius * 2,
      };
    }
    case ToolType.Text:
      return getTextBounds(layer.attrs.x, layer.attrs.y, layer.attrs.text, layer.attrs.fontSize);
    case ToolType.Freehand:
    case ToolType.Arrow:
    case ToolType.Measure:
      return getPointsBounds(layer.attrs.points);
  }
}

export function getLayerPivot(layer: AnnotationNode): LayerTransformPoint {
  const bounds = getLayerIntrinsicBounds(layer);
  if (!bounds) return { x: 0, y: 0 };
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
}

export function getLayerVisualBounds(layer: AnnotationNode): LayerTransformBounds | null {
  const bounds = getLayerIntrinsicBounds(layer);
  if (!bounds) return null;

  const rotation = getLayerRotation(layer);
  if (rotation === 0) return bounds;

  const pivot = getLayerPivot(layer);
  if (layer.type === ToolType.NumberLabel || layer.type === ToolType.Magnifier) return bounds;

  if (layer.type === ToolType.Ellipse) {
    const radians = rotation * Math.PI / 180;
    const radiusX = bounds.width / 2;
    const radiusY = bounds.height / 2;
    const halfWidth = Math.sqrt((radiusX * Math.cos(radians)) ** 2 + (radiusY * Math.sin(radians)) ** 2);
    const halfHeight = Math.sqrt((radiusX * Math.sin(radians)) ** 2 + (radiusY * Math.cos(radians)) ** 2);
    return cleanBounds({
      x: pivot.x - halfWidth,
      y: pivot.y - halfHeight,
      width: halfWidth * 2,
      height: halfHeight * 2,
    });
  }

  if (layer.type === ToolType.Freehand || layer.type === ToolType.Arrow || layer.type === ToolType.Measure) {
    const points = getRotatedPoints(layer.attrs.points, pivot, rotation);
    const pointBounds = points ? getPointsBounds(points) : null;
    return pointBounds ? cleanBounds(pointBounds) : bounds;
  }

  const corners = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height },
  ].map((point) => rotatePoint(point, pivot, rotation));

  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return cleanBounds({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
}

export function getLayerTransformPatch(layer: AnnotationNode, transform: KonvaLayerTransform): LayerAttrsPatch {
  const bounds = getLayerIntrinsicBounds(layer);
  if (!bounds) return {};

  const previousPivot = getLayerPivot(layer);
  const nextPivot = {
    x: finiteOr(transform.x, previousPivot.x),
    y: finiteOr(transform.y, previousPivot.y),
  };
  const scaleX = sanitizeScale(transform.scaleX);
  const scaleY = sanitizeScale(transform.scaleY);
  if (scaleX === null || scaleY === null) return {};
  const rotation = normalizeRotation(transform.rotation);

  switch (layer.type) {
    case ToolType.Rectangle:
    case ToolType.Highlight:
    case ToolType.Blur:
    case ToolType.Spotlight: {
      const width = Math.max(MIN_TRANSFORM_SIZE, bounds.width * scaleX);
      const height = Math.max(MIN_TRANSFORM_SIZE, bounds.height * scaleY);
      return { x: nextPivot.x - width / 2, y: nextPivot.y - height / 2, width, height, rotation };
    }
    case ToolType.Ellipse:
      return {
        x: nextPivot.x,
        y: nextPivot.y,
        radiusX: Math.max(MIN_TRANSFORM_SIZE / 2, bounds.width * scaleX / 2),
        radiusY: Math.max(MIN_TRANSFORM_SIZE / 2, bounds.height * scaleY / 2),
        rotation,
      };
    case ToolType.Text: {
      const scale = resolveUniformScale(scaleX, scaleY);
      const fontSize = clamp((numberValue(layer.attrs.fontSize) ?? 20) * scale, MIN_FONT_SIZE, MAX_FONT_SIZE);
      const width = Math.max(MIN_TRANSFORM_SIZE, bounds.width * scale);
      const height = Math.max(MIN_TRANSFORM_SIZE, bounds.height * scale);
      return { x: nextPivot.x - width / 2, y: nextPivot.y - height / 2, fontSize, rotation };
    }
    case ToolType.NumberLabel: {
      const scale = resolveUniformScale(scaleX, scaleY);
      const baseRadius = numberValue(layer.attrs.radius) ?? 16;
      return {
        x: nextPivot.x,
        y: nextPivot.y,
        radius: clamp(baseRadius * scale, 8, 80),
        rotation,
      };
    }
    case ToolType.Magnifier: {
      const scale = resolveUniformScale(scaleX, scaleY);
      const baseRadius = numberValue(layer.attrs.radius) ?? 50;
      return {
        x: nextPivot.x,
        y: nextPivot.y,
        radius: clamp(baseRadius * scale, 15, 300),
        rotation,
      };
    }
    case ToolType.Stamp: {
      const scale = resolveUniformScale(scaleX, scaleY);
      const baseRadius = numberValue(layer.attrs.radius) ?? 30;
      return {
        x: nextPivot.x,
        y: nextPivot.y,
        radius: clamp(baseRadius * scale, 12, 200),
        rotation,
      };
    }
    case ToolType.Freehand:
    case ToolType.Arrow:
    case ToolType.Measure: {
      const uniformScale = resolveUniformScale(scaleX, scaleY);
      const pointScaleX = layer.type === ToolType.Freehand ? uniformScale : scaleX;
      const pointScaleY = layer.type === ToolType.Freehand ? uniformScale : scaleY;
      const points = scalePointsAroundPivot(layer.attrs.points, previousPivot, nextPivot, pointScaleX, pointScaleY);
      if (!points) return {};
      const currentStrokeWidth = numberValue(layer.attrs.strokeWidth);
      return {
        points,
        ...(currentStrokeWidth === null ? {} : { strokeWidth: clamp(currentStrokeWidth * uniformScale, MIN_STROKE_WIDTH, MAX_STROKE_WIDTH) }),
        rotation,
      };
    }
  }
}

export function getLayerResizePatch(
  layer: AnnotationNode,
  size: { width: number; height: number },
): LayerAttrsPatch {
  const bounds = getLayerIntrinsicBounds(layer);
  if (!bounds || !Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) return {};
  const pivot = getLayerPivot(layer);
  return getLayerTransformPatch(layer, {
    x: pivot.x,
    y: pivot.y,
    scaleX: Math.max(MIN_TRANSFORM_SIZE, size.width) / Math.max(bounds.width, MIN_TRANSFORM_SIZE),
    scaleY: Math.max(MIN_TRANSFORM_SIZE, size.height) / Math.max(bounds.height, MIN_TRANSFORM_SIZE),
    rotation: getLayerRotation(layer),
  });
}

export function getArrowHeadSize(strokeWidth: unknown): { pointerLength: number; pointerWidth: number } {
  const stroke = clamp(numberValue(strokeWidth) ?? 3, MIN_STROKE_WIDTH, MAX_STROKE_WIDTH);
  const size = clamp((stroke / 3) * 10, 8, 32);
  return { pointerLength: size, pointerWidth: size };
}

export function getMeasureLabelFontSize(strokeWidth: unknown): number {
  const stroke = clamp(numberValue(strokeWidth) ?? 2, MIN_STROKE_WIDTH, MAX_STROKE_WIDTH);
  return clamp((stroke / 2) * 14, 12, 36);
}

function getRectBounds(xValue: unknown, yValue: unknown, widthValue: unknown, heightValue: unknown): LayerTransformBounds | null {
  const x = numberValue(xValue);
  const y = numberValue(yValue);
  const width = numberValue(widthValue);
  const height = numberValue(heightValue);
  if (x === null || y === null || width === null || height === null) return null;
  return {
    x: width >= 0 ? x : x + width,
    y: height >= 0 ? y : y + height,
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

function getTextBounds(xValue: unknown, yValue: unknown, textValue: unknown, fontSizeValue: unknown): LayerTransformBounds | null {
  const x = numberValue(xValue);
  const y = numberValue(yValue);
  if (x === null || y === null) return null;
  const text = typeof textValue === "string" ? textValue : "";
  const fontSize = numberValue(fontSizeValue) ?? 20;
  const lines = text.split("\n");
  const longestLine = lines.reduce((max, line) => Math.max(max, line.length), 0);
  return {
    x,
    y,
    width: Math.max(fontSize, longestLine * fontSize * 0.58),
    height: Math.max(fontSize * 1.3, lines.length * fontSize * 1.3),
  };
}

function getPointsBounds(points: unknown): LayerTransformBounds | null {
  if (!Array.isArray(points) || points.length < 4) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  points.forEach((value, index) => {
    if (typeof value !== "number" || !Number.isFinite(value)) return;
    if (index % 2 === 0) xs.push(value);
    else ys.push(value);
  });
  if (xs.length === 0 || ys.length === 0) return null;
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function getRotatedPoints(
  points: unknown,
  pivot: LayerTransformPoint,
  rotation: number,
): number[] | null {
  if (!Array.isArray(points) || points.length < 4) return null;
  const rotated: number[] = [];
  for (let index = 0; index < points.length; index += 2) {
    const x = points[index];
    const y = points[index + 1];
    if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) return null;
    const point = rotatePoint({ x, y }, pivot, rotation);
    rotated.push(point.x, point.y);
  }
  return rotated;
}

function scalePointsAroundPivot(
  points: unknown,
  previousPivot: LayerTransformPoint,
  nextPivot: LayerTransformPoint,
  scaleX: number,
  scaleY: number,
): number[] | null {
  if (!Array.isArray(points) || points.length < 4) return null;
  const deltaX = nextPivot.x - previousPivot.x;
  const deltaY = nextPivot.y - previousPivot.y;
  return points.map((value, index) => {
    if (typeof value !== "number" || !Number.isFinite(value)) return value;
    const pivot = index % 2 === 0 ? previousPivot.x : previousPivot.y;
    const delta = index % 2 === 0 ? deltaX : deltaY;
    const scale = index % 2 === 0 ? scaleX : scaleY;
    return pivot + (value - pivot) * scale + delta;
  });
}

function rotatePoint(point: LayerTransformPoint, pivot: LayerTransformPoint, rotation: number): LayerTransformPoint {
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos,
  };
}

function resolveUniformScale(scaleX: number, scaleY: number): number {
  return Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
}

function sanitizeScale(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return Math.max(0.01, value);
}

function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function cleanBounds(bounds: LayerTransformBounds): LayerTransformBounds {
  return {
    x: cleanGeometryNumber(bounds.x),
    y: cleanGeometryNumber(bounds.y),
    width: cleanGeometryNumber(bounds.width),
    height: cleanGeometryNumber(bounds.height),
  };
}

function cleanGeometryNumber(value: number): number {
  const nearestInteger = Math.round(value);
  return Math.abs(value - nearestInteger) < 1e-10 ? nearestInteger : value;
}
