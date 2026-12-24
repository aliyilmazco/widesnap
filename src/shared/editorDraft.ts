import type { AnnotationNode } from "./types";
import { withStorageLock } from "./storageLock";

export interface EditorDraftMeta {
  imageSize: { width: number; height: number };
  layers: AnnotationNode[];
  selectedId: string | null;
  selectedIds: string[];
  updatedAt: number;
}

export interface EditorDraftSnapshot extends EditorDraftMeta {
  imageUrl: string;
}

export interface EditorDraftSummary {
  updatedAt: number;
}

export interface EditorDraftRevision {
  imageUrl: string;
  snapshot: Omit<EditorDraftMeta, "updatedAt">;
}

export interface EditorDraftWriteOptions {
  expectedUpdatedAt?: number;
}

export class EditorDraftConflictError extends Error {
  constructor() {
    super("This draft was updated in another editor.");
    this.name = "EditorDraftConflictError";
  }
}

export class EditorDraftOwnershipError extends Error {
  constructor() {
    super("This capture is no longer present in history.");
    this.name = "EditorDraftOwnershipError";
  }
}

const EDITOR_DRAFT_META_PREFIX = "editorDraftMeta:";
const EDITOR_DRAFT_IMAGE_PREFIX = "editorDraftImage:";
const HISTORY_STORAGE_KEY = "screenshotHistory";
const CAPTURE_ONLY_DRAFT_PREFIX = "capture-";
export const HISTORY_DRAFT_STORAGE_LOCK = "history-and-drafts";

function getEditorDraftMetaStorageKey(restoreId: string): string {
  return `${EDITOR_DRAFT_META_PREFIX}${restoreId}`;
}

function getEditorDraftImageStorageKey(restoreId: string): string {
  return `${EDITOR_DRAFT_IMAGE_PREFIX}${restoreId}`;
}

export function getEditorDraftStorageKeys(restoreIds: string[]): string[] {
  return restoreIds.flatMap((restoreId) => [
    getEditorDraftMetaStorageKey(restoreId),
    getEditorDraftImageStorageKey(restoreId),
  ]);
}

export async function saveEditorDraftMeta(
  restoreId: string,
  snapshot: Omit<EditorDraftMeta, "updatedAt">,
  options: EditorDraftWriteOptions = {},
): Promise<number> {
  return saveEditorDraftValues(restoreId, { snapshot }, options);
}

export async function saveEditorDraftImage(
  restoreId: string,
  imageUrl: string
): Promise<void> {
  await saveEditorDraftValues(restoreId, { imageUrl });
}

export async function saveEditorDraftRevision(
  restoreId: string,
  revision: EditorDraftRevision,
  options: EditorDraftWriteOptions = {},
): Promise<number> {
  return saveEditorDraftValues(restoreId, revision, options);
}

async function saveEditorDraftValues(
  restoreId: string,
  values: { imageUrl?: string; snapshot?: Omit<EditorDraftMeta, "updatedAt"> },
  options: EditorDraftWriteOptions = {},
): Promise<number> {
  return withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    await assertDraftOwnership(restoreId);
    const metaKey = getEditorDraftMetaStorageKey(restoreId);
    const imageKey = getEditorDraftImageStorageKey(restoreId);
    const currentValues = await chrome.storage.local.get([metaKey, imageKey]);
    const currentMeta = currentValues[metaKey] as Partial<EditorDraftMeta> | undefined;
    const currentImageUrl = currentValues[imageKey];
    const currentUpdatedAt =
      typeof currentImageUrl === "string" && currentImageUrl.length > 0
        ? getStoredDraftRevision(currentMeta)
        : 0;

    if (
      options.expectedUpdatedAt !== undefined
      && options.expectedUpdatedAt !== currentUpdatedAt
    ) {
      throw new EditorDraftConflictError();
    }

    const nextUpdatedAt = Math.max(Date.now(), currentUpdatedAt + 1);
    const nextValues: Record<string, unknown> = {};
    if (values.imageUrl !== undefined) {
      nextValues[getEditorDraftImageStorageKey(restoreId)] = values.imageUrl;
    }
    if (values.snapshot) {
      nextValues[metaKey] = {
        ...values.snapshot,
        updatedAt: nextUpdatedAt,
      };
    }
    if (Object.keys(nextValues).length > 0) {
      await chrome.storage.local.set(nextValues);
    }
    return values.snapshot ? nextUpdatedAt : currentUpdatedAt;
  });
}

async function assertDraftOwnership(restoreId: string): Promise<void> {
  if (restoreId.startsWith(CAPTURE_ONLY_DRAFT_PREFIX)) {
    return;
  }

  const result = await chrome.storage.local.get(HISTORY_STORAGE_KEY);
  const history = result[HISTORY_STORAGE_KEY];
  const isOwned = Array.isArray(history) && history.some(
    (item) =>
      typeof item === "object"
      && item !== null
      && (item as { id?: unknown }).id === restoreId,
  );

  if (!isOwned) {
    throw new EditorDraftOwnershipError();
  }
}

function getStoredDraftRevision(meta: Partial<EditorDraftMeta> | undefined): number {
  return typeof meta?.updatedAt === "number" && Number.isFinite(meta.updatedAt)
    ? Math.max(0, meta.updatedAt)
    : 0;
}

export async function getEditorDraft(
  restoreId: string
): Promise<EditorDraftSnapshot | null> {
  const metaKey = getEditorDraftMetaStorageKey(restoreId);
  const imageKey = getEditorDraftImageStorageKey(restoreId);
  const result = await chrome.storage.local.get([metaKey, imageKey]);
  const imageUrl = result[imageKey];
  const meta = result[metaKey] as Partial<EditorDraftMeta> | undefined;

  if (typeof imageUrl !== "string" || imageUrl.length === 0) {
    return null;
  }

  return {
    imageUrl,
    imageSize: isImageSize(meta?.imageSize) ? meta.imageSize : { width: 0, height: 0 },
    layers: Array.isArray(meta?.layers) ? meta.layers : [],
    selectedId: typeof meta?.selectedId === "string" ? meta.selectedId : null,
    selectedIds: Array.isArray(meta?.selectedIds)
      ? meta.selectedIds.filter((value): value is string => typeof value === "string")
      : [],
    updatedAt: typeof meta?.updatedAt === "number" ? meta.updatedAt : 0,
  };
}

export async function getEditorDraftSummaries(
  restoreIds: string[]
): Promise<Record<string, EditorDraftSummary>> {
  if (restoreIds.length === 0) {
    return {};
  }

  const result = await chrome.storage.local.get(getEditorDraftStorageKeys(restoreIds));

  return Object.fromEntries(
    restoreIds.flatMap((restoreId) => {
      const meta = result[getEditorDraftMetaStorageKey(restoreId)] as Partial<EditorDraftMeta> | undefined;
      const imageUrl = result[getEditorDraftImageStorageKey(restoreId)];

      if (typeof imageUrl !== "string" || imageUrl.length === 0) {
        return [];
      }

      return [[restoreId, { updatedAt: typeof meta?.updatedAt === "number" ? meta.updatedAt : 0 }]];
    })
  );
}

export async function clearEditorDrafts(restoreIds: string[]): Promise<void> {
  if (restoreIds.length === 0) {
    return;
  }

  await withStorageLock(HISTORY_DRAFT_STORAGE_LOCK, async () => {
    await chrome.storage.local.remove(getEditorDraftStorageKeys(restoreIds));
  });
}

function isImageSize(
  value: unknown
): value is { width: number; height: number } {
  return Boolean(
    value &&
    typeof value === "object" &&
    typeof (value as { width?: unknown }).width === "number" &&
    typeof (value as { height?: unknown }).height === "number"
  );
}
