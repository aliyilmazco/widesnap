import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  CanvasEmptyState,
  CropActions,
  CropGuide,
  SelectionHud,
  SnapGuidesLayer,
} from "@/editor/components/CanvasOverlays";
import { ToolType } from "@/shared/types";

vi.mock("react-konva", () => {
  const MockNode = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const MockLine = (props: Record<string, unknown>) => (
    <div data-testid="konva-line" data-props={JSON.stringify(props)} />
  );
  return {
    Layer: MockNode,
    Line: MockLine,
    Rect: MockNode,
  };
});

describe("CanvasOverlays", () => {
  it("renders the canvas empty state only when requested", () => {
    const { rerender } = render(
      <CanvasEmptyState
        show={false}
        kicker="No capture loaded"
        title="Start from the extension popup."
        copy="Capture a page first."
      />
    );

    expect(screen.queryByText("No capture loaded")).not.toBeInTheDocument();

    rerender(
      <CanvasEmptyState
        show
        artwork="empty-state.svg"
        kicker="No capture loaded"
        title="Start from the extension popup."
        copy="Capture a page first."
      />
    );

    expect(screen.getByText("No capture loaded")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Start from the extension popup." })).toBeInTheDocument();
    expect(screen.getByRole("presentation")).toHaveAttribute("width", "720");
    expect(screen.getByRole("presentation")).toHaveAttribute("height", "420");
  });

  it("hides selected-layer details until the image is loaded", () => {
    const selectedProps = {
      activeTool: ToolType.Select,
      selectedIds: ["layer-1"],
      selectedBounds: { x: 20, y: 24, width: 180, height: 96 },
      selectedLayerType: ToolType.Rectangle,
    };
    const { rerender } = render(<SelectionHud {...selectedProps} hasImage={false} />);

    expect(screen.queryByText("Selected Layer")).not.toBeInTheDocument();

    rerender(<SelectionHud {...selectedProps} hasImage />);

    expect(screen.getByText("Selected Layer")).toBeInTheDocument();
    expect(screen.getByText("180 × 96 · x:20 y:24 · 0°")).toBeInTheDocument();
  });

  it("hides the empty selection card while rendering crop overlays", () => {
    render(
      <>
        <SelectionHud
          hasImage={false}
          activeTool={ToolType.Select}
          selectedIds={[]}
          selectedBounds={null}
          selectedLayerType="layer"
        />
        <CropGuide show />
        <CropActions
          show
          cropRect={{ x: 10, y: 20, w: 300, h: 160 }}
          stagePos={{ x: 2, y: 4 }}
          zoom={1}
          onConfirm={() => {}}
          onCancel={() => {}}
        />
      </>
    );

    expect(screen.queryByText("Selection")).not.toBeInTheDocument();
    expect(screen.getByText("Crop Mode")).toBeInTheDocument();
    expect(screen.getByText("300 × 160")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply Crop" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("renders elevated, zoom-scaled snap guides", () => {
    render(
      <SnapGuidesLayer
        guides={[{ orientation: "vertical", position: 42, kind: "center" }]}
        imageSize={{ width: 320, height: 180 }}
        zoom={2}
      />
    );

    expect(JSON.parse(screen.getByTestId("konva-line").dataset.props ?? "{}")).toMatchObject({
      points: [42, 0, 42, 180],
      stroke: "#F97316",
      opacity: 0.92,
      strokeWidth: 1,
      dash: [5, 2.5],
      shadowColor: "#F97316",
      shadowBlur: 3,
      shadowOpacity: 0.35,
    });
  });
});
