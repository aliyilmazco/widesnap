import { useCallback, useRef } from "react";
import type Konva from "konva";
import { ToolType, type AnnotationNode } from "@/shared/types";
import type { Command } from "./useHistory";
import type { CanvasNodeCommonProps } from "../components/CanvasNodeRenderer";
import { getBatchTranslationUpdates } from "../layerUtils";
import { supportsTransformerResize } from "../canvasLayerSupport";
import { cloneLayer, getPreviousLayerAttrs, mergeLayerAttrs, type LayerAttrsPatch } from "../layerAttrs";
import { getLayerPivot, getLayerRotation, getLayerTransformPatch, normalizeRotation, snapRotationToIncrement } from "../layerTransform";
import { translateLayerAttrs } from "../layerGeometry";

interface UseCanvasNodeInteractionsOptions {
  activeTool: ToolType;
  layers: AnnotationNode[];
  selectedIdSet: Set<string>;
  selectedLayers: AnnotationNode[];
  isMultiSelection: boolean;
  stageRef: React.RefObject<Konva.Stage | null>;
  clearSnapGuides: () => void;
  getSnappedPosition: (layer: AnnotationNode, targetPosition: { x: number; y: number }) => { x: number; y: number };
  onExecuteCommand: (command: Command) => void;
  onSelectLayer: (id: string | null, options?: { additive?: boolean }) => void;
  onSelectLayers: (ids: string[], primaryId?: string | null) => void;
  onUpdateLayerAttrs: (id: string, attrs: LayerAttrsPatch) => void;
}

interface NodeVisualState {
  node: Konva.Node;
  position: { x: number; y: number };
  scaleX: number;
  scaleY: number;
  rotation: number;
}

interface DragInteraction {
  draggedId: string;
  visualPositions: Map<string, { x: number; y: number }>;
  visualNodes: Map<string, Konva.Node>;
  layerSnapshots: AnnotationNode[];
}

interface TransformInteraction {
  layerSnapshot: AnnotationNode;
  visualState: NodeVisualState;
}

export function useCanvasNodeInteractions({
  activeTool,
  layers,
  selectedIdSet,
  selectedLayers,
  isMultiSelection,
  stageRef,
  clearSnapGuides,
  getSnappedPosition,
  onExecuteCommand,
  onSelectLayer,
  onSelectLayers,
  onUpdateLayerAttrs,
}: UseCanvasNodeInteractionsOptions) {
  const selectionDragRef = useRef<DragInteraction | null>(null);
  const cancelledDragRef = useRef<Map<string, DragInteraction>>(new Map());
  const transformInteractionRef = useRef<Map<string, TransformInteraction>>(new Map());
  const cancelledTransformRef = useRef<Map<string, TransformInteraction>>(new Map());

  // ── Handle transform end (resize/rotate) ──
  const handleTransformEnd = useCallback((nodeId: string, e: Konva.KonvaEventObject<Event>) => {
    const node = e.target;
    const cancelledTransform = cancelledTransformRef.current.get(nodeId);
    if (cancelledTransform) {
      cancelledTransformRef.current.delete(nodeId);
      restoreNodeVisualState({
        ...cancelledTransform.visualState,
        node,
      });
      stageRef.current?.batchDraw();
      return;
    }

    const interaction = transformInteractionRef.current.get(nodeId);
    transformInteractionRef.current.delete(nodeId);
    const layerNode = interaction?.layerSnapshot ?? layers.find((layer) => layer.id === nodeId);
    if (!layerNode || layerNode.locked || isMultiSelection || !supportsTransformerResize(layerNode.type)) return;

    const previousRotation = getLayerRotation(layerNode);
    const requestedRotation = normalizeRotation(node.rotation());
    const rotation = rotationsMatch(requestedRotation, previousRotation)
      ? previousRotation
      : snapRotationToIncrement(requestedRotation);
    const updates = getLayerTransformPatch(layerNode, {
      x: node.x(),
      y: node.y(),
      scaleX: node.scaleX(),
      scaleY: node.scaleY(),
      rotation,
    });
    const previous = getPreviousLayerAttrs(layerNode, updates);
    const transformedLayer = {
      ...layerNode,
      attrs: mergeLayerAttrs(layerNode.attrs, updates),
    } as AnnotationNode;

    node.scaleX(1);
    node.scaleY(1);
    node.rotation(getLayerRotation(transformedLayer));
    node.position(getLayerPivot(transformedLayer));

    if (!hasLayerAttrsChanges(updates, previous)) return;

    onExecuteCommand({
      description: `Transform ${layerNode.type}`,
      execute: () => onUpdateLayerAttrs(nodeId, updates),
      undo: () => onUpdateLayerAttrs(nodeId, previous),
    });
  }, [isMultiSelection, layers, onUpdateLayerAttrs, onExecuteCommand, stageRef]);

  const getNodeCommonProps = useCallback(
    (node: AnnotationNode): CanvasNodeCommonProps => ({
      id: node.id,
      draggable: activeTool === ToolType.Select && !node.locked,
      onDragStart: (event) => {
        clearSnapGuides();
        if (activeTool !== ToolType.Select) return;

        cancelledDragRef.current.delete(node.id);
        if (!selectedIdSet.has(node.id)) {
          onSelectLayers([node.id], node.id);
        }

        const stage = stageRef.current;
        const draggedTarget = event?.target ?? stage?.findOne(`#${node.id}`) ?? null;
        const layerSnapshots =
          selectedIdSet.has(node.id) && isMultiSelection
            ? selectedLayers.map((layer) => cloneLayer(layer))
            : [cloneLayer(node)];
        const visualPositions = new Map<string, { x: number; y: number }>();
        const visualNodes = new Map<string, Konva.Node>();
        layerSnapshots.forEach((layerSnapshot) => {
          const id = layerSnapshot.id;
          const stageNode = id === node.id && draggedTarget
            ? draggedTarget
            : stage?.findOne(`#${id}`) ?? null;
          const fallbackPosition = getLayerPivot(layerSnapshot);
          visualPositions.set(id, {
            x: stageNode?.x() ?? fallbackPosition.x,
            y: stageNode?.y() ?? fallbackPosition.y,
          });
          if (stageNode) {
            visualNodes.set(id, stageNode);
          }
        });

        selectionDragRef.current = {
          draggedId: node.id,
          visualPositions,
          visualNodes,
          layerSnapshots,
        };
      },
      onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
        const snappedPosition = getSnappedPosition(node, e.target.position());
        if (snappedPosition.x !== e.target.x() || snappedPosition.y !== e.target.y()) {
          e.target.position(snappedPosition);
        }

        const dragSelection = selectionDragRef.current;
        if (!dragSelection || dragSelection.draggedId !== node.id) {
          return;
        }

        const origin = dragSelection.visualPositions.get(node.id) ?? { x: 0, y: 0 };
        const dx = snappedPosition.x - origin.x;
        const dy = snappedPosition.y - origin.y;

        dragSelection.visualPositions.forEach((position, id) => {
          if (id === node.id) return;
          const stageNode = stageRef.current?.findOne(`#${id}`);
          if (!stageNode) return;
          stageNode.position({ x: position.x + dx, y: position.y + dy });
        });
      },
      onClick: (e: Konva.KonvaEventObject<MouseEvent>) => {
        if (activeTool === ToolType.Select) {
          onSelectLayer(node.id, { additive: e.evt.shiftKey || e.evt.metaKey || e.evt.ctrlKey });
        }
      },
      onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
        clearSnapGuides();
        const dragSelection = selectionDragRef.current;
        selectionDragRef.current = null;

        if (dragSelection && dragSelection.draggedId === node.id) {
          const origin = dragSelection.visualPositions.get(node.id) ?? { x: 0, y: 0 };
          const dx = e.target.x() - origin.x;
          const dy = e.target.y() - origin.y;

          restoreDragVisuals(dragSelection, stageRef.current);

          if (dx === 0 && dy === 0) return;

          const changes = getBatchTranslationUpdates(dragSelection.layerSnapshots, dx, dy);
          const previous = changes.map((change) => {
            const layerSnapshot = dragSelection.layerSnapshots.find((entry) => entry.id === change.id)!;
            return {
              id: change.id,
              updates: getPreviousLayerAttrs(layerSnapshot, change.updates),
            };
          });

          onExecuteCommand({
            description: dragSelection.layerSnapshots.length > 1
              ? `Move ${dragSelection.layerSnapshots.length} layers`
              : `Move ${dragSelection.layerSnapshots[0].type}`,
            execute: () => {
              changes.forEach(({ id, updates }) => onUpdateLayerAttrs(id, updates));
            },
            undo: () => {
              previous.forEach(({ id, updates }) => onUpdateLayerAttrs(id, updates));
            },
          });
          return;
        }

        const cancelledDrag = cancelledDragRef.current.get(node.id);
        if (cancelledDrag) {
          cancelledDragRef.current.delete(node.id);
          restoreDragVisuals(cancelledDrag, stageRef.current, e.target);
          stageRef.current?.batchDraw();
          return;
        }

        const previousPivot = getLayerPivot(node);
        const dx = e.target.x() - previousPivot.x;
        const dy = e.target.y() - previousPivot.y;
        e.target.position(previousPivot);

        if (dx === 0 && dy === 0) return;

        const nextPosition = translateLayerAttrs(node, dx, dy);
        const previousPosition = getPreviousLayerAttrs(node, nextPosition);

        onExecuteCommand({
          description: `Move ${node.type}`,
          execute: () => onUpdateLayerAttrs(node.id, nextPosition),
          undo: () => onUpdateLayerAttrs(node.id, previousPosition),
        });
      },
      onTransformStart: (event) => {
        if (activeTool !== ToolType.Select || node.locked || isMultiSelection) return;
        cancelledTransformRef.current.delete(node.id);
        transformInteractionRef.current.set(node.id, {
          layerSnapshot: cloneLayer(node),
          visualState: captureNodeVisualState(event.target),
        });
      },
      onTransformEnd: (e: Konva.KonvaEventObject<Event>) => handleTransformEnd(node.id, e),
    }),
    [
      activeTool,
      clearSnapGuides,
      getSnappedPosition,
      handleTransformEnd,
      isMultiSelection,
      onExecuteCommand,
      onSelectLayer,
      onSelectLayers,
      onUpdateLayerAttrs,
      selectedIdSet,
      selectedLayers,
      stageRef,
    ]
  );

  const cancelSelectionDrag = useCallback(() => {
    const dragSelection = selectionDragRef.current;
    selectionDragRef.current = null;
    const stage = stageRef.current;
    let didRestoreVisuals = false;

    if (dragSelection) {
      cancelledDragRef.current.set(dragSelection.draggedId, dragSelection);
      restoreDragVisuals(dragSelection, stage);
      didRestoreVisuals = true;
    }

    transformInteractionRef.current.forEach((interaction, id) => {
      restoreNodeVisualState(interaction.visualState);
      cancelledTransformRef.current.set(id, interaction);
      didRestoreVisuals = true;
    });
    transformInteractionRef.current.clear();

    if (didRestoreVisuals) {
      stage?.batchDraw();
    }
  }, [stageRef]);

  return {
    getNodeCommonProps,
    cancelSelectionDrag,
  };
}

function captureNodeVisualState(node: Konva.Node): NodeVisualState {
  return {
    node,
    position: node.position(),
    scaleX: node.scaleX(),
    scaleY: node.scaleY(),
    rotation: node.rotation(),
  };
}

function restoreNodeVisualState(state: NodeVisualState): void {
  state.node.position(state.position);
  state.node.scaleX(state.scaleX);
  state.node.scaleY(state.scaleY);
  state.node.rotation(state.rotation);
}

function restoreDragVisuals(
  interaction: DragInteraction,
  stage: Konva.Stage | null,
  fallbackTarget?: Konva.Node,
): void {
  interaction.visualPositions.forEach((position, id) => {
    const visualNode =
      interaction.visualNodes.get(id)
      ?? stage?.findOne(`#${id}`)
      ?? (id === interaction.draggedId ? fallbackTarget : undefined);
    visualNode?.position(position);
  });
}

function hasLayerAttrsChanges(next: LayerAttrsPatch, previous: LayerAttrsPatch): boolean {
  return Object.keys(next).some((key) => {
    const nextValue = next[key];
    const previousValue = previous[key];
    if (Array.isArray(nextValue) && Array.isArray(previousValue)) {
      return nextValue.length !== previousValue.length || nextValue.some((value, index) => value !== previousValue[index]);
    }
    return nextValue !== previousValue;
  });
}

function rotationsMatch(left: number, right: number): boolean {
  const delta = Math.abs(left - right) % 360;
  return Math.min(delta, 360 - delta) < 0.001;
}
