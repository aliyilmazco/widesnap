interface CaptureCoverageInput {
  actualOffsets: number[];
  clientHeight: number;
  maxScrollY: number;
}

export interface CaptureCoverageResult {
  complete: boolean;
  effectiveScrollHeight: number;
}

const OFFSET_TOLERANCE_PX = 0.5;

export function validateCaptureCoverage({
  actualOffsets,
  clientHeight,
  maxScrollY,
}: CaptureCoverageInput): CaptureCoverageResult {
  const dimensionsAreValid =
    Number.isFinite(clientHeight) &&
    Number.isFinite(maxScrollY) &&
    clientHeight > 0 &&
    maxScrollY >= 0;
  const effectiveScrollHeight = dimensionsAreValid
    ? maxScrollY + clientHeight
    : 0;

  if (
    !dimensionsAreValid ||
    actualOffsets.length === 0 ||
    actualOffsets.some((offset) => !Number.isFinite(offset)) ||
    Math.abs(actualOffsets[0]) > OFFSET_TOLERANCE_PX
  ) {
    return { complete: false, effectiveScrollHeight };
  }

  for (let index = 1; index < actualOffsets.length; index++) {
    const gap = actualOffsets[index] - actualOffsets[index - 1];
    if (gap <= 0 || gap > clientHeight + OFFSET_TOLERANCE_PX) {
      return { complete: false, effectiveScrollHeight };
    }
  }

  const lastOffset = actualOffsets[actualOffsets.length - 1];
  return {
    complete: lastOffset >= maxScrollY - OFFSET_TOLERANCE_PX,
    effectiveScrollHeight,
  };
}
