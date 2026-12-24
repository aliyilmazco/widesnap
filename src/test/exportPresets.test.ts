import { describe, expect, it } from "vitest";
import {
  EXPORT_FRAME_PRESETS,
  getExportOutputSize,
  getMatchingExportPreset,
} from "@/editor/exportPresets";

describe("exportPresets", () => {
  it("matches a known preset by presentation and padding", () => {
    const preset = getMatchingExportPreset({ presentation: "spotlight", padding: 104 });

    expect(preset).toEqual(EXPORT_FRAME_PRESETS.find((entry) => entry.id === "spotlight"));
  });

  it("returns null for custom framing values", () => {
    expect(getMatchingExportPreset({ presentation: "studio", padding: 92 })).toBeNull();
  });

  it("calculates output size using rounded bounds and padding", () => {
    expect(getExportOutputSize({ width: 1280.3, height: 720.8 }, { presentation: "paper", padding: 64 })).toEqual({
      width: 1408,
      height: 849,
    });
  });

  it("never returns dimensions below 1 pixel", () => {
    expect(getExportOutputSize({ width: 0, height: 0 }, { presentation: "raw", padding: -20 })).toEqual({
      width: 1,
      height: 1,
    });
  });
});
