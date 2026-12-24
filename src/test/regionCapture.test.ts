import { afterEach, describe, expect, it, vi } from "vitest";
import { captureRegionFromVisibleTab } from "@/background/regionCapture";
import { MessageType, type RegionSelectedMessage } from "@/shared/types";
import type { CaptureContext } from "@/background/captureContext";
import { MAX_STITCH_PIXELS } from "@/background/captureBudget";

const mockBlobToDataUrl = vi.fn().mockResolvedValue("data:image/png;base64,cropped");

vi.mock("@/shared/dataUrl", () => ({
  blobToDataUrl: (...args: unknown[]) => mockBlobToDataUrl(...args),
}));

const context: CaptureContext = Object.freeze({
  attemptId: "attempt-1",
  tabId: 42,
  windowId: 7,
  url: "https://example.com",
  title: "Example",
  incognito: false,
  createdAt: 1,
});

function createRegionMessage(
  overrides: Partial<RegionSelectedMessage> = {},
): RegionSelectedMessage {
  return {
    type: MessageType.REGION_SELECTED,
    attemptId: "attempt-1",
    documentToken: "document-1",
    region: { x: 10, y: 20, width: 100, height: 80 },
    viewport: { width: 400, height: 300, devicePixelRatio: 3 },
    ...overrides,
  };
}

function setupCanvas(bitmapWidth = 800, bitmapHeight = 600) {
  const drawImage = vi.fn();
  const convertToBlob = vi.fn().mockResolvedValue(
    new Blob(["fake"], { type: "image/png" }),
  );
  const offscreenCanvasCalls: Array<[number, number]> = [];
  class MockOffscreenCanvas {
    width: number;
    height: number;
    getContext = () => ({ drawImage });
    convertToBlob = convertToBlob;

    constructor(width: number, height: number) {
      offscreenCanvasCalls.push([width, height]);
      this.width = width;
      this.height = height;
    }
  }
  const imageBitmap = {
    close: vi.fn(),
    height: bitmapHeight,
    width: bitmapWidth,
  };

  vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      blob: () => Promise.resolve(new Blob(["source"])),
    }),
  );
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn().mockResolvedValue(imageBitmap),
  );

  return { drawImage, imageBitmap, offscreenCanvasCalls };
}

describe("regionCapture", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("derives crop scaling from the captured bitmap and reported viewport", async () => {
    const { drawImage, imageBitmap, offscreenCanvasCalls } = setupCanvas();
    const captureVisibleTab = vi.fn().mockResolvedValue(
      "data:image/png;base64,visible",
    );
    const verifyTarget = vi.fn().mockResolvedValue({});

    const result = await captureRegionFromVisibleTab(
      context,
      createRegionMessage(),
      captureVisibleTab,
      verifyTarget,
    );

    expect(result).toBe("data:image/png;base64,cropped");
    expect(captureVisibleTab).toHaveBeenCalledWith(7);
    expect(verifyTarget).toHaveBeenCalledTimes(2);
    expect(offscreenCanvasCalls).toEqual([[200, 160]]);
    expect(drawImage).toHaveBeenCalledWith(
      imageBitmap,
      20,
      40,
      200,
      160,
      0,
      0,
      200,
      160,
    );
    expect(imageBitmap.close).toHaveBeenCalled();
    expect(mockBlobToDataUrl).toHaveBeenCalledWith(expect.any(Blob));
  });

  it("uses independent horizontal and vertical viewport scales", async () => {
    const { drawImage, offscreenCanvasCalls } = setupCanvas(1000, 600);

    await captureRegionFromVisibleTab(
      context,
      createRegionMessage(),
      vi.fn().mockResolvedValue("data:image/png;base64,visible"),
      vi.fn().mockResolvedValue({}),
    );

    expect(offscreenCanvasCalls).toEqual([[250, 160]]);
    expect(drawImage.mock.calls[0].slice(1)).toEqual([
      25,
      40,
      250,
      160,
      0,
      0,
      250,
      160,
    ]);
  });

  it("rejects invalid viewport metadata without capturing", async () => {
    const captureVisibleTab = vi.fn();

    await expect(
      captureRegionFromVisibleTab(
        context,
        createRegionMessage({
          viewport: { width: 0, height: 300, devicePixelRatio: 1 },
        }),
        captureVisibleTab,
        vi.fn(),
      ),
    ).rejects.toThrow("outside the captured viewport");

    expect(captureVisibleTab).not.toHaveBeenCalled();
  });

  it("rejects a region that extends beyond the reported viewport", async () => {
    const captureVisibleTab = vi.fn();

    await expect(
      captureRegionFromVisibleTab(
        context,
        createRegionMessage({
          region: { x: 350, y: 20, width: 100, height: 80 },
        }),
        captureVisibleTab,
        vi.fn(),
      ),
    ).rejects.toThrow("outside the captured viewport");

    expect(captureVisibleTab).not.toHaveBeenCalled();
  });

  it("scales oversized region output within the shared pixel budget", async () => {
    const { drawImage, offscreenCanvasCalls } = setupCanvas(8000, 8000);

    await captureRegionFromVisibleTab(
      context,
      createRegionMessage({
        region: { x: 0, y: 0, width: 1000, height: 1000 },
        viewport: { width: 1000, height: 1000, devicePixelRatio: 8 },
      }),
      vi.fn().mockResolvedValue("data:image/png;base64,visible"),
      vi.fn().mockResolvedValue({}),
    );

    const [[outputWidth, outputHeight]] = offscreenCanvasCalls;
    expect(outputWidth * outputHeight).toBeLessThanOrEqual(
      MAX_STITCH_PIXELS,
    );
    expect(drawImage.mock.calls[0].slice(-2)).toEqual([
      outputWidth,
      outputHeight,
    ]);
  });
});
