import { CaptureMode } from "./types";
import { allocateDurableJournalGeneration } from "./journalGeneration";

export type CaptureFeedbackKind = "success" | "warning" | "error";
export type CaptureFeedbackMode = CaptureMode | "video";

export interface CaptureFeedback {
  kind: CaptureFeedbackKind;
  requestedMode: CaptureFeedbackMode;
  resolvedMode?: CaptureFeedbackMode;
  message: string;
  detail?: string;
  ownerToken?: string;
  ownerGeneration?: number;
  timestamp: number;
}

export type CaptureFeedbackInput = Omit<CaptureFeedback, "timestamp" | "ownerGeneration">;

export const CAPTURE_FEEDBACK_STORAGE_KEY = "captureFeedback";
export const CAPTURE_FEEDBACK_MAX_AGE = 10 * 60 * 1000;
export const CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS = 1_000;
export const CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX =
  "captureFeedbackOwned:snapshot:";
export const CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX =
  "captureFeedbackOwned:tombstone:";
export const CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX =
  "captureFeedbackOwned:frontier:";

const CAPTURE_FEEDBACK_READ_TIMEOUT_MS = 1_000;
const OWNED_CAPTURE_FEEDBACK_EVENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CAPTURE_FEEDBACK_KINDS = new Set<CaptureFeedbackKind>([
  "success",
  "warning",
  "error",
]);
const CAPTURE_FEEDBACK_MODES = new Set<CaptureFeedbackMode>([
  CaptureMode.FullPage,
  CaptureMode.VisibleArea,
  CaptureMode.Region,
  "video",
]);

interface CaptureFeedbackTombstone {
  readonly ownerToken: string;
  readonly ownerGeneration?: number;
  readonly timestamp: number;
}

interface CaptureFeedbackInvalidationFrontier {
  readonly version: 1;
  readonly ownerGeneration: number;
}

interface OwnedFeedbackJournal {
  readonly snapshots: Map<string, CaptureFeedback[]>;
  readonly tombstones: Set<string>;
  readonly durableTombstones: Set<string>;
  readonly maxOwnerGeneration: number;
  readonly maxSnapshotGeneration: number;
  readonly invalidationFrontier: number;
  readonly durableInvalidationFrontier: number;
}

const pendingOwnedSnapshots = new Map<string, CaptureFeedback>();
const pendingOwnedTombstones = new Map<string, CaptureFeedbackTombstone>();
const pendingInvalidationFrontiers = new Map<
  string,
  CaptureFeedbackInvalidationFrontier
>();

function createOwnedEventKey(prefix: string, ownerToken: string): string {
  return `${prefix}${encodeURIComponent(ownerToken)}:${globalThis.crypto.randomUUID()}`;
}

function createInvalidationFrontierKey(): string {
  return `${CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX}${globalThis.crypto.randomUUID()}`;
}

function eventKeyHasUuidSuffix(key: string, prefix: string): boolean {
  return key.startsWith(prefix)
    && OWNED_CAPTURE_FEEDBACK_EVENT_ID_PATTERN.test(key.slice(prefix.length));
}

function ownedEventKeyMatches(
  key: string,
  prefix: string,
  ownerToken: string,
): boolean {
  const ownerPrefix = `${prefix}${encodeURIComponent(ownerToken)}:`;
  return eventKeyHasUuidSuffix(key, ownerPrefix);
}

function isCaptureFeedbackTimestamp(value: unknown): value is number {
  return typeof value === "number"
    && Number.isFinite(value)
    && value >= 0
    && value <= Date.now() + CAPTURE_FEEDBACK_MAX_AGE;
}

function isCaptureFeedbackTombstoneTimestamp(value: unknown): value is number {
  return typeof value === "number"
    && Number.isFinite(value)
    && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number"
    && Number.isSafeInteger(value)
    && value > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number"
    && Number.isSafeInteger(value)
    && value >= 0;
}

function getCaptureFeedbackOwnerGeneration(feedback: CaptureFeedback): number {
  return feedback.ownerGeneration ?? 0;
}

function waitForCaptureFeedbackResult<T>(
  operation: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out.`));
    }, timeoutMs);
    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function isCaptureFeedbackKind(value: unknown): value is CaptureFeedbackKind {
  return typeof value === "string"
    && CAPTURE_FEEDBACK_KINDS.has(value as CaptureFeedbackKind);
}

function isCaptureFeedbackMode(value: unknown): value is CaptureFeedbackMode {
  return typeof value === "string"
    && CAPTURE_FEEDBACK_MODES.has(value as CaptureFeedbackMode);
}

function isStoredCaptureFeedback(
  value: unknown,
  ownerRequired = false,
): value is CaptureFeedback {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CaptureFeedback>;
  return isCaptureFeedbackKind(candidate.kind)
    && isCaptureFeedbackMode(candidate.requestedMode)
    && (candidate.resolvedMode === undefined || isCaptureFeedbackMode(candidate.resolvedMode))
    && typeof candidate.message === "string"
    && (candidate.detail === undefined || typeof candidate.detail === "string")
    && isCaptureFeedbackTimestamp(candidate.timestamp)
    && (
      candidate.ownerGeneration === undefined
      || isPositiveSafeInteger(candidate.ownerGeneration)
    )
    && (
      ownerRequired
        ? typeof candidate.ownerToken === "string" && candidate.ownerToken.length > 0
        : candidate.ownerToken === undefined
          || (typeof candidate.ownerToken === "string" && candidate.ownerToken.length > 0)
    );
}

function isStoredInvalidationFrontier(
  value: unknown,
): value is CaptureFeedbackInvalidationFrontier {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CaptureFeedbackInvalidationFrontier>;
  return candidate.version === 1
    && isNonNegativeSafeInteger(candidate.ownerGeneration);
}

function isStoredCaptureFeedbackTombstone(
  value: unknown,
): value is CaptureFeedbackTombstone {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CaptureFeedbackTombstone>;
  return typeof candidate.ownerToken === "string"
    && candidate.ownerToken.length > 0
    && (
      candidate.ownerGeneration === undefined
      || isPositiveSafeInteger(candidate.ownerGeneration)
    )
    && isCaptureFeedbackTombstoneTimestamp(candidate.timestamp);
}

function addOwnedSnapshot(
  snapshots: Map<string, CaptureFeedback[]>,
  feedback: CaptureFeedback,
): void {
  const ownerToken = feedback.ownerToken!;
  const ownerSnapshots = snapshots.get(ownerToken) ?? [];
  ownerSnapshots.push(feedback);
  snapshots.set(ownerToken, ownerSnapshots);
}

function getOwnedFeedbackJournal(
  values: Record<string, unknown>,
): OwnedFeedbackJournal {
  const snapshots = new Map<string, CaptureFeedback[]>();
  const tombstones = new Set<string>();
  const durableTombstones = new Set<string>();
  const snapshotEvents: Array<{
    key: string;
    feedback: CaptureFeedback;
    durable: boolean;
  }> = [];
  const durableTerminalEvents: Array<{
    key: string;
    ownerGeneration: number;
  }> = [];
  const durableGenerationlessTombstones: Array<{
    key: string;
    ownerToken: string;
  }> = [];
  let maxOwnerGeneration = 0;
  let invalidationFrontier = -1;
  let durableInvalidationFrontier = -1;
  for (const [key, value] of Object.entries(values)) {
    if (
      eventKeyHasUuidSuffix(key, CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX)
      && isStoredInvalidationFrontier(value)
    ) {
      maxOwnerGeneration = Math.max(maxOwnerGeneration, value.ownerGeneration);
      invalidationFrontier = Math.max(invalidationFrontier, value.ownerGeneration);
      durableInvalidationFrontier = Math.max(
        durableInvalidationFrontier,
        value.ownerGeneration,
      );
      durableTerminalEvents.push({
        key,
        ownerGeneration: value.ownerGeneration,
      });
      continue;
    }
    if (
      key.startsWith(CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX)
      && isStoredCaptureFeedback(value, true)
      && ownedEventKeyMatches(
        key,
        CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX,
        value.ownerToken!,
      )
    ) {
      addOwnedSnapshot(snapshots, value);
      snapshotEvents.push({ key, feedback: value, durable: true });
      maxOwnerGeneration = Math.max(
        maxOwnerGeneration,
        getCaptureFeedbackOwnerGeneration(value),
      );
      continue;
    }
    if (
      key.startsWith(CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX)
      && isStoredCaptureFeedbackTombstone(value)
      && ownedEventKeyMatches(
        key,
        CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX,
        value.ownerToken,
      )
    ) {
      tombstones.add(value.ownerToken);
      durableTombstones.add(value.ownerToken);
      if (value.ownerGeneration === undefined) {
        durableGenerationlessTombstones.push({
          key,
          ownerToken: value.ownerToken,
        });
      } else {
        maxOwnerGeneration = Math.max(
          maxOwnerGeneration,
          value.ownerGeneration,
        );
        invalidationFrontier = Math.max(
          invalidationFrontier,
          value.ownerGeneration,
        );
        durableInvalidationFrontier = Math.max(
          durableInvalidationFrontier,
          value.ownerGeneration,
        );
        durableTerminalEvents.push({
          key,
          ownerGeneration: value.ownerGeneration,
        });
      }
    }
  }
  for (const [key, feedback] of pendingOwnedSnapshots) {
    if (ownedEventKeyMatches(
      key,
      CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX,
      feedback.ownerToken!,
    )) {
      addOwnedSnapshot(snapshots, feedback);
      snapshotEvents.push({ key, feedback, durable: false });
      maxOwnerGeneration = Math.max(
        maxOwnerGeneration,
        getCaptureFeedbackOwnerGeneration(feedback),
      );
    }
  }
  for (const [key, tombstone] of pendingOwnedTombstones) {
    if (ownedEventKeyMatches(
      key,
      CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX,
      tombstone.ownerToken,
    )) {
      tombstones.add(tombstone.ownerToken);
      if (tombstone.ownerGeneration !== undefined) {
        maxOwnerGeneration = Math.max(
          maxOwnerGeneration,
          tombstone.ownerGeneration,
        );
        invalidationFrontier = Math.max(
          invalidationFrontier,
          tombstone.ownerGeneration,
        );
      }
    }
  }
  for (const [key, frontier] of pendingInvalidationFrontiers) {
    if (eventKeyHasUuidSuffix(key, CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX)) {
      maxOwnerGeneration = Math.max(maxOwnerGeneration, frontier.ownerGeneration);
      invalidationFrontier = Math.max(invalidationFrontier, frontier.ownerGeneration);
    }
  }
  const newestTerminalKeys = durableTerminalEvents
    .filter((event) => event.ownerGeneration === durableInvalidationFrontier)
    .map((event) => event.key)
    .sort();
  const retainedTerminalKey = newestTerminalKeys[newestTerminalKeys.length - 1];
  const maxDurableSnapshotGeneration = snapshotEvents.reduce(
    (maximum, event) => event.durable
      ? Math.max(maximum, getCaptureFeedbackOwnerGeneration(event.feedback))
      : maximum,
    -1,
  );
  const compactableKeys = [
    ...snapshotEvents
      .filter(({ feedback }) => (
        durableTombstones.has(feedback.ownerToken!)
        || getCaptureFeedbackOwnerGeneration(feedback) <= durableInvalidationFrontier
        || getCaptureFeedbackOwnerGeneration(feedback) < maxDurableSnapshotGeneration
      ))
      .map(({ key }) => key),
    ...durableTerminalEvents
      .filter(({ key }) => key !== retainedTerminalKey)
      .map(({ key }) => key),
    ...durableGenerationlessTombstones
      .filter(({ ownerToken }) => durableTerminalEvents.some((event) => (
        event.key.startsWith(
          `${CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX}${encodeURIComponent(ownerToken)}:`,
        )
      )))
      .map(({ key }) => key),
  ];
  scheduleCaptureFeedbackCompaction(compactableKeys);
  return {
    snapshots,
    tombstones,
    durableTombstones,
    maxOwnerGeneration,
    maxSnapshotGeneration: snapshotEvents.reduce(
      (maximum, event) => Math.max(
        maximum,
        getCaptureFeedbackOwnerGeneration(event.feedback),
      ),
      -1,
    ),
    invalidationFrontier,
    durableInvalidationFrontier,
  };
}

function scheduleCaptureFeedbackCompaction(keys: string[]): void {
  const uniqueKeys = [...new Set(keys)].filter((key) => (
    key.startsWith(CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX)
    || key.startsWith(CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX)
    || key.startsWith(CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX)
  ));
  if (uniqueKeys.length === 0) return;

  queueMicrotask(() => {
    let removal: Promise<void>;
    try {
      removal = chrome.storage.session.remove(uniqueKeys);
    } catch {
      return;
    }
    void waitForCaptureFeedbackResult(
      removal,
      CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
      "The capture feedback journal compaction",
    ).catch(() => undefined);
  });
}

function scheduleCaptureFeedbackJournalMaintenance(): void {
  queueMicrotask(() => {
    let read: Promise<Record<string, unknown>>;
    try {
      read = chrome.storage.session.get(null);
    } catch {
      return;
    }
    void waitForCaptureFeedbackResult(
      read,
      CAPTURE_FEEDBACK_READ_TIMEOUT_MS,
      "The capture feedback journal maintenance read",
    ).then((values) => {
      getOwnedFeedbackJournal(values);
    }).catch(() => undefined);
  });
}

async function readCaptureFeedbackStorage(): Promise<{
  localValues: Record<string, unknown>;
  sessionValues: Record<string, unknown>;
}> {
  return waitForCaptureFeedbackResult(
    Promise.all([
      chrome.storage.local.get(CAPTURE_FEEDBACK_STORAGE_KEY),
      chrome.storage.session.get(null),
    ]).then(([localValues, sessionValues]) => ({ localValues, sessionValues })),
    CAPTURE_FEEDBACK_READ_TIMEOUT_MS,
    "The capture feedback read",
  );
}

function selectNewestCaptureFeedback(
  localValues: Record<string, unknown>,
  journal: OwnedFeedbackJournal,
): CaptureFeedback | null {
  const base = localValues[CAPTURE_FEEDBACK_STORAGE_KEY];
  const {
    snapshots,
    tombstones,
    invalidationFrontier,
    maxSnapshotGeneration,
  } = journal;
  const candidates: CaptureFeedback[] = [];
  if (
    isStoredCaptureFeedback(base)
    && getCaptureFeedbackOwnerGeneration(base) > invalidationFrontier
    && maxSnapshotGeneration <= getCaptureFeedbackOwnerGeneration(base)
  ) {
    candidates.push(base);
  }
  for (const [ownerToken, ownerSnapshots] of snapshots) {
    if (tombstones.has(ownerToken)) continue;
    candidates.push(...ownerSnapshots.filter((feedback) => (
      getCaptureFeedbackOwnerGeneration(feedback) > invalidationFrontier
      && getCaptureFeedbackOwnerGeneration(feedback) === maxSnapshotGeneration
    )));
  }
  return candidates.reduce<CaptureFeedback | null>((latest, candidate) => {
    if (!latest) return candidate;
    const generationDelta = getCaptureFeedbackOwnerGeneration(candidate)
      - getCaptureFeedbackOwnerGeneration(latest);
    if (generationDelta !== 0) return generationDelta > 0 ? candidate : latest;
    return candidate.timestamp > latest.timestamp ? candidate : latest;
  }, null);
}

export async function setCaptureFeedback(
  feedback: CaptureFeedbackInput
): Promise<void> {
  const sessionValues = await waitForCaptureFeedbackResult(
    chrome.storage.session.get(null),
    CAPTURE_FEEDBACK_READ_TIMEOUT_MS,
    "The owned capture feedback generation read",
  );
  const aggregate = getOwnedFeedbackJournal(sessionValues);
  const ownerGeneration = await allocateDurableJournalGeneration(
    aggregate.maxOwnerGeneration,
    CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
  );
  const storedFeedback: CaptureFeedback = {
    ...feedback,
    ownerToken: feedback.ownerToken
      ?? `capture-feedback:${globalThis.crypto.randomUUID()}`,
    ownerGeneration,
    timestamp: Date.now(),
  };

  const eventKey = createOwnedEventKey(
    CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX,
    storedFeedback.ownerToken!,
  );
  pendingOwnedSnapshots.set(eventKey, storedFeedback);
  const mutation = chrome.storage.session.set({ [eventKey]: storedFeedback });
  void mutation.then(
    () => pendingOwnedSnapshots.delete(eventKey),
    () => pendingOwnedSnapshots.delete(eventKey),
  );
  await waitForCaptureFeedbackResult(
    mutation,
    CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
    "The owned capture feedback write",
  );
  scheduleCaptureFeedbackJournalMaintenance();
}

export function isCaptureFeedbackStorageChange(
  changes: Record<string, chrome.storage.StorageChange>,
): boolean {
  return Object.keys(changes).some((key) => (
    key === CAPTURE_FEEDBACK_STORAGE_KEY
    || key.startsWith(CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX)
    || key.startsWith(CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX)
    || key.startsWith(CAPTURE_FEEDBACK_INVALIDATION_FRONTIER_PREFIX)
  ));
}

export async function getCaptureFeedback(
  maxAgeMs = CAPTURE_FEEDBACK_MAX_AGE
): Promise<CaptureFeedback | null> {
  const { localValues, sessionValues } = await readCaptureFeedbackStorage();
  const journal = getOwnedFeedbackJournal(sessionValues);
  const feedback = selectNewestCaptureFeedback(localValues, journal);
  if (!feedback) {
    const legacy = localValues[CAPTURE_FEEDBACK_STORAGE_KEY];
    if (
      isStoredCaptureFeedback(legacy)
      && getCaptureFeedbackOwnerGeneration(legacy)
        <= journal.durableInvalidationFrontier
    ) {
      await removeLegacyCaptureFeedbackBestEffort();
    }
    return null;
  }
  const age = Date.now() - feedback.timestamp;
  if (age < 0 || age > maxAgeMs) {
    if (age < 0 || age > CAPTURE_FEEDBACK_MAX_AGE) {
      await appendInvalidationFrontier(
        getCaptureFeedbackOwnerGeneration(feedback),
      ).catch(() => undefined);
      if (!feedback.ownerToken) {
        await removeLegacyCaptureFeedbackBestEffort();
      }
    }
    return null;
  }
  return feedback;
}

export async function clearCaptureFeedback(
  surfacedFeedback?: CaptureFeedback,
): Promise<void> {
  const feedback = surfacedFeedback ?? await getCaptureFeedback().catch(() => null);
  if (!feedback) return;
  const ownerGeneration = getCaptureFeedbackOwnerGeneration(feedback);
  await appendInvalidationFrontier(ownerGeneration);
  if (!feedback.ownerToken) {
    await removeLegacyCaptureFeedbackBestEffort();
  }
  if (feedback.ownerToken) {
    await clearCaptureFeedbackIfOwner(
      feedback.ownerToken,
      ownerGeneration > 0 ? ownerGeneration : undefined,
    );
  }
}

async function removeLegacyCaptureFeedbackBestEffort(): Promise<void> {
  let mutation: Promise<void>;
  try {
    mutation = chrome.storage.local.remove(CAPTURE_FEEDBACK_STORAGE_KEY);
  } catch {
    return;
  }
  await waitForCaptureFeedbackResult(
    mutation,
    CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
    "The legacy capture feedback cleanup",
  ).catch(() => undefined);
}

export async function clearCaptureFeedbackIfOwner(
  ownerToken: string,
  knownOwnerGeneration?: number,
): Promise<boolean> {
  let ownerGeneration = isPositiveSafeInteger(knownOwnerGeneration)
    ? knownOwnerGeneration
    : undefined;
  if (ownerGeneration === undefined) {
    try {
      const sessionValues = await waitForCaptureFeedbackResult(
        chrome.storage.session.get(null),
        CAPTURE_FEEDBACK_READ_TIMEOUT_MS,
        "The owned capture feedback clear discovery",
      );
      const ownerSnapshots = getOwnedFeedbackJournal(sessionValues)
        .snapshots.get(ownerToken) ?? [];
      const discoveredGeneration = ownerSnapshots.reduce(
        (maximum, feedback) => Math.max(
          maximum,
          getCaptureFeedbackOwnerGeneration(feedback),
        ),
        0,
      );
      if (discoveredGeneration > 0) ownerGeneration = discoveredGeneration;
    } catch {
      // The generation strengthens global compaction, but the exact-owner
      // tombstone remains safe and useful when discovery is unavailable.
    }
  }
  const tombstone: CaptureFeedbackTombstone = {
    ownerToken,
    ...(ownerGeneration === undefined ? {} : { ownerGeneration }),
    timestamp: Date.now(),
  };
  const eventKey = createOwnedEventKey(
    CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX,
    ownerToken,
  );
  pendingOwnedTombstones.set(eventKey, tombstone);
  const mutation = chrome.storage.session.set({ [eventKey]: tombstone });
  void mutation.then(
    () => pendingOwnedTombstones.delete(eventKey),
    () => pendingOwnedTombstones.delete(eventKey),
  );
  await waitForCaptureFeedbackResult(
    mutation,
    CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
    "The owned capture feedback clear",
  );
  scheduleCaptureFeedbackJournalMaintenance();
  return true;
}

export async function clearAllOwnedCaptureFeedback(): Promise<void> {
  const sessionValues = await waitForCaptureFeedbackResult(
    chrome.storage.session.get(null),
    CAPTURE_FEEDBACK_READ_TIMEOUT_MS,
    "The owned capture feedback discovery",
  );
  const aggregate = getOwnedFeedbackJournal(sessionValues);
  const { snapshots, durableTombstones, invalidationFrontier } = aggregate;
  const activeOwners = [...snapshots.keys()].filter((ownerToken) => (
    !durableTombstones.has(ownerToken)
    && snapshots.get(ownerToken)!.some((feedback) => (
      getCaptureFeedbackOwnerGeneration(feedback) > invalidationFrontier
    ))
  ));
  const frontierGeneration = await allocateDurableJournalGeneration(
    aggregate.maxOwnerGeneration,
    CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
  );
  await appendInvalidationFrontier(frontierGeneration);
  const results = await Promise.allSettled(
    activeOwners.map((ownerToken) => (
      clearCaptureFeedbackIfOwner(ownerToken, frontierGeneration)
    )),
  );
  const rejection = results.find((result) => result.status === "rejected");
  if (rejection?.status === "rejected") throw rejection.reason;
}

async function appendInvalidationFrontier(ownerGeneration: number): Promise<void> {
  const frontier: CaptureFeedbackInvalidationFrontier = {
    version: 1,
    ownerGeneration,
  };
  const eventKey = createInvalidationFrontierKey();
  pendingInvalidationFrontiers.set(eventKey, frontier);
  const mutation = chrome.storage.session.set({ [eventKey]: frontier });
  void mutation.then(
    () => pendingInvalidationFrontiers.delete(eventKey),
    () => pendingInvalidationFrontiers.delete(eventKey),
  );
  await waitForCaptureFeedbackResult(
    mutation,
    CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
    "The capture feedback invalidation frontier write",
  );
  scheduleCaptureFeedbackJournalMaintenance();
}
