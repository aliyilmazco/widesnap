import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ToolType, type AnnotationNode } from "@/shared/types";
import type { Command } from "@/editor/hooks/useHistory";
import { useLayerCommands } from "@/editor/hooks/useLayerCommands";

function rect(id: string, x: number, y: number, extra?: Partial<AnnotationNode>): AnnotationNode {
  return {
    id,
    type: ToolType.Rectangle,
    name: `Rectangle ${id}`,
    visible: true,
    locked: false,
    attrs: { x, y, width: 80, height: 40 },
    ...extra,
  };
}

type Options = Parameters<typeof useLayerCommands>[0];

function buildOptions(overrides: Partial<Options> = {}): { options: Options; executed: Command[] } {
  const layers = overrides.layers ?? [rect("a", 10, 10), rect("b", 200, 120), rect("c", 400, 260)];
  const selectedIds = overrides.selectedIds ?? [];
  const selectedIdSet = overrides.selectedIdSet ?? new Set(selectedIds);
  const selectedLayers = overrides.selectedLayers ?? layers.filter((layer) => selectedIdSet.has(layer.id));

  const executed: Command[] = [];
  // Run both closures so command.execute()/undo() bodies are exercised for coverage.
  const execute =
    overrides.execute ??
    vi.fn((command: Command) => {
      executed.push(command);
      command.execute();
      command.undo();
    });

  const options: Options = {
    execute,
    imageSize: { width: 800, height: 600 },
    layers,
    selectedId: overrides.selectedId ?? (selectedIds[selectedIds.length - 1] ?? null),
    selectedIdSet,
    selectedIds,
    selectedLayers,
    showToast: vi.fn(),
    removeLayer: vi.fn(),
    restoreLayer: vi.fn(),
    selectLayer: vi.fn(),
    setLayerOrder: vi.fn(),
    setLayers: vi.fn(),
    setSelectedIds: vi.fn(),
    toggleLock: vi.fn(),
    toggleVisibility: vi.fn(),
    updateLayer: vi.fn(),
    updateLayerAttrs: vi.fn(),
    ...overrides,
  };

  return { options, executed };
}

function renderCommands(overrides: Partial<Options> = {}) {
  const { options, executed } = buildOptions(overrides);
  const { result } = renderHook(() => useLayerCommands(options));
  return { result, options, executed };
}

describe("useLayerCommands", () => {
  it("deletes a single layer and records an undoable command", () => {
    const { result, options, executed } = renderCommands();
    act(() => result.current.handleDeleteLayer("b"));

    expect(options.execute).toHaveBeenCalledTimes(1);
    expect(executed[0].description).toBe("Delete rectangle");
    expect(options.removeLayer).toHaveBeenCalledWith("b");
    expect(options.restoreLayer).toHaveBeenCalled();
  });

  it("ignores deletes for unknown layers", () => {
    const { result, options } = renderCommands();
    act(() => result.current.handleDeleteLayer("missing"));
    expect(options.execute).not.toHaveBeenCalled();
  });

  it("deletes and cuts a multi-layer selection", () => {
    const layers = [rect("a", 10, 10), rect("b", 200, 120), rect("c", 400, 260)];
    const base = { layers, selectedIds: ["a", "b"], selectedIdSet: new Set(["a", "b"]) };

    const del = renderCommands({ ...base });
    act(() => del.result.current.handleDeleteSelection());
    expect(del.executed[0].description).toBe("Delete 2 layers");

    const cut = renderCommands({ ...base });
    act(() => cut.result.current.handleCutSelection());
    expect(cut.executed[0].description).toBe("Cut 2 layers");
    expect(cut.options.showToast).toHaveBeenCalled();
    expect(cut.result.current.hasLayerClipboard).toBe(true);
  });

  it("skips selection delete when nothing is selected", () => {
    const { result, options } = renderCommands({ selectedIds: [] });
    act(() => result.current.handleDeleteSelection());
    expect(options.execute).not.toHaveBeenCalled();
  });

  it("copies a single layer and the whole selection", () => {
    const single = renderCommands();
    act(() => single.result.current.handleCopyLayer("a"));
    expect(single.options.showToast).toHaveBeenCalledWith("Layer copied");
    expect(single.result.current.hasLayerClipboard).toBe(true);

    const many = renderCommands({ selectedIds: ["a", "b"], selectedIdSet: new Set(["a", "b"]) });
    act(() => many.result.current.handleCopySelection());
    expect(many.result.current.hasLayerClipboard).toBe(true);
  });

  it("cuts a single layer with clipboard + history side effects", () => {
    const { result, options, executed } = renderCommands();
    act(() => result.current.handleCutLayer("a"));
    expect(executed[0].description).toBe("Cut rectangle");
    expect(options.showToast).toHaveBeenCalledWith("Layer cut");
    expect(result.current.hasLayerClipboard).toBe(true);
  });

  it("pastes a single copied layer", () => {
    const { result, options } = renderCommands();
    act(() => result.current.handleCopyLayer("a"));

    let pasted = false;
    act(() => {
      pasted = result.current.handlePasteLayer();
    });
    expect(pasted).toBe(true);
    expect(options.showToast).toHaveBeenCalledWith("Layer pasted");
  });

  it("pastes a multi-layer clipboard", () => {
    const { result, options } = renderCommands({
      selectedIds: ["a", "b"],
      selectedIdSet: new Set(["a", "b"]),
    });
    act(() => result.current.handleCopySelection());

    let pasted = false;
    act(() => {
      pasted = result.current.handlePasteLayer();
    });
    expect(pasted).toBe(true);
    expect(options.showToast).toHaveBeenCalledWith("2 layers pasted");
  });

  it("returns false when pasting with an empty clipboard", () => {
    const { result } = renderCommands();
    let pasted = true;
    act(() => {
      pasted = result.current.handlePasteLayer();
    });
    expect(pasted).toBe(false);
  });

  it("toggles visibility and lock for a layer", () => {
    const { result, options } = renderCommands();
    act(() => result.current.handleToggleVisibility("a"));
    act(() => result.current.handleToggleLock("a"));
    expect(options.toggleVisibility).toHaveBeenCalledWith("a");
    expect(options.toggleLock).toHaveBeenCalledWith("a");
  });

  it("sets visibility and lock across a selection", () => {
    const base = { selectedIds: ["a", "b"], selectedIdSet: new Set(["a", "b"]) };
    const hide = renderCommands({ ...base });
    act(() => hide.result.current.handleSetSelectionVisibility(false));
    expect(hide.executed[0].description).toBe("Hide 2 layers");

    const lock = renderCommands({ ...base });
    act(() => lock.result.current.handleSetSelectionLocked(true));
    expect(lock.executed[0].description).toBe("Lock 2 layers");
  });

  it("solos a layer and shows all layers", () => {
    const layers = [
      rect("a", 10, 10),
      rect("b", 200, 120, { visible: false }),
      rect("c", 400, 260),
    ];
    const solo = renderCommands({ layers });
    act(() => solo.result.current.handleSoloLayer("a"));
    expect(solo.options.execute).toHaveBeenCalled();

    const showAll = renderCommands({ layers });
    act(() => showAll.result.current.handleShowAllLayers());
    expect(showAll.executed[showAll.executed.length - 1]?.description).toBe("Show all layers");
  });

  it("selects all visible layers and clears the selection", () => {
    const { result, options } = renderCommands();
    act(() => result.current.handleSelectAllLayers());
    expect(options.setSelectedIds).toHaveBeenCalledWith(["a", "b", "c"], "c");

    act(() => result.current.handleClearSelection());
    expect(options.selectLayer).toHaveBeenCalledWith(null);
  });

  it("does not select when there are no visible layers", () => {
    const layers = [rect("a", 10, 10, { visible: false })];
    const { result, options } = renderCommands({ layers });
    act(() => result.current.handleSelectAllLayers());
    expect(options.setSelectedIds).not.toHaveBeenCalled();
  });

  it("renames a layer only when the name actually changes", () => {
    const change = renderCommands();
    act(() => change.result.current.handleRenameLayer("a", "Renamed"));
    expect(change.executed[0].description).toBe("Rename rectangle");

    const noop = renderCommands();
    act(() => noop.result.current.handleRenameLayer("a", "   "));
    expect(noop.options.execute).not.toHaveBeenCalled();
  });

  it("reorders layers by move and by order action", () => {
    const move = renderCommands();
    act(() => move.result.current.handleMoveLayer(0, 2));
    expect(move.executed[0].description).toBe("Reorder layers");
    expect(move.options.setLayerOrder).toHaveBeenCalled();

    const noMove = renderCommands();
    act(() => noMove.result.current.handleMoveLayer(1, 1));
    expect(noMove.options.execute).not.toHaveBeenCalled();

    const reorder = renderCommands();
    act(() => reorder.result.current.handleReorderLayer("a", "bring-forward"));
    expect(reorder.executed[0].description).toBe("Reorder layers bring-forward");

    const blockedReorder = renderCommands();
    act(() => blockedReorder.result.current.handleReorderLayer("a", "send-back"));
    expect(blockedReorder.options.execute).not.toHaveBeenCalled();
  });

  it("updates layer attributes with an undoable command", () => {
    const { result, options, executed } = renderCommands();
    act(() => result.current.handleUpdateLayerAttrs("a", { x: 55 }, "Move rectangle"));
    expect(executed[0].description).toBe("Move rectangle");
    expect(options.updateLayerAttrs).toHaveBeenCalledWith("a", { x: 55 });
  });

  it("duplicates a single layer and a selection", () => {
    const single = renderCommands();
    act(() => single.result.current.handleDuplicateLayer("a"));
    expect(single.executed[0].description).toBe("Duplicate rectangle");

    const many = renderCommands({ selectedIds: ["a", "b"], selectedIdSet: new Set(["a", "b"]) });
    act(() => many.result.current.handleDuplicateSelection());
    expect(many.executed[0].description).toBe("Duplicate 2 layers");
  });

  it("aligns a layer, aligns a selection, and distributes a selection", () => {
    const alignOne = renderCommands();
    act(() => alignOne.result.current.handleAlignLayer("a", "left"));
    expect(alignOne.options.execute).toHaveBeenCalled();

    const alignSel = renderCommands({ selectedIds: ["a", "b"], selectedIdSet: new Set(["a", "b"]) });
    act(() => alignSel.result.current.handleAlignSelection("right"));
    expect(alignSel.options.execute).toHaveBeenCalled();

    const distribute = renderCommands({
      selectedIds: ["a", "b", "c"],
      selectedIdSet: new Set(["a", "b", "c"]),
    });
    act(() => distribute.result.current.handleDistributeSelection("horizontal"));
    expect(distribute.options.execute).toHaveBeenCalled();
  });

  it("skips alignment and distribution below the required selection size", () => {
    const align = renderCommands({ selectedIds: ["a"], selectedIdSet: new Set(["a"]) });
    act(() => align.result.current.handleAlignSelection("left"));
    expect(align.options.execute).not.toHaveBeenCalled();

    const distribute = renderCommands({ selectedIds: ["a", "b"], selectedIdSet: new Set(["a", "b"]) });
    act(() => distribute.result.current.handleDistributeSelection("vertical"));
    expect(distribute.options.execute).not.toHaveBeenCalled();
  });

  it("skips alignment when the image has no dimensions", () => {
    const { result, options } = renderCommands({ imageSize: { width: 0, height: 0 } });
    act(() => result.current.handleAlignLayer("a", "left"));
    expect(options.execute).not.toHaveBeenCalled();
  });

  it("nudges the selection and ignores an empty selection", () => {
    const nudge = renderCommands({ selectedIds: ["a", "b"], selectedIdSet: new Set(["a", "b"]) });
    act(() => nudge.result.current.handleNudgeSelection(5, -5));
    expect(nudge.options.execute).toHaveBeenCalled();

    const empty = renderCommands();
    act(() => empty.result.current.handleNudgeSelection(5, 5));
    expect(empty.options.execute).not.toHaveBeenCalled();
  });
});
