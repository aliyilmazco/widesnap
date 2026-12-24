import { describe, expect, it } from "vitest";
import { clampZoom, getStagePosForViewportResize, getViewportTransform, getZoomAnchoredStagePos } from "@/editor/viewport";

describe("viewport", () => {
  it("fits a target rect into the available viewport with padding", () => {
    const result = getViewportTransform(
      { x: 20, y: 10, width: 200, height: 100 },
      { width: 800, height: 600 },
      { padding: 40 }
    );

    expect(result.zoom).toBeCloseTo(3.6);
    expect(result.stagePos).toEqual({
      x: 400 - 120 * 3.6,
      y: 300 - 60 * 3.6,
    });
  });

  it("keeps the anchored world point stable while zooming", () => {
    const result = getZoomAnchoredStagePos(
      { x: 50, y: 80 },
      { x: 300, y: 220 },
      1,
      2
    );

    expect(result).toEqual({
      x: -200,
      y: -60,
    });
  });

  it("preserves the visible center when the viewport resizes", () => {
    const result = getStagePosForViewportResize(
      { x: 120, y: 40 },
      2,
      { width: 600, height: 400 },
      { width: 900, height: 500 }
    );

    expect(result).toEqual({
      x: 270,
      y: 90,
    });
  });

  it("clamps zoom into the supported editor range", () => {
    expect(clampZoom(0.01)).toBe(0.1);
    expect(clampZoom(7)).toBe(5);
  });
});
