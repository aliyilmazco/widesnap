import { describe, expect, it } from "vitest";
import {
  getTransformerAnchors,
  getTransformerHandleMetrics,
  isPointBasedLayer,
  keepsTransformerAspectRatio,
  supportsTransformerResize,
} from "@/editor/canvasLayerSupport";
import { ToolType } from "@/shared/types";

describe("supportsTransformerResize", () => {
  it("allows transformer resize for every annotation layer", () => {
    expect(supportsTransformerResize(ToolType.Rectangle)).toBe(true);
    expect(supportsTransformerResize(ToolType.Ellipse)).toBe(true);
    expect(supportsTransformerResize(ToolType.Highlight)).toBe(true);
    expect(supportsTransformerResize(ToolType.Blur)).toBe(true);

    expect(supportsTransformerResize(ToolType.Text)).toBe(true);
    expect(supportsTransformerResize(ToolType.Freehand)).toBe(true);
    expect(supportsTransformerResize(ToolType.Arrow)).toBe(true);
    expect(supportsTransformerResize(ToolType.NumberLabel)).toBe(true);
    expect(supportsTransformerResize(ToolType.Measure)).toBe(true);
  });
});

describe("transformer policy", () => {
  it("keeps text and geometry-driven annotations proportional with corner-only anchors", () => {
    expect(keepsTransformerAspectRatio(ToolType.Text)).toBe(true);
    expect(keepsTransformerAspectRatio(ToolType.Arrow)).toBe(false);
    expect(keepsTransformerAspectRatio(ToolType.Rectangle)).toBe(false);
    expect(getTransformerAnchors(ToolType.Arrow)).toEqual(["top-left", "top-right", "bottom-right", "bottom-left"]);
    expect(getTransformerAnchors(ToolType.Rectangle)).toContain("middle-right");
  });
});

describe("getTransformerHandleMetrics", () => {
  it.each([
    [5, 8, 2],
    [1, 8, 2],
    [0.5, 8 * Math.sqrt(0.5), 2],
    [0.4, 8 * Math.sqrt(0.4), 2],
    [0.25, (8 / Math.sqrt(0.4)) * 0.25, 1.25],
    [0.1, (8 / Math.sqrt(0.4)) * 0.1, 0.5],
  ])("caps visible transformer growth below the wide-view threshold at %d zoom", (zoom, expectedAnchorScreenSize, expectedBorderScreenSize) => {
    const metrics = getTransformerHandleMetrics(zoom);
    const safeZoom = Math.max(zoom, 0.1);

    expect(metrics.anchorSize * safeZoom).toBeCloseTo(expectedAnchorScreenSize);
    expect(metrics.borderStrokeWidth * safeZoom).toBeCloseTo(expectedBorderScreenSize);
    expect((metrics.anchorSize + metrics.anchorHitStrokeWidth) * safeZoom).toBeCloseTo(10);
  });

  it("caps every visible transformer metric at its 40% canvas-space value", () => {
    const thresholdMetrics = getTransformerHandleMetrics(0.4);
    const wideViewMetrics = getTransformerHandleMetrics(0.1);

    expect(wideViewMetrics).toMatchObject({
      anchorSize: thresholdMetrics.anchorSize,
      padding: thresholdMetrics.padding,
      rotateAnchorOffset: thresholdMetrics.rotateAnchorOffset,
      borderStrokeWidth: thresholdMetrics.borderStrokeWidth,
      anchorStrokeWidth: thresholdMetrics.anchorStrokeWidth,
      anchorCornerRadius: thresholdMetrics.anchorCornerRadius,
    });
  });

  it("normalizes invalid and non-positive zoom values to the supported minimum", () => {
    expect(getTransformerHandleMetrics(Number.NaN)).toEqual(getTransformerHandleMetrics(0.1));
    expect(getTransformerHandleMetrics(0)).toEqual(getTransformerHandleMetrics(0.1));
    expect(getTransformerHandleMetrics(-1)).toEqual(getTransformerHandleMetrics(0.1));
  });
});

describe("isPointBasedLayer", () => {
  it("marks stroke-driven layers as point based", () => {
    expect(isPointBasedLayer(ToolType.Freehand)).toBe(true);
    expect(isPointBasedLayer(ToolType.Arrow)).toBe(true);
    expect(isPointBasedLayer(ToolType.Measure)).toBe(true);

    expect(isPointBasedLayer(ToolType.Rectangle)).toBe(false);
    expect(isPointBasedLayer(ToolType.Ellipse)).toBe(false);
    expect(isPointBasedLayer(ToolType.Text)).toBe(false);
  });
});
