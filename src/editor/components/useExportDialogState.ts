import { useEffect, useRef, useState } from "react";
import { ExportFormat } from "@/shared/types";
import { DEFAULT_SETTINGS, getSettings, type ExportPresentation, type UserSettings } from "@/shared/storage";
import type { ExportAppearance } from "./exportDialogTypes";

const PREVIEW_DEBOUNCE_MS = 120;

interface ExportDialogSettingsState {
  format: ExportFormat;
  quality: number;
  jpgQuality: number;
  webpQuality: number;
  presentation: ExportPresentation;
  padding: number;
}

interface PreviewRequestTracker {
  current: number;
}

interface DirtyExportSettings {
  format: boolean;
  jpgQuality: boolean;
  webpQuality: boolean;
  presentation: boolean;
  padding: boolean;
}

const CLEAN_EXPORT_SETTINGS: DirtyExportSettings = {
  format: false,
  jpgQuality: false,
  webpQuality: false,
  presentation: false,
  padding: false,
};

function createDefaultFilename(): string {
  return `screenshot-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}`;
}

function mapSettingsToDialogState(settings: UserSettings): ExportDialogSettingsState {
  return {
    format: settings.defaultFormat,
    quality: settings.defaultFormat === ExportFormat.WebP ? settings.webpQuality : settings.jpgQuality,
    jpgQuality: settings.jpgQuality,
    webpQuality: settings.webpQuality,
    presentation: settings.exportPresentation,
    padding: settings.exportPadding,
  };
}

function advancePreviewRequest(tracker: PreviewRequestTracker): number {
  tracker.current += 1;
  return tracker.current;
}

function updateCurrentPreviewRequest(tracker: PreviewRequestTracker, requestId: number, update: () => void): void {
  if (tracker.current === requestId) {
    update();
  }
}

function invalidateCurrentPreviewRequest(tracker: PreviewRequestTracker, requestId: number): void {
  if (tracker.current === requestId) {
    advancePreviewRequest(tracker);
  }
}

export function useExportDialogState({
  isOpen,
  onGeneratePreview,
}: {
  isOpen: boolean;
  onGeneratePreview: (appearance: ExportAppearance) => Promise<string | null>;
}) {
  const [format, setFormat] = useState<ExportFormat>(DEFAULT_SETTINGS.defaultFormat);
  const [quality, setQuality] = useState(DEFAULT_SETTINGS.jpgQuality);
  const [jpgQuality, setJpgQuality] = useState(DEFAULT_SETTINGS.jpgQuality);
  const [webpQuality, setWebpQuality] = useState(DEFAULT_SETTINGS.webpQuality);
  const [presentation, setPresentation] = useState<ExportPresentation>(DEFAULT_SETTINGS.exportPresentation);
  const [padding, setPadding] = useState(DEFAULT_SETTINGS.exportPadding);
  const [filename, setFilename] = useState(createDefaultFilename);
  const [isExporting, setIsExporting] = useState(false);
  const [isSettingsLoading, setIsSettingsLoading] = useState(isOpen);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const previewRequestRef = useRef(0);
  const formatRef = useRef(DEFAULT_SETTINGS.defaultFormat);
  const qualityRef = useRef(DEFAULT_SETTINGS.jpgQuality);
  const jpgQualityRef = useRef(DEFAULT_SETTINGS.jpgQuality);
  const webpQualityRef = useRef(DEFAULT_SETTINGS.webpQuality);
  const presentationRef = useRef<ExportPresentation>(DEFAULT_SETTINGS.exportPresentation);
  const paddingRef = useRef(DEFAULT_SETTINGS.exportPadding);
  const dirtySettingsRef = useRef<DirtyExportSettings>({ ...CLEAN_EXPORT_SETTINGS });

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    dirtySettingsRef.current = { ...CLEAN_EXPORT_SETTINGS };
    // Loading saved defaults is part of opening the dialog.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsSettingsLoading(true);
    setFilename(createDefaultFilename());
    void getSettings()
      .then((settings) => {
        if (cancelled) return;
        const loaded = mapSettingsToDialogState(settings);
        const dirty = dirtySettingsRef.current;
        const nextFormat = dirty.format ? formatRef.current : loaded.format;
        const nextJpgQuality = dirty.jpgQuality ? jpgQualityRef.current : loaded.jpgQuality;
        const nextWebpQuality = dirty.webpQuality ? webpQualityRef.current : loaded.webpQuality;
        const nextPresentation = dirty.presentation ? presentationRef.current : loaded.presentation;
        const nextPadding = dirty.padding ? paddingRef.current : loaded.padding;
        const nextQuality =
          nextFormat === ExportFormat.JPG
            ? nextJpgQuality
            : nextFormat === ExportFormat.WebP
              ? nextWebpQuality
              : qualityRef.current;

        formatRef.current = nextFormat;
        qualityRef.current = nextQuality;
        jpgQualityRef.current = nextJpgQuality;
        webpQualityRef.current = nextWebpQuality;
        presentationRef.current = nextPresentation;
        paddingRef.current = nextPadding;
        setFormat(nextFormat);
        setQuality(nextQuality);
        setJpgQuality(nextJpgQuality);
        setWebpQuality(nextWebpQuality);
        setPresentation(nextPresentation);
        setPadding(nextPadding);
      })
      .catch(() => {
        // Defaults remain usable when synced preferences cannot be read.
      })
      .finally(() => {
        if (!cancelled) {
          setIsSettingsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) return;
    advancePreviewRequest(previewRequestRef);
    // Tearing down preview state when the dialog closes is intentional cleanup.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreviewUrl(null);
    setIsPreviewLoading(false);
    setIsSettingsLoading(false);
    setErrorMessage(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const requestId = advancePreviewRequest(previewRequestRef);
    // Debouncing a replacement preview also cancels the previous loading state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsPreviewLoading(false);
    const timer = window.setTimeout(async () => {
      updateCurrentPreviewRequest(previewRequestRef, requestId, () => {
        setIsPreviewLoading(true);
      });
      try {
        const nextPreview = await onGeneratePreview({ presentation, padding });
        updateCurrentPreviewRequest(previewRequestRef, requestId, () => {
          setPreviewUrl(nextPreview);
        });
      } catch {
        updateCurrentPreviewRequest(previewRequestRef, requestId, () => {
          setPreviewUrl(null);
        });
      } finally {
        updateCurrentPreviewRequest(previewRequestRef, requestId, () => {
          setIsPreviewLoading(false);
        });
      }
    }, PREVIEW_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      invalidateCurrentPreviewRequest(previewRequestRef, requestId);
    };
  }, [isOpen, onGeneratePreview, padding, presentation]);

  const updateFormat = (nextFormat: ExportFormat) => {
    dirtySettingsRef.current.format = true;
    formatRef.current = nextFormat;
    setFormat(nextFormat);
    if (nextFormat === ExportFormat.JPG) {
      qualityRef.current = jpgQualityRef.current;
      setQuality(jpgQualityRef.current);
    } else if (nextFormat === ExportFormat.WebP) {
      qualityRef.current = webpQualityRef.current;
      setQuality(webpQualityRef.current);
    }
  };

  const updateQuality = (nextQuality: number) => {
    qualityRef.current = nextQuality;
    setQuality(nextQuality);
    if (formatRef.current === ExportFormat.JPG) {
      dirtySettingsRef.current.jpgQuality = true;
      jpgQualityRef.current = nextQuality;
      setJpgQuality(nextQuality);
    }
    if (formatRef.current === ExportFormat.WebP) {
      dirtySettingsRef.current.webpQuality = true;
      webpQualityRef.current = nextQuality;
      setWebpQuality(nextQuality);
    }
  };

  const updateFilename = (nextFilename: string) => {
    setFilename(nextFilename);
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const updatePresentation = (nextPresentation: ExportPresentation) => {
    dirtySettingsRef.current.presentation = true;
    presentationRef.current = nextPresentation;
    setPresentation(nextPresentation);
  };

  const updatePadding = (nextPadding: number) => {
    dirtySettingsRef.current.padding = true;
    paddingRef.current = nextPadding;
    setPadding(nextPadding);
  };

  const updateIsExporting = (nextIsExporting: boolean) => {
    setIsExporting(nextIsExporting);
  };

  return {
    format,
    quality,
    jpgQuality,
    webpQuality,
    presentation,
    padding,
    filename,
    isExporting,
    isSettingsLoading,
    previewUrl,
    isPreviewLoading,
    errorMessage,
    setPresentation: updatePresentation,
    setPadding: updatePadding,
    setIsExporting: updateIsExporting,
    setErrorMessage,
    updateFormat,
    updateQuality,
    updateFilename,
  };
}
