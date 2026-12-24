import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LayerList } from "@/editor/components/LayerList";
import { ToolType, type AnnotationNode } from "@/shared/types";

function createLayer(
  id: string,
  type: AnnotationNode["type"],
  attrs: AnnotationNode["attrs"],
  options: Partial<Pick<AnnotationNode, "visible" | "locked" | "name">> = {}
): AnnotationNode {
  return {
    id,
    type,
    name: options.name ?? `${type}-${id}`,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    attrs,
  } as AnnotationNode;
}

describe("LayerList", () => {
  it("renders layers in stack order and wires item actions", () => {
    const onSelect = vi.fn();
    const onMove = vi.fn();
    const onToggleVisibility = vi.fn();
    const onToggleLock = vi.fn();
    const onRemove = vi.fn();

    const { container } = render(
      <LayerList
        layers={[
          createLayer("node-1", ToolType.Rectangle, { x: 0, y: 0, width: 80, height: 40 }),
          createLayer("node-2", ToolType.NumberLabel, { x: 20, y: 20, number: 5 }, { locked: true }),
        ]}
        selectedId="node-2"
        selectedIds={["node-2"]}
        onSelect={onSelect}
        onMove={onMove}
        onToggleVisibility={onToggleVisibility}
        onToggleLock={onToggleLock}
        onRemove={onRemove}
      />
    );

    const titles = screen.getAllByText(/Marker 5|Rectangle 1/).map((entry) => entry.textContent);
    expect(titles).toEqual(["Marker 5", "Rectangle 1"]);
    expect(screen.getByText("Visible · Locked")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Rectangle 1"), { shiftKey: true });
    expect(onSelect).toHaveBeenCalledWith("node-1", { additive: true });

    fireEvent.click(screen.getAllByRole("button", { name: "Hide layer" })[0]);
    expect(onToggleVisibility).toHaveBeenCalledWith("node-2");

    fireEvent.click(screen.getByRole("button", { name: "Unlock layer" }));
    expect(onToggleLock).toHaveBeenCalledWith("node-2");

    fireEvent.click(screen.getAllByRole("button", { name: "Delete layer" })[0]);
    expect(onRemove).toHaveBeenCalledWith("node-2");

    const actionIcons = container.querySelectorAll(".layer-item-btn svg");
    expect(actionIcons.length).toBeGreaterThan(0);
    actionIcons.forEach((icon) => expect(icon).toHaveAttribute("aria-hidden", "true"));
  });

  it("reports drag-and-drop reorder indices using the underlying layer order", () => {
    const onMove = vi.fn();
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: vi.fn((key: string, value: string) => data.set(key, value)),
      getData: vi.fn((key: string) => data.get(key) ?? ""),
    };

    render(
      <LayerList
        layers={[
          createLayer("node-1", ToolType.Rectangle, {}),
          createLayer("node-2", ToolType.Text, { text: "Caption" }),
        ]}
        selectedId={null}
        selectedIds={[]}
        onSelect={vi.fn()}
        onMove={onMove}
        onToggleVisibility={vi.fn()}
        onToggleLock={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const bottomLayerItem = screen.getByText("Rectangle 1").closest(".layer-item");
    const topLayerItem = screen.getByText("Caption").closest(".layer-item");

    expect(bottomLayerItem).not.toBeNull();
    expect(topLayerItem).not.toBeNull();

    fireEvent.dragStart(bottomLayerItem!, { dataTransfer });
    fireEvent.dragOver(topLayerItem!, { dataTransfer });
    fireEvent.drop(topLayerItem!, { dataTransfer });

    expect(dataTransfer.setData).toHaveBeenCalledWith("text/plain", "0");
    expect(onMove).toHaveBeenCalledWith(0, 1);
  });

  it("uses native Tab order and explicit arrow, selection, and reorder keys", () => {
    const onSelect = vi.fn();
    const onMove = vi.fn();

    render(
      <LayerList
        layers={[
          createLayer("node-1", ToolType.Rectangle, {}),
          createLayer("node-2", ToolType.Text, { text: "Caption" }),
          createLayer("node-3", ToolType.Ellipse, {}),
        ]}
        selectedId="node-2"
        selectedIds={["node-2"]}
        onSelect={onSelect}
        onMove={onMove}
        onToggleVisibility={vi.fn()}
        onToggleLock={vi.fn()}
        onRemove={vi.fn()}
      />
    );

    const top = screen.getByRole("button", { name: /Ellipse 3/ });
    const middle = screen.getByRole("button", { name: /Caption/ });
    const bottom = screen.getByRole("button", { name: /Rectangle 1/ });

    expect(middle).toHaveAttribute("aria-pressed", "true");
    expect(middle).toHaveAttribute("tabindex", "0");
    expect(top).toHaveAttribute("tabindex", "-1");

    act(() => top.focus());
    fireEvent.keyDown(top, { key: "ArrowDown" });
    expect(middle).toHaveFocus();

    fireEvent.keyDown(middle, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("node-2", { additive: false });

    fireEvent.keyDown(middle, { key: "Enter", metaKey: true });
    expect(onSelect).toHaveBeenLastCalledWith("node-2", { additive: true });

    fireEvent.keyDown(middle, { key: "ArrowUp", altKey: true });
    expect(onMove).toHaveBeenCalledWith(1, 2);
    expect(screen.getByRole("status")).toHaveTextContent("Layer moved up");

    fireEvent.keyDown(middle, { key: "End" });
    expect(bottom).toHaveFocus();
  });
});
