import { t } from "@/shared/i18n";
import type { VideoRecordingSummary } from "@/shared/videoStorage";
import { formatTimestamp } from "./popupFormatting";

interface PopupRecentVideosProps {
  recordings: VideoRecordingSummary[];
  onOpenRecording: (id: string) => void;
}

export function PopupRecentVideos({ recordings, onOpenRecording }: PopupRecentVideosProps) {
  if (recordings.length === 0) return null;

  return (
    <section className="popup-recent-videos" aria-labelledby="recent-videos-heading">
      <div className="popup-recent-header">
        <h2 id="recent-videos-heading">{t("videoRecentRecordings")}</h2>
      </div>
      <div className="popup-recent-video-list">
        {recordings.map((recording) => (
          <button
            key={recording.id}
            className="popup-recent-video"
            type="button"
            aria-label={t("videoOpenResult", recording.title)}
            onClick={() => onOpenRecording(recording.id)}
          >
            <div className="popup-recent-video-content">
              {recording.thumbnailUrl ? (
                <img
                  src={recording.thumbnailUrl}
                  alt=""
                  width="42"
                  height="26"
                  loading="lazy"
                  decoding="async"
                  className="popup-recent-video-thumb"
                />
              ) : (
                <span className="popup-recent-video-badge-icon" aria-hidden="true">▶</span>
              )}
              <div className="popup-recent-video-info">
                <span className="popup-recent-video-title">{recording.title}</span>
                <span className="popup-recent-video-meta">{formatTimestamp(recording.completedAt)}</span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
