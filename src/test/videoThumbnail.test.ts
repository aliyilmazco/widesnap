import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createVideoThumbnail,
  VIDEO_THUMBNAIL_HEIGHT,
  VIDEO_THUMBNAIL_WIDTH,
} from "@/offscreen/videoThumbnail";

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  vi.restoreAllMocks();
});

describe("video thumbnail", () => {
  it("creates a bounded JPEG preview from the first decodable frame", async () => {
    const video = document.createElement("video");
    const canvas = document.createElement("canvas");
    const context = {
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      fillStyle: "",
    } as unknown as CanvasRenderingContext2D;
    Object.defineProperties(video, {
      load: { configurable: true, value: vi.fn() },
      pause: { configurable: true, value: vi.fn() },
      readyState: { configurable: true, value: HTMLMediaElement.HAVE_CURRENT_DATA },
      videoHeight: { configurable: true, value: 1080 },
      videoWidth: { configurable: true, value: 1920 },
    });
    Object.defineProperties(canvas, {
      getContext: { configurable: true, value: vi.fn(() => context) },
      toDataURL: {
        configurable: true,
        value: vi.fn(() => "data:image/jpeg;base64,thumbnail"),
      },
    });
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName, options) => {
      if (tagName === "video") return video;
      if (tagName === "canvas") return canvas;
      return createElement(tagName, options);
    });
    URL.createObjectURL = vi.fn(() => "blob:recording");
    URL.revokeObjectURL = vi.fn();

    await expect(createVideoThumbnail(new Blob(["video"], { type: "video/webm" })))
      .resolves.toBe("data:image/jpeg;base64,thumbnail");

    expect(canvas.width).toBe(VIDEO_THUMBNAIL_WIDTH);
    expect(canvas.height).toBe(VIDEO_THUMBNAIL_HEIGHT);
    expect(context.drawImage).toHaveBeenCalledWith(
      video,
      0,
      0,
      VIDEO_THUMBNAIL_WIDTH,
      VIDEO_THUMBNAIL_HEIGHT,
    );
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:recording");
  });

  it("returns null when a preview cannot be rendered", async () => {
    const video = document.createElement("video");
    const canvas = document.createElement("canvas");
    Object.defineProperties(video, {
      load: { configurable: true, value: vi.fn() },
      pause: { configurable: true, value: vi.fn() },
      readyState: { configurable: true, value: HTMLMediaElement.HAVE_CURRENT_DATA },
      videoHeight: { configurable: true, value: 720 },
      videoWidth: { configurable: true, value: 1280 },
    });
    Object.defineProperty(canvas, "getContext", {
      configurable: true,
      value: vi.fn(() => null),
    });
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName, options) => {
      if (tagName === "video") return video;
      if (tagName === "canvas") return canvas;
      return createElement(tagName, options);
    });
    URL.createObjectURL = vi.fn(() => "blob:recording");
    URL.revokeObjectURL = vi.fn();

    await expect(createVideoThumbnail(new Blob(["video"]))).resolves.toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:recording");
  });
});
