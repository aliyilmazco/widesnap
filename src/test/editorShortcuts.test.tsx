import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

const canvasMocks = vi.hoisted(() => ({
  lastProps: null as Record<string, unknown> | null,
}));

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

const sampleLayerAttrs = {
  x: 24,
  y: 48,
  width: 180,
  height: 96,
  stroke: "#ff7a18",
  fill: "transparent",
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

vi.mock("@/editor/Canvas", () => ({
  Canvas: (props: Record<string, unknown>) => {
    canvasMocks.lastProps = props;
    return <div data-testid="canvas-mock" />;
  },
}));

vi.mock("@/editor/components/LayerPanel", () => ({
  LayerPanel: () => <aside data-testid="layer-panel-mock" />,
}));

describe("Editor keyboard shortcuts", () => {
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
    window.history.replaceState({}, "", "/editor");
  });

  it("keeps image-dependent shortcuts disabled until a capture is loaded", async () => {
    const { container } = render(<Editor />);

    expect(container.querySelector(".tool-btn.active")?.getAttribute("title")).toBe("Select (V)");
    expect(container.querySelector(".statusbar-zoom-value")?.textContent).toBe("100%");

    fireEvent.keyDown(window, { key: "r" });
    fireEvent.keyDown(window, { key: "+", ctrlKey: true });

    expect(container.querySelector(".tool-btn.active")?.getAttribute("title")).toBe("Select (V)");
    expect(container.querySelector(".statusbar-zoom-value")?.textContent).toBe("100%");

    fireEvent.keyDown(window, { key: "?", shiftKey: true });

    expect(await screen.findByText("Editor Shortcuts")).toBeInTheDocument();
  });

  it("falls back to a history image when the draft image is corrupted", async () => {
    window.history.replaceState({}, "", "/editor?historyId=ss-1");
    draftMocks.getEditorDraft.mockResolvedValue({
      imageUrl: "broken-draft-image",
      imageSize: { width: 1440, height: 900 },
      layers: [sampleLayer],
      selectedId: "layer-1",
      selectedIds: ["layer-1"],
      updatedAt: Date.now(),
    });
    historyMocks.getHistoryImage.mockResolvedValue("history-good-image");

    render(<Editor />);

    expect(await screen.findByText("0 annotations · Select tool active")).toBeInTheDocument();
    expect(screen.queryByText("This capture could not be reopened cleanly.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset Draft" })).not.toBeInTheDocument();
  });

  it("keeps the current draft loaded when reset cannot restore the original image", async () => {
    window.history.replaceState({}, "", "/editor?historyId=ss-1");
    draftMocks.getEditorDraft.mockResolvedValue({
      imageUrl: "draft-good-image",
      imageSize: { width: 1440, height: 900 },
      layers: [],
      selectedId: null,
      selectedIds: [],
      updatedAt: Date.now(),
    });
    historyMocks.getHistoryImage.mockResolvedValue("broken-original-image");

    render(<Editor />);

    expect(await screen.findByText("0 annotations · Select tool active")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Reset Draft" }));
    const confirmDialog = screen.getByRole("alertdialog", { name: "Reset this draft?" });
    expect(confirmDialog).toBeInTheDocument();
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Reset Draft" }));

    expect(await screen.findByText("Original capture could not be restored")).toBeInTheDocument();
    expect(within(confirmDialog).getByRole("alert")).toHaveTextContent("The draft could not be reset");
    expect(screen.getByText("0 annotations · Select tool active")).toBeInTheDocument();
  });

  it("durably saves a fresh capture before clearing its handoff", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1");
    messageMocks.getCapturedImage.mockResolvedValue("fresh-session-image");

    render(<Editor />);

    expect(await screen.findByText("0 annotations · Select tool active")).toBeInTheDocument();
    await waitFor(() => {
      expect(draftMocks.saveEditorDraftImage).toHaveBeenCalledWith("capture-1", "fresh-session-image");
    });
    expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalledWith(
      "capture-1",
      expect.objectContaining({
        imageSize: { width: 1440, height: 900 },
        layers: [],
      }),
    );
    vi.clearAllMocks();

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });

    expect(await screen.findByText("Draft already up to date")).toBeInTheDocument();
    expect(draftMocks.saveEditorDraftImage).not.toHaveBeenCalled();
    expect(draftMocks.saveEditorDraftMeta).not.toHaveBeenCalled();
  });

  it("autosaves the first real edit in a fresh capture session", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1");
    messageMocks.getCapturedImage.mockResolvedValue("fresh-session-image");

    render(<Editor />);

    expect(await screen.findByText("0 annotations · Select tool active")).toBeInTheDocument();
    await waitFor(() => expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalled());
    vi.clearAllMocks();

    await act(async () => {
      (canvasMocks.lastProps?.onAddLayer as ((type: ToolType, attrs: Record<string, unknown>) => void) | undefined)?.(
        ToolType.Rectangle,
        sampleLayerAttrs
      );
    });

    expect(draftMocks.saveEditorDraftImage).not.toHaveBeenCalled();
    await waitFor(() => expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalled());
    expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalledWith(
      "capture-1",
      expect.objectContaining({
        layers: [
          expect.objectContaining({
            type: ToolType.Rectangle,
            attrs: expect.objectContaining(sampleLayerAttrs),
          }),
        ],
      }),
      {
        expectedUpdatedAt: expect.any(Number),
      },
    );
  });
});
