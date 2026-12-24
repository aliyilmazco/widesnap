import { useEffect, useRef, useState } from "react";
import {
  applyTheme,
  DEFAULT_SETTINGS,
  getSettings,
  resolveTheme,
  saveSettings,
  watchSystemTheme,
  type Theme,
  type UserSettings,
} from "@/shared/storage";
import {
  clearCaptureFeedback,
  getCaptureFeedback,
  isCaptureFeedbackStorageChange,
  type CaptureFeedback,
} from "@/shared/captureFeedback";
import { getCaptureSupport, type CaptureSupport } from "@/shared/captureSupport";
import { clearHistory, deleteHistoryItem, getHistory, type HistoryItem } from "@/shared/history";
import { getEditorDraftSummaries, type EditorDraftSummary } from "@/shared/editorDraft";
import {
  getVideoRecordingSession,
  isVideoSessionStorageChange,
  type VideoRecordingSession,
} from "@/shared/videoSession";
import { listVideoRecordings, type VideoRecordingSummary } from "@/shared/videoStorage";
import { MessageType } from "@/shared/types";

export const RECENT_HISTORY_PREVIEW_COUNT = 6;
export type PreferenceSaveStatus = "idle" | "saving" | "error";

export function usePopupState() {
  const [theme, setCurrentTheme] = useState<Theme>(() => resolveTheme("system"));
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [draftSummaries, setDraftSummaries] = useState<Record<string, EditorDraftSummary>>({});
  const [captureFeedback, setCaptureFeedbackState] = useState<CaptureFeedback | null>(null);
  const [captureSupport, setCaptureSupport] = useState<CaptureSupport>(() => getCaptureSupport(null));
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [videoSession, setVideoSession] = useState<VideoRecordingSession | null>(null);
  const [videoRecordings, setVideoRecordings] = useState<VideoRecordingSummary[]>([]);
  const [isSettingsHydrated, setIsSettingsHydrated] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [preferenceSaveStatus, setPreferenceSaveStatus] = useState<PreferenceSaveStatus>("idle");
  const lastFailedPreferencePatchRef = useRef<Partial<UserSettings> | null>(null);
  const optimisticPreferencePatchRef = useRef<Partial<UserSettings>>({});
  const pendingPreferenceWritesRef = useRef(0);
  const currentHistoryIdsRef = useRef(new Set<string>());
  const videoSessionReadGenerationRef = useRef(0);
  const captureFeedbackReadGenerationRef = useRef(0);

  useEffect(() => {
    let disposed = false;

    const refreshVideoSessionFromStorage = async () => {
      const generation = ++videoSessionReadGenerationRef.current;
      try {
        const session = await getVideoRecordingSession();
        if (!disposed && generation === videoSessionReadGenerationRef.current) {
          setVideoSession(session);
        }
      } catch {
        // A transient storage failure must not erase the last known live state.
      }
    };

    const refreshCaptureFeedbackFromStorage = async () => {
      const generation = ++captureFeedbackReadGenerationRef.current;
      try {
        const feedback = await getCaptureFeedback();
        if (
          !disposed
          && generation === captureFeedbackReadGenerationRef.current
          && feedback !== null
        ) {
          setCaptureFeedbackState(feedback);
          void clearCaptureFeedback(feedback).catch(() => undefined);
        }
      } catch {
        // Preserve the last surfaced feedback if an aggregate reread fails.
      }
    };

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName === "session") {
        if (isVideoSessionStorageChange(changes)) {
          void refreshVideoSessionFromStorage();
        }
        if (isCaptureFeedbackStorageChange(changes)) {
          void refreshCaptureFeedbackFromStorage();
        }
        return;
      }

      if (areaName === "local" && isCaptureFeedbackStorageChange(changes)) {
        void refreshCaptureFeedbackFromStorage();
      }
    };

    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => {
      disposed = true;
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  useEffect(() => {
    if (settings?.theme !== "system") return;
    return watchSystemTheme((nextTheme) => {
      setCurrentTheme(nextTheme);
      applyTheme(nextTheme);
    });
  }, [settings?.theme]);

  useEffect(() => {
    let cancelled = false;

    const loadPopupState = async () => {
      const videoSessionLoad = (async () => {
        await requestVideoRecordingStateRefresh();
        const generation = ++videoSessionReadGenerationRef.current;
        return {
          generation,
          session: await getVideoRecordingSession(),
        };
      })();
      const captureFeedbackLoad = (async () => {
        const generation = ++captureFeedbackReadGenerationRef.current;
        return {
          generation,
          feedback: await getCaptureFeedback(),
        };
      })();
      const [settingsResult, historyResult, tabsResult, feedbackResult, videoSessionResult, videoRecordingsResult] = await Promise.allSettled([
        getSettings(),
        getHistory(),
        chrome.tabs.query({ active: true, currentWindow: true }),
        captureFeedbackLoad,
        videoSessionLoad,
        listVideoRecordings(),
      ]);

      if (cancelled) {
        return;
      }

      const loadedSettings = settingsResult.status === "fulfilled" ? settingsResult.value : null;
      const loadedHistory = historyResult.status === "fulfilled" ? historyResult.value : [];
      const tabs = tabsResult.status === "fulfilled" ? tabsResult.value : [];
      const loadedFeedback = feedbackResult.status === "fulfilled" ? feedbackResult.value : null;
      const loadedVideoSession = videoSessionResult.status === "fulfilled"
        ? videoSessionResult.value
        : null;
      const loadedVideoRecordings = videoRecordingsResult.status === "fulfilled"
        ? videoRecordingsResult.value
        : [];

      const mergedSettings = {
        ...(loadedSettings ?? DEFAULT_SETTINGS),
        ...optimisticPreferencePatchRef.current,
      };
      setSettings(mergedSettings);
      const resolvedTheme = resolveTheme(mergedSettings.theme);
      setCurrentTheme(resolvedTheme);
      applyTheme(resolvedTheme);
      setIsSettingsHydrated(true);

      currentHistoryIdsRef.current = new Set(loadedHistory.map((item) => item.id));
      setHistory(loadedHistory);
      setCaptureSupport(getCaptureSupport(tabs[0]?.url ?? null));
      const shouldApplyLoadedFeedback = Boolean(
        loadedFeedback
        && loadedFeedback.generation === captureFeedbackReadGenerationRef.current,
      );
      if (shouldApplyLoadedFeedback && loadedFeedback) {
        setCaptureFeedbackState(loadedFeedback.feedback);
      }
      if (
        loadedVideoSession
        && loadedVideoSession.generation === videoSessionReadGenerationRef.current
      ) {
        setVideoSession(loadedVideoSession.session);
      }
      setVideoRecordings(loadedVideoRecordings);

      if (shouldApplyLoadedFeedback && loadedFeedback?.feedback) {
        void clearCaptureFeedback(loadedFeedback.feedback).catch(() => undefined);
      }

      try {
        const summaries = await getEditorDraftSummaries(loadedHistory.map((item) => item.id));
        if (!cancelled) {
          setDraftSummaries(Object.fromEntries(
            Object.entries(summaries).filter(([id]) => currentHistoryIdsRef.current.has(id)),
          ));
        }
      } catch {
        if (!cancelled) {
          setDraftSummaries({});
        }
      }
    };

    void loadPopupState();

    return () => {
      cancelled = true;
    };
  }, []);

  // Collapse the "show all" toggle when history shrinks back to preview range.
  const [prevHistoryLength, setPrevHistoryLength] = useState(history.length);
  if (history.length !== prevHistoryLength) {
    setPrevHistoryLength(history.length);
    if (showAllHistory && history.length <= RECENT_HISTORY_PREVIEW_COUNT) {
      setShowAllHistory(false);
    }
  }
  const updatePreferences = async (patch: Partial<UserSettings>) => {
    optimisticPreferencePatchRef.current = {
      ...optimisticPreferencePatchRef.current,
      ...patch,
    };
    setSettings((current) => ({ ...(current ?? DEFAULT_SETTINGS), ...patch }));
    if (patch.theme) {
      const resolvedTheme = resolveTheme(patch.theme);
      setCurrentTheme(resolvedTheme);
      applyTheme(resolvedTheme);
    }
    pendingPreferenceWritesRef.current += 1;
    setPreferenceSaveStatus("saving");
    try {
      await saveSettings(patch);
      const failedPatch = lastFailedPreferencePatchRef.current;
      if (failedPatch) {
        const remainingPatch = { ...failedPatch };
        (Object.keys(patch) as Array<keyof UserSettings>).forEach((key) => {
          delete remainingPatch[key];
        });
        lastFailedPreferencePatchRef.current = Object.keys(remainingPatch).length > 0
          ? remainingPatch
          : null;
      }
    } catch (error) {
      lastFailedPreferencePatchRef.current = {
        ...lastFailedPreferencePatchRef.current,
        ...patch,
      };
      throw error;
    } finally {
      pendingPreferenceWritesRef.current = Math.max(0, pendingPreferenceWritesRef.current - 1);
      setPreferenceSaveStatus(
        pendingPreferenceWritesRef.current > 0
          ? "saving"
          : lastFailedPreferencePatchRef.current
            ? "error"
            : "idle",
      );
    }
  };

  const retryLastPreferenceSave = async () => {
    const patch = lastFailedPreferencePatchRef.current;
    if (!patch) return;
    await updatePreferences(patch);
  };

  const toggleTheme = async () => {
    const next = theme === "dark" ? "light" : "dark";
    await updatePreferences({ theme: next });
  };

  const handleDeleteHistoryEntry = async (id: string) => {
    await deleteHistoryItem(id);
    currentHistoryIdsRef.current.delete(id);
    setHistory((current) => current.filter((entry) => entry.id !== id));
    setDraftSummaries((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const handleClearHistory = async () => {
    await clearHistory();
    currentHistoryIdsRef.current.clear();
    setHistory([]);
    setDraftSummaries({});
  };

  const visibleHistory = showAllHistory ? history : history.slice(0, RECENT_HISTORY_PREVIEW_COUNT);
  const hasHiddenHistory = history.length > RECENT_HISTORY_PREVIEW_COUNT;
  const latestDraftItem = history.reduce<HistoryItem | null>((currentLatest, item) => {
    if (!draftSummaries[item.id]) {
      return currentLatest;
    }

    if (!currentLatest) {
      return item;
    }

    const currentUpdatedAt = draftSummaries[currentLatest.id]?.updatedAt ?? 0;
    const nextUpdatedAt = draftSummaries[item.id]?.updatedAt ?? 0;
    return nextUpdatedAt >= currentUpdatedAt ? item : currentLatest;
  }, null);

  return {
    theme,
    history,
    visibleHistory,
    hasHiddenHistory,
    latestDraftItem,
    draftSummaries,
    captureFeedback,
    captureSupport,
    settings,
    videoSession,
    videoRecordings,
    isSettingsHydrated,
    preferenceSaveStatus,
    showAllHistory,
    setShowAllHistory,
    setCaptureFeedbackState,
    toggleTheme,
    updatePreferences,
    retryLastPreferenceSave,
    handleDeleteHistoryEntry,
    handleClearHistory,
  };
}

async function requestVideoRecordingStateRefresh(): Promise<void> {
  const timeoutMs = 500;
  let timeout = 0;
  try {
    const request = chrome.runtime.sendMessage({
      type: MessageType.REFRESH_VIDEO_RECORDING_STATE,
    });
    await Promise.race([
      Promise.resolve(request),
      new Promise<void>((resolve) => {
        timeout = setTimeout(resolve, timeoutMs) as unknown as number;
      }),
    ]);
  } catch {
    // The popup can still render the durable aggregate if the worker is waking
    // or an older build does not understand the refresh message.
  } finally {
    clearTimeout(timeout);
  }
}
