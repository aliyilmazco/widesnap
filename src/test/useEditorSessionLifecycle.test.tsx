import { useState } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditorSessionLifecycle } from "@/editor/hooks/useEditorSessionLifecycle";
import {
  DEFAULT_EMPTY_STATE,
  RESTORE_FAILED_EMPTY_STATE,
  getUnavailableCaptureEmptyState,
} from "@/editor/editorSession";
import { ToolType, type AnnotationNode } from "@/shared/types";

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
  saveEditorDraftRevision: vi.fn(),
}));

vi.mock("@/shared/messages", () => ({
  clearCapturedImage: messageMocks.clearCapturedImage,
  getCapturedImage: messageMocks.getCapturedImage,
}));

vi.mock("@/shared/history", () => ({
  getHistoryImage: historyMocks.getHistoryImage,
}));

vi.mock("@/shared/editorDraft", () => ({
  clearEditorDrafts: draftMocks.clearEditorDrafts,
  getEditorDraft: draftMocks.getEditorDraft,
  saveEditorDraftImage: draftMocks.saveEditorDraftImage,
  saveEditorDraftMeta: draftMocks.saveEditorDraftMeta,
  saveEditorDraftRevision: draftMocks.saveEditorDraftRevision,
}));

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

const draftLayer: AnnotationNode = {
  id: "layer-1",
  type: ToolType.Rectangle,
  name: "Rectangle 1",
  visible: true,
  locked: false,
  attrs: { x: 20, y: 30, width: 200, height: 100 },
};

type LifecycleHarnessOptions = Omit<
  Parameters<typeof useEditorSessionLifecycle>[0],
  "imageUrl" | "imageSize" | "setImageUrl" | "setImageSize"
>;

function createOptions(overrides: Partial<LifecycleHarnessOptions> = {}): LifecycleHarnessOptions {
  return {
    layers: [] as AnnotationNode[],
    selectedId: null,
    selectedIds: [] as string[],
    setSelectedIds: vi.fn(),
    clearCommandHistory: vi.fn(),
    onCloseExport: vi.fn(),
    setActiveTool: vi.fn(),
    setLayers: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

function renderLifecycle(options: LifecycleHarnessOptions) {
  return renderHook(() => {
    const [imageUrl, setImageUrl] = useState<string | null>(null);
    const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
    const lifecycle = useEditorSessionLifecycle({
      ...options,
      imageUrl,
      imageSize,
      setImageUrl,
      setImageSize,
    });

    return { ...lifecycle, imageUrl, imageSize };
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

describe("useEditorSessionLifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("Image", MockImage);
    messageMocks.clearCapturedImage.mockResolvedValue(undefined);
    messageMocks.getCapturedImage.mockResolvedValue(null);
    historyMocks.getHistoryImage.mockResolvedValue(null);
    draftMocks.getEditorDraft.mockResolvedValue(null);
    draftMocks.clearEditorDrafts.mockResolvedValue(undefined);
    draftMocks.saveEditorDraftImage.mockResolvedValue(undefined);
    draftMocks.saveEditorDraftMeta.mockResolvedValue(undefined);
    draftMocks.saveEditorDraftRevision.mockImplementation(
      async (
        restoreId: string,
        revision: { imageUrl: string; snapshot: unknown },
      ) => {
        await draftMocks.saveEditorDraftImage(restoreId, revision.imageUrl);
        await draftMocks.saveEditorDraftMeta(restoreId, revision.snapshot);
        return Date.now();
      },
    );
    window.history.replaceState({}, "", "/editor");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("restores an editable draft before the session capture and history image", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1&historyId=history-1");
    draftMocks.getEditorDraft.mockResolvedValue({
      imageUrl: "draft-image",
      imageSize: { width: 1440, height: 900 },
      layers: [draftLayer],
      selectedId: draftLayer.id,
      selectedIds: [draftLayer.id],
      updatedAt: 123,
    });
    messageMocks.getCapturedImage.mockResolvedValue("session-image");
    historyMocks.getHistoryImage.mockResolvedValue("history-image");
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.imageUrl).toBe("draft-image"));
    expect(result.current.imageSize).toEqual({ width: 1440, height: 900 });
    expect(options.setLayers).toHaveBeenCalledWith([draftLayer]);
    expect(options.setSelectedIds).toHaveBeenCalledWith([draftLayer.id], draftLayer.id);
    expect(result.current.hasSavedDraft).toBe(true);
    expect(messageMocks.clearCapturedImage).toHaveBeenCalledWith("capture-1");
  });

  it("adopts durable history without creating a duplicate baseline draft", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1&historyId=history-1");
    messageMocks.getCapturedImage.mockResolvedValue("session-image");
    historyMocks.getHistoryImage.mockResolvedValue("history-image");
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.imageUrl).toBe("history-image"));
    expect(result.current.hasSavedDraft).toBe(false);
    expect(draftMocks.saveEditorDraftRevision).not.toHaveBeenCalled();
    expect(draftMocks.saveEditorDraftImage).not.toHaveBeenCalled();
    expect(draftMocks.saveEditorDraftMeta).not.toHaveBeenCalled();
    expect(messageMocks.clearCapturedImage).toHaveBeenCalledWith("capture-1");
  });

  it("keeps an adopted image when post-adoption handoff cleanup fails", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1");
    messageMocks.getCapturedImage.mockResolvedValue("session-image");
    messageMocks.clearCapturedImage.mockRejectedValue(new Error("storage unavailable"));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.imageUrl).toBe("session-image"));
    await waitFor(() => expect(warning).toHaveBeenCalledOnce());
    expect(result.current.imageSize).toEqual({ width: 1440, height: 900 });
    expect(result.current.draftStatus).not.toBe("error");
  });

  it("retries failed handoff cleanup after a later durable draft revision", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1");
    messageMocks.getCapturedImage.mockResolvedValue("session-image");
    messageMocks.clearCapturedImage
      .mockRejectedValueOnce(new Error("storage unavailable"))
      .mockResolvedValueOnce(undefined);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const options = createOptions();

    const { result, rerender } = renderLifecycle(options);

    await waitFor(() => expect(result.current.imageUrl).toBe("session-image"));
    await waitFor(() => expect(messageMocks.clearCapturedImage).toHaveBeenCalledOnce());

    options.layers = [draftLayer];
    rerender();
    await act(async () => {
      await result.current.saveCurrentDraft({ force: true });
    });

    await waitFor(() => expect(messageMocks.clearCapturedImage).toHaveBeenCalledTimes(2));
    expect(warning).toHaveBeenCalledOnce();
  });

  it("preserves the handoff when the initial durable draft write fails", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1");
    messageMocks.getCapturedImage.mockResolvedValue("session-image");
    draftMocks.saveEditorDraftMeta.mockRejectedValueOnce(new Error("storage unavailable"));
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.imageUrl).toBe("session-image"));
    expect(result.current.draftStatus).toBe("error");
    expect(messageMocks.clearCapturedImage).not.toHaveBeenCalled();
  });

  it("falls back to the history image without restoring draft layers when the draft image is broken", async () => {
    window.history.replaceState({}, "", "/editor?historyId=history-1");
    draftMocks.getEditorDraft.mockResolvedValue({
      imageUrl: "broken-draft-image",
      imageSize: { width: 1440, height: 900 },
      layers: [draftLayer],
      selectedId: draftLayer.id,
      selectedIds: [draftLayer.id],
      updatedAt: 123,
    });
    historyMocks.getHistoryImage.mockResolvedValue("history-image");
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.imageUrl).toBe("history-image"));
    expect(options.setLayers).toHaveBeenCalledWith([]);
    expect(options.setSelectedIds).toHaveBeenCalledWith([], null);
    expect(result.current.hasSavedDraft).toBe(false);
  });

  it("shows the unavailable state for an empty capture session and preserves the handoff key", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1");
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.isRestoring).toBe(false));
    expect(result.current.imageUrl).toBeNull();
    expect(result.current.emptyState).toEqual(
      getUnavailableCaptureEmptyState({ captureId: "capture-1", historyId: null, restoreId: "capture-1" }),
    );
    expect(result.current.draftStatus).toBe("idle");
    expect(options.onCloseExport).toHaveBeenCalledOnce();
    expect(messageMocks.clearCapturedImage).not.toHaveBeenCalled();
  });

  it("leaves a parameter-free empty editor idle without reading session storage", async () => {
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.isRestoring).toBe(false));
    expect(result.current.sessionParams).toEqual({ captureId: null, historyId: null, restoreId: null });
    expect(result.current.emptyState).toEqual(DEFAULT_EMPTY_STATE);
    expect(draftMocks.getEditorDraft).not.toHaveBeenCalled();
    expect(messageMocks.getCapturedImage).not.toHaveBeenCalled();
    expect(historyMocks.getHistoryImage).not.toHaveBeenCalled();
  });

  it("marks a restore as failed when stored candidates exist but none can be loaded", async () => {
    window.history.replaceState({}, "", "/editor?historyId=history-1");
    historyMocks.getHistoryImage.mockResolvedValue("broken-history-image");
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.isRestoring).toBe(false));
    expect(result.current.emptyState).toEqual(RESTORE_FAILED_EMPTY_STATE);
    expect(result.current.draftStatus).toBe("error");
  });

  it("discards the draft and restores the original history image", async () => {
    window.history.replaceState({}, "", "/editor?historyId=history-1");
    draftMocks.getEditorDraft.mockResolvedValue({
      imageUrl: "draft-image",
      imageSize: { width: 1440, height: 900 },
      layers: [draftLayer],
      selectedId: draftLayer.id,
      selectedIds: [draftLayer.id],
      updatedAt: 123,
    });
    historyMocks.getHistoryImage.mockResolvedValue("history-image");
    const options = createOptions({ layers: [draftLayer], selectedId: draftLayer.id, selectedIds: [draftLayer.id] });
    const { result } = renderLifecycle(options);
    await waitFor(() => expect(result.current.imageUrl).toBe("draft-image"));
    vi.clearAllMocks();
    historyMocks.getHistoryImage.mockResolvedValue("history-image");
    draftMocks.clearEditorDrafts.mockResolvedValue(undefined);

    await act(async () => {
      await result.current.discardDraft();
    });

    expect(draftMocks.clearEditorDrafts).toHaveBeenCalledWith(["history-1"]);
    expect(result.current.imageUrl).toBe("history-image");
    expect(options.setLayers).toHaveBeenCalledWith([]);
    expect(options.setSelectedIds).toHaveBeenCalledWith([], null);
    expect(options.clearCommandHistory).toHaveBeenCalledOnce();
    expect(options.setActiveTool).toHaveBeenCalledWith(ToolType.Select);
    expect(options.showToast).toHaveBeenCalledWith("Draft discarded");
  });

  it("keeps the current workspace and reports an error when draft removal fails", async () => {
    window.history.replaceState({}, "", "/editor?historyId=history-1");
    draftMocks.getEditorDraft.mockResolvedValue({
      imageUrl: "draft-image",
      imageSize: { width: 1440, height: 900 },
      layers: [draftLayer],
      selectedId: draftLayer.id,
      selectedIds: [draftLayer.id],
      updatedAt: 123,
    });
    historyMocks.getHistoryImage.mockResolvedValue("history-image");
    const options = createOptions({ layers: [draftLayer], selectedId: draftLayer.id, selectedIds: [draftLayer.id] });
    const { result } = renderLifecycle(options);
    await waitFor(() => expect(result.current.imageUrl).toBe("draft-image"));
    vi.clearAllMocks();
    historyMocks.getHistoryImage.mockResolvedValue("history-image");
    draftMocks.clearEditorDrafts.mockRejectedValue(new Error("storage unavailable"));

    await act(async () => {
      await result.current.discardDraft();
    });

    expect(result.current.imageUrl).toBe("draft-image");
    expect(options.setLayers).not.toHaveBeenCalled();
    expect(options.showToast).toHaveBeenCalledWith("Failed to discard draft");
    expect(result.current.draftStatus).toBe("error");
  });

  it("ignores late restore results after unmount and preserves the capture handoff", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1");
    const pendingDraft = deferred<null>();
    draftMocks.getEditorDraft.mockReturnValue(pendingDraft.promise);
    messageMocks.getCapturedImage.mockResolvedValue("session-image");
    const options = createOptions();
    const { unmount } = renderLifecycle(options);

    unmount();
    pendingDraft.resolve(null);

    await act(async () => {
      await Promise.resolve();
    });
    expect(messageMocks.clearCapturedImage).not.toHaveBeenCalled();
    expect(options.setLayers).not.toHaveBeenCalled();
    expect(options.setSelectedIds).not.toHaveBeenCalled();
    expect(options.clearCommandHistory).not.toHaveBeenCalled();
  });

  it("preserves the capture handoff when reading stored state rejects", async () => {
    window.history.replaceState({}, "", "/editor?captureId=capture-1");
    draftMocks.getEditorDraft.mockRejectedValue(new Error("storage unavailable"));
    const options = createOptions();

    const { result } = renderLifecycle(options);

    await waitFor(() => expect(result.current.isRestoring).toBe(false));
    expect(result.current.emptyState).toEqual(RESTORE_FAILED_EMPTY_STATE);
    expect(result.current.draftStatus).toBe("error");
    expect(messageMocks.clearCapturedImage).not.toHaveBeenCalled();
  });
});
