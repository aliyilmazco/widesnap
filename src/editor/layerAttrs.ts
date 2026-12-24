import type {
  AnnotationLayerAttrs,
  AnnotationNode,
  ArrowLayerAttrs,
  BlurLayerAttrs,
  EllipseLayerAttrs,
  FreehandLayerAttrs,
  HighlightLayerAttrs,
  MeasureLayerAttrs,
  NumberLabelLayerAttrs,
  RectangleLayerAttrs,
  TextLayerAttrs,
} from "@/shared/types";

type CombinedLayerAttrs = FreehandLayerAttrs &
  ArrowLayerAttrs &
  RectangleLayerAttrs &
  EllipseLayerAttrs &
  TextLayerAttrs &
  HighlightLayerAttrs &
  BlurLayerAttrs &
  NumberLabelLayerAttrs &
  MeasureLayerAttrs;

export type LayerAttrsPatch = Partial<CombinedLayerAttrs> & Record<string, unknown>;

export function getNumberAttr(value: unknown): number | null;
export function getNumberAttr(value: unknown, fallback: number): number;
export function getNumberAttr(value: unknown, fallback?: number): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return fallback ?? null;
}

export function getStringAttr(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

export function cloneLayerAttrValue<T>(value: T): T {
  if (Array.isArray(value)) return [...value] as T;
  if (value && typeof value === "object") return { ...(value as Record<string, unknown>) } as T;
  return value;
}

export function cloneLayerAttrs<A extends AnnotationLayerAttrs>(attrs: A): A {
  return Object.fromEntries(Object.entries(attrs).map(([key, value]) => [key, cloneLayerAttrValue(value)])) as A;
}

export function cloneLayer(layer: AnnotationNode): AnnotationNode {
  return {
    ...layer,
    attrs: cloneLayerAttrs(layer.attrs),
  } as AnnotationNode;
}

export function cloneLayers(layers: AnnotationNode[]): AnnotationNode[] {
  return layers.map(cloneLayer);
}

export function mergeLayerAttrs<A extends AnnotationLayerAttrs>(attrs: A, patch: LayerAttrsPatch): A {
  return {
    ...attrs,
    ...patch,
  } as A;
}

export function getPreviousLayerAttrs(layer: AnnotationNode, patch: LayerAttrsPatch): LayerAttrsPatch {
  const attrs = layer.attrs as Record<keyof LayerAttrsPatch, unknown>;

  return Object.fromEntries(
    Object.keys(patch).map((key) => [key, cloneLayerAttrValue(attrs[key as keyof LayerAttrsPatch])]),
  ) as LayerAttrsPatch;
}
