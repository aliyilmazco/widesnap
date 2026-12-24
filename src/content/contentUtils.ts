export interface ScrollPosition {
  x: number;
  y: number;
}

export interface RectLike {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface ViewportLike {
  width: number;
  height: number;
}

export interface ScrollCandidateScoreInput {
  scrollableAmount: number;
  rect: RectLike;
  viewport: ViewportLike;
  kind?: "document" | "element" | "iframe";
}

export function getRestoreWindowScroll(position: ScrollPosition): ScrollPosition {
  return {
    x: position.x,
    y: position.y,
  };
}

export function offsetRect(base: RectLike, inner: RectLike): RectLike {
  return {
    top: base.top + inner.top,
    left: base.left + inner.left,
    width: inner.width,
    height: inner.height,
  };
}

export function rectContainsPoint(rect: RectLike, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height;
}

export function rectsIntersect(a: RectLike, b: RectLike): boolean {
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

export function isScrollableCaptureRect(rect: RectLike, viewport: ViewportLike): boolean {
  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }

  const minWidth = Math.max(280, viewport.width * 0.28);
  const minHeight = Math.max(180, viewport.height * 0.32);
  const intersectsViewport =
    rect.left < viewport.width &&
    rect.left + rect.width > 0 &&
    rect.top < viewport.height &&
    rect.top + rect.height > 0;

  return intersectsViewport && rect.width >= minWidth && rect.height >= minHeight;
}

export function isPrimaryFixedScrollCandidate(rect: RectLike, viewport: ViewportLike): boolean {
  if (!isScrollableCaptureRect(rect, viewport)) {
    return false;
  }

  const widthRatio = rect.width / Math.max(1, viewport.width);
  const heightRatio = rect.height / Math.max(1, viewport.height);
  const centerX = viewport.width / 2;
  const centerY = viewport.height / 2;

  return (
    widthRatio >= 0.72 &&
    heightRatio >= 0.7 &&
    rectContainsPoint(rect, centerX, centerY)
  );
}

export function getScrollCandidateScore({
  scrollableAmount,
  rect,
  viewport,
  kind = "element",
}: ScrollCandidateScoreInput): number {
  const viewportArea = Math.max(1, viewport.width * viewport.height);
  const rectArea = Math.max(1, rect.width * rect.height);
  const areaRatio = Math.min(1.25, rectArea / viewportArea);
  const widthRatio = Math.min(1.1, rect.width / Math.max(1, viewport.width));
  const heightRatio = Math.min(1.1, rect.height / Math.max(1, viewport.height));

  const viewportCenterX = viewport.width / 2;
  const viewportCenterY = viewport.height / 2;
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const distance = Math.hypot(centerX - viewportCenterX, centerY - viewportCenterY);
  const maxDistance = Math.hypot(viewport.width / 2, viewport.height / 2) || 1;
  const centerScore = rectContainsPoint(rect, viewportCenterX, viewportCenterY)
    ? 1
    : Math.max(0, 1 - distance / maxDistance);

  const kindBoost = kind === "document" ? 220 : kind === "iframe" ? 120 : 0;

  return (
    scrollableAmount * 2.2 +
    areaRatio * 900 +
    widthRatio * 160 +
    heightRatio * 240 +
    centerScore * 360 +
    kindBoost
  );
}
