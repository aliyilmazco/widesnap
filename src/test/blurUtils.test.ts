import { afterEach, describe, expect, it, vi } from "vitest";
import { createObscuredRegion, createPixelatedRegion, createSmoothBlurRegion } from "@/editor/blurUtils";

function createSourceImage(width: number, height: number): HTMLCanvasElement {
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  return source;
}

function stubCanvasContext() {
  const context = {
    drawImage: vi.fn(),
    imageSmoothingEnabled: true,
    filter: "none",
    filtersAtDraw: [] as string[],
  };
  context.drawImage.mockImplementation(() => {
    context.filtersAtDraw.push(context.filter);
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D
  );
  return context;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createPixelatedRegion", () => {
  it("downscales then upscales the region with smoothing disabled", () => {
    const context = stubCanvasContext();
    const source = createSourceImage(100, 50);

    const result = createPixelatedRegion(source, 10, 20, 40, 20, 8);

    expect(result.width).toBe(40);
    expect(result.height).toBe(20);
    expect(context.imageSmoothingEnabled).toBe(false);
    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect(context.drawImage).toHaveBeenNthCalledWith(1, source, 10, 20, 40, 20, 0, 0, 5, 3);
    const downsampled = context.drawImage.mock.calls[1][0] as HTMLCanvasElement;
    expect(downsampled).toBeInstanceOf(HTMLCanvasElement);
    expect(downsampled).not.toBe(result);
    expect(context.drawImage).toHaveBeenNthCalledWith(2, downsampled, 0, 0, 5, 3, 0, 0, 40, 20);
  });

  it("normalizes negative region dimensions and clamps pixel size to at least 1", () => {
    const context = stubCanvasContext();
    const source = createSourceImage(100, 50);

    const result = createPixelatedRegion(source, 30, 10, -20, -10, 0.4);

    expect(result.width).toBe(20);
    expect(result.height).toBe(10);
    expect(context.drawImage).toHaveBeenNthCalledWith(1, source, 10, 0, 20, 10, 0, 0, 20, 10);
  });

  it("clamps the sampled region without stretching it across the requested output", () => {
    const context = stubCanvasContext();
    const source = createSourceImage(100, 50);

    const result = createPixelatedRegion(source, 90, 40, 40, 40, 8);

    expect(context.drawImage).toHaveBeenNthCalledWith(1, source, 90, 40, 10, 10, 0, 0, 2, 2);
    const downsampled = context.drawImage.mock.calls[1][0] as HTMLCanvasElement;
    expect(context.drawImage).toHaveBeenNthCalledWith(2, downsampled, 0, 0, 2, 2, 0, 0, 10, 10);
    expect(result.width).toBe(40);
    expect(result.height).toBe(40);
  });

  it("keeps source and destination pixels aligned when the region starts outside the image", () => {
    const context = stubCanvasContext();
    const source = createSourceImage(100, 50);

    createPixelatedRegion(source, -10, -5, 40, 20, 8);

    expect(context.drawImage).toHaveBeenNthCalledWith(1, source, 0, 0, 30, 15, 0, 0, 4, 2);
    const downsampled = context.drawImage.mock.calls[1][0] as HTMLCanvasElement;
    expect(context.drawImage).toHaveBeenNthCalledWith(2, downsampled, 0, 0, 4, 2, 10, 5, 30, 15);
  });

  it("returns an untouched canvas when the region lies outside the source", () => {
    const context = stubCanvasContext();
    const source = createSourceImage(100, 50);

    const result = createPixelatedRegion(source, 200, 10, 30, 20, 8);

    expect(result.width).toBe(30);
    expect(result.height).toBe(20);
    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it("fails closed when the output 2d context is unavailable", () => {
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(null);
    const source = createSourceImage(100, 50);

    expect(() => createPixelatedRegion(source, 0, 0, 10, 10, 4))
      .toThrow("pixelated output");

    expect(getContext).toHaveBeenCalledWith("2d");
  });

  it("fails closed when the pixelation downsample context is unavailable", () => {
    const context = { drawImage: vi.fn(), imageSmoothingEnabled: true };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValueOnce(context as unknown as CanvasRenderingContext2D)
      .mockReturnValueOnce(null);
    const source = createSourceImage(100, 50);

    expect(() => createPixelatedRegion(source, 0, 0, 10, 10, 4))
      .toThrow("pixelation downsample");
  });
});

describe("createSmoothBlurRegion", () => {
  it("draws an opaque pixelated safety backing before the filtered region", () => {
    const context = stubCanvasContext();
    const source = createSourceImage(100, 50);

    const result = createSmoothBlurRegion(source, 10, 20, 40, 20, 12);

    expect(result.width).toBe(40);
    expect(result.height).toBe(20);
    expect(context.drawImage).toHaveBeenCalledTimes(4);
    const safetyBacking = context.drawImage.mock.calls[2][0] as HTMLCanvasElement;
    expect(safetyBacking).toBeInstanceOf(HTMLCanvasElement);
    expect(safetyBacking).not.toBe(result);
    expect(context.drawImage).toHaveBeenNthCalledWith(3, safetyBacking, 0, 0);
    expect(context.drawImage).toHaveBeenNthCalledWith(4, source, 10, 20, 40, 20, 0, 0, 40, 20);
    expect(context.filtersAtDraw.slice(-2)).toEqual(["none", "blur(12px)"]);
    expect(context.filter).toBe("none");
  });

  it("fails closed when the smooth-blur output context is unavailable", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const source = createSourceImage(100, 50);

    expect(() => createSmoothBlurRegion(source, 0, 0, 10, 10, 4))
      .toThrow("smooth-blur output");
  });
});

describe("createObscuredRegion", () => {
  it("delegates to createPixelatedRegion when mode is pixelate", () => {
    const context = stubCanvasContext();
    const source = createSourceImage(100, 50);

    const result = createObscuredRegion(source, 10, 20, 40, 20, 8, "pixelate");

    expect(result.width).toBe(40);
    expect(result.height).toBe(20);
    expect(context.imageSmoothingEnabled).toBe(false);
  });

  it("delegates to createSmoothBlurRegion when mode is blur", () => {
    const context = stubCanvasContext();
    const source = createSourceImage(100, 50);

    const result = createObscuredRegion(source, 10, 20, 40, 20, 10, "blur");

    expect(result.width).toBe(40);
    expect(result.height).toBe(20);
    expect(context.drawImage).toHaveBeenCalledTimes(4);
  });
});
