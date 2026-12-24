import { useCallback, type RefObject } from "react";
import type Konva from "konva";
import type { AnnotationNode } from "@/shared/types";
import type { Command } from "./useHistory";
import type { LayerAttrsPatch } from "../layerAttrs";
import { getNumberAttr, getStringAttr } from "../layerAttrs";
import { EDITOR_ACCENT_COLOR as ACCENT_COLOR } from "../editorColors";

const OVERLAY_SURFACE = "rgba(8, 17, 31, 0.92)";

interface UseCanvasTextEditorOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<Konva.Stage | null>;
  zoom: number;
  stagePos: { x: number; y: number };
  onUpdateLayerAttrs: (id: string, attrs: LayerAttrsPatch) => void;
  onExecuteCommand: (command: Command) => void;
}

export function useCanvasTextEditor({
  containerRef,
  stageRef,
  zoom,
  stagePos,
  onUpdateLayerAttrs,
  onExecuteCommand,
}: UseCanvasTextEditorOptions) {
  return useCallback(
    (nodeId: string, attrs: AnnotationNode["attrs"]) => {
      const stage = stageRef.current;
      if (!stage) return;

      const konvaNode = (stage.findOne(`#${nodeId}-text`) ?? stage.findOne(`#${nodeId}`)) as Konva.Text | null;
      if (!konvaNode) return;

      const absolutePosition = konvaNode.getAbsolutePosition?.();
      const hasAbsolutePosition = Boolean(
        absolutePosition && Number.isFinite(absolutePosition.x) && Number.isFinite(absolutePosition.y),
      );
      const left = hasAbsolutePosition ? absolutePosition.x : konvaNode.x() * zoom + stagePos.x;
      const top = hasAbsolutePosition ? absolutePosition.y : konvaNode.y() * zoom + stagePos.y;
      const rotation = konvaNode.getAbsoluteRotation?.() ?? 0;

      const input = document.createElement("textarea");
      Object.assign(input.style, {
        position: "absolute",
        top: `${top}px`,
        left: `${left}px`,
        fontSize: `${getNumberAttr(attrs.fontSize, 20) * zoom}px`,
        color: getStringAttr(attrs.fill, ACCENT_COLOR),
        border: `2px solid ${ACCENT_COLOR}`,
        borderRadius: "8px",
        padding: "6px 8px",
        background: OVERLAY_SURFACE,
        outline: "none",
        resize: "none",
        fontFamily: getStringAttr(attrs.fontFamily, "Avenir Next"),
        minWidth: "100px",
        minHeight: "30px",
        zIndex: "1000",
        boxShadow: "0 16px 30px rgba(8, 17, 31, 0.28)",
        ...(rotation ? { transform: `rotate(${rotation}deg)`, transformOrigin: "top left" } : {}),
      });

      input.value = getStringAttr(attrs.text, "");
      const container = containerRef.current;
      if (!container) return;

      container.appendChild(input);
      input.focus();
      input.select();

      const previousText = getStringAttr(attrs.text, "");
      let finished = false;
      const finish = () => {
        if (finished) return;

        finished = true;
        input.removeEventListener("blur", finish);
        input.removeEventListener("keydown", handleKeyDown);

        const newText = input.value.trim();
        if (newText && newText !== previousText) {
          onExecuteCommand({
            description: "Edit text",
            execute: () => onUpdateLayerAttrs(nodeId, { text: newText }),
            undo: () => onUpdateLayerAttrs(nodeId, { text: previousText }),
          });
        }
        input.remove();
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          input.blur();
        }
        if (event.key === "Escape") {
          input.value = previousText;
          input.blur();
        }
      };

      input.addEventListener("blur", finish);
      input.addEventListener("keydown", handleKeyDown);
    },
    [containerRef, onExecuteCommand, onUpdateLayerAttrs, stagePos.x, stagePos.y, stageRef, zoom],
  );
}
