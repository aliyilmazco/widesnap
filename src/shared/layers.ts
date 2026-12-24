import type { AnnotationNode } from "./types";

export function getNextLabelNumber(layers: AnnotationNode[]): number {
  const numbers = layers
    .filter((layer) => layer.type === "number-label")
    .map((layer) => layer.attrs.number)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  return numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
}
