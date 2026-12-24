import brandMark from "@/assets/widesnap-mark.svg";
import { t } from "@/shared/i18n";

const DEFAULT_REPO_URL = "https://github.com/aliyilmazco/widesnap";
const SPONSORS_URL = import.meta.env.VITE_SUPPORT_SPONSORS_URL ?? "";
const COFFEE_URL = import.meta.env.VITE_SUPPORT_COFFEE_URL ?? "";

type AboutViewProps = {
  onBack: () => void;
};

export function AboutView({ onBack }: AboutViewProps) {
  const manifest = getManifestInfo();
  const repositoryUrl = manifest.homepage_url ?? DEFAULT_REPO_URL;
  const issueUrl = `${repositoryUrl}/issues`;
  const privacyUrl = `${repositoryUrl}/blob/main/PRIVACY.md`;
  const licenseUrl = `${repositoryUrl}/blob/main/LICENSE`;
  const supportLinks = [
    {
      href: SPONSORS_URL,
      icon: <HeartIcon />,
      label: t("supportSponsorsLabel"),
      subtext: t("supportSponsorsSubtext"),
    },
    {
      href: COFFEE_URL,
      icon: <CoffeeIcon />,
      label: t("supportCoffeeLabel"),
      subtext: t("supportCoffeeSubtext"),
    },
  ].filter((link) => isConfiguredExternalUrl(link.href));

  return (
    <div className="popup-about">
      <div className="popup-about-header">
        <button
          type="button"
          className="popup-settings-back"
          onClick={onBack}
          aria-label={t("backToMain")}
        >
          <ChevronLeftIcon />
          <span>{t("backToMain")}</span>
        </button>
      </div>

      <section className="popup-about-panel">
        <div className="popup-about-brand">
          <img src={brandMark} alt="" width="40" height="40" className="popup-about-mark" />
          <div className="popup-about-copy-block">
            <h1 className="popup-about-title" translate="no">{`${t("extensionName")} · v${manifest.version}`}</h1>
            <div className="popup-about-tagline">{t("aboutTagline")}</div>
          </div>
        </div>
      </section>

      {supportLinks.length > 0 && (
        <section className="popup-about-panel">
          <div className="popup-about-section-label">{t("supportHeading")}</div>
          <div className="popup-about-section-copy">{t("supportDescription")}</div>

          <div className="popup-support-cards">
            {supportLinks.map((link) => (
              <a
                key={link.href}
                className="popup-support-card"
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="popup-support-card-icon" aria-hidden="true">
                  {link.icon}
                </span>
                <span className="popup-support-card-copy">
                  <span className="popup-support-card-label">{link.label}</span>
                  <span className="popup-support-card-subtext">{link.subtext}</span>
                </span>
                <span className="popup-support-card-arrow" aria-hidden="true">
                  <ArrowRightIcon />
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="popup-about-panel">
        <div className="popup-about-section-label">{t("aboutLinksHeading")}</div>
        <div className="popup-about-links">
          <a
            className="popup-about-link"
            href={repositoryUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          <span className="popup-about-links-separator" aria-hidden="true">
            ·
          </span>
          <a
            className="popup-about-link"
            href={issueUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("aboutLinkReportIssue")}
          </a>
          <span className="popup-about-links-separator" aria-hidden="true">
            ·
          </span>
          <a
            className="popup-about-link"
            href={privacyUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("aboutLinkPrivacy")}
          </a>
          <span className="popup-about-links-separator" aria-hidden="true">
            ·
          </span>
          <a
            className="popup-about-link"
            href={licenseUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("aboutLinkLicense")}
          </a>
        </div>
      </section>
    </div>
  );
}

function isConfiguredExternalUrl(url: string): boolean {
  return /^https?:\/\//.test(url);
}

function getManifestInfo() {
  try {
    return chrome.runtime.getManifest();
  } catch {
    return {
      version: "1.0.0",
      homepage_url: DEFAULT_REPO_URL,
    };
  }
}

function ChevronLeftIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function HeartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-6.716-4.35-9.192-8.182C1.401 10.635 2.14 7.39 4.94 6.29c1.921-.754 4.02-.096 5.3 1.496L12 9.8l1.76-2.014c1.28-1.592 3.379-2.25 5.3-1.496 2.8 1.1 3.539 4.345 2.132 6.528C18.716 16.65 12 21 12 21z" />
    </svg>
  );
}

function CoffeeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10h11a0 0 0 0 1 0 0v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-3a0 0 0 0 1 0 0z" />
      <path d="M15 11h2a3 3 0 0 1 0 6h-1" />
      <path d="M8 4c0 1.4-1 2.1-1 3.5S8 9.6 8 11" />
      <path d="M12 4c0 1.4-1 2.1-1 3.5s1 2.1 1 3.5" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}
