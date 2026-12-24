export const DEFAULT_NUMBER_LABEL_RADIUS = 16;
export const MIN_NUMBER_LABEL_RADIUS = 8;
export const MAX_NUMBER_LABEL_RADIUS = 80;

const NUMBER_LABEL_FONT_SCALE = 1.2;
const NUMBER_LABEL_GLYPH_WIDTH_SCALE = 0.62;

export interface NumberLabelMetrics {
  text: string;
  baseRadius: number;
  effectiveRadius: number;
  diameter: number;
  fontSize: number;
}

export function getNumberLabelMetrics(number: unknown, radius: unknown): NumberLabelMetrics {
  const text = typeof number === "number" && Number.isFinite(number) ? String(number) : "1";
  const normalizedRadius =
    typeof radius === "number" && Number.isFinite(radius) && radius > 0 ? radius : DEFAULT_NUMBER_LABEL_RADIUS;
  const baseRadius = Math.min(MAX_NUMBER_LABEL_RADIUS, Math.max(MIN_NUMBER_LABEL_RADIUS, normalizedRadius));
  const fontSize = baseRadius * NUMBER_LABEL_FONT_SCALE;
  const contentWidth = text.length * fontSize * NUMBER_LABEL_GLYPH_WIDTH_SCALE;
  const diameter = Math.max(baseRadius * 2, contentWidth + baseRadius);

  return {
    text,
    baseRadius,
    effectiveRadius: diameter / 2,
    diameter,
    fontSize,
  };
}
