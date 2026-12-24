import { useCallback, useRef, useState, type RefObject } from "react";
import type { AnnotationNode } from "@/shared/types";
import { getIntersectingLayerIds } from "../layerUtils";

export interface MarqueeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface UseCanvasMarqueeOptions {
  layersRef: RefObject<AnnotationNode[]>;
  selectedIds: string[];
  onSelectLayers: (ids: string[], primaryId?: string | null) => void;
}

export function useCanvasMarquee({
  layersRef,
  selectedIds,
  onSelectLayers,
}: UseCanvasMarqueeOptions) {
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);
  const marqueeAdditiveRef = useRef(false);

  const startMarquee = useCallback((pos: { x: number; y: number }, additive: boolean) => {
    marqueeStartRef.current = pos;
    marqueeAdditiveRef.current = additive;
    setMarqueeRect({ x: pos.x, y: pos.y, w: 0, h: 0 });
  }, []);

  const moveMarquee = useCallback((pos: { x: number; y: number }) => {
    const start = marqueeStartRef.current;
    if (!start) return;

    setMarqueeRect({
      x: start.x,
      y: start.y,
      w: pos.x - start.x,
      h: pos.y - start.y,
    });
  }, []);

  const finishMarquee = useCallback(() => {
    if (!marqueeStartRef.current) return;

    const currentRect = marqueeRect;
    const isAdditive = marqueeAdditiveRef.current;
    marqueeStartRef.current = null;
    marqueeAdditiveRef.current = false;
    setMarqueeRect(null);

    if (!currentRect || (Math.abs(currentRect.w) < 4 && Math.abs(currentRect.h) < 4)) {
      if (!isAdditive) {
        onSelectLayers([], null);
      }
      return;
    }

    const intersectingIds = getIntersectingLayerIds(layersRef.current, {
      x: currentRect.x,
      y: currentRect.y,
      width: currentRect.w,
      height: currentRect.h,
    });
    const nextSelectedIds = isAdditive
      ? Array.from(new Set([...selectedIds, ...intersectingIds]))
      : intersectingIds;

    onSelectLayers(nextSelectedIds, nextSelectedIds[nextSelectedIds.length - 1] ?? null);
  }, [layersRef, marqueeRect, onSelectLayers, selectedIds]);

  const cancelMarquee = useCallback(() => {
    marqueeStartRef.current = null;
    marqueeAdditiveRef.current = false;
    setMarqueeRect(null);
  }, []);

  return {
    marqueeRect,
    startMarquee,
    moveMarquee,
    finishMarquee,
    cancelMarquee,
  };
}
