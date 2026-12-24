import { createRef, forwardRef, useImperativeHandle, type ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Konva from "konva";
import { Canvas } from "@/editor/Canvas";
import { ToolType, type AnnotationNode } from "@/shared/types";

// Capture the handlers Canvas wires onto <Stage> plus a mutable pointer so we
// can drive the pointer/wheel logic with hand-built Konva event objects.
const konva = vi.hoisted(() => ({
  handlers: {} as Record<string, ((e: unknown) => void) | undefined>,
  pointer: { x: 120, y: 90 } as { x: number; y: number } | null,
  transformerProps: null as Record<string, unknown> | null,
  setPointerCapture: vi.fn(),
  releasePointerCapture: vi.fn(),
}));

vi.mock("react-konva", () => {
  const MockNode = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const MockTransformer = (props: Record<string, unknown>) => {
    konva.transformerProps = props;
    return <div>{props.children as ReactNode}</div>;
  };
  const MockStage = forwardRef<unknown, Record<string, unknown>>(function MockStage(props, ref) {
    konva.handlers.onWheel = props.onWheel as (e: unknown) => void;
    konva.handlers.onPointerDown = props.onPointerDown as (e: unknown) => void;
    konva.handlers.onPointerMove = props.onPointerMove as (e: unknown) => void;
    konva.handlers.onPointerUp = props.onPointerUp as (e: unknown) => void;
    konva.handlers.onPointerCancel = props.onPointerCancel as (e: unknown) => void;
    useImperativeHandle(
      ref,
      () => ({
        getPointerPosition: () => konva.pointer,
        findOne: (selector: string) => ({ id: selector }),
        container: () => ({}),
        getContent: () => ({
          setPointerCapture: konva.setPointerCapture,
          releasePointerCapture: konva.releasePointerCapture,
        }),
      }),
      []
    );
    return <div>{props.children as ReactNode}</div>;
  });
  return {
    Stage: MockStage,
    Layer: MockNode,
    Image: MockNode,
    Line: MockNode,
    Arrow: MockNode,
    Rect: MockNode,
    Ellipse: MockNode,
    Text: MockNode,
    Circle: MockNode,
    Group: MockNode,
    Transformer: MockTransformer,
  };
});

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

class MockImage {
  width = 0;
  height = 0;
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  set src(value: string) {
    window.setTimeout(() => {
      if (value.includes("good")) {
        this.width = 1280;
        this.height = 720;
        this.onload?.();
      } else {
        this.onerror?.();
      }
    }, 0);
  }
}

const EMPTY_TITLE = "No capture loaded yet";

function baseProps(overrides: Record<string, unknown> = {}) {
  return {
    imageUrl: "good-image",
    emptyStateKicker: "No capture loaded",
    emptyStateTitle: EMPTY_TITLE,
    emptyStateCopy: "Load a capture to begin.",
    activeTool: ToolType.Select,
    toolSettings: {
      strokeColor: "#ff0000",
      fillColor: "transparent",
      strokeWidth: 3,
      fontSize: 20,
      opacity: 1,
      highlightOpacity: 0.28,
      blurIntensity: 10,
      markerRadius: 16,
    },
    layers: [] as AnnotationNode[],
    selectedId: null,
    selectedIds: [] as string[],
    zoom: 1,
    viewRequest: null,
    stageRef: createRef<Konva.Stage | null>(),
    onZoomChange: vi.fn(),
    onAddLayer: vi.fn((type: string, attrs: Record<string, unknown>) => ({
      id: "new-node",
      type,
      name: `${type}-node`,
      visible: true,
      locked: false,
      attrs,
    })),
    onUpdateLayerAttrs: vi.fn(),
    onRemoveLayer: vi.fn(),
    onRestoreLayer: vi.fn(),
    onSelectLayer: vi.fn(),
    onSelectLayers: vi.fn(),
    onExecuteCommand: vi.fn(),
    onRecordCommand: vi.fn(),
    getNextNumber: vi.fn().mockReturnValue(1),
    onCropApply: vi.fn(),
    ...overrides,
  };
}

async function renderLoaded(overrides: Record<string, unknown> = {}) {
  const props = baseProps(overrides);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  render(<Canvas {...(props as any)} />);
  await waitFor(() => {
    expect(screen.queryByText(EMPTY_TITLE)).not.toBeInTheDocument();
  });
  await waitFor(() => {
    expect(props.onZoomChange).toHaveBeenCalled();
  });
  return props;
}

function wheelEvent(evt: Record<string, unknown>) {
  return {
    evt: { preventDefault: vi.fn(), deltaX: 0, deltaY: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...evt },
  };
}

function stagePointerEvent(opts: { targetIsStage?: boolean; shiftKey?: boolean; id?: string; pointerId?: number } = {}) {
  const { targetIsStage = true, shiftKey = false, id, pointerId = 7 } = opts;
  const stageObj: Record<string, unknown> = {};
  const target = targetIsStage
    ? Object.assign(stageObj, { getStage: () => stageObj, getParent: () => null, id: () => id })
    : { getStage: () => stageObj, getParent: () => ({}), id: () => id };
  return {
    target,
    evt: { pointerId, shiftKey, metaKey: false, ctrlKey: false, preventDefault: vi.fn() },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  konva.pointer = { x: 120, y: 90 };
  konva.transformerProps = null;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("Image", MockImage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Canvas interactions", () => {
  it("caps visible transformer geometry at wide zoom while preserving the handle hit target", async () => {
    const selectedLayer: AnnotationNode = {
      id: "selected-rectangle",
      type: ToolType.Rectangle,
      name: "Selected rectangle",
      visible: true,
      locked: false,
      attrs: { x: 20, y: 24, width: 180, height: 96 },
    };

    await renderLoaded({
      layers: [selectedLayer],
      selectedId: selectedLayer.id,
      selectedIds: [selectedLayer.id],
      zoom: 0.25,
    });

    expect(konva.transformerProps).toMatchObject({
      anchorSize: 8 / Math.sqrt(0.4),
      padding: 25,
      rotateAnchorOffset: 65,
      borderStrokeWidth: 5,
      anchorStrokeWidth: 3.75,
      anchorCornerRadius: 7.5,
    });

    const hitStrokeWidth = vi.fn();
    const anchorStyleFunc = konva.transformerProps?.anchorStyleFunc as
      | ((anchor: { hitStrokeWidth: (width: number) => void }) => void)
      | undefined;
    anchorStyleFunc?.({ hitStrokeWidth });

    expect(anchorStyleFunc).toBeTypeOf("function");
    expect(hitStrokeWidth).toHaveBeenCalledWith(40 - 8 / Math.sqrt(0.4));
  });

  it("uses the editor accent for filled transformer handles", async () => {
    const selectedLayer: AnnotationNode = {
      id: "selected-rectangle",
      type: ToolType.Rectangle,
      name: "Selected rectangle",
      visible: true,
      locked: false,
      attrs: { x: 20, y: 24, width: 180, height: 96 },
    };

    await renderLoaded({
      layers: [selectedLayer],
      selectedId: selectedLayer.id,
      selectedIds: [selectedLayer.id],
    });

    expect(konva.transformerProps).toMatchObject({
      borderStroke: "#F97316",
      borderStrokeWidth: 2,
      anchorFill: "#F97316",
      anchorStroke: "white",
      anchorStrokeWidth: 1.5,
      anchorCornerRadius: 3,
      rotateAnchorOffset: 26,
    });
  });

  it("zooms toward the pointer on ctrl+wheel", async () => {
    const props = await renderLoaded();
    props.onZoomChange.mockClear(); // ignore the fit-on-load zoom
    act(() => konva.handlers.onWheel?.(wheelEvent({ ctrlKey: true, deltaY: -100 })));
    expect(props.onZoomChange).toHaveBeenCalled();
  });

  it("pans without zooming on a plain wheel", async () => {
    const props = await renderLoaded();
    props.onZoomChange.mockClear(); // ignore the fit-on-load zoom
    act(() => konva.handlers.onWheel?.(wheelEvent({ deltaY: 120 })));
    expect(props.onZoomChange).not.toHaveBeenCalled();
  });

  it("deselects when clicking empty canvas with the select tool", async () => {
    konva.pointer = null; // getAdjustedPos returns null -> deselect
    const props = await renderLoaded({ activeTool: ToolType.Select });
    act(() => konva.handlers.onPointerDown?.(stagePointerEvent()));
    expect(props.onSelectLayer).toHaveBeenCalledWith(null);
  });

  it("starts drawing a rectangle on mouse down over the stage", async () => {
    const props = await renderLoaded({ activeTool: ToolType.Rectangle });
    act(() => konva.handlers.onPointerDown?.(stagePointerEvent()));
    expect(props.onAddLayer).toHaveBeenCalledWith(ToolType.Rectangle, expect.any(Object));
  });

  it("records a number-label marker only after the pointer gesture completes", async () => {
    const layers: AnnotationNode[] = [];
    const onAddLayer = vi.fn((type: ToolType, attrs: AnnotationNode["attrs"]) => {
      const node = {
        id: "new-node",
        type,
        name: `${type}-node`,
        visible: true,
        locked: false,
        attrs,
      } as AnnotationNode;
      layers.push(node);
      return node;
    });
    const props = await renderLoaded({
      activeTool: ToolType.NumberLabel,
      layers,
      onAddLayer,
    });
    act(() => konva.handlers.onPointerDown?.(stagePointerEvent()));
    expect(props.onAddLayer).toHaveBeenCalledWith(ToolType.NumberLabel, expect.any(Object));
    expect(props.onRecordCommand).not.toHaveBeenCalled();

    act(() => konva.handlers.onPointerUp?.(stagePointerEvent()));
    expect(props.onRecordCommand).toHaveBeenCalled();
  });

  it("drags a crop rectangle across down/move/up without throwing", async () => {
    await renderLoaded({ activeTool: ToolType.Crop });
    expect(() => {
      act(() => konva.handlers.onPointerDown?.(stagePointerEvent()));
      konva.pointer = { x: 240, y: 200 };
      act(() => konva.handlers.onPointerMove?.(stagePointerEvent()));
      act(() => konva.handlers.onPointerUp?.(stagePointerEvent()));
    }).not.toThrow();
  });

  it("marquee-selects across down/move/up with the select tool", async () => {
    const layer: AnnotationNode = {
      id: "layer-1",
      type: ToolType.Rectangle,
      name: "Rectangle 1",
      visible: true,
      locked: false,
      attrs: { x: 0, y: 0, width: 400, height: 400 },
    };
    konva.pointer = { x: 10, y: 10 };
    const props = await renderLoaded({ activeTool: ToolType.Select, layers: [layer] });

    act(() => konva.handlers.onPointerDown?.(stagePointerEvent()));
    konva.pointer = { x: 220, y: 180 };
    act(() => konva.handlers.onPointerMove?.(stagePointerEvent()));
    act(() => konva.handlers.onPointerUp?.(stagePointerEvent()));

    expect(props.onSelectLayers).toHaveBeenCalled();
  });

  it("ignores interactions before an image is loaded", () => {
    const props = baseProps({ imageUrl: null });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<Canvas {...(props as any)} />);
    act(() => konva.handlers.onPointerDown?.(stagePointerEvent()));
    act(() => konva.handlers.onWheel?.(wheelEvent({ ctrlKey: true, deltaY: -100 })));
    expect(props.onAddLayer).not.toHaveBeenCalled();
    expect(props.onZoomChange).not.toHaveBeenCalled();
  });

  it("captures the pointer and cancels provisional drawing without recording it", async () => {
    const props = await renderLoaded({ activeTool: ToolType.Rectangle });

    act(() => konva.handlers.onPointerDown?.(stagePointerEvent({ pointerId: 42 })));
    expect(konva.setPointerCapture).toHaveBeenCalledWith(42);

    act(() => konva.handlers.onPointerCancel?.(stagePointerEvent({ pointerId: 42 })));

    expect(props.onRemoveLayer).toHaveBeenCalledWith("new-node");
    expect(props.onRecordCommand).not.toHaveBeenCalled();
    expect(konva.releasePointerCapture).toHaveBeenCalledWith(42);
  });

  it("cancels an active pointer interaction when the window loses focus", async () => {
    const props = await renderLoaded({ activeTool: ToolType.Rectangle });

    act(() => konva.handlers.onPointerDown?.(stagePointerEvent()));
    act(() => window.dispatchEvent(new Event("blur")));

    expect(props.onRemoveLayer).toHaveBeenCalledWith("new-node");
    expect(props.onRecordCommand).not.toHaveBeenCalled();
  });
});
