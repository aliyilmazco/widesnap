import { useEffect, useRef, type RefObject } from "react";
import { shouldHandleCanvasSpacePan } from "../canvasUtils";

export function useCanvasSpacePan(containerRef: RefObject<HTMLDivElement | null>) {
  const isSpaceDown = useRef(false);
  const isPanning = useRef(false);
  const lastPanPos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      if (!shouldHandleCanvasSpacePan(document.activeElement)) return;

      event.preventDefault();
      isSpaceDown.current = true;
      if (containerRef.current) {
        containerRef.current.style.cursor = "grab";
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;

      isSpaceDown.current = false;
      isPanning.current = false;
      if (containerRef.current) {
        containerRef.current.style.cursor = "";
      }
    };
    const reset = () => {
      isSpaceDown.current = false;
      isPanning.current = false;
      lastPanPos.current = { x: 0, y: 0 };
      if (containerRef.current) {
        containerRef.current.style.cursor = "";
      }
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
    };
  }, [containerRef]);

  return {
    isPanningRef: isPanning,
    isSpaceDownRef: isSpaceDown,
    lastPanPosRef: lastPanPos,
  };
}
