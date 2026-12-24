import { describe, expect, it } from "vitest";
import { detectFillMode, getFillColorForMode } from "@/editor/stylePresets";

describe("style preset helpers", () => {
  it("derives fill colors from fill mode", () => {
    expect(getFillColorForMode("#F97316", "outline")).toBe("transparent");
    expect(getFillColorForMode("#F97316", "solid")).toBe("#F97316");
    expect(getFillColorForMode("#F97316", "soft")).toBe("rgba(249, 115, 22, 0.16)");
  });

  it("detects fill mode from current stroke and fill values", () => {
    expect(detectFillMode("#F97316", "transparent")).toBe("outline");
    expect(detectFillMode("#F97316", "#F97316")).toBe("solid");
    expect(detectFillMode("#F97316", "rgba(249, 115, 22, 0.16)")).toBe("soft");
  });
});
