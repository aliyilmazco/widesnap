import type { ExportFormat } from "@/shared/types";
import type { ExportPresentation } from "@/shared/storage";
import { t } from "@/shared/i18n";

interface ExportPreviewPanelProps {
  outputSize: { width: number; height: number };
  format: ExportFormat;
  presentation: ExportPresentation;
  previewUrl: string | null;
  isPreviewLoading: boolean;
  previewPadding: number;
  exportModeLabel: string;
}

export function ExportPreviewPanel({
  outputSize,
  format,
  presentation,
  previewUrl,
  isPreviewLoading,
  previewPadding,
  exportModeLabel,
}: ExportPreviewPanelProps) {
  return (
    <div className="export-preview-panel">
      <div className="export-label">{t("livePreview")}</div>
      <div className={`export-preview-shell export-preview-shell-${presentation}`}>
        <div className="export-preview-meta">
          <div>
            <div className="export-preview-kicker">{exportModeLabel}</div>
            <div className="export-preview-title">
              {outputSize.width} × {outputSize.height}
            </div>
          </div>
          <div className="export-preview-badge">{format.toUpperCase()}</div>
        </div>
        <div
          className="export-preview-stage"
          aria-busy={isPreviewLoading}
          aria-label={t("livePreview")}
        >
          {previewUrl ? (
            <img
              className="export-preview-render"
              src={previewUrl}
              alt={t("renderedExportPreview")}
              width={outputSize.width}
              height={outputSize.height}
              style={{ objectFit: "contain" }}
            />
          ) : (
            <div
              className={`export-preview-frame export-preview-frame-${presentation}`}
              style={{ padding: `${presentation === "raw" ? previewPadding * 0.45 : previewPadding}px` }}
            >
              <div className={`export-preview-canvas export-preview-canvas-${presentation}`}>
                <div className="export-preview-toolbar">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="export-preview-surface">
                  <div className="export-preview-image" />
                  <div className="export-preview-callout export-preview-callout-primary" />
                  <div className="export-preview-callout export-preview-callout-secondary" />
                </div>
              </div>
            </div>
          )}
          {isPreviewLoading && (
            <div className="export-preview-loading" role="status" aria-live="polite">
              {t("renderingPreview")}
            </div>
          )}
          <span className="sr-only">
            {previewUrl ? t("previewStatusLive") : t("previewStatusFallback")}
          </span>
        </div>
      </div>
    </div>
  );
}
