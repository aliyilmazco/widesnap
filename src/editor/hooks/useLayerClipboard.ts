import { useCallback, useRef, useState } from "react";
import type { AnnotationNode } from "@/shared/types";
import { t } from "@/shared/i18n";
import type { Command } from "./useHistory";
import { cloneLayer, cloneLayers } from "../layerAttrs";
import {
  createClipboardSnapshot,
  createPastedLayerSnapshot,
  createPastedLayerSnapshots,
} from "../layerClipboard";
import type { LayerSelectionSnapshot } from "../layerCommandsShared";

interface UseLayerClipboardOptions {
  applyLayerSelectionSnapshot: (snapshot: LayerSelectionSnapshot) => void;
  captureSelectionSnapshot: () => LayerSelectionSnapshot;
  execute: (command: Command) => void;
  layers: AnnotationNode[];
  selectedIdSet: Set<string>;
  selectedIds: string[];
  selectedLayers: AnnotationNode[];
  showToast: (message: string) => void;
  removeLayer: (id: string) => void;
  restoreLayer: (layer: AnnotationNode, index: number, shouldSelect?: boolean) => void;
}

export function useLayerClipboard({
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
}: UseLayerClipboardOptions) {
  const layerClipboardRef = useRef<AnnotationNode[] | null>(null);
  const [hasLayerClipboard, setHasLayerClipboard] = useState(false);

  const handleCopyLayer = useCallback(
    (layerId: string) => {
      const layer = layers.find((entry) => entry.id === layerId);
      if (!layer) return;
      layerClipboardRef.current = createClipboardSnapshot([layer]);
      setHasLayerClipboard(true);
      showToast(t("layerCopied"));
    },
    [layers, showToast]
  );

  const handleCopySelection = useCallback(() => {
    if (selectedLayers.length === 0) return;
    layerClipboardRef.current = createClipboardSnapshot(selectedLayers);
    setHasLayerClipboard(true);
    showToast(
      selectedLayers.length === 1
        ? t("layerCopied")
        : t("layersCopied", String(selectedLayers.length)),
    );
  }, [selectedLayers, showToast]);

  const handleCutLayer = useCallback(
    (layerId: string) => {
      const layerIndex = layers.findIndex((entry) => entry.id === layerId);
      const layer = layers[layerIndex];
      if (!layer) return;

      const snapshot = cloneLayer(layer);
      layerClipboardRef.current = createClipboardSnapshot([snapshot]);
      setHasLayerClipboard(true);
      execute({
        description: `Cut ${layer.type}`,
        execute: () => removeLayer(layerId),
        undo: () => restoreLayer(snapshot, layerIndex),
      });
      showToast(t("layerCut"));
    },
    [execute, layers, removeLayer, restoreLayer, showToast]
  );

  const handleCutSelection = useCallback(() => {
    if (selectedIds.length === 0) return;

    const clipboardSnapshot = createClipboardSnapshot(selectedLayers);
    const beforeSnapshot = captureSelectionSnapshot();
    const afterSnapshot = {
      layers: layers.filter((layer) => !selectedIdSet.has(layer.id)),
      selectedIds: [],
      selectedId: null,
    };

    layerClipboardRef.current = clipboardSnapshot;
    setHasLayerClipboard(true);
    execute({
      description: selectedIds.length === 1 ? "Cut layer" : `Cut ${selectedIds.length} layers`,
      execute: () => applyLayerSelectionSnapshot(afterSnapshot),
      undo: () => applyLayerSelectionSnapshot(beforeSnapshot),
    });
    showToast(
      selectedIds.length === 1
        ? t("layerCut")
        : t("layersCut", String(selectedIds.length)),
    );
  }, [applyLayerSelectionSnapshot, captureSelectionSnapshot, execute, layers, selectedIdSet, selectedIds, selectedLayers, showToast]);

  const handlePasteLayer = useCallback(() => {
    const clipboardLayers = layerClipboardRef.current;
    if (!clipboardLayers || clipboardLayers.length === 0) return false;

    const insertionIndex = selectedIds.length > 0
      ? Math.max(
          0,
          ...selectedIds.map((id) => layers.findIndex((layer) => layer.id === id)).filter((index) => index >= 0)
        ) + 1
      : layers.length;

    if (clipboardLayers.length === 1) {
      const { pastedLayer, nextClipboardLayer } = createPastedLayerSnapshot(clipboardLayers[0], layers);

      execute({
        description: `Paste ${clipboardLayers[0].type}`,
        execute: () => restoreLayer(pastedLayer, insertionIndex),
        undo: () => removeLayer(pastedLayer.id),
      });

      layerClipboardRef.current = [nextClipboardLayer];
      setHasLayerClipboard(true);
      showToast(t("layerPasted"));
      return true;
    }

    const { pastedLayers, nextClipboardLayers } = createPastedLayerSnapshots(clipboardLayers, layers);
    const nextLayers = cloneLayers(layers);
    nextLayers.splice(insertionIndex, 0, ...pastedLayers);
    const beforeSnapshot = captureSelectionSnapshot();
    const pastedIds = pastedLayers.map((layer) => layer.id);
    const afterSnapshot: LayerSelectionSnapshot = {
      layers: nextLayers,
      selectedIds: pastedIds,
      selectedId: pastedIds[pastedIds.length - 1] ?? null,
    };

    execute({
      description: `Paste ${clipboardLayers.length} layers`,
      execute: () => applyLayerSelectionSnapshot(afterSnapshot),
      undo: () => applyLayerSelectionSnapshot(beforeSnapshot),
    });

    layerClipboardRef.current = nextClipboardLayers;
    setHasLayerClipboard(true);
    showToast(t("layersPasted", String(clipboardLayers.length)));
    return true;
  }, [applyLayerSelectionSnapshot, captureSelectionSnapshot, execute, layers, removeLayer, restoreLayer, selectedIds, showToast]);

  return {
    hasLayerClipboard,
    handleCopyLayer,
    handleCopySelection,
    handleCutLayer,
    handleCutSelection,
    handlePasteLayer,
  };
}
