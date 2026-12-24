import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearEditorDrafts,
  EditorDraftConflictError,
  EditorDraftOwnershipError,
  getEditorDraft,
  getEditorDraftSummaries,
  saveEditorDraftImage,
  saveEditorDraftMeta,
  saveEditorDraftRevision,
} from "@/shared/editorDraft";
import { deleteHistoryItem } from "@/shared/history";
import { ToolType, type AnnotationNode } from "@/shared/types";

const sampleLayer: AnnotationNode = {
  id: "layer-1",
  type: ToolType.Rectangle,
  name: "Rectangle 1",
  visible: true,
  locked: false,
  attrs: {
    x: 12,
    y: 24,
    width: 160,
    height: 80,
    stroke: "#ff7a18",
    fill: "transparent",
  },
};

describe("editor draft storage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(
      async (keys: string | string[]) => {
        if (keys === "screenshotHistory") {
          return {
            screenshotHistory: [
              { id: "ss-1" },
              { id: "ss-2" },
              { id: "ss-atomic" },
            ],
          };
        }
        return {};
      },
    );
  });

  it("stores draft metadata with a timestamp", async () => {
    await saveEditorDraftMeta("ss-1", {
      imageSize: { width: 1440, height: 900 },
      layers: [sampleLayer],
      selectedId: "layer-1",
      selectedIds: ["layer-1"],
    });

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      "editorDraftMeta:ss-1": expect.objectContaining({
        imageSize: { width: 1440, height: 900 },
        layers: [sampleLayer],
        selectedId: "layer-1",
        selectedIds: ["layer-1"],
        updatedAt: expect.any(Number),
      }),
    });
  });

  it("stores the latest edited image separately from draft metadata", async () => {
    await saveEditorDraftImage("ss-2", "data:image/png;base64,draft");

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      "editorDraftImage:ss-2": "data:image/png;base64,draft",
    });
  });

  it("stores an image-changing revision and its metadata in one atomic write", async () => {
    await saveEditorDraftRevision("ss-atomic", {
      imageUrl: "data:image/png;base64,cropped",
      snapshot: {
        imageSize: { width: 400, height: 300 },
        layers: [sampleLayer],
        selectedId: sampleLayer.id,
        selectedIds: [sampleLayer.id],
      },
    });

    expect(chrome.storage.local.set).toHaveBeenCalledOnce();
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      "editorDraftImage:ss-atomic": "data:image/png;base64,cropped",
      "editorDraftMeta:ss-atomic": expect.objectContaining({
        imageSize: { width: 400, height: 300 },
        layers: [sampleLayer],
        selectedId: sampleLayer.id,
        selectedIds: [sampleLayer.id],
        updatedAt: expect.any(Number),
      }),
    });
  });

  it("rejects a stale editor revision instead of overwriting a newer draft", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(
      async (keys: string | string[]) => {
        if (keys === "screenshotHistory") {
          return { screenshotHistory: [{ id: "ss-1" }] };
        }
        if (
          Array.isArray(keys)
          && keys.includes("editorDraftMeta:ss-1")
        ) {
          return {
            "editorDraftMeta:ss-1": { updatedAt: 20 },
            "editorDraftImage:ss-1": "data:image/png;base64,current",
          };
        }
        return {};
      },
    );

    await expect(
      saveEditorDraftMeta(
        "ss-1",
        {
          imageSize: { width: 1440, height: 900 },
          layers: [sampleLayer],
          selectedId: sampleLayer.id,
          selectedIds: [sampleLayer.id],
        },
        { expectedUpdatedAt: 10 },
      ),
    ).rejects.toBeInstanceOf(EditorDraftConflictError);
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
  });

  it("rejects draft writes after the owning history item is deleted", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: [],
    });

    await expect(
      saveEditorDraftMeta("ss-deleted", {
        imageSize: { width: 1440, height: 900 },
        layers: [],
        selectedId: null,
        selectedIds: [],
      }),
    ).rejects.toBeInstanceOf(EditorDraftOwnershipError);
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
  });

  it("does not resurrect a draft queued behind history deletion", async () => {
    const state: Record<string, unknown> = {
      screenshotHistory: [
        {
          id: "ss-race",
          timestamp: 1,
          thumbnail: "thumb",
          mode: "full-page",
          pageUrl: "",
          pageTitle: "",
        },
      ],
      "editorDraftMeta:ss-race": { updatedAt: 5 },
      "editorDraftImage:ss-race": "data:image/png;base64,draft",
    };
    let releaseHistoryWrite!: () => void;
    const historyWriteGate = new Promise<void>((resolve) => {
      releaseHistoryWrite = resolve;
    });
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(
      async (keys: string | string[]) => {
        const requested = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(
          requested.flatMap((key) => key in state ? [[key, state[key]]] : []),
        );
      },
    );
    (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockImplementation(
      async (values: Record<string, unknown>) => {
        if (
          Array.isArray(values.screenshotHistory)
          && values.screenshotHistory.length === 0
        ) {
          await historyWriteGate;
        }
        Object.assign(state, values);
      },
    );
    (chrome.storage.local.remove as ReturnType<typeof vi.fn>).mockImplementation(
      async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          delete state[key];
        }
      },
    );

    const deletion = deleteHistoryItem("ss-race");
    await vi.waitFor(() => {
      expect(chrome.storage.local.set).toHaveBeenCalled();
    });
    const staleSave = saveEditorDraftMeta(
      "ss-race",
      {
        imageSize: { width: 1440, height: 900 },
        layers: [],
        selectedId: null,
        selectedIds: [],
      },
      { expectedUpdatedAt: 5 },
    );
    releaseHistoryWrite();

    await deletion;
    await expect(staleSave).rejects.toBeInstanceOf(EditorDraftOwnershipError);
    expect(state["editorDraftMeta:ss-race"]).toBeUndefined();
    expect(state["editorDraftImage:ss-race"]).toBeUndefined();
  });

  it("combines stored metadata and image into a restorable draft snapshot", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      "editorDraftMeta:ss-3": {
        imageSize: { width: 1600, height: 1000 },
        layers: [sampleLayer],
        selectedId: "layer-1",
        selectedIds: ["layer-1"],
        updatedAt: 42,
      },
      "editorDraftImage:ss-3": "data:image/png;base64,restored",
    });

    const draft = await getEditorDraft("ss-3");

    expect(chrome.storage.local.get).toHaveBeenCalledWith([
      "editorDraftMeta:ss-3",
      "editorDraftImage:ss-3",
    ]);
    expect(draft).toEqual({
      imageUrl: "data:image/png;base64,restored",
      imageSize: { width: 1600, height: 1000 },
      layers: [sampleLayer],
      selectedId: "layer-1",
      selectedIds: ["layer-1"],
      updatedAt: 42,
    });
  });

  it("returns null when the draft image is missing", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      "editorDraftMeta:ss-4": {
        imageSize: { width: 1200, height: 800 },
        layers: [sampleLayer],
        selectedId: "layer-1",
        selectedIds: ["layer-1"],
        updatedAt: 99,
      },
    });

    expect(await getEditorDraft("ss-4")).toBeNull();
  });

  it("recovers a legacy metadata-only draft on the first atomic revision", async () => {
    const state: Record<string, unknown> = {
      screenshotHistory: [{ id: "ss-legacy" }],
      "editorDraftMeta:ss-legacy": {
        imageSize: { width: 1200, height: 800 },
        layers: [sampleLayer],
        selectedId: sampleLayer.id,
        selectedIds: [sampleLayer.id],
        updatedAt: 99,
      },
    };
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(
      async (keys: string | string[]) => {
        const requested = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(
          requested.flatMap((key) => key in state ? [[key, state[key]]] : []),
        );
      },
    );
    (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockImplementation(
      async (values: Record<string, unknown>) => {
        Object.assign(state, values);
      },
    );

    expect(await getEditorDraft("ss-legacy")).toBeNull();

    await expect(
      saveEditorDraftRevision(
        "ss-legacy",
        {
          imageUrl: "data:image/png;base64,recovered",
          snapshot: {
            imageSize: { width: 1200, height: 800 },
            layers: [sampleLayer],
            selectedId: sampleLayer.id,
            selectedIds: [sampleLayer.id],
          },
        },
        { expectedUpdatedAt: 0 },
      ),
    ).resolves.toEqual(expect.any(Number));
    expect(state["editorDraftImage:ss-legacy"]).toBe(
      "data:image/png;base64,recovered",
    );
    expect(state["editorDraftMeta:ss-legacy"]).toEqual(
      expect.objectContaining({
        updatedAt: expect.any(Number),
      }),
    );
  });

  it("lists resumable draft summaries only when an image payload exists", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      "editorDraftMeta:ss-1": {
        updatedAt: 120,
      },
      "editorDraftImage:ss-1": "data:image/png;base64,a",
      "editorDraftMeta:ss-2": {
        updatedAt: 240,
      },
      "editorDraftImage:ss-2": "",
      "editorDraftMeta:ss-3": {
        updatedAt: 360,
      },
      "editorDraftImage:ss-3": "data:image/png;base64,c",
    });

    expect(await getEditorDraftSummaries(["ss-1", "ss-2", "ss-3"])).toEqual({
      "ss-1": { updatedAt: 120 },
      "ss-3": { updatedAt: 360 },
    });
  });

  it("clears both draft metadata and image entries for each restore id", async () => {
    await clearEditorDrafts(["ss-1", "capture-1"]);

    expect(chrome.storage.local.remove).toHaveBeenCalledWith([
      "editorDraftMeta:ss-1",
      "editorDraftImage:ss-1",
      "editorDraftMeta:capture-1",
      "editorDraftImage:capture-1",
    ]);
  });
});
