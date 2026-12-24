import { describe, expect, it } from "vitest";
import { ToolType, type AnnotationNode } from "@/shared/types";
import { clampCropRect, cropLayerSnapshot } from "@/editor/crop";
import { cloneLayers } from "@/editor/layerAttrs";

describe("crop helpers", () => {
  it("deep clones layers without reusing attrs arrays", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-1",
        type: ToolType.Arrow,
        name: "arrow",
        visible: true,
        locked: false,
        attrs: { points: [10, 20, 30, 40] },
      },
    ];

    const cloned = cloneLayers(layers);
    (cloned[0].attrs.points as number[])[0] = 999;

    expect((layers[0].attrs.points as number[])[0]).toBe(10);
  });

  it("shifts x/y and point-based layers into crop coordinates", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-1",
        type: ToolType.Rectangle,
        name: "rect",
        visible: true,
        locked: false,
        attrs: { x: 120, y: 80, width: 60, height: 40 },
      },
      {
        id: "node-2",
        type: ToolType.Measure,
        name: "measure",
        visible: true,
        locked: false,
        attrs: { points: [100, 140, 220, 260] },
      },
    ];

    const cropped = cropLayerSnapshot(layers, { x: 20, y: 40, w: 300, h: 200 });

    expect(cropped[0].attrs.x).toBe(100);
    expect(cropped[0].attrs.y).toBe(40);
    expect(cropped[1].attrs.points).toEqual([80, 100, 200, 220]);
  });

  it("drops layers that are fully outside the crop area", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-1",
        type: ToolType.Rectangle,
        name: "inside",
        visible: true,
        locked: false,
        attrs: { x: 40, y: 50, width: 30, height: 20 },
      },
      {
        id: "node-2",
        type: ToolType.Text,
        name: "outside",
        visible: true,
        locked: false,
        attrs: { x: 500, y: 500, text: "Far away", fontSize: 20 },
      },
    ];

    const cropped = cropLayerSnapshot(layers, { x: 20, y: 40, w: 120, h: 80 });

    expect(cropped).toHaveLength(1);
    expect(cropped[0].id).toBe("node-1");
  });

  it("uses rotated visual bounds for crop retention and preserves rotation while translating", () => {
    const rotatedRectangle: AnnotationNode = {
      id: "node-rotated",
      type: ToolType.Rectangle,
      name: "rotated rectangle",
      visible: true,
      locked: false,
      attrs: { x: 90, y: 40, width: 80, height: 20, rotation: 90 },
    };

    const cropped = cropLayerSnapshot([rotatedRectangle], { x: 120, y: 0, w: 20, h: 20 });

    expect(cropped).toHaveLength(1);
    expect(cropped[0].attrs).toMatchObject({ x: -30, y: 40, rotation: 90 });
  });

  it("drops degenerate single-point line layers outside the crop area", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-1",
        type: ToolType.Freehand,
        name: "dot inside",
        visible: true,
        locked: false,
        attrs: { points: [50, 60] },
      },
      {
        id: "node-2",
        type: ToolType.Freehand,
        name: "dot outside",
        visible: true,
        locked: false,
        attrs: { points: [500, 500] },
      },
    ];

    const cropped = cropLayerSnapshot(layers, { x: 20, y: 40, w: 300, h: 200 });

    expect(cropped.map((layer) => layer.id)).toEqual(["node-1"]);
    expect(cropped[0].attrs.points).toEqual([30, 20]);
  });

  it("clamps crop rectangles to the loaded image bounds", () => {
    expect(
      clampCropRect(
        { x: -40, y: 50, w: 200, h: 120 },
        { width: 120, height: 100 }
      )
    ).toEqual({
      x: 0,
      y: 50,
      w: 120,
      h: 50,
    });
  });
});
