import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAPTURE_ONLY_DRAFT_TTL_MS,
  DEFERRED_THUMBNAIL_RESERVE_BYTES,
  MAX_HISTORY_BYTES,
  clearHistory,
  cleanupOrphanedHistoryStorage,
  deleteHistoryItem,
  estimateDataUrlBytes,
  getHistory,
  getHistoryImage,
  selectHistoryWithinBudget,
  saveToHistory,
  updateHistoryThumbnail,
} from "@/shared/history";

class MockOffscreenCanvas {
  width: number;
  height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  getContext() {
    return {
      drawImage: vi.fn(),
    };
  }

  async convertToBlob() {
    return new Blob(["thumb"], { type: "image/jpeg" });
  }
}

describe("history storage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        blob: vi.fn().mockResolvedValue(new Blob(["image"], { type: "image/png" })),
      }),
    );
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({
        width: 800,
        height: 400,
        close: vi.fn(),
      }),
    );
    vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);
  });

  it("stores history metadata separately from the full image payload", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: [],
    });

    await saveToHistory("data:image/png;base64,full-image", "full-page", "https://example.com", "Example");

    const payload = (chrome.storage.local.set as ReturnType<typeof vi.fn>).mock.calls[0][0] as Record<string, unknown>;
    const history = payload.screenshotHistory as Array<Record<string, unknown>>;
    const item = history[0];
    const imageKey = `screenshotHistoryImage:${item.id}`;
    const thumbnailKey = `screenshotHistoryThumbnail:${item.id}`;

    expect(item.fullImage).toBeUndefined();
    expect(item.imageBytes).toBeGreaterThan(0);
    expect(item.thumbnailBytes).toBeGreaterThan(0);
    expect(payload[imageKey]).toBe("data:image/png;base64,full-image");
    expect(String(payload[thumbnailKey])).toMatch(/^data:image\/jpeg;base64,/);
    expect(item.pageTitle).toBe("Example");
    expect(String(item.thumbnail)).toMatch(/^data:image\/gif;base64,/);
  });

  it("serializes concurrent saves so neither history entry is lost", async () => {
    const state: Record<string, unknown> = { screenshotHistory: [] };
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(async (keys: string | string[] | null) => {
      await Promise.resolve();
      if (keys === null) return { ...state };
      const requested = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(requested.flatMap((key) => key in state ? [[key, state[key]]] : []));
    });
    (chrome.storage.local.set as ReturnType<typeof vi.fn>).mockImplementation(async (values: Record<string, unknown>) => {
      await Promise.resolve();
      Object.assign(state, values);
    });
    (chrome.storage.local.remove as ReturnType<typeof vi.fn>).mockImplementation(async (keys: string | string[]) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        delete state[key];
      }
    });

    await Promise.all([
      saveToHistory("data:image/png;base64,Zmlyc3Q=", "full-page", "https://example.com/1", "First", {
        thumbnailMode: "deferred",
      }),
      saveToHistory("data:image/png;base64,c2Vjb25k", "region", "https://example.com/2", "Second", {
        thumbnailMode: "deferred",
      }),
    ]);

    expect(state.screenshotHistory).toEqual([
      expect.objectContaining({ pageTitle: "Second" }),
      expect.objectContaining({ pageTitle: "First" }),
    ]);
  });

  it("migrates dedicated thumbnail bytes before budgeting legacy records", async () => {
    const oldImage = "data:image/png;base64,b2xkLWltYWdl";
    const oldThumbnail = "data:image/jpeg;base64,b2xkLXRodW1ibmFpbA==";
    const state: Record<string, unknown> = {
      screenshotHistory: [
        {
          id: "ss-old",
          timestamp: 1,
          thumbnail: "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=",
          mode: "full-page",
          pageUrl: "https://example.com/old",
          pageTitle: "Old",
        },
      ],
      "screenshotHistoryImage:ss-old": oldImage,
      "screenshotHistoryThumbnail:ss-old": oldThumbnail,
    };
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(
      async (keys: string | string[] | null) => {
        if (keys === null) return { ...state };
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

    await saveToHistory(
      "data:image/png;base64,bmV3",
      "visible-area",
      "https://example.com/new",
      "New",
      { thumbnailMode: "deferred" },
    );

    const history = state.screenshotHistory as Array<{
      id: string;
      imageBytes?: number;
      thumbnailBytes?: number;
    }>;
    const migrated = history.find((item) => item.id === "ss-old");
    expect(migrated).toMatchObject({
      imageBytes: estimateDataUrlBytes(oldImage),
      thumbnailBytes: estimateDataUrlBytes(oldThumbnail),
    });
  });

  it("measures legacy history payloads one item at a time", async () => {
    const legacyItems = ["ss-newest", "ss-oldest"].map((id, index) => ({
      id,
      timestamp: 2 - index,
      thumbnail: "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=",
      mode: "full-page",
      pageUrl: `https://example.com/${id}`,
      pageTitle: id,
    }));
    const state: Record<string, unknown> = {
      screenshotHistory: legacyItems,
      "screenshotHistoryImage:ss-newest": "data:image/png;base64,bmV3ZXN0",
      "screenshotHistoryThumbnail:ss-newest": "data:image/jpeg;base64,dGh1bWItbmV3ZXN0",
      "screenshotHistoryImage:ss-oldest": "data:image/png;base64,b2xkZXN0",
      "screenshotHistoryThumbnail:ss-oldest": "data:image/jpeg;base64,dGh1bWItb2xkZXN0",
    };
    const storageGet = chrome.storage.local.get as ReturnType<typeof vi.fn>;
    storageGet.mockImplementation(async (keys: string | string[] | null) => {
      if (keys === null) return { ...state };
      const requested = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(
        requested.flatMap((key) => key in state ? [[key, state[key]]] : []),
      );
    });

    await saveToHistory(
      "data:image/png;base64,bmV3",
      "visible-area",
      "https://example.com/new",
      "New",
      { thumbnailMode: "deferred" },
    );

    const payloadReads = storageGet.mock.calls
      .map(([keys]) => keys)
      .filter((keys): keys is string[] => Array.isArray(keys));
    expect(payloadReads).toEqual([
      [
        "screenshotHistoryImage:ss-newest",
        "screenshotHistoryThumbnail:ss-newest",
      ],
      [
        "screenshotHistoryImage:ss-oldest",
        "screenshotHistoryThumbnail:ss-oldest",
      ],
    ]);
  });

  it("prunes oldest entries when the byte budget is exceeded", () => {
    const newest = {
      id: "new",
      timestamp: 3,
      thumbnail: "new-thumb",
      mode: "full-page",
      pageUrl: "",
      pageTitle: "New",
      imageBytes: 60,
      thumbnailBytes: 5,
    };
    const middle = { ...newest, id: "middle", timestamp: 2, pageTitle: "Middle", imageBytes: 30 };
    const oldest = { ...newest, id: "old", timestamp: 1, pageTitle: "Old", imageBytes: 20 };

    const result = selectHistoryWithinBudget([newest, middle, oldest], 20, 100);

    expect(result.kept.map((item) => item.id)).toEqual(["new", "middle"]);
    expect(result.trimmedIds).toEqual(["old"]);
  });

  it("uses a finite default history byte budget", () => {
    expect(MAX_HISTORY_BYTES).toBe(256 * 1024 * 1024);
  });

  it("counts the encoded data URL string stored in local history", () => {
    const dataUrl = "data:image/png;base64,QUJD";

    expect(estimateDataUrlBytes(dataUrl)).toBe(
      new TextEncoder().encode(dataUrl).byteLength,
    );
  });

  it("estimates malformed non-base64 payloads without throwing", () => {
    expect(estimateDataUrlBytes("data:text/plain,%E0%A4%A")).toBeGreaterThan(0);
  });

  it("can defer thumbnail work so history saves do not block on image processing", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: [],
    });

    await saveToHistory("data:image/png;base64,full-image", "full-page", "https://example.com", "Example", {
      thumbnailMode: "deferred",
    });

    const payload = (chrome.storage.local.set as ReturnType<typeof vi.fn>).mock.calls[0][0] as Record<string, unknown>;
    const history = payload.screenshotHistory as Array<Record<string, unknown>>;
    const thumbnailKey = `screenshotHistoryThumbnail:${history[0].id}`;

    expect(String(history[0].thumbnail)).toMatch(/^data:image\/gif;base64,/);
    expect(String(payload[thumbnailKey])).toMatch(/^data:image\/gif;base64,/);
    expect(history[0].thumbnailBytes).toBe(DEFERRED_THUMBNAIL_RESERVE_BYTES);
  });

  it("updates the dedicated thumbnail and its byte accounting after deferred saves", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: [
        {
          id: "ss-1",
          timestamp: 1,
          thumbnail: "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=",
          mode: "full-page",
          pageUrl: "https://example.com",
          pageTitle: "Example",
        },
      ],
    });

    await updateHistoryThumbnail("ss-1", "data:image/png;base64,full-image");

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      screenshotHistory: [
        expect.objectContaining({
          id: "ss-1",
          thumbnailBytes: expect.any(Number),
        }),
      ],
      "screenshotHistoryThumbnail:ss-1": expect.stringMatching(/^data:image\/jpeg;base64,/),
    });
  });

  it("does not persist a deferred thumbnail that would exceed the byte budget", async () => {
    vi.spyOn(MockOffscreenCanvas.prototype, "convertToBlob").mockResolvedValueOnce(
      new Blob([new Uint8Array(1024)], { type: "image/jpeg" }),
    );
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: [
        {
          id: "ss-near-budget",
          timestamp: 1,
          thumbnail: "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=",
          mode: "full-page",
          pageUrl: "https://example.com",
          pageTitle: "Example",
          imageBytes: MAX_HISTORY_BYTES - 512,
          thumbnailBytes: 1,
        },
      ],
    });

    await updateHistoryThumbnail(
      "ss-near-budget",
      "data:image/png;base64,full-image",
    );

    expect(chrome.storage.local.set).not.toHaveBeenCalled();
  });

  it("repairs malformed history entries while preserving valid records", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        screenshotHistory: [
          null,
          { id: "", timestamp: 1 },
          {
            id: "ss-valid",
            timestamp: 2,
            thumbnail: "thumb",
            mode: "full-page",
            pageUrl: "https://example.com",
            pageTitle: "Valid",
          },
          {
            id: "ss-valid",
            timestamp: 3,
            thumbnail: "duplicate",
            mode: "region",
            pageUrl: "",
            pageTitle: "Duplicate",
          },
        ],
      })
      .mockResolvedValueOnce({});

    const history = await getHistory();

    expect(history).toEqual([
      {
        id: "ss-valid",
        timestamp: 2,
        thumbnail: "thumb",
        mode: "full-page",
        pageUrl: "https://example.com",
        pageTitle: "Valid",
      },
    ]);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      screenshotHistory: history,
    });
  });

  it("treats a malformed non-array history index as empty instead of crashing", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      screenshotHistory: { id: "not-an-array" },
    });

    await expect(getHistory()).resolves.toEqual([]);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      screenshotHistory: [],
    });
  });

  it("prefers a dedicated thumbnail entry when reading history", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        screenshotHistory: [
          {
            id: "ss-1",
            timestamp: 1,
            thumbnail: "inline-thumb",
            mode: "full-page",
            pageUrl: "https://example.com",
            pageTitle: "Example",
          },
        ],
      })
      .mockResolvedValueOnce({
        "screenshotHistoryThumbnail:ss-1": "dedicated-thumb",
      });

    const history = await getHistory();

    expect(history).toEqual([
      expect.objectContaining({
        id: "ss-1",
        thumbnail: "dedicated-thumb",
      }),
    ]);
  });

  it("migrates legacy embedded images into separate storage keys on read", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: [
        {
          id: "ss-1",
          timestamp: 1,
          thumbnail: "thumb",
          fullImage: "data:image/png;base64,legacy",
          mode: "full-page",
          pageUrl: "https://example.com",
          pageTitle: "Legacy",
        },
      ],
    });

    const history = await getHistory();

    expect(history).toEqual([
      {
        id: "ss-1",
        timestamp: 1,
        thumbnail: "thumb",
        mode: "full-page",
        pageUrl: "https://example.com",
        pageTitle: "Legacy",
      },
    ]);
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      screenshotHistory: history,
      "screenshotHistoryImage:ss-1": "data:image/png;base64,legacy",
    });
  });

  it("reads migrated history images from dedicated storage", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      "screenshotHistoryImage:ss-2": "data:image/png;base64,current",
    });

    const image = await getHistoryImage("ss-2");
    expect(image).toBe("data:image/png;base64,current");
  });

  it("deletes both metadata and associated full image key", async () => {
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: [
        {
          id: "ss-1",
          timestamp: 1,
          thumbnail: "thumb-1",
          mode: "full-page",
          pageUrl: "https://example.com/1",
          pageTitle: "One",
        },
        {
          id: "ss-2",
          timestamp: 2,
          thumbnail: "thumb-2",
          fullImage: "data:image/png;base64,legacy-two",
          mode: "region",
          pageUrl: "https://example.com/2",
          pageTitle: "Two",
        },
      ],
    });

    await deleteHistoryItem("ss-1");

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      screenshotHistory: [
        {
          id: "ss-2",
          timestamp: 2,
          thumbnail: "thumb-2",
          mode: "region",
          pageUrl: "https://example.com/2",
          pageTitle: "Two",
        },
      ],
      "screenshotHistoryImage:ss-2": "data:image/png;base64,legacy-two",
    });
    expect(chrome.storage.local.remove).toHaveBeenNthCalledWith(1, "screenshotHistoryImage:ss-1");
    expect(chrome.storage.local.remove).toHaveBeenNthCalledWith(2, "screenshotHistoryThumbnail:ss-1");
    expect(chrome.storage.local.remove).toHaveBeenNthCalledWith(3, ["editorDraftMeta:ss-1", "editorDraftImage:ss-1"]);
  });

  it("clears all migrated image keys when history is reset", async () => {
    const storageSnapshot = {
      screenshotHistory: [
        {
          id: "ss-1",
          timestamp: 1,
          thumbnail: "thumb-1",
          mode: "full-page",
          pageUrl: "https://example.com/1",
          pageTitle: "One",
        },
        {
          id: "ss-2",
          timestamp: 2,
          thumbnail: "thumb-2",
          mode: "visible-area",
          pageUrl: "https://example.com/2",
          pageTitle: "Two",
        },
      ],
      "screenshotHistoryImage:ss-orphan": "orphan-image",
      "screenshotHistoryThumbnail:ss-orphan": "orphan-thumb",
      "editorDraftMeta:ss-orphan": { updatedAt: 1 },
      "editorDraftImage:ss-orphan": "orphan-draft",
    };
    const localStorage = chrome.storage.local as typeof chrome.storage.local & {
      getKeys?: ReturnType<typeof vi.fn>;
    };
    localStorage.getKeys = vi.fn().mockResolvedValue(Object.keys(storageSnapshot));
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(async (keys: string | string[]) => {
      if (keys === "screenshotHistory") {
        return { screenshotHistory: storageSnapshot.screenshotHistory };
      }
      return {};
    });

    await clearHistory();

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      screenshotHistory: [],
    });
    expect(chrome.storage.local.remove).toHaveBeenCalledWith(expect.arrayContaining([
      "screenshotHistoryImage:ss-1",
      "screenshotHistoryImage:ss-2",
      "screenshotHistoryThumbnail:ss-1",
      "screenshotHistoryThumbnail:ss-2",
      "editorDraftMeta:ss-1",
      "editorDraftImage:ss-1",
      "editorDraftMeta:ss-2",
      "editorDraftImage:ss-2",
      "screenshotHistoryImage:ss-orphan",
      "screenshotHistoryThumbnail:ss-orphan",
      "editorDraftMeta:ss-orphan",
      "editorDraftImage:ss-orphan",
    ]));
  });

  it("cleans history-owned orphans without deleting capture-session drafts", async () => {
    const keys = [
      "screenshotHistoryImage:ss-orphan",
      "editorDraftMeta:ss-orphan",
      "editorDraftMeta:capture-active",
      "editorDraftImage:capture-active",
      "capturedImage:capture-active",
    ];
    const localStorage = chrome.storage.local as typeof chrome.storage.local & {
      getKeys?: ReturnType<typeof vi.fn>;
    };
    localStorage.getKeys = vi.fn().mockResolvedValue(keys);
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: [],
    });

    await cleanupOrphanedHistoryStorage();

    expect(chrome.storage.local.remove).toHaveBeenCalledWith([
      "screenshotHistoryImage:ss-orphan",
      "editorDraftMeta:ss-orphan",
    ]);
  });

  it("expires abandoned capture-only drafts while keeping recent drafts", async () => {
    const now = 1_000_000_000;
    const keys = [
      "editorDraftMeta:capture-expired",
      "editorDraftImage:capture-expired",
      "editorDraftMeta:capture-recent",
      "editorDraftImage:capture-recent",
    ];
    const localStorage = chrome.storage.local as typeof chrome.storage.local & {
      getKeys?: ReturnType<typeof vi.fn>;
    };
    localStorage.getKeys = vi.fn().mockResolvedValue(keys);
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockImplementation(
      async (requested: string | string[]) => {
        if (requested === "screenshotHistory") {
          return { screenshotHistory: [] };
        }
        return {
          "editorDraftMeta:capture-expired": {
            updatedAt: now - CAPTURE_ONLY_DRAFT_TTL_MS - 1,
          },
          "editorDraftMeta:capture-recent": {
            updatedAt: now - CAPTURE_ONLY_DRAFT_TTL_MS + 1,
          },
        };
      },
    );

    await cleanupOrphanedHistoryStorage(now);

    expect(chrome.storage.local.remove).toHaveBeenCalledWith([
      "editorDraftMeta:capture-expired",
      "editorDraftImage:capture-expired",
    ]);
  });

  it("does not sweep history payloads from a corrupt index during orphan cleanup", async () => {
    const keys = [
      "screenshotHistoryImage:ss-preserve",
      "screenshotHistoryThumbnail:ss-preserve",
    ];
    const localStorage = chrome.storage.local as typeof chrome.storage.local & {
      getKeys?: ReturnType<typeof vi.fn>;
    };
    localStorage.getKeys = vi.fn().mockResolvedValue(keys);
    (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      screenshotHistory: "corrupt",
    });

    await cleanupOrphanedHistoryStorage();

    expect(chrome.storage.local.remove).not.toHaveBeenCalled();
  });
});
