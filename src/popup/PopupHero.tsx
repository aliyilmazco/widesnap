import type { HistoryItem } from "@/shared/history";
import { t } from "@/shared/i18n";

interface PopupHeroProps {
  latestDraftItem: HistoryItem | null;
  onOpenHistoryItem: (id: string) => void;
  onDismiss: () => void;
}

export function PopupHero({ latestDraftItem, onOpenHistoryItem, onDismiss }: PopupHeroProps) {
  return (
    <section className="popup-hero" aria-labelledby="popup-hero-title">
      <div className="popup-hero-eyebrow">
        <span className="popup-hero-kicker">{t("popupHeroKicker")}</span>
        <div className="popup-hero-meta">
          <span className="popup-hero-trust">
            <span className="popup-hero-trust-dot" aria-hidden="true" />
            {t("storedLocally")}
          </span>
          <button
            type="button"
            className="popup-hero-dismiss"
            aria-label={t("dismissFocusedCaptureFlow")}
            title={t("dismissFocusedCaptureFlow")}
            onClick={onDismiss}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      </div>
      <h2 id="popup-hero-title" className="popup-hero-title">
        {t("popupHeroTitle")}
      </h2>
      {latestDraftItem && (
        <button type="button" className="popup-hero-action" onClick={() => onOpenHistoryItem(latestDraftItem.id)}>
          {t("resumeLatestDraft")}
        </button>
      )}
    </section>
  );
}
