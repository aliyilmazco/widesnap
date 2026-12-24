import { CaptureMode } from "@/shared/types";
import type { CaptureModeAvailability } from "@/shared/captureSupport";
import { t } from "@/shared/i18n";
import { TimerIcon } from "./PopupIcons";

interface PopupCaptureActionsProps {
  fullPageAvailability: CaptureModeAvailability;
  timerMenu: CaptureMode | null;
  visibleAreaAvailability: CaptureModeAvailability;
  onCapture: (mode: CaptureMode, delaySeconds?: number) => void;
  onTimerMenuChange: (mode: CaptureMode | null) => void;
}

const FULL_PAGE_DELAY_MENU_ID = "popup-full-page-delay-menu";

export function PopupCaptureActions({
  fullPageAvailability,
  timerMenu,
  visibleAreaAvailability,
  onCapture,
  onTimerMenuChange,
}: PopupCaptureActionsProps) {
  return (
    <>
      <div className="popup-btn-row">
        <button
          className="popup-btn-primary"
          onClick={() => onCapture(CaptureMode.FullPage)}
          disabled={!fullPageAvailability.enabled}
          title={fullPageAvailability.reason}
        >
          <div className="popup-btn-primary-icon">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v18" /><polyline points="8 6 12 3 16 6" /><polyline points="8 18 12 21 16 18" />
            </svg>
          </div>
          <div>
            <div className="popup-btn-primary-label">{t("captureFullPage")}</div>
            <div className="popup-btn-primary-desc">{t("captureFullPageDesc")}</div>
          </div>
        </button>
        <button
          className="popup-timer-btn primary"
          onClick={() => onTimerMenuChange(timerMenu === CaptureMode.FullPage ? null : CaptureMode.FullPage)}
          aria-label={t("delayedCapture")}
          aria-expanded={timerMenu === CaptureMode.FullPage}
          aria-controls={timerMenu === CaptureMode.FullPage ? FULL_PAGE_DELAY_MENU_ID : undefined}
          title={t("delayedCapture")}
          disabled={!fullPageAvailability.enabled}
        >
          <TimerIcon />
        </button>
      </div>
      {timerMenu === CaptureMode.FullPage && (
        <div
          id={FULL_PAGE_DELAY_MENU_ID}
          className="popup-timer-menu"
          role="group"
          aria-label={t("delayedCapture")}
        >
          {[3, 5, 10].map((seconds) => (
            <button key={seconds} className="popup-timer-option" onClick={() => onCapture(CaptureMode.FullPage, seconds)}>
              {t("delaySeconds", String(seconds))}
            </button>
          ))}
        </div>
      )}

      <div className="popup-grid">
        <button
          className="popup-btn-secondary"
          onClick={() => onCapture(CaptureMode.VisibleArea)}
          disabled={!visibleAreaAvailability.enabled}
          title={visibleAreaAvailability.reason}
        >
          <div className="popup-btn-secondary-icon">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />
            </svg>
          </div>
          <span className="popup-btn-secondary-copy">
            <span className="popup-btn-secondary-label">{t("captureVisibleArea")}</span>
            <span className="popup-btn-secondary-desc">{t("captureVisibleAreaDesc")}</span>
          </span>
        </button>
      </div>
    </>
  );
}
