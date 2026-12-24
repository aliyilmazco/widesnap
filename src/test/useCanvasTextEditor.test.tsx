import { renderHook, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type Konva from "konva";
import { useCanvasTextEditor } from "@/editor/hooks/useCanvasTextEditor";
import type { AnnotationNode } from "@/shared/types";

const containers: HTMLDivElement[] = [];

interface EditorOptions {
  hasStage?: boolean;
  hasNode?: boolean;
  absolutePosition?: { x: number; y: number };
  absoluteRotation?: number;
}

function createEditor({ hasStage = true, hasNode = true, absolutePosition, absoluteRotation }: EditorOptions = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  containers.push(container);

  const konvaNode = {
    x: () => 5,
    y: () => 7,
    ...(absolutePosition ? { getAbsolutePosition: () => absolutePosition } : {}),
    ...(absoluteRotation === undefined ? {} : { getAbsoluteRotation: () => absoluteRotation }),
  };
  const stage = { findOne: vi.fn(() => (hasNode ? konvaNode : null)) };
  const stageRef = { current: hasStage ? (stage as unknown as Konva.Stage) : null };
  const onUpdateLayerAttrs = vi.fn();
  const onExecuteCommand = vi.fn();

  const { result } = renderHook(() =>
    useCanvasTextEditor({
      containerRef: { current: container },
      stageRef,
      zoom: 2,
      stagePos: { x: 3, y: 4 },
      onUpdateLayerAttrs,
      onExecuteCommand,
    })
  );

  const startEditing = (attrs: AnnotationNode["attrs"] = {}) => {
    result.current("text-1", attrs);
    return container.querySelector("textarea");
  };

  return { container, onExecuteCommand, onUpdateLayerAttrs, startEditing };
}

afterEach(() => {
  containers.splice(0).forEach((container) => container.remove());
});

describe("useCanvasTextEditor", () => {
  it("opens a focused textarea positioned over the Konva node", () => {
    const { startEditing } = createEditor();

    const input = startEditing({ text: "hello", fontSize: 20 });

    expect(input).not.toBeNull();
    expect(input?.value).toBe("hello");
    expect(input?.style.left).toBe("13px");
    expect(input?.style.top).toBe("18px");
    expect(input?.style.fontSize).toBe("40px");
    expect(document.activeElement).toBe(input);
  });

  it("uses the transformed text node's absolute position and rotation", () => {
    const { startEditing } = createEditor({ absolutePosition: { x: 180, y: 120 }, absoluteRotation: 42 });

    const input = startEditing({ text: "rotated", fontSize: 20 });

    expect(input?.style.left).toBe("180px");
    expect(input?.style.top).toBe("120px");
    expect(input?.style.transform).toBe("rotate(42deg)");
    expect(input?.style.transformOrigin).toBe("left top");
  });

  it("records an undoable command when Enter commits new text", () => {
    const { container, onExecuteCommand, onUpdateLayerAttrs, startEditing } = createEditor();
    const input = startEditing({ text: "hello" })!;

    input.value = "  world  ";
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onExecuteCommand).toHaveBeenCalledTimes(1);
    const command = onExecuteCommand.mock.calls[0][0];
    expect(command.description).toBe("Edit text");

    command.execute();
    expect(onUpdateLayerAttrs).toHaveBeenLastCalledWith("text-1", { text: "world" });

    command.undo();
    expect(onUpdateLayerAttrs).toHaveBeenLastCalledWith("text-1", { text: "hello" });

    expect(container.querySelector("textarea")).toBeNull();
  });

  it("keeps multi-line editing open when Enter is pressed with Shift", () => {
    const { container, onExecuteCommand, startEditing } = createEditor();
    const input = startEditing({ text: "hello" })!;

    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });

    expect(container.querySelector("textarea")).toBe(input);
    expect(onExecuteCommand).not.toHaveBeenCalled();
  });

  it("discards changes when Escape cancels editing", () => {
    const { container, onExecuteCommand, startEditing } = createEditor();
    const input = startEditing({ text: "hello" })!;

    input.value = "changed";
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onExecuteCommand).not.toHaveBeenCalled();
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("does not record a command when text is unchanged or blank", () => {
    const { onExecuteCommand, startEditing } = createEditor();

    const unchanged = startEditing({ text: "hello" })!;
    fireEvent.blur(unchanged);

    const blanked = startEditing({ text: "hello" })!;
    blanked.value = "   ";
    fireEvent.blur(blanked);

    expect(onExecuteCommand).not.toHaveBeenCalled();
  });

  it("does nothing without a stage or matching Konva node", () => {
    const withoutStage = createEditor({ hasStage: false });
    expect(withoutStage.startEditing({ text: "hello" })).toBeNull();

    const withoutNode = createEditor({ hasNode: false });
    expect(withoutNode.startEditing({ text: "hello" })).toBeNull();
  });
});
