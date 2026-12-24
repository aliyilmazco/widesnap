import { createRef, forwardRef, useImperativeHandle, type ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type Konva from "konva";
import { Canvas } from "@/editor/Canvas";
import { getWheelPanDelta, shouldHandleCanvasSpacePan } from "@/editor/canvasUtils";
import { ToolType, type AnnotationNode } from "@/shared/types";
import { DEFAULT_TOOL_SETTINGS } from "@/editor/toolSettings";

vi.mock("react-konva", () => {
  const MockNode = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const MockStage = forwardRef<{ findOne: (selector: string) => { id: string } | null }, { children?: ReactNode }>(
    function MockStage(_props, ref) {
      useImperativeHandle(
        ref,
        () => ({
          findOne: (selector: string) => ({ id: selector }),
        }),
        []
      );

      return <div />;
    }
  );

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
    Transformer: MockNode,
  };
});

class MockResizeObserver {
  observe() {}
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
        return;
      }

      this.onerror?.();
    }, 0);
  }
}

function createLayer(): AnnotationNode {
  return {
    id: "layer-1",
    type: ToolType.Rectangle,
    name: "Rectangle 1",
    visible: true,
    locked: false,
    attrs: {
      x: 20,
      y: 24,
      width: 180,
      height: 96,
      stroke: "#ff7a18",
      fill: "transparent",
      strokeWidth: 3,
      opacity: 1,
    },
  };
}

describe("Canvas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    vi.stubGlobal("Image", MockImage);
  });

  it("clears stale image state when a new image fails to load", async () => {
    const layer = createLayer();
    const baseProps = {
      emptyStateKicker: "No capture loaded",
      emptyStateTitle: "Start from the extension popup or reopen a recent item.",
      emptyStateCopy: "Once a screenshot is loaded, annotation tools, export and copy actions will become useful here.",
      activeTool: ToolType.Select,
      toolSettings: DEFAULT_TOOL_SETTINGS,
      layers: [layer],
      selectedId: "layer-1",
      selectedIds: ["layer-1"],
      zoom: 1,
      viewRequest: null,
      stageRef: createRef<Konva.Stage | null>(),
      onZoomChange: vi.fn(),
      onAddLayer: vi.fn(),
      onUpdateLayerAttrs: vi.fn(),
      onRemoveLayer: vi.fn(),
      onRestoreLayer: vi.fn(),
      onSelectLayer: vi.fn(),
      onSelectLayers: vi.fn(),
      onExecuteCommand: vi.fn(),
      onRecordCommand: vi.fn(),
      getNextNumber: vi.fn().mockReturnValue(1),
      onCropApply: vi.fn(),
    };

    const { rerender } = render(<Canvas {...baseProps} imageUrl="good-image" />);

    await waitFor(() => {
      expect(screen.queryByText("Start from the extension popup or reopen a recent item.")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Selected Layer")).toBeInTheDocument();

    rerender(<Canvas {...baseProps} imageUrl="broken-image" />);

    await waitFor(() => {
      expect(screen.getByText("Start from the extension popup or reopen a recent item.")).toBeInTheDocument();
    });
    expect(screen.queryByText("Selected Layer")).not.toBeInTheDocument();
  });

  it("maps shift+wheel to horizontal pan across mouse and browser event shapes", () => {
    expect(getWheelPanDelta({ deltaX: 0, deltaY: 120, shiftKey: true })).toEqual({
      dx: -120,
      dy: 0,
    });

    expect(getWheelPanDelta({ deltaX: 120, deltaY: 0, shiftKey: true })).toEqual({
      dx: -120,
      dy: 0,
    });

    expect(getWheelPanDelta({ deltaX: 24, deltaY: 80, shiftKey: true })).toEqual({
      dx: -80,
      dy: 0,
    });

    expect(getWheelPanDelta({ deltaX: 24, deltaY: 80, shiftKey: false })).toEqual({
      dx: -24,
      dy: -80,
    });
  });

  it("does not arm canvas panning while a text field is focused", () => {
    const textarea = document.createElement("textarea");
    document.body.appendChild(textarea);
    textarea.focus();

    expect(shouldHandleCanvasSpacePan(textarea)).toBe(false);

    const stageRef = createRef<Konva.Stage | null>();
    const { container } = render(
      <Canvas
        imageUrl={null}
        emptyStateKicker="No capture loaded"
        emptyStateTitle="Start from the extension popup or reopen a recent item."
        emptyStateCopy="Once a screenshot is loaded, annotation tools, export and copy actions will become useful here."
        activeTool={ToolType.Text}
        toolSettings={DEFAULT_TOOL_SETTINGS}
        layers={[]}
        selectedId={null}
        selectedIds={[]}
        zoom={1}
        viewRequest={null}
        stageRef={stageRef}
        onZoomChange={vi.fn()}
        onAddLayer={vi.fn()}
        onUpdateLayerAttrs={vi.fn()}
        onRemoveLayer={vi.fn()}
        onRestoreLayer={vi.fn()}
        onSelectLayer={vi.fn()}
        onSelectLayers={vi.fn()}
        onExecuteCommand={vi.fn()}
        onRecordCommand={vi.fn()}
        getNextNumber={vi.fn().mockReturnValue(1)}
        onCropApply={vi.fn()}
      />
    );

    const canvasArea = container.querySelector(".editor-canvas-area");
    expect(canvasArea).not.toBeNull();

    const wasCanceled = fireEvent.keyDown(window, { code: "Space", key: " " });
    expect(wasCanceled).toBe(true);
    expect((canvasArea as HTMLDivElement).style.cursor).toBe("");

    fireEvent.keyUp(window, { code: "Space", key: " " });
    textarea.remove();
  });

  it("still arms canvas panning when no text field is focused", () => {
    expect(shouldHandleCanvasSpacePan(document.body)).toBe(true);

    const stageRef = createRef<Konva.Stage | null>();
    const { container } = render(
      <Canvas
        imageUrl={null}
        emptyStateKicker="No capture loaded"
        emptyStateTitle="Start from the extension popup or reopen a recent item."
        emptyStateCopy="Once a screenshot is loaded, annotation tools, export and copy actions will become useful here."
        activeTool={ToolType.Select}
        toolSettings={DEFAULT_TOOL_SETTINGS}
        layers={[]}
        selectedId={null}
        selectedIds={[]}
        zoom={1}
        viewRequest={null}
        stageRef={stageRef}
        onZoomChange={vi.fn()}
        onAddLayer={vi.fn()}
        onUpdateLayerAttrs={vi.fn()}
        onRemoveLayer={vi.fn()}
        onRestoreLayer={vi.fn()}
        onSelectLayer={vi.fn()}
        onSelectLayers={vi.fn()}
        onExecuteCommand={vi.fn()}
        onRecordCommand={vi.fn()}
        getNextNumber={vi.fn().mockReturnValue(1)}
        onCropApply={vi.fn()}
      />
    );

    const canvasArea = container.querySelector(".editor-canvas-area");
    expect(canvasArea).not.toBeNull();

    document.body.focus();
    const wasCanceled = fireEvent.keyDown(window, { code: "Space", key: " " });
    expect(wasCanceled).toBe(false);
    expect((canvasArea as HTMLDivElement).style.cursor).toBe("grab");

    fireEvent.keyUp(window, { code: "Space", key: " " });
  });
});
