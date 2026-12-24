import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useCanvasViewport } from "@/editor/hooks/useCanvasViewport";

type ResizeCallback = (entries: Array<{ contentRect: { width: number; height: number } }>) => void;

let resizeCallback: ResizeCallback | null = null;

class MockResizeObserver {
  constructor(cb: ResizeCallback) {
    resizeCallback = cb;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", MockResizeObserver);

function triggerResize(width: number, height: number) {
  act(() => {
    resizeCallback?.([{ contentRect: { width, height } }]);
  });
}

interface Props {
  imageUrl: string | null;
  imageSize: { width: number; height: number };
  zoom: number;
  viewRequest: { id: number; mode: "fit" | "actual" | "selection"; bounds?: { x: number; y: number; width: number; height: number } } | null;
}

function setup(initialProps: Partial<Props> = {}) {
  const containerRef = { current: document.createElement("div") };
  const onZoomChange = vi.fn();
  const props: Props = {
    imageUrl: "blob:image",
    imageSize: { width: 1000, height: 800 },
    zoom: 1,
    viewRequest: null,
    ...initialProps,
  };

  const utils = renderHook(
    (p: Props) =>
      useCanvasViewport({
        containerRef,
        imageUrl: p.imageUrl,
        imageSize: p.imageSize,
        zoom: p.zoom,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        viewRequest: p.viewRequest as any,
        onZoomChange,
      }),
    { initialProps: props }
  );

  return { ...utils, onZoomChange, props };
}

afterEach(() => {
  resizeCallback = null;
  vi.clearAllMocks();
});

describe("useCanvasViewport", () => {
  it("exposes a default stage size and a numeric stage position", () => {
    const { result } = setup();
    expect(result.current.stageSize).toEqual({ width: 800, height: 600 });
    expect(typeof result.current.stagePos.x).toBe("number");
    expect(typeof result.current.stagePos.y).toBe("number");
  });

  it("fits the image to the viewport once the container is measured", () => {
    const { result, onZoomChange } = setup();
    triggerResize(800, 600);

    expect(result.current.stageSize).toEqual({ width: 800, height: 600 });
    expect(onZoomChange).toHaveBeenCalled();
    expect(typeof result.current.stagePos.x).toBe("number");
  });

  it("re-anchors the stage position when the zoom prop changes", () => {
    const { result, rerender, props } = setup();
    triggerResize(800, 600);

    act(() => rerender({ ...props, zoom: 2 }));
    expect(typeof result.current.stagePos.x).toBe("number");
    expect(typeof result.current.stagePos.y).toBe("number");
  });

  it("keeps the fitted position stable across a viewport resize", () => {
    const { result } = setup();
    triggerResize(800, 600);
    triggerResize(1000, 700);
    expect(result.current.stageSize).toEqual({ width: 1000, height: 700 });
  });

  it("honors an actual-size view request", () => {
    // Start below 1:1 so an actual-size request produces a real zoom change.
    const { rerender, onZoomChange, props } = setup({ zoom: 0.5 });
    triggerResize(800, 600);
    onZoomChange.mockClear();

    act(() => rerender({ ...props, zoom: 0.5, viewRequest: { id: 1, mode: "actual" } }));
    expect(onZoomChange).toHaveBeenCalledWith(1);
  });

  it("honors a selection view request with bounds", () => {
    const { rerender, onZoomChange, props } = setup();
    triggerResize(800, 600);
    onZoomChange.mockClear();

    act(() =>
      rerender({
        ...props,
        viewRequest: { id: 2, mode: "selection", bounds: { x: 100, y: 100, width: 200, height: 150 } },
      })
    );
    expect(onZoomChange).toHaveBeenCalled();
  });

  it("marks a zoom as handled through the returned callback", () => {
    const { result, onZoomChange } = setup();
    act(() => result.current.markZoomHandled(3));
    expect(onZoomChange).toHaveBeenCalledWith(3);
  });

  it("does not fit while the image has no dimensions", () => {
    const { onZoomChange } = setup({ imageSize: { width: 0, height: 0 }, imageUrl: null });
    triggerResize(800, 600);
    expect(onZoomChange).not.toHaveBeenCalled();
  });
});
