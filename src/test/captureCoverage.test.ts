import { describe, expect, it } from "vitest";
import { validateCaptureCoverage } from "@/background/captureCoverage";

describe("captureCoverage", () => {
  it("accepts contiguous offsets that reach the final scroll position", () => {
    expect(
      validateCaptureCoverage({
        actualOffsets: [0, 600, 1200, 1400],
        clientHeight: 600,
        maxScrollY: 1400,
      }),
    ).toEqual({
      complete: true,
      effectiveScrollHeight: 2000,
    });
  });

  it("rejects coverage that does not start at the top", () => {
    expect(
      validateCaptureCoverage({
        actualOffsets: [20, 620, 1220, 1400],
        clientHeight: 600,
        maxScrollY: 1400,
      }).complete,
    ).toBe(false);
  });

  it("rejects a viewport-sized gap between captured frames", () => {
    expect(
      validateCaptureCoverage({
        actualOffsets: [0, 601, 1200, 1400],
        clientHeight: 600,
        maxScrollY: 1400,
      }).complete,
    ).toBe(false);
  });

  it("rejects offsets that stop before the latest reported bottom", () => {
    const result = validateCaptureCoverage({
      actualOffsets: [0, 600, 1200],
      clientHeight: 600,
      maxScrollY: 1600,
    });

    expect(result.complete).toBe(false);
    expect(result.effectiveScrollHeight).toBe(2200);
  });

  it("rejects invalid or non-monotonic coverage input", () => {
    expect(
      validateCaptureCoverage({
        actualOffsets: [0, 600, 500],
        clientHeight: 600,
        maxScrollY: 1200,
      }).complete,
    ).toBe(false);
    expect(
      validateCaptureCoverage({
        actualOffsets: [0, Number.NaN],
        clientHeight: 600,
        maxScrollY: 600,
      }).complete,
    ).toBe(false);
  });
});
