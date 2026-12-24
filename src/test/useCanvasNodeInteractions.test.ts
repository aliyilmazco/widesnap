import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ToolType, type AnnotationNode } from "@/shared/types";
import type { Command } from "@/editor/hooks/useHistory";
import { useCanvasNodeInteractions } from "@/editor/hooks/useCanvasNodeInteractions";
import { getLayerPivot } from "@/editor/layerTransform";

interface FakeNodeInit {
  x?: number;
  y?: number;
  scaleX?: number;
  scaleY?: number;
  width?: number;
  height?: number;
  rotation?: number;
}

function fakeKonvaNode(init: FakeNodeInit = {}) {
  let x = init.x ?? 0;
  let y = init.y ?? 0;
  let scaleX = init.scaleX ?? 1;
  let scaleY = init.scaleY ?? 1;
  let rotation = init.rotation ?? 0;
  const width = init.width ?? 0;
  const height = init.height ?? 0;

  const node = {
    x: (value?: number) => (value === undefined ? x : ((x = value), x)),
    y: (value?: number) => (value === undefined ? y : ((y = value), y)),
    scaleX: (value?: number) => (value === undefined ? scaleX : ((scaleX = value), scaleX)),
    scaleY: (value?: number) => (value === undefined ? scaleY : ((scaleY = value), scaleY)),
    rotation: (value?: number) => (value === undefined ? rotation : ((rotation = value), rotation)),
    width: () => width,
    height: () => height,
    position: (pos?: { x: number; y: number }) => {
      if (pos) {
        x = pos.x;
        y = pos.y;
      }
      return { x, y };
    },
    getClientRect: () => ({ x: 0, y: 0, width, height }),
  };
  return node;
}

function layer(id: string, type: AnnotationNode["type"], attrs: AnnotationNode["attrs"]): AnnotationNode {
  return { id, type, name: `${type}-${id}`, visible: true, locked: false, attrs };
}

function baseOptions(overrides: Record<string, unknown> = {}) {
  const executed: Command[] = [];
  const onExecuteCommand = vi.fn((command: Command) => {
    executed.push(command);
    command.execute();
    command.undo();
  });

  const options = {
    activeTool: ToolType.Select,
    layers: [] as AnnotationNode[],
    selectedIds: [] as string[],
    selectedIdSet: new Set<string>(),
    selectedLayers: [] as AnnotationNode[],
    isMultiSelection: false,
    stageRef: { current: null },
    clearSnapGuides: vi.fn(),
    getSnappedPosition: vi.fn((_layer: AnnotationNode, pos: { x: number; y: number }) => pos),
    onExecuteCommand,
    onSelectLayer: vi.fn(),
    onSelectLayers: vi.fn(),
    onUpdateLayerAttrs: vi.fn(),
    ...overrides,
  };

  return { options, executed };
}

function render(overrides: Record<string, unknown> = {}) {
  const { options, executed } = baseOptions(overrides);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { result } = renderHook(() => useCanvasNodeInteractions(options as any));
  return { result, options, executed };
}

describe("useCanvasNodeInteractions", () => {
  it("marks unlocked layers draggable only with the Select tool", () => {
    const rect = layer("a", ToolType.Rectangle, { x: 0, y: 0, width: 40, height: 20 });

    const selectable = render({ layers: [rect] });
    expect(selectable.result.current.getNodeCommonProps(rect).draggable).toBe(true);

    const locked = render({ layers: [{ ...rect, locked: true }] });
    expect(locked.result.current.getNodeCommonProps({ ...rect, locked: true }).draggable).toBe(false);

    const otherTool = render({ layers: [rect], activeTool: ToolType.Rectangle });
    expect(otherTool.result.current.getNodeCommonProps(rect).draggable).toBe(false);
  });

  it("selects a layer on click, honoring modifier keys", () => {
    const rect = layer("a", ToolType.Rectangle, { x: 0, y: 0, width: 40, height: 20 });
    const { result, options } = render({ layers: [rect] });

    const props = result.current.getNodeCommonProps(rect);
    act(() => {
      props.onClick?.({ evt: { shiftKey: true, metaKey: false, ctrlKey: false } } as never);
    });
    expect(options.onSelectLayer).toHaveBeenCalledWith("a", { additive: true });
  });

  it("resizes a rectangle on transform end", () => {
    const rect = layer("a", ToolType.Rectangle, { x: 5, y: 5, width: 40, height: 20 });
    const { result, options, executed } = render({ layers: [rect] });

    const target = fakeKonvaNode({ x: 8, y: 9, scaleX: 2, scaleY: 3, width: 40, height: 20 });
    act(() => {
      result.current.getNodeCommonProps(rect).onTransformEnd?.({ target } as never);
    });

    expect(executed[0].description).toBe("Transform rectangle");
    expect(options.onUpdateLayerAttrs).toHaveBeenCalledWith(
      "a",
      expect.objectContaining({ width: 80, height: 60 })
    );
  });

  it("resizes an ellipse via radius on transform end", () => {
    const ellipse = layer("e", ToolType.Ellipse, { x: 0, y: 0, radiusX: 10, radiusY: 8 });
    const { result, options } = render({ layers: [ellipse] });

    const target = fakeKonvaNode({ scaleX: 2, scaleY: 2 });
    act(() => {
      result.current.getNodeCommonProps(ellipse).onTransformEnd?.({ target } as never);
    });

    expect(options.onUpdateLayerAttrs).toHaveBeenCalledWith(
      "e",
      expect.objectContaining({ radiusX: 20, radiusY: 16 })
    );
  });

  it("resizes a blur layer from its client rect on transform end", () => {
    const blur = layer("b", ToolType.Blur, { x: 0, y: 0, width: 30, height: 30 });
    const { result, options } = render({ layers: [blur] });

    const target = fakeKonvaNode({ scaleX: 2, scaleY: 2, width: 30, height: 30 });
    act(() => {
      result.current.getNodeCommonProps(blur).onTransformEnd?.({ target } as never);
    });

    expect(options.onUpdateLayerAttrs).toHaveBeenCalledWith(
      "b",
      expect.objectContaining({ width: 60, height: 60 })
    );
  });

  it("transforms text and ignores locked or missing layers", () => {
    const text = layer("t", ToolType.Text, { x: 0, y: 0, text: "hi", fontSize: 16 });
    const transformable = render({ layers: [text] });
    act(() => {
      transformable.result.current.getNodeCommonProps(text).onTransformEnd?.({
        target: fakeKonvaNode({ scaleX: 2, scaleY: 2 }),
      } as never);
    });
    expect(transformable.options.onUpdateLayerAttrs).toHaveBeenCalledWith("t", expect.objectContaining({ fontSize: 32 }));

    const locked = render({ layers: [{ ...text, locked: true }] });
    act(() => {
      locked.result.current.getNodeCommonProps({ ...text, locked: true }).onTransformEnd?.({
        target: fakeKonvaNode({ scaleX: 2, scaleY: 2 }),
      } as never);
    });
    expect(locked.options.onExecuteCommand).not.toHaveBeenCalled();

    const missing = render({ layers: [] });
    act(() => {
      missing.result.current.getNodeCommonProps(text).onTransformEnd?.({
        target: fakeKonvaNode(),
      } as never);
    });
    expect(missing.options.onExecuteCommand).not.toHaveBeenCalled();
  });

  it("selects the layer when dragging an unselected node", () => {
    const rect = layer("a", ToolType.Rectangle, { x: 0, y: 0, width: 40, height: 20 });
    const { result, options } = render({ layers: [rect] });

    act(() => {
      result.current.getNodeCommonProps(rect).onDragStart?.();
    });
    expect(options.onSelectLayers).toHaveBeenCalledWith(["a"], "a");
  });

  it("snaps the dragged node position on drag move", () => {
    const rect = layer("a", ToolType.Rectangle, { x: 0, y: 0, width: 40, height: 20 });
    const getSnappedPosition = vi.fn(() => ({ x: 50, y: 50 }));
    const { result } = render({
      layers: [rect],
      selectedIds: ["a"],
      selectedIdSet: new Set(["a"]),
      selectedLayers: [rect],
      getSnappedPosition,
    });

    const target = fakeKonvaNode({ x: 10, y: 10 });
    act(() => {
      result.current.getNodeCommonProps(rect).onDragMove?.({ target } as never);
    });
    expect(target.position()).toEqual({ x: 50, y: 50 });
  });

  it("moves a single positional layer on drag end", () => {
    const rect = layer("a", ToolType.Rectangle, { x: 0, y: 0, width: 40, height: 20 });
    const { result, options, executed } = render({
      layers: [rect],
      selectedIds: ["a"],
      selectedIdSet: new Set(["a"]),
      selectedLayers: [rect],
    });

    const target = fakeKonvaNode({ x: 20, y: 10 });
    const props = result.current.getNodeCommonProps(rect);
    act(() => {
      props.onDragStart?.({ target } as never);
      target.position({ x: 45, y: 40 });
      props.onDragEnd?.({ target } as never);
    });

    expect(executed[0].description).toBe("Move rectangle");
    expect(options.onUpdateLayerAttrs).toHaveBeenCalledWith("a", { x: 25, y: 30 });
  });

  it("moves a point-based layer by translating its points on drag end", () => {
    const line = layer("l", ToolType.Arrow, { points: [0, 0, 10, 10] });
    const { result, options, executed } = render({
      layers: [line],
      selectedIds: ["l"],
      selectedIdSet: new Set(["l"]),
      selectedLayers: [line],
    });

    const target = fakeKonvaNode({ x: 5, y: 5 });
    const props = result.current.getNodeCommonProps(line);
    act(() => {
      props.onDragStart?.({ target } as never);
      target.position({ x: 10, y: 12 });
      props.onDragEnd?.({ target } as never);
    });

    expect(executed[0].description).toBe("Move arrow");
    expect(options.onUpdateLayerAttrs).toHaveBeenCalledWith("l", { points: [5, 7, 15, 17] });
  });

  it("moves an entire multi-selection on drag end", () => {
    const a = layer("a", ToolType.Rectangle, { x: 10, y: 10, width: 40, height: 20 });
    const b = layer("b", ToolType.Rectangle, { x: 300, y: 300, width: 40, height: 20 });
    const nodes: Record<string, ReturnType<typeof fakeKonvaNode>> = {
      "#a": fakeKonvaNode({ x: 30, y: 20 }),
      "#b": fakeKonvaNode({ x: 320, y: 310 }),
    };
    const stageRef = { current: { findOne: (selector: string) => nodes[selector] } };

    const { result, options, executed } = render({
      layers: [a, b],
      selectedIds: ["a", "b"],
      selectedIdSet: new Set(["a", "b"]),
      selectedLayers: [a, b],
      isMultiSelection: true,
      stageRef: stageRef as never,
    });

    const props = result.current.getNodeCommonProps(a);
    act(() => props.onDragStart?.());

    // The dragged node has moved by (50, 50).
    const target = fakeKonvaNode({ x: 80, y: 70 });
    act(() => props.onDragEnd?.({ target } as never));

    expect(executed[0].description).toBe("Move 2 layers");
    expect(options.onUpdateLayerAttrs).toHaveBeenCalled();
  });

  it("restores every visual position when a multi-selection drag is cancelled", () => {
    const a = layer("a", ToolType.Rectangle, { x: 10, y: 10, width: 40, height: 20 });
    const b = layer("b", ToolType.Rectangle, { x: 300, y: 300, width: 40, height: 20 });
    const nodes: Record<string, ReturnType<typeof fakeKonvaNode>> = {
      "#a": fakeKonvaNode({ x: 30, y: 20 }),
      "#b": fakeKonvaNode({ x: 320, y: 310 }),
    };
    const batchDraw = vi.fn();
    const stageRef = {
      current: {
        findOne: (selector: string) => nodes[selector],
        batchDraw,
      },
    };
    const { result } = render({
      layers: [a, b],
      selectedIds: ["a", "b"],
      selectedIdSet: new Set(["a", "b"]),
      selectedLayers: [a, b],
      isMultiSelection: true,
      stageRef: stageRef as never,
    });
    const props = result.current.getNodeCommonProps(a);

    act(() => props.onDragStart?.());
    const draggedTarget = nodes["#a"];
    draggedTarget.position({ x: 80, y: 70 });
    act(() => props.onDragMove?.({ target: draggedTarget } as never));
    expect(nodes["#b"].position()).toEqual({ x: 370, y: 360 });

    act(() => result.current.cancelSelectionDrag());

    expect(nodes["#a"].position()).toEqual({ x: 30, y: 20 });
    expect(nodes["#b"].position()).toEqual({ x: 320, y: 310 });
    expect(batchDraw).toHaveBeenCalledOnce();
  });

  it("restores a single dragged node and ignores a late drag end after cancellation", () => {
    const rect = layer("a", ToolType.Rectangle, { x: 10, y: 10, width: 40, height: 20 });
    const target = fakeKonvaNode({ x: 30, y: 20 });
    const batchDraw = vi.fn();
    const stageRef = {
      current: {
        findOne: (selector: string) => selector === "#a" ? target : null,
        batchDraw,
      },
    };
    const { result, options } = render({
      layers: [rect],
      selectedIds: ["a"],
      selectedIdSet: new Set(["a"]),
      selectedLayers: [rect],
      stageRef: stageRef as never,
    });
    const props = result.current.getNodeCommonProps(rect);

    act(() => props.onDragStart?.({ target } as never));
    target.position({ x: 90, y: 70 });
    act(() => result.current.cancelSelectionDrag());
    act(() => props.onDragEnd?.({ target } as never));

    expect(target.position()).toEqual({ x: 30, y: 20 });
    expect(options.onExecuteCommand).not.toHaveBeenCalled();
    expect(batchDraw).toHaveBeenCalled();
  });

  it("restores a transformed node and ignores a late transform end after cancellation", () => {
    const rect = layer("a", ToolType.Rectangle, { x: 10, y: 10, width: 40, height: 20 });
    const target = fakeKonvaNode({ x: 30, y: 20, width: 40, height: 20 });
    const batchDraw = vi.fn();
    const stageRef = {
      current: {
        findOne: (selector: string) => selector === "#a" ? target : null,
        batchDraw,
      },
    };
    const { result, options } = render({
      layers: [rect],
      selectedIds: ["a"],
      selectedIdSet: new Set(["a"]),
      selectedLayers: [rect],
      stageRef: stageRef as never,
    });
    const props = result.current.getNodeCommonProps(rect);

    act(() => props.onTransformStart?.({ target } as never));
    target.position({ x: 80, y: 60 });
    target.scaleX(2);
    target.scaleY(3);
    target.rotation(45);
    act(() => result.current.cancelSelectionDrag());
    act(() => props.onTransformEnd?.({ target } as never));

    expect(target.position()).toEqual({ x: 30, y: 20 });
    expect(target.scaleX()).toBe(1);
    expect(target.scaleY()).toBe(1);
    expect(target.rotation()).toBe(0);
    expect(options.onExecuteCommand).not.toHaveBeenCalled();
    expect(batchDraw).toHaveBeenCalled();
  });

  it.each([
    [ToolType.Rectangle, { x: 0, y: 0, width: 30, height: 20 }],
    [ToolType.Ellipse, { x: 20, y: 20, radiusX: 15, radiusY: 10 }],
    [ToolType.Text, { x: 0, y: 0, text: "Text", fontSize: 20 }],
    [ToolType.NumberLabel, { x: 20, y: 20, number: 1, radius: 16 }],
    [ToolType.Freehand, { points: [0, 0, 30, 20], strokeWidth: 2 }],
    [ToolType.Arrow, { points: [0, 0, 30, 20], strokeWidth: 2 }],
    [ToolType.Measure, { points: [0, 0, 30, 20], strokeWidth: 2 }],
    [ToolType.Highlight, { x: 0, y: 0, width: 30, height: 20 }],
    [ToolType.Blur, { x: 0, y: 0, width: 30, height: 20 }],
  ] as const)("records one snapped transform command for %s", (type, attrs) => {
    const node = layer("transform", type, attrs as AnnotationNode["attrs"]);
    const { result, options, executed } = render({ layers: [node] });
    const pivot = getLayerPivot(node);
    const target = fakeKonvaNode({ x: pivot.x, y: pivot.y, scaleX: 1.5, scaleY: 1.5, rotation: 43 });
    const props = result.current.getNodeCommonProps(node);

    act(() => props.onTransformStart?.({ target } as never));
    act(() => props.onTransformEnd?.({ target } as never));

    expect(executed).toHaveLength(1);
    expect(options.onUpdateLayerAttrs).toHaveBeenCalledWith(node.id, expect.objectContaining({ rotation: 45 }));
  });

  it("does not create a transform command for a multi-selection", () => {
    const node = layer("a", ToolType.Rectangle, { x: 0, y: 0, width: 30, height: 20 });
    const { result, options } = render({ layers: [node], isMultiSelection: true });
    const target = fakeKonvaNode({ x: 15, y: 10, scaleX: 2, scaleY: 2, rotation: 45 });

    act(() => result.current.getNodeCommonProps(node).onTransformEnd?.({ target } as never));

    expect(options.onExecuteCommand).not.toHaveBeenCalled();
  });

  it("preserves an exact Inspector angle when the user only resizes", () => {
    const node = layer("text", ToolType.Text, { x: 0, y: 0, text: "Text", fontSize: 20, rotation: 42 });
    const { result, options } = render({ layers: [node] });
    const pivot = getLayerPivot(node);
    const target = fakeKonvaNode({ x: pivot.x, y: pivot.y, scaleX: 1.5, scaleY: 1.5, rotation: 42 });

    act(() => result.current.getNodeCommonProps(node).onTransformEnd?.({ target } as never));

    expect(options.onUpdateLayerAttrs).toHaveBeenCalledWith(node.id, expect.objectContaining({ rotation: 42 }));
  });
});
