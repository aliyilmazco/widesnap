import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useLayers } from "@/editor/hooks/useLayers";
import { ToolType } from "@/shared/types";

describe("useLayers", () => {
  it("starts with empty layers", () => {
    const { result } = renderHook(() => useLayers());
    expect(result.current.layers).toHaveLength(0);
    expect(result.current.selectedId).toBeNull();
    expect(result.current.selectedIds).toEqual([]);
  });

  it("can add a layer", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Rectangle, {
        x: 10,
        y: 20,
      });
    });

    expect(result.current.layers).toHaveLength(1);
    expect(result.current.layers[0].type).toBe(ToolType.Rectangle);
    expect(result.current.layers[0].attrs.x).toBe(10);
    expect(result.current.selectedId).toBe(result.current.layers[0].id);
    expect(result.current.selectedIds).toEqual([result.current.layers[0].id]);
  });

  it("can remove a layer", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Arrow, {});
    });

    const layerId = result.current.layers[0].id;

    act(() => {
      result.current.removeLayer(layerId);
    });

    expect(result.current.layers).toHaveLength(0);
    expect(result.current.selectedId).toBeNull();
    expect(result.current.selectedIds).toEqual([]);
  });

  it("can toggle visibility", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Text, {});
    });

    const id = result.current.layers[0].id;
    expect(result.current.layers[0].visible).toBe(true);

    act(() => {
      result.current.toggleVisibility(id);
    });

    expect(result.current.layers[0].visible).toBe(false);
  });

  it("can toggle lock", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Freehand, {});
    });

    const id = result.current.layers[0].id;
    expect(result.current.layers[0].locked).toBe(false);

    act(() => {
      result.current.toggleLock(id);
    });

    expect(result.current.layers[0].locked).toBe(true);
  });

  it("can move layers", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Arrow, { name: "first" });
      result.current.addLayer(ToolType.Rectangle, { name: "second" });
      result.current.addLayer(ToolType.Text, { name: "third" });
    });

    act(() => {
      result.current.moveLayer(0, 2);
    });

    expect(result.current.layers[0].type).toBe(ToolType.Rectangle);
    expect(result.current.layers[2].type).toBe(ToolType.Arrow);
  });

  it("can set layer order by id", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Arrow, {});
      result.current.addLayer(ToolType.Rectangle, {});
      result.current.addLayer(ToolType.Text, {});
    });

    const reorderedIds = [
      result.current.layers[2].id,
      result.current.layers[0].id,
      result.current.layers[1].id,
    ];

    act(() => {
      result.current.setLayerOrder(reorderedIds);
    });

    expect(result.current.layers.map((layer) => layer.id)).toEqual(reorderedIds);
  });

  it("can update layer attrs", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Rectangle, { x: 0, y: 0 });
    });

    const id = result.current.layers[0].id;

    act(() => {
      result.current.updateLayerAttrs(id, { x: 100, y: 200 });
    });

    expect(result.current.layers[0].attrs.x).toBe(100);
    expect(result.current.layers[0].attrs.y).toBe(200);
  });

  it("can restore a removed layer at its original position", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Rectangle, { order: 1 });
      result.current.addLayer(ToolType.Text, { order: 2 });
    });

    const removedLayer = result.current.layers[0];

    act(() => {
      result.current.removeLayer(removedLayer.id);
    });

    act(() => {
      result.current.restoreLayer(removedLayer, 0);
    });

    expect(result.current.layers).toHaveLength(2);
    expect(result.current.layers[0].id).toBe(removedLayer.id);
    expect(result.current.selectedId).toBe(removedLayer.id);
  });

  it("can build an additive multi-selection", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Rectangle, {});
      result.current.addLayer(ToolType.Text, {});
      result.current.addLayer(ToolType.Arrow, {});
    });

    const [first, second, third] = result.current.layers.map((layer) => layer.id);

    act(() => {
      result.current.selectLayer(first);
      result.current.selectLayer(second, { additive: true });
      result.current.selectLayer(third, { additive: true });
    });

    expect(result.current.selectedIds).toEqual([first, second, third]);
    expect(result.current.selectedId).toBe(third);
  });

  it("keeps the remaining selection when deleting one layer from a multi-selection", () => {
    const { result } = renderHook(() => useLayers());

    act(() => {
      result.current.addLayer(ToolType.Rectangle, {});
      result.current.addLayer(ToolType.Text, {});
      result.current.addLayer(ToolType.Arrow, {});
    });

    const [first, second, third] = result.current.layers.map((layer) => layer.id);

    act(() => {
      result.current.setSelectedIds([first, second, third], third);
      result.current.removeLayer(second);
    });

    expect(result.current.selectedIds).toEqual([first, third]);
    expect(result.current.selectedId).toBe(third);
  });
});
