import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LayerPanel } from "@/editor/components/LayerPanel";
import { ToolType, type AnnotationNode } from "@/shared/types";

describe("LayerPanel", () => {
  it("shows a blocked empty state until a capture is loaded", () => {
    const { container } = render(
      <LayerPanel
        hasImage={false}
        layers={[]}
        selectedId={null}
        selectedIds={[]}
        hasClipboard={false}
        imageBounds={{ width: 0, height: 0 }}
        onSelect={vi.fn()}
        onToggleVisibility={vi.fn()}
        onToggleLock={vi.fn()}
        onRemove={vi.fn()}
        onMove={vi.fn()}
        onUpdateAttrs={vi.fn()}
        onRename={vi.fn()}
        onCopy={vi.fn()}
        onCopySelection={vi.fn()}
        onCut={vi.fn()}
        onCutSelection={vi.fn()}
        onPaste={vi.fn().mockReturnValue(false)}
        onDuplicate={vi.fn()}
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
        onSelectAll={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );

    expect(screen.getByText("Load a capture to unlock stack tools and layer editing.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select All" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
    expect(screen.getByText("No capture loaded")).toBeInTheDocument();
    expect(
      screen.getByText("Capture or reopen a screenshot to start building annotation layers and manage them here."),
    ).toBeInTheDocument();
    expect(container.querySelectorAll(".layer-panel-empty")).toHaveLength(1);
    expect(container.querySelector(".layer-panel-empty-icon svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(container.querySelector(".layer-inspector")).not.toBeInTheDocument();
  });

  it("uses an inline selection hint without hiding loaded layers", () => {
    const layers = [{
      id: "layer-1",
      type: ToolType.Rectangle,
      name: "Rectangle 1",
      visible: true,
      locked: false,
      attrs: { x: 0, y: 0, width: 80, height: 40 },
    }] as AnnotationNode[];

    const { container } = render(
      <LayerPanel
        hasImage
        layers={layers}
        selectedId={null}
        selectedIds={[]}
        hasClipboard={false}
        imageBounds={{ width: 800, height: 600 }}
        onSelect={vi.fn()}
        onToggleVisibility={vi.fn()}
        onToggleLock={vi.fn()}
        onRemove={vi.fn()}
        onMove={vi.fn()}
        onUpdateAttrs={vi.fn()}
        onRename={vi.fn()}
        onCopy={vi.fn()}
        onCopySelection={vi.fn()}
        onCut={vi.fn()}
        onCutSelection={vi.fn()}
        onPaste={vi.fn().mockReturnValue(false)}
        onDuplicate={vi.fn()}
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
        onSelectAll={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );

    expect(container.querySelector(".layer-panel-selection-hint")).toBeInTheDocument();
    expect(container.querySelector(".layer-inspector")).not.toBeInTheDocument();
    expect(screen.getByText("Rectangle 1")).toBeInTheDocument();
  });

  it("turns select all into deselect all when every layer is selected", () => {
    const onSelectAll = vi.fn();
    const onClearSelection = vi.fn();
    const layers = [
      {
        id: "layer-1",
        type: ToolType.Rectangle,
        name: "Rectangle 1",
        visible: true,
        locked: false,
        attrs: { x: 0, y: 0, width: 80, height: 40 },
      },
      {
        id: "layer-2",
        type: ToolType.Text,
        name: "Hidden text",
        visible: false,
        locked: false,
        attrs: { x: 20, y: 20, text: "Hidden" },
      },
    ] as AnnotationNode[];

    render(
      <LayerPanel
        hasImage
        layers={layers}
        selectedId="layer-1"
        selectedIds={["layer-1"]}
        hasClipboard={false}
        imageBounds={{ width: 800, height: 600 }}
        onSelect={vi.fn()}
        onToggleVisibility={vi.fn()}
        onToggleLock={vi.fn()}
        onRemove={vi.fn()}
        onMove={vi.fn()}
        onUpdateAttrs={vi.fn()}
        onRename={vi.fn()}
        onCopy={vi.fn()}
        onCopySelection={vi.fn()}
        onCut={vi.fn()}
        onCutSelection={vi.fn()}
        onPaste={vi.fn().mockReturnValue(false)}
        onDuplicate={vi.fn()}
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
        onSelectAll={onSelectAll}
        onClearSelection={onClearSelection}
      />,
    );

    expect(document.querySelector(".layer-panel-focus")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Deselect All" }));

    expect(onClearSelection).toHaveBeenCalledOnce();
    expect(onSelectAll).not.toHaveBeenCalled();
  });
});
