import type { CropRect } from "./crop";

import { t } from "@/shared/i18n";

export async function loadImageElement(url: string, errorMessage = t("imageLoadFailed")): Promise<HTMLImageElement> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(errorMessage));
    img.src = url;
  });

  return img;
}

export async function cropImageDataUrl(imageUrl: string, rect: CropRect): Promise<string> {
  const img = await loadImageElement(imageUrl, t("cropImageLoadFailed"));
  const canvas = document.createElement("canvas");
  canvas.width = rect.w;
  canvas.height = rect.h;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error(t("cropCanvasFailed"));
  }

  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  return canvas.toDataURL("image/png");
}
