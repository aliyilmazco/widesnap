import { getLocalStorageKeys, removeLocalStorageKeys } from "./storageMaintenance";
import { withStorageLock } from "./storageLock";

const LEGACY_CAPTURED_IMAGE_KEY = "capturedImage";
const CAPTURE_SESSION_PREFIX = "capturedImage:";
export const CAPTURE_SESSION_TTL_MS = 15 * 60 * 1000;

interface StoredCaptureSession {
  dataUrl: string;
  createdAt: number;
}

function getCaptureSessionStorageKey(captureId: string): string {
  return `${CAPTURE_SESSION_PREFIX}${captureId}`;
}

function createCaptureId(): string {
  return `capture-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Store captured image data for a specific editor session and return its id.
 */
export async function createCapturedImageSession(dataUrl: string): Promise<string> {
  const captureId = createCaptureId();
  const createdAt = Date.now();
  await withStorageLock("capture-session", async () => {
    await chrome.storage.local.set({
      [getCaptureSessionStorageKey(captureId)]: { dataUrl, createdAt } satisfies StoredCaptureSession,
    });
  });
  return captureId;
}

/**
 * Build the editor URL for a capture session.
 */
export function getEditorUrl(captureId?: string, historyId?: string): string {
  const editorUrl = chrome.runtime.getURL("src/editor/index.html");
  if (!captureId && !historyId) {
    return editorUrl;
  }

  const params = new URLSearchParams();
  if (captureId) {
    params.set("captureId", captureId);
  }
  if (historyId) {
    params.set("historyId", historyId);
  }
  return `${editorUrl}?${params.toString()}`;
}

/**
 * Retrieve captured image data in the editor.
 */
export async function getCapturedImage(captureId?: string | null): Promise<string | null> {
  if (captureId) {
    const captureKey = getCaptureSessionStorageKey(captureId);
    const result = await chrome.storage.local.get(captureKey);
    const sessionImage = result[captureKey];

    if (typeof sessionImage === "string") {
      return sessionImage;
    }
    if (isStoredCaptureSession(sessionImage)) {
      if (isExpiredCaptureTimestamp(sessionImage.createdAt, Date.now())) {
        await clearCapturedImage(captureId);
        return null;
      }
      return sessionImage.dataUrl;
    }
    return null;
  }

  const result = await chrome.storage.local.get(LEGACY_CAPTURED_IMAGE_KEY);
  const legacyImage = result[LEGACY_CAPTURED_IMAGE_KEY];
  return typeof legacyImage === "string" ? legacyImage : null;
}

/**
 * Clear stored captured image.
 */
export async function clearCapturedImage(captureId?: string | null): Promise<void> {
  await withStorageLock("capture-session", async () => {
    if (captureId) {
      await chrome.storage.local.remove(getCaptureSessionStorageKey(captureId));
      return;
    }

    await chrome.storage.local.remove(LEGACY_CAPTURED_IMAGE_KEY);
  });
}

export async function cleanupExpiredCapturedImageSessions(now = Date.now()): Promise<void> {
  await withStorageLock("capture-session", async () => {
    const keys = (await getLocalStorageKeys()).filter((key) => key.startsWith(CAPTURE_SESSION_PREFIX));
    if (keys.length === 0) {
      return;
    }

    const values = await chrome.storage.local.get(keys);
    const expiredKeys = keys.filter((key) => {
      const value = values[key];
      if (isStoredCaptureSession(value)) {
        return isExpiredCaptureTimestamp(value.createdAt, now);
      }
      if (typeof value === "string") {
        const timestamp = getLegacyCaptureTimestamp(key.slice(CAPTURE_SESSION_PREFIX.length));
        return timestamp === null || isExpiredCaptureTimestamp(timestamp, now);
      }
      return true;
    });

    await removeLocalStorageKeys(expiredKeys);
  });
}

function isStoredCaptureSession(value: unknown): value is StoredCaptureSession {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<StoredCaptureSession>;
  return (
    typeof candidate.dataUrl === "string"
    && candidate.dataUrl.length > 0
    && typeof candidate.createdAt === "number"
    && Number.isFinite(candidate.createdAt)
  );
}

function getLegacyCaptureTimestamp(captureId: string): number | null {
  const match = captureId.match(/^capture-(\d+)-/);
  if (!match) {
    return null;
  }
  const timestamp = Number(match[1]);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function isExpiredCaptureTimestamp(timestamp: number, now: number): boolean {
  const age = now - timestamp;
  return age < 0 || age > CAPTURE_SESSION_TTL_MS;
}
