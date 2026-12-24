import { ExportFormat } from "@/shared/types";
import type { ExportPresentation } from "@/shared/storage";
import { t } from "@/shared/i18n";
import type { ExportFrameAppearance, ExportFramePreset } from "@/editor/exportPresets";
import { ExportPresetGrid } from "./ExportPresetGrid";

interface ExportControlsProps {
  imageBounds: { width: number; height: number };
  format: ExportFormat;
  quality: number;
  presentation: ExportPresentation;
  padding: number;
  filename: string;
  isExporting: boolean;
  isPreviewLoading: boolean;
  isSettingsLoading?: boolean;
  activePreset: ExportFramePreset | null;
  errorMessage: string | null;
  formatHint: string;
  showQuality: boolean;
  onFormatChange: (format: ExportFormat) => void;
  onSelectPreset: (appearance: ExportFrameAppearance) => void;
  onQualityChange: (quality: number) => void;
  onPaddingChange: (padding: number) => void;
  onFilenameChange: (filename: string) => void;
  onClose: () => void;
  onDownload: () => void;
}

export function ExportControls({
  imageBounds,
  format,
  quality,
  presentation,
  padding,
  filename,
  isExporting,
  isPreviewLoading,
  isSettingsLoading = false,
  activePreset,
  errorMessage,
  formatHint,
  showQuality,
  onFormatChange,
  onSelectPreset,
  onQualityChange,
  onPaddingChange,
  onFilenameChange,
  onClose,
  onDownload,
}: ExportControlsProps) {
  return (
    <div className="export-controls">
      <div className="export-label">{t("format")}</div>
      <div className="export-format-grid" role="group" aria-label={t("format")}>
        {Object.values(ExportFormat).map((entry) => (
          <button
            key={entry}
            type="button"
            disabled={isExporting}
            onClick={() => onFormatChange(entry)}
            className={`export-format-btn ${format === entry ? "selected" : ""}`}
            aria-pressed={format === entry}
          >
            {entry.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="export-format-hint">{formatHint}</div>

      <div className="export-label">{t("framePresets")}</div>
      <ExportPresetGrid
        imageBounds={imageBounds}
        activePreset={activePreset}
        isDisabled={isExporting}
        onSelectPreset={onSelectPreset}
      />

      {showQuality && (
        <>
          <div className="export-label">{t("quality", String(quality))}</div>
          <input
            type="range"
            className="export-quality-range"
            min="1"
            max="100"
            value={quality}
            aria-label={t("quality", String(quality))}
            aria-valuetext={`${quality}%`}
            disabled={isExporting}
            onChange={(event) => onQualityChange(Number(event.target.value))}
          />
        </>
      )}

      <div className="export-label">{presentation === "raw" ? t("margin") : t("previewPadding")}: {padding}px</div>
      <input
        type="range"
        className="export-quality-range"
        min="0"
        max="160"
        step="4"
        value={padding}
        aria-label={t("exportPadding")}
        aria-valuetext={`${padding}px`}
        disabled={isExporting}
        onChange={(event) => onPaddingChange(Number(event.target.value))}
      />

      <div className="export-label">{t("filename")}</div>
      <div className="export-filename-row">
        <input
          type="text"
          name="exportFilename"
          autoComplete="off"
          className="export-filename-input"
          value={filename}
          aria-label={t("filename")}
          disabled={isExporting}
          onChange={(event) => onFilenameChange(event.target.value)}
        />
        <span className="export-ext">.{format}</span>
      </div>

      {errorMessage && <div className="export-format-hint" role="alert">{errorMessage}</div>}

      <div className="export-actions">
        <button className="export-btn-cancel" onClick={onClose} disabled={isExporting}>{t("cancel")}</button>
        <button className="export-btn-download" onClick={onDownload} disabled={isExporting || isPreviewLoading || isSettingsLoading}>
          {isExporting ? t("exporting") : t("download")}
        </button>
      </div>
    </div>
  );
}
