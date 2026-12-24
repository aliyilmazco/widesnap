import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allocateDurableJournalGeneration } from "@/shared/journalGeneration";
import {
  clearVideoRecordingSession,
  clearVideoRecordingSessionIfMatches,
  failVideoRecordingSessionDurably,
  clearVideoRegionSelectionSession,
  clearVideoRegionSelectionSessionIfMatches,
  getVideoRecordingSession,
  getVideoRegionSelectionSession,
  isVideoRecordingSession,
  isVideoRegionSelectionSession,
  isVideoSessionStorageChange,
  saveVideoRecordingSession,
  saveVideoRegionSelectionSession,
  setVideoRecordingStatus,
  setVideoRecordingStatusIfMatches,
  setVideoRecordingStatusIfMatchesBounded,
  VIDEO_REGION_SELECTION_JOURNAL_PREFIX,
  VIDEO_REGION_SELECTION_TTL_MS,
  VIDEO_SESSION_JOURNAL_PREFIX,
  VIDEO_SESSION_STORAGE_KEY,
  type VideoRecordingSession,
  type VideoRegionSelectionSession,
} from "@/shared/videoSession";

const sessionStorage = new Map<string, unknown>();
const LEGACY_REGION_SESSION_STORAGE_KEY = "widesnapVideoRegionSelection";

interface JournalSequenceDatabaseState {
  version: number;
  nextKey: number;
  openCalls: number;
  abortCalls: number;
  rows: Set<number>;
  hangNextOpen: boolean;
  hangNextTransaction: boolean;
}

class FakeJournalSequenceRequest<T> extends EventTarget {
  result!: T;
  error: DOMException | null = null;
  transaction: IDBTransaction | null = null;

  succeed(result: T): void {
    this.result = result;
    this.dispatchEvent(new Event("success"));
  }
}

class FakeJournalSequenceTransaction extends EventTarget {
  error: DOMException | null = null;
  private aborted = false;
  private pendingRequests = 0;

  constructor(
    private readonly state: JournalSequenceDatabaseState,
    private readonly hangCompletion: boolean,
  ) {
    super();
  }

  objectStore(_name: string): IDBObjectStore {
    return {
      add: (_value: unknown, requestedKey?: IDBValidKey) => {
        const request = new FakeJournalSequenceRequest<IDBValidKey>();
        this.pendingRequests += 1;
        queueMicrotask(() => {
          if (this.aborted) return;
          const key = typeof requestedKey === "number"
            ? requestedKey
            : this.state.nextKey++;
          if (typeof requestedKey === "number") {
            this.state.nextKey = Math.max(this.state.nextKey, requestedKey + 1);
          }
          this.state.rows.add(key);
          request.succeed(key);
          this.finishRequest();
        });
        return request;
      },
      delete: (key: IDBValidKey) => {
        const request = new FakeJournalSequenceRequest<undefined>();
        this.pendingRequests += 1;
        queueMicrotask(() => {
          if (this.aborted) return;
          if (typeof key === "number") this.state.rows.delete(key);
          request.succeed(undefined);
          this.finishRequest();
        });
        return request;
      },
    } as unknown as IDBObjectStore;
  }

  abort(): void {
    if (this.aborted) return;
    this.aborted = true;
    this.state.abortCalls += 1;
    queueMicrotask(() => this.dispatchEvent(new Event("abort")));
  }

  private finishRequest(): void {
    this.pendingRequests -= 1;
    if (this.pendingRequests !== 0 || this.hangCompletion) return;
    queueMicrotask(() => {
      if (!this.aborted && this.pendingRequests === 0) {
        this.dispatchEvent(new Event("complete"));
      }
    });
  }
}

class FakeJournalSequenceDatabase {
  readonly objectStoreNames = {
    contains: (name: string) => name === "sequence" && this.hasStore,
  };
  private hasStore = false;

  constructor(private readonly state: JournalSequenceDatabaseState) {}

  createObjectStore(name: string, options?: IDBObjectStoreParameters): IDBObjectStore {
    expect(name).toBe("sequence");
    expect(options).toEqual({ autoIncrement: true });
    this.hasStore = true;
    return {} as IDBObjectStore;
  }

  transaction(_name: string, _mode: IDBTransactionMode): IDBTransaction {
    const hangCompletion = this.state.hangNextTransaction;
    this.state.hangNextTransaction = false;
    return new FakeJournalSequenceTransaction(
      this.state,
      hangCompletion,
    ) as unknown as IDBTransaction;
  }

  close(): void {}
}

function installJournalSequenceDatabase(): JournalSequenceDatabaseState {
  const state: JournalSequenceDatabaseState = {
    version: 0,
    nextKey: 1,
    openCalls: 0,
    abortCalls: 0,
    rows: new Set(),
    hangNextOpen: false,
    hangNextTransaction: false,
  };
  const database = new FakeJournalSequenceDatabase(state);
  (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = {
    open: (...args: Parameters<IDBFactory["open"]>) => {
      expect(args).toEqual(["widesnap-session-journal-sequence", 1]);
      const requestedVersion = args[1];
      if (requestedVersion !== 1) {
        throw new Error("The journal sequence database version must be 1.");
      }
      state.openCalls += 1;
      const request = new FakeJournalSequenceRequest<IDBDatabase>();
      if (state.hangNextOpen) {
        state.hangNextOpen = false;
        return request as unknown as IDBOpenDBRequest;
      }
      queueMicrotask(() => {
        request.result = database as unknown as IDBDatabase;
        if (state.version < requestedVersion) {
          request.dispatchEvent(new Event("upgradeneeded"));
          state.version = requestedVersion;
        }
        request.succeed(database as unknown as IDBDatabase);
      });
      return request as unknown as IDBOpenDBRequest;
    },
  } as IDBFactory;
  return state;
}

let journalSequenceDatabase: JournalSequenceDatabaseState;

const session: VideoRecordingSession = {
  id: "video-1",
  requestId: "popup-video-request",
  tabId: 4,
  windowId: 8,
  title: "Example",
  url: "https://example.com",
  options: { quality: "1080p", includeAudio: true },
  startedAt: 100,
  status: "starting",
};

const regionSelection: VideoRegionSelectionSession = {
  id: "video-region-1",
  tabId: 4,
  windowId: 8,
  incognito: false,
  title: "Example",
  url: "https://example.com",
  documentToken: "document-1",
  options: { quality: "720p", includeAudio: false },
  createdAt: 500,
};

type SessionStorageKey = string | string[] | null | undefined;

function readStoredValues(key: SessionStorageKey): Record<string, unknown> {
  if (key === null || key === undefined) {
    return Object.fromEntries(sessionStorage.entries());
  }
  const keys = Array.isArray(key) ? key : [key];
  return Object.fromEntries(keys.map((entry) => [entry, sessionStorage.get(entry)]));
}

function writeStoredValues(values: Record<string, unknown>): void {
  Object.entries(values).forEach(([key, value]) => {
    sessionStorage.set(key, structuredClone(value));
  });
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

function neverSettles<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}

function installSessionStorageArea() {
  const area = {
    get: vi.fn(async (key: SessionStorageKey) => readStoredValues(key)),
    set: vi.fn(async (values: Record<string, unknown>) => writeStoredValues(values)),
    remove: vi.fn(async (key: string | string[]) => {
      (Array.isArray(key) ? key : [key]).forEach((entry) => sessionStorage.delete(entry));
    }),
  };
  Object.assign(chrome.storage, {
    session: area,
  });
  return area;
}

beforeEach(() => {
  sessionStorage.clear();
  journalSequenceDatabase = installJournalSequenceDatabase();
  installSessionStorageArea();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("video recording session journal", () => {
  it("persists, updates, and clears through immutable unique journal events", async () => {
    expect(await getVideoRecordingSession()).toBeNull();

    await saveVideoRecordingSession(session);
    expect(await getVideoRecordingSession()).toEqual(session);

    expect(await setVideoRecordingStatus("recording")).toEqual({ ...session, status: "recording" });
    await clearVideoRecordingSession();
    expect(await getVideoRecordingSession()).toBeNull();

    const writtenKeys = (chrome.storage.session.set as ReturnType<typeof vi.fn>).mock.calls
      .flatMap(([values]) => Object.keys(values as Record<string, unknown>));
    expect(writtenKeys).toHaveLength(3);
    expect(new Set(writtenKeys).size).toBe(3);
    expect(writtenKeys.every((key) => key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX))).toBe(true);
    expect(sessionStorage.has(VIDEO_SESSION_STORAGE_KEY)).toBe(false);
    const removedKeys = (chrome.storage.session.remove as ReturnType<typeof vi.fn>).mock.calls
      .flatMap(([keys]) => Array.isArray(keys) ? keys : [keys]);
    expect(removedKeys).not.toContain(VIDEO_SESSION_STORAGE_KEY);
    expect(removedKeys.every((key) => key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX))).toBe(true);
  });

  it("compacts durable superseded snapshots while retaining the active head", async () => {
    await saveVideoRecordingSession(session);
    await setVideoRecordingStatus("recording");
    await setVideoRecordingStatus("paused");

    const storedJournalKeys = [...sessionStorage.keys()]
      .filter((key) => key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX));
    expect(storedJournalKeys).toHaveLength(1);
    expect(await getVideoRecordingSession()).toEqual({ ...session, status: "paused" });
    expect(chrome.storage.session.set).toHaveBeenCalledTimes(3);
    expect(journalSequenceDatabase.openCalls).toBe(1);
  });

  it("allocates unique globally increasing generations for concurrent owner contexts", async () => {
    await Promise.all([
      saveVideoRecordingSession({ ...session, id: "video-concurrent" }),
      saveVideoRegionSelectionSession({ ...regionSelection, id: "region-concurrent" }),
    ]);

    const generations = (chrome.storage.session.set as ReturnType<typeof vi.fn>).mock.calls
      .flatMap(([values]) => Object.values(values as Record<string, Record<string, unknown>>))
      .filter((event) => event.kind === "snapshot")
      .map((event) => event.ownerGeneration)
      .sort((left, right) => Number(left) - Number(right));
    expect(generations).toEqual([1, 2]);
    expect(journalSequenceDatabase.openCalls).toBe(2);
    expect(journalSequenceDatabase.rows).toHaveLength(0);
  });

  it("allocates durable generations for other append-only coordination journals", async () => {
    await expect(allocateDurableJournalGeneration(4)).resolves.toBe(5);
    await expect(allocateDurableJournalGeneration(4)).resolves.toBe(6);
    expect(journalSequenceDatabase.rows.size).toBe(0);
  });

  it("uses a monotonic fallback outside extension contexts without IndexedDB", async () => {
    const indexedDbDescriptor = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: undefined,
    });

    try {
      await expect(allocateDurableJournalGeneration(10_000)).resolves.toBe(10_001);
      await expect(allocateDurableJournalGeneration(10_000)).resolves.toBe(10_002);
    } finally {
      Object.defineProperty(globalThis, "indexedDB", indexedDbDescriptor!);
    }
  });

  it("keeps the durable generator monotonic across database reopens", async () => {
    await saveVideoRecordingSession({ ...session, id: "video-before-reopen" });
    await saveVideoRecordingSession({ ...session, id: "video-after-reopen" });

    const ownerStarts = (chrome.storage.session.set as ReturnType<typeof vi.fn>).mock.calls
      .flatMap(([values]) => Object.values(values as Record<string, Record<string, unknown>>))
      .filter((event) => event.kind === "snapshot" && event.revision === 1)
      .map((event) => event.ownerGeneration);
    expect(ownerStarts).toEqual([1, 2]);
    expect(journalSequenceDatabase.openCalls).toBe(2);
    expect(journalSequenceDatabase.rows).toHaveLength(0);
  });

  it("recovers the durable generator after a database reset without generation reuse", async () => {
    const generations: unknown[] = [];
    const rememberGeneration = (id: string) => {
      const event = [...sessionStorage.values()]
        .map((value) => value as { ownerId?: unknown; ownerGeneration?: unknown })
        .find((value) => value.ownerId === id);
      generations.push(event?.ownerGeneration);
    };

    await saveVideoRecordingSession({ ...session, id: "video-before-reset" });
    rememberGeneration("video-before-reset");
    journalSequenceDatabase.nextKey = 1;

    installSessionStorageArea();
    await saveVideoRegionSelectionSession({
      ...regionSelection,
      id: "region-after-reset",
    });
    rememberGeneration("region-after-reset");
    installSessionStorageArea();
    await saveVideoRecordingSession({ ...session, id: "video-after-reopen" });
    rememberGeneration("video-after-reopen");

    expect(generations).toEqual([1, 2, 3]);
    expect(new Set(generations)).toHaveLength(3);
    expect(journalSequenceDatabase.rows).toHaveLength(0);
  });

  it("fails fast without mutation when the persisted generation is exhausted", async () => {
    sessionStorage.set(`${VIDEO_SESSION_JOURNAL_PREFIX}exhausted-owner`, {
      version: 1,
      ownerId: "exhausted-owner",
      ownerGeneration: Number.MAX_SAFE_INTEGER,
      revision: 1,
      kind: "snapshot",
      session: { ...session, id: "exhausted-owner" },
    });

    await expect(
      saveVideoRecordingSession({ ...session, id: "owner-after-exhaustion" }),
    ).rejects.toThrow("generation is exhausted");
    expect(journalSequenceDatabase.openCalls).toBe(0);
    expect(chrome.storage.session.set).not.toHaveBeenCalled();
  });

  it("fails before journal mutation when allocation times out and lets the next allocation progress", async () => {
    journalSequenceDatabase.hangNextTransaction = true;

    await expect(saveVideoRecordingSession(session, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });
    expect(journalSequenceDatabase.abortCalls).toBe(1);
    expect(chrome.storage.session.set).not.toHaveBeenCalled();

    const replacement = { ...session, id: "video-after-allocator-timeout" };
    await expect(saveVideoRecordingSession(replacement)).resolves.toBeUndefined();
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("bounds a stuck database open without writing a journal event", async () => {
    journalSequenceDatabase.hangNextOpen = true;

    await expect(saveVideoRecordingSession(session, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });
    expect(chrome.storage.session.set).not.toHaveBeenCalled();

    await expect(saveVideoRecordingSession(session)).resolves.toBeUndefined();
    expect(await getVideoRecordingSession()).toEqual(session);
  });

  it("reads the legacy key and leaves an exact-owner tombstone that suppresses it", async () => {
    sessionStorage.set(VIDEO_SESSION_STORAGE_KEY, structuredClone(session));
    expect(await getVideoRecordingSession()).toEqual(session);

    await expect(clearVideoRecordingSessionIfMatches(session.id)).resolves.toBe(true);

    expect(await getVideoRecordingSession()).toBeNull();
    expect(sessionStorage.get(VIDEO_SESSION_STORAGE_KEY)).toEqual(session);
    expect(chrome.storage.session.remove).not.toHaveBeenCalled();
  });

  it("does not resurrect a late legacy recording after the journal is sealed", async () => {
    const journalOwner = { ...session, id: "video-journal-owner" };
    await saveVideoRecordingSession(journalOwner);
    await clearVideoRecordingSessionIfMatches(journalOwner.id);

    sessionStorage.set(VIDEO_SESSION_STORAGE_KEY, structuredClone(session));

    await expect(getVideoRecordingSession()).resolves.toBeNull();
  });

  it("keeps an exact-owner tombstone terminal against a higher-revision late snapshot", async () => {
    await saveVideoRecordingSession(session);
    await clearVideoRecordingSession();
    const [, tombstone] = [...sessionStorage.entries()]
      .find(([key]) => key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX))!;
    const terminal = tombstone as Record<string, unknown>;
    sessionStorage.set(`${VIDEO_SESSION_JOURNAL_PREFIX}late-higher-revision`, {
      ...terminal,
      kind: "snapshot",
      revision: Number(terminal.revision) + 100,
      session,
    });

    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("ignores an older same-owner revision that arrives after the durable head", async () => {
    await saveVideoRecordingSession(session);
    await setVideoRecordingStatus("recording");
    const [, durableHead] = [...sessionStorage.entries()]
      .find(([key]) => key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX))!;
    const head = durableHead as Record<string, unknown>;
    sessionStorage.set(`${VIDEO_SESSION_JOURNAL_PREFIX}late-older-revision`, {
      ...head,
      revision: Number(head.revision) - 1,
      session,
    });

    expect(await getVideoRecordingSession()).toEqual({ ...session, status: "recording" });
  });

  it("fails closed when independent owners claim the same logical generation", async () => {
    sessionStorage.set(`${VIDEO_SESSION_JOURNAL_PREFIX}owner-z`, {
      version: 1,
      ownerId: "zzz-owner",
      ownerGeneration: 1,
      revision: 1,
      kind: "snapshot",
      session: { ...session, id: "zzz-owner" },
    });
    sessionStorage.set(`${VIDEO_SESSION_JOURNAL_PREFIX}owner-a`, {
      version: 1,
      ownerId: "aaa-owner",
      ownerGeneration: 1,
      revision: 1,
      kind: "snapshot",
      session: { ...session, id: "aaa-owner" },
    });

    expect(await getVideoRecordingSession()).toBeNull();
  });

  it("tombstones a migrated legacy owner before saving a replacement", async () => {
    sessionStorage.set(VIDEO_SESSION_STORAGE_KEY, structuredClone(session));
    const replacement = { ...session, id: "video-after-legacy" };

    await saveVideoRecordingSession(replacement);

    expect(await getVideoRecordingSession()).toEqual(replacement);
    expect(sessionStorage.get(VIDEO_SESSION_STORAGE_KEY)).toEqual(session);
  });

  it("rejects malformed or idle session payloads", () => {
    expect(isVideoRecordingSession({ ...session, status: "idle" })).toBe(false);
    expect(isVideoRecordingSession({ ...session, tabId: "4" })).toBe(false);
    expect(isVideoRecordingSession({ ...session, requestId: 42 })).toBe(false);
    expect(isVideoRecordingSession({ ...session, requestId: undefined })).toBe(true);
    expect(isVideoRecordingSession(null)).toBe(false);
  });

  it("updates only the matching owner and can require the exact current status", async () => {
    await saveVideoRecordingSession(session);

    await expect(
      setVideoRecordingStatusIfMatches("video-other", "paused"),
    ).resolves.toBeNull();
    await expect(
      setVideoRecordingStatusIfMatches(session.id, "recording", "paused"),
    ).resolves.toBeNull();
    expect(await getVideoRecordingSession()).toEqual(session);

    await expect(
      setVideoRecordingStatusIfMatches(session.id, "recording", "starting"),
    ).resolves.toEqual({ ...session, status: "recording" });
  });

  it("does not let a timed-out late update resurrect its owner over a replacement", async () => {
    await saveVideoRecordingSession(session);
    const replacement = {
      ...session,
      id: "video-2",
      status: "starting" as const,
    };
    const releaseOldWrite = deferred();
    const oldWriteFinished = deferred();
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(async (values: Record<string, unknown>) => {
      await releaseOldWrite.promise;
      writeStoredValues(values);
      oldWriteFinished.resolve();
    });

    await expect(
      setVideoRecordingStatusIfMatchesBounded(session.id, "paused", 10),
    ).rejects.toMatchObject({ name: "TimeoutError" });
    await expect(clearVideoRecordingSessionIfMatches(session.id)).resolves.toBe(true);
    await saveVideoRecordingSession(replacement);

    releaseOldWrite.resolve();
    await oldWriteFinished.promise;
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("releases the lock but quarantines replacement saves after a never-settling write", async () => {
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(() => neverSettles<void>());

    await expect(saveVideoRecordingSession(session, 10)).rejects.toMatchObject({ name: "TimeoutError" });

    const replacement = { ...session, id: "video-after-save-timeout", startedAt: 101 };
    await expect(saveVideoRecordingSession(replacement, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });
    await clearVideoRecordingSession();
    await saveVideoRecordingSession(replacement, 10);
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("does not let a late timed-out save supersede the replacement that followed it", async () => {
    const releaseOldWrite = deferred();
    const oldWriteFinished = deferred();
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(async (values: Record<string, unknown>) => {
      await releaseOldWrite.promise;
      writeStoredValues(values);
      oldWriteFinished.resolve();
    });

    await expect(saveVideoRecordingSession(session, 10)).rejects.toMatchObject({ name: "TimeoutError" });
    const replacement = { ...session, id: "aaa-video-after-late-save", startedAt: 101 };
    await expect(saveVideoRecordingSession(replacement, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });

    releaseOldWrite.resolve();
    await oldWriteFinished.promise;
    await saveVideoRecordingSession(replacement);
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("keeps a later durable-generation owner active after clock rollback and an old realm write", async () => {
    const oldRealmWrite = deferred();
    const oldRealmWriteFinished = deferred();
    const oldArea = chrome.storage.session as unknown as ReturnType<typeof installSessionStorageArea>;
    (oldArea.set as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (values: Record<string, unknown>) => {
        await oldRealmWrite.promise;
        writeStoredValues(values);
        oldRealmWriteFinished.resolve();
      },
    );
    const oldOwner = { ...session, id: "zzz-old-realm", startedAt: 10_000 };
    await expect(saveVideoRecordingSession(oldOwner, 10)).rejects.toMatchObject({ name: "TimeoutError" });

    installSessionStorageArea();
    const currentOwner = { ...session, id: "aaa-new-realm", startedAt: 1 };
    await saveVideoRecordingSession(currentOwner);
    oldRealmWrite.resolve();
    await oldRealmWriteFinished.promise;

    expect(await getVideoRecordingSession()).toEqual(currentOwner);
  });

  it("keeps a newer terminal owner from resurrecting an older realm write", async () => {
    const oldRealmWrite = deferred();
    const oldRealmWriteFinished = deferred();
    const oldArea = chrome.storage.session as unknown as ReturnType<typeof installSessionStorageArea>;
    (oldArea.set as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (values: Record<string, unknown>) => {
        await oldRealmWrite.promise;
        writeStoredValues(values);
        oldRealmWriteFinished.resolve();
      },
    );
    const oldOwner = { ...session, id: "video-old-realm-terminal-race" };
    await expect(saveVideoRecordingSession(oldOwner, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });

    installSessionStorageArea();
    const terminalOwner = { ...session, id: "video-new-terminal-owner" };
    await saveVideoRecordingSession(terminalOwner);
    await clearVideoRecordingSessionIfMatches(terminalOwner.id);

    oldRealmWrite.resolve();
    await oldRealmWriteFinished.promise;
    expect(await getVideoRecordingSession()).toBeNull();
    await vi.waitFor(() => {
      expect([...sessionStorage.values()].some((value) => (
        (value as { kind?: unknown; ownerId?: unknown }).kind === "snapshot"
        && (value as { ownerId?: unknown }).ownerId === oldOwner.id
      ))).toBe(false);
    });

    const nextOwner = { ...session, id: "video-after-terminal-frontier" };
    await saveVideoRecordingSession(nextOwner);
    expect(await getVideoRecordingSession()).toEqual(nextOwner);
  });

  it("retries an exact terminal until it is durable and ignores the first late tombstone", async () => {
    vi.useFakeTimers();
    await saveVideoRecordingSession(session);
    const firstTombstone = deferred();
    const firstTombstoneCommitted = deferred();
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(async (values: Record<string, unknown>) => {
      await firstTombstone.promise;
      writeStoredValues(values);
      firstTombstoneCommitted.resolve();
    });

    const firstFailure = failVideoRecordingSessionDurably(session.id, 10);
    const firstFailureResult = expect(firstFailure).rejects.toMatchObject({
      name: "TimeoutError",
    });
    await vi.advanceTimersByTimeAsync(10);
    await firstFailureResult;

    await expect(
      failVideoRecordingSessionDurably(session.id, 10),
    ).resolves.toBe(true);
    await expect(
      failVideoRecordingSessionDurably(session.id, 10),
    ).resolves.toBe(true);
    await expect(
      failVideoRecordingSessionDurably("video-without-history", 10),
    ).resolves.toBe(false);
    const replacement = { ...session, id: "video-after-durable-failure" };
    await saveVideoRecordingSession(replacement, 10);

    firstTombstone.resolve();
    await firstTombstoneCommitted.promise;

    await expect(getVideoRecordingSession()).resolves.toEqual(replacement);
  });

  it("bounds long recording and region journals to one terminal frontier each", async () => {
    for (let index = 0; index < 24; index += 1) {
      const recording = { ...session, id: `video-long-session-${index}` };
      const selection = {
        ...regionSelection,
        id: `region-long-session-${index}`,
      };
      await saveVideoRecordingSession(recording);
      await clearVideoRecordingSessionIfMatches(recording.id);
      await saveVideoRegionSelectionSession(selection);
      await clearVideoRegionSelectionSessionIfMatches({ id: selection.id });
    }
    await getVideoRecordingSession();
    await getVideoRegionSelectionSession(500);

    await vi.waitFor(() => {
      const recordingEvents = [...sessionStorage.entries()]
        .filter(([key]) => key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX));
      const regionEvents = [...sessionStorage.entries()]
        .filter(([key]) => key.startsWith(VIDEO_REGION_SELECTION_JOURNAL_PREFIX));
      expect(recordingEvents).toHaveLength(1);
      expect(regionEvents).toHaveLength(1);
      expect(recordingEvents[0][1]).toMatchObject({
        kind: "tombstone",
        ownerId: "video-long-session-23",
      });
      expect(regionEvents[0][1]).toMatchObject({
        kind: "tombstone",
        ownerId: "region-long-session-23",
      });
    });

    const recordingTerminal = [...sessionStorage.values()]
      .find((value) => (
        (value as { ownerId?: unknown }).ownerId === "video-long-session-23"
      )) as { ownerGeneration: number };
    const regionTerminal = [...sessionStorage.values()]
      .find((value) => (
        (value as { ownerId?: unknown }).ownerId === "region-long-session-23"
      )) as { ownerGeneration: number };
    sessionStorage.set(`${VIDEO_SESSION_JOURNAL_PREFIX}late-lower-generation`, {
      version: 1,
      ownerId: "video-late-lower-generation",
      ownerGeneration: recordingTerminal.ownerGeneration - 1,
      revision: 1,
      kind: "snapshot",
      session: { ...session, id: "video-late-lower-generation" },
    });
    sessionStorage.set(`${VIDEO_REGION_SELECTION_JOURNAL_PREFIX}late-lower-generation`, {
      version: 1,
      ownerId: "region-late-lower-generation",
      ownerGeneration: regionTerminal.ownerGeneration - 1,
      revision: 1,
      kind: "snapshot",
      session: { ...regionSelection, id: "region-late-lower-generation" },
    });

    await expect(getVideoRecordingSession()).resolves.toBeNull();
    await expect(getVideoRegionSelectionSession(500)).resolves.toBeNull();
    await vi.waitFor(() => {
      expect([...sessionStorage.keys()].filter((key) => (
        key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX)
      ))).toHaveLength(1);
      expect([...sessionStorage.keys()].filter((key) => (
        key.startsWith(VIDEO_REGION_SELECTION_JOURNAL_PREFIX)
      ))).toHaveLength(1);
    });
  });

  it("releases the lock after a never-settling status write", async () => {
    await saveVideoRecordingSession(session);
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(() => neverSettles<void>());

    await expect(setVideoRecordingStatus("paused", 10)).rejects.toMatchObject({ name: "TimeoutError" });
    await expect(clearVideoRecordingSessionIfMatches(session.id)).resolves.toBe(true);
    const replacement = { ...session, id: "video-after-status-timeout" };
    await saveVideoRecordingSession(replacement);
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("releases the lock but quarantines replacements while a clear never settles", async () => {
    await saveVideoRecordingSession(session);
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(() => neverSettles<void>());

    await expect(clearVideoRecordingSession(10)).rejects.toMatchObject({ name: "TimeoutError" });
    expect(await getVideoRecordingSession()).toBeNull();

    const replacement = { ...session, id: "video-after-clear-timeout", startedAt: 101 };
    await expect(saveVideoRecordingSession(replacement, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });
    await expect(setVideoRecordingStatus("paused", 10)).resolves.toBeNull();
  });

  it("keeps a replacement active after an old timed-out clear completes late", async () => {
    await saveVideoRecordingSession(session);
    const releaseOldWrite = deferred();
    const oldWriteFinished = deferred();
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(async (values: Record<string, unknown>) => {
      await releaseOldWrite.promise;
      writeStoredValues(values);
      oldWriteFinished.resolve();
    });

    await expect(clearVideoRecordingSession(10)).rejects.toMatchObject({ name: "TimeoutError" });
    const replacement = { ...session, id: "aaa-video-after-late-clear", startedAt: 101 };
    await expect(saveVideoRecordingSession(replacement, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });

    releaseOldWrite.resolve();
    await oldWriteFinished.promise;
    await saveVideoRecordingSession(replacement);
    expect(await getVideoRecordingSession()).toEqual(replacement);
  });

  it("recognizes both the legacy key and journal event keys for popup subscriptions", () => {
    expect(isVideoSessionStorageChange({
      [VIDEO_SESSION_STORAGE_KEY]: { newValue: session },
    })).toBe(true);
    expect(isVideoSessionStorageChange({
      [`${VIDEO_SESSION_JOURNAL_PREFIX}event-1`]: { newValue: {} },
    })).toBe(true);
    expect(isVideoSessionStorageChange({
      [`${VIDEO_REGION_SELECTION_JOURNAL_PREFIX}event-1`]: { newValue: {} },
    })).toBe(false);
    expect(isVideoSessionStorageChange({ unrelated: { newValue: true } })).toBe(false);
  });
});

describe("video region selection session journal", () => {
  it("persists and expires a selected-area session with a bounded exact-owner cleanup", async () => {
    await saveVideoRegionSelectionSession(regionSelection);
    expect(await getVideoRegionSelectionSession(500 + VIDEO_REGION_SELECTION_TTL_MS - 1)).toEqual(regionSelection);
    expect(await getVideoRegionSelectionSession(500 + VIDEO_REGION_SELECTION_TTL_MS)).toBeNull();
    expect(isVideoRegionSelectionSession({ ...regionSelection, documentToken: 4 })).toBe(false);
    expect(isVideoRegionSelectionSession(regionSelection)).toBe(true);
    expect(isVideoRegionSelectionSession({
      ...regionSelection,
      requestId: "popup-region-request",
    })).toBe(true);
    expect(isVideoRegionSelectionSession({
      ...regionSelection,
      requestId: 42,
    })).toBe(false);

    await saveVideoRegionSelectionSession(regionSelection);
    await clearVideoRegionSelectionSession();
    expect(await getVideoRegionSelectionSession()).toBeNull();
    const removedKeys = (chrome.storage.session.remove as ReturnType<typeof vi.fn>).mock.calls
      .flatMap(([keys]) => Array.isArray(keys) ? keys : [keys]);
    expect(removedKeys.every((key) => key.startsWith(VIDEO_REGION_SELECTION_JOURNAL_PREFIX))).toBe(true);
  });

  it("expires and tombstones a region selection after a clock rollback", async () => {
    const futureSelection = {
      ...regionSelection,
      id: "video-region-before-clock-rollback",
      createdAt: 10_000,
    };
    await saveVideoRegionSelectionSession(futureSelection);

    await expect(getVideoRegionSelectionSession(1)).resolves.toBeNull();
    expect([...sessionStorage.values()].some((value) => {
      const event = value as { kind?: unknown; ownerId?: unknown };
      return event.kind === "tombstone" && event.ownerId === futureSelection.id;
    })).toBe(true);
  });

  it("does not resurrect a late legacy region selection after the journal is sealed", async () => {
    const journalOwner = { ...regionSelection, id: "video-region-journal-owner" };
    await saveVideoRegionSelectionSession(journalOwner);
    await clearVideoRegionSelectionSessionIfMatches({ id: journalOwner.id });

    sessionStorage.set(
      LEGACY_REGION_SESSION_STORAGE_KEY,
      structuredClone(regionSelection),
    );

    await expect(getVideoRegionSelectionSession(500)).resolves.toBeNull();
  });

  it("does not hold the region lock while a maintenance read times out", async () => {
    await saveVideoRegionSelectionSession(regionSelection);
    const getMock = chrome.storage.session.get as ReturnType<typeof vi.fn>;
    getMock.mockImplementationOnce(() => neverSettles<Record<string, unknown>>());

    await expect(getVideoRegionSelectionSession(500, 10)).rejects.toMatchObject({ name: "TimeoutError" });

    const replacement = { ...regionSelection, id: "video-region-after-read-timeout" };
    await expect(saveVideoRegionSelectionSession(replacement, 10)).resolves.toBeUndefined();
    expect(await getVideoRegionSelectionSession(500)).toEqual(replacement);
  });

  it("does not let a timed-out late region save supersede the next owner", async () => {
    await saveVideoRegionSelectionSession(regionSelection);
    const releaseOldWrite = deferred();
    const oldWriteFinished = deferred();
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(async (values: Record<string, unknown>) => {
      await releaseOldWrite.promise;
      writeStoredValues(values);
      oldWriteFinished.resolve();
    });

    const delayed = { ...regionSelection, id: "video-region-delayed", createdAt: 501 };
    await expect(saveVideoRegionSelectionSession(delayed, 10)).rejects.toMatchObject({ name: "TimeoutError" });
    const replacement = { ...regionSelection, id: "video-region-replacement", createdAt: 502 };
    await expect(saveVideoRegionSelectionSession(replacement, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });

    releaseOldWrite.resolve();
    await oldWriteFinished.promise;
    await saveVideoRegionSelectionSession(replacement);
    expect(await getVideoRegionSelectionSession(502)).toEqual(replacement);
  });

  it("keeps a newer terminal region owner from resurrecting an older realm write", async () => {
    const oldRealmWrite = deferred();
    const oldRealmWriteFinished = deferred();
    const oldArea = chrome.storage.session as unknown as ReturnType<typeof installSessionStorageArea>;
    (oldArea.set as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (values: Record<string, unknown>) => {
        await oldRealmWrite.promise;
        writeStoredValues(values);
        oldRealmWriteFinished.resolve();
      },
    );
    const oldOwner = {
      ...regionSelection,
      id: "video-region-old-realm-terminal-race",
    };
    await expect(saveVideoRegionSelectionSession(oldOwner, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });

    installSessionStorageArea();
    const terminalOwner = {
      ...regionSelection,
      id: "video-region-new-terminal-owner",
    };
    await saveVideoRegionSelectionSession(terminalOwner);
    await clearVideoRegionSelectionSessionIfMatches({ id: terminalOwner.id });

    oldRealmWrite.resolve();
    await oldRealmWriteFinished.promise;
    expect(await getVideoRegionSelectionSession(500)).toBeNull();
    await vi.waitFor(() => {
      expect([...sessionStorage.values()].some((value) => (
        (value as { kind?: unknown; ownerId?: unknown }).kind === "snapshot"
        && (value as { ownerId?: unknown }).ownerId === oldOwner.id
      ))).toBe(false);
    });

    const nextOwner = {
      ...regionSelection,
      id: "video-region-after-terminal-frontier",
    };
    await saveVideoRegionSelectionSession(nextOwner);
    expect(await getVideoRegionSelectionSession(500)).toEqual(nextOwner);
  });

  it("does not let a timed-out late region clear remove a replacement", async () => {
    await saveVideoRegionSelectionSession(regionSelection);
    const releaseOldWrite = deferred();
    const oldWriteFinished = deferred();
    const setMock = chrome.storage.session.set as ReturnType<typeof vi.fn>;
    setMock.mockImplementationOnce(async (values: Record<string, unknown>) => {
      await releaseOldWrite.promise;
      writeStoredValues(values);
      oldWriteFinished.resolve();
    });

    await expect(
      clearVideoRegionSelectionSessionIfMatches({ id: regionSelection.id }, 10),
    ).rejects.toMatchObject({ name: "TimeoutError" });
    const replacement = { ...regionSelection, id: "video-region-after-clear", createdAt: 501 };
    await expect(saveVideoRegionSelectionSession(replacement, 10)).rejects.toMatchObject({
      name: "TimeoutError",
    });

    releaseOldWrite.resolve();
    await oldWriteFinished.promise;
    await saveVideoRegionSelectionSession(replacement);
    expect(await getVideoRegionSelectionSession(501)).toEqual(replacement);
  });
});
