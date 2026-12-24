import { useCallback, useEffect, useRef, useState } from "react";
import { ToolType } from "@/shared/types";
import { clampCropRect } from "../crop";

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface UseCanvasCropOptions {
  activeTool: ToolType;
  isModalOpen: boolean;
  imageSize: { width: number; height: number };
  clampPointToImageBounds: (point: { x: number; y: number }) => { x: number; y: number };
  onCropApply: (rect: CropRect) => Promise<void> | void;
  onCropBusyChange?: (isBusy: boolean) => void;
}

export function useCanvasCrop({
  activeTool,
  isModalOpen,
  imageSize,
  clampPointToImageBounds,
  onCropApply,
  onCropBusyChange,
}: UseCanvasCropOptions) {
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const cropStart = useRef<{ x: number; y: number } | null>(null);
  const isCropDragging = useRef(false);
  const isCropApplyingRef = useRef(false);
  const [isCropApplying, setIsCropApplying] = useState(false);

  const startCropDrag = useCallback(
    (pos: { x: number; y: number }) => {
      const cropStartPoint = clampPointToImageBounds(pos);
      isCropDragging.current = true;
      cropStart.current = cropStartPoint;
      setCropRect({ x: cropStartPoint.x, y: cropStartPoint.y, w: 0, h: 0 });
    },
    [clampPointToImageBounds]
  );

  const moveCropDrag = useCallback(
    (pos: { x: number; y: number }) => {
      if (!isCropDragging.current || !cropStart.current) return;

      const nextPoint = clampPointToImageBounds(pos);
      const sx = cropStart.current.x;
      const sy = cropStart.current.y;
      setCropRect({
        x: Math.min(sx, nextPoint.x), y: Math.min(sy, nextPoint.y),
        w: Math.abs(nextPoint.x - sx), h: Math.abs(nextPoint.y - sy),
      });
    },
    [clampPointToImageBounds]
  );

  const endCropDrag = useCallback(() => {
    if (!isCropDragging.current) return;

    isCropDragging.current = false;
    cropStart.current = null;
    // Force re-render so crop action buttons become visible
    // (isCropDragging is a ref, so changing it alone doesn't trigger a render)
    setCropRect((prev) => prev ? { ...prev } : null);
  }, []);

  const cancelCropDrag = useCallback(() => {
    if (isCropApplyingRef.current) return;
    isCropDragging.current = false;
    cropStart.current = null;
    setCropRect(null);
  }, []);

  const handleCropConfirm = useCallback(async () => {
    if (isCropApplyingRef.current) return;
    const nextCrop = cropRect
      ? clampCropRect(cropRect, { width: imageSize.width, height: imageSize.height })
      : null;
    if (!nextCrop || nextCrop.w < 5 || nextCrop.h < 5) { setCropRect(null); return; }
    isCropApplyingRef.current = true;
    setIsCropApplying(true);
    onCropBusyChange?.(true);
    try {
      await onCropApply({
        x: Math.round(nextCrop.x),
        y: Math.round(nextCrop.y),
        w: Math.round(nextCrop.w),
        h: Math.round(nextCrop.h),
      });
      setCropRect(null);
    } catch {
      // The editor surfaces the localized error; keep the selection available
      // so the user can retry or cancel.
    } finally {
      isCropApplyingRef.current = false;
      setIsCropApplying(false);
      onCropBusyChange?.(false);
    }
  }, [cropRect, imageSize.height, imageSize.width, onCropApply, onCropBusyChange]);

  const handleCropCancel = cancelCropDrag;

  useEffect(() => {
    if (activeTool !== ToolType.Crop || !cropRect || isModalOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void handleCropConfirm();
      }

      if (event.key === "Escape") {
        event.preventDefault();
        handleCropCancel();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTool, cropRect, handleCropCancel, handleCropConfirm, isModalOpen]);

  return {
    cropRect,
    isCropDragging,
    isCropApplying,
    startCropDrag,
    moveCropDrag,
    endCropDrag,
    cancelCropDrag,
    handleCropConfirm,
    handleCropCancel,
  };
}
