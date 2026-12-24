import { log } from "@/shared/debug";
import {
  getScrollCandidateScore,
  isPrimaryFixedScrollCandidate,
  isScrollableCaptureRect,
  offsetRect,
  type RectLike,
} from "./contentUtils";

export type FrameHostElement = HTMLIFrameElement | HTMLFrameElement;

export interface ScrollTarget {
  kind: "document" | "element";
  ownerWindow: Window;
  ownerDocument: Document;
  element: HTMLElement;
  frameElement: FrameHostElement | null;
  label: string;
}

interface ScrollTargetCandidate {
  target: ScrollTarget;
  score: number;
  rect: RectLike;
}

let cachedScrollTarget: ScrollTarget | null = null;

export function resetScrollTargetCache(): void {
  cachedScrollTarget = null;
}

export function findScrollTarget(): ScrollTarget {
  if (cachedScrollTarget) return cachedScrollTarget;

  const candidates = [...collectScrollCandidates(document, window, null), ...collectFrameScrollCandidates()].sort(
    (left, right) => right.score - left.score,
  );

  const fallbackTarget = createDocumentTarget(document, window, null);
  const bestCandidate = candidates[0];
  cachedScrollTarget = bestCandidate?.target ?? fallbackTarget;

  log.log(
    "Scroll target:",
    bestCandidate
      ? `${bestCandidate.target.label}, score=${Math.round(bestCandidate.score)}, rect=${Math.round(bestCandidate.rect.left)},${Math.round(bestCandidate.rect.top)},${Math.round(bestCandidate.rect.width)}x${Math.round(bestCandidate.rect.height)}`
      : `${fallbackTarget.label} (fallback)`,
  );

  return cachedScrollTarget;
}

export function getDocumentScrollHeight(ownerDocument: Document): number {
  return Math.max(ownerDocument.documentElement.scrollHeight, ownerDocument.body ? ownerDocument.body.scrollHeight : 0);
}

export function getDocumentViewportHeight(ownerWindow: Window, frameElement: FrameHostElement | null): number {
  if (!frameElement) {
    return ownerWindow.innerHeight;
  }

  return Math.max(
    1,
    frameElement.clientHeight || frameElement.getBoundingClientRect().height || ownerWindow.innerHeight,
  );
}

export function getTargetRect(target: ScrollTarget): RectLike {
  if (target.frameElement) {
    const frameRect = toRectLike(target.frameElement.getBoundingClientRect());
    if (target.kind === "document") {
      return frameRect;
    }

    return offsetRect(frameRect, toRectLike(target.element.getBoundingClientRect()));
  }

  if (target.kind === "document") {
    return {
      top: 0,
      left: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    };
  }

  return toRectLike(target.element.getBoundingClientRect());
}

export function getLocalCaptureRect(target: ScrollTarget): RectLike {
  if (target.kind === "document") {
    return {
      top: 0,
      left: 0,
      width: target.ownerWindow.innerWidth,
      height: target.ownerWindow.innerHeight,
    };
  }

  return toRectLike(target.element.getBoundingClientRect());
}

export function getScrollYForTarget(target: ScrollTarget): number {
  if (target.kind === "document") {
    return target.ownerWindow.scrollY;
  }

  return target.element.scrollTop;
}

export function getMaxScrollYForTarget(target: ScrollTarget): number {
  const scrollHeight =
    target.kind === "document" ? getDocumentScrollHeight(target.ownerDocument) : target.element.scrollHeight;
  const clientHeight =
    target.kind === "document"
      ? getDocumentViewportHeight(target.ownerWindow, target.frameElement)
      : target.element.clientHeight;

  return Math.max(0, scrollHeight - clientHeight);
}

export function scrollToTarget(
  target: ScrollTarget,
  y: number,
): {
  actualY: number;
  maxScrollY: number;
} {
  const maxScrollY = getMaxScrollYForTarget(target);
  const clampedY = Math.min(maxScrollY, Math.max(0, y));

  if (target.kind === "document") {
    target.ownerWindow.scrollTo({
      left: target.ownerWindow.scrollX,
      top: clampedY,
      behavior: "instant",
    });
  } else {
    target.element.scrollTo({
      left: target.element.scrollLeft,
      top: clampedY,
      behavior: "instant",
    });
  }

  return {
    actualY: getScrollYForTarget(target),
    maxScrollY,
  };
}

export function toRectLike(rect: DOMRect | { top: number; left: number; width: number; height: number }): RectLike {
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
  };
}

export function getFixedTopOverlayHeight(target: ScrollTarget): number {
  if (target.kind !== "document" || target.frameElement) {
    return 0;
  }

  const viewport = getTopViewport();
  const HTMLElementCtor = target.ownerDocument.defaultView?.HTMLElement ?? HTMLElement;
  let overlayHeight = 0;

  target.ownerDocument.querySelectorAll("*").forEach((node) => {
    if (
      !(node instanceof HTMLElementCtor) ||
      node === target.ownerDocument.documentElement ||
      node === target.ownerDocument.body
    ) {
      return;
    }

    const element = node as HTMLElement;
    const style = target.ownerWindow.getComputedStyle(element);
    if (style.position !== "fixed" && style.position !== "sticky") return;
    if (style.display === "none" || style.visibility === "hidden") return;

    const rect = toRectLike(element.getBoundingClientRect());
    if (rect.width <= 0 || rect.height <= 0) return;
    if (rect.top > 1 || rect.top + rect.height <= 0) return;

    const widthRatio = rect.width / Math.max(1, viewport.width);
    const heightRatio = rect.height / Math.max(1, viewport.height);
    if (widthRatio < 0.25 || heightRatio > 0.45) return;

    overlayHeight = Math.max(overlayHeight, Math.min(viewport.height, rect.top + rect.height));
  });

  return Math.max(0, Math.ceil(overlayHeight));
}

function collectFrameScrollCandidates(): ScrollTargetCandidate[] {
  const frameElements = Array.from(document.querySelectorAll("iframe, frame")) as FrameHostElement[];
  const candidates: ScrollTargetCandidate[] = [];

  frameElements.forEach((frameElement) => {
    try {
      const ownerDocument = frameElement.contentDocument;
      const ownerWindow = frameElement.contentWindow;
      if (!ownerDocument || !ownerWindow) return;

      const frameRect = toRectLike(frameElement.getBoundingClientRect());
      if (!isScrollableCaptureRect(frameRect, getTopViewport())) return;

      candidates.push(...collectScrollCandidates(ownerDocument, ownerWindow, frameElement));
    } catch {
      // Cross-origin or sandboxed frames cannot be inspected; skip them.
    }
  });

  return candidates;
}

function collectScrollCandidates(
  ownerDocument: Document,
  ownerWindow: Window,
  frameElement: FrameHostElement | null,
): ScrollTargetCandidate[] {
  const candidates: ScrollTargetCandidate[] = [];
  const documentElement = ownerDocument.documentElement;
  if (!documentElement) return candidates;
  const HTMLElementCtor = ownerDocument.defaultView?.HTMLElement ?? HTMLElement;

  const documentRect = getTargetRect(createDocumentTarget(ownerDocument, ownerWindow, frameElement));
  const documentScrollHeight = getDocumentScrollHeight(ownerDocument);
  const documentClientHeight = getDocumentViewportHeight(ownerWindow, frameElement);
  const documentScrollableAmount = documentScrollHeight - documentClientHeight;

  if (documentScrollableAmount > 10) {
    candidates.push({
      target: createDocumentTarget(ownerDocument, ownerWindow, frameElement),
      rect: documentRect,
      score: getScrollCandidateScore({
        scrollableAmount: documentScrollableAmount,
        rect: documentRect,
        viewport: getTopViewport(),
        kind: frameElement ? "iframe" : "document",
      }),
    });
  }

  ownerDocument.querySelectorAll("*").forEach((node) => {
    if (!(node instanceof HTMLElementCtor) || node === ownerDocument.documentElement || node === ownerDocument.body) {
      return;
    }
    const element = node as HTMLElement;

    const style = ownerWindow.getComputedStyle(element);
    if (!hasScrollableOverflow(style)) return;
    if (style.display === "none" || style.visibility === "hidden") return;

    const scrollableAmount = element.scrollHeight - element.clientHeight;
    if (scrollableAmount <= 10) return;

    const rect = getTargetRect(createElementTarget(ownerDocument, ownerWindow, frameElement, element));
    if (!isScrollableCaptureRect(rect, getTopViewport())) return;
    if (
      (style.position === "fixed" || style.position === "sticky") &&
      !isPrimaryFixedScrollCandidate(rect, getTopViewport())
    ) {
      return;
    }

    candidates.push({
      target: createElementTarget(ownerDocument, ownerWindow, frameElement, element),
      rect,
      score: getScrollCandidateScore({
        scrollableAmount,
        rect,
        viewport: getTopViewport(),
        kind: frameElement ? "iframe" : "element",
      }),
    });
  });

  return candidates;
}

function createDocumentTarget(
  ownerDocument: Document,
  ownerWindow: Window,
  frameElement: FrameHostElement | null,
): ScrollTarget {
  return {
    kind: "document",
    ownerWindow,
    ownerDocument,
    element: ownerDocument.documentElement,
    frameElement,
    label: frameElement ? getElementLabel(frameElement, "iframe document") : "document",
  };
}

function createElementTarget(
  ownerDocument: Document,
  ownerWindow: Window,
  frameElement: FrameHostElement | null,
  element: HTMLElement,
): ScrollTarget {
  return {
    kind: "element",
    ownerWindow,
    ownerDocument,
    element,
    frameElement,
    label: frameElement
      ? `${getElementLabel(frameElement, "iframe")} > ${getElementLabel(element)}`
      : getElementLabel(element),
  };
}

function getTopViewport(): { width: number; height: number } {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

function getElementLabel(element: Element, prefix?: string): string {
  const id = element.id ? `#${element.id}` : "";
  const className =
    element.className && typeof element.className === "string"
      ? `.${element.className.split(" ").filter(Boolean)[0] ?? ""}`.replace(/\.$/, "")
      : "";
  const base = `${element.tagName.toLowerCase()}${id}${className}`;
  return prefix ? `${prefix}:${base}` : base;
}

function hasScrollableOverflow(style: CSSStyleDeclaration): boolean {
  const scrollValues = new Set(["auto", "scroll", "overlay"]);
  return scrollValues.has(style.overflowY) || scrollValues.has(style.overflow);
}
