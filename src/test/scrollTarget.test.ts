import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  findScrollTarget,
  getFixedTopOverlayHeight,
  getLocalCaptureRect,
  getMaxScrollYForTarget,
  getScrollYForTarget,
  getTargetRect,
  resetScrollTargetCache,
  scrollToTarget,
  toRectLike,
  type ScrollTarget,
} from "@/content/scrollTarget";

function setViewport(width: number, height: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}

function setElementMetrics(
  element: HTMLElement,
  {
    rect,
    scrollHeight = rect.height,
    clientHeight = rect.height,
  }: {
    rect: { top: number; left: number; width: number; height: number };
    scrollHeight?: number;
    clientHeight?: number;
  },
): void {
  Object.defineProperties(element, {
    scrollHeight: { configurable: true, value: scrollHeight },
    clientHeight: { configurable: true, value: clientHeight },
  });
  element.getBoundingClientRect = vi.fn(
    () =>
      ({
        ...rect,
        x: rect.left,
        y: rect.top,
        right: rect.left + rect.width,
        bottom: rect.top + rect.height,
        toJSON: () => rect,
      }) as DOMRect,
  );
}

describe("scrollTarget", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    resetScrollTargetCache();
    setViewport(1200, 800);
    Object.defineProperties(document.documentElement, {
      scrollHeight: { configurable: true, value: 800 },
      clientHeight: { configurable: true, value: 800 },
    });
  });

  it("selects a large scrollable element and caches it until reset", () => {
    const app = document.createElement("main");
    app.id = "app";
    app.className = "workspace";
    app.style.overflowY = "auto";
    app.scrollTop = 180;
    setElementMetrics(app, {
      rect: { top: 0, left: 0, width: 1200, height: 760 },
      scrollHeight: 2400,
      clientHeight: 760,
    });
    document.body.appendChild(app);

    const target = findScrollTarget();

    expect(target.kind).toBe("element");
    expect(target.element).toBe(app);
    expect(target.label).toBe("main#app.workspace");
    expect(getScrollYForTarget(target)).toBe(180);
    expect(getMaxScrollYForTarget(target)).toBe(1640);

    app.remove();
    expect(findScrollTarget()).toBe(target);

    resetScrollTargetCache();
    expect(findScrollTarget().kind).toBe("document");
  });

  it("scrolls the document instantly and reports the measured clamped position", () => {
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: 2400,
    });
    const target: ScrollTarget = {
      kind: "document",
      ownerWindow: window,
      ownerDocument: document,
      element: document.documentElement,
      frameElement: null,
      label: "document",
    };

    const result = scrollToTarget(target, 9999);

    expect(window.scrollTo).toHaveBeenLastCalledWith({
      left: 0,
      top: 1600,
      behavior: "instant",
    });
    expect(result).toEqual({ actualY: 1600, maxScrollY: 1600 });
  });

  it("scrolls an element instantly and reports its measured position", () => {
    const app = document.createElement("main");
    app.scrollLeft = 24;
    setElementMetrics(app, {
      rect: { top: 0, left: 0, width: 1200, height: 760 },
      scrollHeight: 2400,
      clientHeight: 760,
    });
    const scrollTo = vi.fn((options: ScrollToOptions) => {
      app.scrollLeft = Number(options.left ?? app.scrollLeft);
      app.scrollTop = Number(options.top ?? app.scrollTop);
    });
    Object.defineProperty(app, "scrollTo", { configurable: true, value: scrollTo });
    const target: ScrollTarget = {
      kind: "element",
      ownerWindow: window,
      ownerDocument: document,
      element: app,
      frameElement: null,
      label: "main",
    };

    const result = scrollToTarget(target, 900);

    expect(scrollTo).toHaveBeenCalledWith({
      left: 24,
      top: 900,
      behavior: "instant",
    });
    expect(result).toEqual({ actualY: 900, maxScrollY: 1640 });
  });

  it("reports fixed top overlay height only for real top-spanning overlays", () => {
    const header = document.createElement("header");
    header.style.position = "fixed";
    header.style.display = "block";
    header.style.visibility = "visible";
    setElementMetrics(header, {
      rect: { top: 0, left: 0, width: 1200, height: 72 },
    });

    const sidebar = document.createElement("aside");
    sidebar.style.position = "fixed";
    sidebar.style.display = "block";
    sidebar.style.visibility = "visible";
    setElementMetrics(sidebar, {
      rect: { top: 0, left: 0, width: 120, height: 760 },
    });

    document.body.append(header, sidebar);

    const target: ScrollTarget = {
      kind: "document",
      ownerWindow: window,
      ownerDocument: document,
      element: document.documentElement,
      frameElement: null,
      label: "document",
    };

    expect(getFixedTopOverlayHeight(target)).toBe(72);
  });

  it("offsets frame-contained element rects into top-level viewport coordinates", () => {
    const frame = document.createElement("iframe");
    const inner = document.createElement("div");
    setElementMetrics(frame, {
      rect: { top: 100, left: 200, width: 700, height: 500 },
    });
    setElementMetrics(inner, {
      rect: { top: 30, left: 40, width: 500, height: 360 },
      scrollHeight: 1200,
      clientHeight: 360,
    });

    const target: ScrollTarget = {
      kind: "element",
      ownerWindow: window,
      ownerDocument: document,
      element: inner,
      frameElement: frame,
      label: "iframe > div",
    };

    expect(getTargetRect(target)).toEqual({ top: 130, left: 240, width: 500, height: 360 });
    expect(getLocalCaptureRect(target)).toEqual({ top: 30, left: 40, width: 500, height: 360 });
    expect(toRectLike(frame.getBoundingClientRect())).toEqual({ top: 100, left: 200, width: 700, height: 500 });
  });
});
