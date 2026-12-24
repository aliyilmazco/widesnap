import { ExportFormat, type VideoQuality } from "./types";
import { withStorageLock } from "./storageLock";

export type Theme = "dark" | "light";
export type ThemePreference = Theme | "system";
export type ExportPresentation = "raw" | "studio" | "paper" | "spotlight";

const THEME_COLORS: Record<Theme, string> = {
  dark: "#091321",
  light: "#edf1f5",
};

export interface UserSettings {
  defaultFormat: ExportFormat;
  jpgQuality: number;
  webpQuality: number;
  scrollDelay: number;
  exportPresentation: ExportPresentation;
  exportPadding: number;
  theme: ThemePreference;
  themeExplicitlySet: boolean;
  showFocusedCaptureInfo: boolean;
  showRecentCaptures: boolean;
  videoQuality: VideoQuality;
  videoIncludeAudio: boolean;
}

export const DEFAULT_SETTINGS: Readonly<UserSettings> = {
  defaultFormat: ExportFormat.PNG,
  jpgQuality: 90,
  webpQuality: 85,
  scrollDelay: 100,
  exportPresentation: "studio",
  exportPadding: 72,
  theme: "system",
  themeExplicitlySet: false,
  showFocusedCaptureInfo: true,
  showRecentCaptures: true,
  videoQuality: "1080p",
  videoIncludeAudio: false,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedNumber(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum;
}

function isExportFormat(value: unknown): value is ExportFormat {
  return value === ExportFormat.PNG
    || value === ExportFormat.JPG
    || value === ExportFormat.WebP
    || value === ExportFormat.PDF;
}

function isExportPresentation(value: unknown): value is ExportPresentation {
  return value === "raw" || value === "studio" || value === "paper" || value === "spotlight";
}

function isVideoQuality(value: unknown): value is VideoQuality {
  return value === "480p" || value === "720p" || value === "1080p";
}

function normalizeUserSettings(value: unknown): UserSettings {
  const stored = isRecord(value) ? value : {};
  return {
    defaultFormat: isExportFormat(stored.defaultFormat) ? stored.defaultFormat : DEFAULT_SETTINGS.defaultFormat,
    jpgQuality: isBoundedNumber(stored.jpgQuality, 1, 100) ? stored.jpgQuality : DEFAULT_SETTINGS.jpgQuality,
    webpQuality: isBoundedNumber(stored.webpQuality, 1, 100) ? stored.webpQuality : DEFAULT_SETTINGS.webpQuality,
    scrollDelay: isBoundedNumber(stored.scrollDelay, 60, 500) ? stored.scrollDelay : DEFAULT_SETTINGS.scrollDelay,
    exportPresentation: isExportPresentation(stored.exportPresentation)
      ? stored.exportPresentation
      : DEFAULT_SETTINGS.exportPresentation,
    exportPadding: isBoundedNumber(stored.exportPadding, 0, 160)
      ? stored.exportPadding
      : DEFAULT_SETTINGS.exportPadding,
    theme: isThemePreference(stored.theme) ? stored.theme : DEFAULT_SETTINGS.theme,
    themeExplicitlySet: typeof stored.themeExplicitlySet === "boolean"
      ? stored.themeExplicitlySet
      : DEFAULT_SETTINGS.themeExplicitlySet,
    showFocusedCaptureInfo: typeof stored.showFocusedCaptureInfo === "boolean"
      ? stored.showFocusedCaptureInfo
      : DEFAULT_SETTINGS.showFocusedCaptureInfo,
    showRecentCaptures: typeof stored.showRecentCaptures === "boolean"
      ? stored.showRecentCaptures
      : DEFAULT_SETTINGS.showRecentCaptures,
    videoQuality: isVideoQuality(stored.videoQuality) ? stored.videoQuality : DEFAULT_SETTINGS.videoQuality,
    videoIncludeAudio: typeof stored.videoIncludeAudio === "boolean"
      ? stored.videoIncludeAudio
      : DEFAULT_SETTINGS.videoIncludeAudio,
  };
}

export async function getSettings(): Promise<UserSettings> {
  const result = await chrome.storage.sync.get("settings");
  const stored = isRecord(result.settings) ? result.settings : {};
  const storedTheme = isThemePreference(stored.theme) ? stored.theme : null;
  const hasExplicitMarker = typeof stored.themeExplicitlySet === "boolean";
  // Before this marker existed, light could only be reached through a user
  // toggle, while dark was also written as the default by unrelated saves.
  const themeExplicitlySet = hasExplicitMarker
    ? stored.themeExplicitlySet === true
    : storedTheme === "light";
  return normalizeUserSettings({
    ...stored,
    theme: themeExplicitlySet && storedTheme !== "system" && storedTheme !== null
      ? storedTheme
      : "system",
    themeExplicitlySet,
  });
}

export async function saveSettings(settings: Partial<UserSettings>): Promise<void> {
  const patch = {
    ...settings,
    ...("theme" in settings
      ? { themeExplicitlySet: settings.theme === "dark" || settings.theme === "light" }
      : {}),
  };
  await withStorageLock("settings", async () => {
    const current = await getSettings();
    const normalized = normalizeUserSettings({ ...current, ...patch });
    await chrome.storage.sync.set({ settings: normalized });
  });
}

export async function getTheme(): Promise<Theme> {
  const settings = await getSettings();
  return resolveTheme(settings.theme);
}

export async function setTheme(theme: Theme): Promise<void> {
  await saveSettings({ theme });
}

/** Apply theme to every document surface before the application renders. */
export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
  document.body.setAttribute("data-theme", theme);
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLORS[theme]);
}

export function getSystemTheme(): Theme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "dark";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function resolveTheme(preference: ThemePreference): Theme {
  return preference === "system" ? getSystemTheme() : preference;
}

export function watchSystemTheme(onChange: (theme: Theme) => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const handleChange = (event: MediaQueryListEvent) => {
    onChange(event.matches ? "dark" : "light");
  };
  media.addEventListener("change", handleChange);
  return () => media.removeEventListener("change", handleChange);
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "dark" || value === "light";
}
