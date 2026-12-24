import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LayerInspector } from "@/editor/components/LayerInspector";
import { ToolType, type AnnotationNode } from "@/shared/types";

function createLayer(): AnnotationNode {
  return {
    id: "layer-1",
    type: ToolType.Rectangle,
    name: "Rectangle 1",
    visible: true,
    locked: false,
    attrs: {
      x: 24,
      y: 32,
      width: 180,
      height: 96,
      stroke: "#ff7a18",
      fill: "transparent",
      strokeWidth: 3,
      opacity: 1,
    },
  };
}

function renderInspector() {
  const layer = createLayer();
  const props = {
    hasImage: true,
    layer,
    selectedLayers: [layer],
    hasClipboard: false,
    imageBounds: { width: 1600, height: 1000 },
    onChangeAttrs: vi.fn(),
    onRename: vi.fn(),
    onCopy: vi.fn(),
    onCopySelection: vi.fn(),
    onCut: vi.fn(),
    onCutSelection: vi.fn(),
    onPaste: vi.fn().mockReturnValue(false),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
    onToggleVisibility: vi.fn(),
    onToggleLock: vi.fn(),
    canSoloSelection: true,
    canShowAll: true,
    onSolo: vi.fn(),
    onShowAll: vi.fn(),
    onAlign: vi.fn(),
    onAlignSelection: vi.fn(),
    onDistributeSelection: vi.fn(),
    onReorder: vi.fn(),
    onDeleteSelection: vi.fn(),
    onDuplicateSelection: vi.fn(),
    onSetSelectionVisibility: vi.fn(),
    onSetSelectionLocked: vi.fn(),
  };

  render(<LayerInspector {...props} />);
  return props;
}

describe("LayerInspector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("commits rename once when Enter confirms the field", () => {
    const props = renderInspector();
    const input = screen.getByDisplayValue("Rectangle 1");

    input.focus();
    fireEvent.change(input, { target: { value: "Hero Banner" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(props.onRename).toHaveBeenCalledTimes(1);
    expect(props.onRename).toHaveBeenCalledWith("layer-1", "Hero Banner");
  });

  it("does not commit rename when Escape cancels the field", () => {
    const props = renderInspector();
    const input = screen.getByDisplayValue("Rectangle 1");

    input.focus();
    fireEvent.change(input, { target: { value: "Should Not Save" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(props.onRename).not.toHaveBeenCalled();
  });

  it("deduplicates range commits across pointer and blur events", () => {
    const props = renderInspector();
    const slider = screen.getAllByRole("slider")[0];

    fireEvent.change(slider, { target: { value: "8" } });
    fireEvent.pointerUp(slider, { target: { value: "8" } });
    fireEvent.blur(slider, { target: { value: "8" } });

    expect(props.onChangeAttrs).toHaveBeenCalledTimes(1);
    expect(props.onChangeAttrs).toHaveBeenCalledWith(
      "layer-1",
      { strokeWidth: 8 },
      "Adjust rectangle stroke"
    );
  });

  it("commits the latest range value when pointer capture is cancelled", () => {
    const props = renderInspector();
    const slider = screen.getAllByRole("slider")[0];

    fireEvent.change(slider, { target: { value: "9" } });
    fireEvent.pointerCancel(slider, { target: { value: "9" } });

    expect(props.onChangeAttrs).toHaveBeenCalledOnce();
    expect(props.onChangeAttrs).toHaveBeenCalledWith(
      "layer-1",
      { strokeWidth: 9 },
      "Adjust rectangle stroke"
    );
  });

  it("does not commit numeric edits when Escape cancels the field", () => {
    const props = renderInspector();
    const xInput = screen.getByDisplayValue("24");

    xInput.focus();
    fireEvent.change(xInput, { target: { value: "80" } });
    fireEvent.keyDown(xInput, { key: "Escape" });

    expect(props.onChangeAttrs).not.toHaveBeenCalled();
  });

  it("shows a blocked empty state until a capture is loaded", () => {
    render(
      <LayerInspector
        hasImage={false}
        layer={null}
        selectedLayers={[]}
        hasClipboard={false}
        imageBounds={{ width: 0, height: 0 }}
        onChangeAttrs={vi.fn()}
        onRename={vi.fn()}
        onCopy={vi.fn()}
        onCopySelection={vi.fn()}
        onCut={vi.fn()}
        onCutSelection={vi.fn()}
        onPaste={vi.fn().mockReturnValue(false)}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onToggleVisibility={vi.fn()}
        onToggleLock={vi.fn()}
        canSoloSelection={false}
        canShowAll={false}
        onSolo={vi.fn()}
        onShowAll={vi.fn()}
        onAlign={vi.fn()}
        onAlignSelection={vi.fn()}
        onDistributeSelection={vi.fn()}
        onReorder={vi.fn()}
        onDeleteSelection={vi.fn()}
        onDuplicateSelection={vi.fn()}
        onSetSelectionVisibility={vi.fn()}
        onSetSelectionLocked={vi.fn()}
      />
    );

    expect(screen.getByText("Load a capture to unlock layer tools.")).toBeInTheDocument();
    expect(
      screen.getByText("Once a screenshot is loaded, selecting an annotation will expose geometry, copy and style controls here.")
    ).toBeInTheDocument();
  });

  it("exposes delete and duplicate actions for a single selected layer", () => {
    const props = renderInspector();

    fireEvent.click(screen.getByRole("button", { name: "Del" }));
    fireEvent.click(screen.getByRole("button", { name: "Dup" }));

    expect(props.onDelete).toHaveBeenCalledWith("layer-1");
    expect(props.onDuplicate).toHaveBeenCalledWith("layer-1");
  });
});
