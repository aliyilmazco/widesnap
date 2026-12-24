import type { AnnotationNode } from "@/shared/types";
import { cloneLayers } from "./layerAttrs";
import { duplicateLayerSnapshot, syncLayerIdCounter } from "./layerUtils";

export function createPastedLayerSnapshot(
  clipboardLayer: AnnotationNode,
  existingLayers: Array<Pick<AnnotationNode, "id">>
): { pastedLayer: AnnotationNode; nextClipboardLayer: AnnotationNode } {
  const { pastedLayers, nextClipboardLayers } = createPastedLayerSnapshots([clipboardLayer], existingLayers);

  return {
    pastedLayer: pastedLayers[0],
    nextClipboardLayer: nextClipboardLayers[0],
  };
}

export function createPastedLayerSnapshots(
  clipboardLayers: AnnotationNode[],
  existingLayers: Array<Pick<AnnotationNode, "id">>
): { pastedLayers: AnnotationNode[]; nextClipboardLayers: AnnotationNode[] } {
  syncLayerIdCounter(existingLayers);
  const pastedLayers = clipboardLayers.map((layer) => duplicateLayerSnapshot(layer));

  return {
    pastedLayers,
    nextClipboardLayers: cloneLayers(pastedLayers),
  };
}

export function createClipboardSnapshot(layers: AnnotationNode[]): AnnotationNode[] {
  return cloneLayers(layers);
}
