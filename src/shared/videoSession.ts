import type {
  VideoCaptureRegion,
  VideoRecordingOptions,
  VideoRecordingStatus,
} from "./types";
import { allocateDurableJournalGeneration } from "./journalGeneration";
import { withStorageLock } from "./storageLock";

export const VIDEO_SESSION_STORAGE_KEY = "widesnapActiveVideoRecording";
export const VIDEO_SESSION_JOURNAL_PREFIX = "widesnapVideoRecordingJournal:";
export const VIDEO_REGION_SELECTION_JOURNAL_PREFIX = "widesnapVideoRegionSelectionJournal:";
export const VIDEO_SESSION_STORAGE_TIMEOUT_MS = 1_000;
export const VIDEO_REGION_SELECTION_TTL_MS = 5 * 60 * 1000;

const VIDEO_RECORDING_SESSION_STORAGE_LOCK = "video-recording-session";
const VIDEO_REGION_SELECTION_STORAGE_KEY = "widesnapVideoRegionSelection";
const VIDEO_REGION_SELECTION_STORAGE_LOCK = "video-region-selection";
const SESSION_JOURNAL_VERSION = 1;

export interface VideoRecordingSession {
  id: string;
  requestId?: string;
  tabId: number;
  windowId: number;
  title: string;
  url: string;
  options: VideoRecordingOptions;
  startedAt: number;
  status: VideoRecordingStatus;
  region?: VideoCaptureRegion;
}

export interface VideoRegionSelectionSession {
  id: string;
  requestId?: string;
  tabId: number;
  windowId: number;
  incognito: boolean;
  title: string;
  url: string;
  documentToken: string;
  options: VideoRecordingOptions;
  createdAt: number;
}

interface SessionJournalEvent<T> {
  version: typeof SESSION_JOURNAL_VERSION;
  ownerId: string;
  ownerGeneration: number;
  revision: number;
  kind: "snapshot" | "tombstone";
  session?: T;
}

interface JournalDescriptor<T> {
  legacyKey: string;
  prefix: string;
  lockName: string;
  isSession: (value: unknown) => value is T;
  cloneSession: (session: T) => T;
}

interface JournalOwner<T> {
  ownerId: string;
  ownerGeneration: number;
  latestKey: string;
  latest: SessionJournalEvent<T>;
  snapshotEventKeys: string[];
}

interface JournalAggregate<T> {
  activeOwner: JournalOwner<T> | null;
  owners: Map<string, JournalOwner<T>>;
  maxOwnerGeneration: number;
  maxDurableTerminalOwnerGeneration: number;
  durableTerminalOwnerKeys: Set<string>;
  compactableEventKeys: string[];
}

interface TombstoneMutationResult {
  matched: boolean;
  obsoleteSnapshotKeys: string[];
}

const pendingJournalEvents = new Map<string, SessionJournalEvent<unknown>>();
const durableJournalEventKeys = new Set<string>();
const quarantinedJournalWrites = new Map<string, {
  prefix: string;
  ownerKey: string;
  ownerId: string;
  ownerGeneration: number;
}>();
const sessionStorageTimeoutErrors = new WeakSet<object>();
let pendingJournalStorageArea: chrome.storage.StorageArea | null = null;
let fallbackJournalKeySequence = 0;

const recordingJournal: JournalDescriptor<VideoRecordingSession> = {
  legacyKey: VIDEO_SESSION_STORAGE_KEY,
  prefix: VIDEO_SESSION_JOURNAL_PREFIX,
  lockName: VIDEO_RECORDING_SESSION_STORAGE_LOCK,
  isSession: isVideoRecordingSession,
  cloneSession: cloneVideoRecordingSession,
};

const regionJournal: JournalDescriptor<VideoRegionSelectionSession> = {
  legacyKey: VIDEO_REGION_SELECTION_STORAGE_KEY,
  prefix: VIDEO_REGION_SELECTION_JOURNAL_PREFIX,
  lockName: VIDEO_REGION_SELECTION_STORAGE_LOCK,
  isSession: isVideoRegionSelectionSession,
  cloneSession: cloneVideoRegionSelectionSession,
};

export async function getVideoRecordingSession(
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<VideoRecordingSession | null> {
  const aggregate = await readJournalAggregate(recordingJournal, timeoutMs);
  return aggregate.activeOwner?.latest.session
    ? cloneVideoRecordingSession(aggregate.activeOwner.latest.session)
    : null;
}

export async function saveVideoRecordingSession(
  session: VideoRecordingSession,
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<void> {
  await appendSnapshot(recordingJournal, session, timeoutMs);
}

export async function setVideoRecordingStatus(
  status: VideoRecordingStatus,
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<VideoRecordingSession | null> {
  return updateVideoRecordingStatus(null, status, undefined, timeoutMs);
}

export async function clearVideoRecordingSession(
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<void> {
  const result = await appendTombstone(recordingJournal, null, timeoutMs);
  scheduleSnapshotCompaction(result.obsoleteSnapshotKeys, timeoutMs);
}

export async function failVideoRecordingSessionDurably(
  recordingId: string,
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<boolean> {
  return withStorageLock(VIDEO_RECORDING_SESSION_STORAGE_LOCK, async () => {
    const aggregate = await readJournalAggregate(recordingJournal, timeoutMs);
    const owner = findLatestJournalOwnerById(aggregate.owners, recordingId);
    if (!owner) return false;

    const ownerKey = getJournalOwnerKey(
      owner.ownerGeneration,
      owner.ownerId,
    );
    if (aggregate.durableTerminalOwnerKeys.has(ownerKey)) return true;

    await appendJournalEvent(recordingJournal, {
      version: SESSION_JOURNAL_VERSION,
      ownerId: owner.ownerId,
      ownerGeneration: owner.ownerGeneration,
      revision: owner.latest.revision + 1,
      kind: "tombstone",
    }, timeoutMs);
    scheduleSnapshotCompaction(owner.snapshotEventKeys, timeoutMs);
    return true;
  });
}

export async function setVideoRecordingStatusIfMatches(
  recordingId: string,
  status: VideoRecordingStatus,
  expectedStatus?: VideoRecordingStatus,
): Promise<VideoRecordingSession | null> {
  return updateVideoRecordingStatus(
    recordingId,
    status,
    expectedStatus,
    VIDEO_SESSION_STORAGE_TIMEOUT_MS,
  );
}

export async function setVideoRecordingStatusIfMatchesBounded(
  recordingId: string,
  status: VideoRecordingStatus,
  timeoutMs: number,
  expectedStatus?: VideoRecordingStatus,
): Promise<VideoRecordingSession | null> {
  return updateVideoRecordingStatus(recordingId, status, expectedStatus, timeoutMs);
}

export async function clearVideoRecordingSessionIfMatches(
  recordingId: string,
): Promise<boolean> {
  const result = await appendTombstone(
    recordingJournal,
    (session) => session.id === recordingId,
    VIDEO_SESSION_STORAGE_TIMEOUT_MS,
  );
  scheduleSnapshotCompaction(result.obsoleteSnapshotKeys, VIDEO_SESSION_STORAGE_TIMEOUT_MS);
  return result.matched;
}

export async function clearVideoRecordingSessionIfMatchesBounded(
  recordingId: string,
  timeoutMs: number,
): Promise<boolean> {
  const result = await appendTombstone(
    recordingJournal,
    (session) => session.id === recordingId,
    timeoutMs,
  );
  scheduleSnapshotCompaction(result.obsoleteSnapshotKeys, timeoutMs);
  return result.matched;
}

export async function getVideoRegionSelectionSession(
  now = Date.now(),
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<VideoRegionSelectionSession | null> {
  // This maintenance read intentionally happens outside the region mutation lock.
  // A stuck browser storage read therefore cannot poison future region starts.
  const aggregate = await readJournalAggregate(regionJournal, timeoutMs);
  const session = aggregate.activeOwner?.latest.session;
  if (!session) return null;
  const age = now - session.createdAt;
  if (age >= 0 && age < VIDEO_REGION_SELECTION_TTL_MS) {
    return cloneVideoRegionSelectionSession(session);
  }

  try {
    await clearVideoRegionSelectionSessionIfMatches({ id: session.id }, timeoutMs);
  } catch {
    // Expiry cleanup is best-effort. The stale session is still hidden from this caller,
    // and every storage operation used by cleanup is bounded.
  }
  return null;
}

export async function saveVideoRegionSelectionSession(
  session: VideoRegionSelectionSession,
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<void> {
  await appendSnapshot(regionJournal, session, timeoutMs);
}

export async function clearVideoRegionSelectionSession(
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<void> {
  const result = await appendTombstone(regionJournal, null, timeoutMs);
  scheduleSnapshotCompaction(result.obsoleteSnapshotKeys, timeoutMs);
}

export async function clearVideoRegionSelectionSessionIfMatches(
  match: Partial<Pick<VideoRegionSelectionSession, "id" | "tabId" | "documentToken">>,
  timeoutMs = VIDEO_SESSION_STORAGE_TIMEOUT_MS,
): Promise<boolean> {
  const result = await appendTombstone(
    regionJournal,
    (session) => (
      (match.id === undefined || session.id === match.id)
      && (match.tabId === undefined || session.tabId === match.tabId)
      && (match.documentToken === undefined || session.documentToken === match.documentToken)
    ),
    timeoutMs,
  );
  scheduleSnapshotCompaction(result.obsoleteSnapshotKeys, timeoutMs);
  return result.matched;
}

export function isVideoSessionStorageChange(
  changes: Record<string, chrome.storage.StorageChange>,
): boolean {
  return Object.keys(changes).some((key) => (
    key === VIDEO_SESSION_STORAGE_KEY || key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX)
  ));
}

export function isVideoRecordingSession(value: unknown): value is VideoRecordingSession {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<VideoRecordingSession>;
  return (
    typeof candidate.id === "string"
    && (candidate.requestId === undefined || typeof candidate.requestId === "string")
    && typeof candidate.tabId === "number"
    && typeof candidate.windowId === "number"
    && typeof candidate.title === "string"
    && typeof candidate.url === "string"
    && typeof candidate.startedAt === "number"
    && ["starting", "recording", "paused", "finalizing"].includes(candidate.status ?? "")
    && candidate.options !== undefined
    && (candidate.region === undefined || isVideoCaptureRegion(candidate.region))
  );
}

export function isVideoRegionSelectionSession(value: unknown): value is VideoRegionSelectionSession {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<VideoRegionSelectionSession>;
  return (
    typeof candidate.id === "string"
    && (candidate.requestId === undefined || typeof candidate.requestId === "string")
    && typeof candidate.tabId === "number"
    && typeof candidate.windowId === "number"
    && typeof candidate.incognito === "boolean"
    && typeof candidate.title === "string"
    && typeof candidate.url === "string"
    && typeof candidate.documentToken === "string"
    && typeof candidate.createdAt === "number"
    && candidate.options !== undefined
  );
}

async function updateVideoRecordingStatus(
  recordingId: string | null,
  status: VideoRecordingStatus,
  expectedStatus: VideoRecordingStatus | undefined,
  timeoutMs: number,
): Promise<VideoRecordingSession | null> {
  const mutation = await withStorageLock(VIDEO_RECORDING_SESSION_STORAGE_LOCK, async () => {
    const aggregate = await readJournalAggregate(recordingJournal, timeoutMs);
    const owner = aggregate.activeOwner;
    const current = owner?.latest.session;
    if (!owner || !current) return null;
    if (recordingId !== null && current.id !== recordingId) return null;
    if (expectedStatus !== undefined && current.status !== expectedStatus) return null;

    const next = { ...cloneVideoRecordingSession(current), status };
    await appendJournalEvent(recordingJournal, {
      version: SESSION_JOURNAL_VERSION,
      ownerId: owner.ownerId,
      ownerGeneration: owner.ownerGeneration,
      revision: owner.latest.revision + 1,
      kind: "snapshot",
      session: next,
    }, timeoutMs);
    return { next, obsoleteSnapshotKeys: owner.snapshotEventKeys };
  });
  if (!mutation) return null;
  scheduleSnapshotCompaction(mutation.obsoleteSnapshotKeys, timeoutMs);
  return mutation.next;
}

async function appendSnapshot<T>(
  descriptor: JournalDescriptor<T>,
  session: T,
  timeoutMs: number,
): Promise<void> {
  let obsoleteSnapshotKeys: string[] = [];
  await withStorageLock(descriptor.lockName, async () => {
    const aggregate = await readJournalAggregate(descriptor, timeoutMs);
    const currentOwner = aggregate.activeOwner;
    const sameOwner = currentOwner?.latest.session
      && getSessionId(currentOwner.latest.session) === getSessionId(session);
    if (!sameOwner && hasBlockingJournalWrite(descriptor, aggregate, getSessionId(session))) {
      throw new DOMException(
        "A previous video session write is still pending.",
        "TimeoutError",
      );
    }
    const ownerGeneration = sameOwner
      ? currentOwner.ownerGeneration
      : await allocateDurableJournalGeneration(aggregate.maxOwnerGeneration, timeoutMs);
    const revision = sameOwner ? currentOwner.latest.revision + 1 : 1;

    if (currentOwner?.latest.session) {
      obsoleteSnapshotKeys = currentOwner.snapshotEventKeys;
      if (!sameOwner) {
        await appendJournalEvent(descriptor, {
          version: SESSION_JOURNAL_VERSION,
          ownerId: currentOwner.ownerId,
          ownerGeneration: currentOwner.ownerGeneration,
          revision: currentOwner.latest.revision + 1,
          kind: "tombstone",
        }, timeoutMs);
      }
    }

    await appendJournalEvent(descriptor, {
      version: SESSION_JOURNAL_VERSION,
      ownerId: getSessionId(session),
      ownerGeneration,
      revision,
      kind: "snapshot",
      session: descriptor.cloneSession(session),
    }, timeoutMs);
  });
  scheduleSnapshotCompaction(obsoleteSnapshotKeys, timeoutMs);
}

async function appendTombstone<T>(
  descriptor: JournalDescriptor<T>,
  matches: ((session: T) => boolean) | null,
  timeoutMs: number,
): Promise<TombstoneMutationResult> {
  return withStorageLock(descriptor.lockName, async () => {
    const aggregate = await readJournalAggregate(descriptor, timeoutMs);
    const owner = aggregate.activeOwner;
    const session = owner?.latest.session;
    if (!owner || !session || (matches && !matches(session))) {
      return { matched: false, obsoleteSnapshotKeys: [] };
    }

    await appendJournalEvent(descriptor, {
      version: SESSION_JOURNAL_VERSION,
      ownerId: owner.ownerId,
      ownerGeneration: owner.ownerGeneration,
      revision: owner.latest.revision + 1,
      kind: "tombstone",
    }, timeoutMs);
    return {
      matched: true,
      obsoleteSnapshotKeys: owner.snapshotEventKeys,
    };
  });
}

async function readJournalAggregate<T>(
  descriptor: JournalDescriptor<T>,
  timeoutMs: number,
): Promise<JournalAggregate<T>> {
  preparePendingJournalOverlay();
  const values = await readSessionStorageSnapshot(descriptor, timeoutMs);
  const storedKeys = new Set(Object.keys(values));
  for (const [key, event] of pendingJournalEvents) {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      pendingJournalEvents.delete(key);
      continue;
    }
    values[key] = event;
  }
  const aggregate = aggregateJournalValues(descriptor, values, storedKeys);
  scheduleSnapshotCompaction(aggregate.compactableEventKeys, timeoutMs);
  return aggregate;
}

async function readSessionStorageSnapshot<T>(
  descriptor: JournalDescriptor<T>,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  const read = Promise.all([
    chrome.storage.session.get(descriptor.legacyKey),
    chrome.storage.session.get(null),
  ]).then(([legacyResult, allResult]) => {
    const values = isRecord(allResult) ? { ...allResult } : {};
    if (isRecord(legacyResult) && descriptor.legacyKey in legacyResult) {
      values[descriptor.legacyKey] = legacyResult[descriptor.legacyKey];
    }
    return values;
  });
  return waitForSessionStorageResult(
    read,
    timeoutMs,
    "The persisted video session read timed out.",
  );
}

function aggregateJournalValues<T>(
  descriptor: JournalDescriptor<T>,
  values: Record<string, unknown>,
  storedKeys: Set<string>,
): JournalAggregate<T> {
  const owners = new Map<string, JournalOwner<T>>();
  let maxOwnerGeneration = getMaxStoredJournalGeneration(values);
  const generationsByOwnerId = new Map<string, number>();
  const durableTerminalOwnerKeys = new Set<string>();
  const durableTerminalEvents: Array<{
    event: SessionJournalEvent<T>;
    key: string;
  }> = [];
  let maxDurableTerminalOwnerGeneration = -1;
  let hasValidJournalEvent = false;

  for (const [key, value] of Object.entries(values)) {
    if (!key.startsWith(descriptor.prefix)) continue;
    const event = parseJournalEvent(value, descriptor.isSession);
    if (!event) continue;
    hasValidJournalEvent = true;
    maxOwnerGeneration = Math.max(maxOwnerGeneration, event.ownerGeneration);
    generationsByOwnerId.set(
      event.ownerId,
      Math.max(generationsByOwnerId.get(event.ownerId) ?? -1, event.ownerGeneration),
    );
    if (
      event.kind === "tombstone"
      && (storedKeys.has(key) || durableJournalEventKeys.has(key))
    ) {
      durableTerminalOwnerKeys.add(getJournalOwnerKey(event.ownerGeneration, event.ownerId));
      durableTerminalEvents.push({ event, key });
      maxDurableTerminalOwnerGeneration = Math.max(
        maxDurableTerminalOwnerGeneration,
        event.ownerGeneration,
      );
    }
    mergeJournalOwner(owners, key, event);
  }

  const legacySession = values[descriptor.legacyKey];
  if (!hasValidJournalEvent && descriptor.isSession(legacySession)) {
    const ownerId = getSessionId(legacySession);
    const knownGeneration = generationsByOwnerId.get(ownerId);
    const ownerGeneration = knownGeneration ?? 0;
    maxOwnerGeneration = Math.max(maxOwnerGeneration, ownerGeneration);
    mergeJournalOwner(owners, descriptor.legacyKey, {
      version: SESSION_JOURNAL_VERSION,
      ownerId,
      ownerGeneration,
      revision: 0,
      kind: "snapshot",
      session: descriptor.cloneSession(legacySession),
    });
  }

  let activeOwner: JournalOwner<T> | null = null;
  let activeOwnerConflict = false;
  const suppressedSnapshotKeys: string[] = [];
  for (const owner of owners.values()) {
    if (owner.ownerGeneration <= maxDurableTerminalOwnerGeneration) {
      suppressedSnapshotKeys.push(...owner.snapshotEventKeys);
      continue;
    }
    if (owner.latest.kind !== "snapshot" || !owner.latest.session) continue;
    if (!activeOwner || owner.ownerGeneration > activeOwner.ownerGeneration) {
      activeOwner = owner;
      activeOwnerConflict = false;
    } else if (owner.ownerGeneration === activeOwner.ownerGeneration) {
      // An equal generation from independent realms has no causal ordering.
      // Fail closed instead of allowing an owner-id lexical tie to choose a winner.
      activeOwnerConflict = true;
    }
  }
  const retainedTerminal = durableTerminalEvents.reduce<{
    event: SessionJournalEvent<T>;
    key: string;
  } | null>((retained, candidate) => {
    if (!retained) return candidate;
    if (candidate.event.ownerGeneration !== retained.event.ownerGeneration) {
      return candidate.event.ownerGeneration > retained.event.ownerGeneration
        ? candidate
        : retained;
    }
    if (candidate.event.revision !== retained.event.revision) {
      return candidate.event.revision > retained.event.revision
        ? candidate
        : retained;
    }
    return candidate.key > retained.key ? candidate : retained;
  }, null);
  return {
    activeOwner: activeOwnerConflict ? null : activeOwner,
    owners,
    maxOwnerGeneration,
    maxDurableTerminalOwnerGeneration,
    durableTerminalOwnerKeys,
    compactableEventKeys: [
      ...suppressedSnapshotKeys,
      ...durableTerminalEvents
        .filter(({ key }) => key !== retainedTerminal?.key)
        .map(({ key }) => key),
    ],
  };
}

function getMaxStoredJournalGeneration(values: Record<string, unknown>): number {
  let maximum = 0;
  for (const [key, value] of Object.entries(values)) {
    const event = key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX)
      ? parseJournalEvent(value, isVideoRecordingSession)
      : key.startsWith(VIDEO_REGION_SELECTION_JOURNAL_PREFIX)
        ? parseJournalEvent(value, isVideoRegionSelectionSession)
        : null;
    if (event) maximum = Math.max(maximum, event.ownerGeneration);
  }
  return maximum;
}

function mergeJournalOwner<T>(
  owners: Map<string, JournalOwner<T>>,
  key: string,
  event: SessionJournalEvent<T>,
): void {
  const ownerKey = getJournalOwnerKey(event.ownerGeneration, event.ownerId);
  const current = owners.get(ownerKey);
  const snapshotEventKeys = current?.snapshotEventKeys ?? [];
  if (event.kind === "snapshot" && key !== VIDEO_SESSION_STORAGE_KEY
    && key !== VIDEO_REGION_SELECTION_STORAGE_KEY) {
    snapshotEventKeys.push(key);
  }
  if (!current || compareJournalEvents(event, key, current.latest, current.latestKey) > 0) {
    owners.set(ownerKey, {
      ownerId: event.ownerId,
      ownerGeneration: event.ownerGeneration,
      latestKey: key,
      latest: event,
      snapshotEventKeys,
    });
  }
}

function findLatestJournalOwnerById<T>(
  owners: Map<string, JournalOwner<T>>,
  ownerId: string,
): JournalOwner<T> | null {
  let latest: JournalOwner<T> | null = null;
  for (const owner of owners.values()) {
    if (owner.ownerId !== ownerId) continue;
    if (!latest || owner.ownerGeneration > latest.ownerGeneration) {
      latest = owner;
    }
  }
  return latest;
}

function compareJournalEvents<T>(
  left: SessionJournalEvent<T>,
  leftKey: string,
  right: SessionJournalEvent<T>,
  rightKey: string,
): number {
  if (left.kind !== right.kind) return left.kind === "tombstone" ? 1 : -1;
  if (left.revision !== right.revision) return left.revision - right.revision;
  return leftKey.localeCompare(rightKey);
}

function parseJournalEvent<T>(
  value: unknown,
  isSession: (candidate: unknown) => candidate is T,
): SessionJournalEvent<T> | null {
  if (!isRecord(value)) return null;
  if (value.version !== SESSION_JOURNAL_VERSION) return null;
  if (typeof value.ownerId !== "string" || value.ownerId.length === 0) return null;
  if (!isNonNegativeSafeInteger(value.ownerGeneration)) return null;
  if (!isNonNegativeSafeInteger(value.revision) || value.revision === 0) return null;
  if (value.kind === "tombstone") {
    return {
      version: SESSION_JOURNAL_VERSION,
      ownerId: value.ownerId,
      ownerGeneration: value.ownerGeneration,
      revision: value.revision,
      kind: "tombstone",
    };
  }
  if (value.kind !== "snapshot" || !isSession(value.session)) return null;
  if (getSessionId(value.session) !== value.ownerId) return null;
  return {
    version: SESSION_JOURNAL_VERSION,
    ownerId: value.ownerId,
    ownerGeneration: value.ownerGeneration,
    revision: value.revision,
    kind: "snapshot",
    session: value.session,
  };
}

async function appendJournalEvent<T>(
  descriptor: JournalDescriptor<T>,
  event: SessionJournalEvent<T>,
  timeoutMs: number,
): Promise<void> {
  preparePendingJournalOverlay();
  const key = createJournalEventKey(descriptor.prefix);
  const storageArea = chrome.storage.session;
  pendingJournalEvents.set(key, event as SessionJournalEvent<unknown>);

  let write: Promise<void>;
  let writeSettled = false;
  try {
    write = storageArea.set({ [key]: event });
  } catch (error) {
    pendingJournalEvents.delete(key);
    throw error;
  }
  void write.then(
    () => {
      writeSettled = true;
      if (pendingJournalStorageArea === storageArea) {
        durableJournalEventKeys.add(key);
        quarantinedJournalWrites.delete(key);
      }
    },
    () => {
      writeSettled = true;
      if (pendingJournalStorageArea === storageArea) {
        durableJournalEventKeys.delete(key);
        quarantinedJournalWrites.delete(key);
        if (pendingJournalEvents.get(key) === event) {
          pendingJournalEvents.delete(key);
        }
      }
    }
  );

  try {
    await waitForSessionStorageResult(
      write,
      timeoutMs,
      "The video session journal write timed out.",
    );
  } catch (error) {
    if (isTimeoutError(error) && !writeSettled) {
      quarantinedJournalWrites.set(key, {
        prefix: descriptor.prefix,
        ownerKey: getJournalOwnerKey(event.ownerGeneration, event.ownerId),
        ownerId: event.ownerId,
        ownerGeneration: event.ownerGeneration,
      });
    } else {
      pendingJournalEvents.delete(key);
    }
    throw error;
  }
}

function scheduleSnapshotCompaction(keys: string[], timeoutMs: number): void {
  const uniqueKeys = [...new Set(keys)].filter((key) => (
    key.startsWith(VIDEO_SESSION_JOURNAL_PREFIX)
    || key.startsWith(VIDEO_REGION_SELECTION_JOURNAL_PREFIX)
  ));
  if (uniqueKeys.length === 0) return;

  queueMicrotask(() => {
    let remove: Promise<void>;
    try {
      remove = chrome.storage.session.remove(uniqueKeys);
    } catch {
      return;
    }
    void waitForSessionStorageResult(
      remove,
      timeoutMs,
      "The video session journal compaction timed out.",
    ).then(() => {
      uniqueKeys.forEach((key) => {
        pendingJournalEvents.delete(key);
        durableJournalEventKeys.delete(key);
      });
    }).catch(() => undefined);
  });
}

function preparePendingJournalOverlay(): void {
  if (pendingJournalStorageArea === chrome.storage.session) return;
  pendingJournalStorageArea = chrome.storage.session;
  pendingJournalEvents.clear();
  durableJournalEventKeys.clear();
  quarantinedJournalWrites.clear();
}

function createJournalEventKey(prefix: string): string {
  const randomId = typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `fallback-${++fallbackJournalKeySequence}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}${randomId}`;
}

function cloneVideoRecordingSession(session: VideoRecordingSession): VideoRecordingSession {
  return {
    ...session,
    options: { ...session.options },
    ...(session.region ? { region: { ...session.region } } : {}),
  };
}

function cloneVideoRegionSelectionSession(
  session: VideoRegionSelectionSession,
): VideoRegionSelectionSession {
  return {
    ...session,
    options: { ...session.options },
  };
}

function getSessionId(session: unknown): string {
  return (session as { id: string }).id;
}

function getJournalOwnerKey(ownerGeneration: number, ownerId: string): string {
  return `${ownerGeneration}:${ownerId}`;
}

function hasBlockingJournalWrite<T>(
  descriptor: JournalDescriptor<T>,
  aggregate: JournalAggregate<T>,
  targetOwnerId: string,
): boolean {
  for (const write of quarantinedJournalWrites.values()) {
    if (write.prefix !== descriptor.prefix || write.ownerId === targetOwnerId) continue;
    if (
      !aggregate.durableTerminalOwnerKeys.has(write.ownerKey)
      && write.ownerGeneration > aggregate.maxDurableTerminalOwnerGeneration
    ) {
      return true;
    }
  }
  return false;
}

function isVideoCaptureRegion(value: unknown): value is VideoCaptureRegion {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<VideoCaptureRegion>;
  return [candidate.x, candidate.y, candidate.width, candidate.height].every(
    (entry) => typeof entry === "number" && Number.isFinite(entry),
  ) && candidate.x! >= 0 && candidate.y! >= 0 && candidate.width! > 0 && candidate.height! > 0
    && candidate.x! + candidate.width! <= 1 && candidate.y! + candidate.height! <= 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isTimeoutError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && sessionStorageTimeoutErrors.has(error);
}

async function waitForSessionStorageResult<T>(
  operation: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
  onTimeout?: () => void,
): Promise<T> {
  let timeout = 0;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          const error = new DOMException(timeoutMessage, "TimeoutError");
          sessionStorageTimeoutErrors.add(error);
          reject(error);
          onTimeout?.();
        }, Math.max(1, timeoutMs)) as unknown as number;
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}
