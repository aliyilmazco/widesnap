import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { CanvasViewRequest } from "../Canvas";
import {
  getStagePosForViewportResize,
  getViewportCenter,
  getViewportTransform,
  getZoomAnchoredStagePos,
} from "../viewport";

interface UseCanvasViewportOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  imageUrl: string | null;
  imageSize: { width: number; height: number };
  zoom: number;
  viewRequest: CanvasViewRequest | null;
  onZoomChange: (zoom: number) => void;
}

export function useCanvasViewport({
  containerRef,
  imageUrl,
  imageSize,
  zoom,
  viewRequest,
  onZoomChange,
}: UseCanvasViewportOptions) {
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const prevZoomRef = useRef(zoom);
  const handledZoomRef = useRef<number | null>(null);
  const prevStageSizeRef = useRef(stageSize);
  const lastImageSignatureRef = useRef("");
  const lastViewRequestIdRef = useRef<number | null>(null);

  const markZoomHandled = useCallback(
    (nextZoom: number) => {
      prevZoomRef.current = nextZoom;
      handledZoomRef.current = nextZoom;
      onZoomChange(nextZoom);
    },
    [onZoomChange]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setStageSize({ width, height });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);

  useEffect(() => {
    const previousStageSize = prevStageSizeRef.current;
    const imageSignature = `${imageUrl ?? "empty"}:${imageSize.width}x${imageSize.height}`;
    const hasViewport = stageSize.width > 0 && stageSize.height > 0;
    const hasImage = imageSize.width > 0 && imageSize.height > 0;

    if (!hasViewport || !hasImage) {
      prevStageSizeRef.current = stageSize;
      return;
    }

    if (lastImageSignatureRef.current !== imageSignature) {
      const nextView = getViewportTransform(
        { x: 0, y: 0, width: imageSize.width, height: imageSize.height },
        stageSize
      );
      setStagePos(nextView.stagePos);
      prevZoomRef.current = nextView.zoom;
      if (Math.abs(nextView.zoom - zoom) > 0.0001) {
        handledZoomRef.current = nextView.zoom;
        onZoomChange(nextView.zoom);
      } else {
        handledZoomRef.current = null;
      }
      lastImageSignatureRef.current = imageSignature;
      prevStageSizeRef.current = stageSize;
      return;
    }

    if (
      previousStageSize.width > 0 &&
      previousStageSize.height > 0 &&
      (previousStageSize.width !== stageSize.width || previousStageSize.height !== stageSize.height)
    ) {
      setStagePos((prev) => getStagePosForViewportResize(prev, zoom, previousStageSize, stageSize));
    }

    prevStageSizeRef.current = stageSize;
  }, [imageSize.height, imageSize.width, imageUrl, onZoomChange, stageSize, zoom]);

  useEffect(() => {
    const previousZoom = prevZoomRef.current;
    if (Math.abs(previousZoom - zoom) < 0.0001) return;

    if (handledZoomRef.current !== null && Math.abs(handledZoomRef.current - zoom) < 0.0001) {
      prevZoomRef.current = zoom;
      handledZoomRef.current = null;
      return;
    }

    if (stageSize.width <= 0 || stageSize.height <= 0) {
      prevZoomRef.current = zoom;
      return;
    }

    setStagePos((prev) => getZoomAnchoredStagePos(prev, getViewportCenter(stageSize), previousZoom, zoom));
    prevZoomRef.current = zoom;
  }, [stageSize, zoom]);

  useEffect(() => {
    if (!viewRequest || lastViewRequestIdRef.current === viewRequest.id) return;
    if (stageSize.width <= 0 || stageSize.height <= 0 || imageSize.width <= 0 || imageSize.height <= 0) return;

    const targetRect =
      viewRequest.mode === "selection" && viewRequest.bounds
        ? viewRequest.bounds
        : { x: 0, y: 0, width: imageSize.width, height: imageSize.height };

    const nextView = getViewportTransform(targetRect, stageSize, {
      padding: viewRequest.mode === "selection" ? 88 : 48,
      zoom: viewRequest.mode === "actual" ? 1 : undefined,
      maxZoom: viewRequest.mode === "selection" ? 4 : 5,
    });

    lastViewRequestIdRef.current = viewRequest.id;
    // Applying the computed viewport transform to stage state is the output of
    // processing a queued view request; the setState is the effect's purpose.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStagePos(nextView.stagePos);
    prevZoomRef.current = nextView.zoom;
    if (Math.abs(nextView.zoom - zoom) > 0.0001) {
      handledZoomRef.current = nextView.zoom;
      onZoomChange(nextView.zoom);
    } else {
      handledZoomRef.current = null;
    }
  }, [imageSize.height, imageSize.width, onZoomChange, stageSize, viewRequest, zoom]);

  return {
    markZoomHandled,
    setStagePos,
    stagePos,
    stageSize,
  };
}
