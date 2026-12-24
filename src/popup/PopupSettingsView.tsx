import { useRef, useState } from "react";
import { type ExportPresentation, type UserSettings } from "@/shared/storage";
import { ExportFormat, type VideoQuality } from "@/shared/types";
import { t } from "@/shared/i18n";
import { formatPresentation } from "./popupFormatting";
import { ChevronLeftIcon } from "./PopupIcons";
import type { PreferenceSaveStatus } from "./usePopupState";
import { PopupConfirmDialog } from "./PopupConfirmDialog";

interface PopupSettingsViewProps {
  settings: UserSettings;
  historyCount: number;
  draftCount: number;
  preferenceSaveStatus: PreferenceSaveStatus;
  onBack: () => void;
  onUpdatePreferences: (patch: Partial<UserSettings>) => Promise<void>;
  onRetryPreferences: () => Promise<void>;
  onClearHistory: () => Promise<void>;
}

export function PopupSettingsView({
  settings,
  historyCount,
  draftCount,
  preferenceSaveStatus,
  onBack,
  onUpdatePreferences,
  onRetryPreferences,
  onClearHistory,
}: PopupSettingsViewProps) {
  const [scrollDelay, setScrollDelay] = useState(settings.scrollDelay);
  const [exportPadding, setExportPadding] = useState(settings.exportPadding);
  const committedScrollDelayRef = useRef(settings.scrollDelay);
  const committedExportPaddingRef = useRef(settings.exportPadding);
  const settingsShellRef = useRef<HTMLDivElement>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [clearHistoryError, setClearHistoryError] = useState<string | null>(null);

  const commitScrollDelay = () => {
    if (committedScrollDelayRef.current === scrollDelay) return;
    committedScrollDelayRef.current = scrollDelay;
    void onUpdatePreferences({ scrollDelay }).catch(() => {});
  };
  const commitExportPadding = () => {
    if (committedExportPaddingRef.current === exportPadding) return;
    committedExportPaddingRef.current = exportPadding;
    void onUpdatePreferences({ exportPadding }).catch(() => {});
  };

  const handleConfirmClear = async () => {
    setIsClearingHistory(true);
    setClearHistoryError(null);
    try {
      await onClearHistory();
      setShowClearConfirm(false);
    } catch {
      setClearHistoryError(t("clearRecentFailed"));
    } finally {
      setIsClearingHistory(false);
    }
  };

  return (
    <>
      <div
        ref={settingsShellRef}
        className="popup-settings-shell"
        inert={showClearConfirm ? true : undefined}
        tabIndex={-1}
      >
        <div className="popup-settings-page-header">
        <button
          className="popup-settings-back"
          onClick={onBack}
          aria-label={t("backToMain")}
        >
          <ChevronLeftIcon />
          <span>{t("backToMain")}</span>
        </button>
        </div>
        <div className="popup-settings-panel">
        <div className="popup-settings-head">
          <div>
            <h1 className="popup-settings-title">{t("preferences")}</h1>
            <div className="popup-settings-copy">{t("popupSettingsCopy")}</div>
          </div>
        </div>

        <div className="popup-settings-block">
          <div className="popup-settings-label">{t("defaultExport")}</div>
          <div className="popup-choice-row">
            {Object.values(ExportFormat).map((format) => (
              <button
                key={format}
                className={`popup-choice-chip ${settings.defaultFormat === format ? "selected" : ""}`}
                aria-pressed={settings.defaultFormat === format}
                onClick={() => void onUpdatePreferences({ defaultFormat: format }).catch(() => {})}
              >
                {format.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="popup-settings-block">
          <div className="popup-settings-label">{t("presentation")}</div>
          <div className="popup-choice-row">
            {(["raw", "studio", "paper", "spotlight"] as ExportPresentation[]).map((presentation) => (
              <button
                key={presentation}
                className={`popup-choice-chip ${settings.exportPresentation === presentation ? "selected" : ""}`}
                aria-pressed={settings.exportPresentation === presentation}
                onClick={() => void onUpdatePreferences({ exportPresentation: presentation }).catch(() => {})}
              >
                {formatPresentation(presentation)}
              </button>
            ))}
          </div>
        </div>

        <div className="popup-settings-block">
          <div className="popup-settings-label">{t("videoCapture")}</div>
          <div className="popup-settings-block-copy">{t("videoCaptureDesc")}</div>
          <div className="popup-settings-sublabel">{t("videoQuality")}</div>
          <div className="popup-choice-row popup-video-quality-choices">
            {(["480p", "720p", "1080p"] as VideoQuality[]).map((quality) => {
              const label = quality === "480p"
                ? t("videoQuality480")
                : quality === "720p"
                  ? t("videoQuality720")
                  : t("videoQuality1080");
              return (
                <button
                  key={quality}
                  type="button"
                  className={`popup-choice-chip ${settings.videoQuality === quality ? "selected" : ""}`}
                  aria-pressed={settings.videoQuality === quality}
                  onClick={() => void onUpdatePreferences({ videoQuality: quality }).catch(() => {})}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="popup-settings-switch-row popup-video-audio-setting">
            <span className="popup-settings-label">{t("videoIncludeAudio")}</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.videoIncludeAudio}
              aria-label={t("videoIncludeAudio")}
              className={`popup-switch ${settings.videoIncludeAudio ? "on" : ""}`}
              onClick={() => void onUpdatePreferences({
                videoIncludeAudio: !settings.videoIncludeAudio,
              }).catch(() => {})}
            >
              <span className="popup-switch-thumb" />
            </button>
          </div>
        </div>

        <div className="popup-settings-block">
          <div className="popup-settings-inline">
            <span className="popup-settings-label">{t("captureSettle")}</span>
            <span className="popup-settings-value">{scrollDelay}ms</span>
          </div>
          <input
            type="range"
            className="popup-settings-range"
            min="60"
            max="500"
            step="20"
            value={scrollDelay}
            aria-label={t("captureSettle")}
            aria-valuetext={`${scrollDelay}ms`}
            onChange={(event) => setScrollDelay(Number(event.target.value))}
            onPointerUp={commitScrollDelay}
            onPointerCancel={commitScrollDelay}
            onKeyUp={commitScrollDelay}
            onBlur={commitScrollDelay}
          />
        </div>

        <div className="popup-settings-block">
          <div className="popup-settings-inline">
            <span className="popup-settings-label">{t("exportPadding")}</span>
            <span className="popup-settings-value">{exportPadding}px</span>
          </div>
          <input
            type="range"
            className="popup-settings-range"
            min="0"
            max="160"
            step="4"
            value={exportPadding}
            aria-label={t("exportPadding")}
            aria-valuetext={`${exportPadding}px`}
            onChange={(event) => setExportPadding(Number(event.target.value))}
            onPointerUp={commitExportPadding}
            onPointerCancel={commitExportPadding}
            onKeyUp={commitExportPadding}
            onBlur={commitExportPadding}
          />
        </div>

        <div className="popup-settings-block">
          <div className="popup-settings-switch-row">
            <span className="popup-settings-label">{t("showRecentCaptures")}</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.showRecentCaptures}
              aria-label={t("showRecentCaptures")}
              className={`popup-switch ${settings.showRecentCaptures ? "on" : ""}`}
              onClick={() => void onUpdatePreferences({
                showRecentCaptures: !settings.showRecentCaptures,
              }).catch(() => {})}
            >
              <span className="popup-switch-thumb" />
            </button>
          </div>
        </div>

        <button
          className="popup-danger-btn"
          disabled={historyCount === 0 && draftCount === 0}
          onClick={() => {
            setClearHistoryError(null);
            setShowClearConfirm(true);
          }}
        >
          {t("clearRecentCaptures")}
        </button>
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
                onClick={() => void onRetryPreferences().catch(() => {})}
              >
                {t("retry")}
              </button>
            )}
          </div>
        )}
        </div>
        <div className="popup-footer">
          <span className="popup-footer-copy">{t("changesSavedAutomatically")}</span>
        </div>
      </div>
      <PopupConfirmDialog
        isOpen={showClearConfirm}
        title={t("clearRecentConfirmTitle")}
        description={t("clearRecentConfirmDescription", [
          String(historyCount),
          String(draftCount),
        ])}
        confirmLabel={t("clearRecentConfirmAction")}
        busyLabel={t("clearingRecentCaptures")}
        isBusy={isClearingHistory}
        errorMessage={clearHistoryError}
        fallbackReturnFocusRef={settingsShellRef}
        onClose={() => {
          if (isClearingHistory) return;
          setClearHistoryError(null);
          setShowClearConfirm(false);
        }}
        onConfirm={() => void handleConfirmClear()}
      />
    </>
  );
}
