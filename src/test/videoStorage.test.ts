import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendVideoChunk,
  cleanupExpiredVideoRecordings,
  deleteVideoRecording,
  finalizeVideoRecording,
  getVideoRecording,
  listVideoRecordings,
} from "@/shared/videoStorage";
import { VIDEO_RESULT_TTL_MS } from "@/shared/videoCapture";

type Row = Record<string, unknown>;
interface FakeIndexDefinition {
  keyPath: string | string[];
  unique: boolean;
}

let wholeStoreReads: string[] = [];
let openedDatabaseVersions: number[] = [];
let retentionCursorRanges: Array<{
  store: string;
  upper: IDBValidKey | undefined;
  upperOpen: boolean | undefined;
}> = [];

class FakeRequest<T> extends EventTarget {
  result!: T;
  error: DOMException | null = null;
  transaction: IDBTransaction | null = null;

  succeed(result: T): FakeRequest<T> {
    this.result = result;
    queueMicrotask(() => this.dispatchEvent(new Event("success")));
    return this;
  }
}

class FakeObjectStore {
  readonly indexNames = {
    contains: (name: string) => this.indexes.has(name),
  };

  constructor(
    private readonly name: string,
    private readonly records: Map<string, Row>,
    private readonly indexes: Map<string, FakeIndexDefinition>,
  ) {}

  put(value: Row) {
    this.records.set(this.key(value), value);
  }

  get(key: string) {
    return new FakeRequest<Row | undefined>().succeed(this.records.get(String(key)));
  }

  getAll() {
    wholeStoreReads.push(this.name);
    return new FakeRequest<Row[]>().succeed([...this.records.values()]);
  }

  openCursor() {
    const values = [...this.records.values()];
    const request = new FakeRequest<IDBCursorWithValue | null>();
    const emit = () => {
      const value = values.shift();
      if (!value) {
        request.succeed(null);
        return;
      }
      request.succeed({ value, continue: emit } as unknown as IDBCursorWithValue);
    };
    emit();
    return request;
  }

  delete(key: unknown) {
    this.records.delete(this.keyFromUnknown(key));
  }

  createIndex(
    name: string,
    keyPath: string | string[],
    options: IDBIndexParameters = {},
  ) {
    this.indexes.set(name, {
      keyPath,
      unique: options.unique ?? false,
    });
  }

  index(name: string) {
    const definition = this.indexes.get(name);
    if (!definition) throw new Error(`Missing fake index ${this.name}.${name}`);
    const readIndexKey = (row: Row): unknown => (
      Array.isArray(definition.keyPath)
        ? definition.keyPath.map((key) => row[key])
        : row[definition.keyPath]
    );
    if (name === "by-created-at") {
      return {
        openKeyCursor: (query?: IDBKeyRange | null) => {
          retentionCursorRanges.push({
            store: this.name,
            upper: query?.upper,
            upperOpen: query?.upperOpen,
          });
          const values = [...this.records.values()]
            .filter((row) => typeof readIndexKey(row) === "number")
            .filter((row) => (
              !query
              || (query.upperOpen
                ? (readIndexKey(row) as number) < (query.upper as number)
                : (readIndexKey(row) as number) <= (query.upper as number))
            ))
            .sort((left, right) => (
              (readIndexKey(left) as number) - (readIndexKey(right) as number)
            ));
          const request = new FakeRequest<IDBCursor | null>();
          const emit = () => {
            const value = values.shift();
            if (!value) {
              request.succeed(null);
              return;
            }
            request.succeed({
              key: readIndexKey(value),
              primaryKey: this.name === "chunks"
                ? [value.id, value.sequence]
                : value.id,
              continue: emit,
            } as unknown as IDBCursor);
          };
          emit();
          return request;
        },
      };
    }
    return {
      getAll: (id: string) => new FakeRequest<Row[]>().succeed(
        [...this.records.values()].filter((row) => readIndexKey(row) === id),
      ),
      getAllKeys: (id: string) => new FakeRequest<unknown[]>().succeed(
        [...this.records.values()]
          .filter((row) => readIndexKey(row) === id)
          .map((row) => [row.id, row.sequence]),
      ),
    };
  }

  private key(value: Row): string {
    return this.name === "chunks"
      ? `${value.id as string}:${value.sequence as number}`
      : String(value.id);
  }

  private keyFromUnknown(value: unknown): string {
    return Array.isArray(value) ? `${String(value[0])}:${String(value[1])}` : String(value);
  }
}

class FakeTransaction extends EventTarget {
  error: DOMException | null = null;

  constructor(
    private readonly stores: Map<string, Map<string, Row>>,
    private readonly indexes: Map<string, Map<string, FakeIndexDefinition>>,
  ) {
    super();
  }

  objectStore(name: string) {
    return new FakeObjectStore(name, this.stores.get(name)!, this.indexes.get(name)!);
  }

  override addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
    if (type === "complete") queueMicrotask(() => this.dispatchEvent(new Event("complete")));
  }
}

class FakeDatabase {
  readonly objectStoreNames = { contains: (name: string) => this.stores.has(name) };
  readonly stores = new Map<string, Map<string, Row>>();
  readonly storeKeyPaths = new Map<string, string | string[] | null>();
  readonly indexes = new Map<string, Map<string, FakeIndexDefinition>>();
  version = 0;

  createObjectStore(name: string, options: IDBObjectStoreParameters = {}) {
    this.stores.set(name, new Map());
    this.storeKeyPaths.set(name, options.keyPath ?? null);
    this.indexes.set(name, new Map());
    return new FakeObjectStore(name, this.stores.get(name)!, this.indexes.get(name)!);
  }

  transaction(_names: string | string[], _mode: IDBTransactionMode) {
    return new FakeTransaction(this.stores, this.indexes) as unknown as IDBTransaction;
  }

  close() {}
}

const database = new FakeDatabase();

beforeEach(() => {
  wholeStoreReads = [];
  openedDatabaseVersions = [];
  retentionCursorRanges = [];
  database.stores.clear();
  database.storeKeyPaths.clear();
  database.indexes.clear();
  database.version = 0;
  (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = {
    open: (_name: string, requestedVersion?: number) => {
      if (requestedVersion !== undefined) openedDatabaseVersions.push(requestedVersion);
      const request = new FakeRequest<FakeDatabase>();
      queueMicrotask(() => {
        request.result = database;
        const oldVersion = database.version;
        const nextVersion = requestedVersion ?? Math.max(1, oldVersion);
        if (oldVersion < nextVersion) {
          request.transaction = new FakeTransaction(database.stores, database.indexes) as unknown as IDBTransaction;
          const upgradeEvent = new Event("upgradeneeded");
          Object.defineProperty(upgradeEvent, "oldVersion", { value: oldVersion });
          request.dispatchEvent(upgradeEvent);
          database.version = nextVersion;
        }
        request.succeed(database);
      });
      return request;
    },
  } as unknown as IDBFactory;
  (globalThis as unknown as { IDBKeyRange: typeof IDBKeyRange }).IDBKeyRange = {
    upperBound: (upper: IDBValidKey, open = false) => ({
      upper,
      upperOpen: open,
    }) as IDBKeyRange,
  } as typeof IDBKeyRange;
});

describe("video storage", () => {
  it("rejects finalization when no non-empty media chunks exist", async () => {
    const createdAt = Date.now();

    await expect(finalizeVideoRecording({
      id: "empty-video",
      createdAt,
      completedAt: createdAt + 100,
      title: "Empty recording",
      url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm")).rejects.toThrow("no recorded media");

    await appendVideoChunk("empty-chunk-video", 0, new Blob([]), createdAt);
    await expect(finalizeVideoRecording({
      id: "empty-chunk-video",
      createdAt,
      completedAt: createdAt + 100,
      title: "Empty chunk recording",
      url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm")).rejects.toThrow("no recorded media");
    expect(await getVideoRecording("empty-video")).toBeNull();
    expect(await getVideoRecording("empty-chunk-video")).toBeNull();
  });

  it("streams chunks into IndexedDB, finalizes one WebM result, and deletes its chunks", async () => {
    const createdAt = Date.now();
    await appendVideoChunk("video-1", 1, new Blob(["second"]));
    await appendVideoChunk("video-1", 0, new Blob(["first"]));
    await finalizeVideoRecording({
      id: "video-1",
      createdAt,
      completedAt: createdAt + 100,
      title: "Example",
      url: "https://example.com",
      options: { quality: "1080p", includeAudio: true },
    }, "video/webm");

    const result = await getVideoRecording("video-1");
    expect(result).toMatchObject({ id: "video-1", title: "Example" });
    expect(await result!.blob.text()).toBe("firstsecond");
  });

  it("enriches a finalized result and popup summary with a best-effort thumbnail", async () => {
    const createdAt = Date.now();
    const createThumbnail = vi.fn().mockResolvedValue("data:image/jpeg;base64,preview");
    await appendVideoChunk("video-thumbnail", 0, new Blob(["media"]));

    await finalizeVideoRecording({
      id: "video-thumbnail",
      createdAt,
      completedAt: createdAt + 100,
      title: "Thumbnail recording",
      url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm", createThumbnail);

    await vi.waitFor(async () => {
      expect(await getVideoRecording("video-thumbnail")).toMatchObject({
        thumbnailUrl: "data:image/jpeg;base64,preview",
      });
    });
    await expect(listVideoRecordings()).resolves.toEqual([
      expect.objectContaining({
        id: "video-thumbnail",
        thumbnailUrl: "data:image/jpeg;base64,preview",
      }),
    ]);
    expect(createThumbnail).toHaveBeenCalledWith(expect.any(Blob));
  });

  it("keeps a completed WebM when best-effort thumbnail generation fails", async () => {
    const createdAt = Date.now();
    await appendVideoChunk("video-without-thumbnail", 0, new Blob(["media"]));

    await expect(finalizeVideoRecording({
      id: "video-without-thumbnail",
      createdAt,
      completedAt: createdAt + 100,
      title: "Fallback recording",
      url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm", vi.fn().mockRejectedValue(new Error("decode failed"))))
      .resolves.toBeUndefined();

    await expect(getVideoRecording("video-without-thumbnail")).resolves.toMatchObject({
      id: "video-without-thumbnail",
      blob: expect.any(Blob),
    });
  });

  it("lists retained video summaries newest first without loading their WebM blobs", async () => {
    const createdAt = Date.now();
    await appendVideoChunk("older", 0, new Blob(["older"]));
    await finalizeVideoRecording({
      id: "older",
      createdAt,
      completedAt: createdAt + 100,
      title: "Earlier recording",
      url: "https://example.com/earlier",
      options: { quality: "480p", includeAudio: false },
    }, "video/webm");
    await appendVideoChunk("newer", 0, new Blob(["newer"]));
    await finalizeVideoRecording({
      id: "newer",
      createdAt,
      completedAt: createdAt + 200,
      title: "Latest recording",
      url: "https://example.com/latest",
      options: { quality: "1080p", includeAudio: true },
    }, "video/webm");

    await expect(listVideoRecordings()).resolves.toEqual([
      {
        id: "newer",
        createdAt,
        completedAt: createdAt + 200,
        title: "Latest recording",
        options: { quality: "1080p", includeAudio: true },
      },
      {
        id: "older",
        createdAt,
        completedAt: createdAt + 100,
        title: "Earlier recording",
        options: { quality: "480p", includeAudio: false },
      },
    ]);
  });

  it("backfills popup summaries when a v1 video database is upgraded", async () => {
    const now = Date.now();
    database.version = 1;
    const results = database.createObjectStore("results");
    database.createObjectStore("chunks");
    results.put({
      id: "legacy-video",
      createdAt: now - 100,
      completedAt: now - 50,
      title: "Legacy recording",
      url: "https://example.com/legacy",
      options: { quality: "720p", includeAudio: false },
      blob: new Blob(["legacy"]),
    });

    await expect(listVideoRecordings(now)).resolves.toEqual([
      {
        id: "legacy-video",
        createdAt: now - 100,
        completedAt: now - 50,
        title: "Legacy recording",
        options: { quality: "720p", includeAudio: false },
      },
    ]);
    expect(await (await getVideoRecording("legacy-video"))?.blob.text()).toBe("legacy");
  });

  it("creates the v3 stores and retention indexes with their exact key paths", async () => {
    await cleanupExpiredVideoRecordings(Date.now());

    expect(openedDatabaseVersions).toEqual([3]);
    expect(database.storeKeyPaths).toEqual(new Map<string, string | string[] | null>([
      ["results", "id"],
      ["chunks", ["id", "sequence"]],
      ["summaries", "id"],
    ]));
    expect(database.indexes.get("results")).toEqual(new Map([
      ["by-created-at", { keyPath: "createdAt", unique: false }],
    ]));
    expect(database.indexes.get("chunks")).toEqual(new Map([
      ["by-recording", { keyPath: "id", unique: false }],
      ["by-created-at", { keyPath: "createdAt", unique: false }],
    ]));
  });

  it("adds retention indexes when a v2 video database is upgraded", async () => {
    database.version = 2;
    database.createObjectStore("results");
    const chunks = database.createObjectStore("chunks");
    chunks.createIndex("by-recording", "id", { unique: false });
    database.createObjectStore("summaries");

    await cleanupExpiredVideoRecordings(Date.now());

    expect(openedDatabaseVersions).toEqual([3]);
    expect(database.version).toBe(3);
    expect(database.indexes.get("results")).toEqual(new Map([
      ["by-created-at", { keyPath: "createdAt", unique: false }],
    ]));
    expect(database.indexes.get("chunks")).toEqual(new Map([
      ["by-recording", { keyPath: "id", unique: false }],
      ["by-created-at", { keyPath: "createdAt", unique: false }],
    ]));
  });

  it("removes a requested recording and clears expired retained results", async () => {
    const createdAt = Date.now();
    await appendVideoChunk("video-1", 0, new Blob(["recording"]));
    await finalizeVideoRecording({
      id: "video-1", createdAt, completedAt: createdAt + 100, title: "Example", url: "https://example.com",
      options: { quality: "480p", includeAudio: false },
    }, "video/webm");
    await deleteVideoRecording("video-1");
    expect(await getVideoRecording("video-1")).toBeNull();
    expect(await listVideoRecordings()).toEqual([]);

    await appendVideoChunk("video-2", 0, new Blob(["expired"]));
    await finalizeVideoRecording({
      id: "video-2", createdAt: 100, completedAt: 200, title: "Expired", url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm");
    await cleanupExpiredVideoRecordings(100 + VIDEO_RESULT_TTL_MS + 1);
    expect(await getVideoRecording("video-2")).toBeNull();
    expect(await listVideoRecordings(100 + VIDEO_RESULT_TTL_MS + 1)).toEqual([]);

    await appendVideoChunk("abandoned", 0, new Blob(["partial"]), 100);
    await cleanupExpiredVideoRecordings(100 + VIDEO_RESULT_TTL_MS + 1);
    await expect(finalizeVideoRecording({
      id: "abandoned", createdAt, completedAt: createdAt + 100, title: "Abandoned", url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm")).rejects.toThrow("no recorded media");
    expect(await getVideoRecording("abandoned")).toBeNull();
  });

  it("finds expired keys without materializing retained video blobs", async () => {
    const now = Date.now();
    await appendVideoChunk("retained", 0, new Blob(["retained-media"]), now);
    await finalizeVideoRecording({
      id: "retained",
      createdAt: now,
      completedAt: now + 1,
      title: "Retained",
      url: "https://example.com/retained",
      options: { quality: "1080p", includeAudio: false },
    }, "video/webm");
    await appendVideoChunk("expired-partial", 0, new Blob(["expired-media"]), 100);

    wholeStoreReads = [];
    await cleanupExpiredVideoRecordings(100 + VIDEO_RESULT_TTL_MS + 1);

    expect(wholeStoreReads).not.toContain("results");
    expect(wholeStoreReads).not.toContain("chunks");
    expect(retentionCursorRanges).toEqual([
      { store: "results", upper: 101, upperOpen: true },
      { store: "chunks", upper: 101, upperOpen: true },
    ]);
    expect(database.stores.get("results")?.has("retained")).toBe(true);
    expect(database.stores.get("chunks")?.has("expired-partial:0")).toBe(false);
  });

  it("does not expose a recording after its 24-hour retention window", async () => {
    await appendVideoChunk("expired-on-read", 0, new Blob(["expired"]));
    await finalizeVideoRecording({
      id: "expired-on-read",
      createdAt: 100,
      completedAt: 200,
      title: "Expired",
      url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm");

    expect(await getVideoRecording("expired-on-read")).toBeNull();
  });

  it("retains a freshly finalized WebM when the wall clock rolls backward", async () => {
    const recordingStartedAt = 10_000;
    await appendVideoChunk(
      "clock-rollback-result",
      0,
      new Blob(["fresh-media"]),
      recordingStartedAt,
    );
    await finalizeVideoRecording({
      id: "clock-rollback-result",
      createdAt: recordingStartedAt,
      completedAt: recordingStartedAt + 100,
      title: "Clock rollback",
      url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm");
    vi.spyOn(Date, "now").mockReturnValue(1);

    const result = await getVideoRecording("clock-rollback-result");

    expect(result).toMatchObject({
      id: "clock-rollback-result",
      createdAt: recordingStartedAt,
    });
    expect(result?.blob.size).toBeGreaterThan(0);
    expect(database.stores.get("results")?.has("clock-rollback-result")).toBe(true);
  });

  it("does not delete results or chunks created after a cleanup sweep begins", async () => {
    await appendVideoChunk("future-result", 0, new Blob(["result"]), 101);
    await finalizeVideoRecording({
      id: "future-result",
      createdAt: 101,
      completedAt: 102,
      title: "Concurrent result",
      url: "https://example.com",
      options: { quality: "720p", includeAudio: false },
    }, "video/webm");
    await appendVideoChunk("future-chunk", 0, new Blob(["chunk"]), 101);

    await cleanupExpiredVideoRecordings(100);

    expect(database.stores.get("results")?.has("future-result")).toBe(true);
    expect(database.stores.get("chunks")?.has("future-chunk:0")).toBe(true);
  });
});
