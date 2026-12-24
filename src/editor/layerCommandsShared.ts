import type { AnnotationNode } from "@/shared/types";
import { cloneLayers } from "./layerAttrs";

export interface LayerSelectionSnapshot {
  layers: AnnotationNode[];
  selectedId: string | null;
  selectedIds: string[];
}

export function captureLayerSelectionSnapshot(
  layers: AnnotationNode[],
  selectedId: string | null,
  selectedIds: string[]
): LayerSelectionSnapshot {
  return {
    layers: cloneLayers(layers),
    selectedIds: [...selectedIds],
    selectedId,
  };
}
