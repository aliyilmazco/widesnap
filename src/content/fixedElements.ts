import { rectsIntersect, type RectLike } from "./contentUtils";
import type { ScrollTarget } from "./scrollTarget";

interface FixedElementsControllerDeps {
  findScrollTarget: () => ScrollTarget;
  getTargetRect: (target: ScrollTarget) => RectLike;
  getLocalCaptureRect: (target: ScrollTarget) => RectLike;
  toRectLike: (rect: DOMRect | { top: number; left: number; width: number; height: number }) => RectLike;
}

export function createFixedElementsController({
  findScrollTarget,
  getTargetRect,
  getLocalCaptureRect,
  toRectLike,
}: FixedElementsControllerDeps) {
  let hiddenElements: { element: HTMLElement; originalVisibility: string }[] = [];
  let owner: string | null = null;

  function hideFixedElements(attemptId: string): boolean {
    if (!attemptId || (owner !== null && owner !== attemptId)) return false;
    if (owner === attemptId) return true;

    owner = attemptId;
    hiddenElements = [];
    const target = findScrollTarget();
    const skipElements = new Set<HTMLElement>(
      [target.kind === "element" ? target.element : null, target.frameElement].filter(
        (element): element is HTMLElement => Boolean(element)
      )
    );
    const topLevelCaptureRect = target.kind === "document" && !target.frameElement
      ? null
      : getTargetRect(target);
    const hiddenSet = new Set<HTMLElement>();

    const hideInDocument = (
      ownerDocument: Document,
      ownerWindow: Window,
      captureRect: RectLike | null
    ) => {
      const HTMLElementCtor = ownerDocument.defaultView?.HTMLElement ?? HTMLElement;

      ownerDocument.querySelectorAll("*").forEach((node) => {
        if (!(node instanceof HTMLElementCtor)) return;
        const element = node as HTMLElement;
        const style = ownerWindow.getComputedStyle(element);

        if (style.position !== "fixed" && style.position !== "sticky") return;
        if (style.display === "none" || style.visibility === "hidden") return;
        if (skipElements.has(element)) return;

        if (captureRect) {
          const rect = toRectLike(element.getBoundingClientRect());
          if (!rectsIntersect(rect, captureRect)) {
            return;
          }
        }

        if (hiddenSet.has(element)) return;
        hiddenSet.add(element);
        hiddenElements.push({
          element,
          originalVisibility: element.style.visibility,
        });
        element.style.visibility = "hidden";
      });
    };

    hideInDocument(document, window, topLevelCaptureRect);

    if (target.ownerDocument !== document) {
      hideInDocument(target.ownerDocument, target.ownerWindow, getLocalCaptureRect(target));
    }

    return true;
  }

  function forceRestoreFixedElements(): void {
    hiddenElements.forEach(({ element, originalVisibility }) => {
      element.style.visibility = originalVisibility;
    });
    hiddenElements = [];
    owner = null;
  }

  function restoreFixedElements(attemptId: string): boolean {
    if (owner !== attemptId) return false;
    forceRestoreFixedElements();
    return true;
  }

  return {
    forceRestoreFixedElements,
    getOwner: () => owner,
    hideFixedElements,
    restoreFixedElements,
  };
}
