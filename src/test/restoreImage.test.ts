import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  resolveLoadableEditorImage,
  type ResolvedEditorImage,
} from "@/editor/restoreImage";

describe("resolveLoadableEditorImage", () => {
  const defaultSize = { width: 800, height: 600 };
  let loadImageSize: ReturnType<typeof vi.fn<(imageUrl: string) => Promise<{ width: number; height: number }>>>;

  beforeEach(() => {
    loadImageSize = vi.fn<(imageUrl: string) => Promise<{ width: number; height: number }>>().mockResolvedValue(defaultSize);
  });

  it("returns the first valid candidate", async () => {
    const result = await resolveLoadableEditorImage(
      ["https://a.png", "https://b.png"],
      loadImageSize
    );

    expect(result).toEqual({
      imageUrl: "https://a.png",
      imageSize: defaultSize,
    });
    // Should stop after the first success
    expect(loadImageSize).toHaveBeenCalledTimes(1);
  });

  it("skips null, undefined, and empty string candidates", async () => {
    const result = await resolveLoadableEditorImage(
      [null, undefined, "", "https://valid.png"],
      loadImageSize
    );

    expect(result).toEqual({
      imageUrl: "https://valid.png",
      imageSize: defaultSize,
    });
    expect(loadImageSize).toHaveBeenCalledTimes(1);
    expect(loadImageSize).toHaveBeenCalledWith("https://valid.png");
  });

  it("skips duplicate candidates", async () => {
    const result = await resolveLoadableEditorImage(
      ["https://dup.png", "https://dup.png", "https://dup.png"],
      loadImageSize
    );

    expect(result).toEqual({
      imageUrl: "https://dup.png",
      imageSize: defaultSize,
    });
    expect(loadImageSize).toHaveBeenCalledTimes(1);
  });

  it("falls through to next candidate when loadImageSize throws", async () => {
    loadImageSize
      .mockRejectedValueOnce(new Error("load failed"))
      .mockResolvedValueOnce({ width: 1024, height: 768 });

    const result = await resolveLoadableEditorImage(
      ["https://broken.png", "https://good.png"],
      loadImageSize
    );

    expect(result).toEqual({
      imageUrl: "https://good.png",
      imageSize: { width: 1024, height: 768 },
    });
    expect(loadImageSize).toHaveBeenCalledTimes(2);
  });

  it("returns null when all candidates fail", async () => {
    loadImageSize.mockRejectedValue(new Error("always fails"));

    const result = await resolveLoadableEditorImage(
      ["https://a.png", "https://b.png"],
      loadImageSize
    );

    expect(result).toBeNull();
  });

  it("returns null for an empty array", async () => {
    const result = await resolveLoadableEditorImage([], loadImageSize);

    expect(result).toBeNull();
    expect(loadImageSize).not.toHaveBeenCalled();
  });

  it("returns correct imageUrl and imageSize", async () => {
    const customSize = { width: 1920, height: 1080 };
    loadImageSize.mockResolvedValue(customSize);

    const result = await resolveLoadableEditorImage(
      ["https://hd.png"],
      loadImageSize
    );

    expect(result).not.toBeNull();
    const resolved = result as ResolvedEditorImage;
    expect(resolved.imageUrl).toBe("https://hd.png");
    expect(resolved.imageSize.width).toBe(1920);
    expect(resolved.imageSize.height).toBe(1080);
  });
});
