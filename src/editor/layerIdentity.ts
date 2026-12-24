import { type AnnotationLayerAttrs, type AnnotationLayerType, type AnnotationNode } from "@/shared/types";
import { cloneLayer } from "./layerAttrs";
import type { LayerAttrsPatch } from "./layerAttrs";
import { translateLayerAttrs } from "./layerGeometry";

const DUPLICATE_OFFSET = 24;

let nextId = 1;

export function syncLayerIdCounter(layers: Array<Pick<AnnotationNode, "id">>): void {
  layers.forEach((layer) => {
    const match = /^node-(\d+)$/.exec(layer.id);
    if (!match) return;
    nextId = Math.max(nextId, Number(match[1]) + 1);
  });
}

export function createLayerSnapshot(
  type: AnnotationLayerType,
  attrs: AnnotationLayerAttrs | LayerAttrsPatch = {},
  options: Partial<Pick<AnnotationNode, "visible" | "locked" | "name">> = {}
): AnnotationNode {
  const id = `node-${nextId++}`;

  return {
    id,
    type,
    name: options.name ?? `${type}-${id}`,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    attrs,
  } as AnnotationNode;
}

export function duplicateLayerSnapshot(layer: AnnotationNode): AnnotationNode {
  syncLayerIdCounter([layer]);
  const base = cloneLayer(layer);
  const duplicate = createLayerSnapshot(base.type, base.attrs, {
    visible: base.visible,
    locked: base.locked,
    name: isDefaultLayerName(base) ? undefined : `${base.name} Copy`,
  });

  return {
    ...duplicate,
    attrs: {
      ...duplicate.attrs,
      ...translateLayerAttrs(duplicate, DUPLICATE_OFFSET, DUPLICATE_OFFSET),
    },
  };
}

export function isDefaultLayerName(layer: Pick<AnnotationNode, "id" | "type" | "name">): boolean {
  return layer.name === `${layer.type}-${layer.id}`;
}
