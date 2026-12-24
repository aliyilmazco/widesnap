import { describe, expect, it } from "vitest";
import { getConstrainedLineEndpoint, getConstrainedRadius, getConstrainedRectSize } from "@/editor/drawingUtils";

describe("drawingUtils", () => {
  it("snaps line endpoints to the nearest 45 degree angle", () => {
    const end = getConstrainedLineEndpoint({ x: 0, y: 0 }, { x: 40, y: 10 });

    expect(end.x).toBeCloseTo(Math.sqrt(1700), 4);
    expect(end.y).toBeCloseTo(0, 4);
  });

  it("returns square dimensions while preserving drag direction", () => {
    expect(getConstrainedRectSize({ x: 10, y: 10 }, { x: -20, y: 30 })).toEqual({
      width: -30,
      height: 30,
    });
  });

  it("uses the dominant drag delta for circle radii", () => {
    expect(getConstrainedRadius({ x: 50, y: 50 }, { x: 70, y: 95 })).toBe(45);
  });
});
