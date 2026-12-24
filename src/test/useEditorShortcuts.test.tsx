import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useEditorShortcuts } from "@/editor/hooks/useEditorShortcuts";
import { ToolType } from "@/shared/types";

function createHandlers() {
  return {
    undo: vi.fn(),
    redo: vi.fn(),
    setActiveTool: vi.fn(),
    setSelectedId: vi.fn(),
    setShowShortcuts: vi.fn(),
    setZoom: vi.fn(),
    handleActualSize: vi.fn(),
    handleCopyFullImage: vi.fn(),
    handleCopyLayer: vi.fn(),
    handleCopySelection: vi.fn(),
    handleCutLayer: vi.fn(),
    handleCutSelection: vi.fn(),
    handleDeleteLayer: vi.fn(),
    handleDeleteSelection: vi.fn(),
    handleDuplicateLayer: vi.fn(),
    handleDuplicateSelection: vi.fn(),
    handleFitView: vi.fn(),
    handleFocusSelection: vi.fn(),
    handleForceSaveDraft: vi.fn(),
    handleNudgeSelection: vi.fn(),
    handlePasteLayer: vi.fn(() => true),
    handleReorderLayer: vi.fn(),
    handleSelectAllLayers: vi.fn(),
    handleSelectLayer: vi.fn(),
  };
}

type HandlerMocks = ReturnType<typeof createHandlers>;

function Harness({
  handlers,
  hasLoadedImage = true,
  selectedId = "top",
  selectedIds = ["top"],
  isModalOpen = false,
}: {
  handlers: HandlerMocks;
  hasLoadedImage?: boolean;
  selectedId?: string | null;
  selectedIds?: string[];
  isModalOpen?: boolean;
}) {
  useEditorShortcuts({
    activeTool: ToolType.Select,
    hasLoadedImage,
    selectedId,
    selectedIds,
    isModalOpen,
    zoom: 1,
    ...handlers,
  });

  return (
    <>
      <input aria-label="Focused field" />
      <button
        type="button"
        className="layer-item-select"
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
          }
        }}
      >
        Focused layer
      </button>
    </>
  );
}

describe("useEditorShortcuts", () => {
  it("keeps help and draft-save shortcuts active before an image is loaded", () => {
    const handlers = createHandlers();
    render(<Harness handlers={handlers} hasLoadedImage={false} />);

    fireEvent.keyDown(window, { key: "?" });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    fireEvent.keyDown(window, { key: "c", ctrlKey: true });

    expect(handlers.setShowShortcuts).toHaveBeenCalledWith(expect.any(Function));
    expect(handlers.handleForceSaveDraft).toHaveBeenCalledTimes(1);
    expect(handlers.handleCopyLayer).not.toHaveBeenCalled();
  });

  it("routes multi-selection clipboard, duplicate, delete and nudge shortcuts", () => {
    const handlers = createHandlers();
    render(<Harness handlers={handlers} selectedId="top" selectedIds={["bottom", "top"]} />);

    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    fireEvent.keyDown(window, { key: "x", ctrlKey: true });
    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    fireEvent.keyDown(window, { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(window, { key: "Delete" });

    expect(handlers.handleCopySelection).toHaveBeenCalledTimes(1);
    expect(handlers.handleCutSelection).toHaveBeenCalledTimes(1);
    expect(handlers.handleDuplicateSelection).toHaveBeenCalledTimes(1);
    expect(handlers.handleNudgeSelection).toHaveBeenCalledWith(10, 0);
    expect(handlers.handleDeleteSelection).toHaveBeenCalledTimes(1);
  });

  it("routes single-layer selection shortcuts and view shortcuts", () => {
    const handlers = createHandlers();
    render(<Harness handlers={handlers} selectedId="top" selectedIds={["top"]} />);

    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    fireEvent.keyDown(window, { key: "x", ctrlKey: true });
    fireEvent.keyDown(window, { key: "]" });
    fireEvent.keyDown(window, { key: "[", shiftKey: true });
    fireEvent.keyDown(window, { key: "Backspace" });
    fireEvent.keyDown(window, { key: "0", ctrlKey: true });
    fireEvent.keyDown(window, { key: "1", ctrlKey: true });
    fireEvent.keyDown(window, { key: "2", ctrlKey: true });
    fireEvent.keyDown(window, { key: "=", ctrlKey: true });
    fireEvent.keyDown(window, { key: "-", ctrlKey: true });
    fireEvent.keyDown(window, { key: "r" });

    expect(handlers.handlePasteLayer).toHaveBeenCalledTimes(1);
    expect(handlers.handleCopyLayer).toHaveBeenCalledWith("top");
    expect(handlers.handleCutLayer).toHaveBeenCalledWith("top");
    expect(handlers.handleReorderLayer).toHaveBeenCalledWith("top", "bring-forward");
    expect(handlers.handleReorderLayer).toHaveBeenCalledWith("top", "send-back");
    expect(handlers.handleDeleteLayer).toHaveBeenCalledWith("top");
    expect(handlers.handleFitView).toHaveBeenCalledTimes(1);
    expect(handlers.handleActualSize).toHaveBeenCalledTimes(1);
    expect(handlers.handleFocusSelection).toHaveBeenCalledTimes(1);
    expect(handlers.setZoom).toHaveBeenCalledWith(1.1);
    expect(handlers.setZoom).toHaveBeenCalledWith(0.9);
    expect(handlers.setActiveTool).toHaveBeenCalledWith(ToolType.Rectangle);
  });

  it("does not route editing shortcuts while a text field is focused", () => {
    const handlers = createHandlers();
    render(<Harness handlers={handlers} selectedId="top" selectedIds={["top"]} />);
    screen.getByRole("textbox", { name: "Focused field" }).focus();

    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.keyDown(window, { key: "r" });

    expect(handlers.handleDeleteLayer).not.toHaveBeenCalled();
    expect(handlers.setActiveTool).not.toHaveBeenCalled();
  });

  it("keeps layer editing shortcuts active while a layer button is focused", () => {
    const handlers = createHandlers();
    render(<Harness handlers={handlers} selectedId="top" selectedIds={["top"]} />);
    screen.getByRole("button", { name: "Focused layer" }).focus();

    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    fireEvent.keyDown(window, { key: "x", ctrlKey: true });
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    fireEvent.keyDown(window, { key: "Delete" });

    expect(handlers.handleCopyLayer).toHaveBeenCalledWith("top");
    expect(handlers.handleCutLayer).toHaveBeenCalledWith("top");
    expect(handlers.handlePasteLayer).toHaveBeenCalledTimes(1);
    expect(handlers.handleDuplicateLayer).toHaveBeenCalledWith("top");
    expect(handlers.handleDeleteLayer).toHaveBeenCalledWith("top");
  });

  it("does not nudge a layer when its focused row handles an arrow key", () => {
    const handlers = createHandlers();
    render(<Harness handlers={handlers} selectedId="top" selectedIds={["top"]} />);
    const layerButton = screen.getByRole("button", { name: "Focused layer" });
    layerButton.focus();

    fireEvent.keyDown(layerButton, { key: "ArrowDown" });
    fireEvent.keyDown(layerButton, { key: "ArrowUp", altKey: true });

    expect(handlers.handleNudgeSelection).not.toHaveBeenCalled();
  });

  it("leaves Tab available for native focus navigation", () => {
    const handlers = createHandlers();
    render(<Harness handlers={handlers} />);
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(handlers.setSelectedId).not.toHaveBeenCalled();
  });

  it("routes full-image copy shortcut via Cmd+Shift+C and Cmd+C when nothing is selected", () => {
    const handlers = createHandlers();
    const { rerender } = render(<Harness handlers={handlers} selectedId="top" selectedIds={["top"]} />);

    // Cmd+Shift+C copies full image even when a layer is selected
    fireEvent.keyDown(window, { key: "c", ctrlKey: true, shiftKey: true });
    expect(handlers.handleCopyFullImage).toHaveBeenCalledTimes(1);

    // Cmd+C with no selection copies full image
    rerender(<Harness handlers={handlers} selectedId={null} selectedIds={[]} />);
    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    expect(handlers.handleCopyFullImage).toHaveBeenCalledTimes(2);
  });

  it("suspends editor shortcuts while a modal is open", () => {
    const handlers = createHandlers();
    render(<Harness handlers={handlers} isModalOpen />);

    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    fireEvent.keyDown(window, { key: "r" });

    expect(handlers.handleDeleteLayer).not.toHaveBeenCalled();
    expect(handlers.undo).not.toHaveBeenCalled();
    expect(handlers.setActiveTool).not.toHaveBeenCalled();
  });
});
