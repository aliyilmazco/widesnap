import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/shared/i18n";
import { formatRecordingDuration, VIDEO_MAX_DURATION_MS } from "@/shared/videoCapture";
import type { VideoRecordingOptions, VideoRecordingStatus } from "@/shared/types";
import type { VideoRecordingSession } from "@/shared/videoSession";

interface PopupVideoRecordingActionsProps {
  initialOptions: VideoRecordingOptions;
  session: VideoRecordingSession | null;
  onStart: (options: VideoRecordingOptions, requestId: string) => Promise<void>;
  onStartRegion: (options: VideoRecordingOptions, requestId: string) => Promise<void>;
  onCancelStart: (requestId: string) => Promise<void>;
  onControl: (
    recordingId: string,
    action: "pause" | "resume" | "stop",
    cancelStarting?: boolean,
  ) => Promise<void>;
}

const DISCLOSURE_FOCUSABLE_SELECTOR = "button:not([disabled])";

export function PopupVideoRecordingActions({
  initialOptions,
  session,
  onStart,
  onStartRegion,
  onCancelStart,
  onControl,
}: PopupVideoRecordingActionsProps) {
  const [startMode, setStartMode] = useState<"tab" | "region" | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [isControlling, setIsControlling] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const tabStartButtonRef = useRef<HTMLButtonElement>(null);
  const regionStartButtonRef = useRef<HTMLButtonElement>(null);
  const activeStartRequestIdRef = useRef<string | null>(null);
  const closeDisclosureRef = useRef<() => void>(() => {});

  const closeDisclosure = useCallback(() => {
    const requestId = activeStartRequestIdRef.current;
    if (!requestId) {
      setStartMode(null);
      return;
    }
    if (isCanceling) return;

    setIsCanceling(true);
    void onCancelStart(requestId)
      .then(() => {
        if (activeStartRequestIdRef.current === requestId) {
          activeStartRequestIdRef.current = null;
        }
        setIsStarting(false);
        setIsCanceling(false);
        setStartMode(null);
      })
      .catch(() => {
        setIsCanceling(false);
      });
  }, [isCanceling, onCancelStart]);

  useEffect(() => {
    closeDisclosureRef.current = closeDisclosure;
  }, [closeDisclosure]);

  useEffect(() => {
    if (!startMode) return;
    const returnFocusRef = startMode === "region" ? regionStartButtonRef : tabStartButtonRef;
    queueMicrotask(() => {
      const dialog = dialogRef.current;
      (dialog?.querySelector<HTMLElement>(DISCLOSURE_FOCUSABLE_SELECTOR) ?? dialog)?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeDisclosureRef.current();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      queueMicrotask(() => returnFocusRef.current?.focus());
    };
  }, [startMode]);

  useEffect(() => {
    if (!session) return;
    const updateElapsed = () => {
      setElapsed(Math.max(0, Date.now() - session.startedAt));
    };
    const initialUpdate = window.setTimeout(updateElapsed, 0);
    const timer = window.setInterval(updateElapsed, 1_000);
    return () => {
      window.clearTimeout(initialUpdate);
      window.clearInterval(timer);
    };
  }, [session]);

  if (session) {
    const cappedElapsed = Math.min(VIDEO_MAX_DURATION_MS, elapsed);
    const isStartingSession = session.status === "starting";
    const isFinalizing = session.status === "finalizing";
    const source = session.region ? t("videoRecordingSelectedArea") : t("videoRecordingTab");
    const control = async (action: "pause" | "resume" | "stop") => {
      setIsControlling(true);
      try {
        if (isStartingSession && action === "stop") {
          await onControl(session.id, action, true);
        } else {
          await onControl(session.id, action);
        }
      } finally {
        setIsControlling(false);
      }
    };
    return (
      <section
        className={`popup-video-recording is-${session.status}`}
        aria-label={t("videoRecording")}
        data-video-status={session.status}
      >
        <div className="popup-video-recording-header">
          <span className="popup-video-recording-dot" aria-hidden="true" />
          <div>
            <div className="popup-video-recording-label">{t("videoRecording")}</div>
            <div className="popup-video-recording-status" role="status" aria-live="polite">
              {getStatusText(session.status)} · {formatRecordingDuration(cappedElapsed)}
            </div>
          </div>
          <span className="popup-video-recording-source">{source}</span>
        </div>
        {isStartingSession && <p className="popup-video-recording-hint">{t("videoStartingHint")}</p>}
        {isFinalizing && <p className="popup-video-recording-hint">{t("videoFinalizingHint")}</p>}
        <div className="popup-video-control-row">
          {!isStartingSession && !isFinalizing && (
            <button
              className="popup-video-control"
              type="button"
              disabled={isControlling}
              onClick={() => void control(session.status === "paused" ? "resume" : "pause")}
            >
              {session.status === "paused" ? t("videoResume") : t("videoPause")}
            </button>
          )}
          <button
            className="popup-video-control danger"
            type="button"
            disabled={isFinalizing || isControlling}
            onClick={() => void control("stop")}
          >
            {t("videoStop")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="popup-video-capture" aria-label={t("videoCapture")}>
      {startMode ? (
        <div
          ref={dialogRef}
          className="popup-video-disclosure"
          role="dialog"
          aria-label={startMode === "region" ? t("videoRegionDisclosureTitle") : t("videoRecordingDisclosureTitle")}
          tabIndex={-1}
        >
          <p>{startMode === "region" ? t("videoRegionDisclosure") : t("videoRecordingDisclosure")}</p>
          <div className="popup-video-control-row">
            <button
              className="popup-video-control"
              type="button"
              disabled={isCanceling}
              onClick={closeDisclosure}
            >
              {t("cancel")}
            </button>
            <button
              className="popup-video-control primary"
              type="button"
              disabled={isStarting || isCanceling}
              onClick={() => {
                const requestId = crypto.randomUUID();
                activeStartRequestIdRef.current = requestId;
                setIsStarting(true);
                void (startMode === "region"
                  ? onStartRegion(initialOptions, requestId)
                  : onStart(initialOptions, requestId))
                  .catch(() => {})
                  .finally(() => {
                    if (activeStartRequestIdRef.current === requestId) {
                      activeStartRequestIdRef.current = null;
                      setIsStarting(false);
                    }
                  });
              }}
            >
              {isStarting ? t("videoStarting") : startMode === "region" ? t("videoSelectArea") : t("videoRecordingContinue")}
            </button>
          </div>
        </div>
      ) : (
        <div className="popup-video-start-actions">
          <button
            ref={tabStartButtonRef}
            className="popup-video-start"
            type="button"
            onClick={() => setStartMode("tab")}
          >
            <span className="popup-video-start-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="6" width="12" height="12" rx="2" /><path d="m15 10 5-3v10l-5-3z" />
              </svg>
            </span>
            <span>{t("videoCapture")}</span>
          </button>
          <button
            ref={regionStartButtonRef}
            className="popup-video-start secondary"
            type="button"
            onClick={() => setStartMode("region")}
          >
            <span className="popup-video-start-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
                <circle cx="12" cy="12" r="2.4" />
              </svg>
            </span>
            <span>{t("videoRecordSelectedArea")}</span>
          </button>
        </div>
      )}
    </section>
  );
}

function getStatusText(status: VideoRecordingStatus): string {
  switch (status) {
    case "paused": return t("videoPaused");
    case "finalizing": return t("videoFinalizing");
    case "starting": return t("videoStarting");
    case "recording": return t("videoRecordingLive");
    default: return t("videoRecordingLive");
  }
}
