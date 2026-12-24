import { useCallback, useState } from "react";
import type { AnnotationLayerType, AnnotationNode } from "@/shared/types";
import type { LayerAttrsPatch } from "../layerAttrs";
import { mergeLayerAttrs } from "../layerAttrs";
import { createLayerSnapshot, getReplacementSelectionId, syncLayerIdCounter } from "../layerUtils";

interface SelectionOptions {
  additive?: boolean;
}

export function useLayers() {
  const [layers, setLayers] = useState<AnnotationNode[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIdsState] = useState<string[]>([]);

  const applySelection = useCallback((ids: string[], primaryId?: string | null) => {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    const nextPrimary = primaryId !== undefined
      ? (primaryId && uniqueIds.includes(primaryId) ? primaryId : uniqueIds[uniqueIds.length - 1] ?? null)
      : uniqueIds[uniqueIds.length - 1] ?? null;

    setSelectedIdsState(uniqueIds);
    setSelectedId(nextPrimary);
  }, []);

  const setSelectedIds = useCallback((ids: string[], primaryId?: string | null) => {
    applySelection(ids, primaryId);
  }, [applySelection]);

  const selectLayer = useCallback((id: string | null, options: SelectionOptions = {}) => {
    if (!id) {
      applySelection([], null);
      return;
    }

    if (!options.additive) {
      applySelection([id], id);
      return;
    }

    setSelectedIdsState((current) => {
      const next = current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id];
      const nextPrimary = next[next.length - 1] ?? null;
      setSelectedId(nextPrimary);
      return next;
    });
  }, [applySelection]);

  const addLayer = useCallback(
    (type: AnnotationLayerType, attrs: LayerAttrsPatch = {}): AnnotationNode => {
      syncLayerIdCounter(layers);
      const node = createLayerSnapshot(type, attrs);
      setLayers((prev) => [...prev, node]);
      applySelection([node.id], node.id);
      return node;
    },
    [applySelection, layers]
  );

  const removeLayer = useCallback(
    (id: string) => {
      const isRemovingPrimary = selectedId === id;
      setLayers((prev) => {
        const nextLayers = prev.filter((layer) => layer.id !== id);
        setSelectedIdsState((currentIds) => {
          const nextSelectedIds = currentIds.filter((entry) => entry !== id);
          if (nextSelectedIds.length > 0) {
            const nextPrimary = nextSelectedIds[nextSelectedIds.length - 1] ?? null;
            setSelectedId(nextPrimary);
            return nextSelectedIds;
          }

          if (!isRemovingPrimary) {
            return [];
          }

          const replacementId = getReplacementSelectionId(prev, id);
          setSelectedId(replacementId);
          return replacementId ? [replacementId] : [];
        });
        return nextLayers;
      });
    },
    [selectedId]
  );

  const restoreLayer = useCallback(
    (layer: AnnotationNode, index: number, shouldSelect = true) => {
      setLayers((prev) => {
        const next = [...prev];
        const safeIndex = Math.max(0, Math.min(index, next.length));
        next.splice(safeIndex, 0, layer);
        return next;
      });
      if (shouldSelect) {
        applySelection([layer.id], layer.id);
      }
    },
    [applySelection]
  );

  const updateLayer = useCallback(
    (id: string, updates: Partial<AnnotationNode>) => {
      setLayers((prev) =>
        prev.map((l) => (l.id === id ? { ...l, ...updates } as AnnotationNode : l))
      );
    },
    []
  );

  const updateLayerAttrs = useCallback(
    (id: string, attrs: LayerAttrsPatch) => {
      setLayers((prev) =>
        prev.map((l) =>
          l.id === id ? { ...l, attrs: mergeLayerAttrs(l.attrs, attrs) } as AnnotationNode : l
        )
      );
    },
    []
  );

  const toggleVisibility = useCallback((id: string) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l))
    );
  }, []);

  const toggleLock = useCallback((id: string) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l))
    );
  }, []);

  const moveLayer = useCallback((fromIndex: number, toIndex: number) => {
    setLayers((prev) => {
      const next = [...prev];
      const [removed] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, removed);
      return next;
    });
  }, []);

  const setLayerOrder = useCallback((orderedIds: string[]) => {
    setLayers((prev) => {
      const idSet = new Set(orderedIds);
      const layerMap = new Map(prev.map((layer) => [layer.id, layer]));
      const orderedLayers = orderedIds
        .map((id) => layerMap.get(id))
        .filter((layer): layer is AnnotationNode => Boolean(layer));
      const remainingLayers = prev.filter((layer) => !idSet.has(layer.id));
      return [...orderedLayers, ...remainingLayers];
    });
  }, []);

  const clearLayers = useCallback(() => {
    setLayers([]);
    applySelection([], null);
  }, [applySelection]);

  return {
    layers,
    selectedId,
    selectedIds,
    setSelectedId: selectLayer,
    setSelectedIds,
    selectLayer,
    addLayer,
    removeLayer,
    updateLayer,
    updateLayerAttrs,
    toggleVisibility,
    toggleLock,
    moveLayer,
    setLayerOrder,
    clearLayers,
    restoreLayer,
    setLayers,
  };
}
