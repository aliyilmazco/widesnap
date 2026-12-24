import { blobToDataUrl } from "@/shared/dataUrl";
import type { RegionSelectedMessage } from "@/shared/types";
import {
  assertCaptureTargetActive,
  type CaptureContext,
} from "./captureContext";
import { getCanvasScaleInfo } from "./captureUtils";

export async function captureRegionFromVisibleTab(
  context: CaptureContext,
  message: RegionSelectedMessage,
  captureVisibleTab: (windowId: number) => Promise<string>,
  verifyTarget: (context: CaptureContext) => Promise<chrome.tabs.Tab> = assertCaptureTargetActive,
): Promise<string> {
  validateRegionMessage(message);

  await verifyTarget(context);
  const dataUrl = await captureVisibleTab(context.windowId);
  await verifyTarget(context);
  const img = await loadImageBitmap(dataUrl);
  try {
    if (
      !Number.isFinite(img.width) ||
      !Number.isFinite(img.height) ||
      img.width <= 0 ||
      img.height <= 0
    ) {
      throw new Error("Captured viewport has invalid dimensions.");
    }

    const scaleX = img.width / message.viewport.width;
    const scaleY = img.height / message.viewport.height;
    const sourceLeft = Math.round(message.region.x * scaleX);
    const sourceTop = Math.round(message.region.y * scaleY);
    const sourceRight = Math.round(
      (message.region.x + message.region.width) * scaleX,
    );
    const sourceBottom = Math.round(
      (message.region.y + message.region.height) * scaleY,
    );
    const sourceWidth = sourceRight - sourceLeft;
    const sourceHeight = sourceBottom - sourceTop;

    if (sourceWidth <= 0 || sourceHeight <= 0) {
      throw new Error("Selected region is too small to capture.");
    }

    const output = getCanvasScaleInfo(sourceWidth, sourceHeight);
    const canvas = new OffscreenCanvas(output.width, output.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not create region capture canvas.");
    ctx.drawImage(
      img,
      sourceLeft,
      sourceTop,
      sourceWidth,
      sourceHeight,
      0,
      0,
      output.width,
      output.height,
    );

    const blob = await canvas.convertToBlob({ type: "image/png" });
    return blobToDataUrl(blob);
  } finally {
    img.close();
  }
}

async function loadImageBitmap(dataUrl: string): Promise<ImageBitmap> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return createImageBitmap(blob);
}

function validateRegionMessage(message: RegionSelectedMessage): void {
  const { region, viewport } = message;
  const regionValues = [region.x, region.y, region.width, region.height];
  const viewportValues = [
    viewport.width,
    viewport.height,
    viewport.devicePixelRatio,
  ];

  if (
    regionValues.some((value) => !Number.isFinite(value)) ||
    viewportValues.some((value) => !Number.isFinite(value)) ||
    region.x < 0 ||
    region.y < 0 ||
    region.width <= 0 ||
    region.height <= 0 ||
    viewport.width <= 0 ||
    viewport.height <= 0 ||
    viewport.devicePixelRatio <= 0 ||
    region.x + region.width > viewport.width ||
    region.y + region.height > viewport.height
  ) {
    throw new Error("Selected region is outside the captured viewport.");
  }
}
