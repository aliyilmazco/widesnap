import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Toolbar } from "@/editor/components/Toolbar";
import { ToolPalette } from "@/editor/components/ToolPalette";
import { StatusBar } from "@/editor/components/StatusBar";
import { ToolType } from "@/shared/types";
import { DEFAULT_TOOL_SETTINGS } from "@/editor/toolSettings";

describe("editor shell controls", () => {
  it("disables toolbar editing controls when no capture is loaded", () => {
    render(
      <Toolbar
        activeTool={ToolType.Select}
        canUndo={false}
        canRedo={false}
        hasImage={false}
        layerCount={0}
        theme="dark"
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onExport={vi.fn()}
        onCopy={vi.fn()}
        onThemeToggle={vi.fn()}
        onShortcutsOpen={vi.fn()}
      />
    );

    expect(
      screen.getByText("Load a capture to start annotating, copying and exporting from the editor.")
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "WideSnap" })).toBeInTheDocument();

    const { container: paletteContainer } = render(
      <ToolPalette
        activeTool={ToolType.Rectangle}
        toolSettings={DEFAULT_TOOL_SETTINGS}
        hasImage={false}
        onToolChange={vi.fn()}
        onSettingsChange={vi.fn()}
      />
    );

    expect(screen.getByTitle("Select (V)")).toBeDisabled();
    expect(screen.getByTitle("Rectangle (R)")).toBeDisabled();
    expect(screen.getByTitle("Number Label (N)")).toBeDisabled();
    const customColorInput = paletteContainer.querySelector<HTMLInputElement>(
      ".tool-settings-color-picker",
    );
    expect(customColorInput).not.toBeNull();
    expect(customColorInput).toBeDisabled();
    expect(customColorInput?.closest("label")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(customColorInput?.closest("label")).toHaveClass("is-disabled");
    expect(screen.getByRole("complementary", { name: "Annotation tools" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Shape settings" })).toBeInTheDocument();
  });

  it("shows loading copy while the editor is restoring a capture", () => {
    render(
      <Toolbar
        activeTool={ToolType.Select}
        canUndo={false}
        canRedo={false}
        hasImage={false}
        isRestoring
        layerCount={0}
        theme="dark"
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onExport={vi.fn()}
        onCopy={vi.fn()}
        onThemeToggle={vi.fn()}
        onShortcutsOpen={vi.fn()}
      />
    );

    expect(screen.getByText("Opening capture and preparing the canvas.")).toBeInTheDocument();
  });

  it("offers contextual quick settings without mutating a selected layer", () => {
    const onSettingsChange = vi.fn();

    render(
      <ToolPalette
        activeTool={ToolType.NumberLabel}
        toolSettings={DEFAULT_TOOL_SETTINGS}
        hasImage
        onToolChange={vi.fn()}
        onSettingsChange={onSettingsChange}
      />
    );

    screen.getByRole("button", { name: "Marker Size 48px" }).click();
    expect(onSettingsChange).toHaveBeenCalledWith({ markerRadius: 24 });
    expect(screen.getByRole("group", { name: "Marker settings" })).toBeInTheDocument();
  });

  it.each([ToolType.Select, ToolType.Crop])(
    "does not render empty Quick Settings for %s",
    (activeTool) => {
      render(
        <ToolPalette
          activeTool={activeTool}
          toolSettings={DEFAULT_TOOL_SETTINGS}
          hasImage
          onToolChange={vi.fn()}
          onSettingsChange={vi.fn()}
        />
      );

      expect(screen.queryByLabelText(/Quick settings/i)).not.toBeInTheDocument();
    },
  );

  it("keeps the selected shape fill mode when its quick color changes", () => {
    const onSettingsChange = vi.fn();

    render(
      <ToolPalette
        activeTool={ToolType.Rectangle}
        toolSettings={{
          ...DEFAULT_TOOL_SETTINGS,
          strokeColor: "#FF0000",
          fillColor: "#FF0000",
        }}
        hasImage
        onToolChange={vi.fn()}
        onSettingsChange={onSettingsChange}
      />
    );

    screen.getByRole("button", { name: "Quick colors #0099FF" }).click();
    expect(onSettingsChange).toHaveBeenCalledWith({
      strokeColor: "#0099FF",
      fillColor: "#0099FF",
    });
    expect(screen.getByRole("group", { name: "Quick colors" })).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Quick colors" })).not.toBeInTheDocument();
  });

  it("opens the eyedropper and applies sampled color when supported", async () => {
    const onSettingsChange = vi.fn();
    const openMock = vi.fn().mockResolvedValue({ sRGBHex: "#123456" });
    vi.stubGlobal("EyeDropper", class MockEyeDropper {
      open = openMock;
    });

    render(
      <ToolPalette
        activeTool={ToolType.Rectangle}
        toolSettings={DEFAULT_TOOL_SETTINGS}
        hasImage
        onToolChange={vi.fn()}
        onSettingsChange={onSettingsChange}
      />
    );

    const eyeDropperBtn = screen.getByRole("button", { name: "Pick color from screen" });
    eyeDropperBtn.click();

    await vi.waitFor(() => {
      expect(openMock).toHaveBeenCalled();
      expect(onSettingsChange).toHaveBeenCalledWith({
        strokeColor: "#123456",
        fillColor: "transparent",
      });
    });

    vi.unstubAllGlobals();
  });

  it("disables status bar zoom controls until an image is available", () => {
    const { container } = render(
      <StatusBar
        zoom={1}
        onZoomChange={vi.fn()}
        onFitView={vi.fn()}
        onActualSize={vi.fn()}
        onFocusSelection={vi.fn()}
        imageWidth={0}
        imageHeight={0}
        layerCount={0}
        activeTool={ToolType.Select}
        selectedLayer={null}
        selectedCount={0}
      />
    );

    expect(screen.getByRole("button", { name: "100%" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Fit" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Focus" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
    expect(screen.getByText("Capture or reopen a screenshot to enable editing controls.")).toBeInTheDocument();
    expect(container.querySelectorAll(".statusbar-section")).toHaveLength(3);
    expect(container.querySelector(".statusbar-section-document")).toBeInTheDocument();
    expect(container.querySelector(".statusbar-section-context")).toBeInTheDocument();
    expect(container.querySelector(".statusbar-section-view")).toBeInTheDocument();
  });

  it("keeps focus visible but disabled until a layer is selected", () => {
    render(
      <StatusBar
        zoom={1}
        onZoomChange={vi.fn()}
        onFitView={vi.fn()}
        onActualSize={vi.fn()}
        onFocusSelection={vi.fn()}
        imageWidth={1440}
        imageHeight={900}
        layerCount={2}
        activeTool={ToolType.Select}
        selectedLayer={null}
        selectedCount={0}
      />
    );

    expect(screen.getByRole("button", { name: "Focus" })).toBeDisabled();
  });
});
