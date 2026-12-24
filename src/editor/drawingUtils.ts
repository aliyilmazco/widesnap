export interface CanvasPoint {
  x: number;
  y: number;
}

export function getConstrainedLineEndpoint(start: CanvasPoint, end: CanvasPoint): CanvasPoint {
  const dx = end.x - start.x;
  const dy = end.y - start.y;

  if (dx === 0 && dy === 0) {
    return end;
  }

  const angleStep = Math.PI / 4;
  const angle = Math.atan2(dy, dx);
  const snappedAngle = Math.round(angle / angleStep) * angleStep;
  const length = Math.sqrt(dx * dx + dy * dy);

  return {
    x: start.x + Math.cos(snappedAngle) * length,
    y: start.y + Math.sin(snappedAngle) * length,
  };
}

export function getConstrainedRectSize(start: CanvasPoint, end: CanvasPoint): { width: number; height: number } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const size = Math.max(Math.abs(dx), Math.abs(dy));

  return {
    width: size * (dx < 0 ? -1 : 1),
    height: size * (dy < 0 ? -1 : 1),
  };
}

export function getConstrainedRadius(start: CanvasPoint, end: CanvasPoint): number {
  return Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
}

export interface StampGlyphInfo {
  symbol: string;
  defaultColor: string;
}

export const STAMP_GLYPHS: Record<string, StampGlyphInfo> = {
  check: { symbol: "✓", defaultColor: "#10B981" },
  cross: { symbol: "✕", defaultColor: "#EF4444" },
  warning: { symbol: "!", defaultColor: "#F59E0B" },
  question: { symbol: "?", defaultColor: "#3B82F6" },
  star: { symbol: "★", defaultColor: "#FBBF24" },
  thumbUp: { symbol: "👍", defaultColor: "#3B82F6" },
  heart: { symbol: "❤️", defaultColor: "#EC4899" },
};
