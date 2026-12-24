import { useCallback } from "react";
import type { AnnotationNode } from "@/shared/types";
import type { Command } from "./useHistory";
import type { LayerAttrsPatch } from "../layerAttrs";
import { getPreviousLayerAttrs } from "../layerAttrs";
import {
  duplicateLayerSnapshot,
  getAlignmentUpdates,
  reorderLayerIds,
  syncLayerIdCounter,
  type LayerAlignment,
  type LayerOrderAction,
} from "../layerUtils";

interface UseLayerMutationsOptions {
  execute: (command: Command) => void;
  imageSize: { width: number; height: number };
  layers: AnnotationNode[];
  removeLayer: (id: string) => void;
  restoreLayer: (layer: AnnotationNode, index: number, shouldSelect?: boolean) => void;
  setLayerOrder: (orderedIds: string[]) => void;
  toggleLock: (id: string) => void;
  toggleVisibility: (id: string) => void;
  updateLayer: (id: string, updates: Partial<AnnotationNode>) => void;
  updateLayerAttrs: (id: string, attrs: LayerAttrsPatch) => void;
}

export function useLayerMutations({
  execute,
  imageSize,
  layers,
  removeLayer,
  restoreLayer,
  setLayerOrder,
  toggleLock,
  toggleVisibility,
  updateLayer,
  updateLayerAttrs,
}: UseLayerMutationsOptions) {
  const toggleLayerFlagCommand = useCallback(
    (layerId: string, toggle: (id: string) => void, describe: (layer: AnnotationNode) => string) => {
      const layer = layers.find((entry) => entry.id === layerId);
      if (!layer) return;

      execute({
        description: describe(layer),
        execute: () => toggle(layerId),
        undo: () => toggle(layerId),
      });
    },
    [execute, layers]
  );

  const handleToggleVisibility = useCallback(
    (layerId: string) => {
      toggleLayerFlagCommand(layerId, toggleVisibility, (layer) => `${layer.visible ? "Hide" : "Show"} ${layer.type}`);
    },
    [toggleLayerFlagCommand, toggleVisibility]
  );

  const handleToggleLock = useCallback(
    (layerId: string) => {
      toggleLayerFlagCommand(layerId, toggleLock, (layer) => `${layer.locked ? "Unlock" : "Lock"} ${layer.type}`);
    },
    [toggleLayerFlagCommand, toggleLock]
  );

  const handleDeleteLayer = useCallback(
    (layerId: string) => {
      const layerIndex = layers.findIndex((layer) => layer.id === layerId);
      const layer = layers[layerIndex];
      if (!layer) return;

      execute({
        description: `Delete ${layer.type}`,
        execute: () => removeLayer(layerId),
        undo: () => restoreLayer(layer, layerIndex),
      });
    },
    [execute, layers, removeLayer, restoreLayer]
  );

  const handleRenameLayer = useCallback(
    (layerId: string, name: string) => {
      const layer = layers.find((entry) => entry.id === layerId);
      const trimmedName = name.trim();
      if (!layer || trimmedName === "" || trimmedName === layer.name) return;

      execute({
        description: `Rename ${layer.type}`,
        execute: () => updateLayer(layerId, { name: trimmedName }),
        undo: () => updateLayer(layerId, { name: layer.name }),
      });
    },
    [execute, layers, updateLayer]
  );

  const handleMoveLayer = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;

      const beforeIds = layers.map((layer) => layer.id);
      const afterIds = [...beforeIds];
      const [movedId] = afterIds.splice(fromIndex, 1);
      afterIds.splice(toIndex, 0, movedId);

      execute({
        description: "Reorder layers",
        execute: () => setLayerOrder(afterIds),
        undo: () => setLayerOrder(beforeIds),
      });
    },
    [execute, layers, setLayerOrder]
  );

  const handleReorderLayer = useCallback(
    (layerId: string, action: LayerOrderAction) => {
      const beforeIds = layers.map((layer) => layer.id);
      const afterIds = reorderLayerIds(beforeIds, layerId, action);
      if (!afterIds) return;

      execute({
        description: `Reorder layers ${action}`,
        execute: () => setLayerOrder(afterIds),
        undo: () => setLayerOrder(beforeIds),
      });
    },
    [execute, layers, setLayerOrder]
  );

  const handleUpdateLayerAttrs = useCallback(
    (layerId: string, updates: LayerAttrsPatch, description: string) => {
      const layer = layers.find((entry) => entry.id === layerId);
      if (!layer) return;

      const previous = getPreviousLayerAttrs(layer, updates);

      execute({
        description,
        execute: () => updateLayerAttrs(layerId, updates),
        undo: () => updateLayerAttrs(layerId, previous),
      });
    },
    [execute, layers, updateLayerAttrs]
  );

  const handleDuplicateLayer = useCallback(
    (layerId: string) => {
      const layerIndex = layers.findIndex((entry) => entry.id === layerId);
      const layer = layers[layerIndex];
      if (!layer) return;

      syncLayerIdCounter(layers);
      const duplicate = duplicateLayerSnapshot(layer);

      execute({
        description: `Duplicate ${layer.type}`,
        execute: () => restoreLayer(duplicate, layerIndex + 1),
        undo: () => removeLayer(duplicate.id),
      });
    },
    [execute, layers, removeLayer, restoreLayer]
  );

  const handleAlignLayer = useCallback(
    (layerId: string, alignment: LayerAlignment) => {
      if (imageSize.width <= 0 || imageSize.height <= 0) return;

      const layer = layers.find((entry) => entry.id === layerId);
      if (!layer) return;

      const updates = getAlignmentUpdates(layer, { x: 0, y: 0, width: imageSize.width, height: imageSize.height }, alignment);
      if (!updates) return;

      handleUpdateLayerAttrs(layerId, updates, `Align ${layer.type} ${alignment}`);
    },
    [handleUpdateLayerAttrs, imageSize.height, imageSize.width, layers]
  );

  return {
    handleAlignLayer,
    handleDeleteLayer,
    handleDuplicateLayer,
    handleMoveLayer,
    handleRenameLayer,
    handleReorderLayer,
    handleToggleLock,
    handleToggleVisibility,
    handleUpdateLayerAttrs,
  };
}
