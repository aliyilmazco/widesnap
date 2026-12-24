import { describe, expect, it } from "vitest";
import { ToolType, type AnnotationNode } from "@/shared/types";
import { createPastedLayerSnapshot, createPastedLayerSnapshots } from "@/editor/layerClipboard";

describe("layerClipboard", () => {
  it("creates a pasted layer with an offset and advances the clipboard snapshot", () => {
    const clipboardLayer: AnnotationNode = {
      id: "node-8",
      type: ToolType.Rectangle,
      name: "rectangle-node-8",
      visible: true,
      locked: false,
      attrs: {
        x: 40,
        y: 30,
        width: 100,
        height: 60,
      },
    };

    const firstPaste = createPastedLayerSnapshot(clipboardLayer, [{ id: "node-8" }]);
    const secondPaste = createPastedLayerSnapshot(firstPaste.nextClipboardLayer, [
      { id: "node-8" },
      { id: firstPaste.pastedLayer.id },
    ]);

    expect(firstPaste.pastedLayer.id).not.toBe(clipboardLayer.id);
    expect(firstPaste.pastedLayer.attrs.x).toBe(64);
    expect(firstPaste.pastedLayer.attrs.y).toBe(54);
    expect(secondPaste.pastedLayer.attrs.x).toBe(88);
    expect(secondPaste.pastedLayer.attrs.y).toBe(78);
  });

  it("creates pasted snapshots for a multi-layer clipboard while preserving relative spacing", () => {
    const clipboardLayers: AnnotationNode[] = [
      {
        id: "node-10",
        type: ToolType.Rectangle,
        name: "rectangle-node-10",
        visible: true,
        locked: false,
        attrs: {
          x: 20,
          y: 30,
          width: 60,
          height: 30,
        },
      },
      {
        id: "node-11",
        type: ToolType.Text,
        name: "text-node-11",
        visible: true,
        locked: false,
        attrs: {
          x: 140,
          y: 90,
          text: "Hello",
          fontSize: 20,
        },
      },
    ];

    const firstPaste = createPastedLayerSnapshots(clipboardLayers, clipboardLayers);
    const secondPaste = createPastedLayerSnapshots(firstPaste.nextClipboardLayers, [
      ...clipboardLayers,
      ...firstPaste.pastedLayers,
    ]);

    expect(firstPaste.pastedLayers.map((layer) => layer.attrs.x)).toEqual([44, 164]);
    expect(firstPaste.pastedLayers.map((layer) => layer.attrs.y)).toEqual([54, 114]);
    expect(secondPaste.pastedLayers.map((layer) => layer.attrs.x)).toEqual([68, 188]);
    expect(secondPaste.pastedLayers.map((layer) => layer.attrs.y)).toEqual([78, 138]);
  });
});
