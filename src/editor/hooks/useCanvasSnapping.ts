import { useCallback, useState, type RefObject } from "react";
import type { AnnotationNode } from "@/shared/types";
import { getLayerBounds, getSnappedDragState, type SnapGuide } from "../layerUtils";
import { getLayerPivot } from "../layerTransform";

interface UseCanvasSnappingOptions {
  imageSize: { width: number; height: number };
  zoom: number;
  layersRef: RefObject<AnnotationNode[]>;
  selectedIdSet: ReadonlySet<string>;
  isMultiSelection: boolean;
}

export function useCanvasSnapping({
  imageSize,
  zoom,
  layersRef,
  selectedIdSet,
  isMultiSelection,
}: UseCanvasSnappingOptions) {
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);

  const clearSnapGuides = useCallback(() => {
    setSnapGuides([]);
  }, []);

  const getSnappedPosition = useCallback(
    (layer: AnnotationNode, targetPosition: { x: number; y: number }) => {
      if (imageSize.width <= 0 || imageSize.height <= 0) {
        clearSnapGuides();
        return targetPosition;
      }

      const pivot = getLayerPivot(layer);
      const dx = targetPosition.x - pivot.x;
      const dy = targetPosition.y - pivot.y;
      const otherRects = layersRef.current
        .filter(
          (entry) =>
            entry.id !== layer.id &&
            entry.visible &&
            !(isMultiSelection && selectedIdSet.has(layer.id) && selectedIdSet.has(entry.id)),
        )
        .map((entry) => getLayerBounds(entry))
        .filter((entry): entry is NonNullable<ReturnType<typeof getLayerBounds>> => Boolean(entry));
      const snapped = getSnappedDragState(
        layer,
        { x: 0, y: 0, width: imageSize.width, height: imageSize.height },
        dx,
        dy,
        8 / Math.max(zoom, 0.1),
        otherRects,
      );

      setSnapGuides(snapped.guides);

      return { x: pivot.x + snapped.dx, y: pivot.y + snapped.dy };
    },
    [clearSnapGuides, imageSize.height, imageSize.width, isMultiSelection, layersRef, selectedIdSet, zoom],
  );

  return {
    snapGuides,
    clearSnapGuides,
    getSnappedPosition,
  };
}
