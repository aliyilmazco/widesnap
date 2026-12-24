import type { AnnotationNode } from "@/shared/types";
import type { EditorDraftMeta } from "@/shared/editorDraft";
import { t } from "@/shared/i18n";
import { loadImageElement } from "./imageUtils";

export interface EditorSessionParams {
  captureId: string | null;
  historyId: string | null;
  restoreId: string | null;
}

export interface EmptyStateContent {
  kicker: string;
  title: string;
  copy: string;
}

export const DEFAULT_EMPTY_STATE: EmptyStateContent = {
  kicker: t("editorEmptyDefaultKicker"),
  title: t("editorEmptyDefaultTitle"),
  copy: t("editorEmptyDefaultCopy"),
};

export const RESTORE_FAILED_EMPTY_STATE: EmptyStateContent = {
  kicker: t("editorEmptyRestoreFailedKicker"),
  title: t("editorEmptyRestoreFailedTitle"),
  copy: t("editorEmptyRestoreFailedCopy"),
};

export function getEditorSessionParams(search: string): EditorSessionParams {
  const params = new URLSearchParams(search);
  const captureId = params.get("captureId")?.trim() || null;
  const historyId = params.get("historyId")?.trim() || null;

  return {
    captureId,
    historyId,
    restoreId: historyId ?? captureId,
  };
}

export function normalizeSelectionSnapshot(
  layers: AnnotationNode[],
  selectedIds: string[],
  selectedId: string | null
): { selectedIds: string[]; selectedId: string | null } {
  const layerIds = new Set(layers.map((layer) => layer.id));
  const nextSelectedIds = selectedIds.filter((id) => layerIds.has(id));
  const nextSelectedId = selectedId && layerIds.has(selectedId)
    ? selectedId
    : (nextSelectedIds[nextSelectedIds.length - 1] ?? null);

  return { selectedIds: nextSelectedIds, selectedId: nextSelectedId };
}

export function hasValidImageSize(imageSize: { width: number; height: number }): boolean {
  return imageSize.width > 0 && imageSize.height > 0;
}

export function serializeDraftMeta(snapshot: Omit<EditorDraftMeta, "updatedAt">): string {
  return JSON.stringify(snapshot);
}

export async function loadImageSize(imageUrl: string): Promise<{ width: number; height: number }> {
  const img = await loadImageElement(imageUrl, t("editorImageLoadFailed"));
  return { width: img.width, height: img.height };
}

export function getUnavailableCaptureEmptyState(params: EditorSessionParams): EmptyStateContent {
  if (params.historyId) {
    return {
      kicker: t("editorEmptyCaptureUnavailableKicker"),
      title: t("editorEmptyCaptureUnavailableTitle"),
      copy: t("editorEmptyCaptureUnavailableCopy"),
    };
  }

  if (params.captureId || params.restoreId) {
    return {
      kicker: t("editorEmptySessionExpiredKicker"),
      title: t("editorEmptySessionExpiredTitle"),
      copy: t("editorEmptySessionExpiredCopy"),
    };
  }

  return DEFAULT_EMPTY_STATE;
}

export function getRestoringCaptureEmptyState(params: EditorSessionParams): EmptyStateContent {
  if (params.captureId || params.historyId || params.restoreId) {
    return {
      kicker: t("editorEmptyOpeningCaptureKicker"),
      title: t("editorEmptyOpeningCaptureTitle"),
      copy: t("editorEmptyOpeningCaptureCopy"),
    };
  }

  return DEFAULT_EMPTY_STATE;
}
