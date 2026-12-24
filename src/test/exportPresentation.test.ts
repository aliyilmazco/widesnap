import { describe, expect, it, vi } from "vitest";
import type { ExportPresentation } from "@/shared/storage";
import { drawExportImage, drawPresentationBackground } from "@/editor/exportPresentation";

function makeCtx() {
  const gradient = { addColorStop: vi.fn() };
  const ctx = {
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    closePath: vi.fn(),
    clip: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    globalAlpha: 1,
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetY: 0,
  };
  return { ctx, gradient };
}

function asCtx(ctx: ReturnType<typeof makeCtx>["ctx"]): CanvasRenderingContext2D {
  return ctx as unknown as CanvasRenderingContext2D;
}

const img = { width: 200, height: 100 } as unknown as HTMLImageElement;

describe("drawPresentationBackground", () => {
  it("fills a linear-gradient stage for the studio preset", () => {
    const { ctx } = makeCtx();
    drawPresentationBackground(asCtx(ctx), "studio", 800, 600);
    expect(ctx.createLinearGradient).toHaveBeenCalled();
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 800, 600);
    expect(ctx.arc).toHaveBeenCalled();
  });

  it("draws ruled lines for the paper preset", () => {
    const { ctx } = makeCtx();
    drawPresentationBackground(asCtx(ctx), "paper", 400, 300);
    expect(ctx.createLinearGradient).toHaveBeenCalled();
    expect(ctx.stroke).toHaveBeenCalled();
  });

  it("uses a radial gradient for the spotlight preset", () => {
    const { ctx } = makeCtx();
    drawPresentationBackground(asCtx(ctx), "spotlight", 800, 600);
    expect(ctx.createRadialGradient).toHaveBeenCalled();
    expect(ctx.ellipse).toHaveBeenCalled();
  });

  it("draws nothing for the raw preset", () => {
    const { ctx } = makeCtx();
    drawPresentationBackground(asCtx(ctx), "raw" as ExportPresentation, 800, 600);
    expect(ctx.fillRect).not.toHaveBeenCalled();
    expect(ctx.createLinearGradient).not.toHaveBeenCalled();
  });
});

describe("drawExportImage", () => {
  it("draws the raw image without a frame", () => {
    const { ctx } = makeCtx();
    drawExportImage(asCtx(ctx), img, { x: 10, y: 20, scale: 1, presentation: "raw" });
    expect(ctx.drawImage).toHaveBeenCalledWith(img, 10, 20);
    expect(ctx.clip).not.toHaveBeenCalled();
    expect(ctx.save).not.toHaveBeenCalled();
  });

  it.each(["studio", "paper", "spotlight"] as ExportPresentation[])(
    "frames, clips, and strokes the image for the %s preset",
    (presentation) => {
      const { ctx } = makeCtx();
      drawExportImage(asCtx(ctx), img, { x: 0, y: 0, scale: 1.5, presentation });
      expect(ctx.clip).toHaveBeenCalled();
      expect(ctx.drawImage).toHaveBeenCalledWith(img, 0, 0);
      expect(ctx.stroke).toHaveBeenCalled();
      expect(ctx.arcTo).toHaveBeenCalled();
      expect(ctx.save).toHaveBeenCalledTimes(presentation === "paper" ? 3 : 4);
    }
  );
});
