import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ToolType, type AnnotationNode } from "@/shared/types";
import { useCanvasMarquee } from "@/editor/hooks/useCanvasMarquee";

function rect(id: string, x: number, y: number): AnnotationNode {
  return {
    id,
    type: ToolType.Rectangle,
    name: `Rectangle ${id}`,
    visible: true,
    locked: false,
    attrs: { x, y, width: 60, height: 40 },
  };
}

function setup(selectedIds: string[] = []) {
  const layers = [rect("a", 10, 10), rect("b", 300, 300)];
  const onSelectLayers = vi.fn();
  const { result } = renderHook(() =>
    useCanvasMarquee({
      layersRef: { current: layers },
      selectedIds,
      onSelectLayers,
    })
  );
  return { result, onSelectLayers };
}

describe("useCanvasMarquee", () => {
  it("tracks the marquee rectangle while dragging", () => {
    const { result } = setup();
    act(() => result.current.startMarquee({ x: 0, y: 0 }, false));
    expect(result.current.marqueeRect).toEqual({ x: 0, y: 0, w: 0, h: 0 });

    act(() => result.current.moveMarquee({ x: 120, y: 90 }));
    expect(result.current.marqueeRect).toEqual({ x: 0, y: 0, w: 120, h: 90 });
  });

  it("ignores move when a marquee never started", () => {
    const { result } = setup();
    act(() => result.current.moveMarquee({ x: 120, y: 90 }));
    expect(result.current.marqueeRect).toBeNull();
  });

  it("selects intersecting layers on finish", () => {
    const { result, onSelectLayers } = setup();
    act(() => result.current.startMarquee({ x: 0, y: 0 }, false));
    act(() => result.current.moveMarquee({ x: 100, y: 100 }));
    act(() => result.current.finishMarquee());

    expect(onSelectLayers).toHaveBeenCalledTimes(1);
    const [ids] = onSelectLayers.mock.calls[0];
    expect(ids).toContain("a");
    expect(ids).not.toContain("b");
    expect(result.current.marqueeRect).toBeNull();
  });

  it("clears the selection on a tiny non-additive marquee", () => {
    const { result, onSelectLayers } = setup(["a"]);
    act(() => result.current.startMarquee({ x: 5, y: 5 }, false));
    act(() => result.current.moveMarquee({ x: 6, y: 6 }));
    act(() => result.current.finishMarquee());

    expect(onSelectLayers).toHaveBeenCalledWith([], null);
  });

  it("keeps the selection on a tiny additive marquee", () => {
    const { result, onSelectLayers } = setup(["a"]);
    act(() => result.current.startMarquee({ x: 5, y: 5 }, true));
    act(() => result.current.moveMarquee({ x: 6, y: 6 }));
    act(() => result.current.finishMarquee());

    expect(onSelectLayers).not.toHaveBeenCalled();
  });

  it("merges the existing selection with intersecting layers when additive", () => {
    const { result, onSelectLayers } = setup(["b"]);
    act(() => result.current.startMarquee({ x: 0, y: 0 }, true));
    act(() => result.current.moveMarquee({ x: 100, y: 100 }));
    act(() => result.current.finishMarquee());

    const [ids] = onSelectLayers.mock.calls[0];
    expect(ids).toEqual(expect.arrayContaining(["a", "b"]));
  });

  it("no-ops finish when nothing started", () => {
    const { result, onSelectLayers } = setup();
    act(() => result.current.finishMarquee());
    expect(onSelectLayers).not.toHaveBeenCalled();
  });

  it("cancels an in-progress marquee", () => {
    const { result } = setup();
    act(() => result.current.startMarquee({ x: 0, y: 0 }, false));
    act(() => result.current.cancelMarquee());
    expect(result.current.marqueeRect).toBeNull();
  });
});
