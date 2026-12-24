import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CAPTURE_ATTEMPT_JOURNAL_PREFIX,
  CaptureInProgressError,
  createCaptureCoordinator,
  type CaptureAttempt,
  type CaptureCoordinatorRehydrateEpoch,
  type CaptureCoordinatorStorage,
} from "@/background/captureCoordinator";
import { CaptureMode } from "@/shared/types";
import type { CaptureContext } from "@/background/captureContext";

function context(attemptId: string): CaptureContext {
  return Object.freeze({
    attemptId,
    tabId: 42,
    windowId: 7,
    url: "https://example.com",
    title: "Example",
    incognito: false,
    createdAt: 123,
  });
}

const regionSource = {
  incognito: false,
  tabId: 42,
  windowId: 7,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, reject, resolve };
}

function installSessionStorageState(
  initial: Record<string, unknown> = {},
) {
  const state = structuredClone(initial);
  vi.mocked(chrome.storage.session.get).mockImplementation(async (keys) => {
    if (keys === null || keys === undefined) return structuredClone(state);
    const requested = typeof keys === "string"
      ? [keys]
      : Array.isArray(keys)
        ? keys
        : Object.keys(keys);
    return Object.fromEntries(
      requested
        .filter((key) => key in state)
        .map((key) => [key, structuredClone(state[key])]),
    );
  });
  vi.mocked(chrome.storage.session.set).mockImplementation(async (values) => {
    Object.assign(state, structuredClone(values));
  });
  vi.mocked(chrome.storage.session.remove).mockImplementation(async (keys) => {
    for (const key of typeof keys === "string" ? [keys] : keys) {
      delete state[key];
    }
  });
  return state;
}

afterEach(() => {
  vi.useRealTimers();
});

function createStore(initial: CaptureAttempt | null = null) {
  let storedAttempt = initial ? structuredClone(initial) : null;
  let storedStatus: "fresh" | "expired" = "fresh";
  let nextSaveError: Error | null = null;
  const storage: CaptureCoordinatorStorage = {
    clear: async () => {
      storedAttempt = null;
      storedStatus = "fresh";
    },
    load: async () =>
      storedAttempt
        ? {
            attempt: structuredClone(storedAttempt),
            status: storedStatus,
          }
        : null,
    save: async (attempt) => {
      if (nextSaveError) {
        const error = nextSaveError;
        nextSaveError = null;
        throw error;
      }
      storedAttempt = structuredClone(attempt);
      storedStatus = "fresh";
    },
  };

  return {
    failNextSave: (error: Error) => {
      nextSaveError = error;
    },
    expire: () => {
      storedStatus = "expired";
    },
    getStored: () => storedAttempt,
    storage,
  };
}

describe("captureCoordinator", () => {
  it("allows only one global capture attempt at a time", async () => {
    const { storage } = createStore();
    const coordinator = createCaptureCoordinator(storage);

    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.FullPage);

    await expect(
      coordinator.begin(context("attempt-2"), CaptureMode.VisibleArea),
    ).rejects.toThrow(
      CaptureInProgressError,
    );
  });

  it("keeps a region attempt active while the user is selecting", async () => {
    const { storage } = createStore();
    const coordinator = createCaptureCoordinator(storage);

    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase("attempt-1", "selecting-region", "document-1");

    expect(coordinator.getActive()).toMatchObject({
      context: { attemptId: "attempt-1" },
      phase: "selecting-region",
      documentToken: "document-1",
    });
    await expect(
      coordinator.begin(context("attempt-2"), CaptureMode.FullPage),
    ).rejects.toThrow(
      CaptureInProgressError,
    );
  });

  it("reloads and releases a matching persisted region selector for its tab", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });
    const coordinator = createCaptureCoordinator(store.storage);

    await expect(
      coordinator.releaseRegionSelectionForTab(42),
    ).resolves.toBe(true);

    expect(coordinator.getActive()).toBeNull();
    expect(store.getStored()).toBeNull();
  });

  it.each([
    ["another tab", 99, CaptureMode.Region, "selecting-region"],
    ["a non-region capture", 42, CaptureMode.FullPage, "capturing"],
    ["a region capture past selection", 42, CaptureMode.Region, "capturing-region"],
  ] as const)(
    "does not release %s from a tab lifecycle event",
    async (_label, tabId, mode, phase) => {
      const store = createStore({
        context: context("attempt-1"),
        documentToken: "document-1",
        mode,
        phase,
      });
      const coordinator = createCaptureCoordinator(store.storage);

      await expect(
        coordinator.releaseRegionSelectionForTab(tabId),
      ).resolves.toBe(false);

      expect(coordinator.getActive()).toMatchObject({
        context: { attemptId: "attempt-1" },
        mode,
        phase,
      });
      expect(store.getStored()).not.toBeNull();
    },
  );

  it("releases a tab-owned selector without running abandoned-document cleanup", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });
    const cleanupAbandonedAttempt = vi.fn().mockResolvedValue(undefined);
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.rehydrate({
      cleanupAbandonedAttempt,
      validateRegionSelection: vi.fn().mockResolvedValue(true),
    });

    await expect(
      coordinator.releaseRegionSelectionForTab(42),
    ).resolves.toBe(true);

    expect(cleanupAbandonedAttempt).not.toHaveBeenCalled();
    expect(store.getStored()).toBeNull();
  });

  it("reloads storage before release and preserves an external replacement", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.rehydrate({
      validateRegionSelection: vi.fn().mockResolvedValue(true),
    });
    await store.storage.save({
      context: {
        ...context("attempt-2"),
        tabId: 99,
      },
      documentToken: "document-2",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });

    await expect(
      coordinator.releaseRegionSelectionForTab(42),
    ).resolves.toBe(false);

    expect(coordinator.getActive()).toMatchObject({
      context: { attemptId: "attempt-2", tabId: 99 },
      documentToken: "document-2",
    });
    expect(store.getStored()).toMatchObject({
      context: { attemptId: "attempt-2", tabId: 99 },
      documentToken: "document-2",
    });
  });

  it("keeps a later queued capture after releasing the old tab selector", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });
    const coordinator = createCaptureCoordinator(store.storage);

    const release = coordinator.releaseRegionSelectionForTab(42);
    const replacement = coordinator.begin(
      context("attempt-2"),
      CaptureMode.VisibleArea,
    );

    await expect(release).resolves.toBe(true);
    await expect(replacement).resolves.toMatchObject({
      context: { attemptId: "attempt-2" },
      mode: CaptureMode.VisibleArea,
    });
    expect(coordinator.getActive()?.context.attemptId).toBe("attempt-2");
    expect(store.getStored()?.context.attemptId).toBe("attempt-2");
  });

  it("does not let stale completion clear a newer attempt", async () => {
    const { storage } = createStore();
    const coordinator = createCaptureCoordinator(storage);

    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.FullPage);
    await expect(coordinator.finish("attempt-1")).resolves.toBe(true);
    await coordinator.begin(context("attempt-2"), CaptureMode.VisibleArea);

    await expect(coordinator.finish("attempt-1")).resolves.toBe(false);
    expect(coordinator.getActive()?.context.attemptId).toBe("attempt-2");
  });

  it("releases the active attempt on matching cancellation", async () => {
    const { storage } = createStore();
    const coordinator = createCaptureCoordinator(storage);

    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);

    await expect(coordinator.cancel("attempt-1")).resolves.toBe(true);
    expect(coordinator.getActive()).toBeNull();
  });

  it("cleans an exact abandoned attempt before clearing its lock", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    const cleanupAbandonedAttempt = vi.fn(async () => {
      expect(store.getStored()).toMatchObject({
        context: { attemptId: "attempt-1" },
      });
    });
    await coordinator.rehydrate({ cleanupAbandonedAttempt });
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase("attempt-1", "capturing", "document-1");

    await expect(coordinator.abandon("attempt-1")).resolves.toBe(true);

    expect(cleanupAbandonedAttempt).toHaveBeenCalledOnce();
    expect(store.getStored()).toBeNull();
    expect(coordinator.getActive()).toBeNull();
  });

  it("keeps an exact abandoned attempt locked when cleanup fails", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.rehydrate({
      cleanupAbandonedAttempt: async () => {
        throw new Error("cleanup transport unavailable");
      },
    });
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase("attempt-1", "capturing", "document-1");

    await expect(coordinator.abandon("attempt-1")).rejects.toThrow(
      "cleanup transport unavailable",
    );

    expect(coordinator.getActive()).toMatchObject({
      context: { attemptId: "attempt-1" },
    });
    expect(store.getStored()).toMatchObject({
      context: { attemptId: "attempt-1" },
    });
  });

  it("does not clean or clear an abandoned attempt with a stale id", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    const cleanupAbandonedAttempt = vi.fn().mockResolvedValue(undefined);
    await coordinator.rehydrate({ cleanupAbandonedAttempt });
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase("attempt-1", "capturing", "document-1");

    await expect(coordinator.abandon("stale-attempt")).resolves.toBe(false);

    expect(cleanupAbandonedAttempt).not.toHaveBeenCalled();
    expect(coordinator.getActive()).toMatchObject({
      context: { attemptId: "attempt-1" },
    });
    expect(store.getStored()).toMatchObject({
      context: { attemptId: "attempt-1" },
    });
  });

  it("rehydrates a selecting-region attempt after a worker restart", async () => {
    const store = createStore();
    const firstWorker = createCaptureCoordinator(store.storage);
    await firstWorker.rehydrate();
    await firstWorker.begin(context("attempt-1"), CaptureMode.Region);
    await firstWorker.setPhase(
      "attempt-1",
      "selecting-region",
      "document-1",
    );

    const restartedWorker = createCaptureCoordinator(store.storage);
    await restartedWorker.rehydrate({
      validateRegionSelection: vi.fn().mockResolvedValue(true),
    });

    expect(restartedWorker.getActive()).toMatchObject({
      context: { attemptId: "attempt-1" },
      documentToken: "document-1",
      phase: "selecting-region",
    });
    await expect(
      restartedWorker.begin(context("attempt-2"), CaptureMode.FullPage),
    ).rejects.toThrow(CaptureInProgressError);
  });

  it("cleans a persisted selector when no validator is available", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });
    const coordinator = createCaptureCoordinator(store.storage);
    const cleanupAbandonedAttempt = vi.fn(async () => {
      expect(store.getStored()).not.toBeNull();
    });

    await expect(
      coordinator.rehydrate({ cleanupAbandonedAttempt }),
    ).resolves.toBeNull();

    expect(cleanupAbandonedAttempt).toHaveBeenCalledOnce();
    expect(coordinator.getActive()).toBeNull();
    expect(store.getStored()).toBeNull();
  });

  it("cleans an invalid persisted region attempt before releasing it", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });
    const coordinator = createCaptureCoordinator(store.storage);
    const cleanupAbandonedAttempt = vi.fn(async () => {
      expect(store.getStored()).not.toBeNull();
    });

    await expect(
      coordinator.rehydrate({
        cleanupAbandonedAttempt,
        validateRegionSelection: vi.fn().mockResolvedValue(false),
      }),
    ).resolves.toBeNull();

    expect(cleanupAbandonedAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ attemptId: "attempt-1" }),
        phase: "selecting-region",
      }),
      expect.objectContaining({
        epoch: expect.any(Number),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(store.getStored()).toBeNull();
  });

  it("cleans an expired region attempt before releasing its stored lock", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });
    store.expire();
    const coordinator = createCaptureCoordinator(store.storage);
    const cleanupAbandonedAttempt = vi.fn(async () => {
      expect(store.getStored()).not.toBeNull();
    });
    const validateRegionSelection = vi.fn().mockResolvedValue(true);

    await expect(
      coordinator.rehydrate({
        cleanupAbandonedAttempt,
        validateRegionSelection,
      }),
    ).resolves.toBeNull();

    expect(cleanupAbandonedAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ attemptId: "attempt-1" }),
        phase: "selecting-region",
      }),
      expect.objectContaining({
        epoch: expect.any(Number),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(validateRegionSelection).not.toHaveBeenCalled();
    expect(store.getStored()).toBeNull();
  });

  it("cleans an attempt that expires in a live worker before beginning another capture", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    const cleanupAbandonedAttempt = vi.fn(async () => {
      expect(store.getStored()).toMatchObject({
        context: { attemptId: "attempt-1" },
      });
    });

    await coordinator.rehydrate({ cleanupAbandonedAttempt });
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase(
      "attempt-1",
      "selecting-region",
      "document-1",
    );
    store.expire();

    await expect(
      coordinator.begin(context("attempt-2"), CaptureMode.VisibleArea),
    ).resolves.toMatchObject({
      context: { attemptId: "attempt-2" },
      mode: CaptureMode.VisibleArea,
    });

    expect(cleanupAbandonedAttempt).toHaveBeenCalledOnce();
    expect(coordinator.getActive()?.context.attemptId).toBe("attempt-2");
    expect(store.getStored()?.context.attemptId).toBe("attempt-2");
  });

  it("keeps an expired live attempt locked when cleanup fails", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);

    await coordinator.rehydrate({
      cleanupAbandonedAttempt: async () => {
        throw new Error("cleanup transport unavailable");
      },
    });
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase(
      "attempt-1",
      "selecting-region",
      "document-1",
    );
    store.expire();

    await expect(
      coordinator.begin(context("attempt-2"), CaptureMode.VisibleArea),
    ).rejects.toThrow("cleanup transport unavailable");

    expect(coordinator.getActive()?.context.attemptId).toBe("attempt-1");
    expect(store.getStored()?.context.attemptId).toBe("attempt-1");
  });

  it("waits for abandoned-attempt cleanup before clearing non-resumable state", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.FullPage,
      phase: "capturing",
    });
    const coordinator = createCaptureCoordinator(store.storage);
    let releaseCleanup!: () => void;
    const cleanupGate = new Promise<void>((resolve) => {
      releaseCleanup = resolve;
    });
    const cleanupAbandonedAttempt = vi.fn(() => cleanupGate);

    const rehydrate = coordinator.rehydrate({ cleanupAbandonedAttempt });
    await vi.waitFor(() => {
      expect(cleanupAbandonedAttempt).toHaveBeenCalledOnce();
    });
    expect(store.getStored()).not.toBeNull();

    releaseCleanup();
    await expect(rehydrate).resolves.toBeNull();
    expect(store.getStored()).toBeNull();
  });

  it("keeps an abandoned attempt locked when cleanup fails", async () => {
    const store = createStore({
      context: context("attempt-1"),
      documentToken: "document-1",
      mode: CaptureMode.FullPage,
      phase: "capturing",
    });
    const coordinator = createCaptureCoordinator(store.storage);

    await expect(
      coordinator.rehydrate({
        cleanupAbandonedAttempt: async () => {
          throw new Error("cleanup transport unavailable");
        },
      }),
    ).rejects.toThrow("cleanup transport unavailable");

    expect(coordinator.getActive()).toMatchObject({
      context: { attemptId: "attempt-1" },
      phase: "capturing",
    });
    expect(store.getStored()).not.toBeNull();
    await expect(
      coordinator.begin(context("attempt-2"), CaptureMode.VisibleArea),
    ).rejects.toThrow(CaptureInProgressError);
  });

  it("atomically consumes one region selection and preserves its token", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase(
      "attempt-1",
      "selecting-region",
      "document-1",
    );

    const [first, duplicate] = await Promise.all([
      coordinator.consumeRegionSelection(
        "attempt-1",
        "document-1",
        regionSource,
      ),
      coordinator.consumeRegionSelection(
        "attempt-1",
        "document-1",
        regionSource,
      ),
    ]);

    expect([first, duplicate].filter(Boolean)).toHaveLength(1);
    expect(coordinator.getActive()).toMatchObject({
      context: { attemptId: "attempt-1" },
      documentToken: "document-1",
      phase: "capturing-region",
    });
    expect(store.getStored()).toMatchObject({
      documentToken: "document-1",
      phase: "capturing-region",
    });
  });

  it("lets a queued region claim win over a later cancellation", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase(
      "attempt-1",
      "selecting-region",
      "document-1",
    );

    const [claimed, canceled] = await Promise.all([
      coordinator.consumeRegionSelection(
        "attempt-1",
        "document-1",
        regionSource,
      ),
      coordinator.cancelRegionSelection(
        "attempt-1",
        "document-1",
        regionSource,
      ),
    ]);

    expect(claimed?.phase).toBe("capturing-region");
    expect(canceled).toBe(false);
    expect(store.getStored()?.phase).toBe("capturing-region");
  });

  it("lets a queued cancellation win over a later region claim", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase(
      "attempt-1",
      "selecting-region",
      "document-1",
    );

    const [canceled, claimed] = await Promise.all([
      coordinator.cancelRegionSelection(
        "attempt-1",
        "document-1",
        regionSource,
      ),
      coordinator.consumeRegionSelection(
        "attempt-1",
        "document-1",
        regionSource,
      ),
    ]);

    expect(canceled).toBe(true);
    expect(claimed).toBeNull();
    expect(coordinator.getActive()).toBeNull();
    expect(store.getStored()).toBeNull();
  });

  it("does not consume a region attempt from a mismatched sender", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    await coordinator.setPhase(
      "attempt-1",
      "selecting-region",
      "document-1",
    );

    await expect(
      coordinator.consumeRegionSelection("attempt-1", "document-1", {
        ...regionSource,
        tabId: 99,
      }),
    ).resolves.toBeNull();

    expect(coordinator.getActive()?.phase).toBe("selecting-region");
    expect(store.getStored()?.phase).toBe("selecting-region");
  });

  it("does not publish a phase transition when persistence fails", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.rehydrate();
    await coordinator.begin(context("attempt-1"), CaptureMode.Region);
    store.failNextSave(new Error("session storage unavailable"));

    await expect(
      coordinator.setPhase(
        "attempt-1",
        "selecting-region",
        "document-1",
      ),
    ).rejects.toThrow("session storage unavailable");

    expect(coordinator.getActive()?.phase).toBe("countdown");
    expect(store.getStored()?.phase).toBe("countdown");
  });

  it.each([
    ["countdown", CaptureMode.Region, undefined],
    ["capturing", CaptureMode.FullPage, "document-1"],
    ["capturing-region", CaptureMode.Region, "document-1"],
  ] as const)(
    "clears a non-resumable %s phase instead of reviving abandoned work",
    async (phase, mode, documentToken) => {
      const store = createStore({
        context: context("attempt-1"),
        documentToken,
        mode,
        phase,
      });
      const coordinator = createCaptureCoordinator(store.storage);

      await expect(coordinator.rehydrate()).resolves.toBeNull();

      expect(coordinator.getActive()).toBeNull();
      expect(store.getStored()).toBeNull();
    },
  );

  it("bounds a stalled session read and lets a later begin use a fresh read", async () => {
    vi.useFakeTimers();
    installSessionStorageState();
    vi.mocked(chrome.storage.session.get).mockImplementationOnce(
      () => new Promise(() => {}),
    );
    const coordinator = createCaptureCoordinator();

    const stalledRehydrate = coordinator.rehydrate();
    await vi.advanceTimersByTimeAsync(1_001);
    await expect(stalledRehydrate).rejects.toMatchObject({
      name: "TimeoutError",
    });

    await expect(
      coordinator.begin(context("attempt-after-stalled-read"), CaptureMode.VisibleArea),
    ).resolves.toMatchObject({
      context: { attemptId: "attempt-after-stalled-read" },
    });
  });

  it("lets a later begin outrank a timed-out snapshot that lands last", async () => {
    vi.useFakeTimers();
    const state = installSessionStorageState();
    const lateSet = deferred<void>();
    let applyLateSet = () => {};
    vi.mocked(chrome.storage.session.set).mockImplementationOnce((values) => {
      applyLateSet = () => Object.assign(state, structuredClone(values));
      return lateSet.promise;
    });
    const coordinator = createCaptureCoordinator();

    const firstBegin = coordinator.begin(
      context("attempt-late"),
      CaptureMode.FullPage,
    );
    await vi.advanceTimersByTimeAsync(1_001);
    await expect(firstBegin).rejects.toMatchObject({ name: "TimeoutError" });

    await expect(
      coordinator.begin(context("attempt-current"), CaptureMode.VisibleArea),
    ).resolves.toMatchObject({
      context: { attemptId: "attempt-current" },
    });

    applyLateSet();
    lateSet.resolve();
    await lateSet.promise;

    await expect(
      coordinator.begin(context("attempt-third"), CaptureMode.Region),
    ).rejects.toThrow(CaptureInProgressError);
    expect(coordinator.getActive()?.context.attemptId).toBe("attempt-current");
  });

  it("seals a timed-out initial snapshot before its late commit can block a retry", async () => {
    vi.useFakeTimers();
    const state = installSessionStorageState();
    const lateSet = deferred<void>();
    const sealSet = deferred<void>();
    let applyLateSet = () => {};
    let applySealSet = () => {};
    vi.mocked(chrome.storage.session.set).mockClear();
    vi.mocked(chrome.storage.session.set)
      .mockImplementationOnce((values) => {
        applyLateSet = () => Object.assign(state, structuredClone(values));
        return lateSet.promise;
      })
      .mockImplementationOnce((values) => {
        applySealSet = () => Object.assign(state, structuredClone(values));
        return sealSet.promise;
      });
    const coordinator = createCaptureCoordinator();

    const firstBegin = coordinator.begin(
      context("attempt-timeout-before-retry"),
      CaptureMode.FullPage,
    );
    let firstBeginSettled = false;
    void firstBegin.then(
      () => {
        firstBeginSettled = true;
      },
      () => {
        firstBeginSettled = true;
      },
    );
    const firstBeginResult = expect(firstBegin).rejects.toMatchObject({
      name: "TimeoutError",
    });
    await vi.advanceTimersByTimeAsync(1_001);
    await vi.waitFor(() => {
      expect(chrome.storage.session.set).toHaveBeenCalledTimes(2);
    });
    expect(firstBeginSettled).toBe(false);

    applySealSet();
    sealSet.resolve();
    await firstBeginResult;

    applyLateSet();
    lateSet.resolve();
    await lateSet.promise;

    await expect(
      coordinator.begin(context("attempt-after-late-commit"), CaptureMode.VisibleArea),
    ).resolves.toMatchObject({
      context: { attemptId: "attempt-after-late-commit" },
    });
  });

  it("does not resurrect a late initial snapshot after its replacement finished", async () => {
    vi.useFakeTimers();
    const state = installSessionStorageState();
    const lateSet = deferred<void>();
    let applyLateSet = () => {};
    vi.mocked(chrome.storage.session.set).mockImplementationOnce((values) => {
      applyLateSet = () => Object.assign(state, structuredClone(values));
      return lateSet.promise;
    });
    const coordinator = createCaptureCoordinator();

    const firstBegin = coordinator.begin(
      context("attempt-late"),
      CaptureMode.FullPage,
    );
    await vi.advanceTimersByTimeAsync(1_001);
    await expect(firstBegin).rejects.toMatchObject({ name: "TimeoutError" });

    await coordinator.begin(context("attempt-replacement"), CaptureMode.VisibleArea);
    await expect(coordinator.finish("attempt-replacement")).resolves.toBe(true);

    applyLateSet();
    lateSet.resolve();
    await lateSet.promise;

    const restartedCoordinator = createCaptureCoordinator();
    await expect(restartedCoordinator.rehydrate()).resolves.toBeNull();
    await vi.waitFor(() => {
      expect(Object.values(state).some((value) => (
        (value as { kind?: unknown; ownerId?: unknown }).kind === "snapshot"
        && (value as { ownerId?: unknown }).ownerId === "attempt-late"
      ))).toBe(false);
    });
    await expect(
      restartedCoordinator.begin(context("attempt-after-frontier"), CaptureMode.Region),
    ).resolves.toMatchObject({
      context: { attemptId: "attempt-after-frontier" },
    });
  });

  it("compacts completed capture snapshots while retaining the terminal frontier", async () => {
    const state = installSessionStorageState();
    const coordinator = createCaptureCoordinator();

    await coordinator.begin(context("attempt-private-metadata"), CaptureMode.Region);
    await coordinator.setPhase(
      "attempt-private-metadata",
      "selecting-region",
      "document-private",
    );
    await coordinator.finish("attempt-private-metadata");

    await vi.waitFor(() => {
      const events = Object.values(state) as Array<{
        kind?: unknown;
        ownerId?: unknown;
      }>;
      expect(events.some((event) => (
        event.kind === "snapshot"
        && event.ownerId === "attempt-private-metadata"
      ))).toBe(false);
      expect(events.some((event) => (
        event.kind === "tombstone"
        && event.ownerId === "attempt-private-metadata"
      ))).toBe(true);
    });
  });

  it("bounds a long capture journal to one terminal frontier and rejects a late lower generation", async () => {
    const state = installSessionStorageState();
    const coordinator = createCaptureCoordinator();

    for (let index = 0; index < 24; index += 1) {
      const attemptId = `attempt-long-session-${index}`;
      await coordinator.begin(context(attemptId), CaptureMode.VisibleArea);
      await coordinator.finish(attemptId);
    }
    await coordinator.rehydrate();

    await vi.waitFor(() => {
      const events = Object.entries(state)
        .filter(([key]) => key.startsWith(CAPTURE_ATTEMPT_JOURNAL_PREFIX));
      expect(events).toHaveLength(1);
      expect(events[0][1]).toMatchObject({
        kind: "tombstone",
        ownerId: "attempt-long-session-23",
      });
    });

    const terminal = Object.values(state)[0] as {
      ownerGeneration: number;
    };
    const lateAttempt: CaptureAttempt = {
      context: context("attempt-late-lower-generation"),
      mode: CaptureMode.Region,
      phase: "selecting-region",
      documentToken: "document-late",
    };
    state[`${CAPTURE_ATTEMPT_JOURNAL_PREFIX}late-lower-generation`] = {
      attempt: lateAttempt,
      eventGeneration: terminal.ownerGeneration,
      kind: "snapshot",
      ownerGeneration: terminal.ownerGeneration - 1,
      ownerId: lateAttempt.context.attemptId,
      updatedAt: Date.now(),
      version: 1,
    };

    const restartedCoordinator = createCaptureCoordinator();
    await expect(restartedCoordinator.rehydrate()).resolves.toBeNull();
    await vi.waitFor(() => {
      expect(state).not.toHaveProperty(
        `${CAPTURE_ATTEMPT_JOURNAL_PREFIX}late-lower-generation`,
      );
      expect(Object.keys(state).filter((key) => (
        key.startsWith(CAPTURE_ATTEMPT_JOURNAL_PREFIX)
      ))).toHaveLength(1);
    });
  });

  it("keeps a replacement active when an earlier tombstone lands last", async () => {
    vi.useFakeTimers();
    const state = installSessionStorageState();
    const firstWorker = createCaptureCoordinator();
    await firstWorker.begin(context("attempt-old"), CaptureMode.FullPage);

    const lateSet = deferred<void>();
    let applyLateSet = () => {};
    vi.mocked(chrome.storage.session.set).mockImplementationOnce((values) => {
      applyLateSet = () => Object.assign(state, structuredClone(values));
      return lateSet.promise;
    });
    const stalledFinish = firstWorker.finish("attempt-old");
    await vi.advanceTimersByTimeAsync(1_001);
    await expect(stalledFinish).rejects.toMatchObject({ name: "TimeoutError" });

    const restartedWorker = createCaptureCoordinator();
    await expect(restartedWorker.rehydrate()).resolves.toBeNull();
    await expect(
      restartedWorker.begin(context("attempt-new"), CaptureMode.VisibleArea),
    ).resolves.toMatchObject({ context: { attemptId: "attempt-new" } });

    applyLateSet();
    lateSet.resolve();
    await lateSet.promise;

    await expect(
      restartedWorker.begin(context("attempt-third"), CaptureMode.Region),
    ).rejects.toThrow(CaptureInProgressError);
    expect(restartedWorker.getActive()?.context.attemptId).toBe("attempt-new");
  });

  it("seals legacy state after the first valid journal event", async () => {
    const legacyKey = "widesnapActiveCaptureAttempt";
    const state = installSessionStorageState({
      [legacyKey]: {
        attempt: {
          context: context("legacy-attempt"),
          mode: CaptureMode.FullPage,
          phase: "capturing",
        },
        updatedAt: Date.now(),
        version: 1,
      },
    });
    const coordinator = createCaptureCoordinator();

    await expect(coordinator.rehydrate()).resolves.toBeNull();
    await coordinator.begin(context("journal-attempt"), CaptureMode.VisibleArea);

    state[legacyKey] = {
      attempt: {
        context: context("late-legacy-attempt"),
        mode: CaptureMode.Region,
        phase: "selecting-region",
        documentToken: "late-document",
      },
      updatedAt: Date.now() + 10_000,
      version: 1,
    };

    await expect(
      coordinator.begin(context("attempt-third"), CaptureMode.Region),
    ).rejects.toThrow(CaptureInProgressError);
    expect(coordinator.getActive()?.context.attemptId).toBe("journal-attempt");
    const removedKeys = vi.mocked(chrome.storage.session.remove).mock.calls
      .flatMap(([keys]) => typeof keys === "string" ? [keys] : keys);
    expect(removedKeys).not.toContain(legacyKey);
  });

  it("persists a journal revision and rehydrates the exact owner", async () => {
    installSessionStorageState();
    const firstWorker = createCaptureCoordinator();
    await firstWorker.begin(context("attempt-journal"), CaptureMode.Region);
    await firstWorker.setPhase(
      "attempt-journal",
      "selecting-region",
      "document-journal",
    );

    const restartedWorker = createCaptureCoordinator();
    const validateRegionSelection = vi.fn().mockResolvedValue(true);
    await expect(
      restartedWorker.rehydrate({ validateRegionSelection }),
    ).resolves.toMatchObject({
      context: { attemptId: "attempt-journal" },
      documentToken: "document-journal",
      phase: "selecting-region",
    });
    expect(validateRegionSelection).toHaveBeenCalledOnce();
  });

  it("does not let a malformed journal record seal valid legacy state", async () => {
    const legacyKey = "widesnapActiveCaptureAttempt";
    installSessionStorageState({
      [`widesnapCaptureAttemptJournal:malformed`]: {
        attempt: { invalid: true },
        eventGeneration: 2,
        kind: "snapshot",
        ownerGeneration: 2,
        ownerId: "malformed",
        updatedAt: Date.now(),
        version: 1,
      },
      [legacyKey]: {
        attempt: {
          context: context("legacy-valid"),
          documentToken: "legacy-document",
          mode: CaptureMode.Region,
          phase: "selecting-region",
        },
        updatedAt: Date.now(),
        version: 1,
      },
    });
    const coordinator = createCaptureCoordinator();

    await expect(
      coordinator.rehydrate({
        validateRegionSelection: vi.fn().mockResolvedValue(true),
      }),
    ).resolves.toMatchObject({
      context: { attemptId: "legacy-valid" },
      documentToken: "legacy-document",
    });
  });

  it("rejects a phase update after its owner was cleared", async () => {
    const store = createStore();
    const coordinator = createCaptureCoordinator(store.storage);
    await coordinator.begin(context("attempt-cleared"), CaptureMode.Region);
    await coordinator.finish("attempt-cleared");

    await expect(
      coordinator.setPhase("attempt-cleared", "selecting-region", "document-late"),
    ).rejects.toThrow("Capture attempt is no longer active.");
  });

  it("aborts a timed-out rehydrate epoch before a later reconciliation", async () => {
    vi.useFakeTimers();
    const store = createStore({
      context: context("attempt-old"),
      documentToken: "document-old",
      mode: CaptureMode.Region,
      phase: "selecting-region",
    });
    const stalledValidation = deferred<boolean>();
    let staleEpoch: CaptureCoordinatorRehydrateEpoch | null = null;
    const coordinator = createCaptureCoordinator(store.storage);

    const firstRehydrate = coordinator.rehydrate({
      validateRegionSelection: async (_attempt, epoch) => {
        staleEpoch = epoch;
        return stalledValidation.promise;
      },
    });
    await vi.advanceTimersByTimeAsync(1_001);
    await expect(firstRehydrate).rejects.toMatchObject({ name: "TimeoutError" });
    const expiredEpoch = staleEpoch as CaptureCoordinatorRehydrateEpoch | null;
    expect(expiredEpoch?.signal.aborted).toBe(true);
    expect(expiredEpoch?.isCurrent()).toBe(false);

    await expect(
      coordinator.rehydrate({
        validateRegionSelection: vi.fn().mockResolvedValue(true),
      }),
    ).resolves.toMatchObject({ context: { attemptId: "attempt-old" } });
    await coordinator.finish("attempt-old");
    await coordinator.begin(context("attempt-new"), CaptureMode.VisibleArea);

    stalledValidation.resolve(true);
    await stalledValidation.promise;
    expect(coordinator.getActive()?.context.attemptId).toBe("attempt-new");
  });
});
