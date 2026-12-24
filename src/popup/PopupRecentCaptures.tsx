import { useCallback, useEffect, useRef, useState } from "react";
import { type EditorDraftSummary } from "@/shared/editorDraft";
import { getHistoryImage, type HistoryItem } from "@/shared/history";
import { t } from "@/shared/i18n";
import { formatCaptureMode, formatTimestamp } from "./popupFormatting";
import { RECENT_HISTORY_PREVIEW_COUNT } from "./usePopupState";

interface PopupRecentCapturesProps {
  history: HistoryItem[];
  visibleHistory: HistoryItem[];
  draftSummaries: Record<string, EditorDraftSummary>;
  hasHiddenHistory: boolean;
  showAllHistory: boolean;
  onToggleShowAll: () => void;
  onOpenHistoryItem: (id: string) => void;
  onDeleteHistoryEntry: (id: string) => Promise<void>;
}

export function PopupRecentCaptures({
  history,
  visibleHistory,
  draftSummaries,
  hasHiddenHistory,
  showAllHistory,
  onToggleShowAll,
  onOpenHistoryItem,
  onDeleteHistoryEntry,
}: PopupRecentCapturesProps) {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteAnnouncement, setDeleteAnnouncement] = useState<string | null>(null);
  const disarmTimerRef = useRef<number | null>(null);
  const copyResetTimerRef = useRef<number | null>(null);
  const recentRootRef = useRef<HTMLDivElement>(null);
  const focusAfterDeleteRef = useRef<{ id: string; index: number } | null>(null);
  const [hasShownHistory, setHasShownHistory] = useState(history.length > 0);
  if (!hasShownHistory && history.length > 0) {
    setHasShownHistory(true);
  }

  const disarmDelete = useCallback(() => {
    if (disarmTimerRef.current !== null) {
      window.clearTimeout(disarmTimerRef.current);
      disarmTimerRef.current = null;
    }
    setPendingDeleteId(null);
  }, []);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") disarmDelete();
    };
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("keydown", handleEscape);
      if (disarmTimerRef.current !== null) window.clearTimeout(disarmTimerRef.current);
      if (copyResetTimerRef.current !== null) window.clearTimeout(copyResetTimerRef.current);
    };
  }, [disarmDelete]);

  useEffect(() => {
    const pendingFocus = focusAfterDeleteRef.current;
    if (!pendingFocus || visibleHistory.some((item) => item.id === pendingFocus.id)) {
      return;
    }

    focusAfterDeleteRef.current = null;
    queueMicrotask(() => {
      const root = recentRootRef.current;
      if (!root) return;
      const remainingDeleteButtons = Array.from(
        root.querySelectorAll<HTMLButtonElement>(".popup-recent-delete:not([disabled])"),
      );
      const fallbackIndex = Math.min(
        pendingFocus.index,
        Math.max(0, remainingDeleteButtons.length - 1),
      );
      (
        remainingDeleteButtons[fallbackIndex]
        ?? root.querySelector<HTMLElement>(".popup-recent-toggle")
        ?? root
      ).focus();
    });
  }, [visibleHistory]);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const handleCopy = async (item: HistoryItem) => {
    if (copyingId !== null) return;
    if (copyResetTimerRef.current !== null) {
      window.clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
    setCopiedId(null);
    setCopyError(null);
    setCopyingId(item.id);
    try {
      const fullImage = await getHistoryImage(item.id);
      const dataUrl = fullImage || item.thumbnail;
      const response = await fetch(dataUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type || "image/png"]: blob }),
      ]);
      setCopiedId(item.id);
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopiedId((curr) => (curr === item.id ? null : curr));
        copyResetTimerRef.current = null;
      }, 2_000);
    } catch {
      setCopyError(t("copyFailed"));
    } finally {
      setCopyingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleteError(null);
    setDeleteAnnouncement(null);
    if (pendingDeleteId !== id) {
      disarmDelete();
      setPendingDeleteId(id);
      disarmTimerRef.current = window.setTimeout(disarmDelete, 5_000);
      return;
    }

    disarmDelete();
    setDeletingId(id);
    const itemIndex = visibleHistory.findIndex((item) => item.id === id);
    const itemTitle = history.find((item) => item.id === id)?.pageTitle || t("untitledCapture");
    focusAfterDeleteRef.current = { id, index: Math.max(0, itemIndex) };
    try {
      await onDeleteHistoryEntry(id);
      setDeleteAnnouncement(t("captureRemovedFromHistory", itemTitle));
    } catch {
      focusAfterDeleteRef.current = null;
      setDeleteError(t("deleteCaptureFailed"));
    } finally {
      setDeletingId(null);
    }
  };

  if (
    !hasShownHistory
    && history.length === 0
    && !deleteError
    && !deleteAnnouncement
  ) {
    return null;
  }

  return (
    <div
      ref={recentRootRef}
      className="popup-recent"
      role="region"
      tabIndex={-1}
      aria-label={t("recentCaptures")}
    >
      <div className="popup-recent-header">
        <span>{t("recentCaptures")}</span>
        <span>{history.length}</span>
      </div>
      <div className="popup-recent-grid">
        {visibleHistory.map((item) => {
          const itemTitle = item.pageTitle || t("untitledCapture");
          const deleteActionLabel = pendingDeleteId === item.id
            ? t("confirmRemoval")
            : t("removeFromHistory");
          const isCopying = copyingId === item.id;
          const copyActionLabel = isCopying
            ? t("copyingToClipboard")
            : copiedId === item.id
              ? t("copiedToClipboard")
              : t("copyToClipboard");
          return (
          <div key={item.id} className="popup-recent-card">
            <button
              className="popup-recent-item"
              title={`${item.pageTitle || t("screenshot")}\n${formatTimestamp(item.timestamp)}`}
              onClick={() => onOpenHistoryItem(item.id)}
            >
              <span className="popup-recent-mode">{formatCaptureMode(item.mode)}</span>
              {draftSummaries[item.id] && (
                <span
                  className="popup-recent-draft"
                  title={
                    draftSummaries[item.id].updatedAt > 0
                      ? t("draftSavedAt", formatTimestamp(draftSummaries[item.id].updatedAt))
                      : t("draftReadyToResume")
                  }
                >
                  {t("draft")}
                </span>
              )}
              <img
                src={item.thumbnail}
                alt=""
                width="240"
                height="112"
                loading="lazy"
                decoding="async"
                className="popup-recent-thumb"
              />
              <span className="popup-recent-title">{itemTitle}</span>
            </button>
            <button
              type="button"
              className={`popup-recent-copy ${copiedId === item.id ? "copied" : ""}`}
              title={copyActionLabel}
              aria-label={copyActionLabel}
              aria-busy={isCopying || undefined}
              disabled={copyingId !== null}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void handleCopy(item);
              }}
            >
              {copiedId === item.id ? "✓" : "📋"}
            </button>
            <button
              type="button"
              className={`popup-recent-delete ${pendingDeleteId === item.id ? "armed" : ""}`}
              title={`${deleteActionLabel}: ${itemTitle}`}
              aria-label={`${deleteActionLabel}: ${itemTitle}`}
              disabled={deletingId === item.id}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void handleDelete(item.id);
              }}
            >
              {pendingDeleteId === item.id ? "✓" : "×"}
            </button>
          </div>
          );
        })}
      </div>
      {copyingId && (
        <div className="popup-recent-delete-status" role="status" aria-live="polite">
          {t("copyingToClipboard")}
        </div>
      )}
      {!copyingId && copiedId && (
        <div className="popup-recent-delete-status" role="status" aria-live="polite">
          {t("copiedToClipboard")}
        </div>
      )}
      {copyError && (
        <div className="popup-recent-delete-status error" role="alert">
          {copyError}
        </div>
      )}
      {pendingDeleteId && (
        <div className="popup-recent-delete-status" role="status" aria-live="polite">
          {t("confirmRemovalHint")}
        </div>
      )}
      {deleteError && (
        <div className="popup-recent-delete-status error" role="alert">
          {deleteError}
        </div>
      )}
      {deleteAnnouncement && (
        <div className="popup-recent-delete-status" role="status" aria-live="polite">
          {deleteAnnouncement}
        </div>
      )}
      {hasHiddenHistory && (
        <button
          type="button"
          className="popup-recent-toggle"
          onClick={onToggleShowAll}
        >
          {showAllHistory
            ? t("showLatestCount", String(RECENT_HISTORY_PREVIEW_COUNT))
            : t("showAllCount", String(history.length))}
        </button>
      )}
    </div>
  );
}
