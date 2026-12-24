import { describe, expect, it } from "vitest";
import { ToolType, type AnnotationNode } from "@/shared/types";
import {
  getArrowHeadSize,
  getLayerIntrinsicBounds,
  getLayerResizePatch,
  getLayerTransformPatch,
  getLayerVisualBounds,
  getMeasureLabelFontSize,
  normalizeRotation,
  snapRotationToIncrement,
} from "@/editor/layerTransform";

function layer(type: AnnotationNode["type"], attrs: AnnotationNode["attrs"]): AnnotationNode {
  return { id: `layer-${type}`, type, name: type, visible: true, locked: false, attrs };
}

describe("layerTransform", () => {
  it("normalizes persisted rotation values without requiring a draft migration", () => {
    expect(normalizeRotation(undefined)).toBe(0);
    expect(normalizeRotation(-15)).toBe(345);
    expect(normalizeRotation(735)).toBe(15);
    expect(snapRotationToIncrement(22)).toBe(15);
    expect(snapRotationToIncrement(23)).toBe(30);
    expect(snapRotationToIncrement(359)).toBe(0);
  });

  it("uses a rotated visual bounds box while preserving the intrinsic rectangle size", () => {
    const rectangle = layer(ToolType.Rectangle, { x: 10, y: 20, width: 100, height: 40, rotation: 90 });
    expect(getLayerIntrinsicBounds(rectangle)).toEqual({ x: 10, y: 20, width: 100, height: 40 });
    const visualBounds = getLayerVisualBounds(rectangle);
    expect(visualBounds).not.toBeNull();
    expect(visualBounds?.x).toBeCloseTo(40);
    expect(visualBounds?.y).toBeCloseTo(-10);
    expect(visualBounds?.width).toBeCloseTo(40);
    expect(visualBounds?.height).toBeCloseTo(100);
  });

  it("uses geometry-specific visual bounds for ellipses and point annotations", () => {
    const ellipse = layer(ToolType.Ellipse, { x: 100, y: 100, radiusX: 50, radiusY: 20, rotation: 90 });
    expect(getLayerVisualBounds(ellipse)).toEqual({ x: 80, y: 50, width: 40, height: 100 });

    const arrow = layer(ToolType.Arrow, { points: [0, 0, 30, 0, 30, 20], rotation: 90 });
    const visualBounds = getLayerVisualBounds(arrow);
    expect(visualBounds?.x).toBeCloseTo(5);
    expect(visualBounds?.y).toBeCloseTo(-5);
    expect(visualBounds?.width).toBeCloseTo(20);
    expect(visualBounds?.height).toBeCloseTo(30);
  });

  it("writes canonical box, ellipse, text, and marker attributes after a transform", () => {
    const rectangle = layer(ToolType.Rectangle, { x: 10, y: 20, width: 100, height: 40 });
    expect(getLayerTransformPatch(rectangle, { x: 80, y: 70, scaleX: 2, scaleY: 0.5, rotation: 30 })).toEqual({
      x: -20,
      y: 60,
      width: 200,
      height: 20,
      rotation: 30,
    });

    const ellipse = layer(ToolType.Ellipse, { x: 50, y: 60, radiusX: 20, radiusY: 10 });
    expect(getLayerTransformPatch(ellipse, { x: 70, y: 90, scaleX: 2, scaleY: 3, rotation: 45 })).toEqual({
      x: 70,
      y: 90,
      radiusX: 40,
      radiusY: 30,
      rotation: 45,
    });

    const text = layer(ToolType.Text, { x: 0, y: 0, text: "Hello", fontSize: 20 });
    expect(getLayerTransformPatch(text, { x: 50, y: 30, scaleX: 2, scaleY: 2, rotation: 15 })).toMatchObject({
      fontSize: 40,
      rotation: 15,
    });

    const marker = layer(ToolType.NumberLabel, { x: 20, y: 20, number: 5, radius: 16 });
    expect(getLayerTransformPatch(marker, { x: 40, y: 50, scaleX: 2, scaleY: 2, rotation: 270 })).toEqual({
      x: 40,
      y: 50,
      radius: 32,
      rotation: 270,
    });
  });

  it.each([ToolType.Freehand, ToolType.Arrow, ToolType.Measure] as const)(
    "scales %s points around their center and keeps the result readable",
    (type) => {
      const node = layer(type, { points: [0, 0, 20, 0], strokeWidth: 2 });
      expect(getLayerTransformPatch(node, { x: 20, y: 10, scaleX: 2, scaleY: 2, rotation: 90 })).toEqual({
        points: [0, 10, 40, 10],
        strokeWidth: 4,
        rotation: 90,
      });
    },
  );

  it("keeps freehand proportional while allowing arrow and measure geometry to scale by axis", () => {
    const freehand = layer(ToolType.Freehand, { points: [0, 0, 20, 10] });
    const arrow = layer(ToolType.Arrow, { points: [0, 0, 20, 10] });
    const measure = layer(ToolType.Measure, { points: [0, 0, 20, 10] });

    expect(getLayerTransformPatch(freehand, { x: 10, y: 5, scaleX: 2, scaleY: 1.5, rotation: 0 }).points).toEqual([
      -10, -5, 30, 15,
    ]);
    expect(getLayerTransformPatch(arrow, { x: 10, y: 5, scaleX: 2, scaleY: 1.5, rotation: 0 }).points).toEqual([
      -10, -2.5, 30, 12.5,
    ]);
    expect(getLayerTransformPatch(measure, { x: 10, y: 5, scaleX: 2, scaleY: 1.5, rotation: 0 }).points).toEqual([
      -10, -2.5, 30, 12.5,
    ]);
  });

  it("resizes a layer from inspector dimensions around its current pivot", () => {
    const rectangle = layer(ToolType.Rectangle, { x: 10, y: 20, width: 100, height: 40, rotation: 45 });
    expect(getLayerResizePatch(rectangle, { width: 200, height: 80 })).toEqual({
      x: -40,
      y: 0,
      width: 200,
      height: 80,
      rotation: 45,
    });
  });

  it("rejects invalid transform scales and clamps visible dimensions to the intrinsic minimum", () => {
    const rectangle = layer(ToolType.Rectangle, { x: 0, y: 0, width: 30, height: 20 });
    expect(getLayerTransformPatch(rectangle, { x: 15, y: 10, scaleX: -1, scaleY: 1, rotation: 0 })).toEqual({});
    expect(getLayerResizePatch(rectangle, { width: 0, height: 20 })).toEqual({});
    expect(getLayerResizePatch(rectangle, { width: 1, height: 1 })).toMatchObject({ width: 5, height: 5 });
  });

  it("keeps arrow heads and measure labels within readable bounds", () => {
    expect(getArrowHeadSize(3)).toEqual({ pointerLength: 10, pointerWidth: 10 });
    expect(getArrowHeadSize(100)).toEqual({ pointerLength: 32, pointerWidth: 32 });
    expect(getMeasureLabelFontSize(2)).toBe(14);
    expect(getMeasureLabelFontSize(100)).toBe(36);
  });
});
