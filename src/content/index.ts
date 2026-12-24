import type { PageInfo } from "@/shared/types";
import {
  cancelRegionSelector,
  isRegionSelectorActive,
  startRegionSelector,
} from "./region-selector";
import { removeCountdown, startCountdown } from "./countdown";
import { createCaptureLease } from "./captureLease";
import { createContentMessageHandler } from "./contentMessageHandler";
import { createFixedElementsController } from "./fixedElements";
import { getRestoreWindowScroll } from "./contentUtils";
import {
  findScrollTarget,
  getDocumentScrollHeight,
  getDocumentViewportHeight,
  getFixedTopOverlayHeight,
  getLocalCaptureRect,
  getScrollYForTarget,
  getTargetRect,
  resetScrollTargetCache,
  scrollToTarget,
  toRectLike,
} from "./scrollTarget";

const CONTENT_RUNTIME_KEY = "__widesnapContentRuntimeV1__";

function getScrollInfo(): PageInfo {
  // Force layout recalculation
  void document.documentElement.offsetHeight;

  const target = findScrollTarget();
  const isInnerScroll = target.kind === "element" || target.frameElement !== null;
  const scrollHeight =
    target.kind === "document" ? getDocumentScrollHeight(target.ownerDocument) : target.element.scrollHeight;
  const scrollWidth =
    target.kind === "document"
      ? Math.max(target.element.scrollWidth, target.ownerDocument.documentElement.clientWidth)
      : target.element.scrollWidth;
  const clientHeight =
    target.kind === "document"
      ? getDocumentViewportHeight(target.ownerWindow, target.frameElement)
      : target.element.clientHeight;

  // Get container's bounding rect for inner scroll cropping
  let containerRect: { top: number; left: number; width: number; height: number } | undefined;
  if (isInnerScroll) {
    const rect = getTargetRect(target);
    containerRect = {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    };
  }

  return {
    scrollWidth: Math.max(scrollWidth, document.documentElement.clientWidth),
    scrollHeight,
    clientWidth: document.documentElement.clientWidth,
    clientHeight,
    devicePixelRatio: window.devicePixelRatio,
    usesInnerScroll: isInnerScroll,
    containerRect,
    fixedTopOverlayHeight: getFixedTopOverlayHeight(target),
  };
}

function scrollTo(y: number): { actualY: number; maxScrollY: number } {
  return scrollToTarget(findScrollTarget(), y);
}

interface InstalledContentRuntime {
  dispose: () => void;
  documentToken: string;
}

const contentGlobal = globalThis as typeof globalThis & {
  [CONTENT_RUNTIME_KEY]?: InstalledContentRuntime;
};

if (!contentGlobal[CONTENT_RUNTIME_KEY]) {
  const fixedElements = createFixedElementsController({
    findScrollTarget,
    getTargetRect,
    getLocalCaptureRect,
    toRectLike,
  });
  const captureLease = createCaptureLease({
    getScrollY: () => getScrollYForTarget(findScrollTarget()),
    getWindowScroll: () => ({ x: window.scrollX, y: window.scrollY }),
    restoreFixedElements: fixedElements.forceRestoreFixedElements,
    restoreWindowScroll: getRestoreWindowScroll,
    scrollTo,
    windowScrollTo: (x, y) => window.scrollTo(x, y),
  });
  const documentToken =
    globalThis.crypto?.randomUUID?.() ??
    `document-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const listener = createContentMessageHandler({
    cancelRegionSelector,
    captureLease,
    documentToken,
    fixedElements,
    getFixedTopOverlayHeight: () =>
      getFixedTopOverlayHeight(findScrollTarget()),
    getScrollInfo,
    isRegionSelectorActive,
    resetScrollTargetCache,
    scrollTo,
    removeCountdown,
    startCountdown,
    startRegionSelector,
  });

  chrome.runtime.onMessage.addListener(listener);
  contentGlobal[CONTENT_RUNTIME_KEY] = {
    dispose: () => {
      captureLease.forceRestore();
      removeCountdown();
    },
    documentToken,
  };
}
