import { describe, expect, it } from "vitest";
import { ToolType, type AnnotationNode } from "@/shared/types";
import {
  duplicateLayerSnapshot,
  getAlignmentUpdates,
  getBatchAlignmentUpdates,
  getBatchTranslationUpdates,
  getCombinedBounds,
  getDistributionUpdates,
  getIntersectingLayerIds,
  getLayerBounds,
  getNextLayerSelectionId,
  getReplacementSelectionId,
  getLayerVisibilitySnapshot,
  getSnappedDragState,
  hasMeaningfulLayerGeometry,
  isDefaultLayerName,
  reorderLayerIds,
  translateLayerAttrs,
} from "@/editor/layerUtils";

function layerWithNumberLabel(number: number): AnnotationNode {
  return {
    id: `number-label-${number}`,
    type: ToolType.NumberLabel,
    name: `number-label-${number}`,
    visible: true,
    locked: false,
    attrs: { x: 100, y: 80, number, radius: 16 },
  };
}

describe("layerUtils", () => {
  it("duplicates a positioned layer with a visible offset", () => {
    const layer: AnnotationNode = {
      id: "node-1",
      type: ToolType.Rectangle,
      name: "rectangle-node-1",
      visible: true,
      locked: false,
      attrs: {
        x: 20,
        y: 30,
        width: 120,
        height: 80,
        stroke: "#F97316",
        rotation: 30,
      },
    };

    const duplicate = duplicateLayerSnapshot(layer);

    expect(duplicate.id).not.toBe(layer.id);
    expect(duplicate.attrs.x).toBe(44);
    expect(duplicate.attrs.y).toBe(54);
    expect(duplicate.attrs.width).toBe(120);
    expect(duplicate.attrs.rotation).toBe(30);
  });

  it("preserves custom layer names when duplicating", () => {
    const layer: AnnotationNode = {
      id: "node-11",
      type: ToolType.Rectangle,
      name: "CTA Block",
      visible: true,
      locked: false,
      attrs: {
        x: 10,
        y: 10,
        width: 40,
        height: 20,
      },
    };

    const duplicate = duplicateLayerSnapshot(layer);

    expect(duplicate.name).toBe("CTA Block Copy");
    expect(isDefaultLayerName(layer)).toBe(false);
  });

  it("aligns rectangle layers to the requested canvas edge", () => {
    const layer: AnnotationNode = {
      id: "node-2",
      type: ToolType.Rectangle,
      name: "rectangle-node-2",
      visible: true,
      locked: false,
      attrs: {
        x: 20,
        y: 30,
        width: 50,
        height: 40,
      },
    };

    const updates = getAlignmentUpdates(layer, { x: 0, y: 0, width: 200, height: 120 }, "right");

    expect(updates).toEqual({ x: 150, y: 30 });
  });

  it("aligns, snaps, and marquee-selects against rotated visual bounds", () => {
    const rotated: AnnotationNode = {
      id: "rotated",
      type: ToolType.Rectangle,
      name: "rotated rectangle",
      visible: true,
      locked: false,
      attrs: { x: 20, y: 20, width: 100, height: 40, rotation: 90 },
    };

    expect(getLayerBounds(rotated)).toEqual({ x: 50, y: -10, width: 40, height: 100 });
    expect(getAlignmentUpdates(rotated, { x: 0, y: 0, width: 200, height: 120 }, "right")).toEqual({ x: 130, y: 20 });
    expect(getIntersectingLayerIds([rotated], { x: 45, y: -5, width: 10, height: 20 })).toEqual(["rotated"]);

    const snapped = getSnappedDragState(rotated, { x: 0, y: 0, width: 200, height: 120 }, -48, 0, 5);
    expect(snapped.dx).toBe(-50);
    expect(snapped.guides).toContainEqual({ orientation: "vertical", position: 0, kind: "edge" });
  });

  it("aligns point-based layers by translating their points", () => {
    const layer: AnnotationNode = {
      id: "node-3",
      type: ToolType.Measure,
      name: "measure-node-3",
      visible: true,
      locked: false,
      attrs: {
        points: [50, 20, 110, 40],
      },
    };

    const updates = getAlignmentUpdates(layer, { x: 0, y: 0, width: 200, height: 100 }, "bottom");

    expect(updates).toEqual({
      points: [50, 80, 110, 100],
    });
  });

  it("computes combined bounds across multiple layers", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-a",
        type: ToolType.Rectangle,
        name: "rectangle-node-a",
        visible: true,
        locked: false,
        attrs: { x: 20, y: 30, width: 60, height: 40 },
      },
      {
        id: "node-b",
        type: ToolType.Ellipse,
        name: "ellipse-node-b",
        visible: true,
        locked: false,
        attrs: { x: 140, y: 120, radiusX: 20, radiusY: 10 },
      },
    ];

    expect(getCombinedBounds(layers)).toEqual({
      x: 20,
      y: 30,
      width: 140,
      height: 100,
    });
  });

  it("uses the effective number-label radius for bounds", () => {
    const singleDigit = layerWithNumberLabel(9);
    const doubleDigit = layerWithNumberLabel(10);
    const tripleDigit = layerWithNumberLabel(100);

    const singleBounds = getLayerBounds(singleDigit)!;
    const doubleBounds = getLayerBounds(doubleDigit)!;
    const tripleBounds = getLayerBounds(tripleDigit)!;

    expect(singleBounds).toEqual({ x: 84, y: 64, width: 32, height: 32 });
    expect(doubleBounds.width).toBeGreaterThan(singleBounds.width);
    expect(tripleBounds.width).toBeGreaterThan(doubleBounds.width);
    expect(doubleBounds.x).toBe(100 - doubleBounds.width / 2);
    expect(tripleBounds.y).toBe(80 - tripleBounds.height / 2);
  });

  it("aligns multiple layers to the same selection edge", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-left",
        type: ToolType.Rectangle,
        name: "rectangle-node-left",
        visible: true,
        locked: false,
        attrs: { x: 40, y: 20, width: 40, height: 20 },
      },
      {
        id: "node-right",
        type: ToolType.Rectangle,
        name: "rectangle-node-right",
        visible: true,
        locked: false,
        attrs: { x: 140, y: 60, width: 50, height: 20 },
      },
    ];

    expect(getBatchAlignmentUpdates(layers, "left")).toEqual([
      { id: "node-right", updates: { x: 40, y: 60 } },
    ]);
  });

  it("distributes selected layers evenly across the horizontal axis", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-1",
        type: ToolType.Rectangle,
        name: "rectangle-node-1",
        visible: true,
        locked: false,
        attrs: { x: 0, y: 0, width: 20, height: 20 },
      },
      {
        id: "node-2",
        type: ToolType.Rectangle,
        name: "rectangle-node-2",
        visible: true,
        locked: false,
        attrs: { x: 70, y: 0, width: 20, height: 20 },
      },
      {
        id: "node-3",
        type: ToolType.Rectangle,
        name: "rectangle-node-3",
        visible: true,
        locked: false,
        attrs: { x: 200, y: 0, width: 20, height: 20 },
      },
    ];

    expect(getDistributionUpdates(layers, "horizontal")).toEqual([
      { id: "node-2", updates: { x: 100, y: 0 } },
    ]);
  });

  it("creates translation updates for an entire selected set", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-1",
        type: ToolType.Rectangle,
        name: "rectangle-node-1",
        visible: true,
        locked: false,
        attrs: { x: 10, y: 10, width: 20, height: 20 },
      },
      {
        id: "node-2",
        type: ToolType.Arrow,
        name: "arrow-node-2",
        visible: true,
        locked: false,
        attrs: { points: [0, 0, 40, 40] },
      },
    ];

    expect(getBatchTranslationUpdates(layers, 8, -4)).toEqual([
      { id: "node-1", updates: { x: 18, y: 6 } },
      { id: "node-2", updates: { points: [8, -4, 48, 36] } },
    ]);
  });

  it("finds visible layers that intersect a marquee rectangle", () => {
    const layers: AnnotationNode[] = [
      {
        id: "node-a",
        type: ToolType.Rectangle,
        name: "rectangle-node-a",
        visible: true,
        locked: false,
        attrs: { x: 20, y: 20, width: 40, height: 30 },
      },
      {
        id: "node-b",
        type: ToolType.Rectangle,
        name: "rectangle-node-b",
        visible: false,
        locked: false,
        attrs: { x: 30, y: 30, width: 40, height: 30 },
      },
      {
        id: "node-c",
        type: ToolType.Ellipse,
        name: "ellipse-node-c",
        visible: true,
        locked: false,
        attrs: { x: 120, y: 90, radiusX: 18, radiusY: 12 },
      },
    ];

    expect(getIntersectingLayerIds(layers, { x: 10, y: 10, width: 80, height: 60 })).toEqual(["node-a"]);
    expect(getIntersectingLayerIds(layers, { x: 90, y: 70, width: 80, height: 60 })).toEqual(["node-c"]);
  });

  it("reorders layers for front and backward actions", () => {
    const ids = ["a", "b", "c", "d"];

    expect(reorderLayerIds(ids, "b", "bring-front")).toEqual(["a", "c", "d", "b"]);
    expect(reorderLayerIds(ids, "c", "send-backward")).toEqual(["a", "c", "b", "d"]);
  });

  it("translates x/y and point-based attributes for nudging", () => {
    const pointLayer: AnnotationNode = {
      id: "node-4",
      type: ToolType.Arrow,
      name: "arrow-node-4",
      visible: true,
      locked: false,
      attrs: {
        points: [10, 20, 40, 60],
      },
    };

    const positionedLayer: AnnotationNode = {
      id: "node-5",
      type: ToolType.Text,
      name: "text-node-5",
      visible: true,
      locked: false,
      attrs: {
        x: 50,
        y: 80,
      },
    };

    expect(translateLayerAttrs(pointLayer, 3, -2)).toEqual({
      points: [13, 18, 43, 58],
    });

    expect(translateLayerAttrs(positionedLayer, -4, 6)).toEqual({
      x: 46,
      y: 86,
    });
  });

  it("snaps a dragged layer to canvas center and returns guide metadata", () => {
    const layer: AnnotationNode = {
      id: "node-6",
      type: ToolType.Rectangle,
      name: "rectangle-node-6",
      visible: true,
      locked: false,
      attrs: {
        x: 20,
        y: 30,
        width: 40,
        height: 20,
      },
    };

    const result = getSnappedDragState(
      layer,
      { x: 0, y: 0, width: 200, height: 120 },
      58,
      0,
      5
    );

    expect(result.dx).toBe(60);
    expect(result.dy).toBe(0);
    expect(result.guides).toEqual([
      { orientation: "vertical", position: 100, kind: "center" },
    ]);
  });

  it("snaps a dragged layer to another layer edge", () => {
    const layer: AnnotationNode = {
      id: "node-7",
      type: ToolType.Rectangle,
      name: "rectangle-node-7",
      visible: true,
      locked: false,
      attrs: {
        x: 20,
        y: 20,
        width: 40,
        height: 30,
      },
    };

    const result = getSnappedDragState(
      layer,
      { x: 0, y: 0, width: 300, height: 200 },
      116,
      0,
      5,
      [{ x: 180, y: 10, width: 60, height: 60 }]
    );

    expect(result.dx).toBe(120);
    expect(result.guides).toEqual(
      expect.arrayContaining([
        { orientation: "vertical", position: 180, kind: "edge" },
      ])
    );
  });

  it("picks the nearest remaining layer after deletion", () => {
    const layers: AnnotationNode[] = [
      { id: "a", type: ToolType.Rectangle, name: "rectangle-a", visible: true, locked: false, attrs: {} },
      { id: "b", type: ToolType.Rectangle, name: "rectangle-b", visible: true, locked: false, attrs: {} },
      { id: "c", type: ToolType.Rectangle, name: "rectangle-c", visible: true, locked: false, attrs: {} },
    ];

    expect(getReplacementSelectionId(layers, "b")).toBe("c");
    expect(getReplacementSelectionId(layers, "c")).toBe("b");
  });

  it("cycles layer selection in visible stack order", () => {
    const layers: AnnotationNode[] = [
      { id: "bottom", type: ToolType.Rectangle, name: "rectangle-bottom", visible: true, locked: false, attrs: {} },
      { id: "middle", type: ToolType.Rectangle, name: "rectangle-middle", visible: false, locked: false, attrs: {} },
      { id: "top", type: ToolType.Rectangle, name: "rectangle-top", visible: true, locked: false, attrs: {} },
    ];

    expect(getNextLayerSelectionId(layers, null, "forward")).toBe("top");
    expect(getNextLayerSelectionId(layers, "top", "forward")).toBe("bottom");
    expect(getNextLayerSelectionId(layers, "top", "backward")).toBe("bottom");
  });

  it("creates visibility snapshots for solo and reveal-all actions", () => {
    const layers: AnnotationNode[] = [
      { id: "a", type: ToolType.Rectangle, name: "rectangle-a", visible: true, locked: false, attrs: {} },
      { id: "b", type: ToolType.Rectangle, name: "rectangle-b", visible: true, locked: false, attrs: {} },
      { id: "c", type: ToolType.Rectangle, name: "rectangle-c", visible: false, locked: false, attrs: {} },
    ];

    const solo = getLayerVisibilitySnapshot(layers, "solo", "b");
    const showAll = getLayerVisibilitySnapshot(layers, "show-all");

    expect(solo?.map((layer) => ({ id: layer.id, visible: layer.visible }))).toEqual([
      { id: "a", visible: false },
      { id: "b", visible: true },
      { id: "c", visible: false },
    ]);
    expect(showAll?.every((layer) => layer.visible)).toBe(true);
  });

  it("rejects zero-size drawing artifacts while keeping meaningful lines", () => {
    expect(
      hasMeaningfulLayerGeometry({
        id: "node-zero-rect",
        type: ToolType.Rectangle,
        name: "rectangle-node-zero",
        visible: true,
        locked: false,
        attrs: { x: 10, y: 10, width: 0, height: 0 },
      })
    ).toBe(false);

    expect(
      hasMeaningfulLayerGeometry({
        id: "node-zero-arrow",
        type: ToolType.Arrow,
        name: "arrow-node-zero",
        visible: true,
        locked: false,
        attrs: { points: [20, 20, 20, 20] },
      })
    ).toBe(false);

    expect(
      hasMeaningfulLayerGeometry({
        id: "node-vertical-measure",
        type: ToolType.Measure,
        name: "measure-node-vertical",
        visible: true,
        locked: false,
        attrs: { points: [20, 20, 20, 48] },
      })
    ).toBe(true);
  });
});
