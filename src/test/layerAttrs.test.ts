import { describe, expect, it } from "vitest";
import { ToolType, type AnnotationNode } from "@/shared/types";
import {
  cloneLayer,
  getNumberAttr,
  getPreviousLayerAttrs,
  getStringAttr,
  mergeLayerAttrs,
  type LayerAttrsPatch,
} from "@/editor/layerAttrs";

describe("layerAttrs", () => {
  it("normalizes finite numeric attrs with nullable and fallback contracts", () => {
    expect(getNumberAttr(12)).toBe(12);
    expect(getNumberAttr(0)).toBe(0);
    expect(getNumberAttr(Number.NaN)).toBeNull();
    expect(getNumberAttr("12")).toBeNull();
    expect(getNumberAttr("12", 5)).toBe(5);
    expect(getNumberAttr(Number.POSITIVE_INFINITY, 5)).toBe(5);
  });

  it("normalizes non-empty string attrs with a fallback", () => {
    expect(getStringAttr("hello", "fallback")).toBe("hello");
    expect(getStringAttr("", "fallback")).toBe("fallback");
    expect(getStringAttr(null, "fallback")).toBe("fallback");
  });

  it("deep-clones array and object values when cloning a layer snapshot", () => {
    const layer: AnnotationNode = {
      id: "node-1",
      type: ToolType.Measure,
      name: "measure-node-1",
      visible: true,
      locked: false,
      attrs: {
        points: [10, 20, 30, 40],
        dash: [5, 5],
        rotation: 45,
      },
    };

    const clone = cloneLayer(layer);

    expect(clone).toEqual(layer);
    expect(clone).not.toBe(layer);
    expect(clone.attrs).not.toBe(layer.attrs);
    expect(clone.attrs.points).not.toBe(layer.attrs.points);
    expect(clone.attrs.dash).not.toBe(layer.attrs.dash);
    expect(clone.attrs.rotation).toBe(45);
  });

  it("merges a typed patch without mutating existing attrs", () => {
    const attrs = {
      x: 12,
      y: 20,
      width: 80,
      height: 40,
      stroke: "#ff7a18",
    };
    const patch: LayerAttrsPatch = { x: 24, strokeWidth: 4 };

    const next = mergeLayerAttrs(attrs, patch);

    expect(next).toEqual({
      x: 24,
      y: 20,
      width: 80,
      height: 40,
      stroke: "#ff7a18",
      strokeWidth: 4,
    });
    expect(attrs).toEqual({
      x: 12,
      y: 20,
      width: 80,
      height: 40,
      stroke: "#ff7a18",
    });
  });

  it("captures previous values only for changed attrs", () => {
    const layer: AnnotationNode = {
      id: "node-2",
      type: ToolType.Rectangle,
      name: "rectangle-node-2",
      visible: true,
      locked: false,
      attrs: {
        x: 40,
        y: 50,
        width: 100,
        height: 60,
      },
    };

    expect(getPreviousLayerAttrs(layer, { x: 80, width: 120 })).toEqual({
      x: 40,
      width: 100,
    });
  });
});
