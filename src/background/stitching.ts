import type { PageInfo } from "@/shared/types";
import { blobToDataUrl } from "@/shared/dataUrl";
import { log } from "@/shared/debug";
import { getCanvasScaleInfo, getCapturePlacementOffsets } from "./captureUtils";

const BITMAP_DECODE_BATCH_SIZE = 2;

export async function stitchCaptures(
  captures: string[],
  pageInfo: PageInfo,
  actualOffsets: number[],
  pristineCapture?: string
): Promise<string> {
  const { scrollHeight, clientHeight, devicePixelRatio, usesInnerScroll, containerRect } = pageInfo;

  const dpr = devicePixelRatio;
  const firstImg = await loadImageBitmap(captures[0]);
  let firstImgClosed = false;
  const closeFirstImage = () => {
    if (firstImgClosed) return;
    firstImg.close();
    firstImgClosed = true;
  };
  const vpPixelWidth = firstImg.width;
  const vpPixelHeight = firstImg.height;

  try {
    if (usesInnerScroll && containerRect) {
      const cTop = Math.round(containerRect.top * dpr);
      const cLeft = Math.round(containerRect.left * dpr);
      const cWidth = Math.round(containerRect.width * dpr);
      const cHeight = Math.round(containerRect.height * dpr);
      const totalContentH = Math.round(scrollHeight * dpr);
      const bottomStaticH = vpPixelHeight - cTop - cHeight;
      const canvasHeight = cTop + totalContentH + Math.max(0, bottomStaticH);
      const canvasScaleInfo = getCanvasScaleInfo(vpPixelWidth, canvasHeight);

      log.log(
        `Inner stitch: cRect(${cLeft},${cTop},${cWidth},${cHeight}), canvas=${vpPixelWidth}x${canvasHeight}, output=${canvasScaleInfo.width}x${canvasScaleInfo.height}`
      );

      const canvas = new OffscreenCanvas(canvasScaleInfo.width, canvasScaleInfo.height);
      const ctx = canvas.getContext("2d")!;
      ctx.scale(canvasScaleInfo.scale, canvasScaleInfo.scale);

      if (pristineCapture) {
        const pristineImg = await loadImageBitmap(pristineCapture);
        try {
          ctx.drawImage(pristineImg, 0, 0);
        } finally {
          pristineImg.close();
        }
        ctx.drawImage(firstImg, cLeft, cTop, cWidth, cHeight, cLeft, cTop, cWidth, cHeight);
      } else {
        ctx.drawImage(firstImg, 0, 0);
      }
      closeFirstImage();

      const innerPlacements = getCapturePlacementOffsets(actualOffsets, dpr, scrollHeight - clientHeight);
      await drawDecodedCaptureBatches(captures.slice(1), 1, (img, captureIndex) => {
        const destY = cTop + (innerPlacements[captureIndex] ?? captureIndex * cHeight);
        ctx.drawImage(img, cLeft, cTop, cWidth, cHeight, cLeft, destY, cWidth, cHeight);
      });

      const blob = await canvas.convertToBlob({ type: "image/png" });
      return blobToDataUrl(blob);
    }

    const canvasHeight = Math.round(scrollHeight * dpr);
    const canvasScaleInfo = getCanvasScaleInfo(vpPixelWidth, canvasHeight);

    log.log(
      `Page stitch: canvas=${vpPixelWidth}x${canvasHeight}, output=${canvasScaleInfo.width}x${canvasScaleInfo.height}`
    );

    const canvas = new OffscreenCanvas(canvasScaleInfo.width, canvasScaleInfo.height);
    const ctx = canvas.getContext("2d")!;
    ctx.scale(canvasScaleInfo.scale, canvasScaleInfo.scale);

    ctx.drawImage(firstImg, 0, 0);
    closeFirstImage();

    const placements = getCapturePlacementOffsets(actualOffsets, dpr, scrollHeight - clientHeight);
    await drawDecodedCaptureBatches(captures.slice(1), 1, (img, captureIndex) => {
      const yPos = placements[captureIndex] ?? captureIndex * Math.round(clientHeight * dpr);
      ctx.drawImage(img, 0, yPos);
    });

    const pristineOverlayHeight = Math.min(
      vpPixelHeight,
      Math.round((pageInfo.fixedTopOverlayHeight ?? 0) * dpr)
    );
    if (pristineCapture && pristineOverlayHeight > 0) {
      const pristineImg = await loadImageBitmap(pristineCapture);
      try {
        ctx.drawImage(
          pristineImg,
          0,
          0,
          vpPixelWidth,
          pristineOverlayHeight,
          0,
          0,
          vpPixelWidth,
          pristineOverlayHeight
        );
      } finally {
        pristineImg.close();
      }
    }

    const blob = await canvas.convertToBlob({ type: "image/png" });
    return blobToDataUrl(blob);
  } finally {
    closeFirstImage();
  }
}

async function drawDecodedCaptureBatches(
  dataUrls: string[],
  startIndex: number,
  draw: (bitmap: ImageBitmap, captureIndex: number) => void,
): Promise<void> {
  for (let offset = 0; offset < dataUrls.length; offset += BITMAP_DECODE_BATCH_SIZE) {
    const batch = await loadImageBitmapBatch(
      dataUrls.slice(offset, offset + BITMAP_DECODE_BATCH_SIZE),
    );
    try {
      batch.forEach((bitmap, batchIndex) => {
        draw(bitmap, startIndex + offset + batchIndex);
      });
    } finally {
      batch.forEach((bitmap) => bitmap.close());
    }
  }
}

async function loadImageBitmapBatch(dataUrls: string[]): Promise<ImageBitmap[]> {
  const results = await Promise.allSettled(dataUrls.map((dataUrl) => loadImageBitmap(dataUrl)));
  const bitmaps: ImageBitmap[] = [];
  let failed = false;
  let failure: unknown;

  results.forEach((result) => {
    if (result.status === "fulfilled") {
      bitmaps.push(result.value);
    } else if (!failed) {
      failed = true;
      failure = result.reason;
    }
  });

  if (failed) {
    bitmaps.forEach((bitmap) => bitmap.close());
    throw failure;
  }

  return bitmaps;
}

async function loadImageBitmap(dataUrl: string): Promise<ImageBitmap> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return createImageBitmap(blob);
}
