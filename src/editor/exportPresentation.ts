import type { ExportPresentation } from "@/shared/storage";

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.arcTo(x + width, y, x + width, y + height, safeRadius);
  ctx.arcTo(x + width, y + height, x, y + height, safeRadius);
  ctx.arcTo(x, y + height, x, y, safeRadius);
  ctx.arcTo(x, y, x + width, y, safeRadius);
  ctx.closePath();
}

function drawStudioBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#0f172a");
  gradient.addColorStop(0.55, "#12263f");
  gradient.addColorStop(1, "#3b1f14");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.globalAlpha = 0.2;
  ctx.fillStyle = "#f97316";
  ctx.beginPath();
  ctx.arc(width * 0.16, height * 0.22, Math.max(width, height) * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fdba74";
  ctx.beginPath();
  ctx.arc(width * 0.86, height * 0.16, Math.max(width, height) * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawPaperBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#f7f2e8");
  gradient.addColorStop(1, "#ece8e0");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(41, 53, 72, 0.06)";
  ctx.lineWidth = 1;
  for (let y = 14; y < height; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

function drawSpotlightBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const gradient = ctx.createRadialGradient(
    width * 0.22,
    height * 0.18,
    width * 0.08,
    width * 0.55,
    height * 0.54,
    Math.max(width, height) * 0.9
  );
  gradient.addColorStop(0, "#ffe4c7");
  gradient.addColorStop(0.24, "#ffb36b");
  gradient.addColorStop(0.58, "#7c2d12");
  gradient.addColorStop(1, "#120f1f");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.globalAlpha = 0.18;
  ctx.fillStyle = "#fff7ed";
  ctx.beginPath();
  ctx.ellipse(width * 0.72, height * 0.2, width * 0.16, height * 0.12, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fb923c";
  ctx.beginPath();
  ctx.ellipse(width * 0.18, height * 0.82, width * 0.18, height * 0.12, 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export function drawPresentationBackground(
  ctx: CanvasRenderingContext2D,
  presentation: ExportPresentation,
  width: number,
  height: number
): void {
  if (presentation === "studio") {
    drawStudioBackground(ctx, width, height);
  } else if (presentation === "paper") {
    drawPaperBackground(ctx, width, height);
  } else if (presentation === "spotlight") {
    drawSpotlightBackground(ctx, width, height);
  }
}

export function drawWindowControls(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
): void {
  const dotRadius = Math.max(3, 5 * scale);
  const gap = Math.max(5, 7 * scale);
  const startX = x + Math.max(10, 16 * scale);
  const startY = y + Math.max(10, 14 * scale);

  const colors = ["#ff5f56", "#ffbd2e", "#27c93f"];
  colors.forEach((color, i) => {
    ctx.beginPath();
    ctx.arc(startX + i * (dotRadius * 2 + gap), startY, dotRadius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(0, 0, 0, 0.15)";
    ctx.lineWidth = 0.5;
    ctx.stroke();
  });
}

export function drawExportImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  options: { x: number; y: number; scale: number; presentation: ExportPresentation }
): void {
  const { x, y, scale, presentation } = options;
  const framed = presentation !== "raw";

  if (!framed) {
    ctx.drawImage(img, x, y);
    return;
  }

  const radius = Math.max(4, 24 * scale);
  const shadowBlurBase = presentation === "studio" || presentation === "spotlight" ? 36 : 18;
  const shadowOffsetBase = presentation === "studio" || presentation === "spotlight" ? 18 : 10;
  ctx.save();
  ctx.shadowColor =
    presentation === "studio"
      ? "rgba(15, 23, 42, 0.45)"
      : presentation === "spotlight"
        ? "rgba(8, 10, 24, 0.5)"
        : "rgba(120, 127, 138, 0.18)";
  ctx.shadowBlur = Math.max(2, shadowBlurBase * scale);
  ctx.shadowOffsetY = Math.max(1, shadowOffsetBase * scale);
  ctx.fillStyle = presentation === "paper" ? "#ffffff" : "#0f172a";
  roundedRect(ctx, x, y, img.width, img.height, radius);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRect(ctx, x, y, img.width, img.height, radius);
  ctx.clip();
  ctx.drawImage(img, x, y);
  ctx.restore();

  if (presentation === "studio" || presentation === "spotlight") {
    ctx.save();
    drawWindowControls(ctx, x, y, scale);
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle =
    presentation === "paper"
      ? "rgba(15, 23, 42, 0.08)"
      : "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1;
  roundedRect(ctx, x, y, img.width, img.height, radius);
  ctx.stroke();
  ctx.restore();
}
