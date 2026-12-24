import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stitchCaptures } from "@/background/stitching";
import type { PageInfo } from "@/shared/types";

interface MockBitmap {
  width: number;
  height: number;
  close: ReturnType<typeof vi.fn>;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

class MockOffscreenCanvas {
  static instances: MockOffscreenCanvas[] = [];

  readonly context = {
    drawImage: vi.fn(),
    scale: vi.fn(),
  };

  readonly convertToBlob = vi.fn(async () => new Blob(["stitched"], { type: "image/png" }));

  constructor(
    readonly width: number,
    readonly height: number
  ) {
    MockOffscreenCanvas.instances.push(this);
  }

  getContext(type: string) {
    return type === "2d" ? this.context : null;
  }
}

const bitmapQueue: MockBitmap[] = [];

function queueBitmap(width: number, height: number): MockBitmap {
  const bitmap = { width, height, close: vi.fn() };
  bitmapQueue.push(bitmap);
  return bitmap;
}

function stubCanvasApis(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      blob: async () => new Blob(["image"], { type: "image/png" }),
    }))
  );
  vi.stubGlobal("createImageBitmap", vi.fn(async () => {
    const bitmap = bitmapQueue.shift();
    if (!bitmap) {
      throw new Error("No queued bitmap");
    }
    return bitmap;
  }));
  vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);
}

describe("stitchCaptures", () => {
  beforeEach(() => {
    MockOffscreenCanvas.instances = [];
    bitmapQueue.length = 0;
    stubCanvasApis();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stitches document captures at normalized scroll offsets and reapplies the pristine top overlay", async () => {
    const first = queueBitmap(800, 600);
    const second = queueBitmap(800, 600);
    const pristine = queueBitmap(800, 600);
    const pageInfo: PageInfo = {
      clientHeight: 600,
      clientWidth: 800,
      devicePixelRatio: 1,
      scrollHeight: 1200,
      scrollWidth: 800,
      usesInnerScroll: false,
      fixedTopOverlayHeight: 72,
    };

    const result = await stitchCaptures(["data:first", "data:second"], pageInfo, [0, 590], "data:pristine");

    expect(result).toBe("data:image/png;base64,c3RpdGNoZWQ=");
    expect(MockOffscreenCanvas.instances[0]).toMatchObject({ width: 800, height: 1200 });
    expect(MockOffscreenCanvas.instances[0].context.scale).toHaveBeenCalledWith(1, 1);
    expect(MockOffscreenCanvas.instances[0].context.drawImage).toHaveBeenNthCalledWith(1, first, 0, 0);
    expect(MockOffscreenCanvas.instances[0].context.drawImage).toHaveBeenNthCalledWith(2, second, 0, 590);
    expect(MockOffscreenCanvas.instances[0].context.drawImage).toHaveBeenNthCalledWith(
      3,
      pristine,
      0,
      0,
      800,
      72,
      0,
      0,
      800,
      72
    );
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(second.close).toHaveBeenCalledTimes(1);
    expect(pristine.close).toHaveBeenCalledTimes(1);
  });

  it("stitches inner-scroll captures inside the detected container rect", async () => {
    const first = queueBitmap(800, 600);
    const pristine = queueBitmap(800, 600);
    const second = queueBitmap(800, 600);
    const pageInfo: PageInfo = {
      clientHeight: 400,
      clientWidth: 700,
      containerRect: { top: 100, left: 50, width: 700, height: 400 },
      devicePixelRatio: 1,
      scrollHeight: 1000,
      scrollWidth: 700,
      usesInnerScroll: true,
    };

    await stitchCaptures(["data:first", "data:second"], pageInfo, [0, 400], "data:pristine");

    expect(MockOffscreenCanvas.instances[0]).toMatchObject({ width: 800, height: 1200 });
    expect(MockOffscreenCanvas.instances[0].context.drawImage).toHaveBeenNthCalledWith(1, pristine, 0, 0);
    expect(MockOffscreenCanvas.instances[0].context.drawImage).toHaveBeenNthCalledWith(
      2,
      first,
      50,
      100,
      700,
      400,
      50,
      100,
      700,
      400
    );
    expect(MockOffscreenCanvas.instances[0].context.drawImage).toHaveBeenNthCalledWith(
      3,
      second,
      50,
      100,
      700,
      400,
      50,
      500,
      700,
      400
    );
  });

  it("decodes remaining capture bitmaps two at a time while preserving draw order", async () => {
    const bitmaps = Array.from({ length: 5 }, (_, index) => ({
      width: 800,
      height: 600,
      close: vi.fn(),
      id: index,
    }));
    const gates = bitmaps.map(() => deferred<MockBitmap>());
    const createBitmap = vi.fn(() => gates[createBitmap.mock.calls.length - 1].promise);
    vi.stubGlobal("createImageBitmap", createBitmap);

    const pageInfo: PageInfo = {
      clientHeight: 600,
      clientWidth: 800,
      devicePixelRatio: 1,
      scrollHeight: 3000,
      scrollWidth: 800,
      usesInnerScroll: false,
    };
    const stitchPromise = stitchCaptures(
      ["data:one", "data:two", "data:three", "data:four", "data:five"],
      pageInfo,
      [0, 600, 1200, 1800, 2400],
    );

    try {
      await vi.waitFor(() => expect(createBitmap).toHaveBeenCalledTimes(1));
      gates[0].resolve(bitmaps[0]);
      await vi.waitFor(() => expect(createBitmap.mock.calls.length).toBeGreaterThanOrEqual(2));
      await Promise.resolve();
      await Promise.resolve();
      expect(createBitmap).toHaveBeenCalledTimes(3);

      gates[1].resolve(bitmaps[1]);
      gates[2].resolve(bitmaps[2]);
      await vi.waitFor(() => expect(createBitmap).toHaveBeenCalledTimes(5));
      gates[3].resolve(bitmaps[3]);
      gates[4].resolve(bitmaps[4]);

      await expect(stitchPromise).resolves.toBe("data:image/png;base64,c3RpdGNoZWQ=");
      expect(MockOffscreenCanvas.instances[0].context.drawImage.mock.calls.map(([bitmap]) => bitmap)).toEqual(bitmaps);
      bitmaps.forEach((bitmap) => expect(bitmap.close).toHaveBeenCalledTimes(1));
    } finally {
      gates.forEach((gate, index) => gate.resolve(bitmaps[index]));
      await stitchPromise.catch(() => {});
    }
  });

  it("closes a fulfilled bitmap when its decode batch sibling fails", async () => {
    const first = { width: 800, height: 600, close: vi.fn() };
    const sibling = { width: 800, height: 600, close: vi.fn() };
    const decodeError = new Error("decode failed");
    const createBitmap = vi.fn()
      .mockResolvedValueOnce(first)
      .mockRejectedValueOnce(decodeError)
      .mockResolvedValueOnce(sibling);
    vi.stubGlobal("createImageBitmap", createBitmap);

    const pageInfo: PageInfo = {
      clientHeight: 600,
      clientWidth: 800,
      devicePixelRatio: 1,
      scrollHeight: 1800,
      scrollWidth: 800,
      usesInnerScroll: false,
    };

    await expect(
      stitchCaptures(["data:first", "data:failed", "data:sibling"], pageInfo, [0, 600, 1200]),
    ).rejects.toThrow("decode failed");
    expect(createBitmap).toHaveBeenCalledTimes(3);
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(sibling.close).toHaveBeenCalledTimes(1);
  });
});
