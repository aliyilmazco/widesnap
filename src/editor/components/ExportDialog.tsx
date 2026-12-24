import { ExportFormat } from "@/shared/types";
import { saveSettings } from "@/shared/storage";
import { t } from "@/shared/i18n";
import {
  getExportOutputSize,
  getMatchingExportPreset,
} from "@/editor/exportPresets";
import { ExportControls } from "./ExportControls";
import { ExportPreviewPanel } from "./ExportPreviewPanel";
import { useExportDialogState } from "./useExportDialogState";
import type { ExportDialogProps } from "./exportDialogTypes";
import { useDialogFocus } from "../hooks/useDialogFocus";

export function ExportDialog({ isOpen, imageBounds, onClose, onGeneratePreview, onExport }: ExportDialogProps) {
  const {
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
    setPresentation,
    setPadding,
    setIsExporting,
    setErrorMessage,
    updateFormat,
    updateQuality,
    updateFilename,
  } = useExportDialogState({ isOpen, onGeneratePreview });
  const closeWhenIdle = () => {
    if (!isExporting) onClose();
  };
  const dialogRef = useDialogFocus<HTMLDivElement>({ isOpen, onClose: closeWhenIdle });

  if (!isOpen) return null;

  const safeBounds = {
    width: imageBounds.width > 0 ? imageBounds.width : 1440,
    height: imageBounds.height > 0 ? imageBounds.height : 900,
  };
  const appearance = { presentation, padding };
  const activePreset = getMatchingExportPreset(appearance);
  const outputSize = getExportOutputSize(safeBounds, appearance);
  const showQuality = format === ExportFormat.JPG || format === ExportFormat.WebP;
  const formatHint =
    format === ExportFormat.PNG ? t("formatHintPng") :
    format === ExportFormat.JPG ? t("formatHintJpg") :
    format === ExportFormat.WebP ? t("formatHintWebp") :
    t("formatHintPdf");
  const previewPadding = Math.min(
    64,
    Math.max(0, Math.round((Math.min(outputSize.width, outputSize.height) * 0.18) || 0))
  );
  const exportModeLabel = activePreset ? t("exportPresetLabel", activePreset.kicker) : t("customFrame");

  const handleDownload = async () => {
    if (isSettingsLoading) return;
    setIsExporting(true);
    setErrorMessage(null);
    const preferenceSave = saveSettings({
      defaultFormat: format,
      jpgQuality,
      webpQuality,
      exportPresentation: presentation,
      exportPadding: padding,
    }).then(
      () => undefined,
      () => undefined,
    );
    try {
      await onExport(format, quality, filename, { presentation, padding });
      void preferenceSave;
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t("exportFailed"));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="export-overlay" onClick={(event) => {
      if (event.target === event.currentTarget) {
        closeWhenIdle();
      }
    }}>
      <div
        ref={dialogRef}
        className="export-dialog"
        role="dialog"
        aria-modal="true"
        aria-busy={isExporting}
        aria-labelledby="export-dialog-title"
        tabIndex={-1}
      >
        <div className="export-header">
          <div>
            <h2 className="export-title" id="export-dialog-title">{t("exportScreenshot")}</h2>
            <div className="export-subtitle">{t("exportSubtitle")}</div>
          </div>
          <button className="export-close-btn" onClick={closeWhenIdle} disabled={isExporting} aria-label={t("closeExportDialog")}>
            <span aria-hidden="true"><CloseIcon /></span>
          </button>
        </div>

        <div className="export-layout">
          <ExportPreviewPanel
            outputSize={outputSize}
            format={format}
            presentation={presentation}
            previewUrl={previewUrl}
            isPreviewLoading={isPreviewLoading}
            previewPadding={previewPadding}
            exportModeLabel={exportModeLabel}
          />

          <ExportControls
            imageBounds={safeBounds}
            format={format}
            quality={quality}
            presentation={presentation}
            padding={padding}
            filename={filename}
            isExporting={isExporting}
            isPreviewLoading={isPreviewLoading}
            isSettingsLoading={isSettingsLoading}
            activePreset={activePreset}
            errorMessage={errorMessage}
            formatHint={formatHint}
            showQuality={showQuality}
            onFormatChange={updateFormat}
            onSelectPreset={(presetAppearance) => {
              setPresentation(presetAppearance.presentation);
              setPadding(presetAppearance.padding);
            }}
            onQualityChange={updateQuality}
            onPaddingChange={setPadding}
            onFilenameChange={updateFilename}
            onClose={closeWhenIdle}
            onDownload={handleDownload}
          />
        </div>
      </div>
    </div>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </svg>
  );
}
