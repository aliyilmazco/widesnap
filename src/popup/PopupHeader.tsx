import type { Theme } from "@/shared/storage";
import { t } from "@/shared/i18n";
import { InfoIcon, MoonIcon, SettingsIcon, SunIcon } from "./PopupIcons";
import brandMark from "@/assets/widesnap-mark.svg";

interface PopupHeaderProps {
  theme: Theme;
  onAboutOpen: () => void;
  onSettingsOpen: () => void;
  onThemeToggle: () => void;
}

export function PopupHeader({
  theme,
  onAboutOpen,
  onSettingsOpen,
  onThemeToggle,
}: PopupHeaderProps) {
  return (
    <div className="popup-header">
      <div className="popup-header-left">
        <div className="popup-logo">
          <img src={brandMark} alt="" width="40" height="40" className="popup-logo-mark" />
        </div>
        <div className="popup-header-info">
          <h1 className="popup-header-title" translate="no">{t("extensionName")}</h1>
          <div className="popup-version">{t("popupHeaderSubtitle")}</div>
        </div>
      </div>
      <div className="popup-header-actions">
        <button
          type="button"
          className="popup-info-toggle"
          onClick={onAboutOpen}
          title={t("aboutNavLabel")}
          aria-label={t("aboutNavLabel")}
        >
          <InfoIcon />
        </button>
        <button
          type="button"
          className="popup-settings-toggle"
          onClick={onSettingsOpen}
          title={t("preferences")}
          aria-label={t("openPreferences")}
        >
          <SettingsIcon />
        </button>
        <button
          type="button"
          className="popup-theme-toggle"
          onClick={onThemeToggle}
          title={theme === "dark" ? t("switchToLight") : t("switchToDark")}
          aria-label={theme === "dark" ? t("switchToLightTheme") : t("switchToDarkTheme")}
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </div>
  );
}
