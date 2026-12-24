import { describe, expect, it } from "vitest";
import { getExportPreviewScale, sanitizeExportFilename } from "@/editor/export";

describe("export preview scale", () => {
  it("does not upscale already small outputs", () => {
    expect(
      getExportPreviewScale(
        { width: 480, height: 320 },
        { presentation: "raw", padding: 0 },
        560
      )
    ).toBe(1);
  });

  it("scales down large framed outputs based on the final exported size", () => {
    expect(
      getExportPreviewScale(
        { width: 2000, height: 1000 },
        { presentation: "studio", padding: 100 },
        550
      )
    ).toBeCloseTo(0.25, 5);
  });

  it("clamps maxDimension to at least 120", () => {
    // maxDimension=50 should be raised to 120, bounds=200x200, padding=0 => 120/200 = 0.6
    expect(
      getExportPreviewScale(
        { width: 200, height: 200 },
        { presentation: "raw", padding: 0 },
        50
      )
    ).toBeCloseTo(0.6, 5);
  });

  it("uses the larger dimension (height) when height exceeds width", () => {
    // bounds 400x800 + padding 0 => max dim = 800, scale = 560/800 = 0.7
    expect(
      getExportPreviewScale(
        { width: 400, height: 800 },
        { presentation: "raw", padding: 0 },
        560
      )
    ).toBeCloseTo(0.7, 5);
  });

  it("accounts for padding on both sides in size calculation", () => {
    // bounds 500x500, padding 50 => total = 600x600, scale = 560/600
    const scale = getExportPreviewScale(
      { width: 500, height: 500 },
      { presentation: "studio", padding: 50 },
      560
    );
    expect(scale).toBeCloseTo(560 / 600, 4);
  });

  it("treats negative padding as zero", () => {
    // negative padding => clamped to 0, so 560/800 = 0.7
    expect(
      getExportPreviewScale(
        { width: 800, height: 600 },
        { presentation: "raw", padding: -20 },
        560
      )
    ).toBeCloseTo(0.7, 5);
  });

  it("handles near-zero bounds by clamping to at least 1px", () => {
    // bounds 0x0, padding 0 => 1x1, scale = 560/1 => clamped to 1
    expect(
      getExportPreviewScale(
        { width: 0, height: 0 },
        { presentation: "raw", padding: 0 },
        560
      )
    ).toBe(1);
  });
});

describe("sanitizeExportFilename", () => {
  it("sanitizes invalid download filename characters and strips duplicate extensions", () => {
    expect(sanitizeExportFilename(' review:landing/page?.png ')).toBe("review-landing-page");
  });

  it("returns an empty string when the filename has no valid basename", () => {
    expect(sanitizeExportFilename(' .png ')).toBe("");
  });

  it("strips known image/pdf extensions from the end", () => {
    expect(sanitizeExportFilename("screenshot.jpg")).toBe("screenshot");
    expect(sanitizeExportFilename("document.pdf")).toBe("document");
    expect(sanitizeExportFilename("photo.webp")).toBe("photo");
    expect(sanitizeExportFilename("image.jpeg")).toBe("image");
  });

  it("preserves non-image extensions", () => {
    expect(sanitizeExportFilename("data.csv")).toBe("data.csv");
    expect(sanitizeExportFilename("notes.txt")).toBe("notes.txt");
  });

  it("collapses multiple spaces into one", () => {
    expect(sanitizeExportFilename("my   screenshot   file")).toBe("my screenshot file");
  });

  it("replaces all invalid filename characters with hyphens", () => {
    expect(sanitizeExportFilename('file<>:"/\\|?*name')).toBe("file---------name");
  });

  it("strips leading and trailing dots, spaces, and hyphens from the result", () => {
    expect(sanitizeExportFilename("---hello---")).toBe("hello");
    expect(sanitizeExportFilename("...hello...")).toBe("hello");
  });

  it("returns empty string for a filename composed only of invalid chars", () => {
    expect(sanitizeExportFilename(':<>"/\\|?*')).toBe("");
  });

  it("handles an already-clean filename", () => {
    expect(sanitizeExportFilename("clean-name")).toBe("clean-name");
  });

  it("handles an empty string", () => {
    expect(sanitizeExportFilename("")).toBe("");
  });

  it("is case-insensitive when stripping extensions", () => {
    expect(sanitizeExportFilename("Screenshot.PNG")).toBe("Screenshot");
    expect(sanitizeExportFilename("Photo.JPG")).toBe("Photo");
  });
});
