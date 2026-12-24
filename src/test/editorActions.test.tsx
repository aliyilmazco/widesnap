import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@/editor/Editor";
import { ToolType } from "@/shared/types";

const storageMocks = vi.hoisted(() => ({
  applyTheme: vi.fn(),
  getSettings: vi.fn(),
  resolveTheme: vi.fn((preference: string) => preference === "system" ? "dark" : preference),
  setTheme: vi.fn(),
  watchSystemTheme: vi.fn(() => vi.fn()),
}));

const messageMocks = vi.hoisted(() => ({
  clearCapturedImage: vi.fn(),
  getCapturedImage: vi.fn(),
}));

const historyMocks = vi.hoisted(() => ({
  getHistoryImage: vi.fn(),
}));

const draftMocks = vi.hoisted(() => ({
  clearEditorDrafts: vi.fn(),
  getEditorDraft: vi.fn(),
  saveEditorDraftImage: vi.fn(),
  saveEditorDraftMeta: vi.fn(),
}));

const exportMocks = vi.hoisted(() => ({
  copyToClipboard: vi.fn(),
  createExportPreviewDataUrl: vi.fn(),
  downloadExport: vi.fn(),
}));

const imageUtilsMocks = vi.hoisted(() => ({
  cropImageDataUrl: vi.fn(),
}));

const canvasMocks = vi.hoisted(() => ({
  lastProps: null as Record<string, unknown> | null,
}));

const fakeStage = { name: "fake-stage" };

const sampleLayer = {
  id: "layer-1",
  type: ToolType.Rectangle,
  name: "Rectangle 1",
  visible: true,
  locked: false,
  attrs: {
    x: 24,
    y: 48,
    width: 180,
    height: 96,
    stroke: "#ff7a18",
    fill: "transparent",
  },
};

class MockImage {
  width = 0;
  height = 0;
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;

  set src(value: string) {
    window.setTimeout(() => {
      if (value.includes("broken")) {
        this.onerror?.();
        return;
      }

      this.width = 1440;
      this.height = 900;
      this.onload?.();
    }, 0);
  }
}

vi.mock("@/shared/storage", () => ({
  applyTheme: storageMocks.applyTheme,
  getSettings: storageMocks.getSettings,
  resolveTheme: storageMocks.resolveTheme,
  setTheme: storageMocks.setTheme,
  watchSystemTheme: storageMocks.watchSystemTheme,
}));

vi.mock("@/shared/messages", () => ({
  clearCapturedImage: messageMocks.clearCapturedImage,
  getCapturedImage: messageMocks.getCapturedImage,
}));

vi.mock("@/shared/history", async () => {
  const actual = await vi.importActual<typeof import("@/shared/history")>("@/shared/history");

  return {
    ...actual,
    getHistoryImage: historyMocks.getHistoryImage,
  };
});

vi.mock("@/shared/editorDraft", () => ({
  clearEditorDrafts: draftMocks.clearEditorDrafts,
  getEditorDraft: draftMocks.getEditorDraft,
  saveEditorDraftImage: draftMocks.saveEditorDraftImage,
  saveEditorDraftMeta: draftMocks.saveEditorDraftMeta,
  saveEditorDraftRevision: (
    restoreId: string,
    revision: { imageUrl: string; snapshot: unknown },
  ) => Promise.all([
    draftMocks.saveEditorDraftImage(restoreId, revision.imageUrl),
    draftMocks.saveEditorDraftMeta(restoreId, revision.snapshot),
  ]).then(() => undefined),
}));

vi.mock("@/editor/export", () => ({
  copyToClipboard: exportMocks.copyToClipboard,
  createExportPreviewDataUrl: exportMocks.createExportPreviewDataUrl,
  downloadExport: exportMocks.downloadExport,
}));

vi.mock("@/editor/imageUtils", async () => {
  const actual = await vi.importActual<typeof import("@/editor/imageUtils")>("@/editor/imageUtils");

  return {
    ...actual,
    cropImageDataUrl: imageUtilsMocks.cropImageDataUrl,
  };
});

vi.mock("@/editor/Canvas", () => ({
  Canvas: (props: Record<string, unknown>) => {
    canvasMocks.lastProps = props;
    const stageRef = props.stageRef as { current: unknown } | undefined;
    if (stageRef && !stageRef.current) {
      stageRef.current = fakeStage;
    }
    return <div data-testid="canvas-mock" />;
  },
}));

vi.mock("@/editor/components/LayerPanel", () => ({
  LayerPanel: () => <aside data-testid="layer-panel-mock" />,
}));

vi.mock("@/editor/components/ExportDialog", () => ({
  ExportDialog: (props: {
    onClose: () => void;
    onExport: (format: string, quality: number, filename: string, appearance: Record<string, unknown>) => Promise<void>;
    onGeneratePreview: (appearance: Record<string, unknown>) => Promise<string | null>;
  }) => (
    <div data-testid="export-dialog-mock">
      <button onClick={() => {
        void props.onExport("png", 0.92, "shot", { preset: "raw" }).then(props.onClose);
      }}>run-export</button>
      <button onClick={() => void props.onGeneratePreview({ preset: "raw" })}>run-preview</button>
      <button onClick={props.onClose}>close-export</button>
    </div>
  ),
}));

async function renderLoadedEditor() {
  window.history.replaceState({}, "", "/editor?captureId=capture-1");
  messageMocks.getCapturedImage.mockResolvedValue("fresh-session-image");

  const view = render(<Editor />);
  expect(await screen.findByText("0 annotations · Select tool active")).toBeInTheDocument();
  return view;
}

describe("Editor actions", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();

    vi.clearAllMocks();
    canvasMocks.lastProps = null;
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    });
    storageMocks.getSettings.mockResolvedValue({ theme: "dark" });
    storageMocks.setTheme.mockResolvedValue(undefined);
    vi.stubGlobal("Image", MockImage);
    messageMocks.getCapturedImage.mockResolvedValue(null);
    messageMocks.clearCapturedImage.mockResolvedValue(undefined);
    historyMocks.getHistoryImage.mockResolvedValue(null);
    draftMocks.getEditorDraft.mockResolvedValue(null);
    draftMocks.clearEditorDrafts.mockResolvedValue(undefined);
    draftMocks.saveEditorDraftImage.mockResolvedValue(true);
    draftMocks.saveEditorDraftMeta.mockResolvedValue(true);
    exportMocks.copyToClipboard.mockResolvedValue(undefined);
    exportMocks.createExportPreviewDataUrl.mockResolvedValue("preview-data-url");
    exportMocks.downloadExport.mockResolvedValue(undefined);
    imageUtilsMocks.cropImageDataUrl.mockResolvedValue("cropped-image-url");
    window.history.replaceState({}, "", "/editor");
  });

  it("keeps export and copy disabled until a capture is loaded", () => {
    render(<Editor />);

    expect(screen.getByRole("main")).toHaveClass("editor");
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Copy to clipboard" })).toBeDisabled();
  });

  it("opens the export dialog, generates a preview, and downloads through it", async () => {
    await renderLoadedEditor();

    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await screen.findByTestId("export-dialog-mock")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "run-preview" }));
    await waitFor(() => {
      expect(exportMocks.createExportPreviewDataUrl).toHaveBeenCalledWith(fakeStage, { width: 1440, height: 900 }, { preset: "raw" });
    });

    fireEvent.click(screen.getByRole("button", { name: "run-export" }));
    await waitFor(() => {
      expect(exportMocks.downloadExport).toHaveBeenCalledWith(
        fakeStage,
        { width: 1440, height: 900 },
        "png",
        0.92,
        "shot",
        { preset: "raw" }
      );
    });
    await waitFor(() => {
      expect(screen.queryByTestId("export-dialog-mock")).not.toBeInTheDocument();
    });
  });

  it("closes the export dialog without exporting", async () => {
    await renderLoadedEditor();

    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(await screen.findByRole("button", { name: "close-export" }));

    await waitFor(() => {
      expect(screen.queryByTestId("export-dialog-mock")).not.toBeInTheDocument();
    });
    expect(exportMocks.downloadExport).not.toHaveBeenCalled();
  });

  it("copies the stage to the clipboard and reports failures", async () => {
    await renderLoadedEditor();
    const copyButton = screen.getByRole("button", { name: "Copy to clipboard" });

    fireEvent.click(copyButton);
    expect(await screen.findByText("Copied to clipboard!")).toBeInTheDocument();
    expect(exportMocks.copyToClipboard).toHaveBeenCalledWith(fakeStage, { width: 1440, height: 900 });

    exportMocks.copyToClipboard.mockRejectedValueOnce(new Error("denied"));
    fireEvent.click(copyButton);
    expect(await screen.findByText("Failed to copy")).toBeInTheDocument();
  });

  it("toggles the editor theme and persists the choice", async () => {
    await renderLoadedEditor();

    const themeButton = await screen.findByRole("button", { name: "Switch to light theme" });
    fireEvent.click(themeButton);

    await waitFor(() => {
      expect(storageMocks.setTheme).toHaveBeenCalledWith("light");
    });
    expect(await screen.findByRole("button", { name: "Switch to dark theme" })).toBeInTheDocument();
  });

  it("opens and closes the shortcuts dialog from the toolbar", async () => {
    await renderLoadedEditor();

    fireEvent.click(screen.getByRole("button", { name: "Open keyboard shortcuts" }));
    expect(await screen.findByText("Editor Shortcuts")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close shortcuts dialog" }));
    await waitFor(() => {
      expect(screen.queryByText("Editor Shortcuts")).not.toBeInTheDocument();
    });
  });

  it("queues fit, actual size, and focus view requests from the status bar", async () => {
    window.history.replaceState({}, "", "/editor?historyId=ss-1");
    draftMocks.getEditorDraft.mockResolvedValue({
      imageUrl: "draft-good-image",
      imageSize: { width: 1440, height: 900 },
      layers: [sampleLayer],
      selectedId: "layer-1",
      selectedIds: ["layer-1"],
      updatedAt: Date.now(),
    });

    render(<Editor />);
    expect(await screen.findByText("1 annotation · Select tool active")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await waitFor(() => {
      expect(canvasMocks.lastProps?.viewRequest).toMatchObject({ mode: "fit" });
    });

    fireEvent.click(screen.getByRole("button", { name: "100%" }));
    await waitFor(() => {
      expect(canvasMocks.lastProps?.viewRequest).toMatchObject({ mode: "actual" });
    });

    fireEvent.click(screen.getByRole("button", { name: "Focus" }));
    await waitFor(() => {
      expect(canvasMocks.lastProps?.viewRequest).toMatchObject({
        mode: "selection",
        bounds: expect.objectContaining({ x: 24, y: 48 }),
      });
    });
  });

  it("applies a crop through the canvas callback and restores it on undo", async () => {
    await renderLoadedEditor();

    await act(async () => {
      await (
        canvasMocks.lastProps?.onCropApply as (rect: { x: number; y: number; w: number; h: number }) => Promise<void>
      )({ x: 10, y: 20, w: 400, h: 300 });
    });

    expect(imageUtilsMocks.cropImageDataUrl).toHaveBeenCalledWith(
      "fresh-session-image",
      expect.objectContaining({ x: 10, y: 20, w: 400, h: 300 })
    );
    await waitFor(() => {
      expect(canvasMocks.lastProps?.imageUrl).toBe("cropped-image-url");
    });

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => {
      expect(canvasMocks.lastProps?.imageUrl).toBe("fresh-session-image");
    });
  });
});
