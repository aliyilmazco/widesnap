import { fireEvent, render, screen } from "@testing-library/react";
import type { MouseEventHandler, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { CanvasNodeRenderer, type CanvasNodeCommonProps } from "@/editor/components/CanvasNodeRenderer";
import { ToolType, type AnnotationNode } from "@/shared/types";
import { createObscuredRegion } from "@/editor/blurUtils";

vi.mock("@/editor/blurUtils", () => ({
  createPixelatedRegion: vi.fn(() => document.createElement("canvas")),
  createSmoothBlurRegion: vi.fn(() => document.createElement("canvas")),
  createObscuredRegion: vi.fn(() => document.createElement("canvas")),
}));

vi.mock("react-konva", () => {
  const createKonvaNode = (name: string) => {
    return function MockKonvaNode({
      children,
      ...props
    }: {
      children?: ReactNode;
      [key: string]: unknown;
    }) {
      const serializableProps = Object.fromEntries(
        Object.entries(props).filter(([, value]) => typeof value !== "function" && value !== undefined)
      );

      return (
        <div
          data-testid={name}
          data-props={JSON.stringify(serializableProps)}
          onDoubleClick={props.onDblClick as MouseEventHandler<HTMLDivElement> | undefined}
        >
          {children}
        </div>
      );
    };
  };

  return {
    Arrow: createKonvaNode("Arrow"),
    Circle: createKonvaNode("Circle"),
    Ellipse: createKonvaNode("Ellipse"),
    Group: createKonvaNode("Group"),
    Image: createKonvaNode("Image"),
    Line: createKonvaNode("Line"),
    Rect: createKonvaNode("Rect"),
    Shape: createKonvaNode("Shape"),
    Text: createKonvaNode("Text"),
  };
});

function createCommonProps(id = "node-1"): CanvasNodeCommonProps {
  return {
    id,
    draggable: true,
    onClick: vi.fn(),
    onDragEnd: vi.fn(),
    onDragMove: vi.fn(),
    onDragStart: vi.fn(),
    onTransformStart: vi.fn(),
    onTransformEnd: vi.fn(),
  };
}

function createNode(node: Partial<AnnotationNode> & Pick<AnnotationNode, "type" | "attrs">): AnnotationNode {
  return {
    id: "node-1",
    name: `${node.type}-node-1`,
    visible: true,
    locked: false,
    ...node,
  } as AnnotationNode;
}

describe("CanvasNodeRenderer", () => {
  it("renders each visible annotation branch through Konva primitives", () => {
    const image = new Image();
    image.width = 4000;
    image.height = 4000;
    const onOpenTextEditor = vi.fn();
    const nodes: AnnotationNode[] = [
      createNode({ id: "freehand", type: ToolType.Freehand, attrs: { points: [0, 0, 10, 10], stroke: "#111", strokeWidth: 3 } }),
      createNode({ id: "arrow", type: ToolType.Arrow, attrs: { points: [1, 2, 30, 40], stroke: "#222", strokeWidth: 4, fill: "#222" } }),
      createNode({ id: "rect", type: ToolType.Rectangle, attrs: { x: 10, y: 12, width: 80, height: 44, stroke: "#333", strokeWidth: 2, fill: "transparent" } }),
      createNode({ id: "ellipse", type: ToolType.Ellipse, attrs: { x: 50, y: 60, radiusX: 20, radiusY: 10, stroke: "#444", fill: "#eee" } }),
      createNode({ id: "text", type: ToolType.Text, attrs: { x: 5, y: 6, text: "Hello", fontSize: 18, fill: "#555", backgroundFill: "#000000" } }),
      createNode({ id: "highlight", type: ToolType.Highlight, attrs: { x: 4, y: 8, width: 90, height: 16, fill: "#fbbf24", opacity: 0.3 } }),
      createNode({ id: "spotlight", type: ToolType.Spotlight, attrs: { x: 10, y: 10, width: 100, height: 100, opacity: 0.7, cornerRadius: 12 } }),
      createNode({ id: "magnifier", type: ToolType.Magnifier, attrs: { x: 40, y: 40, radius: 50, zoomFactor: 2 } }),
      createNode({ id: "stamp", type: ToolType.Stamp, attrs: { x: 30, y: 30, radius: 28, stampKind: "check" } }),
      createNode({ id: "blur", type: ToolType.Blur, attrs: { x: 14, y: 18, width: 64, height: 32, blurIntensity: 12 } }),
      createNode({ id: "label", type: ToolType.NumberLabel, attrs: { x: 20, y: 22, number: 7, radius: 18, fill: "#f97316", textFill: "#fff" } }),
      createNode({ id: "measure", type: ToolType.Measure, attrs: { points: [0, 0, 30, 40], stroke: "#f97316", strokeWidth: 2, dash: [5, 5] } }),
    ];

    render(
      <>
        {nodes.map((node) => (
          <CanvasNodeRenderer
            key={node.id}
            node={node}
            sourceImage={image}
            commonProps={createCommonProps(node.id)}
            onOpenTextEditor={onOpenTextEditor}
          />
        ))}
      </>
    );

    expect(screen.getByTestId("Arrow")).toBeInTheDocument();
    expect(screen.getByTestId("Ellipse")).toBeInTheDocument();
    expect(screen.getByTestId("Shape")).toBeInTheDocument();
    expect(screen.getAllByTestId("Circle").length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByTestId("Line")).toHaveLength(2);
    expect(screen.getAllByTestId("Rect").length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByTestId("Text").length).toBeGreaterThanOrEqual(4);
    expect(createObscuredRegion).toHaveBeenCalledWith(image, 14, 18, 64, 32, 12, "pixelate");

    const arrowProps = JSON.parse(screen.getByTestId("Arrow").dataset.props ?? "{}") as {
      pointerLength: number;
      pointerWidth: number;
    };
    expect(arrowProps).toMatchObject({ pointerLength: 13.333333333333332, pointerWidth: 13.333333333333332 });
  });

  it("opens the inline text editor on text double click", () => {
    const onOpenTextEditor = vi.fn();
    const node = createNode({
      id: "text-layer",
      type: ToolType.Text,
      attrs: { x: 10, y: 12, text: "Editable", fontSize: 24 },
    });

    render(
      <CanvasNodeRenderer
        node={node}
        sourceImage={null}
        commonProps={createCommonProps(node.id)}
        onOpenTextEditor={onOpenTextEditor}
      />
    );

    fireEvent.doubleClick(screen.getByTestId("Text"));

    expect(onOpenTextEditor).toHaveBeenCalledWith("text-layer", node.attrs);
  });

  it("centers a multi-digit number label inside its effective circle", () => {
    render(
      <CanvasNodeRenderer
        node={createNode({
          type: ToolType.NumberLabel,
          attrs: { x: 20, y: 22, number: 10, radius: 16, fill: "#f97316", textFill: "#fff" },
        })}
        sourceImage={null}
        commonProps={createCommonProps()}
        onOpenTextEditor={vi.fn()}
      />
    );

    const circleProps = JSON.parse(screen.getByTestId("Circle").dataset.props ?? "{}") as { radius: number };
    const textProps = JSON.parse(screen.getByTestId("Text").dataset.props ?? "{}") as Record<string, unknown>;

    expect(circleProps.radius).toBeGreaterThan(16);
    expect(textProps).toMatchObject({
      text: "10",
      x: -circleProps.radius,
      y: -circleProps.radius,
      width: circleProps.radius * 2,
      height: circleProps.radius * 2,
      align: "center",
      verticalAlign: "middle",
    });
    expect(textProps).not.toHaveProperty("offsetX");
    expect(textProps).not.toHaveProperty("offsetY");
  });

  it("presents rotation from the shared pivot and keeps rotated blur pixels aligned to image coordinates", () => {
    const image = new Image();
    image.width = 100;
    image.height = 100;
    render(
      <>
        <CanvasNodeRenderer
          node={createNode({
            id: "rotated-rectangle",
            type: ToolType.Rectangle,
            attrs: { x: 10, y: 20, width: 80, height: 40, rotation: 30 },
          })}
          sourceImage={image}
          commonProps={createCommonProps("rotated-rectangle")}
          onOpenTextEditor={vi.fn()}
        />
        <CanvasNodeRenderer
          node={createNode({
            id: "rotated-blur",
            type: ToolType.Blur,
            attrs: { x: 10, y: 20, width: 40, height: 20, rotation: 90 },
          })}
          sourceImage={image}
          commonProps={createCommonProps("rotated-blur")}
          onOpenTextEditor={vi.fn()}
        />
      </>,
    );

    const groupProps = screen.getAllByTestId("Group").map((group) =>
      JSON.parse(group.dataset.props ?? "{}") as Record<string, unknown>,
    );
    expect(groupProps).toContainEqual(expect.objectContaining({ id: "rotated-rectangle", x: 50, y: 40, rotation: 30 }));
    expect(groupProps).toContainEqual(expect.objectContaining({ id: "rotated-blur", x: 30, y: 30, rotation: 90 }));
    expect(groupProps).toContainEqual(expect.objectContaining({ clipX: -20, clipY: -10, clipWidth: 40, clipHeight: 20 }));
    expect(createObscuredRegion).toHaveBeenLastCalledWith(
      image,
      20,
      10,
      20,
      40,
      10,
      "pixelate",
    );
    const blurImageGroup = groupProps.find((props) => props.rotation === -90);
    expect(blurImageGroup?.x).toBeCloseTo(-20);
    expect(blurImageGroup?.y).toBeCloseTo(10);
  });

  it("normalizes reverse-drawn blur geometry and marks its boundary as export-only chrome", () => {
    const image = new Image();
    image.width = 128;
    image.height = 128;
    render(
      <CanvasNodeRenderer
        node={createNode({
          id: "reverse-blur",
          type: ToolType.Blur,
          attrs: {
            x: 96,
            y: 80,
            width: -72,
            height: -48,
            blurIntensity: 12,
            blurMode: "blur",
          },
        })}
        sourceImage={image}
        commonProps={createCommonProps("reverse-blur")}
        onOpenTextEditor={vi.fn()}
      />,
    );

    expect(createObscuredRegion).toHaveBeenLastCalledWith(
      image,
      24,
      32,
      72,
      48,
      12,
      "blur",
    );
    const groupProps = screen.getAllByTestId("Group").map((group) =>
      JSON.parse(group.dataset.props ?? "{}") as Record<string, unknown>,
    );
    expect(groupProps).toContainEqual(expect.objectContaining({
      clipX: -36,
      clipY: -24,
      clipWidth: 72,
      clipHeight: 48,
    }));
    const blurBoundary = screen.getAllByTestId("Rect")
      .map((rect) => JSON.parse(rect.dataset.props ?? "{}") as Record<string, unknown>)
      .find((props) => JSON.stringify(props.dash) === JSON.stringify([4, 4]));
    expect(blurBoundary).toMatchObject({
      name: "editor-blur-boundary",
      x: -36,
      y: -24,
      width: 72,
      height: 48,
    });
  });

  it("intersects rotated blur sampling with the source image before allocating its canvas", () => {
    const image = new Image();
    image.width = 100;
    image.height = 50;
    render(
      <CanvasNodeRenderer
        node={createNode({
          id: "edge-rotated-blur",
          type: ToolType.Blur,
          attrs: {
            x: 80,
            y: 40,
            width: 40,
            height: 20,
            rotation: 45,
            blurIntensity: 12,
            blurMode: "blur",
          },
        })}
        sourceImage={image}
        commonProps={createCommonProps("edge-rotated-blur")}
        onOpenTextEditor={vi.fn()}
      />,
    );

    expect(createObscuredRegion).toHaveBeenLastCalledWith(
      image,
      78,
      28,
      22,
      22,
      12,
      "blur",
    );
  });

  it("does not render hidden layers or blur regions without a source image", () => {
    const { container, rerender } = render(
      <CanvasNodeRenderer
        node={createNode({ visible: false, type: ToolType.Rectangle, attrs: { x: 0, y: 0, width: 20, height: 20 } })}
        sourceImage={null}
        commonProps={createCommonProps()}
        onOpenTextEditor={vi.fn()}
      />
    );

    expect(container).toBeEmptyDOMElement();

    rerender(
      <CanvasNodeRenderer
        node={createNode({ type: ToolType.Blur, attrs: { x: 0, y: 0, width: 20, height: 20 } })}
        sourceImage={null}
        commonProps={createCommonProps()}
        onOpenTextEditor={vi.fn()}
      />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("renders rectangle with corner radius and arrow with double-head and dashed styles", () => {
    const image = new Image();
    render(
      <>
        <CanvasNodeRenderer
          node={createNode({
            id: "round-rect",
            type: ToolType.Rectangle,
            attrs: { x: 10, y: 10, width: 50, height: 30, cornerRadius: 12 },
          })}
          sourceImage={image}
          commonProps={createCommonProps("round-rect")}
          onOpenTextEditor={vi.fn()}
        />
        <CanvasNodeRenderer
          node={createNode({
            id: "double-arrow",
            type: ToolType.Arrow,
            attrs: { points: [0, 0, 50, 50], arrowEnd: "double", dash: [8, 6] },
          })}
          sourceImage={image}
          commonProps={createCommonProps("double-arrow")}
          onOpenTextEditor={vi.fn()}
        />
      </>,
    );

    const rectProps = JSON.parse(screen.getByTestId("Rect").dataset.props ?? "{}");
    expect(rectProps.cornerRadius).toBe(12);

    const arrowProps = JSON.parse(screen.getByTestId("Arrow").dataset.props ?? "{}");
    expect(arrowProps.pointerAtBeginning).toBe(true);
    expect(arrowProps.dash).toEqual([8, 6]);
  });
});
