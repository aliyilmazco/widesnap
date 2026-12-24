import { Layer, Line, Rect } from "react-konva";
import { ToolType } from "@/shared/types";
import { t } from "@/shared/i18n";
import type { LayerBounds, SnapGuide } from "../layerUtils";
import { EDITOR_ACCENT_COLOR } from "../editorColors";
import { formatLayerTypeLabel } from "../layerDisplay";

interface ImageSize {
  width: number;
  height: number;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function CanvasEmptyState({
  show,
  artwork,
  kicker,
  title,
  copy,
}: {
  show: boolean;
  artwork?: string | null;
  kicker: string;
  title: string;
  copy: string;
}) {
  if (!show) {
    return null;
  }

  return (
    <div className="editor-canvas-empty">
      <div className="editor-canvas-empty-card">
        {artwork && (
          <div className="editor-canvas-empty-art-shell">
            <img src={artwork} alt="" width="720" height="420" className="editor-canvas-empty-art" />
          </div>
        )}
        <div className="editor-canvas-empty-kicker">{kicker}</div>
        <h2 className="editor-canvas-empty-title">{title}</h2>
        <div className="editor-canvas-empty-copy">{copy}</div>
      </div>
    </div>
  );
}

export function SelectionHud({
  hasImage,
  activeTool,
  selectedIds,
  selectedBounds,
  selectedLayerType,
  selectedLayerRotation = 0,
}: {
  hasImage: boolean;
  activeTool: ToolType;
  selectedIds: string[];
  selectedBounds: LayerBounds | null;
  selectedLayerType: string;
  selectedLayerRotation?: number;
}) {
  if (activeTool !== ToolType.Select || selectedIds.length === 0 || !hasImage) {
    return null;
  }

  const isMultiSelection = selectedIds.length > 1;

  return (
    <div className="selection-hud">
      <div className="selection-hud-kicker">{isMultiSelection ? t("selectionMulti") : t("selectedLayerKicker")}</div>
      <div className="selection-hud-title">
        {isMultiSelection ? t("layersSelected", String(selectedIds.length)) : formatLayerTypeLabel(selectedLayerType)}
      </div>
      {selectedBounds && (
        <div className="selection-hud-meta">
          {Math.round(selectedBounds.width)} × {Math.round(selectedBounds.height)} · x:{Math.round(selectedBounds.x)} y:{Math.round(selectedBounds.y)}
          {!isMultiSelection && ` · ${Math.round(selectedLayerRotation)}°`}
        </div>
      )}
      <div className="selection-hud-copy">
        {isMultiSelection
          ? t("selectionMultiCopy")
          : t("selectionLayerCopy")}
      </div>
    </div>
  );
}

export function SnapGuidesLayer({
  guides,
  imageSize,
  zoom,
}: {
  guides: SnapGuide[];
  imageSize: ImageSize;
  zoom: number;
}) {
  if (guides.length === 0) {
    return null;
  }

  return (
    <Layer listening={false}>
      {guides.map((guide, index) => {
        const isCenterGuide = guide.kind === "center";
        const guideColor = isCenterGuide ? EDITOR_ACCENT_COLOR : "#38BDF8";

        return (
          <Line
            key={`${guide.orientation}-${guide.position}-${guide.kind}-${index}`}
            points={
              guide.orientation === "vertical"
                ? [guide.position, 0, guide.position, imageSize.height]
                : [0, guide.position, imageSize.width, guide.position]
            }
            stroke={guideColor}
            opacity={0.92}
            strokeWidth={2 / zoom}
            dash={isCenterGuide ? [10 / zoom, 5 / zoom] : [6 / zoom, 4 / zoom]}
            shadowColor={guideColor}
            shadowBlur={6 / zoom}
            shadowOpacity={0.35}
          />
        );
      })}
    </Layer>
  );
}

export function MarqueeSelectionLayer({
  rect,
  activeTool,
  zoom,
}: {
  rect: CropRect | null;
  activeTool: ToolType;
  zoom: number;
}) {
  if (!rect || activeTool !== ToolType.Select) {
    return null;
  }

  return (
    <Layer listening={false}>
      <Rect
        x={rect.w >= 0 ? rect.x : rect.x + rect.w}
        y={rect.h >= 0 ? rect.y : rect.y + rect.h}
        width={Math.abs(rect.w)}
        height={Math.abs(rect.h)}
        fill="rgba(56, 189, 248, 0.14)"
        stroke="#38BDF8"
        strokeWidth={2 / zoom}
        dash={[8 / zoom, 4 / zoom]}
      />
    </Layer>
  );
}

export function CropOverlayLayer({
  cropRect,
  imageSize,
  zoom,
  accentColor,
}: {
  cropRect: CropRect | null;
  imageSize: ImageSize;
  zoom: number;
  accentColor: string;
}) {
  if (!cropRect || cropRect.w <= 0) {
    return null;
  }

  return (
    <Layer name="editor-crop-overlay">
      <Rect x={0} y={0} width={imageSize.width} height={cropRect.y} fill="rgba(0,0,0,0.5)" listening={false} />
      <Rect x={0} y={cropRect.y} width={cropRect.x} height={cropRect.h} fill="rgba(0,0,0,0.5)" listening={false} />
      <Rect x={cropRect.x + cropRect.w} y={cropRect.y} width={imageSize.width - cropRect.x - cropRect.w} height={cropRect.h} fill="rgba(0,0,0,0.5)" listening={false} />
      <Rect x={0} y={cropRect.y + cropRect.h} width={imageSize.width} height={imageSize.height - cropRect.y - cropRect.h} fill="rgba(0,0,0,0.5)" listening={false} />
      <Rect x={cropRect.x} y={cropRect.y} width={cropRect.w} height={cropRect.h} stroke={accentColor} strokeWidth={2 / zoom} dash={[6 / zoom, 3 / zoom]} listening={false} />
    </Layer>
  );
}

export function CropGuide({
  show,
}: {
  show: boolean;
}) {
  if (!show) {
    return null;
  }

  return (
    <div className="crop-guide">
      <div className="crop-guide-kicker">{t("cropMode")}</div>
      <div className="crop-guide-copy">{t("cropGuideCopy")}</div>
    </div>
  );
}

export function CropActions({
  show,
  cropRect,
  stagePos,
  zoom,
  isBusy = false,
  onConfirm,
  onCancel,
}: {
  show: boolean;
  cropRect: CropRect | null;
  stagePos: { x: number; y: number };
  zoom: number;
  isBusy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!show || !cropRect) {
    return null;
  }

  return (
    <div
      className="crop-actions"
      style={{
        left: stagePos.x + (cropRect.x + cropRect.w / 2) * zoom,
        top: stagePos.y + (cropRect.y + cropRect.h) * zoom + 14,
      }}
    >
      <div className="crop-actions-chip">{Math.round(cropRect.w)} × {Math.round(cropRect.h)}</div>
      <button className="crop-action-btn primary" onClick={onConfirm} disabled={isBusy}>
        {isBusy ? t("applyingCrop") : t("applyCrop")}
      </button>
      <button className="crop-action-btn" onClick={onCancel} disabled={isBusy}>{t("cancel")}</button>
    </div>
  );
}
