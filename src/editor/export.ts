import type Konva from "konva";
import { jsPDF } from "jspdf";
import { ExportFormat } from "@/shared/types";
import type { ExportPresentation } from "@/shared/storage";
import { t } from "@/shared/i18n";
import { downloadBlob } from "./exportDownload";
import { drawExportImage, drawPresentationBackground } from "./exportPresentation";
import { clampRenderScale, loadStageImage, type ExportBounds } from "./exportStageCapture";

export interface ExportAppearance {
  presentation: ExportPresentation;
  padding: number;
}

export type { ExportBounds } from "./exportStageCapture";

const EXPORT_EXTENSION_PATTERN = /\.(png|jpe?g|webp|pdf)$/i;
// eslint-disable-next-line no-control-regex -- intentionally strip ASCII control chars (NUL..US) which are invalid in every filesystem
const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g;

function getMimeType(format: ExportFormat): string {
  switch (format) {
    case ExportFormat.PNG:
      return "image/png";
    case ExportFormat.JPG:
      return "image/jpeg";
    case ExportFormat.WebP:
      return "image/webp";
    default:
      return "image/png";
  }
}

export function sanitizeExportFilename(filename: string): string {
  const normalized = filename
    .replace(INVALID_FILENAME_CHARS, "-")
    .replace(/\s+/g, " ")
    .trim();

  return normalized
    .replace(EXPORT_EXTENSION_PATTERN, "")
    .replace(/^[.\s-]+|[.\s-]+$/g, "");
}

function getDownloadFilename(filename: string, format: ExportFormat): string {
  const safeBaseName = sanitizeExportFilename(filename);

  if (!safeBaseName) {
    throw new Error(t("invalidExportFilename"));
  }

  return `${safeBaseName}.${format}`;
}

export function getExportPreviewScale(
  bounds: ExportBounds,
  appearance: ExportAppearance,
  maxDimension = 560
): number {
  const safeMax = Math.max(120, Math.round(maxDimension));
  const padding = Math.max(0, Math.round(appearance.padding));
  const width = Math.max(1, Math.round(bounds.width) + padding * 2);
  const height = Math.max(1, Math.round(bounds.height) + padding * 2);

  return clampRenderScale(safeMax / Math.max(width, height));
}

async function renderStageToCanvas(
  stage: Konva.Stage,
  bounds: ExportBounds,
  appearance: ExportAppearance,
  renderScale = 1
): Promise<HTMLCanvasElement> {
  const scale = clampRenderScale(renderScale);
  const img = await loadStageImage(stage, bounds, scale);
  const padding = Math.max(0, Math.round(appearance.padding * scale));
  const canvas = document.createElement("canvas");
  canvas.width = img.width + padding * 2;
  canvas.height = img.height + padding * 2;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error(t("exportCanvasFailed"));
  }

  drawPresentationBackground(ctx, appearance.presentation, canvas.width, canvas.height);
  drawExportImage(ctx, img, {
    x: padding,
    y: padding,
    scale,
    presentation: appearance.presentation,
  });

  return canvas;
}

export async function createExportPreviewDataUrl(
  stage: Konva.Stage,
  bounds: ExportBounds,
  appearance: ExportAppearance,
  maxDimension = 560
): Promise<string> {
  const previewScale = getExportPreviewScale(bounds, appearance, maxDimension);
  const canvas = await renderStageToCanvas(stage, bounds, appearance, previewScale);
  return canvas.toDataURL("image/png");
}

function canvasToBlob(canvas: HTMLCanvasElement, format: ExportFormat, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        reject(new Error(t("exportBlobFailed")));
      },
      getMimeType(format),
      quality / 100
    );
  });
}

export async function exportToBlob(
  stage: Konva.Stage,
  bounds: ExportBounds,
  format: ExportFormat,
  quality: number,
  appearance: ExportAppearance
): Promise<Blob> {
  const canvas = await renderStageToCanvas(stage, bounds, appearance);
  return canvasToBlob(canvas, format, quality);
}

export async function exportToPDF(
  stage: Konva.Stage,
  bounds: ExportBounds,
  appearance: ExportAppearance
): Promise<Blob> {
  const canvas = await renderStageToCanvas(stage, bounds, appearance);
  const dataUrl = canvas.toDataURL("image/png");

  const pxToMm = 0.264583;
  const pdfWidth = canvas.width * pxToMm;
  const pdfHeight = canvas.height * pxToMm;

  const orientation = pdfWidth > pdfHeight ? "landscape" : "portrait";
  const pdf = new jsPDF({
    orientation,
    unit: "mm",
    format: [pdfWidth, pdfHeight],
  });

  pdf.addImage(dataUrl, "PNG", 0, 0, pdfWidth, pdfHeight);
  return pdf.output("blob");
}

export async function downloadExport(
  stage: Konva.Stage,
  bounds: ExportBounds,
  format: ExportFormat,
  quality: number,
  filename: string,
  appearance: ExportAppearance
): Promise<void> {
  const downloadFilename = getDownloadFilename(filename, format);
  const blob = format === ExportFormat.PDF
    ? await exportToPDF(stage, bounds, appearance)
    : await exportToBlob(stage, bounds, format, quality, appearance);

  const outcome = await downloadBlob(blob, downloadFilename);
  if (outcome.state === "interrupted") {
    throw new Error(t("downloadInterrupted"));
  }
  if (outcome.state === "unverified") {
    throw new Error(t("downloadUnverified"));
  }
}

export async function copyToClipboard(stage: Konva.Stage, bounds: ExportBounds): Promise<void> {
  const blob = await exportToBlob(stage, bounds, ExportFormat.PNG, 100, {
    presentation: "raw",
    padding: 0,
  });

  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": blob }),
  ]);
}
