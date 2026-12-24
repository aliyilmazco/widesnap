import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportFormat } from "@/shared/types";

const mockPdfOutput = vi.fn(() => new Blob(["pdf"], { type: "application/pdf" }));
const mockPdfAddImage = vi.fn();
const mockJsPDF = vi.fn(function MockJsPDF(
  this: { addImage: typeof mockPdfAddImage; output: typeof mockPdfOutput }
) {
  this.addImage = mockPdfAddImage;
  this.output = mockPdfOutput;
});

vi.mock("jspdf", () => ({
  jsPDF: mockJsPDF,
}));

function createMockStage() {
  const container = document.createElement("div");
  let width = 640;
  let height = 360;
  let scale = { x: 1, y: 1 };
  let position = { x: 0, y: 0 };

  return {
    container: () => container,
    width: vi.fn((value?: number) => {
      if (typeof value === "number") {
        width = value;
      }
      return width;
    }),
    height: vi.fn((value?: number) => {
      if (typeof value === "number") {
        height = value;
      }
      return height;
    }),
    scaleX: vi.fn(() => scale.x),
    scaleY: vi.fn(() => scale.y),
    x: vi.fn(() => position.x),
    y: vi.fn(() => position.y),
    scale: vi.fn((value: { x: number; y: number }) => {
      scale = value;
    }),
    position: vi.fn((value: { x: number; y: number }) => {
      position = value;
    }),
    batchDraw: vi.fn(),
    findOne: vi.fn(() => null),
    find: vi.fn(() => []),
    toDataURL: vi.fn(() => "data:image/png;base64,stage"),
  };
}

function createMockCanvasContext(): CanvasRenderingContext2D {
  return {
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arcTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    clip: vi.fn(),
    drawImage: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    scale: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
}

describe("export rendering paths", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });

    class MockImage {
      width = 640;
      height = 360;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }

    vi.stubGlobal("Image", MockImage);

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(createMockCanvasContext());
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,canvas");
    Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
      configurable: true,
      value: vi.fn((callback: BlobCallback, type?: string | null) => {
        callback(new Blob(["image"], { type: type ?? "image/png" }));
      }),
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:export"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("downloads image exports through chrome.downloads with a sanitized filename", async () => {
    const onChanged = {
      addListener: vi.fn((listener: (delta: chrome.downloads.DownloadDelta) => void) => {
        queueMicrotask(() => listener({ id: 12, state: { current: "complete" } }));
      }),
      removeListener: vi.fn(),
    };
    Object.assign(chrome.downloads, {
      download: vi.fn().mockResolvedValue(12),
      onChanged,
    });

    const { downloadExport } = await import("@/editor/export");
    await downloadExport(
      createMockStage() as never,
      { width: 640, height: 360 },
      ExportFormat.PNG,
      100,
      " review:shot?.png ",
      { presentation: "raw", padding: 0 }
    );

    expect(chrome.downloads.download).toHaveBeenCalledWith({
      url: "blob:export",
      filename: "review-shot.png",
      saveAs: true,
    });
    expect(onChanged.addListener).toHaveBeenCalledTimes(1);
  });

  it("creates PDF exports with a page size matching the rendered canvas", async () => {
    const { exportToPDF } = await import("@/editor/export");

    const blob = await exportToPDF(
      createMockStage() as never,
      { width: 640, height: 360 },
      { presentation: "paper", padding: 40 }
    );

    expect(blob.type).toBe("application/pdf");
    expect(mockJsPDF).toHaveBeenCalledWith(expect.objectContaining({
      orientation: "landscape",
      unit: "mm",
    }));
    expect(mockPdfAddImage).toHaveBeenCalledWith(
      "data:image/png;base64,canvas",
      "PNG",
      0,
      0,
      expect.any(Number),
      expect.any(Number)
    );
  });

  it("copies a PNG blob to the clipboard", async () => {
    const clipboardWrite = vi.fn().mockResolvedValue(undefined);
    class MockClipboardItem {
      constructor(public items: Record<string, Blob>) {}
    }
    vi.stubGlobal("ClipboardItem", MockClipboardItem);
    Object.assign(navigator, {
      clipboard: { write: clipboardWrite },
    });

    const { copyToClipboard } = await import("@/editor/export");
    await copyToClipboard(createMockStage() as never, { width: 640, height: 360 });

    expect(clipboardWrite).toHaveBeenCalledTimes(1);
    expect(clipboardWrite).toHaveBeenCalledWith([
      expect.objectContaining({
        items: { "image/png": expect.any(Blob) },
      }),
    ]);
  });
});
