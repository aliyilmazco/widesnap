import { CaptureMode } from "./types";
import { t } from "./i18n";

export interface CaptureModeAvailability {
  enabled: boolean;
  reason?: string;
}

export type CaptureSupportCategory = "full" | "visible-only";

export interface CaptureSupport {
  category: CaptureSupportCategory;
  fullPage: CaptureModeAvailability;
  visibleArea: CaptureModeAvailability;
  region: CaptureModeAvailability;
  summary?: string;
}

const BROWSER_CONTROLLED_PREFIXES = [
  "chrome://",
  "edge://",
  "about:",
  "view-source:",
  "devtools://",
];

const EXTENSION_PAGE_PREFIXES = [
  "chrome-extension://",
  "moz-extension://",
  "extension://",
];

function normalizeUrl(url?: string | null): string {
  return (url ?? "").trim().toLowerCase();
}

function createFullSupport(): CaptureSupport {
  return {
    category: "full",
    fullPage: { enabled: true },
    visibleArea: { enabled: true },
    region: { enabled: true },
  };
}

function createVisibleOnlySupport(summary: string): CaptureSupport {
  return {
    category: "visible-only",
    fullPage: {
      enabled: false,
      reason: t("captureUnavailableFullPage"),
    },
    visibleArea: { enabled: true },
    region: {
      enabled: false,
      reason: t("captureUnavailableRegion"),
    },
    summary,
  };
}

function getRestrictedSurface(url: string): "browser" | "extension" | null {
  if (EXTENSION_PAGE_PREFIXES.some((prefix) => url.startsWith(prefix))) {
    return "extension";
  }

  if (BROWSER_CONTROLLED_PREFIXES.some((prefix) => url.startsWith(prefix))) {
    return "browser";
  }

  return null;
}

export function getCaptureSupport(url?: string | null): CaptureSupport {
  const normalizedUrl = normalizeUrl(url);

  if (!normalizedUrl) {
    return createFullSupport();
  }

  const restrictedSurface = getRestrictedSurface(normalizedUrl);
  if (restrictedSurface === "extension") {
    return createVisibleOnlySupport(
      t("captureSupportExtensionVisibleOnly")
    );
  }

  if (restrictedSurface === "browser") {
    return createVisibleOnlySupport(
      t("captureSupportBrowserVisibleOnly")
    );
  }

  return createFullSupport();
}

export function getCaptureModeAvailability(
  mode: CaptureMode,
  support: CaptureSupport
): CaptureModeAvailability {
  switch (mode) {
    case CaptureMode.FullPage:
      return support.fullPage;
    case CaptureMode.VisibleArea:
      return support.visibleArea;
    case CaptureMode.Region:
      return support.region;
    default:
      return { enabled: true };
  }
}
