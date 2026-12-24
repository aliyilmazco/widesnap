import { afterEach, describe, expect, it, vi } from "vitest";
import { cropImageDataUrl, loadImageElement } from "@/editor/imageUtils";
import { t } from "@/shared/i18n";

class MockImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  #src = "";

  set src(value: string) {
    this.#src = value;
    queueMicrotask(() => {
      if (value.includes("bad")) {
        this.onerror?.();
      } else {
        this.onload?.();
      }
    });
  }

  get src() {
    return this.#src;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loadImageElement", () => {
  it("resolves with the image once it loads", async () => {
    vi.stubGlobal("Image", MockImage);
    const img = await loadImageElement("good.png");
    expect(img).toBeInstanceOf(MockImage);
  });

  it("rejects with the provided message when the image fails to load", async () => {
    vi.stubGlobal("Image", MockImage);
    await expect(loadImageElement("bad.png", "boom")).rejects.toThrow("boom");
  });
});

describe("cropImageDataUrl", () => {
  it("draws the cropped region and returns a PNG data URL", async () => {
    vi.stubGlobal("Image", MockImage);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,mock");

    const result = await cropImageDataUrl("good.png", { x: 5, y: 8, w: 40, h: 20 });

    expect(result).toBe("data:image/png;base64,mock");
    expect(drawImage).toHaveBeenCalledWith(expect.any(MockImage), 5, 8, 40, 20, 0, 0, 40, 20);
  });

  it("throws when the canvas 2D context is unavailable", async () => {
    vi.stubGlobal("Image", MockImage);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    await expect(cropImageDataUrl("good.png", { x: 0, y: 0, w: 10, h: 10 })).rejects.toThrow(
      t("cropCanvasFailed"),
    );
  });
});
