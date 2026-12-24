import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ToolType } from "@/shared/types";
import { useCanvasCrop } from "@/editor/hooks/useCanvasCrop";

const identityClamp = (point: { x: number; y: number }) => point;

function setup(
  activeTool: ToolType = ToolType.Crop,
  clamp = identityClamp,
  onCropApply = vi.fn(),
) {
  const hook = renderHook(
    ({ isModalOpen }) => useCanvasCrop({
        activeTool,
        isModalOpen,
        imageSize: { width: 500, height: 400 },
        clampPointToImageBounds: clamp,
        onCropApply,
      }),
    { initialProps: { isModalOpen: false } },
  );
  return { ...hook, onCropApply };
}

describe("useCanvasCrop", () => {
  it("starts, moves, and normalizes the crop rectangle", () => {
    const { result } = setup();

    act(() => result.current.startCropDrag({ x: 100, y: 120 }));
    expect(result.current.cropRect).toEqual({ x: 100, y: 120, w: 0, h: 0 });
    expect(result.current.isCropDragging.current).toBe(true);

    // Drag up-left so min/abs normalization kicks in.
    act(() => result.current.moveCropDrag({ x: 40, y: 60 }));
    expect(result.current.cropRect).toEqual({ x: 40, y: 60, w: 60, h: 60 });
  });

  it("ignores move when no drag is active", () => {
    const { result } = setup();
    act(() => result.current.moveCropDrag({ x: 40, y: 60 }));
    expect(result.current.cropRect).toBeNull();
  });

  it("ends the drag but keeps the rectangle for the action buttons", () => {
    const { result } = setup();
    act(() => result.current.startCropDrag({ x: 10, y: 10 }));
    act(() => result.current.moveCropDrag({ x: 120, y: 90 }));
    act(() => result.current.endCropDrag());

    expect(result.current.isCropDragging.current).toBe(false);
    expect(result.current.cropRect).toEqual({ x: 10, y: 10, w: 110, h: 80 });
  });

  it("confirms a large-enough crop with rounded integer bounds", async () => {
    const { result, onCropApply } = setup();
    act(() => result.current.startCropDrag({ x: 10.4, y: 10.6 }));
    act(() => result.current.moveCropDrag({ x: 120.5, y: 90.2 }));
    await act(async () => {
      await result.current.handleCropConfirm();
    });

    expect(onCropApply).toHaveBeenCalledTimes(1);
    const rect = onCropApply.mock.calls[0][0];
    expect(Number.isInteger(rect.x)).toBe(true);
    expect(rect.w).toBeGreaterThan(5);
    expect(result.current.cropRect).toBeNull();
  });

  it("discards a crop that is too small instead of applying it", async () => {
    const { result, onCropApply } = setup();
    act(() => result.current.startCropDrag({ x: 10, y: 10 }));
    act(() => result.current.moveCropDrag({ x: 12, y: 12 }));
    await act(async () => {
      await result.current.handleCropConfirm();
    });

    expect(onCropApply).not.toHaveBeenCalled();
    expect(result.current.cropRect).toBeNull();
  });

  it("does nothing on confirm when there is no crop rectangle", async () => {
    const { result, onCropApply } = setup();
    await act(async () => {
      await result.current.handleCropConfirm();
    });
    expect(onCropApply).not.toHaveBeenCalled();
  });

  it("cancels the crop rectangle", () => {
    const { result } = setup();
    act(() => result.current.startCropDrag({ x: 10, y: 10 }));
    act(() => result.current.handleCropCancel());
    expect(result.current.cropRect).toBeNull();
  });

  it("confirms with Enter and cancels with Escape from the keyboard", async () => {
    const confirm = setup(ToolType.Crop);
    act(() => confirm.result.current.startCropDrag({ x: 10, y: 10 }));
    act(() => confirm.result.current.moveCropDrag({ x: 200, y: 160 }));
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      await Promise.resolve();
    });
    expect(confirm.onCropApply).toHaveBeenCalledTimes(1);

    const cancel = setup(ToolType.Crop);
    act(() => cancel.result.current.startCropDrag({ x: 10, y: 10 }));
    act(() => cancel.result.current.moveCropDrag({ x: 200, y: 160 }));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(cancel.result.current.cropRect).toBeNull();
  });

  it("suspends crop keyboard actions while a modal is open", () => {
    const crop = setup(ToolType.Crop);
    act(() => crop.result.current.startCropDrag({ x: 10, y: 10 }));
    act(() => crop.result.current.moveCropDrag({ x: 200, y: 160 }));
    crop.rerender({ isModalOpen: true });

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(crop.onCropApply).not.toHaveBeenCalled();
    expect(crop.result.current.cropRect).not.toBeNull();
  });

  it("keeps the crop selection available when applying it fails", async () => {
    const onCropApply = vi.fn().mockRejectedValue(new Error("canvas unavailable"));
    const crop = setup(ToolType.Crop, identityClamp, onCropApply);
    act(() => crop.result.current.startCropDrag({ x: 10, y: 10 }));
    act(() => crop.result.current.moveCropDrag({ x: 200, y: 160 }));

    await act(async () => {
      await crop.result.current.handleCropConfirm();
    });

    expect(crop.result.current.cropRect).toEqual({ x: 10, y: 10, w: 190, h: 150 });
    expect(crop.result.current.isCropApplying).toBe(false);
  });

  it("does not attach keyboard handling for non-crop tools", () => {
    const { result, onCropApply } = setup(ToolType.Select);
    act(() => result.current.startCropDrag({ x: 10, y: 10 }));
    act(() => result.current.moveCropDrag({ x: 200, y: 160 }));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    });
    expect(onCropApply).not.toHaveBeenCalled();
  });
});
