import type { AnnotationNode } from "@/shared/types";
import { t } from "@/shared/i18n";
import { LayerInspector } from "./LayerInspector";
import { LayerList } from "./LayerList";
import { LayerPanelEmptyState } from "./LayerPanelEmptyState";
import type { LayerAttrsPatch } from "../layerAttrs";
import type { LayerAlignment, LayerDistributionAxis, LayerOrderAction } from "../layerUtils";

interface LayerPanelProps {
  hasImage: boolean;
  layers: AnnotationNode[];
  selectedId: string | null;
  selectedIds: string[];
  hasClipboard: boolean;
  imageBounds: { width: number; height: number };
  onSelect: (id: string | null, options?: { additive?: boolean }) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onUpdateAttrs: (layerId: string, updates: LayerAttrsPatch, description: string) => void;
  onRename: (layerId: string, name: string) => void;
  onCopy: (layerId: string) => void;
  onCopySelection: () => void;
  onCut: (layerId: string) => void;
  onCutSelection: () => void;
  onPaste: () => boolean;
  onDuplicate: (layerId: string) => void;
  onSolo: (layerId: string) => void;
  onShowAll: () => void;
  onAlign: (layerId: string, alignment: LayerAlignment) => void;
  onAlignSelection: (alignment: LayerAlignment) => void;
  onDistributeSelection: (axis: LayerDistributionAxis) => void;
  onReorder: (layerId: string, action: LayerOrderAction) => void;
  onDeleteSelection: () => void;
  onDuplicateSelection: () => void;
  onSetSelectionVisibility: (visible: boolean) => void;
  onSetSelectionLocked: (locked: boolean) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
}

export function LayerPanel({
  hasImage,
  layers,
  selectedId,
  selectedIds,
  hasClipboard,
  imageBounds,
  onSelect,
  onToggleVisibility,
  onToggleLock,
  onRemove,
  onMove,
  onUpdateAttrs,
  onRename,
  onCopy,
  onCopySelection,
  onCut,
  onCutSelection,
  onPaste,
  onDuplicate,
  onSolo,
  onShowAll,
  onAlign,
  onAlignSelection,
  onDistributeSelection,
  onReorder,
  onDeleteSelection,
  onDuplicateSelection,
  onSetSelectionVisibility,
  onSetSelectionLocked,
  onSelectAll,
  onClearSelection,
}: LayerPanelProps) {
  const selectedLayer = layers.find((layer) => layer.id === selectedId) ?? null;
  const selectedIdSet = new Set(selectedIds);
  const selectedLayers = layers.filter((layer) => selectedIdSet.has(layer.id));
  const visibleLayers = layers.filter((layer) => layer.visible);
  const visibleCount = visibleLayers.length;
  const allVisibleLayersSelected = visibleCount > 0 && visibleLayers.every((layer) => selectedIdSet.has(layer.id));
  const hiddenCount = layers.length - visibleCount;
  const canSoloSelection = Boolean(selectedLayer) && visibleCount > 1;
  const canShowAll = hiddenCount > 0;

  if (!hasImage) {
    return (
      <div className="layer-panel">
        <div className="layer-panel-header">
          <div>
            <div className="layer-panel-title">{t("layers")}</div>
            <div className="layer-panel-subtitle">{t("layerPanelLockedSubtitle")}</div>
          </div>
          <div className="layer-panel-header-actions">
            <button type="button" className="layer-panel-header-btn" onClick={onSelectAll} disabled>
              {t("selectAll")}
            </button>
            <button type="button" className="layer-panel-header-btn" onClick={onClearSelection} disabled>
              {t("clear")}
            </button>
            <div className="layer-panel-count">0</div>
          </div>
        </div>
        <LayerPanelEmptyState title={t("noCaptureLoaded")} copy={t("layerPanelNoCaptureCopy")} />
      </div>
    );
  }

  return (
    <div className="layer-panel">
      <div className="layer-panel-header">
        <div>
          <div className="layer-panel-title">{t("layers")}</div>
          <div className="layer-panel-subtitle">{t("layerPanelSubtitle")}</div>
        </div>
        <div className="layer-panel-header-actions">
          <button
            type="button"
            className="layer-panel-header-btn"
            onClick={allVisibleLayersSelected ? onClearSelection : onSelectAll}
            disabled={layers.length === 0}
          >
            {allVisibleLayersSelected ? t("deselectAll") : t("selectAll")}
          </button>
          <button
            type="button"
            className="layer-panel-header-btn"
            onClick={onClearSelection}
            disabled={selectedIds.length === 0}
          >
            {t("clear")}
          </button>
          <div className="layer-panel-count">{layers.length}</div>
        </div>
      </div>
      {selectedLayers.length > 0 ? (
        <LayerInspector
          hasImage={hasImage}
          layer={selectedLayer}
          selectedLayers={selectedLayers}
          hasClipboard={hasClipboard}
          imageBounds={imageBounds}
          onChangeAttrs={onUpdateAttrs}
          onRename={onRename}
          onCopy={onCopy}
          onCopySelection={onCopySelection}
          onCut={onCut}
          onCutSelection={onCutSelection}
          onPaste={onPaste}
          onDuplicate={onDuplicate}
          onDelete={onRemove}
          onToggleVisibility={onToggleVisibility}
          onToggleLock={onToggleLock}
          canSoloSelection={canSoloSelection}
          canShowAll={canShowAll}
          onSolo={onSolo}
          onShowAll={onShowAll}
          onAlign={onAlign}
          onAlignSelection={onAlignSelection}
          onDistributeSelection={onDistributeSelection}
          onReorder={onReorder}
          onDeleteSelection={onDeleteSelection}
          onDuplicateSelection={onDuplicateSelection}
          onSetSelectionVisibility={onSetSelectionVisibility}
          onSetSelectionLocked={onSetSelectionLocked}
        />
      ) : layers.length > 0 ? (
        <div className="layer-panel-selection-hint">{t("inspectorPickLayerCopy")}</div>
      ) : null}
      {layers.length === 0 ? (
        <LayerPanelEmptyState title={t("noLayersYet")} copy={t("layerPanelNoLayersCopy")} />
      ) : (
        <LayerList
          layers={layers}
          selectedId={selectedId}
          selectedIds={selectedIds}
          onSelect={onSelect}
          onMove={onMove}
          onToggleVisibility={onToggleVisibility}
          onToggleLock={onToggleLock}
          onRemove={onRemove}
        />
      )}
    </div>
  );
}
