import { useEffect, useRef, useCallback, useMemo } from "react";
import { Stage, Layer, Image as KonvaImage, Transformer } from "react-konva";
import type Konva from "konva";
import { ToolType, type AnnotationLayerType, type AnnotationNode } from "@/shared/types";
import { t } from "@/shared/i18n";
import type { ToolSettings } from "./hooks/useEditorStore";
import type { Command } from "./hooks/useHistory";
import { getCombinedBounds, getLayerBounds } from "./layerUtils";
import {
  getTransformerAnchors,
  getTransformerHandleMetrics,
  keepsTransformerAspectRatio,
  supportsTransformerResize,
} from "./canvasLayerSupport";
import { DEFAULT_EMPTY_STATE } from "./editorSession";
import { CanvasNodeRenderer } from "./components/CanvasNodeRenderer";
import {
  CanvasEmptyState,
  CropActions,
  CropGuide,
  CropOverlayLayer,
  MarqueeSelectionLayer,
  SelectionHud,
  SnapGuidesLayer,
} from "./components/CanvasOverlays";
import { useCanvasCrop } from "./hooks/useCanvasCrop";
import { useCanvasDrawing } from "./hooks/useCanvasDrawing";
import { useCanvasImage } from "./hooks/useCanvasImage";
import { useCanvasMarquee } from "./hooks/useCanvasMarquee";
import { useCanvasNodeInteractions } from "./hooks/useCanvasNodeInteractions";
import { useCanvasPointerInteractions } from "./hooks/useCanvasPointerInteractions";
import { useCanvasSnapping } from "./hooks/useCanvasSnapping";
import { useCanvasTextEditor } from "./hooks/useCanvasTextEditor";
import { useCanvasViewport } from "./hooks/useCanvasViewport";
import { cloneLayer, type LayerAttrsPatch } from "./layerAttrs";
import { EDITOR_ACCENT_COLOR as ACCENT_COLOR } from "./editorColors";
import { getLayerRotation, MIN_TRANSFORM_SIZE } from "./layerTransform";

interface CanvasProps {
  imageUrl: string | null;
  emptyStateArtwork?: string | null;
  emptyStateTitle?: string;
  emptyStateCopy?: string;
  emptyStateKicker?: string;
  activeTool: ToolType;
  toolSettings: ToolSettings;
  layers: AnnotationNode[];
  selectedId: string | null;
  selectedIds: string[];
  zoom: number;
  isModalOpen?: boolean;
  viewRequest: CanvasViewRequest | null;
  stageRef: React.RefObject<Konva.Stage | null>;
  onZoomChange: (zoom: number) => void;
  onAddLayer: (type: AnnotationLayerType, attrs: LayerAttrsPatch) => AnnotationNode;
  onUpdateLayerAttrs: (id: string, attrs: LayerAttrsPatch) => void;
  onRemoveLayer: (id: string) => void;
  onRestoreLayer: (layer: AnnotationNode, index: number) => void;
  onSelectLayer: (id: string | null, options?: { additive?: boolean }) => void;
  onSelectLayers: (ids: string[], primaryId?: string | null) => void;
  onExecuteCommand: (command: Command) => void;
  onRecordCommand: (command: Command) => void;
  getNextNumber: (layers?: AnnotationNode[]) => number;
  onCropApply: (rect: { x: number; y: number; w: number; h: number }) => Promise<void> | void;
  onCropBusyChange?: (isBusy: boolean) => void;
}

export interface CanvasViewRequest {
  id: number;
  mode: "fit" | "actual" | "selection";
  bounds?: { x: number; y: number; width: number; height: number } | null;
}

export function Canvas({
  imageUrl,
  emptyStateArtwork = null,
  emptyStateTitle = DEFAULT_EMPTY_STATE.title,
  emptyStateCopy = DEFAULT_EMPTY_STATE.copy,
  emptyStateKicker = DEFAULT_EMPTY_STATE.kicker,
  activeTool,
  toolSettings,
  layers,
  selectedId: _selectedId,
  selectedIds,
  zoom,
  isModalOpen = false,
  viewRequest,
  stageRef,
  onZoomChange,
  onAddLayer,
  onUpdateLayerAttrs,
  onRemoveLayer,
  onRestoreLayer,
  onSelectLayer,
  onSelectLayers,
  onExecuteCommand,
  onRecordCommand,
  getNextNumber,
  onCropApply,
  onCropBusyChange,
}: CanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const { image, imageSize } = useCanvasImage(imageUrl);
  const { markZoomHandled, setStagePos, stagePos, stageSize } = useCanvasViewport({
    containerRef,
    imageUrl,
    imageSize,
    zoom,
    viewRequest,
    onZoomChange,
  });
  const layersRef = useRef(layers);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedLayer = layers.find((layer) => layer.id === _selectedId) ?? null;
  const selectedLayers = layers.filter((layer) => selectedIdSet.has(layer.id));
  const selectedBounds = getCombinedBounds(selectedLayers) ?? (selectedLayer ? getLayerBounds(selectedLayer) : null);
  const isMultiSelection = selectedIds.length > 1;
  const transformerHandleMetrics = getTransformerHandleMetrics(zoom);
  const styleTransformerAnchor = useCallback(
    (anchor: Konva.Rect) => anchor.hitStrokeWidth(transformerHandleMetrics.anchorHitStrokeWidth),
    [transformerHandleMetrics.anchorHitStrokeWidth],
  );
  const canTransformSelectedLayer = Boolean(
    selectedLayer &&
      selectedLayer.visible &&
      !selectedLayer.locked &&
      !isMultiSelection &&
      activeTool === ToolType.Select &&
      supportsTransformerResize(selectedLayer.type),
  );
  const hasImage = Boolean(imageUrl && imageSize.width > 0 && imageSize.height > 0);
  const { snapGuides, clearSnapGuides, getSnappedPosition } = useCanvasSnapping({
    imageSize,
    zoom,
    layersRef,
    selectedIdSet,
    isMultiSelection,
  });

  useEffect(() => {
    layersRef.current = layers;
  }, [layers]);

  // ── Transformer: attach to selected node ──
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    const stage = stageRef.current;
    if (!stage) return;

    if (canTransformSelectedLayer && selectedLayer) {
      const node = stage.findOne(`#${selectedLayer.id}`);
      if (node) {
        tr.nodes([node]);
        tr.getLayer()?.batchDraw();
        return;
      }
    }
    tr.nodes([]);
    tr.getLayer()?.batchDraw();
  }, [canTransformSelectedLayer, layers, selectedLayer, stageRef]);

  const clampPointToImageBounds = useCallback(
    (point: { x: number; y: number }) => ({
      x: imageSize.width > 0 ? Math.min(Math.max(point.x, 0), imageSize.width) : point.x,
      y: imageSize.height > 0 ? Math.min(Math.max(point.y, 0), imageSize.height) : point.y,
    }),
    [imageSize.height, imageSize.width],
  );

  const openTextEditor = useCanvasTextEditor({
    containerRef,
    stageRef,
    zoom,
    stagePos,
    onUpdateLayerAttrs,
    onExecuteCommand,
  });

  const createAddLayerCommand = useCallback(
    (node: AnnotationNode, index: number, description: string): Command => {
      let snapshot = cloneLayer(node);

      return {
        description,
        execute: () => onRestoreLayer(snapshot, index),
        undo: () => {
          const current = layersRef.current.find((layer) => layer.id === node.id);
          if (current) {
            snapshot = cloneLayer(current);
          }
          onRemoveLayer(node.id);
        },
      };
    },
    [onRemoveLayer, onRestoreLayer],
  );

  const { cropRect, isCropDragging, isCropApplying, startCropDrag, moveCropDrag, endCropDrag, cancelCropDrag, handleCropConfirm, handleCropCancel } =
    useCanvasCrop({
      activeTool,
      isModalOpen,
      imageSize,
      clampPointToImageBounds,
      onCropApply,
      onCropBusyChange,
    });

  const { isDrawing, startDrawing, moveDrawing, finishDrawing, cancelDrawing } = useCanvasDrawing({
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
  });

  const { marqueeRect, startMarquee, moveMarquee, finishMarquee, cancelMarquee } = useCanvasMarquee({
    layersRef,
    selectedIds,
    onSelectLayers,
  });

  const { getNodeCommonProps, cancelSelectionDrag } = useCanvasNodeInteractions({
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
  });

  const { handleWheel, handlePointerDown, handlePointerMove, handlePointerUp, handlePointerCancel } = useCanvasPointerInteractions({
    activeTool,
    hasImage,
    layers,
    layersRef,
    textSettings: toolSettings,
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
  });

  // ── Render annotation node ──
  const renderNode = (node: AnnotationNode) => {
    if (!node.visible) return null;

    return (
      <CanvasNodeRenderer
        key={node.id}
        node={node}
        sourceImage={image}
        commonProps={getNodeCommonProps(node)}
        onOpenTextEditor={openTextEditor}
      />
    );
  };

  return (
    <div
      ref={containerRef}
      className="editor-canvas-area"
      role="region"
      aria-label={t("canvasWorkspace")}
      tabIndex={hasImage ? 0 : -1}
    >
      <CanvasEmptyState
        show={!hasImage}
        artwork={emptyStateArtwork}
        kicker={emptyStateKicker}
        title={emptyStateTitle}
        copy={emptyStateCopy}
      />
      <SelectionHud
        hasImage={hasImage}
        activeTool={activeTool}
        selectedIds={selectedIds}
        selectedBounds={selectedBounds}
        selectedLayerType={selectedLayer?.type ?? "layer"}
        selectedLayerRotation={selectedLayer ? getLayerRotation(selectedLayer) : 0}
      />
      <Stage
        ref={stageRef}
        width={stageSize.width}
        height={stageSize.height}
        scaleX={zoom}
        scaleY={zoom}
        x={stagePos.x}
        y={stagePos.y}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        {/* Background image */}
        <Layer>{image && <KonvaImage image={image} width={imageSize.width} height={imageSize.height} />}</Layer>
        {/* Annotations + Transformer */}
        <Layer>
          {layers.map(renderNode)}
          <Transformer
            name="editor-transformer"
            ref={transformerRef}
            rotateEnabled={canTransformSelectedLayer}
            resizeEnabled={canTransformSelectedLayer}
            keepRatio={selectedLayer ? keepsTransformerAspectRatio(selectedLayer.type) : false}
            enabledAnchors={selectedLayer ? getTransformerAnchors(selectedLayer.type) : []}
            flipEnabled={false}
            rotationSnaps={Array.from({ length: 24 }, (_, index) => index * 15)}
            rotationSnapTolerance={7.5}
            boundBoxFunc={(oldBox, newBox) => {
              if (newBox.width < MIN_TRANSFORM_SIZE || newBox.height < MIN_TRANSFORM_SIZE) return oldBox;
              return newBox;
            }}
            anchorSize={transformerHandleMetrics.anchorSize}
            anchorStyleFunc={styleTransformerAnchor}
            padding={transformerHandleMetrics.padding}
            rotateAnchorOffset={transformerHandleMetrics.rotateAnchorOffset}
            borderStroke={ACCENT_COLOR}
            borderStrokeWidth={transformerHandleMetrics.borderStrokeWidth}
            anchorStroke="white"
            anchorStrokeWidth={transformerHandleMetrics.anchorStrokeWidth}
            anchorFill={ACCENT_COLOR}
            anchorCornerRadius={transformerHandleMetrics.anchorCornerRadius}
          />
        </Layer>
        <SnapGuidesLayer guides={snapGuides} imageSize={imageSize} zoom={zoom} />
        <MarqueeSelectionLayer rect={marqueeRect} activeTool={activeTool} zoom={zoom} />
        {/* Crop overlay */}
        <CropOverlayLayer cropRect={cropRect} imageSize={imageSize} zoom={zoom} accentColor={ACCENT_COLOR} />
      </Stage>
      <CropGuide show={Boolean(imageUrl && activeTool === ToolType.Crop && !cropRect)} />
      {/* Crop confirm/cancel buttons (HTML overlay) */}
      <CropActions
        show={Boolean(cropRect && cropRect.w > 5 && !isCropDragging.current && !isDrawing.current)}
        cropRect={cropRect}
        stagePos={stagePos}
        zoom={zoom}
        isBusy={isCropApplying}
        onConfirm={handleCropConfirm}
        onCancel={handleCropCancel}
      />
    </div>
  );
}
