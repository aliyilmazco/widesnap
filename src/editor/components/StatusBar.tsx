import { ToolType, type AnnotationNode } from "@/shared/types";
import { formatUiDateTime, t } from "@/shared/i18n";
import { formatLayerTypeLabel } from "../layerDisplay";

interface StatusBarProps {
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onFitView: () => void;
  onActualSize: () => void;
  onFocusSelection: () => void;
  imageWidth: number;
  imageHeight: number;
  layerCount: number;
  activeTool: ToolType;
  selectedLayer: AnnotationNode | null;
  selectedCount: number;
  draftStatus?: "idle" | "saving" | "saved" | "error";
  draftUpdatedAt?: number | null;
  canDiscardDraft?: boolean;
  onDiscardDraft?: () => void;
}

const TOOL_LABELS: Record<ToolType, string> = {
  [ToolType.Select]: t("toolSelect"),
  [ToolType.Crop]: t("toolCrop"),
  [ToolType.Freehand]: t("toolDraw"),
  [ToolType.Arrow]: t("toolArrow"),
  [ToolType.Rectangle]: t("toolRectangle"),
  [ToolType.Ellipse]: t("toolEllipse"),
  [ToolType.Text]: t("toolText"),
  [ToolType.Highlight]: t("toolHighlight"),
  [ToolType.Blur]: t("toolBlur"),
  [ToolType.Spotlight]: t("toolSpotlight"),
  [ToolType.Magnifier]: t("toolMagnifier"),
  [ToolType.Stamp]: t("toolStamp"),
  [ToolType.NumberLabel]: t("toolNumberLabel"),
  [ToolType.Measure]: t("toolMeasure"),
};

export function StatusBar({
  zoom,
  onZoomChange,
  onFitView,
  onActualSize,
  onFocusSelection,
  imageWidth,
  imageHeight,
  layerCount,
  activeTool,
  selectedLayer,
  selectedCount,
  draftStatus = "idle",
  draftUpdatedAt = null,
  canDiscardDraft = false,
  onDiscardDraft,
}: StatusBarProps) {
  const hasImage = imageWidth > 0 && imageHeight > 0;
  const focusDisabled = !hasImage || selectedCount === 0;
  const zoomPercent = Math.round(zoom * 100);
  const hint = getStatusHint(activeTool, selectedLayer, selectedCount, hasImage);
  const draftLabel = getDraftStatusLabel(draftStatus, draftUpdatedAt);
  const layerLabel = layerCount === 1
    ? t("statusLayerCountOne", String(layerCount))
    : t("statusLayerCountOther", String(layerCount));

  return (
    <div className="statusbar">
      <div className="statusbar-section statusbar-section-document">
        <span className="statusbar-item statusbar-item-strong">{TOOL_LABELS[activeTool]}</span>
        <span className="statusbar-item">{layerLabel}</span>
        {hasImage && <span className="statusbar-item">{imageWidth} × {imageHeight}px</span>}
        {draftLabel && (
          <span
            className={`statusbar-item ${getDraftStatusClassName(draftStatus)}`}
            role={draftStatus === "error" ? "alert" : "status"}
            aria-live={draftStatus === "error" ? "assertive" : "polite"}
          >
            {draftLabel}
          </span>
        )}
        {canDiscardDraft && onDiscardDraft && (
          <button type="button" className="statusbar-action" onClick={onDiscardDraft}>
            {t("resetDraft")}
          </button>
        )}
      </div>

      <div className="statusbar-section statusbar-section-context">
        {selectedCount > 1
          ? <span className="statusbar-item">{t("selectedLayers", String(selectedCount))}</span>
          : selectedLayer
            ? <span className="statusbar-item">{t("selectedLayer", formatLayerTypeLabel(selectedLayer.type))}</span>
            : null}
        <span className="statusbar-hint">{hint}</span>
      </div>

      <div className="statusbar-section statusbar-section-view">
        <button type="button" className="statusbar-action" onClick={onActualSize} disabled={!hasImage}>100%</button>
        <button type="button" className="statusbar-action" onClick={onFitView} disabled={!hasImage}>{t("fit")}</button>
        <button type="button" className="statusbar-action" onClick={onFocusSelection} disabled={focusDisabled}>{t("focus")}</button>
        <div className="statusbar-zoom">
          <button type="button" className="statusbar-zoom-btn" onClick={() => onZoomChange(Math.max(0.1, zoom - 0.1))} disabled={!hasImage} aria-label={t("zoomOut")}>-</button>
          <span className="statusbar-zoom-value">{zoomPercent}%</span>
          <button type="button" className="statusbar-zoom-btn" onClick={() => onZoomChange(Math.min(5, zoom + 0.1))} disabled={!hasImage} aria-label={t("zoomIn")}>+</button>
          <input
            type="range"
            className="toolbar-range"
            min="10" max="500"
            value={zoomPercent}
            aria-label={t("zoom")}
            aria-valuetext={`${zoomPercent}%`}
            onChange={(event) => onZoomChange(Number(event.target.value) / 100)}
            disabled={!hasImage}
          />
        </div>
      </div>
    </div>
  );
}

function getStatusHint(activeTool: ToolType, selectedLayer: AnnotationNode | null, selectedCount: number, hasImage: boolean): string {
  if (!hasImage) {
    return t("statusHintNoImage");
  }

  if (activeTool === ToolType.Crop) {
    return t("statusHintCrop");
  }

  if (activeTool === ToolType.Text) {
    return t("statusHintText");
  }

  if (activeTool === ToolType.Arrow || activeTool === ToolType.Measure) {
    return t("statusHintLine");
  }

  if (activeTool === ToolType.Rectangle) {
    return t("statusHintRectangle");
  }

  if (activeTool === ToolType.Ellipse) {
    return t("statusHintEllipse");
  }

  if (activeTool === ToolType.Select && selectedCount > 1) {
    return t("statusHintSelectMany");
  }

  if (activeTool === ToolType.Select && selectedLayer) {
    return t("statusHintSelectLayer");
  }

  if (activeTool === ToolType.Select) {
    return t("statusHintSelect");
  }

  return t("statusHintDefault");
}

function getDraftStatusLabel(
  draftStatus: "idle" | "saving" | "saved" | "error",
  draftUpdatedAt: number | null
): string | null {
  if (draftStatus === "saving") {
    return t("savingDraft");
  }

  if (draftStatus === "error") {
    return t("draftSaveFailed");
  }

  if (draftStatus === "saved") {
    return draftUpdatedAt ? t("draftSavedAt", formatDraftTime(draftUpdatedAt)) : t("draftSaved");
  }

  return null;
}

function getDraftStatusClassName(
  draftStatus: "idle" | "saving" | "saved" | "error"
): string {
  if (draftStatus === "saving") {
    return "statusbar-chip-pending";
  }

  if (draftStatus === "error") {
    return "statusbar-chip-danger";
  }

  if (draftStatus === "saved") {
    return "statusbar-chip-success";
  }

  return "";
}

function formatDraftTime(timestamp: number): string {
  return formatUiDateTime(timestamp, {
    hour: "2-digit",
    minute: "2-digit",
  });
}
