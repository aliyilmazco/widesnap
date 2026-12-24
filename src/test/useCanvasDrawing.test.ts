import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ToolType, type AnnotationLayerType, type AnnotationNode } from "@/shared/types";
import type { LayerAttrsPatch } from "@/editor/layerAttrs";
import type { Command } from "@/editor/hooks/useHistory";
import { DEFAULT_TOOL_SETTINGS } from "@/editor/toolSettings";
import { useCanvasDrawing } from "@/editor/hooks/useCanvasDrawing";

function setup(activeTool: ToolType) {
  let idCounter = 0;
  const layers: AnnotationNode[] = [];
  const recorded: Command[] = [];

  const onAddLayer = vi.fn((type: AnnotationLayerType, attrs: LayerAttrsPatch): AnnotationNode => {
    const node: AnnotationNode = {
      id: `n${++idCounter}`,
      type,
      name: `${type}-${idCounter}`,
      visible: true,
      locked: false,
      attrs: { ...attrs },
    };
    layers.push(node);
    return node;
  });

  const onUpdateLayerAttrs = vi.fn((id: string, attrs: LayerAttrsPatch) => {
    const layer = layers.find((entry) => entry.id === id);
    if (layer) layer.attrs = { ...layer.attrs, ...attrs };
  });

  const onRemoveLayer = vi.fn((id: string) => {
    const index = layers.findIndex((entry) => entry.id === id);
    if (index >= 0) layers.splice(index, 1);
  });

  const createAddLayerCommand = vi.fn(
    (_node: AnnotationNode, _index: number, description: string): Command => ({
      description,
      execute: vi.fn(),
      undo: vi.fn(),
    })
  );

  const onRecordCommand = vi.fn((command: Command) => {
    recorded.push(command);
  });

  const { result } = renderHook(() =>
    useCanvasDrawing({
      activeTool,
      layers,
      layersRef: { current: layers },
      toolSettings: DEFAULT_TOOL_SETTINGS,
      getNextNumber: vi.fn(() => 1),
      createAddLayerCommand,
      onAddLayer,
      onRecordCommand,
      onRemoveLayer,
      onUpdateLayerAttrs,
    })
  );

  return { result, layers, recorded, onAddLayer, onUpdateLayerAttrs, onRemoveLayer, onRecordCommand };
}

function draw(
  ctx: ReturnType<typeof setup>,
  start: { x: number; y: number },
  move: { x: number; y: number },
  isConstrained = false
) {
  act(() => ctx.result.current.startDrawing(start));
  act(() => ctx.result.current.moveDrawing(move, isConstrained));
  act(() => ctx.result.current.finishDrawing());
}

describe("useCanvasDrawing", () => {
  const shapeTools: Array<[ToolType, string]> = [
    [ToolType.Freehand, "Draw freehand"],
    [ToolType.Arrow, "Draw arrow"],
    [ToolType.Rectangle, "Draw rectangle"],
    [ToolType.Ellipse, "Draw ellipse"],
    [ToolType.Highlight, "Draw highlight"],
    [ToolType.Blur, "Draw blur"],
    [ToolType.Measure, "Draw measure"],
  ];

  it.each(shapeTools)("draws a meaningful %s layer and records it", (tool) => {
    const ctx = setup(tool);
    draw(ctx, { x: 10, y: 10 }, { x: 120, y: 90 });

    expect(ctx.onAddLayer).toHaveBeenCalledWith(tool, expect.any(Object));
    expect(ctx.onUpdateLayerAttrs).toHaveBeenCalled();
    expect(ctx.recorded).toHaveLength(1);
    expect(ctx.recorded[0].description).toContain("Draw");
  });

  it.each([ToolType.Arrow, ToolType.Rectangle, ToolType.Ellipse, ToolType.Measure] as const)(
    "applies angle/size constraints while drawing %s",
    (tool) => {
      const ctx = setup(tool);
      draw(ctx, { x: 40, y: 40 }, { x: 200, y: 60 }, true);
      expect(ctx.onUpdateLayerAttrs).toHaveBeenCalled();
      expect(ctx.recorded).toHaveLength(1);
    }
  );

  it("commits a number label on pointer-up", () => {
    const ctx = setup(ToolType.NumberLabel);
    act(() => ctx.result.current.startDrawing({ x: 30, y: 30 }));

    expect(ctx.onAddLayer).toHaveBeenCalledWith(ToolType.NumberLabel, expect.any(Object));
    expect(ctx.recorded).toHaveLength(0);
    act(() => ctx.result.current.finishDrawing());
    expect(ctx.recorded).toHaveLength(1);
    expect(ctx.recorded[0].description).toBe("Add label 1");
    expect(ctx.result.current.isDrawing.current).toBe(false);
  });

  it("applies the persisted marker radius to new number labels", () => {
    const ctx = setup(ToolType.NumberLabel);
    const toolSettings = { ...DEFAULT_TOOL_SETTINGS, markerRadius: 28 };
    const { result } = renderHook(() =>
      useCanvasDrawing({
        activeTool: ToolType.NumberLabel,
        layers: ctx.layers,
        layersRef: { current: ctx.layers },
        toolSettings,
        getNextNumber: vi.fn(() => 1),
        createAddLayerCommand: vi.fn(() => ({ description: "Add label 1", execute: vi.fn(), undo: vi.fn() })),
        onAddLayer: ctx.onAddLayer,
        onRecordCommand: ctx.onRecordCommand,
        onRemoveLayer: ctx.onRemoveLayer,
        onUpdateLayerAttrs: ctx.onUpdateLayerAttrs,
      })
    );

    act(() => result.current.startDrawing({ x: 30, y: 30 }));

    expect(ctx.onAddLayer).toHaveBeenCalledWith(
      ToolType.NumberLabel,
      expect.objectContaining({ radius: 28 }),
    );
  });

  it("removes an uncommitted number label when drawing is cancelled", () => {
    const ctx = setup(ToolType.NumberLabel);
    act(() => ctx.result.current.startDrawing({ x: 30, y: 30 }));
    const nodeId = ctx.layers[0]?.id;

    act(() => ctx.result.current.cancelDrawing());

    expect(ctx.onRemoveLayer).toHaveBeenCalledWith(nodeId);
    expect(ctx.recorded).toHaveLength(0);
  });

  it("removes a shape that has no meaningful geometry", () => {
    const ctx = setup(ToolType.Rectangle);
    // Start but never drag, so width/height stay 0 -> not meaningful.
    act(() => ctx.result.current.startDrawing({ x: 10, y: 10 }));
    act(() => ctx.result.current.finishDrawing());

    expect(ctx.onRemoveLayer).toHaveBeenCalledTimes(1);
    expect(ctx.recorded).toHaveLength(0);
  });

  it("ignores move and finish when a drag never started", () => {
    const ctx = setup(ToolType.Rectangle);
    act(() => ctx.result.current.moveDrawing({ x: 50, y: 50 }, false));
    act(() => ctx.result.current.finishDrawing());

    expect(ctx.onAddLayer).not.toHaveBeenCalled();
    expect(ctx.onUpdateLayerAttrs).not.toHaveBeenCalled();
    expect(ctx.recorded).toHaveLength(0);
  });

  it("cancels and removes a provisional shape without recording history", () => {
    const ctx = setup(ToolType.Rectangle);
    act(() => ctx.result.current.startDrawing({ x: 10, y: 10 }));
    act(() => ctx.result.current.moveDrawing({ x: 80, y: 60 }, false));

    act(() => ctx.result.current.cancelDrawing());

    expect(ctx.onRemoveLayer).toHaveBeenCalledWith("n1");
    expect(ctx.layers).toHaveLength(0);
    expect(ctx.recorded).toHaveLength(0);
    expect(ctx.result.current.isDrawing.current).toBe(false);
  });
});
