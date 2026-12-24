interface RegionSampleGeometry {
  outputWidth: number;
  outputHeight: number;
  sourceX: number;
  sourceY: number;
  sourceWidth: number;
  sourceHeight: number;
  destinationX: number;
  destinationY: number;
}

function requireCanvasContext(
  canvas: HTMLCanvasElement,
  purpose: string,
): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error(`Unable to create the ${purpose} 2d canvas context.`);
  }
  return context;
}

function resolveRegionSampleGeometry(
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  regionX: number,
  regionY: number,
  regionWidth: number,
  regionHeight: number,
): RegionSampleGeometry {
  const outputWidth = Math.max(1, Math.round(Math.abs(regionWidth)));
  const outputHeight = Math.max(1, Math.round(Math.abs(regionHeight)));
  const normalizedX = Math.round(regionWidth < 0 ? regionX + regionWidth : regionX);
  const normalizedY = Math.round(regionHeight < 0 ? regionY + regionHeight : regionY);
  const imageWidth = Math.max(0, Math.round(sourceImage.width));
  const imageHeight = Math.max(0, Math.round(sourceImage.height));
  const sourceX = Math.min(imageWidth, Math.max(0, normalizedX));
  const sourceY = Math.min(imageHeight, Math.max(0, normalizedY));
  const sourceRight = Math.min(
    imageWidth,
    Math.max(0, normalizedX + outputWidth),
  );
  const sourceBottom = Math.min(
    imageHeight,
    Math.max(0, normalizedY + outputHeight),
  );

  return {
    outputWidth,
    outputHeight,
    sourceX,
    sourceY,
    sourceWidth: Math.max(0, sourceRight - sourceX),
    sourceHeight: Math.max(0, sourceBottom - sourceY),
    destinationX: sourceX - normalizedX,
    destinationY: sourceY - normalizedY,
  };
}

/**
 * Creates a pixelated version of a region from the source image.
 * Used by the blur tool to obscure sensitive content.
 */
export function createPixelatedRegion(
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  regionX: number,
  regionY: number,
  regionWidth: number,
  regionHeight: number,
  pixelSize: number,
): HTMLCanvasElement {
  const geometry = resolveRegionSampleGeometry(
    sourceImage,
    regionX,
    regionY,
    regionWidth,
    regionHeight,
  );
  const effectivePixelSize = Math.max(1, Math.round(pixelSize));

  const canvas = document.createElement("canvas");
  canvas.width = geometry.outputWidth;
  canvas.height = geometry.outputHeight;
  const ctx = requireCanvasContext(canvas, "pixelated output");
  if (geometry.sourceWidth <= 0 || geometry.sourceHeight <= 0) return canvas;

  const smallW = Math.max(1, Math.ceil(geometry.sourceWidth / effectivePixelSize));
  const smallH = Math.max(1, Math.ceil(geometry.sourceHeight / effectivePixelSize));
  const downsampled = document.createElement("canvas");
  downsampled.width = smallW;
  downsampled.height = smallH;
  const downsampledContext = requireCanvasContext(
    downsampled,
    "pixelation downsample",
  );

  downsampledContext.drawImage(
    sourceImage,
    geometry.sourceX,
    geometry.sourceY,
    geometry.sourceWidth,
    geometry.sourceHeight,
    0,
    0,
    smallW,
    smallH,
  );

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    downsampled,
    0,
    0,
    smallW,
    smallH,
    geometry.destinationX,
    geometry.destinationY,
    geometry.sourceWidth,
    geometry.sourceHeight,
  );

  return canvas;
}

/**
 * Creates a smoothly blurred version of a region from the source image.
 */
export function createSmoothBlurRegion(
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  regionX: number,
  regionY: number,
  regionWidth: number,
  regionHeight: number,
  blurRadius: number,
): HTMLCanvasElement {
  const geometry = resolveRegionSampleGeometry(
    sourceImage,
    regionX,
    regionY,
    regionWidth,
    regionHeight,
  );
  const effectiveRadius = Math.max(1, Math.round(blurRadius));

  const canvas = document.createElement("canvas");
  canvas.width = geometry.outputWidth;
  canvas.height = geometry.outputHeight;
  const ctx = requireCanvasContext(canvas, "smooth-blur output");
  if (geometry.sourceWidth <= 0 || geometry.sourceHeight <= 0) return canvas;

  const safetyBacking = createPixelatedRegion(
    sourceImage,
    regionX,
    regionY,
    regionWidth,
    regionHeight,
    Math.max(4, effectiveRadius),
  );
  ctx.drawImage(safetyBacking, 0, 0);

  ctx.filter = `blur(${effectiveRadius}px)`;
  ctx.drawImage(
    sourceImage,
    geometry.sourceX,
    geometry.sourceY,
    geometry.sourceWidth,
    geometry.sourceHeight,
    geometry.destinationX,
    geometry.destinationY,
    geometry.sourceWidth,
    geometry.sourceHeight,
  );
  ctx.filter = "none";

  return canvas;
}

/**
 * Creates an obscured (blurred or pixelated) region based on specified mode.
 */
export function createObscuredRegion(
  sourceImage: HTMLImageElement | HTMLCanvasElement,
  regionX: number,
  regionY: number,
  regionWidth: number,
  regionHeight: number,
  intensity: number,
  mode: "blur" | "pixelate" = "pixelate",
): HTMLCanvasElement {
  if (mode === "blur") {
    return createSmoothBlurRegion(sourceImage, regionX, regionY, regionWidth, regionHeight, intensity);
  }
  return createPixelatedRegion(sourceImage, regionX, regionY, regionWidth, regionHeight, intensity);
}
