import { describe, expect, it } from "vitest";
import { formatLayerTypeLabel, getLayerBadge, getLayerMeta, getLayerTitle, getLayerTypeLabel } from "@/editor/layerDisplay";
import { ToolType, type AnnotationNode } from "@/shared/types";

function createLayer(overrides: Partial<AnnotationNode>): AnnotationNode {
  return {
    id: "node-1",
    type: ToolType.Rectangle,
    name: "rectangle-node-1",
    visible: true,
    locked: false,
    attrs: {},
    ...overrides,
  } as AnnotationNode;
}

describe("layerDisplay", () => {
  it("formats default type titles through locale messages", () => {
    expect(getLayerTitle(createLayer({ type: ToolType.Rectangle }), 4)).toBe("Rectangle 4");
    expect(getLayerTitle(createLayer({ type: ToolType.Highlight, name: "highlight-node-1" }), 2)).toBe("Highlight 2");
    expect(getLayerTitle(createLayer({ type: ToolType.Measure, name: "measure-node-1" }), 3)).toBe("Measurement 3");
  });

  it("formats text and marker titles from attrs", () => {
    expect(
      getLayerTitle(
        createLayer({
          type: ToolType.Text,
          name: "text-node-1",
          attrs: { text: "Checkout modal copy" },
        }),
        1
      )
    ).toBe("Checkout modal copy");

    expect(
      getLayerTitle(
        createLayer({
          type: ToolType.NumberLabel,
          name: "number-label-node-1",
          attrs: { number: 8 },
        }),
        1
      )
    ).toBe("Marker 8");
  });

  it("preserves and truncates custom layer names", () => {
    expect(getLayerTitle(createLayer({ name: "CTA hero annotation" }), 1)).toBe("CTA hero annotation");
    expect(getLayerTitle(createLayer({ name: "A very long custom annotation label for review" }), 1)).toBe(
      "A very long custom annotation \u2026"
    );
  });

  it("formats badges, layer state metadata and layer type labels", () => {
    expect(getLayerBadge(createLayer({ type: ToolType.Freehand }))).toBe("DR");
    expect(getLayerBadge(createLayer({ type: ToolType.NumberLabel }))).toBe("NO");
    expect(getLayerMeta(createLayer({ visible: false, locked: true }))).toBe("Hidden · Locked");
    expect(getLayerMeta(createLayer({ visible: true, locked: false }))).toBe("Visible · Editable");
    expect(getLayerTypeLabel(ToolType.Freehand)).toBe("Freehand");
    expect(getLayerTypeLabel(ToolType.NumberLabel)).toBe("Marker");
  });

  it("title-cases known and fallback layer type strings", () => {
    expect(formatLayerTypeLabel("freehand")).toBe("Freehand");
    expect(formatLayerTypeLabel("number-label")).toBe("Number Label");
    expect(formatLayerTypeLabel("custom-shape")).toBe("Custom Shape");
  });

  it("covers the remaining badge and default-title branches", () => {
    expect(getLayerBadge(createLayer({ type: ToolType.Highlight }))).toBe("HI");
    expect(getLayerBadge(createLayer({ type: ToolType.Arrow }))).toBe("AR");
    expect(getLayerTitle(createLayer({ type: ToolType.Freehand, name: "freehand-node-1" }), 5)).toBe("Freehand 5");
    expect(getLayerTitle(createLayer({ type: ToolType.Text, name: "text-node-1", attrs: {} }), 1)).toBe("Text");
  });

  it("labels every annotation tool type through locale messages", () => {
    expect(getLayerTypeLabel(ToolType.Highlight)).toBe("Highlight");
    expect(getLayerTypeLabel(ToolType.Measure)).toBe("Measurement");
    expect(getLayerTypeLabel(ToolType.Rectangle)).toBe("Rectangle");
    expect(getLayerTypeLabel(ToolType.Ellipse)).toBe("Ellipse");
    expect(getLayerTypeLabel(ToolType.Text)).toBe("Text");
    expect(getLayerTypeLabel(ToolType.Blur)).toBe("Blur");
    expect(getLayerTypeLabel(ToolType.Arrow)).toBe("Arrow");
    expect(getLayerTypeLabel(ToolType.Crop)).toBe("crop");
    expect(getLayerTypeLabel(ToolType.Select)).toBe("select");
  });
});
