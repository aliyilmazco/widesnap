import { useCallback, useRef, type RefObject } from "react";
import { ToolType, type AnnotationLayerType, type AnnotationNode } from "@/shared/types";
import type { ToolSettings } from "./useEditorStore";
import type { Command } from "./useHistory";
import { getConstrainedLineEndpoint, getConstrainedRadius, getConstrainedRectSize } from "../drawingUtils";
import { hasMeaningfulLayerGeometry } from "../layerUtils";
import type { LayerAttrsPatch } from "../layerAttrs";

interface UseCanvasDrawingOptions {
  activeTool: ToolType;
  layers: AnnotationNode[];
  layersRef: RefObject<AnnotationNode[]>;
  toolSettings: ToolSettings;
  getNextNumber: (layers?: AnnotationNode[]) => number;
  createAddLayerCommand: (node: AnnotationNode, index: number, description: string) => Command;
  onAddLayer: (type: AnnotationLayerType, attrs: LayerAttrsPatch) => AnnotationNode;
  onRecordCommand: (command: Command) => void;
  onRemoveLayer: (id: string) => void;
  onUpdateLayerAttrs: (id: string, attrs: LayerAttrsPatch) => void;
}

export function useCanvasDrawing({
  activeTool,
  layers,
  layersRef,
  toolSettings,
  getNextNumber,
  createAddLayerCommand,
  onAddLayer,
  onRecordCommand,
  onRemoveLayer,
  onUpdateLayerAttrs,
}: UseCanvasDrawingOptions) {
  const isDrawing = useRef(false);
  const currentNodeId = useRef<string | null>(null);
  const currentNodeIndex = useRef<number | null>(null);
  const currentDescription = useRef<string | null>(null);
  const drawPoints = useRef<number[]>([]);

  const startDrawing = useCallback(
    (pos: { x: number; y: number }) => {
      switch (activeTool) {
        case ToolType.Freehand: {
          isDrawing.current = true;
          drawPoints.current = [pos.x, pos.y];
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Freehand, {
            points: [...drawPoints.current],
            stroke: toolSettings.strokeColor,
            strokeWidth: toolSettings.strokeWidth,
          });
          currentNodeId.current = node.id;
          break;
        }
        case ToolType.Arrow: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Arrow, {
            points: [pos.x, pos.y, pos.x, pos.y],
            stroke: toolSettings.strokeColor,
            strokeWidth: toolSettings.strokeWidth,
            fill: toolSettings.strokeColor,
          });
          currentNodeId.current = node.id;
          break;
        }
        case ToolType.Rectangle: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Rectangle, {
            x: pos.x, y: pos.y, width: 0, height: 0,
            stroke: toolSettings.strokeColor,
            strokeWidth: toolSettings.strokeWidth,
            fill: toolSettings.fillColor,
          });
          currentNodeId.current = node.id;
          break;
        }
        case ToolType.Ellipse: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Ellipse, {
            x: pos.x, y: pos.y, radiusX: 0, radiusY: 0,
            stroke: toolSettings.strokeColor,
            strokeWidth: toolSettings.strokeWidth,
            fill: toolSettings.fillColor,
          });
          currentNodeId.current = node.id;
          break;
        }
        case ToolType.Highlight: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Highlight, {
            x: pos.x, y: pos.y, width: 0, height: 0,
            fill: toolSettings.strokeColor, opacity: toolSettings.highlightOpacity,
          });
          currentNodeId.current = node.id;
          break;
        }
        case ToolType.Blur: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Blur, {
            x: pos.x, y: pos.y, width: 0, height: 0,
            blurIntensity: toolSettings.blurIntensity,
            blurMode: toolSettings.blurMode,
          });
          currentNodeId.current = node.id;
          break;
        }
        case ToolType.Spotlight: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Spotlight, {
            x: pos.x, y: pos.y, width: 0, height: 0,
            opacity: toolSettings.spotlightOpacity,
            cornerRadius: toolSettings.spotlightRadius,
            stroke: toolSettings.strokeColor,
            strokeWidth: toolSettings.strokeWidth,
          });
          currentNodeId.current = node.id;
          break;
        }
        case ToolType.Magnifier: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Magnifier, {
            x: pos.x, y: pos.y,
            radius: toolSettings.magnifierRadius,
            zoomFactor: toolSettings.magnifierZoom,
            stroke: toolSettings.strokeColor,
            strokeWidth: toolSettings.strokeWidth,
          });
          currentNodeId.current = node.id;
          break;
        }
        case ToolType.Stamp: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Stamp, {
            x: pos.x, y: pos.y,
            radius: toolSettings.stampRadius,
            stampKind: toolSettings.stampKind,
            stroke: "#FFFFFF",
            fill: toolSettings.strokeColor,
            strokeWidth: 2,
          });
          currentNodeId.current = node.id;
          currentDescription.current = `Add stamp ${toolSettings.stampKind}`;
          break;
        }
        case ToolType.NumberLabel: {
          const num = getNextNumber(layersRef.current);
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.NumberLabel, {
            x: pos.x, y: pos.y, number: num, radius: toolSettings.markerRadius,
            fill: toolSettings.strokeColor, textFill: "#FFFFFF",
          });
          currentNodeId.current = node.id;
          currentDescription.current = `Add label ${num}`;
          break;
        }
        case ToolType.Measure: {
          isDrawing.current = true;
          currentNodeIndex.current = layersRef.current.length;
          const node = onAddLayer(ToolType.Measure, {
            points: [pos.x, pos.y, pos.x, pos.y],
            stroke: toolSettings.strokeColor, strokeWidth: toolSettings.strokeWidth, dash: [5, 5],
          });
          currentNodeId.current = node.id;
          break;
        }
      }
    },
    [activeTool, getNextNumber, layersRef, onAddLayer, toolSettings]
  );

  const moveDrawing = useCallback(
    (pos: { x: number; y: number }, isConstrained: boolean) => {
      if (!isDrawing.current || !currentNodeId.current) return;
      const layer = layers.find((l) => l.id === currentNodeId.current);
      if (!layer) return;

      switch (activeTool) {
        case ToolType.Freehand:
          drawPoints.current = [...drawPoints.current, pos.x, pos.y];
          onUpdateLayerAttrs(currentNodeId.current, { points: [...drawPoints.current] });
          break;
        case ToolType.Arrow:
        case ToolType.Measure: {
          if (layer.type !== ToolType.Arrow && layer.type !== ToolType.Measure) return;
          const pts = layer.attrs.points ?? [];
          if (pts.length < 2) return;
          const end = isConstrained
            ? getConstrainedLineEndpoint({ x: pts[0], y: pts[1] }, pos)
            : pos;
          onUpdateLayerAttrs(currentNodeId.current, { points: [pts[0], pts[1], end.x, end.y] });
          break;
        }
        case ToolType.Highlight:
        case ToolType.Blur: {
          if (layer.type !== ToolType.Highlight && layer.type !== ToolType.Blur) return;
          const sx = layer.attrs.x ?? 0;
          const sy = layer.attrs.y ?? 0;
          onUpdateLayerAttrs(currentNodeId.current, { width: pos.x - sx, height: pos.y - sy });
          break;
        }
        case ToolType.Spotlight: {
          if (layer.type !== ToolType.Spotlight) return;
          const sx = layer.attrs.x ?? 0;
          const sy = layer.attrs.y ?? 0;
          const nextSize = isConstrained
            ? getConstrainedRectSize({ x: sx, y: sy }, pos)
            : { width: pos.x - sx, height: pos.y - sy };
          onUpdateLayerAttrs(currentNodeId.current, nextSize);
          break;
        }
        case ToolType.Magnifier: {
          if (layer.type !== ToolType.Magnifier) return;
          const sx = layer.attrs.x ?? 0;
          const sy = layer.attrs.y ?? 0;
          const dx = pos.x - sx;
          const dy = pos.y - sy;
          const dist = Math.round(Math.sqrt(dx * dx + dy * dy));
          if (dist > 15) {
            onUpdateLayerAttrs(currentNodeId.current, { radius: Math.min(200, Math.max(20, dist)) });
          }
          break;
        }
        case ToolType.Stamp: {
          if (layer.type !== ToolType.Stamp) return;
          const sx = layer.attrs.x ?? 0;
          const sy = layer.attrs.y ?? 0;
          const dx = pos.x - sx;
          const dy = pos.y - sy;
          const dist = Math.round(Math.sqrt(dx * dx + dy * dy));
          if (dist > 10) {
            onUpdateLayerAttrs(currentNodeId.current, { radius: Math.min(100, Math.max(14, dist)) });
          }
          break;
        }
        case ToolType.Rectangle: {
          if (layer.type !== ToolType.Rectangle) return;
          const sx = layer.attrs.x ?? 0;
          const sy = layer.attrs.y ?? 0;
          const nextSize = isConstrained
            ? getConstrainedRectSize({ x: sx, y: sy }, pos)
            : { width: pos.x - sx, height: pos.y - sy };
          onUpdateLayerAttrs(currentNodeId.current, nextSize);
          break;
        }
        case ToolType.Ellipse: {
          if (layer.type !== ToolType.Ellipse) return;
          const cx = layer.attrs.x ?? 0;
          const cy = layer.attrs.y ?? 0;
          const radius = isConstrained
            ? getConstrainedRadius({ x: cx, y: cy }, pos)
            : null;
          onUpdateLayerAttrs(currentNodeId.current, {
            radiusX: radius ?? Math.abs(pos.x - cx),
            radiusY: radius ?? Math.abs(pos.y - cy),
          });
          break;
        }
      }
    },
    [activeTool, layers, onUpdateLayerAttrs]
  );

  const finishDrawing = useCallback(() => {
    if (!isDrawing.current || !currentNodeId.current) return;
    isDrawing.current = false;
    const nodeId = currentNodeId.current;
    const nodeIndex = currentNodeIndex.current ?? layersRef.current.findIndex((layer) => layer.id === nodeId);
    const description = currentDescription.current ?? `Draw ${activeTool}`;
    currentNodeId.current = null;
    currentNodeIndex.current = null;
    currentDescription.current = null;
    drawPoints.current = [];

    const node = layersRef.current.find((layer) => layer.id === nodeId);
    if (!node || nodeIndex < 0) return;

    if (!hasMeaningfulLayerGeometry(node)) {
      onRemoveLayer(node.id);
      return;
    }

    onRecordCommand(createAddLayerCommand(node, nodeIndex, description));
  }, [activeTool, createAddLayerCommand, layersRef, onRecordCommand, onRemoveLayer]);

  const cancelDrawing = useCallback(() => {
    const nodeId = currentNodeId.current;
    isDrawing.current = false;
    currentNodeId.current = null;
    currentNodeIndex.current = null;
    currentDescription.current = null;
    drawPoints.current = [];

    if (nodeId) {
      onRemoveLayer(nodeId);
    }
  }, [onRemoveLayer]);

  return {
    isDrawing,
    startDrawing,
    moveDrawing,
    finishDrawing,
    cancelDrawing,
  };
}
