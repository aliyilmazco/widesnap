import { describe, expect, it } from "vitest";
import { CaptureMode } from "@/shared/types";
import {
  getCanvasScaleInfo,
  getCaptureModeForCommand,
  getCapturePlacementOffsets,
  normalizeCaptureScrollOffsets,
} from "@/background/captureUtils";
import { MAX_STITCH_PIXELS } from "@/background/captureBudget";

describe("captureUtils", () => {
  it("keeps modest stitch sizes unchanged", () => {
    expect(getCanvasScaleInfo(1440, 9000)).toEqual({
      scale: 1,
      width: 1440,
      height: 9000,
    });
  });

  it("scales down oversized canvases to fit browser limits", () => {
    const result = getCanvasScaleInfo(2200, 50000);

    expect(result.scale).toBeLessThan(1);
    expect(result.width).toBeLessThanOrEqual(32767);
    expect(result.height).toBeLessThanOrEqual(32767);
    expect(result.width * result.height).toBeLessThanOrEqual(MAX_STITCH_PIXELS);
  });

  it("maps keyboard commands to capture modes", () => {
    expect(getCaptureModeForCommand("capture-full-page")).toBe(CaptureMode.FullPage);
    expect(getCaptureModeForCommand("capture-visible-area")).toBe(CaptureMode.VisibleArea);
    expect(getCaptureModeForCommand("capture-region")).toBe(CaptureMode.Region);
    expect(getCaptureModeForCommand("unknown-command")).toBeNull();
  });

  it("normalizes capture offsets to monotonic in-bounds values", () => {
    expect(normalizeCaptureScrollOffsets([0.4, 721.8, 719.2, 2600], 2400)).toEqual([0, 722, 722, 2400]);
  });

  it("derives stitch placements from the actual captured scroll offsets", () => {
    expect(getCapturePlacementOffsets([0, 733.4, 1466.2, 2200], 2, 2200)).toEqual([0, 1466, 2932, 4400]);
  });

  // --- normalizeCaptureScrollOffsets: additional coverage ---

  describe("normalizeCaptureScrollOffsets", () => {
    it("returns empty array for empty input", () => {
      expect(normalizeCaptureScrollOffsets([], 1000)).toEqual([]);
    });

    it("handles a single offset", () => {
      expect(normalizeCaptureScrollOffsets([500.6], 1000)).toEqual([501]);
    });

    it("clamps negative offsets to zero", () => {
      expect(normalizeCaptureScrollOffsets([-100, -50, 200], 1000)).toEqual([0, 0, 200]);
    });

    it("clamps all offsets to maxScrollY", () => {
      expect(normalizeCaptureScrollOffsets([5000, 6000, 7000], 2000)).toEqual([2000, 2000, 2000]);
    });

    it("forces monotonic non-decreasing order", () => {
      // [800, 600, 400] => after clamping [800, 600, 400] => monotonic [800, 800, 800]
      expect(normalizeCaptureScrollOffsets([800, 600, 400], 1000)).toEqual([800, 800, 800]);
    });

    it("treats negative maxScrollY as zero", () => {
      expect(normalizeCaptureScrollOffsets([100, 200], -500)).toEqual([0, 0]);
    });

    it("rounds fractional offsets", () => {
      expect(normalizeCaptureScrollOffsets([0.4, 0.5, 0.6], 1000)).toEqual([0, 1, 1]);
    });

    it("handles all-zero offsets", () => {
      expect(normalizeCaptureScrollOffsets([0, 0, 0], 1000)).toEqual([0, 0, 0]);
    });

    it("preserves already sorted and in-range offsets", () => {
      expect(normalizeCaptureScrollOffsets([0, 500, 1000], 1000)).toEqual([0, 500, 1000]);
    });
  });

  // --- getCapturePlacementOffsets: additional coverage ---

  describe("getCapturePlacementOffsets", () => {
    it("returns [0] for a single offset", () => {
      expect(getCapturePlacementOffsets([500], 2, 1000)).toEqual([0]);
    });

    it("returns empty array for empty input", () => {
      expect(getCapturePlacementOffsets([], 2, 1000)).toEqual([]);
    });

    it("handles devicePixelRatio of 1", () => {
      expect(getCapturePlacementOffsets([0, 400, 800], 1, 800)).toEqual([0, 400, 800]);
    });

    it("handles non-integer devicePixelRatio", () => {
      const result = getCapturePlacementOffsets([0, 300, 600], 1.5, 600);
      expect(result).toEqual([0, 450, 900]);
    });

    it("subtracts the base offset when first offset is nonzero", () => {
      // normalization: [100, 500, 1000] => [100, 500, 1000]
      // base = 100, so placements at DPR 2: [(100-100)*2, (500-100)*2, (1000-100)*2]
      expect(getCapturePlacementOffsets([100, 500, 1000], 2, 1000)).toEqual([0, 800, 1800]);
    });

    it("clamps and normalizes offsets before computing placements", () => {
      // Input offsets exceed maxScrollY; they get clamped first
      expect(getCapturePlacementOffsets([0, 500, 3000], 2, 1000)).toEqual([0, 1000, 2000]);
    });
  });

  // --- getCanvasScaleInfo: additional coverage ---

  describe("getCanvasScaleInfo", () => {
    it("applies the pixel budget below the browser dimension limit", () => {
      const result = getCanvasScaleInfo(32767, 8000);
      expect(result.scale).toBeLessThan(1);
      expect(result.width * result.height).toBeLessThanOrEqual(
        MAX_STITCH_PIXELS,
      );
    });

    it("scales down when only width exceeds the dimension limit", () => {
      const result = getCanvasScaleInfo(65534, 100);
      expect(result.scale).toBeLessThan(1);
      expect(result.width).toBeLessThanOrEqual(32767);
      expect(result.height).toBeGreaterThanOrEqual(1);
    });

    it("scales down when only height exceeds the dimension limit", () => {
      const result = getCanvasScaleInfo(100, 65534);
      expect(result.scale).toBeLessThan(1);
      expect(result.height).toBeLessThanOrEqual(32767);
    });

    it("scales down when area exceeds the limit but each dimension is under 32767", () => {
      // 20000 x 20000 exceeds the WideSnap pixel budget while both dimensions
      // remain below the browser's per-axis canvas limit.
      const result = getCanvasScaleInfo(20000, 20000);
      expect(result.scale).toBeLessThan(1);
      expect(result.width).toBeLessThanOrEqual(32767);
      expect(result.height).toBeLessThanOrEqual(32767);
      expect(result.width * result.height).toBeLessThanOrEqual(
        MAX_STITCH_PIXELS,
      );
    });

    it("handles zero width by returning minimum dimensions with scale 1", () => {
      const result = getCanvasScaleInfo(0, 500);
      expect(result.scale).toBe(1);
      expect(result.width).toBe(1);
      expect(result.height).toBe(500);
    });

    it("handles zero height by returning minimum dimensions with scale 1", () => {
      const result = getCanvasScaleInfo(500, 0);
      expect(result.scale).toBe(1);
      expect(result.width).toBe(500);
      expect(result.height).toBe(1);
    });

    it("handles both dimensions zero", () => {
      const result = getCanvasScaleInfo(0, 0);
      expect(result.scale).toBe(1);
      expect(result.width).toBe(1);
      expect(result.height).toBe(1);
    });

    it("handles negative dimensions", () => {
      const result = getCanvasScaleInfo(-100, -200);
      expect(result.scale).toBe(1);
      expect(result.width).toBe(1);
      expect(result.height).toBe(1);
    });

    it("handles a very large canvas that exceeds both limits simultaneously", () => {
      const result = getCanvasScaleInfo(100000, 100000);
      expect(result.scale).toBeLessThan(1);
      expect(result.width).toBeLessThanOrEqual(32767);
      expect(result.height).toBeLessThanOrEqual(32767);
      expect(result.width * result.height).toBeLessThanOrEqual(
        MAX_STITCH_PIXELS,
      );
    });

    it("never returns dimensions less than 1", () => {
      const result = getCanvasScaleInfo(1, 1);
      expect(result.width).toBeGreaterThanOrEqual(1);
      expect(result.height).toBeGreaterThanOrEqual(1);
    });

    it("returns integer pixel dimensions", () => {
      const result = getCanvasScaleInfo(3333, 44444);
      expect(Number.isInteger(result.width)).toBe(true);
      expect(Number.isInteger(result.height)).toBe(true);
    });
  });

  // --- getCaptureModeForCommand: additional coverage ---

  describe("getCaptureModeForCommand", () => {
    it("returns null for an empty string", () => {
      expect(getCaptureModeForCommand("")).toBeNull();
    });

    it("returns null for a case-mismatched command", () => {
      expect(getCaptureModeForCommand("Capture-Full-Page")).toBeNull();
      expect(getCaptureModeForCommand("CAPTURE-VISIBLE-AREA")).toBeNull();
    });

    it("returns null for partial command matches", () => {
      expect(getCaptureModeForCommand("capture-full")).toBeNull();
      expect(getCaptureModeForCommand("capture")).toBeNull();
    });

    it("returns null for commands with extra characters", () => {
      expect(getCaptureModeForCommand("capture-full-page-extra")).toBeNull();
      expect(getCaptureModeForCommand(" capture-full-page")).toBeNull();
    });
  });
});
