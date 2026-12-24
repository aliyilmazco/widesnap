import {
  isExpiredVideoRecording,
  VIDEO_RESULT_TTL_MS,
} from "./videoCapture";
import type { VideoRecordingOptions } from "./types";

const DATABASE_NAME = "widesnap-video-recordings";
const DATABASE_VERSION = 3;
const RESULTS_STORE = "results";
const CHUNKS_STORE = "chunks";
const SUMMARIES_STORE = "summaries";
const RECORDING_INDEX = "by-recording";
const CREATED_AT_INDEX = "by-created-at";

export interface VideoRecordingResult {
  id: string;
  createdAt: number;
  completedAt: number;
  title: string;
  url: string;
  options: VideoRecordingOptions;
  blob: Blob;
  thumbnailUrl?: string;
}

export interface VideoRecordingSummary {
  id: string;
  createdAt: number;
  completedAt: number;
  title: string;
  options: VideoRecordingOptions;
  thumbnailUrl?: string;
}

export type VideoThumbnailGenerator = (blob: Blob) => Promise<string | null>;

interface VideoChunk {
  id: string;
  sequence: number;
  createdAt: number;
  blob: Blob;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error ?? new Error("Video storage request failed.")));
  });
}

function transactionResult(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("abort", () => reject(transaction.error ?? new Error("Video storage transaction aborted.")));
    transaction.addEventListener("error", () => reject(transaction.error ?? new Error("Video storage transaction failed.")));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.addEventListener("upgradeneeded", (event) => {
      const database = request.result;
      const upgradeTransaction = request.transaction;
      const results = database.objectStoreNames.contains(RESULTS_STORE)
        ? upgradeTransaction!.objectStore(RESULTS_STORE)
        : database.createObjectStore(RESULTS_STORE, { keyPath: "id" });
      if (!results.indexNames.contains(CREATED_AT_INDEX)) {
        results.createIndex(CREATED_AT_INDEX, "createdAt", { unique: false });
      }
      const chunks = database.objectStoreNames.contains(CHUNKS_STORE)
        ? upgradeTransaction!.objectStore(CHUNKS_STORE)
        : database.createObjectStore(CHUNKS_STORE, { keyPath: ["id", "sequence"] });
      if (!chunks.indexNames.contains(RECORDING_INDEX)) {
        chunks.createIndex(RECORDING_INDEX, "id", { unique: false });
      }
      if (!chunks.indexNames.contains(CREATED_AT_INDEX)) {
        chunks.createIndex(CREATED_AT_INDEX, "createdAt", { unique: false });
      }
      if (!database.objectStoreNames.contains(SUMMARIES_STORE)) {
        database.createObjectStore(SUMMARIES_STORE, { keyPath: "id" });
      }
      if (event.oldVersion >= 1 && event.oldVersion < 2 && upgradeTransaction) {
        backfillVideoSummaries(
          upgradeTransaction.objectStore(RESULTS_STORE),
          upgradeTransaction.objectStore(SUMMARIES_STORE),
        );
      }
    });
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error ?? new Error("Could not open video storage.")));
  });
}

export async function appendVideoChunk(
  id: string,
  sequence: number,
  blob: Blob,
  createdAt = Date.now(),
): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(CHUNKS_STORE, "readwrite");
    transaction.objectStore(CHUNKS_STORE).put({ id, sequence, createdAt, blob } satisfies VideoChunk);
    await transactionResult(transaction);
  } finally {
    database.close();
  }
}

export async function finalizeVideoRecording(
  result: Omit<VideoRecordingResult, "blob">,
  mimeType: string,
  createThumbnail?: VideoThumbnailGenerator,
): Promise<void> {
  const database = await openDatabase();
  try {
    const chunks = await getVideoChunks(database, result.id);
    const mediaChunks = chunks
      .filter((chunk) => chunk.blob.size > 0)
      .sort((left, right) => left.sequence - right.sequence);
    if (mediaChunks.length === 0) {
      throw new Error("The video recording contains no recorded media.");
    }
    const transaction = database.transaction([CHUNKS_STORE, RESULTS_STORE, SUMMARIES_STORE], "readwrite");
    const chunksStore = transaction.objectStore(CHUNKS_STORE);
    const recording = {
      ...result,
      blob: new Blob(mediaChunks.map((chunk) => chunk.blob), { type: mimeType }),
    } satisfies VideoRecordingResult;
    transaction.objectStore(RESULTS_STORE).put(recording);
    transaction.objectStore(SUMMARIES_STORE).put(toVideoRecordingSummary(recording));
    for (const chunk of chunks) {
      chunksStore.delete([chunk.id, chunk.sequence]);
    }
    await transactionResult(transaction);
    if (createThumbnail) {
      void enrichVideoRecordingThumbnail(recording.id, recording.blob, createThumbnail);
    }
  } finally {
    database.close();
  }
}

async function enrichVideoRecordingThumbnail(
  id: string,
  blob: Blob,
  createThumbnail: VideoThumbnailGenerator,
): Promise<void> {
  try {
    const thumbnailUrl = await createThumbnail(blob);
    if (!thumbnailUrl?.startsWith("data:image/jpeg")) return;
    await saveVideoRecordingThumbnail(id, thumbnailUrl);
  } catch {
    // A completed WebM remains valid even when optional preview generation fails.
  }
}

async function saveVideoRecordingThumbnail(id: string, thumbnailUrl: string): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction([RESULTS_STORE, SUMMARIES_STORE], "readwrite");
    const resultsStore = transaction.objectStore(RESULTS_STORE);
    const result = await requestResult(resultsStore.get(id));
    if (isVideoRecordingResult(result)) {
      const enriched = { ...result, thumbnailUrl } satisfies VideoRecordingResult;
      resultsStore.put(enriched);
      transaction.objectStore(SUMMARIES_STORE).put(toVideoRecordingSummary(enriched));
    }
    await transactionResult(transaction);
  } finally {
    database.close();
  }
}

export async function getVideoRecording(id: string): Promise<VideoRecordingResult | null> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(RESULTS_STORE, "readonly");
    const result = await requestResult(transaction.objectStore(RESULTS_STORE).get(id));
    await transactionResult(transaction);
    if (!isVideoRecordingResult(result)) return null;
    if (!isExpiredVideoRecording(result.createdAt)) return result;

    const chunkKeys = await getVideoChunkKeys(database, id);
    const deleteTransaction = database.transaction([CHUNKS_STORE, RESULTS_STORE, SUMMARIES_STORE], "readwrite");
    deleteTransaction.objectStore(RESULTS_STORE).delete(id);
    deleteTransaction.objectStore(SUMMARIES_STORE).delete(id);
    const chunksStore = deleteTransaction.objectStore(CHUNKS_STORE);
    for (const key of chunkKeys) chunksStore.delete(key);
    await transactionResult(deleteTransaction);
    return null;
  } finally {
    database.close();
  }
}

export async function deleteVideoRecording(id: string): Promise<void> {
  const database = await openDatabase();
  try {
    const chunkKeys = await getVideoChunkKeys(database, id);
    const transaction = database.transaction([CHUNKS_STORE, RESULTS_STORE, SUMMARIES_STORE], "readwrite");
    transaction.objectStore(RESULTS_STORE).delete(id);
    transaction.objectStore(SUMMARIES_STORE).delete(id);
    const chunksStore = transaction.objectStore(CHUNKS_STORE);
    for (const key of chunkKeys) chunksStore.delete(key);
    await transactionResult(transaction);
  } finally {
    database.close();
  }
}

export async function listVideoRecordings(now = Date.now()): Promise<VideoRecordingSummary[]> {
  await cleanupExpiredVideoRecordings(now);
  const database = await openDatabase();
  try {
    const summaries = await getAllVideoSummaries(database);
    return summaries
      .filter((summary): summary is VideoRecordingSummary => (
        isVideoRecordingSummary(summary)
        && summary.createdAt <= now
        && !isExpiredVideoRecording(summary.createdAt, now)
      ))
      .sort((left, right) => right.completedAt - left.completedAt);
  } finally {
    database.close();
  }
}

export async function cleanupExpiredVideoRecordings(now = Date.now()): Promise<void> {
  const database = await openDatabase();
  try {
    const [expiredResultIds, expiredChunkKeys] = await Promise.all([
      getExpiredPrimaryKeys(database, RESULTS_STORE, now),
      getExpiredPrimaryKeys(database, CHUNKS_STORE, now),
    ]);
    if (expiredResultIds.length === 0 && expiredChunkKeys.length === 0) return;

    const transaction = database.transaction([CHUNKS_STORE, RESULTS_STORE, SUMMARIES_STORE], "readwrite");
    const store = transaction.objectStore(RESULTS_STORE);
    for (const id of expiredResultIds) store.delete(id);
    const summariesStore = transaction.objectStore(SUMMARIES_STORE);
    for (const id of expiredResultIds) summariesStore.delete(id);
    const chunksStore = transaction.objectStore(CHUNKS_STORE);
    for (const key of expiredChunkKeys) chunksStore.delete(key);
    await transactionResult(transaction);
  } finally {
    database.close();
  }
}

async function getVideoChunks(database: IDBDatabase, id: string): Promise<VideoChunk[]> {
  const transaction = database.transaction(CHUNKS_STORE, "readonly");
  const chunks = await requestResult(transaction.objectStore(CHUNKS_STORE).index(RECORDING_INDEX).getAll(id)) as VideoChunk[];
  await transactionResult(transaction);
  return chunks;
}

async function getVideoChunkKeys(database: IDBDatabase, id: string): Promise<IDBValidKey[]> {
  const transaction = database.transaction(CHUNKS_STORE, "readonly");
  const keys = await requestResult(transaction.objectStore(CHUNKS_STORE).index(RECORDING_INDEX).getAllKeys(id));
  await transactionResult(transaction);
  return keys;
}

async function getExpiredPrimaryKeys(
  database: IDBDatabase,
  storeName: typeof RESULTS_STORE | typeof CHUNKS_STORE,
  now: number,
): Promise<IDBValidKey[]> {
  const transaction = database.transaction(storeName, "readonly");
  const expiredRange = IDBKeyRange.upperBound(now - VIDEO_RESULT_TTL_MS, true);
  const request = transaction
    .objectStore(storeName)
    .index(CREATED_AT_INDEX)
    .openKeyCursor(expiredRange);
  const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
    const expired: IDBValidKey[] = [];
    request.addEventListener("success", () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(expired);
        return;
      }
      const createdAt = cursor.key;
      if (
        typeof createdAt === "number"
        && createdAt <= now
        && isExpiredVideoRecording(createdAt, now)
      ) {
        expired.push(cursor.primaryKey);
      }
      cursor.continue();
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("Could not inspect video retention index."));
    });
  });
  await transactionResult(transaction);
  return keys;
}

async function getAllVideoSummaries(database: IDBDatabase): Promise<unknown[]> {
  const transaction = database.transaction(SUMMARIES_STORE, "readonly");
  const summaries = await requestResult(transaction.objectStore(SUMMARIES_STORE).getAll());
  await transactionResult(transaction);
  return summaries;
}

function backfillVideoSummaries(
  resultsStore: IDBObjectStore,
  summariesStore: IDBObjectStore,
): void {
  const request = resultsStore.openCursor();
  request.addEventListener("success", () => {
    const cursor = request.result;
    if (!cursor) return;
    if (isVideoRecordingResult(cursor.value)) {
      summariesStore.put(toVideoRecordingSummary(cursor.value));
    }
    cursor.continue();
  });
}

function toVideoRecordingSummary(result: VideoRecordingResult): VideoRecordingSummary {
  return {
    id: result.id,
    createdAt: result.createdAt,
    completedAt: result.completedAt,
    title: result.title,
    options: result.options,
    ...(result.thumbnailUrl ? { thumbnailUrl: result.thumbnailUrl } : {}),
  };
}

function isVideoRecordingResult(value: unknown): value is VideoRecordingResult {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<VideoRecordingResult>;
  return (
    typeof candidate.id === "string"
    && candidate.id.trim().length > 0
    && typeof candidate.createdAt === "number"
    && Number.isFinite(candidate.createdAt)
    && typeof candidate.completedAt === "number"
    && Number.isFinite(candidate.completedAt)
    && typeof candidate.title === "string"
    && candidate.title.trim().length > 0
    && typeof candidate.url === "string"
    && candidate.blob instanceof Blob
    && candidate.blob.size > 0
    && (candidate.blob.type === "" || candidate.blob.type.startsWith("video/"))
    && isVideoRecordingOptions(candidate.options)
  );
}

function isVideoRecordingSummary(value: unknown): value is VideoRecordingSummary {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<VideoRecordingSummary>;
  return (
    typeof candidate.id === "string"
    && candidate.id.trim().length > 0
    && typeof candidate.createdAt === "number"
    && Number.isFinite(candidate.createdAt)
    && typeof candidate.completedAt === "number"
    && Number.isFinite(candidate.completedAt)
    && typeof candidate.title === "string"
    && candidate.title.trim().length > 0
    && isVideoRecordingOptions(candidate.options)
  );
}

function isVideoRecordingOptions(value: unknown): value is VideoRecordingOptions {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<VideoRecordingOptions>;
  return (
    (candidate.quality === "480p" || candidate.quality === "720p" || candidate.quality === "1080p")
    && typeof candidate.includeAudio === "boolean"
  );
}
