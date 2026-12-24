/**
 * Internationalization utility wrapping chrome.i18n.getMessage.
 *
 * Falls back to the raw key when the chrome.i18n API is unavailable
 * (e.g. in unit tests or non-extension contexts).
 */
export function t(messageName: string, substitutions?: string | string[]): string {
  try {
    const result = chrome.i18n.getMessage(messageName, substitutions);
    return result || messageName;
  } catch {
    return messageName;
  }
}

export function getUiLanguage(): string {
  try {
    const language = chrome.i18n.getUILanguage?.();
    if (language) return language.replace(/_/g, "-");
  } catch {
    // Fall through to the browser language outside an extension context.
  }

  return (globalThis.navigator?.language || "en").replace(/_/g, "-");
}

export function formatUiDateTime(
  timestamp: number,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(getUiLanguage(), options).format(new Date(timestamp));
}

export function applyDocumentLanguage(titleMessageName?: string): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = getUiLanguage();
  if (titleMessageName) document.title = t(titleMessageName);
}
