import { useCallback } from "react";
import type { AnnotationNode } from "@/shared/types";
import type { Command } from "./useHistory";
import { cloneLayer, cloneLayers } from "../layerAttrs";
import {
  duplicateLayerSnapshot,
  getBatchAlignmentUpdates,
  getDistributionUpdates,
  getLayerVisibilitySnapshot,
  syncLayerIdCounter,
  translateLayerAttrs,
  type LayerAlignment,
  type LayerDistributionAxis,
  type LayerUpdateInstruction,
} from "../layerUtils";
import type { LayerSelectionSnapshot } from "../layerCommandsShared";

interface UseLayerSelectionOpsOptions {
  applyAttrChanges: (changes: LayerUpdateInstruction[], description: string) => void;
  applyLayerSelectionSnapshot: (snapshot: LayerSelectionSnapshot) => void;
  captureSelectionSnapshot: () => LayerSelectionSnapshot;
  execute: (command: Command) => void;
  layers: AnnotationNode[];
  selectedIdSet: Set<string>;
  selectedIds: string[];
  selectedLayers: AnnotationNode[];
  selectLayer: (id: string | null, options?: { additive?: boolean }) => void;
  setLayers: (layers: AnnotationNode[]) => void;
  setSelectedIds: (ids: string[], primaryId?: string | null) => void;
}

export function useLayerSelectionOps({
  applyAttrChanges,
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
}: UseLayerSelectionOpsOptions) {
  const handleDeleteSelection = useCallback(() => {
    if (selectedIds.length === 0) return;

    const beforeSnapshot = captureSelectionSnapshot();
    const afterSnapshot: LayerSelectionSnapshot = {
      layers: layers.filter((layer) => !selectedIdSet.has(layer.id)),
      selectedIds: [],
      selectedId: null,
    };

    execute({
      description: selectedIds.length === 1 ? "Delete layer" : `Delete ${selectedIds.length} layers`,
      execute: () => applyLayerSelectionSnapshot(afterSnapshot),
      undo: () => applyLayerSelectionSnapshot(beforeSnapshot),
    });
  }, [applyLayerSelectionSnapshot, captureSelectionSnapshot, execute, layers, selectedIdSet, selectedIds]);

  const handleDuplicateSelection = useCallback(() => {
    if (selectedIds.length === 0) return;

    const selectedEntries = layers
      .map((layer, index) => ({ layer, index }))
      .filter(({ layer }) => selectedIdSet.has(layer.id));
    if (selectedEntries.length === 0) return;

    syncLayerIdCounter(layers);
    const duplicates = selectedEntries.map(({ layer }) => duplicateLayerSnapshot(layer));
    const nextLayers = cloneLayers(layers);
    selectedEntries.forEach(({ index }, offset) => {
      nextLayers.splice(index + 1 + offset, 0, duplicates[offset]);
    });

    const afterSelectedIds = duplicates.map((layer) => layer.id);
    const beforeSnapshot = captureSelectionSnapshot();
    const afterSnapshot: LayerSelectionSnapshot = {
      layers: nextLayers,
      selectedIds: afterSelectedIds,
      selectedId: afterSelectedIds[afterSelectedIds.length - 1] ?? null,
    };

    execute({
      description: duplicates.length === 1 ? `Duplicate ${duplicates[0].type}` : `Duplicate ${duplicates.length} layers`,
      execute: () => applyLayerSelectionSnapshot(afterSnapshot),
      undo: () => applyLayerSelectionSnapshot(beforeSnapshot),
    });
  }, [applyLayerSelectionSnapshot, captureSelectionSnapshot, execute, layers, selectedIdSet, selectedIds]);

  const handleAlignSelection = useCallback(
    (alignment: LayerAlignment) => {
      if (selectedLayers.length < 2) return;
      const changes = getBatchAlignmentUpdates(selectedLayers, alignment);
      applyAttrChanges(changes, `Align ${selectedLayers.length} layers ${alignment}`);
    },
    [applyAttrChanges, selectedLayers]
  );

  const handleDistributeSelection = useCallback(
    (axis: LayerDistributionAxis) => {
      if (selectedLayers.length < 3) return;
      const changes = getDistributionUpdates(selectedLayers, axis);
      applyAttrChanges(
        changes,
        axis === "horizontal" ? "Distribute layers horizontally" : "Distribute layers vertically"
      );
    },
    [applyAttrChanges, selectedLayers]
  );

  const handleNudgeSelection = useCallback(
    (dx: number, dy: number) => {
      if (selectedLayers.length === 0) return;

      const changes = selectedLayers
        .map((layer) => {
          const updates = translateLayerAttrs(layer, dx, dy);
          if (Object.keys(updates).length === 0) return null;
          return { id: layer.id, updates };
        })
        .filter((entry): entry is LayerUpdateInstruction => Boolean(entry));

      applyAttrChanges(
        changes,
        selectedLayers.length === 1 ? `Nudge ${selectedLayers[0].type}` : `Nudge ${selectedLayers.length} layers`
      );
    },
    [applyAttrChanges, selectedLayers]
  );

  const setSelectionFlagCommand = useCallback(
    (flag: "visible" | "locked", value: boolean, description: string) => {
      if (selectedIds.length === 0) return;

      const beforeSnapshot = cloneLayers(layers);
      const nextLayers = layers.map((layer) => (
        selectedIdSet.has(layer.id) ? { ...cloneLayer(layer), [flag]: value } as AnnotationNode : layer
      ));
      const hasChanges = nextLayers.some((layer, index) => layer[flag] !== layers[index]?.[flag]);
      if (!hasChanges) return;

      execute({
        description,
        execute: () => setLayers(nextLayers),
        undo: () => setLayers(beforeSnapshot),
      });
    },
    [execute, layers, selectedIdSet, selectedIds.length, setLayers]
  );

  const handleSetSelectionVisibility = useCallback(
    (visible: boolean) => {
      setSelectionFlagCommand("visible", visible, `${visible ? "Show" : "Hide"} ${selectedIds.length} layers`);
    },
    [selectedIds.length, setSelectionFlagCommand]
  );

  const handleSetSelectionLocked = useCallback(
    (locked: boolean) => {
      setSelectionFlagCommand("locked", locked, `${locked ? "Lock" : "Unlock"} ${selectedIds.length} layers`);
    },
    [selectedIds.length, setSelectionFlagCommand]
  );

  const applyVisibilitySnapshotCommand = useCallback(
    (description: string, mode: "solo" | "show-all", layerId?: string) => {
      const nextLayers = getLayerVisibilitySnapshot(layers, mode, layerId);
      if (!nextLayers) return;

      const previousLayers = cloneLayers(layers);
      execute({
        description,
        execute: () => setLayers(nextLayers),
        undo: () => setLayers(previousLayers),
      });
    },
    [execute, layers, setLayers]
  );

  const handleSoloLayer = useCallback(
    (layerId: string) => {
      applyVisibilitySnapshotCommand("Solo layer", "solo", layerId);
    },
    [applyVisibilitySnapshotCommand]
  );

  const handleShowAllLayers = useCallback(() => {
    applyVisibilitySnapshotCommand("Show all layers", "show-all");
  }, [applyVisibilitySnapshotCommand]);

  const handleSelectAllLayers = useCallback(() => {
    const nextSelectedIds = layers.filter((layer) => layer.visible).map((layer) => layer.id);
    if (nextSelectedIds.length === 0) return;
    setSelectedIds(nextSelectedIds, nextSelectedIds[nextSelectedIds.length - 1] ?? null);
  }, [layers, setSelectedIds]);

  const handleClearSelection = useCallback(() => {
    selectLayer(null);
  }, [selectLayer]);

  return {
    handleAlignSelection,
    handleClearSelection,
    handleDeleteSelection,
    handleDistributeSelection,
    handleDuplicateSelection,
    handleNudgeSelection,
    handleSelectAllLayers,
    handleSetSelectionLocked,
    handleSetSelectionVisibility,
    handleShowAllLayers,
    handleSoloLayer,
  };
}
