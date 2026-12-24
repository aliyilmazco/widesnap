import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  clearEditorDrafts,
  getEditorDraft,
  saveEditorDraftRevision,
} from "@/shared/editorDraft";
import { getHistoryImage } from "@/shared/history";
import { clearCapturedImage, getCapturedImage } from "@/shared/messages";
import { ToolType, type AnnotationNode } from "@/shared/types";
import { t } from "@/shared/i18n";
import {
  DEFAULT_EMPTY_STATE,
  RESTORE_FAILED_EMPTY_STATE,
  getEditorSessionParams,
  getRestoringCaptureEmptyState,
  getUnavailableCaptureEmptyState,
  loadImageSize,
  normalizeSelectionSnapshot,
  type EmptyStateContent,
  type EditorSessionParams,
} from "../editorSession";
import { cloneLayers } from "../layerAttrs";
import { resolveLoadableEditorImage } from "../restoreImage";
import { useEditorDraftPersistence, type EditorDraftSnapshot } from "./useEditorDraftPersistence";

interface ImageSize {
  width: number;
  height: number;
}

export interface UseEditorSessionLifecycleOptions {
  imageUrl: string | null;
  imageSize: ImageSize;
  layers: AnnotationNode[];
  selectedId: string | null;
  selectedIds: string[];
  setImageUrl: Dispatch<SetStateAction<string | null>>;
  setImageSize: Dispatch<SetStateAction<ImageSize>>;
  setLayers: (layers: AnnotationNode[]) => void;
  setSelectedIds: (ids: string[], primaryId?: string | null) => void;
  clearCommandHistory: () => void;
  setActiveTool: (tool: ToolType) => void;
  onCloseExport: () => void;
  showToast: (message: string) => void;
}

export function useEditorSessionLifecycle({
  imageUrl,
  imageSize,
  layers,
  selectedId,
  selectedIds,
  setImageUrl,
  setImageSize,
  setLayers,
  setSelectedIds,
  clearCommandHistory,
  setActiveTool,
  onCloseExport,
  showToast,
}: UseEditorSessionLifecycleOptions) {
  const [sessionParams] = useState<EditorSessionParams>(() => getEditorSessionParams(window.location.search));
  const { captureId, historyId, restoreId } = sessionParams;
  const [draftReady, setDraftReady] = useState(false);
  const [isRestoring, setIsRestoring] = useState(Boolean(restoreId));
  const [hasAdoptedCapture, setHasAdoptedCapture] = useState(false);
  const [canReleaseCaptureHandoff, setCanReleaseCaptureHandoff] = useState(false);
  const clearingCaptureIdRef = useRef<string | null>(null);
  const clearedCaptureIdRef = useRef<string | null>(null);
  const [emptyState, setEmptyState] = useState<EmptyStateContent>(
    restoreId ? getRestoringCaptureEmptyState(sessionParams) : DEFAULT_EMPTY_STATE,
  );
  const {
    draftStatus,
    draftUpdatedAt,
    hasSavedDraft,
    resetDraftTracking,
    resumeDraftWrites,
    saveCurrentDraft,
    setDraftBaseline,
    setDraftStatus,
    suspendDraftWrites,
    waitForDraftWrites,
  } = useEditorDraftPersistence({
    restoreId,
    draftReady,
    imageUrl,
    imageSize,
    layers,
    selectedId,
    selectedIds,
  });

  const resetEditorWorkspace = useCallback(() => {
    resetDraftTracking();
    setImageUrl(null);
    setImageSize({ width: 0, height: 0 });
    setLayers([]);
    setSelectedIds([], null);
    clearCommandHistory();
    setActiveTool(ToolType.Select);
    onCloseExport();
  }, [
    clearCommandHistory,
    onCloseExport,
    resetDraftTracking,
    setActiveTool,
    setImageSize,
    setImageUrl,
    setLayers,
    setSelectedIds,
  ]);

  useEffect(() => {
    let cancelled = false;

    const loadInitialEditorState = async (): Promise<boolean> => {
      setIsRestoring(Boolean(restoreId));
      if (restoreId) {
        setEmptyState(getRestoringCaptureEmptyState(sessionParams));
      }

      try {
        const draft = restoreId ? await getEditorDraft(restoreId) : null;
        const sessionImage = captureId ? await getCapturedImage(captureId) : null;
        const historyImage = historyId ? await getHistoryImage(historyId) : null;
        const restoredImage = await resolveLoadableEditorImage(
          [draft?.imageUrl, historyImage, sessionImage],
          loadImageSize,
        );

        if (cancelled) return false;

        if (!restoredImage) {
          resetEditorWorkspace();
          setDraftStatus(draft?.imageUrl || sessionImage || historyImage ? "error" : "idle");
          setEmptyState(
            draft?.imageUrl || sessionImage || historyImage
              ? RESTORE_FAILED_EMPTY_STATE
              : getUnavailableCaptureEmptyState(sessionParams),
          );
          setDraftReady(Boolean(restoreId));
          return false;
        }

        const draftImageRestored = Boolean(draft?.imageUrl && restoredImage.imageUrl === draft.imageUrl);
        const durableHistoryRestored = Boolean(
          historyId
          && historyImage
          && restoredImage.imageUrl === historyImage,
        );
        const restoredLayers = draft && draftImageRestored ? cloneLayers(draft.layers) : [];
        const restoredSelection = normalizeSelectionSnapshot(
          restoredLayers,
          draftImageRestored ? (draft?.selectedIds ?? []) : [],
          draftImageRestored ? (draft?.selectedId ?? null) : null,
        );
        const restoredDraftSnapshot: EditorDraftSnapshot = {
          imageSize: restoredImage.imageSize,
          layers: restoredLayers,
          selectedId: restoredSelection.selectedId,
          selectedIds: restoredSelection.selectedIds,
        };

        let baselineSaved = Boolean(draft && draftImageRestored);
        let baselineSaveFailed = false;
        let baselineUpdatedAt = draft?.updatedAt ?? null;
        if (captureId && restoreId && !baselineSaved && !durableHistoryRestored) {
          try {
            const persistedAt = await saveEditorDraftRevision(
              restoreId,
              {
                imageUrl: restoredImage.imageUrl,
                snapshot: restoredDraftSnapshot,
              },
              { expectedUpdatedAt: draft?.updatedAt ?? 0 },
            );
            baselineSaved = true;
            baselineUpdatedAt = typeof persistedAt === "number" && Number.isFinite(persistedAt)
              ? persistedAt
              : Date.now();
          } catch {
            baselineSaveFailed = true;
          }
        }

        if (cancelled) return false;

        setDraftBaseline({
          imageUrl: restoredImage.imageUrl,
          snapshot: restoredDraftSnapshot,
          saved: baselineSaved,
          updatedAt: baselineUpdatedAt,
        });
        if (baselineSaveFailed) {
          setDraftStatus("error");
        }
        setImageUrl(restoredImage.imageUrl);
        setEmptyState(DEFAULT_EMPTY_STATE);
        setImageSize(restoredImage.imageSize);
        setLayers(restoredLayers);
        setSelectedIds(restoredSelection.selectedIds, restoredSelection.selectedId);
        clearCommandHistory();
        setDraftReady(Boolean(restoreId));
        setHasAdoptedCapture(Boolean(captureId));
        setCanReleaseCaptureHandoff(Boolean(captureId && (baselineSaved || durableHistoryRestored)));
        return true;
      } catch (error) {
        console.error("[WideSnap] Failed to restore editor state:", error);
        if (cancelled) return false;

        resetEditorWorkspace();
        setDraftReady(Boolean(restoreId));
        setDraftStatus("error");
        setEmptyState(RESTORE_FAILED_EMPTY_STATE);
        return false;
      } finally {
        if (!cancelled) {
          setIsRestoring(false);
        }
      }
    };

    void loadInitialEditorState();

    return () => {
      cancelled = true;
    };
  }, [
    captureId,
    clearCommandHistory,
    historyId,
    resetEditorWorkspace,
    restoreId,
    sessionParams,
    setDraftBaseline,
    setDraftStatus,
    setImageSize,
    setImageUrl,
    setLayers,
    setSelectedIds,
  ]);

  useEffect(() => {
    if (
      !captureId
      || !hasAdoptedCapture
      || (!hasSavedDraft && !canReleaseCaptureHandoff)
    ) return;
    if (
      clearingCaptureIdRef.current === captureId
      || clearedCaptureIdRef.current === captureId
    ) {
      return;
    }

    clearingCaptureIdRef.current = captureId;
    void clearCapturedImage(captureId)
      .then(() => {
        clearedCaptureIdRef.current = captureId;
      })
      .catch((error) => {
        console.warn("[WideSnap] Failed to clear the adopted capture handoff:", error);
      })
      .finally(() => {
        if (clearingCaptureIdRef.current === captureId) {
          clearingCaptureIdRef.current = null;
        }
      });
  }, [
    canReleaseCaptureHandoff,
    captureId,
    draftUpdatedAt,
    hasAdoptedCapture,
    hasSavedDraft,
  ]);

  const discardDraft = useCallback(async () => {
    if (!restoreId || !historyId) return;

    suspendDraftWrites();
    await waitForDraftWrites();

    try {
      const originalImageUrl = await getHistoryImage(historyId);
      if (!originalImageUrl) {
        resumeDraftWrites();
        await saveCurrentDraft();
        setDraftStatus("error");
        showToast(t("originalCaptureNotFound"));
        return false;
      }

      const originalImage = await resolveLoadableEditorImage([originalImageUrl], loadImageSize);
      if (!originalImage) {
        resumeDraftWrites();
        await saveCurrentDraft();
        setDraftStatus("error");
        showToast(t("originalCaptureRestoreFailed"));
        return false;
      }

      const emptySnapshot: EditorDraftSnapshot = {
        imageSize: originalImage.imageSize,
        layers: [],
        selectedId: null,
        selectedIds: [],
      };

      await clearEditorDrafts([restoreId]);
      setDraftBaseline({
        imageUrl: originalImage.imageUrl,
        snapshot: emptySnapshot,
        saved: false,
      });
      setImageUrl(originalImage.imageUrl);
      setImageSize(originalImage.imageSize);
      setLayers([]);
      setSelectedIds([], null);
      clearCommandHistory();
      setActiveTool(ToolType.Select);
      showToast(t("draftDiscarded"));
      return true;
    } catch {
      resumeDraftWrites();
      await saveCurrentDraft();
      setDraftStatus("error");
      showToast(t("draftDiscardFailed"));
      return false;
    }
  }, [
    clearCommandHistory,
    historyId,
    restoreId,
    resumeDraftWrites,
    saveCurrentDraft,
    setActiveTool,
    setDraftBaseline,
    setDraftStatus,
    setImageSize,
    setImageUrl,
    setLayers,
    setSelectedIds,
    showToast,
    suspendDraftWrites,
    waitForDraftWrites,
  ]);

  return {
    sessionParams,
    isRestoring,
    emptyState,
    draftStatus,
    draftUpdatedAt,
    hasSavedDraft,
    saveCurrentDraft,
    discardDraft,
  };
}
