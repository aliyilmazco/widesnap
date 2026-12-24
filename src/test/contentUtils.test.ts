import { describe, expect, it } from "vitest";
import { ToolType, type AnnotationLayerType, type AnnotationNode } from "@/shared/types";
import {
  getRestoreWindowScroll,
  getScrollCandidateScore,
  isPrimaryFixedScrollCandidate,
  isScrollableCaptureRect,
  offsetRect,
  rectContainsPoint,
  rectsIntersect,
} from "@/content/contentUtils";
import { getNextLabelNumber } from "@/shared/layers";

function createLayer(id: string, type: AnnotationLayerType, attrs: Record<string, unknown>): AnnotationNode {
  return {
    id,
    type,
    name: `${type}-${id}`,
    visible: true,
    locked: false,
    attrs,
  } as AnnotationNode;
}

describe("contentUtils", () => {
  it("restores both x and y window scroll coordinates", () => {
    expect(getRestoreWindowScroll({ x: 240, y: 1280 })).toEqual({ x: 240, y: 1280 });
  });

  it("derives the next number label from existing layers", () => {
    const layers = [
      createLayer("node-1", ToolType.NumberLabel, { number: 2 }),
      createLayer("node-2", ToolType.Rectangle, { x: 10, y: 20, width: 100, height: 50 }),
      createLayer("node-3", ToolType.NumberLabel, { number: 7 }),
    ];

    expect(getNextLabelNumber(layers)).toBe(8);
  });

  it("starts numbering from one when no labels exist", () => {
    expect(getNextLabelNumber([])).toBe(1);
  });

  it("rejects narrow ad-like regions as full-page scroll candidates", () => {
    expect(
      isScrollableCaptureRect(
        { top: 0, left: 1120, width: 300, height: 860 },
        { width: 1440, height: 900 }
      )
    ).toBe(false);

    expect(
      isScrollableCaptureRect(
        { top: 64, left: 120, width: 920, height: 760 },
        { width: 1440, height: 900 }
      )
    ).toBe(true);
  });

  it("offsets iframe child rects into top-level viewport coordinates", () => {
    expect(
      offsetRect(
        { top: 80, left: 120, width: 1000, height: 720 },
        { top: 24, left: 12, width: 820, height: 640 }
      )
    ).toEqual({
      top: 104,
      left: 132,
      width: 820,
      height: 640,
    });
  });

  it("detects when capture rectangles overlap repeated fixed regions", () => {
    expect(
      rectsIntersect(
        { top: 0, left: 0, width: 320, height: 80 },
        { top: 48, left: 24, width: 900, height: 700 }
      )
    ).toBe(true);

    expect(
      rectsIntersect(
        { top: 0, left: 0, width: 320, height: 80 },
        { top: 120, left: 24, width: 900, height: 700 }
      )
    ).toBe(false);
  });

  it("prefers a large centered iframe candidate over a secondary side pane", () => {
    const viewport = { width: 1440, height: 900 };
    const mainScore = getScrollCandidateScore({
      scrollableAmount: 3200,
      rect: { top: 72, left: 140, width: 960, height: 720 },
      viewport,
      kind: "iframe",
    });
    const sidePaneScore = getScrollCandidateScore({
      scrollableAmount: 2800,
      rect: { top: 72, left: 980, width: 420, height: 760 },
      viewport,
      kind: "element",
    });

    expect(mainScore).toBeGreaterThan(sidePaneScore);
  });

  it("allows a fixed viewport-sized app shell as the main scroll target", () => {
    expect(
      isPrimaryFixedScrollCandidate(
        { top: 0, left: 0, width: 1440, height: 900 },
        { width: 1440, height: 900 }
      )
    ).toBe(true);

    expect(
      isPrimaryFixedScrollCandidate(
        { top: 0, left: 0, width: 380, height: 900 },
        { width: 1440, height: 900 }
      )
    ).toBe(false);
  });
});

describe("rectContainsPoint", () => {
  const rect = { top: 50, left: 100, width: 200, height: 100 };

  it("returns true for a point inside the rectangle", () => {
    expect(rectContainsPoint(rect, 200, 100)).toBe(true);
  });

  it("returns true for a point on the top-left corner (inclusive)", () => {
    expect(rectContainsPoint(rect, 100, 50)).toBe(true);
  });

  it("returns true for a point on the bottom-right corner (inclusive)", () => {
    expect(rectContainsPoint(rect, 300, 150)).toBe(true);
  });

  it("returns false for a point above the rectangle", () => {
    expect(rectContainsPoint(rect, 200, 49)).toBe(false);
  });

  it("returns false for a point below the rectangle", () => {
    expect(rectContainsPoint(rect, 200, 151)).toBe(false);
  });

  it("returns false for a point to the left of the rectangle", () => {
    expect(rectContainsPoint(rect, 99, 100)).toBe(false);
  });

  it("returns false for a point to the right of the rectangle", () => {
    expect(rectContainsPoint(rect, 301, 100)).toBe(false);
  });
});

describe("getRestoreWindowScroll edge cases", () => {
  it("preserves a zero scroll position", () => {
    expect(getRestoreWindowScroll({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it("preserves negative scroll values without altering them", () => {
    expect(getRestoreWindowScroll({ x: -10, y: -5 })).toEqual({ x: -10, y: -5 });
  });

  it("preserves fractional scroll values", () => {
    expect(getRestoreWindowScroll({ x: 12.5, y: 99.9 })).toEqual({ x: 12.5, y: 99.9 });
  });
});

describe("isScrollableCaptureRect edge cases", () => {
  const viewport = { width: 1440, height: 900 };

  it("rejects rects with zero width", () => {
    expect(
      isScrollableCaptureRect({ top: 0, left: 0, width: 0, height: 500 }, viewport)
    ).toBe(false);
  });

  it("rejects rects with zero height", () => {
    expect(
      isScrollableCaptureRect({ top: 0, left: 0, width: 500, height: 0 }, viewport)
    ).toBe(false);
  });

  it("rejects rects with negative dimensions", () => {
    expect(
      isScrollableCaptureRect({ top: 0, left: 0, width: -100, height: -100 }, viewport)
    ).toBe(false);
  });

  it("rejects rects entirely outside the viewport to the right", () => {
    expect(
      isScrollableCaptureRect({ top: 0, left: 1500, width: 500, height: 500 }, viewport)
    ).toBe(false);
  });

  it("rejects rects entirely outside the viewport below", () => {
    expect(
      isScrollableCaptureRect({ top: 950, left: 0, width: 500, height: 500 }, viewport)
    ).toBe(false);
  });

  it("rejects rects entirely outside the viewport to the left", () => {
    expect(
      isScrollableCaptureRect({ top: 0, left: -600, width: 500, height: 500 }, viewport)
    ).toBe(false);
  });

  it("accepts rects that meet minimum size and intersect the viewport", () => {
    const minWidth = Math.max(280, viewport.width * 0.28);
    const minHeight = Math.max(180, viewport.height * 0.32);
    expect(
      isScrollableCaptureRect(
        { top: 10, left: 10, width: minWidth, height: minHeight },
        viewport
      )
    ).toBe(true);
  });

  it("uses the absolute floor (280/180) when viewport is small", () => {
    const smallViewport = { width: 400, height: 300 };
    // 400*0.28 = 112, so minWidth = 280; 300*0.32 = 96, so minHeight = 180
    expect(
      isScrollableCaptureRect(
        { top: 0, left: 0, width: 279, height: 180 },
        smallViewport
      )
    ).toBe(false);
    expect(
      isScrollableCaptureRect(
        { top: 0, left: 0, width: 280, height: 180 },
        smallViewport
      )
    ).toBe(true);
  });
});

describe("isPrimaryFixedScrollCandidate edge cases", () => {
  const viewport = { width: 1440, height: 900 };

  it("rejects a rect that does not contain the viewport center", () => {
    // Wide and tall enough ratio-wise, but shifted so viewport center (720, 450) falls outside
    expect(
      isPrimaryFixedScrollCandidate(
        { top: 0, left: 750, width: 1100, height: 700 },
        viewport
      )
    ).toBe(false);
  });

  it("rejects a rect too short in height even if wide and centered", () => {
    expect(
      isPrimaryFixedScrollCandidate(
        { top: 0, left: 0, width: 1440, height: 620 },
        viewport
      )
    ).toBe(false);
  });

  it("rejects a rect that fails the underlying scrollable check", () => {
    expect(
      isPrimaryFixedScrollCandidate(
        { top: 0, left: 0, width: 0, height: 0 },
        viewport
      )
    ).toBe(false);
  });
});

describe("getScrollCandidateScore", () => {
  const viewport = { width: 1440, height: 900 };

  it("gives a higher score to document kind than element kind", () => {
    const args = {
      scrollableAmount: 2000,
      rect: { top: 0, left: 0, width: 1440, height: 900 },
      viewport,
    };
    const documentScore = getScrollCandidateScore({ ...args, kind: "document" });
    const elementScore = getScrollCandidateScore({ ...args, kind: "element" });
    expect(documentScore).toBeGreaterThan(elementScore);
  });

  it("gives a higher score to iframe kind than element kind", () => {
    const args = {
      scrollableAmount: 2000,
      rect: { top: 0, left: 0, width: 1440, height: 900 },
      viewport,
    };
    const iframeScore = getScrollCandidateScore({ ...args, kind: "iframe" });
    const elementScore = getScrollCandidateScore({ ...args, kind: "element" });
    expect(iframeScore).toBeGreaterThan(elementScore);
  });

  it("returns a higher score for more scrollable content", () => {
    const base = {
      rect: { top: 0, left: 0, width: 1440, height: 900 },
      viewport,
      kind: "element" as const,
    };
    const moreScroll = getScrollCandidateScore({ ...base, scrollableAmount: 5000 });
    const lessScroll = getScrollCandidateScore({ ...base, scrollableAmount: 1000 });
    expect(moreScroll).toBeGreaterThan(lessScroll);
  });

  it("produces a positive score even for a small off-center element", () => {
    const score = getScrollCandidateScore({
      scrollableAmount: 100,
      rect: { top: 800, left: 1200, width: 200, height: 80 },
      viewport,
      kind: "element",
    });
    expect(score).toBeGreaterThan(0);
  });

  it("defaults kind to element when omitted", () => {
    const withDefault = getScrollCandidateScore({
      scrollableAmount: 1000,
      rect: { top: 0, left: 0, width: 1440, height: 900 },
      viewport,
    });
    const withExplicit = getScrollCandidateScore({
      scrollableAmount: 1000,
      rect: { top: 0, left: 0, width: 1440, height: 900 },
      viewport,
      kind: "element",
    });
    expect(withDefault).toBe(withExplicit);
  });
});

describe("rectsIntersect edge cases", () => {
  it("returns false when rects share only a border (touch but do not overlap)", () => {
    // a ends at left=100, b starts at left=100 -- no overlap
    expect(
      rectsIntersect(
        { top: 0, left: 0, width: 100, height: 100 },
        { top: 0, left: 100, width: 100, height: 100 }
      )
    ).toBe(false);
  });

  it("returns false when rects share only a top/bottom border", () => {
    expect(
      rectsIntersect(
        { top: 0, left: 0, width: 100, height: 100 },
        { top: 100, left: 0, width: 100, height: 100 }
      )
    ).toBe(false);
  });

  it("returns true when one rect is entirely inside another", () => {
    expect(
      rectsIntersect(
        { top: 0, left: 0, width: 200, height: 200 },
        { top: 50, left: 50, width: 50, height: 50 }
      )
    ).toBe(true);
  });

  it("returns true for partially overlapping rects along horizontal axis", () => {
    expect(
      rectsIntersect(
        { top: 0, left: 0, width: 100, height: 100 },
        { top: 0, left: 50, width: 100, height: 100 }
      )
    ).toBe(true);
  });
});

describe("offsetRect edge cases", () => {
  it("handles negative offsets in the base rect", () => {
    expect(
      offsetRect(
        { top: -20, left: -10, width: 800, height: 600 },
        { top: 5, left: 5, width: 100, height: 50 }
      )
    ).toEqual({ top: -15, left: -5, width: 100, height: 50 });
  });

  it("handles zero-size inner rects", () => {
    expect(
      offsetRect(
        { top: 100, left: 200, width: 500, height: 400 },
        { top: 0, left: 0, width: 0, height: 0 }
      )
    ).toEqual({ top: 100, left: 200, width: 0, height: 0 });
  });
});
