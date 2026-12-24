import { useState } from "react";
import { act, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type Konva from "konva";
import { useCanvasPointerInteractions } from "@/editor/hooks/useCanvasPointerInteractions";
import { ToolType, type AnnotationNode } from "@/shared/types";
import type { Command } from "@/editor/hooks/useHistory";

type PointerOptions = Parameters<typeof useCanvasPointerInteractions>[0];
type HarnessOptions = Omit<PointerOptions, "activeTool" | "hasImage" | "stagePos" | "setStagePos">;

const textLayer: AnnotationNode = {
  id: "text-1",
  type: ToolType.Text,
  name: "Text 1",
  visible: true,
  locked: false,
  attrs: { x: 20, y: 30, text: "Existing text", fontSize: 20, fill: "#ff0000" },
};

function createOptions(overrides: Partial<HarnessOptions> = {}): HarnessOptions {
  const container = document.createElement("div");
  const stageContainer = document.createElement("div");
  const stageContent = document.createElement("div");
  stageContainer.setPointerCapture = vi.fn<(pointerId: number) => void>();
  stageContainer.releasePointerCapture = vi.fn<(pointerId: number) => void>();
  stageContent.setPointerCapture = vi.fn<(pointerId: number) => void>();
  stageContent.releasePointerCapture = vi.fn<(pointerId: number) => void>();
  const pointer = { current: { x: 120, y: 90 } as { x: number; y: number } | null };
  const stage = {
    getPointerPosition: () => pointer.current,
    container: () => stageContainer,
    getContent: () => stageContent,
  } as unknown as Konva.Stage;
  const command: Command = { description: "Add text", execute: vi.fn(), undo: vi.fn() };

  return {
    layers: [],
    layersRef: { current: [] },
    textSettings: { fontSize: 20, strokeColor: "#ff0000" },
    zoom: 1,
    stageSize: { width: 800, height: 600 },
    containerRef: { current: container },
    stageRef: { current: stage },
    markZoomHandled: vi.fn(),
    onAddLayer: vi.fn(() => textLayer),
    onRemoveLayer: vi.fn(),
    onSelectLayer: vi.fn(),
    onRecordCommand: vi.fn(),
    createAddLayerCommand: vi.fn(() => command),
    openTextEditor: vi.fn(),
    startMarquee: vi.fn(),
    moveMarquee: vi.fn(),
    finishMarquee: vi.fn(),
    cancelMarquee: vi.fn(),
    startCropDrag: vi.fn(),
    moveCropDrag: vi.fn(),
    endCropDrag: vi.fn(),
    cancelCropDrag: vi.fn(),
    startDrawing: vi.fn(),
    moveDrawing: vi.fn(),
    finishDrawing: vi.fn(),
    cancelDrawing: vi.fn(),
    clearSnapGuides: vi.fn(),
    cancelSelectionDrag: vi.fn(),
    ...overrides,
  };
}

function renderPointer(
  options: HarnessOptions,
  initialProps: { activeTool?: ToolType; hasImage?: boolean } = {},
) {
  return renderHook(
    ({ activeTool, hasImage }) => {
      const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
      const interactions = useCanvasPointerInteractions({
        ...options,
        activeTool,
        hasImage,
        stagePos,
        setStagePos,
      });
      return { ...interactions, stagePos };
    },
    {
      initialProps: {
        activeTool: initialProps.activeTool ?? ToolType.Select,
        hasImage: initialProps.hasImage ?? true,
      },
    },
  );
}

function wheelEvent(overrides: Partial<WheelEvent> = {}): Konva.KonvaEventObject<WheelEvent> {
  return {
    evt: {
      preventDefault: vi.fn(),
      deltaX: 0,
      deltaY: 0,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      ...overrides,
    },
  } as unknown as Konva.KonvaEventObject<WheelEvent>;
}

function pointerEvent({
  targetIsStage = true,
  id,
  shiftKey = false,
  metaKey = false,
  ctrlKey = false,
}: {
  targetIsStage?: boolean;
  id?: string;
  shiftKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
} = {}): Konva.KonvaEventObject<PointerEvent> {
  const stage = {} as {
    getStage?: () => unknown;
    getParent?: () => unknown;
    id?: () => string | undefined;
  };
  stage.getStage = () => stage;
  stage.getParent = () => null;
  stage.id = () => id;
  const target = targetIsStage
    ? stage
    : { getStage: () => stage, getParent: () => ({}), id: () => id };

  return {
    target,
    evt: { pointerId: 7, shiftKey, metaKey, ctrlKey, preventDefault: vi.fn() },
  } as unknown as Konva.KonvaEventObject<PointerEvent>;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("useCanvasPointerInteractions", () => {
  it("zooms toward the pointer on modifier-wheel and pans on plain wheel", () => {
    const options = createOptions();
    const { result } = renderPointer(options);
    const zoomEvent = wheelEvent({ ctrlKey: true, deltaY: -100 });

    act(() => result.current.handleWheel(zoomEvent));

    expect(zoomEvent.evt.preventDefault).toHaveBeenCalledOnce();
    expect(options.markZoomHandled).toHaveBeenCalledWith(1.05);
    expect(result.current.stagePos).toEqual({ x: -6, y: -4.5 });

    act(() => result.current.handleWheel(wheelEvent({ deltaX: 10, deltaY: 20 })));
    expect(result.current.stagePos).toEqual({ x: -16, y: -24.5 });
  });

  it("gives space-pan priority over selection and tool actions", () => {
    const options = createOptions();
    const { result } = renderPointer(options, { activeTool: ToolType.Text });
    const container = options.containerRef.current;

    fireEvent.keyDown(window, { code: "Space" });
    act(() => result.current.handlePointerDown(pointerEvent()));

    expect(container?.style.cursor).toBe("grabbing");
    expect(options.onAddLayer).not.toHaveBeenCalled();
    expect(options.startMarquee).not.toHaveBeenCalled();

    const stage = options.stageRef.current as Konva.Stage;
    vi.spyOn(stage, "getPointerPosition").mockReturnValue({ x: 150, y: 115 });
    act(() => result.current.handlePointerMove(pointerEvent()));
    expect(result.current.stagePos).toEqual({ x: 30, y: 25 });

    act(() => result.current.handlePointerUp(pointerEvent()));
    expect(container?.style.cursor).toBe("grab");
    expect(options.finishDrawing).not.toHaveBeenCalled();
    fireEvent.keyUp(window, { code: "Space" });
  });

  it("clears the space-pan latch when the window loses focus", () => {
    const options = createOptions();
    const { result } = renderPointer(options, { activeTool: ToolType.Rectangle });

    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.blur(window);
    act(() => result.current.handlePointerDown(pointerEvent()));

    expect(options.containerRef.current?.style.cursor).toBe("");
    expect(options.startDrawing).toHaveBeenCalledWith({ x: 120, y: 90 });
  });

  it("captures pointer events on the Konva content element", () => {
    const options = createOptions();
    const { result } = renderPointer(options, { activeTool: ToolType.Rectangle });
    const stage = options.stageRef.current as Konva.Stage;

    act(() => result.current.handlePointerDown(pointerEvent()));

    expect(stage.getContent().setPointerCapture).toHaveBeenCalledWith(7);
    expect(stage.container().setPointerCapture).not.toHaveBeenCalled();

    act(() => result.current.handlePointerUp(pointerEvent()));
    expect(stage.getContent().releasePointerCapture).toHaveBeenCalledWith(7);
    expect(stage.container().releasePointerCapture).not.toHaveBeenCalled();
  });

  it("routes empty-stage selection to marquee and deselects when coordinates are unavailable", () => {
    const options = createOptions();
    const { result } = renderPointer(options);

    act(() => result.current.handlePointerDown(pointerEvent({ shiftKey: true })));
    expect(options.startMarquee).toHaveBeenCalledWith({ x: 120, y: 90 }, true);

    const stage = options.stageRef.current as Konva.Stage;
    vi.spyOn(stage, "getPointerPosition").mockReturnValue(null);
    act(() => result.current.handlePointerDown(pointerEvent()));
    expect(options.onSelectLayer).toHaveBeenCalledWith(null);
  });

  it("opens an existing text layer without creating a new one", () => {
    const options = createOptions({ layers: [textLayer], layersRef: { current: [textLayer] } });
    const { result } = renderPointer(options, { activeTool: ToolType.Text });

    act(() => result.current.handlePointerDown(pointerEvent({ targetIsStage: false, id: textLayer.id })));

    expect(options.onSelectLayer).toHaveBeenCalledWith(textLayer.id);
    expect(options.openTextEditor).toHaveBeenCalledWith(textLayer.id, textLayer.attrs);
    expect(options.onAddLayer).not.toHaveBeenCalled();
  });

  it("creates text, records its undo command, and opens the inline editor after 50 ms", () => {
    vi.useFakeTimers();
    const newTextLayer = { ...textLayer, id: "new-text", attrs: { ...textLayer.attrs, text: "Text" } };
    const command: Command = { description: "Add text", execute: vi.fn(), undo: vi.fn() };
    const options = createOptions({
      onAddLayer: vi.fn(() => newTextLayer),
      createAddLayerCommand: vi.fn(() => command),
    });
    const { result } = renderPointer(options, { activeTool: ToolType.Text });

    act(() => result.current.handlePointerDown(pointerEvent()));

    expect(options.onAddLayer).toHaveBeenCalledWith(ToolType.Text, {
      x: 120,
      y: 90,
      text: "Text",
      fontSize: 20,
      fill: "#ff0000",
      fontFamily: "Arial",
    });
    expect(options.createAddLayerCommand).not.toHaveBeenCalled();
    expect(options.onRecordCommand).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(50));
    expect(options.openTextEditor).not.toHaveBeenCalled();
    act(() => result.current.handlePointerUp(pointerEvent()));
    expect(options.createAddLayerCommand).toHaveBeenCalledWith(newTextLayer, 0, "Add text");
    expect(options.onRecordCommand).toHaveBeenCalledWith(command);
    act(() => vi.advanceTimersByTime(49));
    expect(options.openTextEditor).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(options.openTextEditor).toHaveBeenCalledWith(newTextLayer.id, newTextLayer.attrs);
  });

  it("removes an uncommitted text annotation when its pointer is cancelled", () => {
    vi.useFakeTimers();
    const newTextLayer = { ...textLayer, id: "cancelled-text" };
    const options = createOptions({ onAddLayer: vi.fn(() => newTextLayer) });
    const { result } = renderPointer(options, { activeTool: ToolType.Text });

    act(() => result.current.handlePointerDown(pointerEvent()));
    act(() => result.current.handlePointerCancel(pointerEvent()));
    act(() => vi.advanceTimersByTime(60));

    expect(options.onRemoveLayer).toHaveBeenCalledWith(newTextLayer.id);
    expect(options.onRecordCommand).not.toHaveBeenCalled();
    expect(options.openTextEditor).not.toHaveBeenCalled();
  });

  it("routes crop and drawing down, move, and up branches in priority order", () => {
    const options = createOptions();
    const hook = renderPointer(options, { activeTool: ToolType.Crop });

    act(() => hook.result.current.handlePointerDown(pointerEvent()));
    act(() => hook.result.current.handlePointerMove(pointerEvent({ shiftKey: true })));
    act(() => hook.result.current.handlePointerUp(pointerEvent()));
    expect(options.startCropDrag).toHaveBeenCalledWith({ x: 120, y: 90 });
    expect(options.moveCropDrag).toHaveBeenCalledWith({ x: 120, y: 90 });
    expect(options.endCropDrag).toHaveBeenCalledOnce();
    expect(options.startDrawing).not.toHaveBeenCalled();

    hook.rerender({ activeTool: ToolType.Rectangle, hasImage: true });
    act(() => hook.result.current.handlePointerDown(pointerEvent()));
    act(() => hook.result.current.handlePointerMove(pointerEvent({ shiftKey: true })));
    act(() => hook.result.current.handlePointerUp(pointerEvent()));
    expect(options.startDrawing).toHaveBeenCalledWith({ x: 120, y: 90 });
    expect(options.moveDrawing).toHaveBeenCalledWith({ x: 120, y: 90 }, true);
    expect(options.finishDrawing).toHaveBeenCalledOnce();
  });

  it("cleans selection transients when leaving the select tool", () => {
    const options = createOptions();
    const hook = renderPointer(options, { activeTool: ToolType.Select });
    vi.clearAllMocks();
    act(() => hook.result.current.handlePointerDown(pointerEvent()));

    hook.rerender({ activeTool: ToolType.Text, hasImage: true });

    expect(options.clearSnapGuides).toHaveBeenCalledOnce();
    expect(options.cancelMarquee).toHaveBeenCalledOnce();
    expect(options.cancelSelectionDrag).toHaveBeenCalledOnce();
    expect(options.cancelCropDrag).toHaveBeenCalledOnce();
    expect(options.cancelDrawing).toHaveBeenCalledOnce();
    expect(options.stageRef.current?.getContent().releasePointerCapture).toHaveBeenCalledWith(7);
  });

  it("ignores wheel and pointer-down actions before an image is loaded", () => {
    const options = createOptions();
    const { result } = renderPointer(options, { activeTool: ToolType.Rectangle, hasImage: false });
    const event = wheelEvent({ ctrlKey: true, deltaY: -100 });

    act(() => result.current.handleWheel(event));
    act(() => result.current.handlePointerDown(pointerEvent()));

    expect(event.evt.preventDefault).not.toHaveBeenCalled();
    expect(options.markZoomHandled).not.toHaveBeenCalled();
    expect(options.onAddLayer).not.toHaveBeenCalled();
    expect(options.startDrawing).not.toHaveBeenCalled();
  });
});
