interface WheelPanDeltaInput {
  deltaX: number;
  deltaY: number;
  shiftKey: boolean;
}

const SPACE_PAN_BLOCKING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"]);

export function getWheelPanDelta({
  deltaX,
  deltaY,
  shiftKey,
}: WheelPanDeltaInput): { dx: number; dy: number } {
  if (shiftKey) {
    const horizontalDelta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY;
    return { dx: -horizontalDelta, dy: 0 };
  }

  return { dx: -deltaX, dy: -deltaY };
}

export function shouldHandleCanvasSpacePan(activeElement: Element | null): boolean {
  if (!(activeElement instanceof HTMLElement)) {
    return true;
  }

  if (activeElement.isContentEditable) {
    return false;
  }

  if (activeElement.closest('[contenteditable=""], [contenteditable="true"]')) {
    return false;
  }

  return !SPACE_PAN_BLOCKING_TAGS.has(activeElement.tagName);
}
