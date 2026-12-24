import { beforeEach, describe, expect, it, vi } from "vitest";
import type Konva from "konva";
import { captureStageDataUrl } from "@/editor/exportStageCapture";

type VisibilityNode = Konva.Node & {
  visible: {
    (): boolean;
    (value: boolean): Konva.Node;
  };
};

function createVisibilityNode(
  label: string,
  initialVisibility: boolean,
  operations: string[],
): VisibilityNode {
  let visible = initialVisibility;
  return {
    visible: (value?: boolean) => {
      if (typeof value === "boolean") {
        visible = value;
        operations.push(`${label}:${value}`);
        return undefined as unknown as Konva.Node;
      }
      return visible;
    },
  } as VisibilityNode;
}

function createStage(
  operations: string[],
  options: {
    transformer?: VisibilityNode;
    cropOverlay?: VisibilityNode;
    blurBoundaries?: VisibilityNode[];
    onCapture?: () => void;
    captureError?: Error;
  } = {},
): Konva.Stage {
  const container = document.createElement("div");
  let width = 800;
  let height = 600;
  let scale = { x: 1, y: 1 };
  let position = { x: 12, y: 18 };
  let captureCount = 0;

  return {
    container: () => container,
    width: (value?: number) => {
      if (typeof value === "number") {
        operations.push(`width:${value}`);
        width = value;
      }
      return width;
    },
    height: (value?: number) => {
      if (typeof value === "number") {
        operations.push(`height:${value}`);
        height = value;
      }
      return height;
    },
    scaleX: () => scale.x,
    scaleY: () => scale.y,
    x: () => position.x,
    y: () => position.y,
    scale: (value: { x: number; y: number }) => {
      operations.push(`scale:${value.x}`);
      scale = value;
    },
    position: (value: { x: number; y: number }) => {
      operations.push(`position:${value.x},${value.y}`);
      position = value;
    },
    batchDraw: vi.fn(),
    findOne: vi.fn((selector: string) => {
      if (selector === ".editor-transformer") return options.transformer ?? null;
      if (selector === ".editor-crop-overlay") return options.cropOverlay ?? null;
      return null;
    }),
    find: vi.fn((selector: string) => (
      selector === ".editor-blur-boundary" ? options.blurBoundaries ?? [] : []
    )),
    toDataURL: vi.fn(() => {
      options.onCapture?.();
      if (options.captureError) throw options.captureError;
      captureCount += 1;
      operations.push(`capture:${captureCount}`);
      return `data:image/png;base64,${captureCount}`;
    }),
  } as unknown as Konva.Stage;
}

describe("captureStageDataUrl", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("serializes captures that mutate the same Stage", async () => {
    const frameCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    const operations: string[] = [];
    const stage = createStage(operations);

    const first = captureStageDataUrl(stage, { width: 800, height: 600 }, 0.5);
    const second = captureStageDataUrl(stage, { width: 800, height: 600 }, 0.25);

    expect(operations.filter((operation) => operation.startsWith("scale:"))).toEqual(["scale:0.5"]);
    expect(frameCallbacks).toHaveLength(1);

    frameCallbacks.shift()?.(0);
    await expect(first).resolves.toBe("data:image/png;base64,1");
    await vi.waitFor(() => {
      expect(frameCallbacks).toHaveLength(1);
    });
    expect(operations).toContain("scale:0.25");

    frameCallbacks.shift()?.(16);
    await expect(second).resolves.toBe("data:image/png;base64,2");
    expect(operations[operations.length - 4]).toBe("scale:1");
  });

  it("hides every editor-only blur boundary during capture and restores prior visibility", async () => {
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    const operations: string[] = [];
    const transformer = createVisibilityNode("transformer", true, operations);
    const cropOverlay = createVisibilityNode("crop", true, operations);
    const visibleBlur = createVisibilityNode("blur-visible", true, operations);
    const hiddenBlur = createVisibilityNode("blur-hidden", false, operations);
    const stage = createStage(operations, {
      transformer,
      cropOverlay,
      blurBoundaries: [visibleBlur, hiddenBlur],
      onCapture: () => {
        expect(transformer.visible()).toBe(false);
        expect(cropOverlay.visible()).toBe(false);
        expect(visibleBlur.visible()).toBe(false);
        expect(hiddenBlur.visible()).toBe(false);
      },
    });

    await expect(captureStageDataUrl(stage, { width: 800, height: 600 }))
      .resolves.toBe("data:image/png;base64,1");

    expect(transformer.visible()).toBe(true);
    expect(cropOverlay.visible()).toBe(true);
    expect(visibleBlur.visible()).toBe(true);
    expect(hiddenBlur.visible()).toBe(false);
    expect(operations).toEqual(expect.arrayContaining([
      "blur-visible:false",
      "blur-hidden:false",
      "blur-visible:true",
      "blur-hidden:false",
    ]));
  });

  it("restores editor-only nodes when stage serialization fails", async () => {
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    const operations: string[] = [];
    const blurBoundary = createVisibilityNode("blur", true, operations);
    const stage = createStage(operations, {
      blurBoundaries: [blurBoundary],
      captureError: new Error("capture failed"),
    });

    await expect(captureStageDataUrl(stage, { width: 800, height: 600 }))
      .rejects.toThrow("capture failed");

    expect(blurBoundary.visible()).toBe(true);
    expect(operations).toEqual(expect.arrayContaining(["blur:false", "blur:true"]));
  });
});
