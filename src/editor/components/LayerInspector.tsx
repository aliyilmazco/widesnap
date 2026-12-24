import type { AnnotationNode } from "@/shared/types";
import { t } from "@/shared/i18n";
import type { LayerAttrsPatch } from "../layerAttrs";
import type { LayerAlignment, LayerDistributionAxis, LayerOrderAction } from "../layerUtils";
import { LayerInspectorForm } from "./LayerInspectorForm";
import { formatLayerTypeLabel } from "../layerDisplay";
// Types kept in interface for LayerPanel compatibility

interface LayerInspectorProps {
  hasImage: boolean;
  layer: AnnotationNode | null;
  selectedLayers: AnnotationNode[];
  hasClipboard: boolean;
  imageBounds: { width: number; height: number };
  onChangeAttrs: (layerId: string, updates: LayerAttrsPatch, description: string) => void;
  onRename: (layerId: string, name: string) => void;
  onCopy: (layerId: string) => void;
  onCopySelection: () => void;
  onCut: (layerId: string) => void;
  onCutSelection: () => void;
  onPaste: () => boolean;
  onDuplicate: (layerId: string) => void;
  onDelete: (layerId: string) => void;
  onToggleVisibility: (layerId: string) => void;
  onToggleLock: (layerId: string) => void;
  canSoloSelection: boolean;
  canShowAll: boolean;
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
}

export function LayerInspector(props: LayerInspectorProps) {
  const {
    hasImage,
    layer,
    selectedLayers,
    onChangeAttrs,
    onRename,
    onDuplicate,
    onDelete,
    onDeleteSelection,
    onDuplicateSelection,
  } = props;
  if (!hasImage) {
    return (
      <div className="layer-inspector empty">
        <div className="layer-inspector-head">
          <div>
            <div className="layer-inspector-title">{t("inspector")}</div>
            <div className="layer-inspector-subtitle">{t("inspectorEmptySubtitle")}</div>
          </div>
        </div>
        <div className="layer-inspector-empty-copy">
          {t("inspectorEmptyCopy")}
        </div>
      </div>
    );
  }

  const isMultiSelection = selectedLayers.length > 1;

  if (isMultiSelection) {
    const visibleCount = selectedLayers.filter((entry) => entry.visible).length;
    const lockedCount = selectedLayers.filter((entry) => entry.locked).length;

    return (
      <div className="layer-inspector">
        <div className="layer-inspector-head">
          <div>
            <div className="layer-inspector-title">{t("inspector")}</div>
            <div className="layer-inspector-subtitle">{t("layersSelected", String(selectedLayers.length))}</div>
          </div>
          <div className="layer-inspector-actions-inline">
            <button type="button" className="layer-inspector-inline-btn" onClick={onDuplicateSelection} title={t("duplicateSelection")}>
              {t("duplicateShort")}
            </button>
            <button type="button" className="layer-inspector-inline-btn danger" onClick={onDeleteSelection} title={t("deleteSelection")}>
              {t("deleteShort")}
            </button>
          </div>
        </div>

        <div className="layer-inspector-summary">
          <span className="layer-inspector-summary-chip strong">{t("layersSelected", String(selectedLayers.length))}</span>
          <span className="layer-inspector-summary-chip">{t("visibleCount", String(visibleCount))}</span>
          <span className="layer-inspector-summary-chip">{t("lockedCount", String(lockedCount))}</span>
        </div>
      </div>
    );
  }

  if (!layer) {
    return (
      <div className="layer-inspector empty">
        <div className="layer-inspector-head">
          <div>
            <div className="layer-inspector-title">{t("inspector")}</div>
            <div className="layer-inspector-subtitle">{t("inspectorPickLayerSubtitle")}</div>
          </div>
        </div>
        <div className="layer-inspector-empty-copy">
          {t("inspectorPickLayerCopy")}
        </div>
      </div>
    );
  }

  const layerLabel = formatLayerTypeLabel(layer.type);

  return (
    <div className="layer-inspector">
      <div className="layer-inspector-head">
        <div>
          <div className="layer-inspector-title">{t("inspector")}</div>
          <div className="layer-inspector-subtitle">{t("layerSettings", layerLabel)}</div>
        </div>
        <div className="layer-inspector-actions-inline">
          <button type="button" className="layer-inspector-inline-btn" onClick={() => onDuplicate(layer.id)} title={t("duplicate")}>
            {t("duplicateShort")}
          </button>
          <button type="button" className="layer-inspector-inline-btn danger" onClick={() => onDelete(layer.id)} title={t("delete")}>
            {t("deleteShort")}
          </button>
        </div>
      </div>

      <LayerInspectorForm
        layer={layer}
        layerLabel={layerLabel}
        onChangeAttrs={onChangeAttrs}
        onRename={onRename}
      />
    </div>
  );
}
