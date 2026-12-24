import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaptureMode } from "@/shared/types";
import {
  setCaptureFeedback,
  getCaptureFeedback,
  clearCaptureFeedback,
  clearAllOwnedCaptureFeedback,
  clearCaptureFeedbackIfOwner,
  CAPTURE_FEEDBACK_MAX_AGE,
  CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
  CAPTURE_FEEDBACK_STORAGE_KEY,
  CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX,
  CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX,
  CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX,
  isCaptureFeedbackStorageChange,
  type CaptureFeedback,
  type CaptureFeedbackInput,
  type CaptureFeedbackKind,
} from "@/shared/captureFeedback";

const journalGenerationMocks = vi.hoisted(() => ({
  next: 0,
  allocate: vi.fn<(minimumGeneration?: number, timeoutMs?: number) => Promise<number>>(),
}));

vi.mock("@/shared/journalGeneration", () => ({
  allocateDurableJournalGeneration: journalGenerationMocks.allocate,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, reject, resolve };
}

function ownedEventId(sequence = 1): string {
  return `00000000-0000-4000-8000-${sequence.toString().padStart(12, "0")}`;
}

function ownedSnapshotKey(ownerToken: string, sequence = 1): string {
  return `${CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX}${encodeURIComponent(ownerToken)}:${ownedEventId(sequence)}`;
}

function ownedTombstoneKey(ownerToken: string, sequence = 1): string {
  return `${CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX}${encodeURIComponent(ownerToken)}:${ownedEventId(sequence)}`;
}

const baseFeedback: CaptureFeedbackInput = {
  kind: "success",
  requestedMode: CaptureMode.FullPage,
  message: "Capture completed",
};

describe("captureFeedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    (chrome.storage.local.get as ReturnType<typeof vi.fn>)
      .mockReset()
      .mockResolvedValue({});
    vi.mocked(chrome.storage.local.set).mockReset().mockResolvedValue(undefined);
    vi.mocked(chrome.storage.local.remove).mockReset().mockResolvedValue(undefined);
    (chrome.storage.session.get as ReturnType<typeof vi.fn>)
      .mockReset()
      .mockResolvedValue({});
    vi.mocked(chrome.storage.session.set).mockReset().mockResolvedValue(undefined);
    journalGenerationMocks.next = 0;
    journalGenerationMocks.allocate.mockImplementation(async (minimumGeneration = 0) => {
      journalGenerationMocks.next = Math.max(
        journalGenerationMocks.next + 1,
        minimumGeneration + 1,
      );
      return journalGenerationMocks.next;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("setCaptureFeedback", () => {
    it("stores feedback with a timestamp in an immutable generated-owner snapshot", async () => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);

      await setCaptureFeedback(baseFeedback);

      const written = (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mock.calls[0][0] as Record<string, CaptureFeedback>;
      const [key] = Object.keys(written);
      expect(key).toMatch(new RegExp(`^${CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX}`));
      expect(written[key]).toEqual({
        ...baseFeedback,
        ownerToken: expect.stringMatching(/^capture-feedback:/),
        ownerGeneration: 1,
        timestamp: now,
      });
      expect(chrome.storage.local.set).not.toHaveBeenCalled();
    });

    it("bounds a stalled legacy feedback write", async () => {
      vi.useFakeTimers();
      const stalled = deferred<void>();
      vi.mocked(chrome.storage.session.set).mockImplementationOnce(
        () => stalled.promise,
      );

      const write = setCaptureFeedback(baseFeedback);
      const rejection = expect(write).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);

      await rejection;
      stalled.resolve();
      await Promise.resolve();
    });

    it("stores owned video feedback in an immutable session snapshot", async () => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);
      const feedback: CaptureFeedbackInput = {
        kind: "error",
        requestedMode: "video",
        message: "Video failed",
        ownerToken: "owner-a",
      };

      await setCaptureFeedback(feedback);

      const stored = (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mock.calls[0][0] as Record<string, unknown>;
      const [storedKey] = Object.keys(stored);
      expect(storedKey).toMatch(
        new RegExp(`^${CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX}owner-a:.+`),
      );
      expect(stored[storedKey]).toEqual({
        ...feedback,
        ownerGeneration: 1,
        timestamp: now,
      });
      expect(chrome.storage.local.set).not.toHaveBeenCalled();
    });

    it("uses a fresh immutable event key for repeated writes by one owner", async () => {
      const feedback: CaptureFeedbackInput = {
        kind: "error",
        requestedMode: "video",
        message: "Video failed",
        ownerToken: "owner-a",
      };

      await setCaptureFeedback(feedback);
      await setCaptureFeedback(feedback);

      const keys = (chrome.storage.session.set as ReturnType<typeof vi.fn>).mock.calls
        .map(([values]) => Object.keys(values as Record<string, unknown>)[0]);
      expect(new Set(keys)).toHaveLength(2);
      expect(keys.every((key) => (
        key.startsWith(`${CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX}owner-a:`)
      ))).toBe(true);
      const generations = (chrome.storage.session.set as ReturnType<typeof vi.fn>).mock.calls
        .map(([values]) => Object.values(values as Record<string, CaptureFeedback>)[0].ownerGeneration);
      expect(generations).toEqual([1, 2]);
      expect(chrome.storage.session.remove).not.toHaveBeenCalled();
    });

    it("compacts an older generated feedback payload after its replacement is durable", async () => {
      const storedValues: Record<string, unknown> = {};
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(
        async () => structuredClone(storedValues),
      );
      vi.mocked(chrome.storage.session.set).mockImplementation(async (values) => {
        Object.assign(storedValues, structuredClone(values));
      });
      vi.mocked(chrome.storage.session.remove).mockImplementation(async (keys) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          delete storedValues[key];
        }
      });

      await setCaptureFeedback({
        kind: "error",
        requestedMode: CaptureMode.FullPage,
        message: "Old payload",
      });
      await setCaptureFeedback({
        kind: "success",
        requestedMode: CaptureMode.VisibleArea,
        message: "Replacement payload",
      });

      await vi.waitFor(() => {
        const snapshots = Object.entries(storedValues).filter(([key]) => (
          key.startsWith(CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX)
        ));
        expect(snapshots).toHaveLength(1);
        expect(snapshots[0][1]).toMatchObject({ message: "Replacement payload" });
      });
    });

    it("bounds a stalled owned snapshot without poisoning a replacement write", async () => {
      vi.useFakeTimers();
      const stalled = deferred<void>();
      vi.mocked(chrome.storage.session.set)
        .mockImplementationOnce(() => stalled.promise)
        .mockResolvedValue(undefined);

      const oldWrite = setCaptureFeedback({
        kind: "error",
        requestedMode: "video",
        message: "Old failure",
        ownerToken: "owner-a",
      });
      const oldWriteResult = expect(oldWrite).rejects.toThrow("timed out");
      const replacementWrite = setCaptureFeedback({
        kind: "error",
        requestedMode: "video",
        message: "Replacement failure",
        ownerToken: "owner-b",
      });

      await expect(replacementWrite).resolves.toBeUndefined();
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);
      await oldWriteResult;
      stalled.resolve();
      await Promise.resolve();
    });

    it("drops a rejected owned snapshot from the pending aggregate", async () => {
      vi.mocked(chrome.storage.session.set).mockRejectedValueOnce(
        new Error("session write failed"),
      );

      await expect(setCaptureFeedback({
        kind: "error",
        requestedMode: "video",
        message: "Rejected failure",
        ownerToken: "owner-rejected",
      })).rejects.toThrow("session write failed");

      await expect(getCaptureFeedback()).resolves.toBeNull();
    });
  });

  describe("getCaptureFeedback", () => {
    it("returns feedback when fresh", async () => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);

      const stored = { ...baseFeedback, timestamp: now - 1000 };
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        captureFeedback: stored,
      });

      const result = await getCaptureFeedback();

      expect(result).toEqual(stored);
    });

    it("returns null when feedback is expired", async () => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);

      const stored = {
        ...baseFeedback,
        timestamp: now - CAPTURE_FEEDBACK_MAX_AGE - 1,
      };
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        captureFeedback: stored,
      });

      const result = await getCaptureFeedback();

      expect(result).toBeNull();
    });

    it("durably suppresses and compacts an expired journal head and any late duplicate", async () => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);
      const expired = {
        ...baseFeedback,
        ownerToken: "owner-expired",
        ownerGeneration: 1,
        timestamp: now - CAPTURE_FEEDBACK_MAX_AGE - 1,
      };
      const expiredKey = ownedSnapshotKey("owner-expired");
      const lateKey = ownedSnapshotKey("owner-expired", 2);
      const storedValues: Record<string, unknown> = {
        [expiredKey]: expired,
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(
        async () => structuredClone(storedValues),
      );
      vi.mocked(chrome.storage.session.set).mockImplementation(async (values) => {
        Object.assign(storedValues, structuredClone(values));
      });
      vi.mocked(chrome.storage.session.remove).mockImplementation(async (keys) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          delete storedValues[key];
        }
      });

      await expect(getCaptureFeedback()).resolves.toBeNull();
      await vi.waitFor(() => {
        expect(storedValues[expiredKey]).toBeUndefined();
        expect(Object.entries(storedValues)).toContainEqual([
          expect.stringMatching(new RegExp(`^${CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX}`)),
          { version: 1, ownerGeneration: 1 },
        ]);
      });

      storedValues[lateKey] = structuredClone(expired);
      await expect(getCaptureFeedback()).resolves.toBeNull();
      await vi.waitFor(() => expect(storedValues[lateKey]).toBeUndefined());
    });

    it("does not surface feedback from before a wall-clock rollback", async () => {
      vi.spyOn(Date, "now").mockReturnValue(1_000);
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        captureFeedback: {
          ...baseFeedback,
          timestamp: 1_001,
        },
      });

      await expect(getCaptureFeedback()).resolves.toBeNull();
    });

    it("returns null when no feedback is stored", async () => {
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue(
        {}
      );

      const result = await getCaptureFeedback();

      expect(result).toBeNull();
    });

    it("returns null when feedback has no timestamp", async () => {
      const stored = { kind: "success", message: "done" };
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        captureFeedback: stored,
      });

      const result = await getCaptureFeedback();

      expect(result).toBeNull();
    });

    it("respects custom maxAgeMs parameter", async () => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);

      const stored = { ...baseFeedback, timestamp: now - 5000 };
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        captureFeedback: stored,
      });

      // With a very short maxAge the same feedback should be expired
      const expired = await getCaptureFeedback(3000);
      expect(expired).toBeNull();

      // With a longer maxAge it should be returned
      const fresh = await getCaptureFeedback(10000);
      expect(fresh).toEqual(stored);
    });

    it("suppresses an owned snapshot when its exact tombstone arrives later", async () => {
      const stored = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-a",
        timestamp: Date.now(),
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-a")]: stored,
        [ownedTombstoneKey("owner-a")]: {
          ownerToken: "owner-a",
          timestamp: Date.now(),
        },
      });

      await expect(getCaptureFeedback()).resolves.toBeNull();
    });

    it("suppresses a snapshot that arrives after its exact tombstone", async () => {
      const stored = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-a",
        timestamp: Date.now(),
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedTombstoneKey("owner-a")]: {
          ownerToken: "owner-a",
          timestamp: Date.now(),
        },
        [ownedSnapshotKey("owner-a")]: stored,
      });

      await expect(getCaptureFeedback()).resolves.toBeNull();
    });

    it("does not resurrect an older snapshot after the newest owner is tombstoned", async () => {
      const oldFeedback = {
        ...baseFeedback,
        ownerToken: "owner-a",
        ownerGeneration: 1,
        timestamp: Date.now() - 1,
      };
      const replacement = {
        ...baseFeedback,
        ownerToken: "owner-b",
        ownerGeneration: 2,
        timestamp: Date.now(),
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-a")]: oldFeedback,
        [ownedSnapshotKey("owner-b", 2)]: replacement,
        [ownedTombstoneKey("owner-b")]: {
          ownerToken: "owner-b",
          timestamp: Date.now(),
        },
      });

      await expect(getCaptureFeedback()).resolves.toBeNull();
    });

    it("ignores malformed owned records and key-token mismatches", async () => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);
      const valid = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-a",
        timestamp: now,
      };
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        captureFeedback: { ...baseFeedback, timestamp: now - 1 },
      });
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-a", 1)]: valid,
        [ownedTombstoneKey("owner-b", 2)]: {
          ownerToken: "owner-a",
          timestamp: now + 1,
        },
        [ownedSnapshotKey("owner-invalid", 3)]: {
          ...valid,
          ownerToken: "owner-invalid",
          timestamp: Number.POSITIVE_INFINITY,
        },
        [ownedSnapshotKey("owner-invalid", 4)]: {
          ownerToken: "owner-invalid",
          timestamp: now + 2,
          kind: "fatal",
          requestedMode: "video",
          message: 42,
        },
        [`${CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX}owner-invalid:not-a-uuid`]: {
          ...valid,
          ownerToken: "owner-invalid",
          timestamp: now + 3,
        },
        [ownedSnapshotKey("owner-future", 5)]: {
          ...valid,
          ownerToken: "owner-future",
          timestamp: now + CAPTURE_FEEDBACK_MAX_AGE + 1,
        },
        [`${CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX}${ownedEventId(6)}`]: {
          version: 1,
          ownerGeneration: Number.POSITIVE_INFINITY,
        },
      });

      await expect(getCaptureFeedback()).resolves.toEqual(valid);
    });

    it("rejects negative owned timestamps even with an unbounded requested age", async () => {
      const invalid = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-negative",
        timestamp: -1,
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-negative")]: invalid,
      });

      await expect(getCaptureFeedback(Number.MAX_SAFE_INTEGER)).resolves.toBeNull();
    });

    it("keeps an exact tombstone terminal after the wall clock moves backward", async () => {
      const rolledBackNow = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(rolledBackNow);
      const stored = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-a",
        timestamp: rolledBackNow,
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-a")]: stored,
        [ownedTombstoneKey("owner-a")]: {
          ownerToken: "owner-a",
          timestamp: rolledBackNow + CAPTURE_FEEDBACK_MAX_AGE + 1,
        },
      });

      await expect(getCaptureFeedback()).resolves.toBeNull();
    });

    it("bounds a stalled aggregate read and allows a later read to proceed", async () => {
      vi.useFakeTimers();
      (chrome.storage.session.get as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise(() => undefined))
        .mockResolvedValue({});
      const stalledRead = getCaptureFeedback();
      const stalledResult = expect(stalledRead).rejects.toThrow("timed out");

      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);
      await stalledResult;
      await expect(getCaptureFeedback()).resolves.toBeNull();
    });

    it("keeps a durable tombstone authoritative when its snapshot commits late", async () => {
      const storedValues: Record<string, unknown> = {};
      const snapshotWrite = deferred<void>();
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(async () => (
        structuredClone(storedValues)
      ));
      vi.mocked(chrome.storage.session.set).mockImplementation(async (values) => {
        if (Object.keys(values)[0].startsWith(CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX)) {
          await snapshotWrite.promise;
        }
        Object.assign(storedValues, structuredClone(values));
      });
      vi.mocked(chrome.storage.session.remove).mockImplementation(async (key) => {
        const keys = Array.isArray(key) ? key : [key];
        keys.forEach((entry) => delete storedValues[entry]);
      });

      const lateSnapshot = setCaptureFeedback({
        kind: "error",
        requestedMode: "video",
        message: "Old failure",
        ownerToken: "owner-late-snapshot",
      });
      await Promise.resolve();
      await clearCaptureFeedbackIfOwner("owner-late-snapshot");
      snapshotWrite.resolve();
      await lateSnapshot;

      await expect(getCaptureFeedback()).resolves.toBeNull();
    });

    it("uses a durable frontier to suppress a snapshot committed by an old worker", async () => {
      vi.useFakeTimers();
      const storedValues: Record<string, unknown> = {};
      const releaseOldSnapshot = deferred<void>();
      const oldSnapshotCommitted = deferred<void>();
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(async () => (
        structuredClone(storedValues)
      ));
      vi.mocked(chrome.storage.session.set).mockImplementation(async (values) => {
        const key = Object.keys(values)[0];
        if (key.startsWith(CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX)) {
          await releaseOldSnapshot.promise;
          Object.assign(storedValues, structuredClone(values));
          oldSnapshotCommitted.resolve();
          return;
        }
        Object.assign(storedValues, structuredClone(values));
      });

      const oldWrite = setCaptureFeedback({
        kind: "error",
        requestedMode: "video",
        message: "Old worker failure",
        ownerToken: "owner-old-worker",
      });
      const oldWriteResult = expect(oldWrite).rejects.toThrow("timed out");
      await vi.waitFor(() => expect(chrome.storage.session.set).toHaveBeenCalledOnce());
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);
      await oldWriteResult;

      vi.resetModules();
      const restartedFeedback = await import("@/shared/captureFeedback");
      await expect(restartedFeedback.clearAllOwnedCaptureFeedback()).resolves.toBeUndefined();

      releaseOldSnapshot.resolve();
      await oldSnapshotCommitted.promise;

      await expect(restartedFeedback.getCaptureFeedback()).resolves.toBeNull();
    });

    it("compacts suppressed payload snapshots and obsolete frontiers", async () => {
      const currentFrontierKey =
        `${CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX}${ownedEventId(3)}`;
      const oldFrontierKey =
        `${CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX}${ownedEventId(2)}`;
      const snapshotKey = ownedSnapshotKey("owner-private-payload");
      const storedValues: Record<string, unknown> = {
        [snapshotKey]: {
          ...baseFeedback,
          detail: "Sensitive page detail",
          ownerToken: "owner-private-payload",
          ownerGeneration: 1,
          timestamp: Date.now(),
        },
        [oldFrontierKey]: { version: 1, ownerGeneration: 0 },
        [currentFrontierKey]: { version: 1, ownerGeneration: 1 },
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(
        async () => structuredClone(storedValues),
      );
      vi.mocked(chrome.storage.session.remove).mockImplementation(async (keys) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          delete storedValues[key];
        }
      });

      await expect(getCaptureFeedback()).resolves.toBeNull();
      await vi.waitFor(() => {
        expect(storedValues).not.toHaveProperty(snapshotKey);
        expect(storedValues).not.toHaveProperty(oldFrontierKey);
        expect(storedValues).toHaveProperty(currentFrontierKey);
      });
    });

    it("bounds a long feedback journal to one terminal frontier and suppresses a late lower generation", async () => {
      const storedValues: Record<string, unknown> = {};
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(
        async () => structuredClone(storedValues),
      );
      vi.mocked(chrome.storage.session.set).mockImplementation(async (values) => {
        Object.assign(storedValues, structuredClone(values));
      });
      vi.mocked(chrome.storage.session.remove).mockImplementation(async (keys) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          delete storedValues[key];
        }
      });

      for (let index = 0; index < 24; index += 1) {
        await setCaptureFeedback({
          kind: "error",
          requestedMode: "video",
          message: `Long-session failure ${index}`,
          ownerToken: `owner-long-session-${index}`,
        });
        const feedback = await getCaptureFeedback();
        expect(feedback).not.toBeNull();
        await clearCaptureFeedback(feedback!);
      }
      await expect(getCaptureFeedback()).resolves.toBeNull();

      await vi.waitFor(() => {
        const terminalKeys = Object.keys(storedValues).filter((key) => (
          key.startsWith(CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX)
          || key.startsWith(CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX)
        ));
        expect(terminalKeys).toHaveLength(1);
        expect(Object.keys(storedValues).some((key) => (
          key.startsWith(CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX)
        ))).toBe(false);
      });

      storedValues[ownedSnapshotKey("owner-late-lower-generation", 99)] = {
        ...baseFeedback,
        ownerToken: "owner-late-lower-generation",
        ownerGeneration: 1,
        timestamp: Date.now(),
      };

      await expect(getCaptureFeedback()).resolves.toBeNull();
      await vi.waitFor(() => {
        expect(storedValues).not.toHaveProperty(
          ownedSnapshotKey("owner-late-lower-generation", 99),
        );
        expect(Object.keys(storedValues).filter((key) => (
          key.startsWith(CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX)
          || key.startsWith(CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX)
        ))).toHaveLength(1);
      });
    });

    it("keeps newer generated feedback causal when an old worker commits late", async () => {
      vi.useFakeTimers();
      const storedValues: Record<string, unknown> = {};
      const releaseOldSnapshot = deferred<void>();
      const oldSnapshotCommitted = deferred<void>();
      let snapshotWrites = 0;
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(
        async () => structuredClone(storedValues),
      );
      vi.mocked(chrome.storage.session.set).mockImplementation(async (values) => {
        const key = Object.keys(values)[0];
        if (key.startsWith(CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX)) {
          snapshotWrites += 1;
          if (snapshotWrites === 1) {
            await releaseOldSnapshot.promise;
            Object.assign(storedValues, structuredClone(values));
            oldSnapshotCommitted.resolve();
            return;
          }
        }
        Object.assign(storedValues, structuredClone(values));
      });

      const oldWrite = setCaptureFeedback({
        kind: "error",
        requestedMode: CaptureMode.FullPage,
        message: "Old worker screenshot failure",
      });
      const oldWriteResult = expect(oldWrite).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);
      await oldWriteResult;

      vi.resetModules();
      const restartedFeedback = await import("@/shared/captureFeedback");
      await restartedFeedback.setCaptureFeedback({
        kind: "success",
        requestedMode: CaptureMode.VisibleArea,
        message: "New worker capture",
      });
      const replacement = await restartedFeedback.getCaptureFeedback();
      expect(replacement).toMatchObject({ message: "New worker capture" });

      releaseOldSnapshot.resolve();
      await oldSnapshotCommitted.promise;
      await expect(restartedFeedback.getCaptureFeedback()).resolves.toMatchObject({
        message: "New worker capture",
      });

      await restartedFeedback.clearCaptureFeedback(replacement!);
      await expect(restartedFeedback.getCaptureFeedback()).resolves.toBeNull();
    });

    it("keeps a late durable tombstone authoritative over its earlier snapshot", async () => {
      const storedValues: Record<string, unknown> = {};
      const tombstoneWrite = deferred<void>();
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockImplementation(async () => (
        structuredClone(storedValues)
      ));
      vi.mocked(chrome.storage.session.set).mockImplementation(async (values) => {
        if (Object.keys(values)[0].startsWith(CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX)) {
          await tombstoneWrite.promise;
        }
        Object.assign(storedValues, structuredClone(values));
      });
      vi.mocked(chrome.storage.session.remove).mockImplementation(async (key) => {
        const keys = Array.isArray(key) ? key : [key];
        keys.forEach((entry) => delete storedValues[entry]);
      });

      await setCaptureFeedback({
        kind: "error",
        requestedMode: "video",
        message: "Old failure",
        ownerToken: "owner-late-tombstone",
      });
      const lateTombstone = clearCaptureFeedbackIfOwner("owner-late-tombstone");
      await Promise.resolve();
      tombstoneWrite.resolve();
      await lateTombstone;

      await expect(getCaptureFeedback()).resolves.toBeNull();
    });
  });

  describe("clearCaptureFeedback", () => {
    it("consumes legacy feedback through an immutable frontier", async () => {
      await clearCaptureFeedback({
        ...baseFeedback,
        timestamp: Date.now(),
      });

      const frontier = (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mock.calls[0][0] as Record<string, unknown>;
      expect(Object.keys(frontier)[0]).toMatch(
        new RegExp(`^${CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX}`),
      );
      expect(chrome.storage.local.remove).toHaveBeenCalledWith(
        CAPTURE_FEEDBACK_STORAGE_KEY,
      );
    });

    it("repeats bounded legacy cleanup when an old worker writes after the frontier", async () => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);
      const legacy = { ...baseFeedback, timestamp: now };
      (chrome.storage.local.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [CAPTURE_FEEDBACK_STORAGE_KEY]: legacy,
      });
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [`${CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX}${ownedEventId()}`]: {
          version: 1,
          ownerGeneration: 0,
        },
      });

      await expect(getCaptureFeedback()).resolves.toBeNull();

      expect(chrome.storage.local.remove).toHaveBeenCalledWith(
        CAPTURE_FEEDBACK_STORAGE_KEY,
      );
    });

    it("bounds legacy cleanup after the invalidation frontier is durable", async () => {
      vi.useFakeTimers();
      vi.mocked(chrome.storage.local.remove).mockImplementationOnce(
        () => new Promise<void>(() => undefined),
      );

      const consume = clearCaptureFeedback({
        ...baseFeedback,
        timestamp: Date.now(),
      });
      await vi.waitFor(() => expect(chrome.storage.local.remove).toHaveBeenCalledOnce());
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);

      await expect(consume).resolves.toBeUndefined();
    });

    it("bounds a stalled legacy feedback removal", async () => {
      vi.useFakeTimers();
      const stalled = deferred<void>();
      vi.mocked(chrome.storage.session.set).mockImplementationOnce(
        () => stalled.promise,
      );

      const removal = clearCaptureFeedback({
        ...baseFeedback,
        timestamp: Date.now(),
      });
      const rejection = expect(removal).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);

      await rejection;
      stalled.resolve();
      await Promise.resolve();
    });

    it("leaves the read-only legacy key untouched when aggregate discovery rejects", async () => {
      (chrome.storage.session.get as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(new Error("session read failed"));

      await expect(clearCaptureFeedback()).resolves.toBeUndefined();

      expect(chrome.storage.local.remove).not.toHaveBeenCalled();
      expect(chrome.storage.session.set).not.toHaveBeenCalled();
    });

    it("removes feedback only for the exact owner token", async () => {
      await expect(clearCaptureFeedbackIfOwner("owner-a")).resolves.toBe(true);

      const stored = (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mock.calls[0][0] as Record<string, unknown>;
      const [storedKey] = Object.keys(stored);
      expect(storedKey).toMatch(
        new RegExp(`^${CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX}owner-a:.+`),
      );
      expect(stored[storedKey]).toEqual(expect.objectContaining({ ownerToken: "owner-a" }));
      expect(chrome.storage.local.remove).not.toHaveBeenCalled();
      expect(chrome.storage.session.remove).not.toHaveBeenCalled();
    });

    it("preserves feedback written by a replacement owner", async () => {
      const replacement = {
        ...baseFeedback,
        requestedMode: "video" as const,
        timestamp: Date.now(),
        ownerToken: "owner-b",
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-b")]: replacement,
      });

      await expect(clearCaptureFeedbackIfOwner("owner-a")).resolves.toBe(true);

      await expect(getCaptureFeedback()).resolves.toEqual(replacement);
    });

    it("does not delete newer legacy feedback while consuming an owned error", async () => {
      const tombstoneWrite = deferred<void>();
      const owned = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-a",
        timestamp: Date.now(),
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-a")]: owned,
      });
      vi.mocked(chrome.storage.session.set).mockImplementationOnce(
        () => tombstoneWrite.promise,
      );

      const consume = clearCaptureFeedback();
      await vi.waitFor(() => expect(chrome.storage.session.set).toHaveBeenCalledOnce());
      await setCaptureFeedback({
        kind: "success",
        requestedMode: CaptureMode.VisibleArea,
        message: "New screenshot",
      });
      tombstoneWrite.resolve();
      await consume;

      expect(chrome.storage.local.remove).not.toHaveBeenCalled();
    });

    it("consumes the surfaced owned identity without rereading newer feedback", async () => {
      vi.useFakeTimers();
      const owned = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-surfaced",
        ownerGeneration: 1,
        timestamp: Date.now(),
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>)
        .mockImplementation(() => new Promise(() => undefined));

      const consume = clearCaptureFeedback(owned);
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);

      await expect(consume).resolves.toBeUndefined();
      expect(chrome.storage.local.remove).not.toHaveBeenCalled();
      const writes = (chrome.storage.session.set as ReturnType<typeof vi.fn>).mock.calls;
      expect(Object.values(writes[0][0] as Record<string, unknown>)).toEqual([
        { version: 1, ownerGeneration: 1 },
      ]);
      const tombstone = writes[1][0] as Record<string, unknown>;
      expect(Object.values(tombstone)).toEqual([
        expect.objectContaining({ ownerToken: "owner-surfaced" }),
      ]);
    });

    it("keeps the pending tombstone overlay until every same-owner clear settles", async () => {
      const firstClear = deferred<void>();
      const secondClear = deferred<void>();
      const owned = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-a",
        timestamp: Date.now(),
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-a")]: owned,
      });
      vi.mocked(chrome.storage.session.set)
        .mockImplementationOnce(() => firstClear.promise)
        .mockImplementationOnce(() => secondClear.promise);

      const first = clearCaptureFeedbackIfOwner("owner-a");
      const second = clearCaptureFeedbackIfOwner("owner-a");
      firstClear.resolve();
      await first;

      await expect(getCaptureFeedback()).resolves.toBeNull();
      secondClear.resolve();
      await second;
    });

    it("discovers and tombstones every active owned error after a worker restart", async () => {
      const first = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-a",
        timestamp: Date.now(),
      };
      const second = { ...first, ownerToken: "owner-b" };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-a")]: first,
        [ownedSnapshotKey("owner-b")]: second,
        [ownedTombstoneKey("owner-b")]: {
          ownerToken: "owner-b",
          timestamp: Date.now(),
        },
      });

      await clearAllOwnedCaptureFeedback();

      const writtenEvents = (chrome.storage.session.set as ReturnType<typeof vi.fn>).mock.calls
        .flatMap(([values]) => Object.values(values as Record<string, unknown>));
      expect(writtenEvents).toContainEqual(expect.objectContaining({
        version: 1,
        ownerGeneration: expect.any(Number),
      }));
      const tombstones = writtenEvents.filter((value) => (
        typeof value === "object" && value !== null && "ownerToken" in value
      ));
      expect(tombstones).toEqual([
        expect.objectContaining({ ownerToken: "owner-a" }),
      ]);
    });

    it("bounds a stalled tombstone without blocking a replacement snapshot", async () => {
      vi.useFakeTimers();
      const stalled = deferred<void>();
      vi.mocked(chrome.storage.session.set)
        .mockImplementationOnce(() => stalled.promise)
        .mockResolvedValue(undefined);

      const oldClear = clearCaptureFeedbackIfOwner("owner-a");
      const oldClearResult = expect(oldClear).rejects.toThrow("timed out");
      const replacementWrite = setCaptureFeedback({
        kind: "error",
        requestedMode: "video",
        message: "Replacement failure",
        ownerToken: "owner-b",
      });

      await expect(replacementWrite).resolves.toBeUndefined();
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);
      await oldClearResult;
      stalled.resolve();
      await Promise.resolve();
    });

    it("retries a tombstone that never became durable during discovery", async () => {
      vi.useFakeTimers();
      const stalled = deferred<void>();
      const owned = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-retry",
        timestamp: Date.now(),
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-retry")]: owned,
      });
      vi.mocked(chrome.storage.session.set)
        .mockImplementationOnce(() => stalled.promise)
        .mockResolvedValue(undefined);

      const firstClear = clearCaptureFeedbackIfOwner("owner-retry");
      const firstClearResult = expect(firstClear).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS);
      await firstClearResult;

      await expect(clearAllOwnedCaptureFeedback()).resolves.toBeUndefined();

      expect(chrome.storage.session.set).toHaveBeenCalledTimes(3);
      const retriedEvent = (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mock.calls[2][0] as Record<string, unknown>;
      expect(Object.values(retriedEvent)).toEqual([
        expect.objectContaining({ ownerToken: "owner-retry" }),
      ]);

      stalled.resolve();
      await Promise.resolve();
    });

    it("drops a rejected tombstone from the pending aggregate", async () => {
      const owned = {
        ...baseFeedback,
        requestedMode: "video" as const,
        ownerToken: "owner-a",
        timestamp: Date.now(),
      };
      (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        [ownedSnapshotKey("owner-a")]: owned,
      });
      vi.mocked(chrome.storage.session.set).mockRejectedValueOnce(
        new Error("session clear failed"),
      );

      await expect(clearCaptureFeedbackIfOwner("owner-a"))
        .rejects.toThrow("session clear failed");

      await expect(getCaptureFeedback()).resolves.toEqual(owned);
    });
  });

  describe("feedback kinds", () => {
    const kinds: CaptureFeedbackKind[] = ["success", "warning", "error"];

    it.each(kinds)("stores and retrieves %s feedback kind", async (kind) => {
      const now = 1700000000000;
      vi.spyOn(Date, "now").mockReturnValue(now);

      const feedback: CaptureFeedbackInput = {
        kind,
        requestedMode: CaptureMode.VisibleArea,
        message: `Test ${kind}`,
      };

      await setCaptureFeedback(feedback);
      const written = (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mock.calls[0][0] as Record<string, CaptureFeedback>;
      const stored = Object.values(written)[0];
      expect(stored).toEqual({
        ...feedback,
        ownerToken: expect.stringMatching(/^capture-feedback:/),
        ownerGeneration: 1,
        timestamp: now,
      });
      expect(chrome.storage.local.set).not.toHaveBeenCalled();
      (chrome.storage.session.get as ReturnType<typeof vi.fn>)
        .mockResolvedValue(written);

      const result = await getCaptureFeedback();
      expect(result).toEqual(stored);
      expect(result!.kind).toBe(kind);
    });
  });

  it("recognizes owned invalidation frontier storage changes", () => {
    expect(isCaptureFeedbackStorageChange({
      [`${CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX}${ownedEventId()}`]: {
        newValue: { version: 1, ownerGeneration: 1 },
      },
    })).toBe(true);
  });
});
