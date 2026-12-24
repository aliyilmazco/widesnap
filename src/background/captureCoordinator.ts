import type { CaptureContext } from "./captureContext";
import { CaptureMode } from "@/shared/types";
import { allocateDurableJournalGeneration } from "@/shared/journalGeneration";

export type CaptureAttemptPhase =
  | "countdown"
  | "capturing"
  | "selecting-region"
  | "capturing-region";

export interface CaptureAttempt {
  readonly context: CaptureContext;
  readonly mode: CaptureMode;
  readonly phase: CaptureAttemptPhase;
  readonly documentToken?: string;
}

export interface CaptureCoordinatorStorage {
  clear: (entry?: CaptureCoordinatorStorageEntry | null) => Promise<void>;
  load: () => Promise<CaptureCoordinatorStorageEntry | null>;
  save: (
    attempt: CaptureAttempt,
    previousEntry?: CaptureCoordinatorStorageEntry | null,
  ) => Promise<CaptureCoordinatorStorageEntry | void>;
  sealIdle?: () => Promise<void>;
}

export interface CaptureCoordinatorStorageEntry {
  readonly attempt: CaptureAttempt;
  readonly eventGeneration?: number;
  readonly ownerGeneration?: number;
  readonly status: "fresh" | "expired";
}

export interface CaptureCoordinatorRehydrateEpoch {
  readonly epoch: number;
  readonly signal: AbortSignal;
  isCurrent: () => boolean;
}

export interface CaptureCoordinatorRehydrateHooks {
  cleanupAbandonedAttempt?: (
    attempt: CaptureAttempt,
    epoch: CaptureCoordinatorRehydrateEpoch,
  ) => Promise<void>;
  validateRegionSelection?: (
    attempt: CaptureAttempt,
    epoch: CaptureCoordinatorRehydrateEpoch,
  ) => Promise<boolean>;
}

export interface RegionAttemptSource {
  readonly incognito: boolean;
  readonly tabId: number;
  readonly windowId: number;
}

export class CaptureInProgressError extends Error {
  constructor() {
    super("A capture is already in progress.");
    this.name = "CaptureInProgressError";
  }
}

export interface CaptureCoordinator {
  abandon: (attemptId: string) => Promise<boolean>;
  begin: (
    context: CaptureContext,
    mode: CaptureMode,
  ) => Promise<CaptureAttempt>;
  cancel: (attemptId: string) => Promise<boolean>;
  cancelRegionSelection: (
    attemptId: string,
    documentToken: string,
    source: RegionAttemptSource,
  ) => Promise<boolean>;
  consumeRegionSelection: (
    attemptId: string,
    documentToken: string,
    source: RegionAttemptSource,
  ) => Promise<CaptureAttempt | null>;
  finish: (attemptId: string) => Promise<boolean>;
  getActive: () => CaptureAttempt | null;
  releaseRegionSelectionForTab: (tabId: number) => Promise<boolean>;
  sealIdle: () => Promise<void>;
  rehydrate: (
    hooks?: CaptureCoordinatorRehydrateHooks,
  ) => Promise<CaptureAttempt | null>;
  setPhase: (
    attemptId: string,
    phase: CaptureAttemptPhase,
    documentToken?: string,
  ) => Promise<CaptureAttempt>;
}

const CAPTURE_ATTEMPT_STORAGE_KEY = "widesnapActiveCaptureAttempt";
export const CAPTURE_ATTEMPT_JOURNAL_PREFIX =
  "widesnapCaptureAttemptJournal:";
export const CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS = 1_000;
const CAPTURE_COORDINATOR_STORAGE_READ_TIMEOUT_MS =
  CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS + 250;
// The default save path can consume separate bounded read, IndexedDB-open,
// sequence-allocation, snapshot-write, and failure-seal operations. Keep the
// outer coordinator scope alive until that recovery path has settled.
const CAPTURE_COORDINATOR_STORAGE_MUTATION_TIMEOUT_MS =
  CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS * 8;
// Keep persisted selection state no longer than the content selector itself.
const CAPTURE_ATTEMPT_TTL_MS = 5 * 60 * 1000;
const CAPTURE_ATTEMPT_JOURNAL_VERSION = 1;
const CAPTURE_IDLE_BARRIER_OWNER_ID = "capture-idle-barrier";

interface StoredCaptureAttempt {
  attempt: CaptureAttempt;
  updatedAt: number;
  version: 1;
}

interface CaptureAttemptJournalEvent {
  readonly attempt?: CaptureAttempt;
  readonly eventGeneration: number;
  readonly kind: "snapshot" | "tombstone";
  readonly ownerGeneration: number;
  readonly ownerId: string;
  readonly updatedAt: number;
  readonly version: typeof CAPTURE_ATTEMPT_JOURNAL_VERSION;
}

interface CaptureAttemptJournalOwner {
  readonly event: CaptureAttemptJournalEvent & { readonly attempt: CaptureAttempt };
  readonly eventKey: string;
  readonly snapshotEventKeys: readonly string[];
}

interface CaptureAttemptJournalAggregate {
  readonly activeOwner: CaptureAttemptJournalOwner | null;
  readonly maxGeneration: number;
  readonly suppressedSnapshotKeys: readonly string[];
}

let fallbackJournalEventKey = 0;

const sessionStorage: CaptureCoordinatorStorage = {
  async clear(entry) {
    const identity = getStorageEntryIdentity(entry);
    if (!identity || !entry) {
      throw new Error("The active capture journal owner is unavailable.");
    }

    const aggregate = await readCaptureAttemptJournal();
    const owner = aggregate.activeOwner;
    if (!owner || !matchesJournalOwnerIdentity(owner, entry, identity)) {
      return;
    }

    const eventGeneration = await allocateDurableJournalGeneration(
      aggregate.maxGeneration,
      CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
    );
    await appendCaptureAttemptJournalEvent({
      eventGeneration,
      kind: "tombstone",
      ownerGeneration: identity.ownerGeneration,
      ownerId: entry.attempt.context.attemptId,
      updatedAt: Date.now(),
      version: CAPTURE_ATTEMPT_JOURNAL_VERSION,
    });
    scheduleCaptureAttemptJournalCompaction(owner.snapshotEventKeys);
  },
  async load() {
    const aggregate = await readCaptureAttemptJournal();
    return aggregate.activeOwner
      ? journalOwnerToStorageEntry(aggregate.activeOwner)
      : null;
  },
  async sealIdle() {
    const aggregate = await readCaptureAttemptJournal();
    if (aggregate.activeOwner) {
      throw new CaptureInProgressError();
    }

    const barrierGeneration = await allocateDurableJournalGeneration(
      aggregate.maxGeneration,
      CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
    );
    await appendCaptureAttemptJournalEvent({
      eventGeneration: barrierGeneration,
      kind: "tombstone",
      ownerGeneration: barrierGeneration,
      ownerId: CAPTURE_IDLE_BARRIER_OWNER_ID,
      updatedAt: Date.now(),
      version: CAPTURE_ATTEMPT_JOURNAL_VERSION,
    });
  },
  async save(attempt, previousEntry = null) {
    const aggregate = await readCaptureAttemptJournal();
    const previousIdentity = getStorageEntryIdentity(previousEntry);
    let ownerGeneration: number;

    if (previousEntry) {
      if (
        !previousIdentity ||
        !matchesJournalRevision(
          aggregate.activeOwner,
          previousEntry,
          previousIdentity,
        )
      ) {
        throw new Error("Capture attempt is no longer active.");
      }
      ownerGeneration = previousIdentity.ownerGeneration;
    } else {
      if (aggregate.activeOwner) {
        throw new CaptureInProgressError();
      }
      ownerGeneration = await allocateDurableJournalGeneration(
        aggregate.maxGeneration,
        CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
      );
    }

    const eventGeneration = previousEntry
      ? await allocateDurableJournalGeneration(
          aggregate.maxGeneration,
          CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
        )
      : ownerGeneration;
    const event: CaptureAttemptJournalEvent = {
      attempt,
      eventGeneration,
      kind: "snapshot",
      ownerGeneration,
      ownerId: attempt.context.attemptId,
      updatedAt: Date.now(),
      version: CAPTURE_ATTEMPT_JOURNAL_VERSION,
    };
    try {
      await appendCaptureAttemptJournalEvent(event);
    } catch (error) {
      if (!previousEntry) {
        await sealFailedCaptureAttemptOwner(
          attempt.context.attemptId,
          ownerGeneration,
          eventGeneration,
        );
      }
      throw error;
    }
    return {
      attempt: freezeAttempt(attempt),
      eventGeneration,
      ownerGeneration,
      status: "fresh",
    };
  },
};

async function sealFailedCaptureAttemptOwner(
  ownerId: string,
  ownerGeneration: number,
  minimumEventGeneration: number,
): Promise<void> {
  const eventGeneration = await allocateDurableJournalGeneration(
    minimumEventGeneration,
    CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
  );
  await appendCaptureAttemptJournalEvent({
    eventGeneration,
    kind: "tombstone",
    ownerGeneration,
    ownerId,
    updatedAt: Date.now(),
    version: CAPTURE_ATTEMPT_JOURNAL_VERSION,
  });
}

async function readCaptureAttemptJournal(): Promise<CaptureAttemptJournalAggregate> {
  const stored = await waitForBoundedResult(
    () => chrome.storage.session.get(null),
    CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
    "The capture coordinator storage read timed out.",
  );
  const events = Object.entries(stored)
    .filter(([key]) => key.startsWith(CAPTURE_ATTEMPT_JOURNAL_PREFIX))
    .map(([key, value]) => ({ event: parseCaptureAttemptJournalEvent(value), key }))
    .filter(
      (entry): entry is { event: CaptureAttemptJournalEvent; key: string } =>
        entry.event !== null,
    );

  if (events.length === 0) {
    const legacy = stored[CAPTURE_ATTEMPT_STORAGE_KEY];
    if (!isStoredCaptureAttempt(legacy)) {
      return {
        activeOwner: null,
        maxGeneration: 0,
        suppressedSnapshotKeys: [],
      };
    }
    return {
      activeOwner: {
        event: {
          attempt: freezeAttempt(legacy.attempt),
          eventGeneration: 0,
          kind: "snapshot",
          ownerGeneration: 0,
          ownerId: legacy.attempt.context.attemptId,
          updatedAt: legacy.updatedAt,
          version: CAPTURE_ATTEMPT_JOURNAL_VERSION,
        },
        eventKey: CAPTURE_ATTEMPT_STORAGE_KEY,
        snapshotEventKeys: [],
      },
      maxGeneration: 0,
      suppressedSnapshotKeys: [],
    };
  }

  let maxGeneration = 0;
  let terminalOwnerGeneration = -1;
  const terminalEvents: Array<{
    event: CaptureAttemptJournalEvent;
    key: string;
  }> = [];
  const snapshots = new Map<string, CaptureAttemptJournalOwner>();
  for (const { event, key } of events) {
    maxGeneration = Math.max(
      maxGeneration,
      event.ownerGeneration,
      event.eventGeneration,
    );
    const ownerKey = getCaptureJournalOwnerKey(
      event.ownerGeneration,
      event.ownerId,
    );
    if (event.kind === "tombstone") {
      terminalEvents.push({ event, key });
      terminalOwnerGeneration = Math.max(
        terminalOwnerGeneration,
        event.ownerGeneration,
      );
      continue;
    }

    const current = snapshots.get(ownerKey);
    const snapshotEventKeys = [
      ...(current?.snapshotEventKeys ?? []),
      key,
    ];
    if (
      !current ||
      event.eventGeneration > current.event.eventGeneration ||
      (event.eventGeneration === current.event.eventGeneration &&
        key > current.eventKey)
    ) {
      snapshots.set(ownerKey, {
        event: event as CaptureAttemptJournalEvent & { attempt: CaptureAttempt },
        eventKey: key,
        snapshotEventKeys,
      });
    } else {
      snapshots.set(ownerKey, { ...current, snapshotEventKeys });
    }
  }

  let activeOwner: CaptureAttemptJournalOwner | null = null;
  const suppressedSnapshotKeys: string[] = [];
  for (const owner of snapshots.values()) {
    if (owner.event.ownerGeneration <= terminalOwnerGeneration) {
      suppressedSnapshotKeys.push(...owner.snapshotEventKeys);
      continue;
    }
    if (
      !activeOwner ||
      owner.event.ownerGeneration > activeOwner.event.ownerGeneration ||
      (owner.event.ownerGeneration === activeOwner.event.ownerGeneration &&
        owner.event.ownerId > activeOwner.event.ownerId) ||
      (owner.event.ownerGeneration === activeOwner.event.ownerGeneration &&
        owner.event.ownerId === activeOwner.event.ownerId &&
        owner.event.eventGeneration > activeOwner.event.eventGeneration)
    ) {
      activeOwner = owner;
    }
  }

  const retainedTerminal = terminalEvents.reduce<{
    event: CaptureAttemptJournalEvent;
    key: string;
  } | null>((retained, candidate) => {
    if (!retained) return candidate;
    if (candidate.event.ownerGeneration !== retained.event.ownerGeneration) {
      return candidate.event.ownerGeneration > retained.event.ownerGeneration
        ? candidate
        : retained;
    }
    if (candidate.event.eventGeneration !== retained.event.eventGeneration) {
      return candidate.event.eventGeneration > retained.event.eventGeneration
        ? candidate
        : retained;
    }
    return candidate.key > retained.key ? candidate : retained;
  }, null);
  const compactableEventKeys = [
    ...suppressedSnapshotKeys,
    ...terminalEvents
      .filter(({ key }) => key !== retainedTerminal?.key)
      .map(({ key }) => key),
  ];
  scheduleCaptureAttemptJournalCompaction(compactableEventKeys);
  return { activeOwner, maxGeneration, suppressedSnapshotKeys };
}

function scheduleCaptureAttemptJournalCompaction(
  keys: readonly string[],
): void {
  const uniqueKeys = [...new Set(keys)].filter((key) => (
    key.startsWith(CAPTURE_ATTEMPT_JOURNAL_PREFIX)
  ));
  if (uniqueKeys.length === 0) return;

  queueMicrotask(() => {
    let removal: Promise<void>;
    try {
      removal = chrome.storage.session.remove(uniqueKeys);
    } catch {
      return;
    }
    void waitForBoundedResult(
      () => removal,
      CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
      "The capture coordinator journal compaction timed out.",
    ).catch(() => undefined);
  });
}

async function appendCaptureAttemptJournalEvent(
  event: CaptureAttemptJournalEvent,
): Promise<void> {
  const key = createCaptureAttemptJournalEventKey();
  await waitForBoundedResult(
    () => chrome.storage.session.set({
      [key]: event,
    }),
    CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
    "The capture coordinator storage write timed out.",
  );
}

function journalOwnerToStorageEntry(
  owner: CaptureAttemptJournalOwner,
): CaptureCoordinatorStorageEntry {
  const age = Date.now() - owner.event.updatedAt;
  return {
    attempt: freezeAttempt(owner.event.attempt),
    eventGeneration: owner.event.eventGeneration,
    ownerGeneration: owner.event.ownerGeneration,
    status:
      age < 0 || age > CAPTURE_ATTEMPT_TTL_MS ? "expired" : "fresh",
  };
}

function matchesJournalOwnerIdentity(
  owner: CaptureAttemptJournalOwner | null,
  entry: CaptureCoordinatorStorageEntry,
  identity: { eventGeneration: number; ownerGeneration: number },
): boolean {
  return (
    owner?.event.ownerId === entry.attempt.context.attemptId &&
    owner.event.ownerGeneration === identity.ownerGeneration
  );
}

function matchesJournalRevision(
  owner: CaptureAttemptJournalOwner | null,
  entry: CaptureCoordinatorStorageEntry,
  identity: { eventGeneration: number; ownerGeneration: number },
): boolean {
  return (
    matchesJournalOwnerIdentity(owner, entry, identity) &&
    owner?.event.eventGeneration === identity.eventGeneration
  );
}

function getStorageEntryIdentity(
  entry?: CaptureCoordinatorStorageEntry | null,
): { eventGeneration: number; ownerGeneration: number } | null {
  if (
    !entry ||
    !isNonNegativeSafeInteger(entry.eventGeneration) ||
    !isNonNegativeSafeInteger(entry.ownerGeneration)
  ) {
    return null;
  }
  return {
    eventGeneration: entry.eventGeneration,
    ownerGeneration: entry.ownerGeneration,
  };
}

function parseCaptureAttemptJournalEvent(
  value: unknown,
): CaptureAttemptJournalEvent | null {
  if (!isRecord(value)) return null;
  if (
    value.version !== CAPTURE_ATTEMPT_JOURNAL_VERSION ||
    (value.kind !== "snapshot" && value.kind !== "tombstone") ||
    typeof value.ownerId !== "string" ||
    value.ownerId.length === 0 ||
    !isNonNegativeSafeInteger(value.ownerGeneration) ||
    !isPositiveSafeInteger(value.eventGeneration) ||
    value.eventGeneration < value.ownerGeneration ||
    typeof value.updatedAt !== "number" ||
    !Number.isFinite(value.updatedAt)
  ) {
    return null;
  }

  if (value.kind === "tombstone") {
    if (value.attempt !== undefined) return null;
    return value as unknown as CaptureAttemptJournalEvent;
  }
  if (
    !isCaptureAttempt(value.attempt) ||
    value.attempt.context.attemptId !== value.ownerId
  ) {
    return null;
  }
  return value as unknown as CaptureAttemptJournalEvent;
}

function createCaptureAttemptJournalEventKey(): string {
  const randomId = typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `fallback-${++fallbackJournalEventKey}-${Math.random().toString(36).slice(2)}`;
  return `${CAPTURE_ATTEMPT_JOURNAL_PREFIX}${randomId}`;
}

function getCaptureJournalOwnerKey(
  ownerGeneration: number,
  ownerId: string,
): string {
  return `${ownerGeneration}:${ownerId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

async function waitForBoundedResult<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
  onTimeout?: () => void,
): Promise<T> {
  let timeout = 0;
  const result = operation();
  try {
    return await Promise.race([
      result,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          onTimeout?.();
          reject(new DOMException(timeoutMessage, "TimeoutError"));
        }, Math.max(1, timeoutMs)) as unknown as number;
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export function createCaptureCoordinator(
  storage: CaptureCoordinatorStorage = sessionStorage,
): CaptureCoordinator {
  let activeEntry: CaptureCoordinatorStorageEntry | null = null;
  let lifecycleHooks: CaptureCoordinatorRehydrateHooks = {};
  let currentScope: CaptureCoordinatorOperationScope | null = null;
  let nextEpoch = 0;
  // Serialize local decisions. The default storage journal provides the
  // cross-worker identity boundary without holding a Web Lock across I/O.
  let mutationTail: Promise<void> = Promise.resolve();

  function enqueue<T>(
    operation: (scope: CaptureCoordinatorOperationScope) => Promise<T>,
  ): Promise<T> {
    const epoch = ++nextEpoch;
    const run = async () => {
      currentScope?.abort();
      const controller = new AbortController();
      const scope: CaptureCoordinatorOperationScope = {
        abort: () => controller.abort(),
        epoch,
        isCurrent: () => currentScope === scope && !controller.signal.aborted,
        signal: controller.signal,
      };
      currentScope = scope;
      try {
        return await operation(scope);
      } finally {
        controller.abort();
        if (currentScope === scope) currentScope = null;
      }
    };
    const result = mutationTail.then(run, run);
    mutationTail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  function finish(attemptId: string): Promise<boolean> {
    return enqueue(async (scope) => {
      await refreshActiveAttempt(scope);
      if (activeEntry?.attempt.context.attemptId !== attemptId) {
        return false;
      }

      await clearActiveEntry(scope, activeEntry);
      return true;
    });
  }

  async function cleanupActiveAttempt(
    scope: CaptureCoordinatorOperationScope,
  ): Promise<void> {
    const entry = activeEntry;
    if (!entry) return;

    if (lifecycleHooks.cleanupAbandonedAttempt) {
      await runCoordinatorDependency(
        scope,
        () => lifecycleHooks.cleanupAbandonedAttempt!(entry.attempt, scope),
        "The abandoned capture cleanup timed out.",
      );
    }
    assertCurrentScope(scope);
    await clearActiveEntry(scope, entry);
  }

  async function clearActiveEntry(
    scope: CaptureCoordinatorOperationScope,
    entry: CaptureCoordinatorStorageEntry,
  ): Promise<void> {
    await runCoordinatorDependency(
      scope,
      () => storage.clear(entry),
      "The capture coordinator storage clear timed out.",
      CAPTURE_COORDINATOR_STORAGE_MUTATION_TIMEOUT_MS,
    );
    assertCurrentScope(scope);
    if (activeEntry === entry || sameStorageOwner(activeEntry, entry)) {
      activeEntry = null;
    }
  }

  async function loadActiveAttempt(
    scope: CaptureCoordinatorOperationScope,
  ): Promise<CaptureCoordinatorStorageEntry | null> {
    const storedEntry = await runCoordinatorDependency(
      scope,
      () => storage.load(),
      "The capture coordinator storage read timed out.",
      CAPTURE_COORDINATOR_STORAGE_READ_TIMEOUT_MS,
    );
    assertCurrentScope(scope);
    activeEntry = storedEntry ? freezeStorageEntry(storedEntry) : null;
    return activeEntry;
  }

  async function persistActiveAttempt(
    scope: CaptureCoordinatorOperationScope,
    attempt: CaptureAttempt,
    previousEntry: CaptureCoordinatorStorageEntry | null,
  ): Promise<CaptureAttempt> {
    const persistedEntry = await runCoordinatorDependency(
      scope,
      () => storage.save(attempt, previousEntry),
      "The capture coordinator storage write timed out.",
      CAPTURE_COORDINATOR_STORAGE_MUTATION_TIMEOUT_MS,
    );
    assertCurrentScope(scope);
    activeEntry = freezeStorageEntry({
      attempt,
      eventGeneration: persistedEntry?.eventGeneration ??
        previousEntry?.eventGeneration,
      ownerGeneration: persistedEntry?.ownerGeneration ??
        previousEntry?.ownerGeneration,
      status: "fresh",
    });
    return activeEntry.attempt;
  }

  async function refreshActiveAttempt(
    scope: CaptureCoordinatorOperationScope,
  ): Promise<void> {
    const storedEntry = await loadActiveAttempt(scope);
    if (storedEntry?.status === "expired") {
      await cleanupActiveAttempt(scope);
    }
  }

  return {
    abandon(attemptId) {
      return enqueue(async (scope) => {
        await refreshActiveAttempt(scope);
        if (activeEntry?.attempt.context.attemptId !== attemptId) {
          return false;
        }

        await cleanupActiveAttempt(scope);
        return true;
      });
    },
    begin(context, mode) {
      return enqueue(async (scope) => {
        await refreshActiveAttempt(scope);
        if (activeEntry) {
          throw new CaptureInProgressError();
        }

        const attempt = freezeAttempt({
          context,
          mode,
          phase: "countdown",
        });
        return persistActiveAttempt(scope, attempt, null);
      });
    },
    cancel: finish,
    cancelRegionSelection(attemptId, documentToken, source) {
      return enqueue(async (scope) => {
        await refreshActiveAttempt(scope);
        if (
          !matchesSelectingRegionAttempt(
            activeEntry?.attempt ?? null,
            attemptId,
            documentToken,
            source,
          )
        ) {
          return false;
        }

        await clearActiveEntry(scope, activeEntry!);
        return true;
      });
    },
    consumeRegionSelection(attemptId, documentToken, source) {
      return enqueue(async (scope) => {
        await refreshActiveAttempt(scope);
        if (
          !matchesSelectingRegionAttempt(
            activeEntry?.attempt ?? null,
            attemptId,
            documentToken,
            source,
          )
        ) {
          return null;
        }

        const previousEntry = activeEntry!;
        const attempt = freezeAttempt({
          ...previousEntry.attempt,
          phase: "capturing-region",
        });
        return persistActiveAttempt(scope, attempt, previousEntry);
      });
    },
    finish,
    getActive() {
      return activeEntry?.attempt ?? null;
    },
    sealIdle() {
      return enqueue(async (scope) => {
        await refreshActiveAttempt(scope);
        if (activeEntry) {
          throw new CaptureInProgressError();
        }
        if (!storage.sealIdle) return;

        await runCoordinatorDependency(
          scope,
          () => storage.sealIdle!(),
          "The capture coordinator idle barrier timed out.",
          CAPTURE_COORDINATOR_STORAGE_MUTATION_TIMEOUT_MS,
        );
        assertCurrentScope(scope);
        activeEntry = null;
      });
    },
    releaseRegionSelectionForTab(tabId) {
      return enqueue(async (scope) => {
        await loadActiveAttempt(scope);
        if (
          activeEntry?.attempt.mode !== CaptureMode.Region ||
          activeEntry.attempt.phase !== "selecting-region" ||
          activeEntry.attempt.context.tabId !== tabId
        ) {
          return false;
        }

        await clearActiveEntry(scope, activeEntry);
        return true;
      });
    },
    rehydrate(hooks = {}) {
      return enqueue(async (scope) => {
        lifecycleHooks = hooks;
        const storedEntry = await loadActiveAttempt(scope);
        if (storedEntry?.status === "expired") {
          await cleanupActiveAttempt(scope);
          return (await loadActiveAttempt(scope))?.attempt ?? null;
        }

        if (
          activeEntry &&
          activeEntry.attempt.mode === CaptureMode.Region &&
          activeEntry.attempt.phase === "selecting-region" &&
          typeof activeEntry.attempt.documentToken === "string"
        ) {
          const validatedEntry = activeEntry;
          const canResume = hooks.validateRegionSelection
            ? await runCoordinatorDependency(
                scope,
                () => hooks.validateRegionSelection!(
                  validatedEntry.attempt,
                  scope,
                ),
                "The capture region validation timed out.",
              )
            : false;
          const currentEntry = await loadActiveAttempt(scope);
          if (!sameStorageOwner(currentEntry, validatedEntry)) {
            return currentEntry?.attempt ?? null;
          }
          if (canResume) {
            return currentEntry!.attempt;
          }
        }

        if (activeEntry) {
          await cleanupActiveAttempt(scope);
          return (await loadActiveAttempt(scope))?.attempt ?? null;
        }
        return null;
      });
    },
    setPhase(attemptId, phase, documentToken) {
      return enqueue(async (scope) => {
        await refreshActiveAttempt(scope);
        if (activeEntry?.attempt.context.attemptId !== attemptId) {
          throw new Error("Capture attempt is no longer active.");
        }

        const previousEntry = activeEntry;
        const attempt = freezeAttempt({
          ...previousEntry.attempt,
          phase,
          documentToken:
            documentToken === undefined
              ? previousEntry.attempt.documentToken
              : documentToken,
        });
        return persistActiveAttempt(scope, attempt, previousEntry);
      });
    },
  };
}

interface CaptureCoordinatorOperationScope
  extends CaptureCoordinatorRehydrateEpoch {
  abort: () => void;
}

async function runCoordinatorDependency<T>(
  scope: CaptureCoordinatorOperationScope,
  operation: () => Promise<T>,
  timeoutMessage: string,
  timeoutMs = CAPTURE_COORDINATOR_OPERATION_TIMEOUT_MS,
): Promise<T> {
  return waitForBoundedResult(
    operation,
    timeoutMs,
    timeoutMessage,
    scope.abort,
  );
}

function assertCurrentScope(scope: CaptureCoordinatorOperationScope): void {
  if (!scope.isCurrent()) {
    throw new DOMException(
      "The capture coordinator operation was superseded.",
      "AbortError",
    );
  }
}

function freezeStorageEntry(
  entry: CaptureCoordinatorStorageEntry,
): CaptureCoordinatorStorageEntry {
  return Object.freeze({
    attempt: freezeAttempt(entry.attempt),
    ...(entry.eventGeneration === undefined
      ? {}
      : { eventGeneration: entry.eventGeneration }),
    ...(entry.ownerGeneration === undefined
      ? {}
      : { ownerGeneration: entry.ownerGeneration }),
    status: entry.status,
  });
}

function sameStorageOwner(
  first: CaptureCoordinatorStorageEntry | null,
  second: CaptureCoordinatorStorageEntry | null,
): boolean {
  if (!first || !second) return false;
  const firstIdentity = getStorageEntryIdentity(first);
  const secondIdentity = getStorageEntryIdentity(second);
  if (firstIdentity && secondIdentity) {
    return (
      firstIdentity.ownerGeneration === secondIdentity.ownerGeneration &&
      first.attempt.context.attemptId === second.attempt.context.attemptId
    );
  }
  return first.attempt.context.attemptId === second.attempt.context.attemptId;
}

function matchesSelectingRegionAttempt(
  attempt: CaptureAttempt | null,
  attemptId: string,
  documentToken: string,
  source: RegionAttemptSource,
): attempt is CaptureAttempt {
  return (
    attempt?.context.attemptId === attemptId &&
    attempt.mode === CaptureMode.Region &&
    attempt.phase === "selecting-region" &&
    attempt.documentToken === documentToken &&
    attempt.context.tabId === source.tabId &&
    attempt.context.windowId === source.windowId &&
    attempt.context.incognito === source.incognito
  );
}

function freezeAttempt(attempt: CaptureAttempt): CaptureAttempt {
  return Object.freeze({
    ...attempt,
    context: Object.freeze({ ...attempt.context }),
  });
}

function isStoredCaptureAttempt(value: unknown): value is StoredCaptureAttempt {
  if (typeof value !== "object" || value === null) return false;
  const stored = value as Partial<StoredCaptureAttempt>;
  return (
    stored.version === 1 &&
    typeof stored.updatedAt === "number" &&
    Number.isFinite(stored.updatedAt) &&
    isCaptureAttempt(stored.attempt)
  );
}

function isCaptureAttempt(value: unknown): value is CaptureAttempt {
  if (typeof value !== "object" || value === null) return false;
  const attempt = value as Partial<CaptureAttempt>;
  const context = attempt.context as Partial<CaptureContext> | undefined;
  const phases: CaptureAttemptPhase[] = [
    "countdown",
    "capturing",
    "selecting-region",
    "capturing-region",
  ];

  return (
    context !== undefined &&
    typeof context.attemptId === "string" &&
    context.attemptId.length > 0 &&
    typeof context.tabId === "number" &&
    Number.isInteger(context.tabId) &&
    typeof context.windowId === "number" &&
    Number.isInteger(context.windowId) &&
    typeof context.url === "string" &&
    typeof context.title === "string" &&
    typeof context.incognito === "boolean" &&
    typeof context.createdAt === "number" &&
    Number.isFinite(context.createdAt) &&
    Object.values(CaptureMode).includes(attempt.mode as CaptureMode) &&
    phases.includes(attempt.phase as CaptureAttemptPhase) &&
    (attempt.documentToken === undefined ||
      (typeof attempt.documentToken === "string" &&
        attempt.documentToken.length > 0))
  );
}

export const captureCoordinator = createCaptureCoordinator();
