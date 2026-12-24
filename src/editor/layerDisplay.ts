import { ToolType, type AnnotationNode } from "@/shared/types";
import { t } from "@/shared/i18n";
import { isDefaultLayerName } from "./layerUtils";

const ELLIPSIS = "\u2026";

export function getLayerBadge(layer: AnnotationNode): string {
  switch (layer.type) {
    case ToolType.Freehand:
      return "DR";
    case ToolType.NumberLabel:
      return "NO";
    case ToolType.Highlight:
      return "HI";
    default:
      return layer.type.slice(0, 2).toUpperCase();
  }
}

export function getLayerTitle(layer: AnnotationNode, order: number): string {
  if (!isDefaultLayerName(layer)) {
    return truncateLayerLabel(layer.name.trim(), 30);
  }

  switch (layer.type) {
    case ToolType.Text: {
      const text = String(layer.attrs.text ?? t("layerFallbackText")).trim();
      return truncateLayerLabel(text, 24);
    }
    case ToolType.NumberLabel:
      return t("layerTitleMarker", String(layer.attrs.number ?? order));
    case ToolType.Measure:
      return t("layerTitleMeasurement", String(order));
    case ToolType.Freehand:
      return t("layerTitleFreehand", String(order));
    case ToolType.Highlight:
      return t("layerTitleHighlight", String(order));
    default:
      return t("layerTitleGeneric", [getLayerTypeLabel(layer.type), String(order)]);
  }
}

export function getLayerMeta(layer: AnnotationNode): string {
  return [
    layer.visible ? t("layerStateVisible") : t("layerStateHidden"),
    layer.locked ? t("layerStateLocked") : t("layerStateEditable"),
  ].join(" · ");
}

export function getLayerTypeLabel(type: ToolType): string {
  switch (type) {
    case ToolType.Freehand:
      return t("layerTypeFreehand");
    case ToolType.NumberLabel:
      return t("layerTypeNumberLabel");
    case ToolType.Highlight:
      return t("layerTypeHighlight");
    case ToolType.Measure:
      return t("layerTypeMeasure");
    case ToolType.Rectangle:
      return t("layerTypeRectangle");
    case ToolType.Ellipse:
      return t("layerTypeEllipse");
    case ToolType.Text:
      return t("layerTypeText");
    case ToolType.Blur:
      return t("layerTypeBlur");
    case ToolType.Spotlight:
      return t("layerTypeSpotlight");
    case ToolType.Magnifier:
      return t("layerTypeMagnifier");
    case ToolType.Stamp:
      return t("layerTypeStamp");
    case ToolType.Arrow:
      return t("layerTypeArrow");
    case ToolType.Crop:
    case ToolType.Select:
      return type.replace(/-/g, " ");
  }
}

export function formatLayerTypeLabel(value: string): string {
  return value.replace(/-/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function truncateLayerLabel(value: string, maxLength: number): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}${ELLIPSIS}` : value;
}
