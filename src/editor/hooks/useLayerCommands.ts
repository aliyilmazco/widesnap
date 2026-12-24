import { useCallback } from "react";
import type { AnnotationNode } from "@/shared/types";
import type { Command } from "./useHistory";
import type { LayerAttrsPatch } from "../layerAttrs";
import { getPreviousLayerAttrs } from "../layerAttrs";
import type { LayerUpdateInstruction } from "../layerUtils";
import { captureLayerSelectionSnapshot, type LayerSelectionSnapshot } from "../layerCommandsShared";
import { useLayerClipboard } from "./useLayerClipboard";
import { useLayerMutations } from "./useLayerMutations";
import { useLayerSelectionOps } from "./useLayerSelectionOps";

export type { LayerSelectionSnapshot };

interface UseLayerCommandsOptions {
  execute: (command: Command) => void;
  imageSize: { width: number; height: number };
  layers: AnnotationNode[];
  selectedId: string | null;
  selectedIdSet: Set<string>;
  selectedIds: string[];
  selectedLayers: AnnotationNode[];
  showToast: (message: string) => void;
  removeLayer: (id: string) => void;
  restoreLayer: (layer: AnnotationNode, index: number, shouldSelect?: boolean) => void;
  selectLayer: (id: string | null, options?: { additive?: boolean }) => void;
  setLayerOrder: (orderedIds: string[]) => void;
  setLayers: (layers: AnnotationNode[]) => void;
  setSelectedIds: (ids: string[], primaryId?: string | null) => void;
  toggleLock: (id: string) => void;
  toggleVisibility: (id: string) => void;
  updateLayer: (id: string, updates: Partial<AnnotationNode>) => void;
  updateLayerAttrs: (id: string, attrs: LayerAttrsPatch) => void;
}

export function useLayerCommands({
  execute,
  imageSize,
  layers,
  selectedId,
  selectedIdSet,
  selectedIds,
  selectedLayers,
  showToast,
  removeLayer,
  restoreLayer,
  selectLayer,
  setLayerOrder,
  setLayers,
  setSelectedIds,
  toggleLock,
  toggleVisibility,
  updateLayer,
  updateLayerAttrs,
}: UseLayerCommandsOptions) {
  const applyLayerSelectionSnapshot = useCallback(
    (snapshot: LayerSelectionSnapshot) => {
      setLayers(snapshot.layers);
      setSelectedIds(snapshot.selectedIds, snapshot.selectedId);
    },
    [setLayers, setSelectedIds]
  );

  const captureSelectionSnapshot = useCallback(
    (): LayerSelectionSnapshot => captureLayerSelectionSnapshot(layers, selectedId, selectedIds),
    [layers, selectedId, selectedIds]
  );

  const applyLayerAttrChanges = useCallback(
    (changes: LayerUpdateInstruction[], description: string) => {
      if (changes.length === 0) return;

      const previous = changes
        .map((change) => {
          const layer = layers.find((entry) => entry.id === change.id);
          if (!layer) return null;

          return {
            id: change.id,
            updates: getPreviousLayerAttrs(layer, change.updates as LayerAttrsPatch),
          };
        })
        .filter((entry): entry is LayerUpdateInstruction => Boolean(entry));

      if (previous.length === 0) return;

      execute({
        description,
        execute: () => {
          changes.forEach(({ id, updates }) => updateLayerAttrs(id, updates as LayerAttrsPatch));
        },
        undo: () => {
          previous.forEach(({ id, updates }) => updateLayerAttrs(id, updates));
        },
      });
    },
    [execute, layers, updateLayerAttrs]
  );

  const clipboard = useLayerClipboard({
    applyLayerSelectionSnapshot,
    captureSelectionSnapshot,
    execute,
    layers,
    selectedIdSet,
    selectedIds,
    selectedLayers,
    showToast,
    removeLayer,
    restoreLayer,
  });

  const mutations = useLayerMutations({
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
  });

  const selectionOps = useLayerSelectionOps({
    applyAttrChanges: applyLayerAttrChanges,
    applyLayerSelectionSnapshot,
    captureSelectionSnapshot,
    execute,
    layers,
    selectedIdSet,
    selectedIds,
    selectedLayers,
    selectLayer,
    setLayers,
    setSelectedIds,
  });

  return {
    applyLayerSelectionSnapshot,
    applySelectionSnapshot: setSelectedIds,
    hasLayerClipboard: clipboard.hasLayerClipboard,
    handleAlignLayer: mutations.handleAlignLayer,
    handleAlignSelection: selectionOps.handleAlignSelection,
    handleClearSelection: selectionOps.handleClearSelection,
    handleCopyLayer: clipboard.handleCopyLayer,
    handleCopySelection: clipboard.handleCopySelection,
    handleCutLayer: clipboard.handleCutLayer,
    handleCutSelection: clipboard.handleCutSelection,
    handleDeleteLayer: mutations.handleDeleteLayer,
    handleDeleteSelection: selectionOps.handleDeleteSelection,
    handleDistributeSelection: selectionOps.handleDistributeSelection,
    handleDuplicateLayer: mutations.handleDuplicateLayer,
    handleDuplicateSelection: selectionOps.handleDuplicateSelection,
    handleMoveLayer: mutations.handleMoveLayer,
    handleNudgeSelection: selectionOps.handleNudgeSelection,
    handlePasteLayer: clipboard.handlePasteLayer,
    handleRenameLayer: mutations.handleRenameLayer,
    handleReorderLayer: mutations.handleReorderLayer,
    handleSelectAllLayers: selectionOps.handleSelectAllLayers,
    handleSelectLayer: selectLayer,
    handleSelectLayers: setSelectedIds,
    handleSetSelectionLocked: selectionOps.handleSetSelectionLocked,
    handleSetSelectionVisibility: selectionOps.handleSetSelectionVisibility,
    handleShowAllLayers: selectionOps.handleShowAllLayers,
    handleSoloLayer: selectionOps.handleSoloLayer,
    handleToggleLock: mutations.handleToggleLock,
    handleToggleVisibility: mutations.handleToggleVisibility,
    handleUpdateLayerAttrs: mutations.handleUpdateLayerAttrs,
  };
}
