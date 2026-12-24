import { useRef, useState } from "react";
import {
  type CancelVideoStartMessage,
  CaptureMode,
  type ControlVideoRecordingMessage,
  MessageType,
  type StartVideoRecordingMessage,
  type StartVideoRegionSelectionMessage,
  type VideoRecordingOptions,
  type VideoRecordingActionResponse,
} from "@/shared/types";
import { getCaptureModeAvailability } from "@/shared/captureSupport";
import { t } from "@/shared/i18n";
import { getEditorUrl } from "@/shared/messages";
import { AboutView } from "@/popup/AboutView";
import { PopupCaptureActions } from "./PopupCaptureActions";
import { PopupFeedbackList } from "./PopupFeedbackList";
import { PopupHeader } from "./PopupHeader";
import { PopupHero } from "./PopupHero";
import { PopupRecentCaptures } from "./PopupRecentCaptures";
import { PopupRecentVideos } from "./PopupRecentVideos";
import { PopupSettingsView } from "./PopupSettingsView";
import { PopupVideoRecordingActions } from "./PopupVideoRecordingActions";
import { usePopupState } from "./usePopupState";

type PopupView = "main" | "settings" | "about";
type VideoActionMessage =
  | StartVideoRecordingMessage
  | StartVideoRegionSelectionMessage
  | CancelVideoStartMessage
  | ControlVideoRecordingMessage;

export function Popup() {
  const {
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
  } = usePopupState();
  const [currentView, setCurrentView] = useState<PopupView>("main");
  const [timerMenu, setTimerMenu] = useState<CaptureMode | null>(null);
  const canceledVideoStartRequestIdsRef = useRef(new Set<string>());
  const fullPageAvailability = getCaptureModeAvailability(CaptureMode.FullPage, captureSupport);
  const [prevFullPageEnabled, setPrevFullPageEnabled] = useState(fullPageAvailability.enabled);
  const visibleAreaAvailability = getCaptureModeAvailability(CaptureMode.VisibleArea, captureSupport);

  // Exit the full-page timer menu when full-page capture becomes unsupported on the active tab.
  if (fullPageAvailability.enabled !== prevFullPageEnabled) {
    setPrevFullPageEnabled(fullPageAvailability.enabled);
    if (timerMenu === CaptureMode.FullPage && !fullPageAvailability.enabled) {
      setTimerMenu(null);
    }
  }

  const handleCapture = (mode: CaptureMode, delaySeconds = 0) => {
    setCaptureFeedbackState(null);
    chrome.runtime.sendMessage({ type: MessageType.START_CAPTURE, mode, delay: delaySeconds });
    setTimeout(() => window.close(), 50);
  };

  const requestVideoAction = async (message: VideoActionMessage) => {
    const response = await chrome.runtime.sendMessage(message) as VideoRecordingActionResponse | undefined;
    if (!response?.ok) {
      throw new Error(response?.error || t("videoActionFailed"));
    }
  };

  const reportVideoActionError = (error: unknown) => {
    setCaptureFeedbackState({
      kind: "error",
      requestedMode: "video",
      resolvedMode: "video",
      message: error instanceof Error ? error.message : String(error),
      timestamp: Date.now(),
    });
  };

  const requestVideoStart = async (
    type: MessageType.START_VIDEO_RECORDING | MessageType.START_VIDEO_REGION_SELECTION,
    options: VideoRecordingOptions,
    requestId: string,
    closeForRegionSelector: boolean,
  ) => {
    setCaptureFeedbackState(null);
    try {
      const granted = await chrome.permissions.request({ permissions: ["offscreen", "tabCapture"] });
      if (canceledVideoStartRequestIdsRef.current.has(requestId)) return;
      if (!granted) throw new Error(t("videoPermissionDenied"));

      void updatePreferences({
        videoQuality: options.quality,
        videoIncludeAudio: options.includeAudio,
      }).catch(() => {});
      await requestVideoAction(
        type === MessageType.START_VIDEO_RECORDING
          ? { type: MessageType.START_VIDEO_RECORDING, requestId, options }
          : { type: MessageType.START_VIDEO_REGION_SELECTION, requestId, options },
      );
      if (canceledVideoStartRequestIdsRef.current.has(requestId)) {
        await requestVideoAction({ type: MessageType.CANCEL_VIDEO_START, requestId });
        return;
      }
      if (closeForRegionSelector) {
        // The selector lives on the active tab. Closing this transient popup is
        // the explicit handoff that makes the page overlay immediately usable.
        window.close();
      }
    } catch (error) {
      if (!canceledVideoStartRequestIdsRef.current.has(requestId)) {
        reportVideoActionError(error);
      }
      throw error;
    } finally {
      canceledVideoStartRequestIdsRef.current.delete(requestId);
    }
  };

  const handleStartVideoRecording = (options: VideoRecordingOptions, requestId: string) =>
    requestVideoStart(MessageType.START_VIDEO_RECORDING, options, requestId, false);

  const handleStartVideoRegionSelection = (options: VideoRecordingOptions, requestId: string) =>
    requestVideoStart(MessageType.START_VIDEO_REGION_SELECTION, options, requestId, true);

  const handleCancelVideoStart = async (requestId: string) => {
    canceledVideoStartRequestIdsRef.current.add(requestId);
    try {
      await requestVideoAction({ type: MessageType.CANCEL_VIDEO_START, requestId });
    } catch (error) {
      reportVideoActionError(error);
      throw error;
    }
  };

  const handleVideoRecordingControl = async (
    recordingId: string,
    action: "pause" | "resume" | "stop",
    cancelStarting?: boolean,
  ) => {
    try {
      await requestVideoAction({
        type: MessageType.CONTROL_VIDEO_RECORDING,
        recordingId,
        action,
        ...(cancelStarting ? { cancelStarting: true } : {}),
      });
    } catch (error) {
      setCaptureFeedbackState({
        kind: "error",
        requestedMode: "video",
        resolvedMode: "video",
        message: error instanceof Error ? error.message : String(error),
        timestamp: Date.now(),
      });
      throw error;
    }
  };

  const openHistoryItem = (id: string) => {
    chrome.tabs.create({ url: getEditorUrl(undefined, id) });
    window.close();
  };

  const openVideoRecording = (id: string) => {
    const videoUrl = new URL(chrome.runtime.getURL("src/video-editor/index.html"));
    videoUrl.searchParams.set("recordingId", id);
    chrome.tabs.create({ url: videoUrl.toString() });
    window.close();
  };

  const openView = (view: PopupView) => {
    setCurrentView(view);
    setTimerMenu(null);
    setShowAllHistory(false);
  };

  return (
    <div className="popup">
      {currentView === "settings" && isSettingsHydrated && settings ? (
        <PopupSettingsView
          settings={settings}
          historyCount={history.length}
          draftCount={Object.keys(draftSummaries).length}
          preferenceSaveStatus={preferenceSaveStatus}
          onBack={() => openView("main")}
          onUpdatePreferences={updatePreferences}
          onRetryPreferences={retryLastPreferenceSave}
          onClearHistory={handleClearHistory}
        />
      ) : currentView === "about" ? (
        <AboutView onBack={() => openView("main")} />
      ) : (
        <>
          <PopupHeader
            theme={theme}
            onAboutOpen={() => openView("about")}
            onSettingsOpen={() => openView("settings")}
            onThemeToggle={() => void toggleTheme().catch(() => {})}
          />
          {settings && videoSession && (
            <PopupVideoRecordingActions
              initialOptions={{ quality: settings.videoQuality, includeAudio: settings.videoIncludeAudio }}
              session={videoSession}
              onStart={handleStartVideoRecording}
              onStartRegion={handleStartVideoRegionSelection}
              onCancelStart={handleCancelVideoStart}
              onControl={handleVideoRecordingControl}
            />
          )}
          {settings?.showFocusedCaptureInfo === true && (
            <PopupHero
              latestDraftItem={latestDraftItem}
              onOpenHistoryItem={openHistoryItem}
              onDismiss={() => void updatePreferences({ showFocusedCaptureInfo: false }).catch(() => {})}
            />
          )}
          <PopupFeedbackList captureFeedback={captureFeedback} />
          {preferenceSaveStatus !== "idle" && (
            <div
              className={`popup-settings-save-status ${preferenceSaveStatus}`}
              role={preferenceSaveStatus === "error" ? "alert" : "status"}
              aria-live={preferenceSaveStatus === "error" ? "assertive" : "polite"}
            >
              <span>
                {preferenceSaveStatus === "saving"
                  ? t("savingPreferences")
                  : t("preferenceSaveFailed")}
              </span>
              {preferenceSaveStatus === "error" && (
                <button
                  type="button"
                  className="popup-settings-retry"
                  onClick={() => void retryLastPreferenceSave().catch(() => {})}
                >
                  {t("retry")}
                </button>
              )}
            </div>
          )}
          <PopupCaptureActions
            fullPageAvailability={fullPageAvailability}
            timerMenu={timerMenu}
            visibleAreaAvailability={visibleAreaAvailability}
            onCapture={handleCapture}
            onTimerMenuChange={setTimerMenu}
          />
          {settings && !videoSession && (
            <PopupVideoRecordingActions
              initialOptions={{ quality: settings.videoQuality, includeAudio: settings.videoIncludeAudio }}
              session={videoSession}
              onStart={handleStartVideoRecording}
              onStartRegion={handleStartVideoRegionSelection}
              onCancelStart={handleCancelVideoStart}
              onControl={handleVideoRecordingControl}
            />
          )}

          <PopupRecentVideos
            recordings={videoRecordings}
            onOpenRecording={openVideoRecording}
          />

          {settings?.showRecentCaptures !== false && (
            <PopupRecentCaptures
              history={history}
              visibleHistory={visibleHistory}
              draftSummaries={draftSummaries}
              hasHiddenHistory={hasHiddenHistory}
              showAllHistory={showAllHistory}
              onToggleShowAll={() => setShowAllHistory((current) => !current)}
              onOpenHistoryItem={openHistoryItem}
              onDeleteHistoryEntry={handleDeleteHistoryEntry}
            />
          )}

          <div className="popup-footer">
            <span className="popup-kbd">Ctrl/Cmd+Shift+S</span>
            <span className="popup-footer-copy">{t("fullPageShortcutCopy")}</span>
          </div>
        </>
      )}
    </div>
  );
}
