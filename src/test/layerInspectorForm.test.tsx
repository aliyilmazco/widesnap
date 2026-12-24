import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToolType, type AnnotationNode } from "@/shared/types";
import { LayerInspectorForm } from "@/editor/components/LayerInspectorForm";

function makeLayer(type: AnnotationNode["type"], attrs: AnnotationNode["attrs"]): AnnotationNode {
  return { id: "n1", type, name: "Layer 1", visible: true, locked: false, attrs };
}

function setup(layer: AnnotationNode, layerLabel = "Rectangle") {
  const onChangeAttrs = vi.fn();
  const onRename = vi.fn();
  const { container } = render(
    <LayerInspectorForm
      layer={layer}
      layerLabel={layerLabel}
      onChangeAttrs={onChangeAttrs}
      onRename={onRename}
    />
  );
  return { onChangeAttrs, onRename, container };
}

// ColorField / RangeField labels also contain a value span, so query the raw
// input types instead of relying on label-text association.
function colorInput(container: HTMLElement, index = 0): HTMLInputElement {
  return container.querySelectorAll<HTMLInputElement>('input[type="color"]')[index];
}

function rangeInput(container: HTMLElement): HTMLInputElement {
  return container.querySelector<HTMLInputElement>('input[type="range"]')!;
}

function commitNumber(labelText: string, value: string) {
  const input = screen.getByLabelText(labelText);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe("LayerInspectorForm", () => {
  it("renders and edits geometry, stroke, fill mode, and name for a rectangle", () => {
    const layer = makeLayer(ToolType.Rectangle, {
      x: 10,
      y: 20,
      width: 100,
      height: 60,
      stroke: "#3366ff",
      fill: "transparent",
      strokeWidth: 2,
    });
    const { onChangeAttrs, onRename, container } = setup(layer);

    // Outline-only note appears for a transparent fill.
    expect(screen.getByText("Outline only")).toBeInTheDocument();

    commitNumber("X", "55");
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { x: 55 }, "Move rectangle");

    commitNumber("Y", "30");
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { y: 30 }, "Move rectangle");

    commitNumber("Height", "80");
    expect(onChangeAttrs).toHaveBeenCalledWith(
      "n1",
      { x: 10, y: 10, width: 100, height: 80, rotation: 0 },
      "Resize rectangle",
    );

    fireEvent.click(screen.getByRole("button", { name: "Solid" }));
    expect(onChangeAttrs).toHaveBeenCalledWith(
      "n1",
      expect.objectContaining({ fill: expect.any(String) }),
      "Adjust rectangle fill"
    );

    fireEvent.change(colorInput(container, 0), { target: { value: "#00ff00" } });
    const strokeCall = onChangeAttrs.mock.calls.find((call) => call[2] === "Change rectangle color");
    expect(strokeCall?.[1]).toEqual(expect.objectContaining({ stroke: "#00ff00", fill: expect.any(String) }));

    const nameInput = screen.getByLabelText("Layer Name");
    fireEvent.change(nameInput, { target: { value: "Renamed" } });
    fireEvent.blur(nameInput);
    expect(onRename).toHaveBeenCalledWith("n1", "Renamed");
  });

  it("edits text color and content for a text layer", () => {
    const layer = makeLayer(ToolType.Text, { x: 0, y: 0, text: "Hello", fill: "#111111", fontSize: 20 });
    const { onChangeAttrs, container } = setup(layer, "Text");

    fireEvent.change(colorInput(container, 0), { target: { value: "#abcdef" } });
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { fill: "#abcdef" }, "Change text color");

    const textarea = screen.getByLabelText("Copy");
    fireEvent.change(textarea, { target: { value: "Updated" } });
    fireEvent.blur(textarea);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { text: "Updated" }, "Edit text");

    const fontSize = rangeInput(container);
    fireEvent.change(fontSize, { target: { value: "30" } });
    fireEvent.blur(fontSize);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { fontSize: 30 }, "Resize text");
  });

  it("sets both stroke and fill color for an arrow layer", () => {
    const layer = makeLayer(ToolType.Arrow, { points: [0, 0, 10, 10], stroke: "#222222", fill: "#222222", strokeWidth: 3 });
    const { onChangeAttrs, container } = setup(layer, "Arrow");

    fireEvent.change(colorInput(container, 0), { target: { value: "#ff8800" } });
    expect(onChangeAttrs).toHaveBeenCalledWith(
      "n1",
      { stroke: "#ff8800", fill: "#ff8800" },
      "Change arrow color"
    );

    const range = rangeInput(container);
    fireEvent.change(range, { target: { value: "8" } });
    fireEvent.blur(range);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { strokeWidth: 8 }, "Adjust arrow stroke");
  });

  it("edits radii for an ellipse layer", () => {
    const layer = makeLayer(ToolType.Ellipse, { x: 0, y: 0, radiusX: 30, radiusY: 20, stroke: "#123456", fill: "#123456" });
    const { onChangeAttrs } = setup(layer, "Ellipse");

    commitNumber("Radius X", "45");
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { radiusX: 45 }, "Resize ellipse");

    commitNumber("Radius Y", "25");
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { radiusY: 25 }, "Resize ellipse");
  });

  it("uses the default stroke-only branch for a freehand layer", () => {
    const layer = makeLayer(ToolType.Freehand, { points: [0, 0, 5, 5], stroke: "#654321", strokeWidth: 4 });
    const { onChangeAttrs, container } = setup(layer, "Freehand");

    fireEvent.change(colorInput(container, 0), { target: { value: "#0a0b0c" } });
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { stroke: "#0a0b0c" }, "Change freehand color");
  });

  it("edits tint and opacity for a highlight layer", () => {
    const layer = makeLayer(ToolType.Highlight, { x: 0, y: 0, width: 50, height: 20, fill: "#ffee00", opacity: 0.4 });
    const { onChangeAttrs, container } = setup(layer, "Highlight");

    fireEvent.change(colorInput(container, 0), { target: { value: "#00ffaa" } });
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { fill: "#00ffaa" }, "Change highlight fill");

    const opacity = rangeInput(container);
    fireEvent.change(opacity, { target: { value: "0.8" } });
    fireEvent.blur(opacity);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { opacity: 0.8 }, "Adjust highlight opacity");
  });

  it("edits blur intensity for a blur layer", () => {
    const layer = makeLayer(ToolType.Blur, { x: 0, y: 0, width: 40, height: 40, blurIntensity: 8 });
    const { onChangeAttrs, container } = setup(layer, "Blur");

    const range = rangeInput(container);
    fireEvent.change(range, { target: { value: "16" } });
    fireEvent.blur(range);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { blurIntensity: 16 }, "Adjust blur intensity");
  });

  it("edits the marker number for a number-label layer", () => {
    const layer = makeLayer(ToolType.NumberLabel, { x: 0, y: 0, number: 3, fill: "#334455" });
    const { onChangeAttrs, container } = setup(layer, "Marker");

    commitNumber("Marker Number", "7");
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { number: 7 }, "Change marker number");

    const size = rangeInput(container);
    expect(size).toHaveAttribute("min", "8");
    expect(size).toHaveAttribute("max", "80");
    expect(screen.getByText("32px")).toBeInTheDocument();

    fireEvent.change(size, { target: { value: "24" } });
    fireEvent.blur(size);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { radius: 24 }, "Resize marker");
  });

  it("clamps out-of-range marker sizes to the slider endpoints", () => {
    const layer = makeLayer(ToolType.NumberLabel, { x: 0, y: 0, number: 3, radius: 100 });
    const { container } = setup(layer, "Marker");

    expect(rangeInput(container)).toHaveValue("80");
    expect(screen.getByText("160px")).toBeInTheDocument();
  });

  it("shows shared width, height, and angle controls for every annotation type", () => {
    const annotationLayers: AnnotationNode[] = [
      makeLayer(ToolType.Rectangle, { x: 0, y: 0, width: 30, height: 20 }),
      makeLayer(ToolType.Ellipse, { x: 20, y: 20, radiusX: 15, radiusY: 10 }),
      makeLayer(ToolType.Text, { x: 0, y: 0, text: "Text", fontSize: 20 }),
      makeLayer(ToolType.NumberLabel, { x: 20, y: 20, number: 1, radius: 16 }),
      makeLayer(ToolType.Freehand, { points: [0, 0, 30, 20] }),
      makeLayer(ToolType.Arrow, { points: [0, 0, 30, 20] }),
      makeLayer(ToolType.Measure, { points: [0, 0, 30, 20] }),
      makeLayer(ToolType.Highlight, { x: 0, y: 0, width: 30, height: 20 }),
      makeLayer(ToolType.Blur, { x: 0, y: 0, width: 30, height: 20 }),
    ];

    annotationLayers.forEach((layer) => {
      const view = render(
        <LayerInspectorForm layer={layer} layerLabel="Layer" onChangeAttrs={vi.fn()} onRename={vi.fn()} />,
      );
      expect(screen.getByLabelText("Width")).toBeInTheDocument();
      expect(screen.getByLabelText("Height")).toBeInTheDocument();
      expect(screen.getByLabelText("Angle (degrees)")).toBeInTheDocument();
      view.unmount();
    });
  });

  it("commits an exact angle on Enter and restores it on Escape or invalid input", () => {
    const layer = makeLayer(ToolType.Rectangle, { x: 0, y: 0, width: 20, height: 20, rotation: 15 });
    const { onChangeAttrs } = setup(layer);
    const input = screen.getByLabelText("Angle (degrees)");

    input.focus();
    fireEvent.change(input, { target: { value: "42" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { rotation: 42 }, "Rotate rectangle");

    input.focus();
    fireEvent.change(input, { target: { value: "99" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveValue(15);

    input.focus();
    fireEvent.change(input, { target: { value: "invalid" } });
    fireEvent.blur(input);
    expect(onChangeAttrs).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue(15);
  });

  it("triggers EyeDropper when supported and available in ColorField", async () => {
    const openMock = vi.fn().mockResolvedValue({ sRGBHex: "#123456" });
    const OriginalEyeDropper = (window as unknown as { EyeDropper?: unknown }).EyeDropper;
    (window as unknown as { EyeDropper?: unknown }).EyeDropper = class {
      open = openMock;
    };

    const layer = makeLayer(ToolType.Text, { x: 0, y: 0, text: "Sample", fill: "#000000" });
    const { onChangeAttrs } = setup(layer, "Text");

    const eyeDropperBtns = screen.getAllByRole("button", { name: "Pick color from screen" });
    expect(eyeDropperBtns[0]).toBeInTheDocument();
    const textColorInput = screen.getByLabelText("Text Color");
    expect(textColorInput.id).not.toBe("");
    expect(textColorInput.closest("label")).toBeNull();
    expect(
      document.querySelector(`label[for="${textColorInput.id}"]`),
    ).toHaveTextContent("Text Color");
    expect(
      document.querySelector(`label[for="${textColorInput.id}"]`),
    ).not.toContainElement(eyeDropperBtns[0]);

    await fireEvent.click(eyeDropperBtns[0]);
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { fill: "#123456" }, "Change text color");

    (window as unknown as { EyeDropper?: unknown }).EyeDropper = OriginalEyeDropper;
  });

  it("renders spotlight controls and commits dim opacity and corner radius", () => {
    const layer = makeLayer(ToolType.Spotlight, { x: 10, y: 20, width: 100, height: 80, opacity: 0.6, cornerRadius: 8 });
    const { onChangeAttrs } = setup(layer, "Spotlight");

    const sliders = screen.getAllByRole("slider");
    expect(sliders.length).toBeGreaterThanOrEqual(2);

    const cornerRadiusSlider = screen.getByRole("slider", { name: /Corner radius/i });
    fireEvent.change(cornerRadiusSlider, { target: { value: "16" } });
    fireEvent.blur(cornerRadiusSlider);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { cornerRadius: 16 }, "Adjust corner radius");

    const opacitySlider = screen.getByRole("slider", { name: /Dim opacity/i });
    fireEvent.change(opacitySlider, { target: { value: "0.8" } });
    fireEvent.blur(opacitySlider);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { opacity: 0.8 }, "Adjust spotlight dim opacity");
  });

  it("renders magnifier zoom factor selector and commits zoom updates", () => {
    const layer = makeLayer(ToolType.Magnifier, { x: 50, y: 50, radius: 50, zoomFactor: 2 });
    const { onChangeAttrs } = setup(layer, "Magnifier");

    const zoomBtn = screen.getByRole("button", { name: "3x" });
    fireEvent.click(zoomBtn);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { zoomFactor: 3 }, "Set zoom to 3x");
  });

  it("renders stamp kind selector and commits stamp updates", () => {
    const layer = makeLayer(ToolType.Stamp, { x: 30, y: 30, radius: 28, stampKind: "check" });
    const { onChangeAttrs } = setup(layer, "Stamp");

    const starBtn = screen.getByRole("button", { name: "★" });
    fireEvent.click(starBtn);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { stampKind: "star", fill: "#FBBF24" }, "Change stamp to star");
  });

  it("renders font family selector for text layer and commits changes", () => {
    const layer = makeLayer(ToolType.Text, { x: 0, y: 0, text: "Demo", fontFamily: "sans-serif" });
    const { onChangeAttrs } = setup(layer, "Text");

    const monoBtn = screen.getByRole("button", { name: "Mono" });
    fireEvent.click(monoBtn);
    expect(onChangeAttrs).toHaveBeenCalledWith("n1", { fontFamily: "monospace" }, "Change font family");
  });
});
