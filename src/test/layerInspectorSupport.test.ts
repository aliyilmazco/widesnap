import { describe, expect, it } from "vitest";
import { supportsFill, supportsStroke } from "@/editor/components/layerInspectorSupport";
import { ToolType } from "@/shared/types";

describe("layerInspectorSupport", () => {
  it("identifies editable stroke and fill controls by layer type", () => {
    expect(supportsStroke(ToolType.Freehand)).toBe(true);
    expect(supportsStroke(ToolType.Text)).toBe(true);
    expect(supportsStroke(ToolType.Blur)).toBe(false);

    expect(supportsFill(ToolType.Rectangle)).toBe(true);
    expect(supportsFill(ToolType.Highlight)).toBe(true);
    expect(supportsFill(ToolType.Freehand)).toBe(false);
  });
});
