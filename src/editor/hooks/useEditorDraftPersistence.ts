import { useCallback, useEffect, useRef, useState } from "react";
import type { AnnotationNode } from "@/shared/types";
import {
  saveEditorDraftMeta,
  saveEditorDraftRevision,
  type EditorDraftMeta,
} from "@/shared/editorDraft";
import { cloneLayers } from "../layerAttrs";
import { serializeDraftMeta } from "../editorSession";

export type EditorDraftStatus = "idle" | "saving" | "saved" | "error";
export type DraftSaveResult = "saved" | "unchanged" | "unavailable" | "error";

export type EditorDraftSnapshot = Omit<EditorDraftMeta, "updatedAt">;

interface DraftBaseline {
  imageUrl: string;
  snapshot: EditorDraftSnapshot;
  saved: boolean;
  updatedAt?: number | null;
}

interface UseEditorDraftPersistenceOptions {
  restoreId: string | null;
  draftReady: boolean;
  imageUrl: string | null;
  imageSize: { width: number; height: number };
  layers: AnnotationNode[];
  selectedId: string | null;
  selectedIds: string[];
}

export function useEditorDraftPersistence({
  restoreId,
  draftReady,
  imageUrl,
  imageSize,
  layers,
  selectedId,
  selectedIds,
}: UseEditorDraftPersistenceOptions) {
  const [draftStatus, setDraftStatus] = useState<EditorDraftStatus>("idle");
  const [draftUpdatedAt, setDraftUpdatedAt] = useState<number | null>(null);
  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const draftSaveTimeoutRef = useRef<number | null>(null);
  const latestImageUrlRef = useRef<string | null>(null);
  const draftMetaRef = useRef<EditorDraftSnapshot | null>(null);
  const baselineImageUrlRef = useRef<string | null>(null);
  const baselineDraftMetaSignatureRef = useRef<string | null>(null);
  const lastSavedImageUrlRef = useRef<string | null>(null);
  const lastSavedDraftMetaSignatureRef = useRef<string | null>(null);
  const lastSavedAtRef = useRef<number | null>(null);
  const lastPersistedRevisionRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveGenerationRef = useRef(0);
  const latestRequestedRevisionRef = useRef(0);
  const mountedRef = useRef(true);
  const writesSuspendedRef = useRef(false);

  const clearPendingDraftSave = useCallback(() => {
    if (draftSaveTimeoutRef.current !== null) {
      window.clearTimeout(draftSaveTimeoutRef.current);
      draftSaveTimeoutRef.current = null;
    }
  }, []);

  const resetDraftTracking = useCallback(() => {
    clearPendingDraftSave();
    saveGenerationRef.current += 1;
    latestRequestedRevisionRef.current = 0;
    latestImageUrlRef.current = null;
    draftMetaRef.current = null;
    baselineImageUrlRef.current = null;
    baselineDraftMetaSignatureRef.current = null;
    lastSavedImageUrlRef.current = null;
    lastSavedDraftMetaSignatureRef.current = null;
    lastSavedAtRef.current = null;
    lastPersistedRevisionRef.current = 0;
    writesSuspendedRef.current = false;
    setHasSavedDraft(false);
    setDraftStatus("idle");
    setDraftUpdatedAt(null);
  }, [clearPendingDraftSave]);

  const setDraftBaseline = useCallback(({ imageUrl: nextImageUrl, snapshot, saved, updatedAt }: DraftBaseline) => {
    saveGenerationRef.current += 1;
    latestRequestedRevisionRef.current = 0;
    const signature = serializeDraftMeta(snapshot);
    latestImageUrlRef.current = nextImageUrl;
    draftMetaRef.current = snapshot;
    baselineImageUrlRef.current = nextImageUrl;
    baselineDraftMetaSignatureRef.current = signature;
    lastSavedImageUrlRef.current = saved ? nextImageUrl : null;
    lastSavedDraftMetaSignatureRef.current = saved ? signature : null;
    lastSavedAtRef.current = saved ? updatedAt ?? null : null;
    lastPersistedRevisionRef.current = updatedAt ?? 0;
    writesSuspendedRef.current = false;
    setHasSavedDraft(saved);
    setDraftStatus(saved ? "saved" : "idle");
    setDraftUpdatedAt(saved ? updatedAt ?? null : null);
  }, []);

  const persistDraftSnapshot = useCallback(
    (
      nextImageUrl: string,
      snapshot: EditorDraftSnapshot,
      options: { force?: boolean } = {}
    ): Promise<DraftSaveResult> => {
      if (!restoreId || writesSuspendedRef.current) return Promise.resolve("unavailable");

      const revision = latestRequestedRevisionRef.current + 1;
      latestRequestedRevisionRef.current = revision;
      const generation = saveGenerationRef.current;
      const queuedSnapshot: EditorDraftSnapshot = {
        imageSize: { ...snapshot.imageSize },
        layers: cloneLayers(snapshot.layers),
        selectedId: snapshot.selectedId,
        selectedIds: [...snapshot.selectedIds],
      };

      const executeSave = async (): Promise<DraftSaveResult> => {
        if (generation !== saveGenerationRef.current) {
          return "unavailable";
        }

        const nextSignature = serializeDraftMeta(queuedSnapshot);
        const hasSavedSnapshot = lastSavedImageUrlRef.current !== null
          || lastSavedDraftMetaSignatureRef.current !== null;
        const shouldSaveImage = options.force
          ? !hasSavedSnapshot || lastSavedImageUrlRef.current !== nextImageUrl
          : lastSavedImageUrlRef.current !== nextImageUrl;
        const shouldSaveMeta = options.force
          ? !hasSavedSnapshot || lastSavedDraftMetaSignatureRef.current !== nextSignature
          : lastSavedDraftMetaSignatureRef.current !== nextSignature;

        if (!shouldSaveImage && !shouldSaveMeta) {
          if (
            mountedRef.current
            && generation === saveGenerationRef.current
            && revision === latestRequestedRevisionRef.current
            && hasSavedSnapshot
          ) {
            setHasSavedDraft(true);
            setDraftStatus("saved");
            setDraftUpdatedAt(lastSavedAtRef.current);
          }
          return "unchanged";
        }

        if (mountedRef.current) {
          setDraftStatus("saving");
        }

        try {
          let persistedAt: number | undefined;
          if (shouldSaveImage) {
            persistedAt = await saveEditorDraftRevision(
              restoreId,
              {
                imageUrl: nextImageUrl,
                snapshot: queuedSnapshot,
              },
              { expectedUpdatedAt: lastPersistedRevisionRef.current },
            );
          } else if (shouldSaveMeta) {
            persistedAt = await saveEditorDraftMeta(
              restoreId,
              queuedSnapshot,
              { expectedUpdatedAt: lastPersistedRevisionRef.current },
            );
          }

          if (generation !== saveGenerationRef.current) {
            return "unavailable";
          }

          const savedAt = typeof persistedAt === "number" && Number.isFinite(persistedAt)
            ? persistedAt
            : Date.now();
          lastSavedImageUrlRef.current = nextImageUrl;
          lastSavedDraftMetaSignatureRef.current = nextSignature;
          lastSavedAtRef.current = savedAt;
          lastPersistedRevisionRef.current = savedAt;
          if (mountedRef.current) {
            setHasSavedDraft(true);
            if (revision === latestRequestedRevisionRef.current) {
              setDraftStatus("saved");
              setDraftUpdatedAt(savedAt);
            }
          }
          return "saved";
        } catch {
          if (
            mountedRef.current
            && generation === saveGenerationRef.current
            && revision === latestRequestedRevisionRef.current
          ) {
            setDraftStatus("error");
          }
          return "error";
        }
      };

      const queuedResult = saveQueueRef.current.then(executeSave, executeSave);
      saveQueueRef.current = queuedResult.then(
        () => undefined,
        () => undefined,
      );
      return queuedResult;
    },
    [restoreId]
  );

  const saveCurrentDraft = useCallback(
    async (options: { force?: boolean } = {}): Promise<DraftSaveResult> => {
      const latestImageUrl = latestImageUrlRef.current;
      const snapshot = draftMetaRef.current;

      if (writesSuspendedRef.current || !draftReady || !restoreId || !latestImageUrl || !snapshot) {
        return "unavailable";
      }

      clearPendingDraftSave();
      return persistDraftSnapshot(latestImageUrl, snapshot, options);
    },
    [clearPendingDraftSave, draftReady, persistDraftSnapshot, restoreId]
  );

  const waitForDraftWrites = useCallback(async (): Promise<void> => {
    await saveQueueRef.current;
  }, []);

  const suspendDraftWrites = useCallback(() => {
    clearPendingDraftSave();
    writesSuspendedRef.current = true;
    saveGenerationRef.current += 1;
  }, [clearPendingDraftSave]);

  const resumeDraftWrites = useCallback(() => {
    writesSuspendedRef.current = false;
  }, []);

  useEffect(() => {
    latestImageUrlRef.current = imageUrl;
    draftMetaRef.current = imageUrl
      ? {
          imageSize,
          layers: cloneLayers(layers),
          selectedId,
          selectedIds: [...selectedIds],
        }
      : null;
  }, [imageSize, imageUrl, layers, selectedId, selectedIds]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearPendingDraftSave();
    };
  }, [clearPendingDraftSave]);

  useEffect(() => {
    if (!draftReady || !restoreId || !imageUrl || !draftMetaRef.current) return;

    const currentDraftSignature = serializeDraftMeta(draftMetaRef.current);
    const hasSavedSnapshot = lastSavedImageUrlRef.current !== null
      || lastSavedDraftMetaSignatureRef.current !== null;
    const hasUnsavedChanges = hasSavedSnapshot
      ? lastSavedImageUrlRef.current !== imageUrl || lastSavedDraftMetaSignatureRef.current !== currentDraftSignature
      : baselineImageUrlRef.current !== imageUrl || baselineDraftMetaSignatureRef.current !== currentDraftSignature;

    if (!hasUnsavedChanges) {
      return;
    }

    clearPendingDraftSave();

    draftSaveTimeoutRef.current = window.setTimeout(() => {
      draftSaveTimeoutRef.current = null;
      const snapshot = draftMetaRef.current;
      if (!snapshot) return;
      void persistDraftSnapshot(imageUrl, snapshot);
    }, 250);

    return () => {
      clearPendingDraftSave();
    };
  }, [clearPendingDraftSave, draftReady, imageSize, imageUrl, layers, persistDraftSnapshot, restoreId, selectedId, selectedIds]);

  useEffect(() => {
    if (!draftReady || !restoreId) return;

    const persistDraftNow = () => {
      void saveCurrentDraft();
    };
    const persistDraftWhenHidden = () => {
      if (document.visibilityState === "hidden") {
        persistDraftNow();
      }
    };

    window.addEventListener("pagehide", persistDraftNow);
    document.addEventListener("visibilitychange", persistDraftWhenHidden);
    return () => {
      window.removeEventListener("pagehide", persistDraftNow);
      document.removeEventListener("visibilitychange", persistDraftWhenHidden);
    };
  }, [draftReady, restoreId, saveCurrentDraft]);

  return {
    clearPendingDraftSave,
    draftStatus,
    draftUpdatedAt,
    hasSavedDraft,
    persistDraftSnapshot,
    resetDraftTracking,
    resumeDraftWrites,
    saveCurrentDraft,
    setDraftBaseline,
    setDraftStatus,
    suspendDraftWrites,
    waitForDraftWrites,
  };
}
