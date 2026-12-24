import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useCanvasSnapping } from "@/editor/hooks/useCanvasSnapping";
import { ToolType, type AnnotationNode } from "@/shared/types";

function rectangle(id: string, x: number, y: number, width: number, height: number, visible = true): AnnotationNode {
  return {
    id,
    type: ToolType.Rectangle,
    name: `Rectangle ${id}`,
    visible,
    locked: false,
    attrs: { x, y, width, height },
  };
}

describe("useCanvasSnapping", () => {
  it("snaps a positioned layer to a visible peer and exposes the matching guide", () => {
    const dragged = rectangle("dragged", 20, 20, 40, 30);
    const peer = rectangle("peer", 180, 10, 60, 60);
    const layersRef = { current: [dragged, peer] };
    const { result } = renderHook(() =>
      useCanvasSnapping({
        imageSize: { width: 300, height: 200 },
        zoom: 1,
        layersRef,
        selectedIdSet: new Set([dragged.id]),
        isMultiSelection: false,
      }),
    );

    let position = { x: 0, y: 0 };
    act(() => {
      position = result.current.getSnappedPosition(dragged, { x: 156, y: 35 });
    });

    expect(position).toEqual({ x: 160, y: 40 });
    expect(result.current.snapGuides).toContainEqual({ orientation: "vertical", position: 180, kind: "edge" });
  });

  it("excludes invisible and jointly selected peers from snap targets", () => {
    const dragged = rectangle("dragged", 20, 20, 40, 30);
    const hiddenPeer = rectangle("hidden", 180, 10, 60, 60, false);
    const selectedPeer = rectangle("selected", 180, 10, 60, 60);
    const layersRef = { current: [dragged, hiddenPeer, selectedPeer] };
    const { result } = renderHook(() =>
      useCanvasSnapping({
        imageSize: { width: 300, height: 200 },
        zoom: 1,
        layersRef,
        selectedIdSet: new Set([dragged.id, selectedPeer.id]),
        isMultiSelection: true,
      }),
    );

    let position = { x: 0, y: 0 };
    act(() => {
      position = result.current.getSnappedPosition(dragged, { x: 156, y: 35 });
    });

    expect(position).toEqual({ x: 150, y: 35 });
    expect(result.current.snapGuides).toEqual([
      { orientation: "vertical", position: 150, kind: "center" },
    ]);
  });

  it("returns snapped pivot coordinates for point-based layers", () => {
    const arrow: AnnotationNode = {
      id: "arrow",
      type: ToolType.Arrow,
      name: "Arrow",
      visible: true,
      locked: false,
      attrs: { points: [10, 20, 40, 60] },
    };
    const peer = rectangle("peer", 100, 10, 40, 80);
    const layersRef = { current: [arrow, peer] };
    const { result } = renderHook(() =>
      useCanvasSnapping({
        imageSize: { width: 240, height: 160 },
        zoom: 1,
        layersRef,
        selectedIdSet: new Set([arrow.id]),
        isMultiSelection: false,
      }),
    );

    let position = { x: 0, y: 0 };
    act(() => {
      position = result.current.getSnappedPosition(arrow, { x: 83, y: 40 });
    });

    expect(position.x).toBe(85);
    expect(result.current.snapGuides).toContainEqual({ orientation: "vertical", position: 100, kind: "edge" });
  });

  it("clears guides explicitly and when image bounds become invalid", () => {
    const dragged = rectangle("dragged", 20, 20, 40, 30);
    const layersRef = { current: [dragged] };
    const options = {
      imageSize: { width: 200, height: 120 },
      zoom: 1,
      layersRef,
      selectedIdSet: new Set([dragged.id]),
      isMultiSelection: false,
    };
    const { result, rerender } = renderHook(
      ({ imageSize }) => useCanvasSnapping({ ...options, imageSize }),
      { initialProps: { imageSize: options.imageSize } },
    );

    act(() => {
      result.current.getSnappedPosition(dragged, { x: 98, y: 35 });
    });
    expect(result.current.snapGuides).not.toEqual([]);

    act(() => result.current.clearSnapGuides());
    expect(result.current.snapGuides).toEqual([]);

    act(() => {
      result.current.getSnappedPosition(dragged, { x: 98, y: 35 });
    });
    rerender({ imageSize: { width: 0, height: 0 } });

    let identity = { x: 0, y: 0 };
    act(() => {
      identity = result.current.getSnappedPosition(dragged, { x: 91, y: 47 });
    });
    expect(identity).toEqual({ x: 91, y: 47 });
    expect(result.current.snapGuides).toEqual([]);
  });
});
