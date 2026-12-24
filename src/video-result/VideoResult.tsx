import { useEffect, useRef, useState } from "react";
import brandMark from "@/assets/widesnap-mark.svg?no-inline";
import { downloadBlob } from "@/editor/exportDownload";
import { useEditorTheme } from "@/editor/hooks/useEditorTheme";
import { t, formatUiDateTime } from "@/shared/i18n";
import { getVideoFilename } from "@/shared/videoCapture";
import { deleteVideoRecording, getVideoRecording, type VideoRecordingResult } from "@/shared/videoStorage";
import { resolveFiniteVideoDuration } from "@/video-editor/videoDuration";
import { VideoResultDialog } from "./VideoResultDialog";

export function VideoResult() {
  const { theme, themeSaveStatus, toggleTheme, retryThemeSave } = useEditorTheme();
  const [result, setResult] = useState<VideoRecordingResult | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [dialog, setDialog] = useState<"delete" | "download-complete" | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [resolvedDuration, setResolvedDuration] = useState<number | null>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const downloadButtonRef = useRef<HTMLButtonElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const recordingId = new URLSearchParams(window.location.search).get("recordingId");

  useEffect(() => {
    if (!recordingId) return;
    void getVideoRecording(recordingId)
      .then((recording) => {
        if (!recording) setFatalError(t("videoUnavailable"));
        else setResult(recording);
      })
      .catch(() => setFatalError(t("videoUnavailable")));
  }, [recordingId]);

  useEffect(() => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const publishUrl = window.setTimeout(() => setVideoUrl(url), 0);
    return () => {
      window.clearTimeout(publishUrl);
      URL.revokeObjectURL(url);
    };
  }, [result]);

  const handleDownload = async () => {
    if (!result) return;
    setIsDownloading(true);
    setActionError(null);
    try {
      const outcome = await downloadBlob(result.blob, getVideoFilename(result.createdAt), { saveAs: false });
      if (outcome.state === "complete") {
        setDialog("download-complete");
      } else if (outcome.state === "interrupted") {
        setActionError(t("videoDownloadInterrupted"));
      } else {
        setActionError(t("videoDownloadUnverified"));
      }
    } catch (downloadError) {
      setActionError(downloadError instanceof Error ? downloadError.message : t("videoDownloadFailed"));
    } finally {
      setIsDownloading(false);
    }
  };

  const deleteResult = async () => {
    if (!result) return;
    setIsDeleting(true);
    setActionError(null);
    try {
      await deleteVideoRecording(result.id);
      setDialog(null);
      setResult(null);
      setFatalError(t("videoUnavailable"));
    } catch {
      setActionError(t("videoDeleteFailed"));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEdit = () => {
    if (!result) return;
    const editorUrl = new URL(chrome.runtime.getURL("src/video-editor/index.html"));
    editorUrl.searchParams.set("recordingId", result.id);
    void chrome.tabs.create({ url: editorUrl.toString() });
  };

  if (!recordingId || fatalError) return <main className="video-result-shell"><div className="video-result-card" role="alert">{fatalError ?? t("videoUnavailable")}</div></main>;
  if (!result || !videoUrl) return <main className="video-result-shell"><div className="video-result-card" role="status">{t("videoLoading")}</div></main>;

  const fallbackDuration = Math.max(0, (result.completedAt - result.createdAt) / 1000);
  const displayDuration = resolvedDuration ?? fallbackDuration;

  return (
    <main className="video-result-shell">
      <section
        className="video-result-card"
        aria-labelledby="video-result-title"
        inert={dialog !== null ? true : undefined}
      >
        <header className="video-result-header">
          <div>
            <p className="video-result-brand">
              <img src={brandMark} alt="" aria-hidden="true" width="28" height="28" />
              <span translate="no">WideSnap</span>
            </p>
            <h1 id="video-result-title">{t("videoResultTitle")}</h1>
            <p className="video-result-intro">{t("videoResultIntro")}</p>
          </div>
          <div className="video-result-meta">
            <button
              type="button"
              className="video-result-theme"
              onClick={() => void toggleTheme()}
              title={theme === "dark" ? t("lightMode") : t("darkMode")}
              aria-label={theme === "dark" ? t("switchToLightTheme") : t("switchToDarkTheme")}
            >
              <ThemeIcon theme={theme} />
            </button>
            {themeSaveStatus === "saving" && (
              <span className="sr-only" role="status" aria-live="polite">
                {t("savingPreferences")}
              </span>
            )}
            {themeSaveStatus === "error" && (
              <>
                <span className="sr-only" role="alert">{t("preferenceSaveFailed")}</span>
                <button
                  type="button"
                  className="video-result-theme-retry"
                  onClick={() => void retryThemeSave()}
                  title={t("preferenceSaveFailed")}
                >
                  {t("retry")}
                </button>
              </>
            )}
            <span className="video-result-badge">{result.options.quality}</span>
            {displayDuration > 0 && (
              <span className="video-result-badge duration">{formatDuration(displayDuration)}</span>
            )}
            <span className="video-result-badge date">
              {formatUiDateTime(result.createdAt, { dateStyle: "short", timeStyle: "short" })}
            </span>
          </div>
        </header>

        {actionError && <div className="video-result-action-error" role="alert">{actionError}</div>}

        <div className="video-result-stage">
          <video
            ref={videoRef}
            className="video-result-player"
            controls
            src={videoUrl}
            onError={() => {
              // The stored blob is still intact and downloadable, so surface the
              // playback failure inline instead of tearing down the page and its
              // download/delete controls.
              setActionError(t("videoPreviewFailed"));
            }}
            onLoadedMetadata={(event) => {
              const video = event.currentTarget;
              if (Number.isFinite(video.duration) && video.duration > 0) {
                setResolvedDuration(video.duration);
                return;
              }
              // A missing or indefinite duration is metadata-only: the video still
              // plays and stays downloadable, so leave the badge hidden instead of
              // tearing down the page and its download control.
              void resolveFiniteVideoDuration(video)
                .then((duration) => setResolvedDuration(duration))
                .catch(() => {});
            }}
          />
        </div>

        <div className="video-result-actions">
          <button type="button" className="video-result-edit" onClick={handleEdit}>{t("videoEdit")}</button>
          <button ref={downloadButtonRef} type="button" className="video-result-download" disabled={isDownloading} onClick={() => void handleDownload()}>
            {isDownloading ? t("videoDownloading") : t("download")}
          </button>
          <button ref={deleteButtonRef} type="button" className="video-result-delete" onClick={() => setDialog("delete")}>{t("videoDelete")}</button>
        </div>
      </section>
      <VideoResultDialog
        isOpen={dialog === "download-complete"}
        title={t("videoDownloadCompleteTitle")}
        description={t("videoDownloadCompleteDescription")}
        primaryLabel={t("videoDeleteLocalCopy")}
        primaryTone="danger"
        secondaryLabel={t("videoKeepFor24Hours")}
        busyLabel={t("videoDeleting")}
        isBusy={isDeleting}
        errorMessage={dialog === "download-complete" ? actionError : null}
        returnFocusRef={downloadButtonRef}
        onSecondary={() => {
          if (!isDeleting) setDialog(null);
        }}
        onPrimary={() => void deleteResult()}
      />
      <VideoResultDialog
        isOpen={dialog === "delete"}
        title={t("videoDeleteConfirmTitle")}
        description={t("videoDeleteConfirmDescription")}
        primaryLabel={t("videoDeletePermanently")}
        primaryTone="danger"
        secondaryLabel={t("cancel")}
        busyLabel={t("videoDeleting")}
        isBusy={isDeleting}
        errorMessage={dialog === "delete" ? actionError : null}
        returnFocusRef={deleteButtonRef}
        onSecondary={() => {
          if (!isDeleting) setDialog(null);
        }}
        onPrimary={() => void deleteResult()}
      />
    </main>
  );
}

function ThemeIcon({ theme }: { theme: "dark" | "light" }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {theme === "dark" ? (
        <path d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.36-6.36-1.42 1.42M7.06 16.94l-1.42 1.42m12.72 0-1.42-1.42M7.06 7.06 5.64 5.64M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" />
      ) : (
        <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z" />
      )}
    </svg>
  );
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}
