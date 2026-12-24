import { useEffect } from "react";
import { ToolType } from "@/shared/types";
import type { LayerOrderAction } from "../layerUtils";

interface UseEditorShortcutsOptions {
  activeTool: ToolType;
  hasLoadedImage: boolean;
  selectedId: string | null;
  selectedIds: string[];
  isModalOpen: boolean;
  zoom: number;
  undo: () => void;
  redo: () => void;
  setActiveTool: (tool: ToolType) => void;
  setShowShortcuts: (update: boolean | ((current: boolean) => boolean)) => void;
  setZoom: (zoom: number) => void;
  handleActualSize: () => void;
  handleCopyFullImage?: () => void;
  handleCopyLayer: (layerId: string) => void;
  handleCopySelection: () => void;
  handleCutLayer: (layerId: string) => void;
  handleCutSelection: () => void;
  handleDeleteLayer: (layerId: string) => void;
  handleDeleteSelection: () => void;
  handleDuplicateLayer: (layerId: string) => void;
  handleDuplicateSelection: () => void;
  handleFitView: () => void;
  handleFocusSelection: () => void;
  handleForceSaveDraft: () => void;
  handleNudgeSelection: (dx: number, dy: number) => void;
  handlePasteLayer: () => boolean;
  handleReorderLayer: (layerId: string, action: LayerOrderAction) => void;
  handleSelectAllLayers: () => void;
  handleSelectLayer: (id: string | null, options?: { additive?: boolean }) => void;
}

export function useEditorShortcuts({
  activeTool,
  hasLoadedImage,
  selectedId,
  selectedIds,
  isModalOpen,
  zoom,
  undo,
  redo,
  setActiveTool,
  setShowShortcuts,
  setZoom,
  handleActualSize,
  handleCopyFullImage,
  handleCopyLayer,
  handleCopySelection,
  handleCutLayer,
  handleCutSelection,
  handleDeleteLayer,
  handleDeleteSelection,
  handleDuplicateLayer,
  handleDuplicateSelection,
  handleFitView,
  handleFocusSelection,
  handleForceSaveDraft,
  handleNudgeSelection,
  handlePasteLayer,
  handleReorderLayer,
  handleSelectAllLayers,
  handleSelectLayer,
}: UseEditorShortcutsOptions) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }

      const isPrimaryModifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const activeTag = document.activeElement?.tagName;
      const isTextInputFocused = activeTag === "TEXTAREA" || activeTag === "INPUT" || activeTag === "SELECT";
      const isShortcutBlockingFocus = Boolean(
        document.activeElement instanceof HTMLElement
        && document.activeElement.closest(
          "input, select, textarea, [contenteditable='true'], [role='dialog']",
        ),
      );

      if (isModalOpen) {
        return;
      }

      if (isShortcutBlockingFocus) {
        return;
      }

      if (!isTextInputFocused && (event.key === "?" || (event.key === "/" && event.shiftKey))) {
        event.preventDefault();
        setShowShortcuts((current) => !current);
        return;
      }

      if (isPrimaryModifier && key === "s") {
        event.preventDefault();
        handleForceSaveDraft();
        return;
      }

      if (!hasLoadedImage) {
        return;
      }

      if (!isTextInputFocused && isPrimaryModifier && !event.shiftKey && key === "z") { event.preventDefault(); undo(); }
      if (!isTextInputFocused && isPrimaryModifier && ((event.shiftKey && key === "z") || key === "y")) { event.preventDefault(); redo(); }
      if (!isTextInputFocused && isPrimaryModifier && key === "v") {
        if (handlePasteLayer()) {
          event.preventDefault();
          return;
        }
      }
      if (!isTextInputFocused && isPrimaryModifier && key === "a" && activeTool === ToolType.Select) {
        event.preventDefault();
        handleSelectAllLayers();
        return;
      }
      if (!isTextInputFocused && isPrimaryModifier && event.shiftKey && key === "c") {
        event.preventDefault();
        handleCopyFullImage?.();
        return;
      }
      if (!isTextInputFocused && isPrimaryModifier && !event.shiftKey && key === "c") {
        if (selectedId) {
          event.preventDefault();
          if (selectedIds.length > 1) {
            handleCopySelection();
          } else {
            handleCopyLayer(selectedId);
          }
          return;
        } else if (handleCopyFullImage) {
          event.preventDefault();
          handleCopyFullImage();
          return;
        }
      }
      if (!isTextInputFocused && isPrimaryModifier && selectedId && key === "x") {
        event.preventDefault();
        if (selectedIds.length > 1) {
          handleCutSelection();
        } else {
          handleCutLayer(selectedId);
        }
        return;
      }
      if (!isTextInputFocused && activeTool === ToolType.Select && selectedIds.length > 0) {
        if (isPrimaryModifier && key === "d") {
          event.preventDefault();
          if (selectedIds.length > 1) {
            handleDuplicateSelection();
          } else if (selectedId) {
            handleDuplicateLayer(selectedId);
          }
          return;
        }

        if (event.key === "Escape") {
          handleSelectLayer(null);
          return;
        }

        const nudgeStep = event.shiftKey ? 10 : 1;
        const nudgeMap: Record<string, [number, number]> = {
          ArrowLeft: [-nudgeStep, 0],
          ArrowRight: [nudgeStep, 0],
          ArrowUp: [0, -nudgeStep],
          ArrowDown: [0, nudgeStep],
        };
        const nudge = nudgeMap[event.key];
        if (nudge) {
          event.preventDefault();
          handleNudgeSelection(nudge[0], nudge[1]);
          return;
        }

        if ((event.key === "[" || event.key === "]") && selectedIds.length === 1 && selectedId) {
          event.preventDefault();
          handleReorderLayer(
            selectedId,
            event.key === "["
              ? (event.shiftKey ? "send-back" : "send-backward")
              : (event.shiftKey ? "bring-front" : "bring-forward")
          );
          return;
        }
      }

      if ((event.key === "Delete" || event.key === "Backspace") && selectedIds.length > 0) {
        if (isTextInputFocused) return;
        event.preventDefault();
        if (selectedIds.length > 1) {
          handleDeleteSelection();
        } else if (selectedId) {
          handleDeleteLayer(selectedId);
        }
      }
      if (!isTextInputFocused && isPrimaryModifier && (event.key === "0" || event.key === "1" || event.key === "2" || event.key === "=" || event.key === "+" || event.key === "-")) {
        event.preventDefault();
        if (event.key === "0") {
          handleFitView();
        } else if (event.key === "1") {
          handleActualSize();
        } else if (event.key === "2") {
          handleFocusSelection();
        } else if (event.key === "=" || event.key === "+") {
          setZoom(Math.min(5, zoom + 0.1));
        } else if (event.key === "-") {
          setZoom(Math.max(0.1, zoom - 0.1));
        }
      }
      if (!event.ctrlKey && !event.altKey && !event.metaKey) {
        const toolMap: Record<string, ToolType> = {
          v: ToolType.Select, c: ToolType.Crop, p: ToolType.Freehand, a: ToolType.Arrow,
          r: ToolType.Rectangle, o: ToolType.Ellipse, t: ToolType.Text,
          h: ToolType.Highlight, b: ToolType.Blur, s: ToolType.Spotlight,
          g: ToolType.Magnifier, k: ToolType.Stamp,
          n: ToolType.NumberLabel, m: ToolType.Measure,
        };
        const tool = toolMap[event.key.toLowerCase()];
        if (tool && !isTextInputFocused) {
          setActiveTool(tool);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeTool,
    hasLoadedImage,
    handleActualSize,
    handleCopyFullImage,
    handleCopyLayer,
    handleCopySelection,
    handleCutLayer,
    handleCutSelection,
    handleDeleteLayer,
    handleDeleteSelection,
    handleDuplicateLayer,
    handleDuplicateSelection,
    handleFitView,
    handleFocusSelection,
    handleForceSaveDraft,
    handleNudgeSelection,
    handlePasteLayer,
    handleReorderLayer,
    handleSelectAllLayers,
    handleSelectLayer,
    isModalOpen,
    redo,
    selectedId,
    selectedIds,
    setActiveTool,
    setShowShortcuts,
    setZoom,
    undo,
    zoom,
  ]);
}
