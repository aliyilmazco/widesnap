import type { AnnotationNode } from "@/shared/types";
import { cloneLayer } from "./layerAttrs";

export type LayerOrderAction = "bring-forward" | "send-backward" | "bring-front" | "send-back";
export type LayerSelectionDirection = "forward" | "backward";
export type LayerVisibilityMode = "solo" | "show-all";

export function getReplacementSelectionId(layers: AnnotationNode[], removedId: string): string | null {
  const removedIndex = layers.findIndex((layer) => layer.id === removedId);
  if (removedIndex < 0) return null;

  const remaining = layers.filter((layer) => layer.id !== removedId);
  if (remaining.length === 0) return null;

  return (remaining[removedIndex] ?? remaining[remaining.length - 1])?.id ?? null;
}

export function getNextLayerSelectionId(
  layers: AnnotationNode[],
  currentId: string | null,
  direction: LayerSelectionDirection
): string | null {
  if (layers.length === 0) return null;

  const visibleLayers = layers.filter((layer) => layer.visible);
  const orderedIds = [...(visibleLayers.length > 0 ? visibleLayers : layers)].reverse().map((layer) => layer.id);
  if (!currentId) {
    return direction === "forward" ? orderedIds[0] : orderedIds[orderedIds.length - 1];
  }

  const currentIndex = orderedIds.indexOf(currentId);
  if (currentIndex < 0) {
    return orderedIds[0];
  }

  const delta = direction === "forward" ? 1 : -1;
  const nextIndex = (currentIndex + delta + orderedIds.length) % orderedIds.length;
  return orderedIds[nextIndex] ?? null;
}

export function getLayerVisibilitySnapshot(
  layers: AnnotationNode[],
  mode: LayerVisibilityMode,
  targetId?: string
): AnnotationNode[] | null {
  let hasChanges = false;

  const nextLayers = layers.map((layer) => {
    const nextVisible =
      mode === "show-all"
        ? true
        : targetId
          ? layer.id === targetId
          : layer.visible;

    if (nextVisible === layer.visible) {
      return layer;
    }

    hasChanges = true;
    return {
      ...cloneLayer(layer),
      visible: nextVisible,
    };
  });

  return hasChanges ? nextLayers : null;
}

export function reorderLayerIds(ids: string[], layerId: string, action: LayerOrderAction): string[] | null {
  const currentIndex = ids.indexOf(layerId);
  if (currentIndex < 0) return null;

  let targetIndex = currentIndex;

  switch (action) {
    case "send-backward":
      targetIndex = Math.max(0, currentIndex - 1);
      break;
    case "bring-forward":
      targetIndex = Math.min(ids.length - 1, currentIndex + 1);
      break;
    case "send-back":
      targetIndex = 0;
      break;
    case "bring-front":
      targetIndex = ids.length - 1;
      break;
  }

  if (targetIndex === currentIndex) {
    return null;
  }

  const next = [...ids];
  const [moved] = next.splice(currentIndex, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}
