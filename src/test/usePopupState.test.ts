import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CaptureMode, ExportFormat } from "@/shared/types";
import { RECENT_HISTORY_PREVIEW_COUNT, usePopupState } from "@/popup/usePopupState";
import type { Theme, UserSettings } from "@/shared/storage";
import type { HistoryItem } from "@/shared/history";
import type { EditorDraftSummary } from "@/shared/editorDraft";
import {
  CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX,
  CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX,
  type CaptureFeedback,
} from "@/shared/captureFeedback";
import {
  VIDEO_SESSION_JOURNAL_PREFIX,
  type VideoRecordingSession,
} from "@/shared/videoSession";

const storageMocks = vi.hoisted(() => ({
  applyTheme: vi.fn(),
  getSettings: vi.fn(),
  resolveTheme: vi.fn((preference: string) => preference === "system" ? "dark" : preference),
  saveSettings: vi.fn(),
  watchSystemTheme: vi.fn((_listener: (theme: Theme) => void) => vi.fn()),
}));

const historyMocks = vi.hoisted(() => ({
  clearHistory: vi.fn(),
  deleteHistoryItem: vi.fn(),
  getHistory: vi.fn(),
}));

const draftMocks = vi.hoisted(() => ({
  getEditorDraftSummaries: vi.fn(),
}));

const feedbackMocks = vi.hoisted(() => ({
  clearCaptureFeedback: vi.fn(),
  getCaptureFeedback: vi.fn(),
}));

const videoSessionMocks = vi.hoisted(() => ({
  getVideoRecordingSession: vi.fn(),
}));

vi.mock("@/shared/storage", async () => ({
  ...(await vi.importActual<typeof import("@/shared/storage")>("@/shared/storage")),
  applyTheme: storageMocks.applyTheme,
  getSettings: storageMocks.getSettings,
  resolveTheme: storageMocks.resolveTheme,
  saveSettings: storageMocks.saveSettings,
  watchSystemTheme: storageMocks.watchSystemTheme,
}));

vi.mock("@/shared/history", () => ({
  clearHistory: historyMocks.clearHistory,
  deleteHistoryItem: historyMocks.deleteHistoryItem,
  getHistory: historyMocks.getHistory,
}));

vi.mock("@/shared/editorDraft", () => ({
  getEditorDraftSummaries: draftMocks.getEditorDraftSummaries,
}));

vi.mock("@/shared/captureFeedback", async () => ({
  ...(await vi.importActual<typeof import("@/shared/captureFeedback")>("@/shared/captureFeedback")),
  clearCaptureFeedback: feedbackMocks.clearCaptureFeedback,
  getCaptureFeedback: feedbackMocks.getCaptureFeedback,
}));

vi.mock("@/shared/videoSession", async () => ({
  ...(await vi.importActual<typeof import("@/shared/videoSession")>("@/shared/videoSession")),
  getVideoRecordingSession: videoSessionMocks.getVideoRecordingSession,
}));

const baseSettings: UserSettings = {
  defaultFormat: ExportFormat.PNG,
  jpgQuality: 90,
  webpQuality: 85,
  scrollDelay: 100,
  exportPresentation: "studio",
  exportPadding: 72,
  theme: "dark",
  themeExplicitlySet: true,
  showFocusedCaptureInfo: true,
  showRecentCaptures: true,
  videoQuality: "1080p",
  videoIncludeAudio: false,
};

function historyItem(id: string, timestamp = 1_000): HistoryItem {
  return {
    id,
    timestamp,
    thumbnail: `data:image/png;base64,${id}`,
    mode: "full-page",
    pageUrl: `https://example.com/${id}`,
    pageTitle: `Page ${id}`,
  };
}

function makeHistory(ids: string[]): HistoryItem[] {
  return ids.map((id, index) => historyItem(id, 1_000 - index));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

async function renderPopupState() {
  const hook = renderHook(() => usePopupState());
  await waitFor(() => expect(hook.result.current.settings).not.toBeNull());
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  storageMocks.getSettings.mockResolvedValue(baseSettings);
  storageMocks.resolveTheme.mockImplementation((preference: string) => preference === "system" ? "dark" : preference);
  storageMocks.saveSettings.mockResolvedValue(undefined);
  storageMocks.watchSystemTheme.mockReturnValue(vi.fn());
  historyMocks.getHistory.mockResolvedValue([]);
  historyMocks.clearHistory.mockResolvedValue(undefined);
  historyMocks.deleteHistoryItem.mockResolvedValue(undefined);
  draftMocks.getEditorDraftSummaries.mockResolvedValue({});
  feedbackMocks.getCaptureFeedback.mockResolvedValue(null);
  feedbackMocks.clearCaptureFeedback.mockResolvedValue(undefined);
  videoSessionMocks.getVideoRecordingSession.mockResolvedValue(null);
  (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true });
  (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValue({});
});

describe("usePopupState initialization", () => {
  it("loads settings and applies the stored theme", async () => {
    storageMocks.getSettings.mockResolvedValue({ ...baseSettings, theme: "light" });

    const { result } = await renderPopupState();

    expect(result.current.theme).toBe("light");
    expect(storageMocks.applyTheme).toHaveBeenCalledWith("light");
  });

  it("clears capture feedback after surfacing it", async () => {
    const feedback: CaptureFeedback = {
      kind: "success",
      requestedMode: CaptureMode.FullPage,
      message: "Saved",
      timestamp: 5,
    };
    feedbackMocks.getCaptureFeedback.mockResolvedValue(feedback);

    const { result } = await renderPopupState();

    await waitFor(() => expect(result.current.captureFeedback).not.toBeNull());
    expect(feedbackMocks.clearCaptureFeedback).toHaveBeenCalledWith(feedback);
  });

  it("keeps loading and surfaces feedback when its best-effort cleanup rejects", async () => {
    const feedback: CaptureFeedback = {
      kind: "warning",
      requestedMode: "video",
      message: "Recording needs attention",
      timestamp: 5,
    };
    feedbackMocks.getCaptureFeedback.mockResolvedValue(feedback);
    feedbackMocks.clearCaptureFeedback.mockRejectedValue(new Error("storage unavailable"));

    const { result } = await renderPopupState();

    await waitFor(() => expect(result.current.captureFeedback).toEqual(feedback));
    expect(result.current.isSettingsHydrated).toBe(true);
    expect(feedbackMocks.clearCaptureFeedback).toHaveBeenCalledTimes(1);
  });

  it("keeps surfaced feedback when its own cleanup change rereads an empty aggregate", async () => {
    const listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void> = [];
    Object.assign(chrome.storage, {
      onChanged: {
        addListener: vi.fn((listener: typeof listeners[number]) => listeners.push(listener)),
        removeListener: vi.fn(),
      },
    });
    const feedback: CaptureFeedback = {
      kind: "warning",
      requestedMode: "video",
      message: "Recording needs attention",
      ownerToken: "recording-1",
      timestamp: 5,
    };
    feedbackMocks.getCaptureFeedback
      .mockResolvedValueOnce(feedback)
      .mockResolvedValueOnce(null);
    feedbackMocks.clearCaptureFeedback.mockImplementation(async () => {
      listeners[0]({
        [`${CAPTURE_FEEDBACK_OWNED_TOMBSTONE_PREFIX}recording-1`]: { newValue: {} },
      }, "session");
    });

    const { result } = await renderPopupState();

    await waitFor(() => expect(feedbackMocks.getCaptureFeedback).toHaveBeenCalledTimes(2));
    expect(result.current.captureFeedback).toEqual(feedback);
  });

  it("recovers from a settings load rejection without crashing", async () => {
    storageMocks.getSettings.mockRejectedValue(new Error("boom"));
    historyMocks.getHistory.mockResolvedValue(makeHistory(["a"]));

    const { result } = renderHook(() => usePopupState());

    await waitFor(() => expect(result.current.history).toHaveLength(1));
    await waitFor(() => expect(result.current.isSettingsHydrated).toBe(true));
    expect(result.current.settings).toEqual(expect.objectContaining({
      theme: "system",
      scrollDelay: 100,
    }));
    expect(result.current.theme).toBe("dark");
  });

  it("falls back to empty draft summaries when the lookup rejects", async () => {
    historyMocks.getHistory.mockResolvedValue(makeHistory(["a", "b"]));
    draftMocks.getEditorDraftSummaries.mockRejectedValue(new Error("nope"));

    const { result } = await renderPopupState();

    await waitFor(() => expect(result.current.history).toHaveLength(2));
    expect(result.current.draftSummaries).toEqual({});
  });

  it("refreshes background recording readiness before loading the persisted session", async () => {
    const refresh = deferred<void>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockReturnValue(refresh.promise);
    const hook = renderHook(() => usePopupState());

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: "REFRESH_VIDEO_RECORDING_STATE",
    });
    expect(videoSessionMocks.getVideoRecordingSession).not.toHaveBeenCalled();

    await act(async () => {
      refresh.resolve();
      await refresh.promise;
    });
    await waitFor(() => expect(videoSessionMocks.getVideoRecordingSession).toHaveBeenCalledTimes(1));
    hook.unmount();
  });

  it("continues loading after a recording-state refresh message never settles", async () => {
    vi.useFakeTimers();
    try {
      (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
        .mockReturnValue(new Promise(() => undefined));
      const hook = renderHook(() => usePopupState());
      expect(videoSessionMocks.getVideoRecordingSession).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });

      expect(videoSessionMocks.getVideoRecordingSession).toHaveBeenCalledTimes(1);
      expect(hook.result.current.settings).toEqual(baseSettings);
      hook.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rereads the aggregate for journal changes while the popup stays open", async () => {
    const listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void> = [];
    const addListener = vi.fn((listener: (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void) => {
      listeners.push(listener);
    });
    const removeListener = vi.fn();
    Object.assign(chrome.storage, { onChanged: { addListener, removeListener } });
    const hook = await renderPopupState();

    const session: VideoRecordingSession = {
      id: "video-live",
      tabId: 7,
      windowId: 3,
      title: "Example",
      url: "https://example.com",
      options: { quality: "1080p", includeAudio: false },
      startedAt: 1_000,
      status: "recording",
    };
    videoSessionMocks.getVideoRecordingSession.mockResolvedValueOnce(session);
    act(() => {
      listeners[0]({
        [`${VIDEO_SESSION_JOURNAL_PREFIX}snapshot-1`]: { newValue: {} },
      }, "session");
    });
    await waitFor(() => expect(hook.result.current.videoSession).toEqual(session));

    videoSessionMocks.getVideoRecordingSession.mockResolvedValueOnce({ ...session, status: "paused" });
    act(() => {
      listeners[0]({
        [`${VIDEO_SESSION_JOURNAL_PREFIX}snapshot-2`]: { newValue: {} },
      }, "session");
    });
    await waitFor(() => expect(hook.result.current.videoSession?.status).toBe("paused"));

    videoSessionMocks.getVideoRecordingSession.mockResolvedValueOnce(null);
    act(() => {
      listeners[0]({
        [`${VIDEO_SESSION_JOURNAL_PREFIX}tombstone-1`]: { newValue: {} },
      }, "session");
    });
    await waitFor(() => expect(hook.result.current.videoSession).toBeNull());

    const failure = {
      kind: "error" as const,
      requestedMode: "video" as const,
      resolvedMode: "video" as const,
      message: "Video recording failed.",
      ownerToken: "live-video-error",
      timestamp: Date.now(),
    };
    feedbackMocks.getCaptureFeedback.mockResolvedValueOnce(failure);
    act(() => {
      listeners[0]({
        [`${CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX}feedback-1`]: { newValue: {} },
      }, "session");
    });
    await waitFor(() => expect(hook.result.current.captureFeedback).toEqual(failure));
    expect(feedbackMocks.clearCaptureFeedback).toHaveBeenCalledWith(failure);

    hook.unmount();
    expect(removeListener).toHaveBeenCalledWith(listeners[0]);
  });

  it("ignores an older aggregate reread that resolves after a newer journal change", async () => {
    const listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void> = [];
    Object.assign(chrome.storage, {
      onChanged: {
        addListener: vi.fn((listener: typeof listeners[number]) => listeners.push(listener)),
        removeListener: vi.fn(),
      },
    });
    const hook = await renderPopupState();
    const firstRead = deferred<VideoRecordingSession | null>();
    const recording: VideoRecordingSession = {
      id: "video-live",
      tabId: 7,
      windowId: 3,
      title: "Example",
      url: "https://example.com",
      options: { quality: "1080p", includeAudio: false },
      startedAt: 1_000,
      status: "recording",
    };
    videoSessionMocks.getVideoRecordingSession
      .mockReturnValueOnce(firstRead.promise)
      .mockResolvedValueOnce({ ...recording, status: "paused" });

    act(() => {
      listeners[0]({ [`${VIDEO_SESSION_JOURNAL_PREFIX}older`]: { newValue: {} } }, "session");
      listeners[0]({ [`${VIDEO_SESSION_JOURNAL_PREFIX}newer`]: { newValue: {} } }, "session");
    });
    await waitFor(() => expect(hook.result.current.videoSession?.status).toBe("paused"));

    await act(async () => {
      firstRead.resolve(recording);
      await firstRead.promise;
    });
    expect(hook.result.current.videoSession?.status).toBe("paused");
    hook.unmount();
  });

  it("ignores an older capture-feedback aggregate read that resolves last", async () => {
    const listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void> = [];
    Object.assign(chrome.storage, {
      onChanged: {
        addListener: vi.fn((listener: typeof listeners[number]) => listeners.push(listener)),
        removeListener: vi.fn(),
      },
    });
    const hook = await renderPopupState();
    const firstRead = deferred<CaptureFeedback | null>();
    const older: CaptureFeedback = {
      kind: "warning",
      requestedMode: "video",
      message: "Older feedback",
      timestamp: 100,
    };
    const newer: CaptureFeedback = {
      kind: "error",
      requestedMode: "video",
      message: "Newer feedback",
      timestamp: 200,
    };
    feedbackMocks.getCaptureFeedback
      .mockReturnValueOnce(firstRead.promise)
      .mockResolvedValueOnce(newer);

    act(() => {
      listeners[0]({
        [`${CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX}older`]: { newValue: {} },
      }, "session");
      listeners[0]({
        [`${CAPTURE_FEEDBACK_OWNED_SNAPSHOT_PREFIX}newer`]: { newValue: {} },
      }, "session");
    });
    await waitFor(() => expect(hook.result.current.captureFeedback).toEqual(newer));

    await act(async () => {
      firstRead.resolve(older);
      await firstRead.promise;
    });
    expect(hook.result.current.captureFeedback).toEqual(newer);
    hook.unmount();
  });
});

describe("usePopupState theme + preferences", () => {
  it("follows the browser theme until the user toggles an explicit choice", async () => {
    let publishSystemTheme: ((theme: Theme) => void) | null = null;
    const unsubscribe = vi.fn();
    storageMocks.getSettings.mockResolvedValue({ ...baseSettings, theme: "system" });
    storageMocks.resolveTheme.mockReturnValue("dark");
    storageMocks.watchSystemTheme.mockImplementation((listener: (theme: Theme) => void) => {
      publishSystemTheme = listener;
      return unsubscribe;
    });
    const { result } = await renderPopupState();

    await waitFor(() => expect(storageMocks.watchSystemTheme).toHaveBeenCalledOnce());
    act(() => publishSystemTheme?.("light"));
    expect(result.current.theme).toBe("light");
    expect(storageMocks.applyTheme).toHaveBeenLastCalledWith("light");

    await act(async () => {
      await result.current.toggleTheme();
    });
    expect(result.current.settings?.theme).toBe("dark");
    expect(storageMocks.saveSettings).toHaveBeenCalledWith({ theme: "dark" });
    expect(unsubscribe).toHaveBeenCalled();
  });

  it("keeps an early theme toggle when the initial settings read resolves late", async () => {
    const settingsRead = deferred<UserSettings>();
    storageMocks.getSettings.mockReturnValue(settingsRead.promise);
    const { result } = renderHook(() => usePopupState());

    await act(async () => {
      await result.current.toggleTheme();
    });
    expect(result.current.theme).toBe("light");
    expect(result.current.settings?.theme).toBe("light");

    await act(async () => {
      settingsRead.resolve(baseSettings);
      await settingsRead.promise;
    });
    await waitFor(() => expect(result.current.settings).not.toBeNull());

    expect(result.current.theme).toBe("light");
    expect(result.current.settings?.theme).toBe("light");
  });

  it("toggles the theme and persists it", async () => {
    const { result } = await renderPopupState();

    await act(async () => {
      await result.current.toggleTheme();
    });

    expect(result.current.theme).toBe("light");
    expect(result.current.settings?.theme).toBe("light");
    expect(storageMocks.saveSettings).toHaveBeenCalledWith({ theme: "light" });
    expect(storageMocks.applyTheme).toHaveBeenLastCalledWith("light");
  });

  it("updates non-theme preferences without touching the theme", async () => {
    const { result } = await renderPopupState();
    storageMocks.applyTheme.mockClear();

    await act(async () => {
      await result.current.updatePreferences({ jpgQuality: 55 });
    });

    expect(result.current.settings?.jpgQuality).toBe(55);
    expect(result.current.theme).toBe("dark");
    expect(storageMocks.applyTheme).not.toHaveBeenCalled();
    expect(storageMocks.saveSettings).toHaveBeenCalledWith({ jpgQuality: 55 });
  });

  it("applies the theme when a preference patch includes it", async () => {
    const { result } = await renderPopupState();

    await act(async () => {
      await result.current.updatePreferences({ theme: "light", scrollDelay: 250 });
    });

    expect(result.current.theme).toBe("light");
    expect(result.current.settings?.scrollDelay).toBe(250);
    expect(storageMocks.applyTheme).toHaveBeenLastCalledWith("light");
  });

  it("surfaces a failed preference save and retries the last patch", async () => {
    storageMocks.saveSettings
      .mockRejectedValueOnce(new Error("sync unavailable"))
      .mockResolvedValueOnce(undefined);
    const { result } = await renderPopupState();

    await act(async () => {
      await expect(result.current.updatePreferences({ jpgQuality: 66 })).rejects.toThrow("sync unavailable");
    });
    expect(result.current.preferenceSaveStatus).toBe("error");
    expect(result.current.settings?.jpgQuality).toBe(66);

    await act(async () => {
      await result.current.retryLastPreferenceSave();
    });
    expect(storageMocks.saveSettings).toHaveBeenLastCalledWith({ jpgQuality: 66 });
    expect(result.current.preferenceSaveStatus).toBe("idle");
  });

  it("keeps failed queued fields retryable after a later field saves", async () => {
    let resolveSecondSave!: () => void;
    storageMocks.saveSettings
      .mockRejectedValueOnce(new Error("first unavailable"))
      .mockReturnValueOnce(new Promise<void>((resolve) => {
        resolveSecondSave = resolve;
      }))
      .mockResolvedValueOnce(undefined);
    const { result } = await renderPopupState();

    let firstSave!: Promise<void>;
    let secondSave!: Promise<void>;
    act(() => {
      firstSave = result.current.updatePreferences({ jpgQuality: 61 });
      secondSave = result.current.updatePreferences({ exportPadding: 80 });
    });

    await act(async () => {
      await expect(firstSave).rejects.toThrow("first unavailable");
    });
    expect(result.current.preferenceSaveStatus).toBe("saving");

    await act(async () => {
      resolveSecondSave();
      await secondSave;
    });
    expect(result.current.preferenceSaveStatus).toBe("error");

    await act(async () => {
      await result.current.retryLastPreferenceSave();
    });
    expect(storageMocks.saveSettings).toHaveBeenLastCalledWith({ jpgQuality: 61 });
    expect(result.current.preferenceSaveStatus).toBe("idle");
  });
});

describe("usePopupState history management", () => {
  it("does not reintroduce a deleted draft from a delayed summary lookup", async () => {
    historyMocks.getHistory.mockResolvedValue(makeHistory(["a", "b"]));
    const summaries = deferred<Record<string, EditorDraftSummary>>();
    draftMocks.getEditorDraftSummaries.mockReturnValue(summaries.promise);
    const { result } = await renderPopupState();
    await waitFor(() => expect(result.current.history).toHaveLength(2));

    await act(async () => {
      await result.current.handleDeleteHistoryEntry("a");
    });
    await act(async () => {
      summaries.resolve({ a: { updatedAt: 1 }, b: { updatedAt: 2 } });
      await summaries.promise;
    });

    await waitFor(() => expect(result.current.draftSummaries).toEqual({
      b: { updatedAt: 2 },
    }));
  });

  it("removes a single history entry and its draft summary", async () => {
    historyMocks.getHistory.mockResolvedValue(makeHistory(["a", "b"]));
    draftMocks.getEditorDraftSummaries.mockResolvedValue({
      a: { updatedAt: 1 },
      b: { updatedAt: 2 },
    } satisfies Record<string, EditorDraftSummary>);

    const { result } = await renderPopupState();
    await waitFor(() => expect(result.current.history).toHaveLength(2));

    await act(async () => {
      await result.current.handleDeleteHistoryEntry("a");
    });

    expect(historyMocks.deleteHistoryItem).toHaveBeenCalledWith("a");
    expect(result.current.history.map((item) => item.id)).toEqual(["b"]);
    expect(result.current.draftSummaries).not.toHaveProperty("a");
    expect(result.current.draftSummaries).toHaveProperty("b");
  });

  it("clears all history and draft summaries", async () => {
    historyMocks.getHistory.mockResolvedValue(makeHistory(["a", "b"]));
    draftMocks.getEditorDraftSummaries.mockResolvedValue({ a: { updatedAt: 1 } });

    const { result } = await renderPopupState();
    await waitFor(() => expect(result.current.history).toHaveLength(2));

    await act(async () => {
      await result.current.handleClearHistory();
    });

    expect(historyMocks.clearHistory).toHaveBeenCalled();
    expect(result.current.history).toEqual([]);
    expect(result.current.draftSummaries).toEqual({});
  });
});

describe("usePopupState derived values", () => {
  it("previews only the most recent captures until expanded", async () => {
    const ids = Array.from({ length: RECENT_HISTORY_PREVIEW_COUNT + 3 }, (_, i) => `h${i}`);
    historyMocks.getHistory.mockResolvedValue(makeHistory(ids));

    const { result } = await renderPopupState();
    await waitFor(() => expect(result.current.history).toHaveLength(ids.length));

    expect(result.current.hasHiddenHistory).toBe(true);
    expect(result.current.visibleHistory).toHaveLength(RECENT_HISTORY_PREVIEW_COUNT);

    act(() => result.current.setShowAllHistory(true));
    expect(result.current.visibleHistory).toHaveLength(ids.length);
  });

  it("collapses the expanded view when history shrinks to the preview count", async () => {
    const ids = Array.from({ length: RECENT_HISTORY_PREVIEW_COUNT + 1 }, (_, i) => `h${i}`);
    historyMocks.getHistory.mockResolvedValue(makeHistory(ids));

    const { result } = await renderPopupState();
    await waitFor(() => expect(result.current.history).toHaveLength(ids.length));

    act(() => result.current.setShowAllHistory(true));
    expect(result.current.showAllHistory).toBe(true);

    await act(async () => {
      await result.current.handleDeleteHistoryEntry(ids[0]);
    });

    await waitFor(() => expect(result.current.showAllHistory).toBe(false));
  });

  it("picks the draft with the newest updatedAt as the latest draft item", async () => {
    historyMocks.getHistory.mockResolvedValue(makeHistory(["old", "plain", "fresh"]));
    draftMocks.getEditorDraftSummaries.mockResolvedValue({
      old: { updatedAt: 100 },
      fresh: { updatedAt: 900 },
    } satisfies Record<string, EditorDraftSummary>);

    const { result } = await renderPopupState();
    await waitFor(() => expect(result.current.latestDraftItem?.id).toBe("fresh"));

    expect(result.current.latestDraftItem?.id).toBe("fresh");
  });

  it("has no latest draft item when no drafts exist", async () => {
    historyMocks.getHistory.mockResolvedValue(makeHistory(["a", "b"]));
    draftMocks.getEditorDraftSummaries.mockResolvedValue({});

    const { result } = await renderPopupState();
    await waitFor(() => expect(result.current.history).toHaveLength(2));

    expect(result.current.latestDraftItem).toBeNull();
  });
});
