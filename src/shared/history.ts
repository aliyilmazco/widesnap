import { blobToDataUrl } from "./dataUrl";
import {
  getEditorDraftStorageKeys,
  HISTORY_DRAFT_STORAGE_LOCK,
} from "./editorDraft";
import { getLocalStorageKeys, removeLocalStorageKeys } from "./storageMaintenance";
import { withStorageLock } from "./storageLock";

export interface HistoryItem {
  id: string;
  timestamp: number;
  thumbnail: string; // small data URL
  mode: string;
  pageUrl: string;
  pageTitle: string;
  imageBytes?: number;
  thumbnailBytes?: number;
}

interface StoredHistoryItem extends HistoryItem {
  fullImage?: string;
}

interface StoredHistoryRead {
  items: StoredHistoryItem[];
  malformed: boolean;
}

interface SaveHistoryOptions {
  thumbnailMode?: "eager" | "deferred";
}

const MAX_HISTORY = 20;
export const MAX_HISTORY_BYTES = 256 * 1024 * 1024;
export const DEFERRED_THUMBNAIL_RESERVE_BYTES = 512 * 1024;
const THUMBNAIL_SIZE = 200; // px width for thumbnails
const HISTORY_STORAGE_KEY = "screenshotHistory";
const HISTORY_IMAGE_PREFIX = "screenshotHistoryImage:";
const HISTORY_THUMBNAIL_PREFIX = "screenshotHistoryThumbnail:";
const THUMBNAIL_PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=";
const EDITOR_DRAFT_META_PREFIX = "editorDraftMeta:";
const EDITOR_DRAFT_IMAGE_PREFIX = "editorDraftImage:";
const CAPTURE_SESSION_PREFIX = "capturedImage:";
const CAPTURE_ONLY_DRAFT_PREFIX = "capture-";
export const CAPTURE_ONLY_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

function getHistoryImageStorageKey(id: string): string {
  return `${HISTORY_IMAGE_PREFIX}${id}`;
}

function getHistoryImageStorageKeys(ids: string[]): string[] {
  return ids.map((id) => getHistoryImageStorageKey(id));
}

function getHistoryThumbnailStorageKey(id: string): string {
  return `${HISTORY_THUMBNAIL_PREFIX}${id}`;
}

function getHistoryThumbnailStorageKeys(ids: string[]): string[] {
  return ids.map((id) => getHistoryThumbnailStorageKey(id));
}

export function estimateDataUrlBytes(dataUrl: string): number {
  return new TextEncoder().encode(dataUrl).byteLength;
}

export function selectHistoryWithinBudget(
  history: HistoryItem[],
  maxItems = MAX_HISTORY,
  maxBytes = MAX_HISTORY_BYTES,
): { kept: HistoryItem[]; trimmedIds: string[] } {
  const kept: HistoryItem[] = [];
  const trimmedIds: string[] = [];
  let totalBytes = 0;

  history.forEach((item) => {
    const itemBytes = Math.max(0, item.imageBytes ?? 0) + Math.max(0, item.thumbnailBytes ?? 0);
    if (kept.length < maxItems && totalBytes + itemBytes <= maxBytes) {
      kept.push(item);
      totalBytes += itemBytes;
    } else {
      trimmedIds.push(item.id);
    }
  });

  return { kept, trimmedIds };
}

async function readStoredHistory(): Promise<StoredHistoryRead> {
  const result = await chrome.storage.local.get(HISTORY_STORAGE_KEY);
  const storedValue = result[HISTORY_STORAGE_KEY];
  if (storedValue === undefined) {
    return { items: [], malformed: false };
  }
  if (!Array.isArray(storedValue)) {
    return { items: [], malformed: true };
  }

  const items: StoredHistoryItem[] = [];
  const seenIds = new Set<string>();
  let malformed = false;

  storedValue.forEach((value) => {
    const normalized = normalizeStoredHistoryItem(value);
    if (!normalized || seenIds.has(normalized.item.id)) {
      malformed = true;
      return;
    }

    seenIds.add(normalized.item.id);
    items.push(normalized.item);
    malformed ||= normalized.malformed;
  });

  return { items, malformed };
}

function normalizeStoredHistoryItem(
  value: unknown,
): { item: StoredHistoryItem; malformed: boolean } | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<Record<keyof StoredHistoryItem, unknown>>;
  if (
    typeof candidate.id !== "string"
    || candidate.id.length === 0
    || typeof candidate.timestamp !== "number"
    || !Number.isFinite(candidate.timestamp)
  ) {
    return null;
  }

  let malformed = false;
  const normalizedString = (input: unknown, fallback: string): string => {
    if (typeof input === "string") {
      return input;
    }
    malformed = true;
    return fallback;
  };
  const normalizedBytes = (input: unknown): number | undefined => {
    if (input === undefined) {
      return undefined;
    }
    if (typeof input === "number" && Number.isFinite(input) && input >= 0) {
      return input;
    }
    malformed = true;
    return undefined;
  };

  const item: StoredHistoryItem = {
    id: candidate.id,
    timestamp: candidate.timestamp,
    thumbnail: normalizedString(candidate.thumbnail, THUMBNAIL_PLACEHOLDER),
    mode: normalizedString(candidate.mode, ""),
    pageUrl: normalizedString(candidate.pageUrl, ""),
    pageTitle: normalizedString(candidate.pageTitle, ""),
  };
  const imageBytes = normalizedBytes(candidate.imageBytes);
  const thumbnailBytes = normalizedBytes(candidate.thumbnailBytes);
  if (imageBytes !== undefined) {
    item.imageBytes = imageBytes;
  }
  if (thumbnailBytes !== undefined) {
    item.thumbnailBytes = thumbnailBytes;
  }
  if (candidate.fullImage !== undefined) {
    if (typeof candidate.fullImage === "string" && candidate.fullImage.length > 0) {
      item.fullImage = candidate.fullImage;
    } else {
      malformed = true;
    }
  }

  return { item, malformed };
}

async function hydrateHistoryThumbnails(history: HistoryItem[]): Promise<HistoryItem[]> {
  if (history.length === 0) {
    return history;
  }

  const thumbnailResult = await chrome.storage.local.get(
    getHistoryThumbnailStorageKeys(history.map((item) => item.id)),
  );

  return history.map((item) => {
    const persistedThumbnail = thumbnailResult[getHistoryThumbnailStorageKey(item.id)];

    return {
      ...item,
      thumbnail:
        typeof persistedThumbnail === "string" && persistedThumbnail.length > 0 ? persistedThumbnail : item.thumbnail,
    };
  });
}

function normalizeHistory(items: StoredHistoryItem[]): {
  history: HistoryItem[];
  imageEntries: Record<string, string>;
  hasLegacyImages: boolean;
} {
  const history: HistoryItem[] = [];
  const imageEntries: Record<string, string> = {};
  let hasLegacyImages = false;

  items.forEach((item) => {
    const { fullImage, ...historyItem } = item;
    history.push(historyItem);

    if (typeof fullImage === "string" && fullImage) {
      imageEntries[getHistoryImageStorageKey(item.id)] = fullImage;
      hasLegacyImages = true;
    }
  });

  return { history, imageEntries, hasLegacyImages };
}

async function persistHistoryMigrationIfNeeded(stored: StoredHistoryRead): Promise<HistoryItem[]> {
  const { history, imageEntries, hasLegacyImages } = normalizeHistory(stored.items);

  if (hasLegacyImages || stored.malformed) {
    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: history,
      ...imageEntries,
    });
  }

  return history;
}

async function populateMissingHistoryByteSizes(
  history: HistoryItem[],
  migratedImageEntries: Record<string, string>,
): Promise<HistoryItem[]> {
  const populatedHistory: HistoryItem[] = [];

  for (const item of history) {
    const imageKey = getHistoryImageStorageKey(item.id);
    const thumbnailKey = getHistoryThumbnailStorageKey(item.id);
    const migratedImage = migratedImageEntries[imageKey];
    const missingPayloadKeys: string[] = [];

    if (item.imageBytes === undefined && !migratedImage) {
      missingPayloadKeys.push(imageKey);
    }
    if (item.thumbnailBytes === undefined) {
      missingPayloadKeys.push(thumbnailKey);
    }

    const persistedPayloads = missingPayloadKeys.length > 0
      ? await chrome.storage.local.get(missingPayloadKeys)
      : {};
    const image = migratedImage ?? persistedPayloads[imageKey];
    const dedicatedThumbnail = persistedPayloads[thumbnailKey];
    populatedHistory.push({
      ...item,
      imageBytes: item.imageBytes ?? (typeof image === "string" ? estimateDataUrlBytes(image) : 0),
      thumbnailBytes:
        item.thumbnailBytes
        ?? estimateDataUrlBytes(
          typeof dedicatedThumbnail === "string"
            ? dedicatedThumbnail
            : item.thumbnail,
        ),
    });
  }

  return populatedHistory;
}

/**
 * Save a screenshot to history.
 */
export async function saveToHistory(
  dataUrl: string,
  mode: string,
  pageUrl: string,
  pageTitle: string,
  options: SaveHistoryOptions = {},
): Promise<string> {
  const id = `ss-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const persistedThumbnail =
    options.thumbnailMode === "deferred" ? THUMBNAIL_PLACEHOLDER : await createThumbnail(dataUrl, THUMBNAIL_SIZE);
  const item: HistoryItem = {
    id,
    timestamp: Date.now(),
    thumbnail: THUMBNAIL_PLACEHOLDER,
    mode,
    pageUrl,
    pageTitle,
    imageBytes: estimateDataUrlBytes(dataUrl),
    thumbnailBytes:
      options.thumbnailMode === "deferred"
        ? DEFERRED_THUMBNAIL_RESERVE_BYTES
        : estimateDataUrlBytes(persistedThumbnail),
  };

  await withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    const storedHistory = await readStoredHistory();
    const { history: normalizedHistory, imageEntries: migratedImageEntries } = normalizeHistory(storedHistory.items);
    const existingHistory = await populateMissingHistoryByteSizes(normalizedHistory, migratedImageEntries);
    const { kept: nextHistory, trimmedIds } = selectHistoryWithinBudget([item, ...existingHistory]);

    if (!nextHistory.some((entry) => entry.id === id)) {
      throw new Error("Capture exceeds the local history byte budget");
    }

    const keptIds = new Set(nextHistory.map((entry) => entry.id));
    const keptImageEntries = Object.fromEntries(
      Object.entries(migratedImageEntries).filter(([key]) =>
        [...keptIds].some((keptId) => getHistoryImageStorageKey(keptId) === key),
      ),
    );

    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: nextHistory,
      ...keptImageEntries,
      [getHistoryImageStorageKey(id)]: dataUrl,
      [getHistoryThumbnailStorageKey(id)]: persistedThumbnail,
    });

    if (trimmedIds.length > 0) {
      await chrome.storage.local.remove(getHistoryImageStorageKeys(trimmedIds));
      await chrome.storage.local.remove(getHistoryThumbnailStorageKeys(trimmedIds));
      await chrome.storage.local.remove(getEditorDraftStorageKeys(trimmedIds));
    }
  });

  return id;
}

export async function updateHistoryThumbnail(id: string, dataUrl: string): Promise<void> {
  const thumbnail = await createThumbnail(dataUrl, THUMBNAIL_SIZE);
  await withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    const storedHistory = await readStoredHistory();
    const {
      history: normalizedHistory,
      imageEntries,
    } = normalizeHistory(storedHistory.items);
    const history = await populateMissingHistoryByteSizes(
      normalizedHistory,
      imageEntries,
    );
    const itemIndex = history.findIndex((entry) => entry.id === id);

    if (itemIndex < 0) {
      if (storedHistory.malformed || Object.keys(imageEntries).length > 0) {
        await chrome.storage.local.set({
          [HISTORY_STORAGE_KEY]: history,
          ...imageEntries,
        });
      }
      return;
    }

    const nextHistory = [...history];
    nextHistory[itemIndex] = {
      ...nextHistory[itemIndex],
      thumbnailBytes: estimateDataUrlBytes(thumbnail),
    };
    const nextHistoryBytes = nextHistory.reduce(
      (total, item) =>
        total
        + Math.max(0, item.imageBytes ?? 0)
        + Math.max(0, item.thumbnailBytes ?? 0),
      0,
    );
    if (nextHistoryBytes > MAX_HISTORY_BYTES) {
      return;
    }

    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: nextHistory,
      ...imageEntries,
      [getHistoryThumbnailStorageKey(id)]: thumbnail,
    });
  });
}

/**
 * Get screenshot history.
 */
export async function getHistory(): Promise<HistoryItem[]> {
  const history = await withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    const storedHistory = await readStoredHistory();
    return persistHistoryMigrationIfNeeded(storedHistory);
  });
  return hydrateHistoryThumbnails(history);
}

/**
 * Get full image for a history item.
 */
export async function getHistoryImage(id: string): Promise<string | null> {
  const imageKey = getHistoryImageStorageKey(id);
  const result = await chrome.storage.local.get(imageKey);
  const storedImage = result[imageKey];

  if (typeof storedImage === "string") {
    return storedImage;
  }

  return withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    const storedHistory = await readStoredHistory();
    const legacyItem = storedHistory.items.find(
      (item) => item.id === id && typeof item.fullImage === "string",
    );

    if (!legacyItem?.fullImage) {
      if (storedHistory.malformed) {
        await persistHistoryMigrationIfNeeded(storedHistory);
      }
      return null;
    }

    const { history, imageEntries } = normalizeHistory(storedHistory.items);
    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: history,
      ...imageEntries,
    });

    return legacyItem.fullImage;
  });
}

/**
 * Delete a history item.
 */
export async function deleteHistoryItem(id: string): Promise<void> {
  await withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    const storedHistory = await readStoredHistory();
    const filteredHistory = storedHistory.items.filter((item) => item.id !== id);
    const { history, imageEntries } = normalizeHistory(filteredHistory);

    await chrome.storage.local.set({
      [HISTORY_STORAGE_KEY]: history,
      ...imageEntries,
    });
    await chrome.storage.local.remove(getHistoryImageStorageKey(id));
    await chrome.storage.local.remove(getHistoryThumbnailStorageKey(id));
    await chrome.storage.local.remove(getEditorDraftStorageKeys([id]));
  });
}

/**
 * Clear all history.
 */
export async function clearHistory(): Promise<void> {
  await withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    const storedHistory = await readStoredHistory();
    const ids = storedHistory.items.map((item) => item.id);
    const allKeys = await getLocalStorageKeys();
    const removableKeys = new Set<string>([
      ...getHistoryImageStorageKeys(ids),
      ...getHistoryThumbnailStorageKeys(ids),
      ...getEditorDraftStorageKeys(ids),
      ...allKeys.filter(isOrphanableHistoryStorageKey),
    ]);

    await chrome.storage.local.set({ [HISTORY_STORAGE_KEY]: [] });
    await removeLocalStorageKeys([...removableKeys]);
  });
}

export async function cleanupOrphanedHistoryStorage(now = Date.now()): Promise<void> {
  await withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    const storedHistory = await readStoredHistory();
    const allKeys = await getLocalStorageKeys();
    const orphanKeys = storedHistory.malformed
      ? []
      : getOrphanedHistoryKeys(allKeys, new Set(storedHistory.items.map((item) => item.id)));
    const expiredCaptureDraftKeys = await getExpiredCaptureDraftKeys(allKeys, now);
    await removeLocalStorageKeys([...new Set([...orphanKeys, ...expiredCaptureDraftKeys])]);
  });
}

function getOrphanedHistoryKeys(keys: string[], activeIds: Set<string>): string[] {
  return keys.filter((key) => {
    const id = getHistoryOwnedStorageId(key);
    return id !== null && id.startsWith("ss-") && !activeIds.has(id);
  });
}

async function getExpiredCaptureDraftKeys(keys: string[], now: number): Promise<string[]> {
  const keySet = new Set(keys);
  const captureIds = new Set<string>();

  keys.forEach((key) => {
    const id = getHistoryOwnedStorageId(key);
    if (id?.startsWith(CAPTURE_ONLY_DRAFT_PREFIX)) {
      captureIds.add(id);
    }
  });

  const candidates = [...captureIds].filter(
    (id) => !keySet.has(`${CAPTURE_SESSION_PREFIX}${id}`),
  );
  if (candidates.length === 0) {
    return [];
  }

  const metaKeys = candidates.map((id) => `${EDITOR_DRAFT_META_PREFIX}${id}`);
  const metaValues = await chrome.storage.local.get(metaKeys);
  return candidates.flatMap((id) => {
    const metaKey = `${EDITOR_DRAFT_META_PREFIX}${id}`;
    const imageKey = `${EDITOR_DRAFT_IMAGE_PREFIX}${id}`;
    const meta = metaValues[metaKey];
    const hasBothParts = keySet.has(metaKey) && keySet.has(imageKey);
    const updatedAt = getDraftUpdatedAt(meta);
    const age = updatedAt === null ? Number.POSITIVE_INFINITY : now - updatedAt;
    const expired = !hasBothParts || age < 0 || age > CAPTURE_ONLY_DRAFT_TTL_MS;
    return expired ? [metaKey, imageKey] : [];
  });
}

function getDraftUpdatedAt(value: unknown): number | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const updatedAt = (value as { updatedAt?: unknown }).updatedAt;
  return typeof updatedAt === "number" && Number.isFinite(updatedAt) ? updatedAt : null;
}

function isOrphanableHistoryStorageKey(key: string): boolean {
  const id = getHistoryOwnedStorageId(key);
  return id !== null && id.startsWith("ss-");
}

function getHistoryOwnedStorageId(key: string): string | null {
  for (const prefix of [
    HISTORY_IMAGE_PREFIX,
    HISTORY_THUMBNAIL_PREFIX,
    EDITOR_DRAFT_META_PREFIX,
    EDITOR_DRAFT_IMAGE_PREFIX,
  ]) {
    if (key.startsWith(prefix)) {
      return key.slice(prefix.length);
    }
  }
  return null;
}

/**
 * Create a small thumbnail from a data URL.
 */
async function createThumbnail(dataUrl: string, maxWidth: number): Promise<string> {
  // In service worker, use OffscreenCanvas
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const img = await createImageBitmap(blob);

  const scale = maxWidth / img.width;
  const width = Math.round(img.width * scale);
  const height = Math.round(img.height * scale);

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, width, height);
  img.close();

  const thumbBlob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.6 });
  return blobToDataUrl(thumbBlob);
}
