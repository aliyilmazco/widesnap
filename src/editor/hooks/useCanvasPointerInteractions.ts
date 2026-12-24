import { useCallback, useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from "react";
import type Konva from "konva";
import { ToolType, type AnnotationLayerType, type AnnotationNode } from "@/shared/types";
import { t } from "@/shared/i18n";
import { getWheelPanDelta } from "../canvasUtils";
import { clampZoom, getViewportCenter, getZoomAnchoredStagePos } from "../viewport";
import type { LayerAttrsPatch } from "../layerAttrs";
import type { ToolSettings } from "./useEditorStore";
import type { Command } from "./useHistory";
import { useCanvasSpacePan } from "./useCanvasSpacePan";

interface StagePosition {
  x: number;
  y: number;
}

interface UseCanvasPointerInteractionsOptions {
  activeTool: ToolType;
  hasImage: boolean;
  layers: AnnotationNode[];
  layersRef: RefObject<AnnotationNode[]>;
  textSettings: Pick<ToolSettings, "fontSize" | "strokeColor">;
  zoom: number;
  stagePos: StagePosition;
  stageSize: { width: number; height: number };
  containerRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<Konva.Stage | null>;
  setStagePos: Dispatch<SetStateAction<StagePosition>>;
  markZoomHandled: (zoom: number) => void;
  onAddLayer: (type: AnnotationLayerType, attrs: LayerAttrsPatch) => AnnotationNode;
  onRemoveLayer: (id: string) => void;
  onSelectLayer: (id: string | null, options?: { additive?: boolean }) => void;
  onRecordCommand: (command: Command) => void;
  createAddLayerCommand: (node: AnnotationNode, index: number, description: string) => Command;
  openTextEditor: (nodeId: string, attrs: AnnotationNode["attrs"]) => void;
  startMarquee: (position: StagePosition, additive: boolean) => void;
  moveMarquee: (position: StagePosition) => void;
  finishMarquee: () => void;
  cancelMarquee: () => void;
  startCropDrag: (position: StagePosition) => void;
  moveCropDrag: (position: StagePosition) => void;
  endCropDrag: () => void;
  cancelCropDrag: () => void;
  startDrawing: (position: StagePosition) => void;
  moveDrawing: (position: StagePosition, constrained: boolean) => void;
  finishDrawing: () => void;
  cancelDrawing: () => void;
  clearSnapGuides: () => void;
  cancelSelectionDrag: () => void;
}

export function useCanvasPointerInteractions({
  activeTool,
  hasImage,
  layers,
  layersRef,
  textSettings,
  zoom,
  stagePos,
  stageSize,
  containerRef,
  stageRef,
  setStagePos,
  markZoomHandled,
  onAddLayer,
  onRemoveLayer,
  onSelectLayer,
  onRecordCommand,
  createAddLayerCommand,
  openTextEditor,
  startMarquee,
  moveMarquee,
  finishMarquee,
  cancelMarquee,
  startCropDrag,
  moveCropDrag,
  endCropDrag,
  cancelCropDrag,
  startDrawing,
  moveDrawing,
  finishDrawing,
  cancelDrawing,
  clearSnapGuides,
  cancelSelectionDrag,
}: UseCanvasPointerInteractionsOptions) {
  const { isPanningRef, isSpaceDownRef, lastPanPosRef } = useCanvasSpacePan(containerRef);
  const activePointerIdRef = useRef<number | null>(null);
  const pendingTextRef = useRef<{ node: AnnotationNode; insertionIndex: number } | null>(null);
  const textEditorTimeoutRef = useRef<number | null>(null);

  const getAdjustedPos = useCallback((): StagePosition | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const position = stage.getPointerPosition();
    if (!position) return null;

    return {
      x: (position.x - stagePos.x) / zoom,
      y: (position.y - stagePos.y) / zoom,
    };
  }, [stagePos.x, stagePos.y, stageRef, zoom]);

  const releasePointer = useCallback((pointerId: number | null) => {
    if (pointerId === null) return;
    const content = stageRef.current?.getContent();
    try {
      content?.releasePointerCapture?.(pointerId);
    } catch {
      // A browser may release capture automatically before this cleanup runs.
    }
    if (activePointerIdRef.current === pointerId) {
      activePointerIdRef.current = null;
    }
  }, [stageRef]);

  const cancelActiveInteraction = useCallback(() => {
    const pointerId = activePointerIdRef.current;
    const pendingText = pendingTextRef.current;
    pendingTextRef.current = null;
    if (pendingText) {
      onRemoveLayer(pendingText.node.id);
    }
    if (textEditorTimeoutRef.current !== null) {
      window.clearTimeout(textEditorTimeoutRef.current);
      textEditorTimeoutRef.current = null;
    }
    cancelDrawing();
    cancelCropDrag();
    cancelMarquee();
    cancelSelectionDrag();
    clearSnapGuides();
    isPanningRef.current = false;
    lastPanPosRef.current = { x: 0, y: 0 };
    if (containerRef.current) {
      containerRef.current.style.cursor = isSpaceDownRef.current ? "grab" : "";
    }
    releasePointer(pointerId);
  }, [
    cancelCropDrag,
    cancelDrawing,
    cancelMarquee,
    cancelSelectionDrag,
    clearSnapGuides,
    containerRef,
    isPanningRef,
    isSpaceDownRef,
    lastPanPosRef,
    onRemoveLayer,
    releasePointer,
  ]);

  useEffect(() => {
    cancelActiveInteraction();
    // Only a tool change should cancel an in-progress gesture. Callback
    // identities can change as layer selection changes during drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool]);

  useEffect(() => {
    const handleBlur = () => {
      cancelActiveInteraction();
    };
    window.addEventListener("blur", handleBlur);
    return () => window.removeEventListener("blur", handleBlur);
  }, [cancelActiveInteraction, releasePointer]);

  const handleWheel = useCallback(
    (event: Konva.KonvaEventObject<WheelEvent>) => {
      if (!hasImage) return;

      event.evt.preventDefault();
      if (event.evt.ctrlKey || event.evt.metaKey) {
        const scaleBy = 1.05;
        const nextZoom = clampZoom(event.evt.deltaY < 0 ? zoom * scaleBy : zoom / scaleBy);
        if (Math.abs(nextZoom - zoom) < 0.0001) return;

        const pointer = stageRef.current?.getPointerPosition() ?? getViewportCenter(stageSize);
        setStagePos((previous) => getZoomAnchoredStagePos(previous, pointer, zoom, nextZoom));
        markZoomHandled(nextZoom);
        return;
      }

      const { dx, dy } = getWheelPanDelta({
        deltaX: event.evt.deltaX,
        deltaY: event.evt.deltaY,
        shiftKey: event.evt.shiftKey,
      });
      setStagePos((previous) => ({ x: previous.x + dx, y: previous.y + dy }));
    },
    [hasImage, markZoomHandled, setStagePos, stageRef, stageSize, zoom],
  );

  const handlePointerDown = useCallback(
    (event: Konva.KonvaEventObject<PointerEvent>) => {
      if (!hasImage) return;
      containerRef.current?.focus({ preventScroll: true });
      if (activePointerIdRef.current !== null && activePointerIdRef.current !== event.evt.pointerId) {
        return;
      }

      activePointerIdRef.current = event.evt.pointerId;
      try {
        // Konva listens on its content element. Capturing on the outer mount
        // container retargets subsequent move/up events away from Konva.
        stageRef.current?.getContent().setPointerCapture?.(event.evt.pointerId);
      } catch {
        // Pointer capture is best effort on older Chromium builds and in tests.
      }

      if (isSpaceDownRef.current) {
        isPanningRef.current = true;
        const position = stageRef.current?.getPointerPosition();
        if (position) {
          lastPanPosRef.current = { x: position.x, y: position.y };
        }
        if (containerRef.current) {
          containerRef.current.style.cursor = "grabbing";
        }
        return;
      }

      const clickedOnStage =
        event.target === event.target.getStage() || event.target.getParent() === event.target.getStage();

      if (activeTool === ToolType.Select) {
        if (clickedOnStage) {
          const position = getAdjustedPos();
          if (!position) {
            onSelectLayer(null);
            return;
          }
          startMarquee(position, event.evt.shiftKey || event.evt.metaKey || event.evt.ctrlKey);
        }
        return;
      }

      if (activeTool === ToolType.Text) {
        const clickedNodeId = event.target.id?.();
        const existingLayer = clickedNodeId
          ? layers.find((layer) => layer.id === clickedNodeId && layer.type === ToolType.Text)
          : null;

        if (existingLayer) {
          onSelectLayer(existingLayer.id);
          openTextEditor(existingLayer.id, existingLayer.attrs);
          return;
        }

        const position = getAdjustedPos();
        if (!position) return;

        const insertionIndex = layersRef.current.length;
        const node = onAddLayer(ToolType.Text, {
          x: position.x,
          y: position.y,
          text: t("defaultText"),
          fontSize: textSettings.fontSize,
          fill: textSettings.strokeColor,
          fontFamily: "Arial",
        });
        pendingTextRef.current = { node, insertionIndex };
        return;
      }

      const position = getAdjustedPos();
      if (!position) return;

      if (activeTool === ToolType.Crop) {
        startCropDrag(position);
        return;
      }

      startDrawing(position);
    },
    [
      activeTool,
      containerRef,
      getAdjustedPos,
      hasImage,
      isPanningRef,
      isSpaceDownRef,
      lastPanPosRef,
      layers,
      layersRef,
      onAddLayer,
      onSelectLayer,
      openTextEditor,
      stageRef,
      startCropDrag,
      startDrawing,
      startMarquee,
      textSettings.fontSize,
      textSettings.strokeColor,
    ],
  );

  const handlePointerMove = useCallback(
    (event: Konva.KonvaEventObject<PointerEvent>) => {
      if (
        activePointerIdRef.current !== null
        && activePointerIdRef.current !== event.evt.pointerId
      ) {
        return;
      }
      if (isPanningRef.current) {
        const position = stageRef.current?.getPointerPosition();
        if (!position) return;

        const dx = position.x - lastPanPosRef.current.x;
        const dy = position.y - lastPanPosRef.current.y;
        lastPanPosRef.current = { x: position.x, y: position.y };
        setStagePos((previous) => ({ x: previous.x + dx, y: previous.y + dy }));
        return;
      }

      const position = getAdjustedPos();
      if (!position) return;

      if (activeTool === ToolType.Select) {
        moveMarquee(position);
        return;
      }

      if (activeTool === ToolType.Crop) {
        moveCropDrag(position);
        return;
      }

      moveDrawing(position, event.evt.shiftKey);
    },
    [
      activeTool,
      getAdjustedPos,
      isPanningRef,
      lastPanPosRef,
      moveCropDrag,
      moveDrawing,
      moveMarquee,
      setStagePos,
      stageRef,
    ],
  );

  const handlePointerUp = useCallback((event: Konva.KonvaEventObject<PointerEvent>) => {
    if (
      activePointerIdRef.current !== null
      && activePointerIdRef.current !== event.evt.pointerId
    ) {
      return;
    }

    if (isPanningRef.current) {
      isPanningRef.current = false;
      if (containerRef.current) {
        containerRef.current.style.cursor = isSpaceDownRef.current ? "grab" : "";
      }
      releasePointer(event.evt.pointerId);
      return;
    }

    if (activeTool === ToolType.Select) {
      finishMarquee();
      releasePointer(event.evt.pointerId);
      return;
    }

    if (activeTool === ToolType.Crop) {
      endCropDrag();
      releasePointer(event.evt.pointerId);
      return;
    }

    if (activeTool === ToolType.Text) {
      const pendingText = pendingTextRef.current;
      pendingTextRef.current = null;
      if (pendingText) {
        onRecordCommand(createAddLayerCommand(
          pendingText.node,
          pendingText.insertionIndex,
          "Add text",
        ));
        textEditorTimeoutRef.current = window.setTimeout(() => {
          textEditorTimeoutRef.current = null;
          openTextEditor(pendingText.node.id, pendingText.node.attrs);
        }, 50);
      }
      releasePointer(event.evt.pointerId);
      return;
    }

    finishDrawing();
    releasePointer(event.evt.pointerId);
  }, [
    activeTool,
    containerRef,
    endCropDrag,
    finishDrawing,
    finishMarquee,
    isPanningRef,
    isSpaceDownRef,
    createAddLayerCommand,
    onRecordCommand,
    openTextEditor,
    releasePointer,
  ]);

  const handlePointerCancel = useCallback((event: Konva.KonvaEventObject<PointerEvent>) => {
    if (
      activePointerIdRef.current !== null
      && activePointerIdRef.current !== event.evt.pointerId
    ) {
      return;
    }
    cancelActiveInteraction();
  }, [cancelActiveInteraction]);

  return {
    handleWheel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
  };
}
