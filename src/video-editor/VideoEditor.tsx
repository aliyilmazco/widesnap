import { type CSSProperties, type KeyboardEvent, useEffect, useRef, useState } from "react";
import brandMark from "@/assets/widesnap-mark.svg?no-inline";
import { downloadBlob } from "@/editor/exportDownload";
import { useEditorTheme } from "@/editor/hooks/useEditorTheme";
import { t } from "@/shared/i18n";
import { getVideoFilename } from "@/shared/videoCapture";
import {
  deleteVideoRecording,
  getVideoRecording,
  type VideoRecordingResult,
} from "@/shared/videoStorage";
import { VideoResultDialog } from "@/video-result/VideoResultDialog";
import {
  clampTrimRange,
  getEditedGifFilename,
  getEditedVideoFilename,
  isGifExportRangeWithinBudget,
  renderTrimmedGif,
  renderTrimmedVideo,
  VIDEO_MIN_TRIM_DURATION_SECONDS,
  VIDEO_TRIM_STEP_SECONDS,
  type VideoTrimRange,
} from "./videoRender";
import { resolveFiniteVideoDuration } from "./videoDuration";

export function VideoEditor() {
  const { theme, themeSaveStatus, toggleTheme, retryThemeSave } = useEditorTheme();
  const recordingId = new URLSearchParams(window.location.search).get("recordingId");
  const videoRef = useRef<HTMLVideoElement>(null);
  const durationAbortRef = useRef<AbortController | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const suppressTrimBlurCommitRef = useRef(false);
  const originalDownloadButtonRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const [recording, setRecording] = useState<VideoRecordingResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loopPlayback, setLoopPlayback] = useState(false);
  const [trim, setTrim] = useState<VideoTrimRange>({ start: 0, end: 0 });
  const [trimStartDraft, setTrimStartDraft] = useState("0");
  const [trimEndDraft, setTrimEndDraft] = useState("0");
  const [includeAudio, setIncludeAudio] = useState(true);
  const [volume, setVolume] = useState(1);
  const [renderProgress, setRenderProgress] = useState<number | null>(null);
  const [isDownloadingOriginal, setIsDownloadingOriginal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [dialog, setDialog] = useState<"delete" | "download-complete" | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    if (!recordingId) return;
    void getVideoRecording(recordingId)
      .then((result) => {
        if (!result) setLoadError(t("videoUnavailable"));
        else {
          setRecording(result);
          setIncludeAudio(result.options.includeAudio);
        }
      })
      .catch(() => setLoadError(t("videoUnavailable")));
  }, [recordingId]);

  useEffect(() => {
    if (!recording) return;
    const url = URL.createObjectURL(recording.blob);
    const publish = window.setTimeout(() => setPreviewUrl(url), 0);
    return () => {
      window.clearTimeout(publish);
      URL.revokeObjectURL(url);
    };
  }, [recording]);

  useEffect(() => () => {
    durationAbortRef.current?.abort();
    renderAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    // Keep the numeric fields in sync after sliders or metadata adjust the trim.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTrimStartDraft(formatTrimDraft(trim.start));
    setTrimEndDraft(formatTrimDraft(trim.end));
  }, [trim]);

  const updateTrim = (next: Partial<VideoTrimRange>) => {
    setTrim((current) => clampTrimRange({ ...current, ...next }, duration));
  };

  const commitTrimStart = () => {
    const next = Number(trimStartDraft);
    if (!trimStartDraft.trim() || !Number.isFinite(next)) {
      setTrimStartDraft(formatTrimDraft(trim.start));
      return;
    }
    updateTrim({ start: next });
  };

  const commitTrimEnd = () => {
    const next = Number(trimEndDraft);
    if (!trimEndDraft.trim() || !Number.isFinite(next)) {
      setTrimEndDraft(formatTrimDraft(trim.end));
      return;
    }
    updateTrim({ end: next });
  };

  const setStartToPlayhead = () => {
    updateTrim({ start: Number(playbackTime.toFixed(1)) });
  };

  const setEndToPlayhead = () => {
    updateTrim({ end: Number(playbackTime.toFixed(1)) });
  };

  const stepPlayhead = (delta: number) => {
    const video = videoRef.current;
    if (!video || duration <= 0) return;
    const next = Math.max(0, Math.min(duration, video.currentTime + delta));
    video.currentTime = next;
    setPlaybackTime(next);
  };

  const handlePlaybackRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const previewTrim = async () => {
    const video = videoRef.current;
    if (!video || duration <= 0) return;
    video.currentTime = trim.start;
    setPlaybackTime(trim.start);
    await video.play();
  };

  const handleDownload = async () => {
    if (!recording || renderProgress !== null) return;
    const controller = new AbortController();
    renderAbortRef.current = controller;
    setRenderError(null);
    setRenderProgress(0);
    try {
      const output = await renderTrimmedVideo({
        blob: recording.blob,
        start: trim.start,
        end: trim.end,
        includeAudio,
        playbackRate,
        volume,
        signal: controller.signal,
        onProgress: setRenderProgress,
      });
      if (controller.signal.aborted) {
        throw new DOMException("Video render was cancelled.", "AbortError");
      }
      const outcome = await downloadBlob(output, getEditedVideoFilename(recording.createdAt), { saveAs: false });

      if (outcome.state === "interrupted") {
        setRenderError(t("videoDownloadInterrupted"));
      } else if (outcome.state === "unverified") {
        setRenderError(t("videoDownloadUnverified"));
      }
      setRenderProgress(null);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setRenderError(t("videoRenderFailed"));
      }
      setRenderProgress(null);
    } finally {
      renderAbortRef.current = null;
    }
  };

  const handleDownloadGif = async () => {
    if (!recording || renderProgress !== null) return;
    const controller = new AbortController();
    renderAbortRef.current = controller;
    setRenderError(null);
    setRenderProgress(0);
    try {
      const output = await renderTrimmedGif({
        blob: recording.blob,
        start: trim.start,
        end: trim.end,
        signal: controller.signal,
        onProgress: setRenderProgress,
      });
      if (controller.signal.aborted) {
        throw new DOMException("GIF render was cancelled.", "AbortError");
      }
      const outcome = await downloadBlob(output, getEditedGifFilename(recording.createdAt), { saveAs: false });

      if (outcome.state === "interrupted") {
        setRenderError(t("videoDownloadInterrupted"));
      } else if (outcome.state === "unverified") {
        setRenderError(t("videoDownloadUnverified"));
      }
      setRenderProgress(null);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setRenderError(t("videoRenderFailed"));
      }
      setRenderProgress(null);
    } finally {
      renderAbortRef.current = null;
    }
  };

  const handleDownloadOriginal = async () => {
    if (!recording || isDownloadingOriginal || isDeleting || renderProgress !== null) return;
    setIsDownloadingOriginal(true);
    setRenderError(null);
    try {
      const outcome = await downloadBlob(
        recording.blob,
        getVideoFilename(recording.createdAt),
        { saveAs: false },
      );
      if (outcome.state === "complete") {
        setDialog("download-complete");
      } else if (outcome.state === "interrupted") {
        setRenderError(t("videoDownloadInterrupted"));
      } else {
        setRenderError(t("videoDownloadUnverified"));
      }
    } catch (error) {
      setRenderError(error instanceof Error ? error.message : t("videoDownloadFailed"));
    } finally {
      setIsDownloadingOriginal(false);
    }
  };

  const deleteOriginal = async () => {
    if (!recording || isDeleting) return;
    setIsDeleting(true);
    setRenderError(null);
    try {
      renderAbortRef.current?.abort();
      await deleteVideoRecording(recording.id);
      setDialog(null);
      setRecording(null);
      setLoadError(t("videoUnavailable"));
    } catch {
      setRenderError(t("videoDeleteFailed"));
    } finally {
      setIsDeleting(false);
    }
  };

  const resetEdits = () => {
    if (!recording || duration <= 0 || renderProgress !== null) return;
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = 0;
      video.playbackRate = 1;
      video.volume = 1;
    }
    setTrim({ start: 0, end: duration });
    setPlaybackTime(0);
    setPlaybackRate(1);
    setLoopPlayback(false);
    setIncludeAudio(recording.options.includeAudio);
    setVolume(1);
    setRenderError(null);
  };

  // Keyboard shortcut listener for mark in/out and step controls
  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (renderProgress !== null) return;
      if (e.key === "[") {
        e.preventDefault();
        setStartToPlayhead();
      } else if (e.key === "]") {
        e.preventDefault();
        setEndToPlayhead();
      } else if (e.key === "ArrowLeft" && e.altKey) {
        e.preventDefault();
        stepPlayhead(-0.1);
      } else if (e.key === "ArrowRight" && e.altKey) {
        e.preventDefault();
        stepPlayhead(0.1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  if (!recordingId || loadError) {
    return <main className="video-editor-shell"><div className="video-editor-card" role="alert">{loadError ?? t("videoUnavailable")}</div></main>;
  }
  if (!recording || !previewUrl) {
    return <main className="video-editor-shell"><div className="video-editor-card" role="status">{t("videoLoading")}</div></main>;
  }

  const maxStart = Math.max(0, duration - VIDEO_MIN_TRIM_DURATION_SECONDS);
  const renderPercent = renderProgress === null ? null : Math.round(renderProgress * 100);
  const timelineStyle = {
    "--trim-start-percent": `${getTimelinePercent(trim.start, duration)}%`,
    "--trim-end-percent": `${getTimelinePercent(trim.end, duration)}%`,
    "--playhead-percent": `${getTimelinePercent(playbackTime, duration)}%`,
    "--render-progress": `${renderPercent ?? 0}%`,
  } as CSSProperties;
  const isRendering = renderPercent !== null;
  const gifLimitExceeded = !isGifExportRangeWithinBudget(trim);

  return (
    <main className="video-editor-shell">
      <section
        className="video-editor-card"
        aria-labelledby="video-editor-title"
        inert={dialog !== null ? true : undefined}
      >
        <header className="video-editor-header">
          <div className="video-editor-heading">
            <p className="video-editor-brand">
              <img src={brandMark} alt="" aria-hidden="true" width="28" height="28" />
              <span translate="no">WideSnap</span>
            </p>
            <div>
              <h1 id="video-editor-title">{t("videoEditTitle")}</h1>
              <p className="video-editor-intro">{t("videoEditIntro")}</p>
            </div>
          </div>
          <div className="video-editor-meta" aria-label={`${t("storedLocally")}, ${recording.options.quality}`}>
            <button
              type="button"
              className="video-editor-theme"
              onClick={() => void toggleTheme()}
              title={theme === "dark" ? t("lightMode") : t("darkMode")}
              aria-label={theme === "dark" ? t("switchToLightTheme") : t("switchToDarkTheme")}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {theme === "dark" ? (
                  <path d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.36-6.36-1.42 1.42M7.06 16.94l-1.42 1.42m12.72 0-1.42-1.42M7.06 7.06 5.64 5.64M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" />
                ) : (
                  <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.5 8.5 0 1 0 20.5 15.2Z" />
                )}
              </svg>
            </button>
            {themeSaveStatus === "saving" && <span className="sr-only" role="status">{t("savingPreferences")}</span>}
            {themeSaveStatus === "error" && (
              <button type="button" className="video-editor-theme-retry" onClick={() => void retryThemeSave()} title={t("preferenceSaveFailed")}>
                {t("retry")}
              </button>
            )}
            <span className="video-editor-local"><span aria-hidden="true" />{t("storedLocally")}</span>
            <span className="video-editor-quality">{recording.options.quality}</span>
          </div>
        </header>

        <div className="video-editor-workspace">
        <div className="video-editor-stage">
          <video
            ref={videoRef}
            className="video-editor-player"
            controls
            src={previewUrl}
            muted={!includeAudio}
            onError={() => {
              durationAbortRef.current?.abort();
              durationAbortRef.current = null;
              renderAbortRef.current?.abort();
              // The stored blob is intact: surface the playback failure and let the
              // duration<=0 guards disable trim/render, but keep the original
              // download and delete controls reachable.
              setRenderError(t("videoPreviewFailed"));
            }}
            onLoadedMetadata={(event) => {
              const video = event.currentTarget;
              durationAbortRef.current?.abort();
              durationAbortRef.current = null;
              const publishDuration = (nextDuration: number) => {
                setDuration(nextDuration);
                setTrim({ start: 0, end: nextDuration });
                setPlaybackTime(0);
              };
              if (Number.isFinite(video.duration) && video.duration > 0) {
                publishDuration(video.duration);
                return;
              }
              const controller = new AbortController();
              durationAbortRef.current = controller;
              void resolveFiniteVideoDuration(video, controller.signal)
                .then((nextDuration) => {
                  if (durationAbortRef.current === controller) publishDuration(nextDuration);
                })
                .catch((error) => {
                  if (
                    durationAbortRef.current === controller
                    && !(error instanceof DOMException && error.name === "AbortError")
                  ) {
                    setRenderError(t("videoPreviewFailed"));
                  }
                })
                .finally(() => {
                  if (durationAbortRef.current === controller) {
                    durationAbortRef.current = null;
                  }
                });
            }}
            onTimeUpdate={(event) => {
              const video = event.currentTarget;
              if (trim.end > 0 && video.currentTime >= trim.end) {
                if (loopPlayback) {
                  video.currentTime = trim.start;
                  setPlaybackTime(trim.start);
                  void video.play();
                } else {
                  video.pause();
                  video.currentTime = trim.start;
                  setPlaybackTime(trim.start);
                }
                return;
              }
              setPlaybackTime(video.currentTime);
            }}
          />

          <div className="video-editor-playback-bar">
            <div className="video-editor-quick-marks">
              <button
                type="button"
                className="video-editor-mark-btn"
                disabled={isRendering || duration <= 0}
                onClick={setStartToPlayhead}
                title={t("videoSetStart")}
              >
                {t("videoSetStart")}
              </button>
              <button
                type="button"
                className="video-editor-mark-btn"
                disabled={isRendering || duration <= 0}
                onClick={setEndToPlayhead}
                title={t("videoSetEnd")}
              >
                {t("videoSetEnd")}
              </button>
              <div className="video-editor-step-group">
                <button
                  type="button"
                  className="video-editor-step-btn"
                  disabled={isRendering || duration <= 0}
                  onClick={() => stepPlayhead(-0.1)}
                  title={t("videoStepBack")}
                >
                  {t("videoStepBack")}
                </button>
                <button
                  type="button"
                  className="video-editor-step-btn"
                  disabled={isRendering || duration <= 0}
                  onClick={() => stepPlayhead(0.1)}
                  title={t("videoStepForward")}
                >
                  {t("videoStepForward")}
                </button>
              </div>
              <button
                type="button"
                className={`video-editor-loop-btn ${loopPlayback ? "active" : ""}`}
                aria-pressed={loopPlayback}
                disabled={isRendering || duration <= 0}
                onClick={() => setLoopPlayback((curr) => !curr)}
                title={t("videoLoopPlayback")}
              >
                {t("videoLoopPlayback")}
              </button>
            </div>

            <div className="video-editor-speed-controls" role="radiogroup" aria-label={t("videoSpeed")}>
              <span className="video-editor-speed-label">{t("videoSpeed")}</span>
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  role="radio"
                  aria-checked={playbackRate === rate}
                  disabled={isRendering}
                  className={`video-editor-speed-btn ${playbackRate === rate ? "active" : ""}`}
                  onClick={() => handlePlaybackRateChange(rate)}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>

        <section className="video-editor-trim" aria-label={t("videoTrimRange")} style={timelineStyle}>
          <div className="video-editor-trim-header">
            <div>
              <p className="video-editor-section-kicker">{t("videoTrimRange")}</p>
              <h2>{formatTime(trim.start)} <span aria-hidden="true">—</span> {formatTime(trim.end)}</h2>
            </div>
            <div className="video-editor-trim-header-actions">
              <span className="video-editor-selection-duration">{formatTime(Math.max(0, trim.end - trim.start))}</span>
              <button type="button" className="video-editor-reset" disabled={isRendering || duration <= 0} onClick={resetEdits}>
                {t("videoResetEdits")}
              </button>
            </div>
          </div>
          <div className="video-editor-range-wrap">
            <div className="video-editor-range-track" aria-hidden="true">
              <span className="video-editor-range-selection" />
              <span className="video-editor-playhead" />
            </div>
            <input
              className="video-editor-range-start"
              aria-label={t("videoTrimStart")}
              type="range"
              min="0"
              max={maxStart}
              step={VIDEO_TRIM_STEP_SECONDS}
              value={trim.start}
              disabled={isRendering}
              onChange={(event) => updateTrim({ start: Number(event.target.value) })}
            />
            <input
              className="video-editor-range-end"
              aria-label={t("videoTrimEnd")}
              type="range"
              min={VIDEO_MIN_TRIM_DURATION_SECONDS}
              max={duration}
              step={VIDEO_TRIM_STEP_SECONDS}
              value={trim.end}
              disabled={isRendering}
              onChange={(event) => updateTrim({ end: Number(event.target.value) })}
            />
          </div>
          <div className="video-editor-number-fields">
            <label>{t("videoTrimStart")}<span><input aria-label={`${t("videoTrimStart")} ${t("videoSeconds")}`} type="number" min="0" max={maxStart} step={VIDEO_TRIM_STEP_SECONDS} value={trimStartDraft} disabled={isRendering} onChange={(event) => setTrimStartDraft(event.target.value)} onBlur={() => commitTrimFieldBlur(suppressTrimBlurCommitRef, commitTrimStart)} onKeyDown={(event) => handleTrimFieldKey(event, () => { suppressTrimBlurCommitRef.current = true; setTrimStartDraft(formatTrimDraft(trim.start)); })} /><span>{t("videoSeconds")}</span></span></label>
            <label>{t("videoTrimEnd")}<span><input aria-label={`${t("videoTrimEnd")} ${t("videoSeconds")}`} type="number" min={VIDEO_MIN_TRIM_DURATION_SECONDS} max={duration} step={VIDEO_TRIM_STEP_SECONDS} value={trimEndDraft} disabled={isRendering} onChange={(event) => setTrimEndDraft(event.target.value)} onBlur={() => commitTrimFieldBlur(suppressTrimBlurCommitRef, commitTrimEnd)} onKeyDown={(event) => handleTrimFieldKey(event, () => { suppressTrimBlurCommitRef.current = true; setTrimEndDraft(formatTrimDraft(trim.end)); })} /><span>{t("videoSeconds")}</span></span></label>
          </div>
          {renderError && <p className="video-editor-error" role="alert">{renderError}</p>}
          {renderPercent !== null && (
            <div
              className="video-editor-progress"
              role="progressbar"
              aria-label={t("videoRendering", String(renderPercent))}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={renderPercent}
            >
              <span>{t("videoRendering", String(renderPercent))}</span>
              <span className="video-editor-progress-track" aria-hidden="true"><span /></span>
            </div>
          )}
          <div className="video-editor-controls">
            <div className="video-editor-audio-group">
              <label className="video-editor-audio">
                <input type="checkbox" checked={includeAudio} disabled={isRendering} onChange={(event) => setIncludeAudio(event.target.checked)} />
                <span className="video-editor-switch" aria-hidden="true"><span /></span>
                <span>{t("videoKeepAudio")}</span>
              </label>
              {includeAudio && (
                <label className="video-editor-volume" aria-label={t("videoVolume")}>
                  <span className="video-editor-volume-label">{t("videoVolume")}</span>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.05"
                    value={volume}
                    disabled={isRendering}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setVolume(v);
                      if (videoRef.current) videoRef.current.volume = Math.min(1, v);
                    }}
                  />
                  <span className="video-editor-volume-value">{Math.round(volume * 100)}%</span>
                </label>
              )}
            </div>
            <div className="video-editor-actions">
              <button type="button" className="video-editor-preview" disabled={isRendering || duration <= 0} onClick={() => void previewTrim()}>{t("videoPreviewTrim")}</button>
              {renderPercent === null ? (
                <>
                  <span className="video-editor-gif-action">
                    <button type="button" className="video-editor-gif" disabled={duration <= 0 || gifLimitExceeded} onClick={() => void handleDownloadGif()}>{t("videoDownloadGif")}</button>
                    {gifLimitExceeded && <span className="video-editor-gif-limit">{t("videoGifLimit")}</span>}
                  </span>
                  <button type="button" className="video-editor-download" disabled={duration <= 0} onClick={() => void handleDownload()}>{t("videoDownloadEdited")}</button>
                </>
              ) : (
                <button type="button" className="video-editor-cancel" onClick={() => renderAbortRef.current?.abort()}>{t("videoCancelRender")}</button>
              )}
            </div>
          </div>
          <div className="video-editor-original-actions">
            <div>
              <p className="video-editor-section-kicker">{t("videoOriginalRecording")}</p>
              <p>{t("videoOriginalPreserved")}</p>
            </div>
            <div>
              <button
                ref={originalDownloadButtonRef}
                type="button"
                className="video-editor-original-download"
                disabled={isRendering || isDownloadingOriginal || isDeleting}
                onClick={() => void handleDownloadOriginal()}
              >
                {isDownloadingOriginal ? t("videoDownloading") : t("videoDownloadOriginal")}
              </button>
              <button
                ref={deleteButtonRef}
                type="button"
                className="video-editor-delete"
                disabled={isRendering || isDownloadingOriginal || isDeleting}
                onClick={() => setDialog("delete")}
              >
                {t("videoDelete")}
              </button>
            </div>
          </div>
        </section>
        <div className="video-editor-footer-notes">
          <span className="video-editor-shortcuts-hint">{t("videoShortcutsHint")}</span>
        </div>
        </div>

      </section>
      <VideoResultDialog
        busyLabel={t("videoDeleting")}
        description={t("videoDeleteConfirmDescription")}
        errorMessage={dialog === "delete" ? renderError : null}
        isBusy={isDeleting}
        isOpen={dialog === "delete"}
        primaryLabel={t("videoDeletePermanently")}
        primaryTone="danger"
        returnFocusRef={deleteButtonRef}
        secondaryLabel={t("cancel")}
        title={t("videoDeleteConfirmTitle")}
        onPrimary={() => void deleteOriginal()}
        onSecondary={() => setDialog(null)}
      />
      <VideoResultDialog
        busyLabel={t("videoDeleting")}
        description={t("videoDownloadCompleteDescription")}
        errorMessage={dialog === "download-complete" ? renderError : null}
        isBusy={isDeleting}
        isOpen={dialog === "download-complete"}
        primaryLabel={t("videoDeleteLocalCopy")}
        primaryTone="danger"
        returnFocusRef={originalDownloadButtonRef}
        secondaryLabel={t("videoKeepFor24Hours")}
        title={t("videoDownloadCompleteTitle")}
        onPrimary={() => void deleteOriginal()}
        onSecondary={() => setDialog(null)}
      />
    </main>
  );
}

function commitTrimFieldBlur(
  suppressCommitRef: { current: boolean },
  commit: () => void,
): void {
  if (suppressCommitRef.current) {
    suppressCommitRef.current = false;
    return;
  }
  commit();
}

function handleTrimFieldKey(
  event: KeyboardEvent<HTMLInputElement>,
  reset: () => void,
): void {
  if (event.key === "Enter") {
    event.preventDefault();
    event.currentTarget.blur();
  }
  if (event.key === "Escape") {
    event.preventDefault();
    reset();
    event.currentTarget.blur();
  }
}

function formatTime(seconds: number): string {
  const totalTenths = Math.max(0, Math.round(seconds * 10));
  const minutes = Math.floor(totalTenths / 600);
  const secondsWithinMinute = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${minutes.toString().padStart(2, "0")}:${secondsWithinMinute.toString().padStart(2, "0")}.${tenths}`;
}

function formatTrimDraft(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Number(value.toFixed(3));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function getTimelinePercent(value: number, duration: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(100, Math.max(0, (value / duration) * 100));
}
