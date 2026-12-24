import {
  type CaptureAttemptIdentity,
  MessageType,
  type RegionViewport,
} from "@/shared/types";
import { t } from "@/shared/i18n";

let activeRegionSelectorCleanup: (() => void) | null = null;
export type RegionSelectionPurpose = "capture" | "video";
export interface RegionSelectorOptions {
  /** Test-only seam: production selectors accept trusted browser input only. */
  readonly allowUntrustedEvents?: boolean;
}
interface RegionSelectorIdentity extends CaptureAttemptIdentity {
  purpose: RegionSelectionPurpose;
}

let activeRegionSelectorIdentity: RegionSelectorIdentity | null = null;
let activeRegionSelectorOverlay: HTMLDivElement | null = null;
let activeRegionSelectorGeneration = 0;
let pendingRegionSelectorTerminal: {
  readonly generation: number;
  readonly identity: RegionSelectorIdentity;
} | null = null;
const REGION_SELECTOR_TIMEOUT_MS = 5 * 60 * 1000;
const REGION_TERMINAL_FALLBACK_MS = 250;
const REGION_SELECTION_INSTRUCTIONS_ID = "fps-region-selection-instructions";

function getTouchPoint(e: TouchEvent): { clientX: number; clientY: number } | null {
  const touch = e.touches[0] ?? e.changedTouches[0];
  return touch ? { clientX: touch.clientX, clientY: touch.clientY } : null;
}

function afterNextPaint(callback: () => void): void {
  let delivered = false;
  const deliverOnce = () => {
    if (delivered) return;
    delivered = true;
    clearTimeout(fallbackId);
    callback();
  };
  const fallbackId = setTimeout(deliverOnce, REGION_TERMINAL_FALLBACK_MS);
  requestAnimationFrame(() => {
    requestAnimationFrame(deliverOnce);
  });
}

export function startRegionSelector(
  identity: CaptureAttemptIdentity,
  purpose: RegionSelectionPurpose = "capture",
  options: RegionSelectorOptions = {},
): void {
  activeRegionSelectorCleanup?.();
  activeRegionSelectorCleanup = null;
  pendingRegionSelectorTerminal = null;
  const selectorGeneration = ++activeRegionSelectorGeneration;

  const previousUserSelect = document.body.style.userSelect;

  // Create overlay
  const overlay = document.createElement("div");
  overlay.id = "fps-region-overlay";
  overlay.setAttribute("role", "dialog");
  const selectionLabel = purpose === "video"
    ? t("videoRegionSelectionTitle")
    : t("regionSelection");
  overlay.setAttribute("aria-label", selectionLabel);
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-describedby", REGION_SELECTION_INSTRUCTIONS_ID);
  overlay.tabIndex = 0;
  Object.assign(overlay.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "100vw",
    height: "100vh",
    zIndex: "2147483647",
    cursor: "crosshair",
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    touchAction: "none",
  });

  // Selection box
  const selectionBox = document.createElement("div");
  selectionBox.id = "fps-selection-box";
  Object.assign(selectionBox.style, {
    position: "absolute",
    border: "2px solid #f47b20",
    backgroundColor: "rgba(244, 123, 32, 0.12)",
    boxShadow: "inset 0 0 0 1px #101827, 0 0 0 1px #f8fafc",
    display: "none",
  });
  overlay.appendChild(selectionBox);

  const instructions = document.createElement("div");
  instructions.id = REGION_SELECTION_INSTRUCTIONS_ID;
  instructions.className = "fps-video-region-instructions";
  instructions.textContent = t("videoRegionSelectionInstructions");
  Object.assign(instructions.style, {
    position: "absolute",
    top: "24px",
    left: "50%",
    transform: "translateX(-50%)",
    maxWidth: "min(680px, calc(100vw - 32px))",
    padding: "10px 14px",
    border: "1px solid rgba(255, 255, 255, 0.24)",
    borderRadius: "10px",
    backgroundColor: "rgba(9, 19, 33, 0.96)",
    boxShadow: "0 10px 28px rgba(3, 8, 16, 0.28)",
    color: "#fff",
    fontFamily: '"Avenir Next", "Segoe UI", sans-serif',
    fontSize: "13px",
    fontWeight: "700",
    lineHeight: "1.35",
    textAlign: "center",
    pointerEvents: "none",
  });
  overlay.appendChild(instructions);

  const keyboardCursor = document.createElement("div");
  keyboardCursor.id = "fps-region-keyboard-cursor";
  Object.assign(keyboardCursor.style, {
    position: "absolute",
    width: "14px",
    height: "14px",
    border: "2px solid #f47b20",
    borderRadius: "50%",
    boxShadow:
      "0 0 0 2px #101827, 0 0 0 4px #f8fafc, 0 2px 8px rgba(0, 0, 0, 0.5)",
    pointerEvents: "none",
    transform: "translate(-50%, -50%)",
    display: "none",
  });
  overlay.appendChild(keyboardCursor);

  // Dimension label
  const dimensionLabel = document.createElement("div");
  dimensionLabel.id = "fps-region-dimensions";
  Object.assign(dimensionLabel.style, {
    position: "absolute",
    backgroundColor: "#f47b20",
    color: "#101827",
    fontSize: "12px",
    padding: "2px 6px",
    borderRadius: "8px",
    pointerEvents: "none",
    whiteSpace: "nowrap",
    display: "none",
  });
  overlay.appendChild(dimensionLabel);

  let startX = 0;
  let startY = 0;
  let keyboardX = Math.floor(window.innerWidth / 2);
  let keyboardY = Math.floor(window.innerHeight / 2);
  let isSelecting = false;
  let completed = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  function beginSelection(clientX: number, clientY: number): void {
    startX = clientX;
    startY = clientY;
    isSelecting = true;
    selectionBox.style.display = "block";
    dimensionLabel.style.display = "block";
  }

  function updateKeyboardCursor(): void {
    keyboardCursor.style.display = "block";
    keyboardCursor.style.left = `${keyboardX}px`;
    keyboardCursor.style.top = `${keyboardY}px`;
  }

  function acceptsInteraction(event: Event): boolean {
    return event.isTrusted || options.allowUntrustedEvents === true;
  }

  function updateSelection(clientX: number, clientY: number): void {
    if (!isSelecting) return;

    const left = Math.min(startX, clientX);
    const top = Math.min(startY, clientY);
    const width = Math.abs(clientX - startX);
    const height = Math.abs(clientY - startY);

    Object.assign(selectionBox.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    });

    dimensionLabel.textContent = `${width} × ${height}`;
    dimensionLabel.style.left = `${left}px`;
    dimensionLabel.style.top = `${top + height + 5}px`;
  }

  function finishSelection(clientX: number, clientY: number): void {
    if (!isSelecting) return;
    isSelecting = false;

    const region = {
      x: Math.min(startX, clientX),
      y: Math.min(startY, clientY),
      width: Math.abs(clientX - startX),
      height: Math.abs(clientY - startY),
    };
    const viewport: RegionViewport = {
      devicePixelRatio: window.devicePixelRatio,
      height: window.innerHeight,
      width: window.innerWidth,
    };

    cleanup();

    if (region.width > 30 && region.height > 30) {
      completed = true;
      const selectorIdentity: RegionSelectorIdentity = { ...identity, purpose };
      pendingRegionSelectorTerminal = {
        generation: selectorGeneration,
        identity: selectorIdentity,
      };
      afterNextPaint(() => {
        if (selectorGeneration !== activeRegionSelectorGeneration) return;

        const delivery = new Promise<unknown>((resolve, reject) => {
          try {
            resolve(
              chrome.runtime.sendMessage(
                purpose === "video"
                  ? {
                      type: MessageType.VIDEO_REGION_SELECTED,
                      ...identity,
                      region,
                      viewport,
                    }
                  : {
                      type: MessageType.REGION_SELECTED,
                      ...identity,
                      region,
                      viewport,
                    },
              ),
            );
          } catch (error) {
            reject(error);
          }
        });
        void delivery
          .catch(() => undefined)
          .finally(() => {
            if (
              pendingRegionSelectorTerminal?.generation === selectorGeneration
            ) {
              pendingRegionSelectorTerminal = null;
            }
          });
      });
    } else {
      sendCancellation();
    }
  }

  // Mouse handlers
  const handleMouseDown = (e: MouseEvent) => {
    if (!acceptsInteraction(e)) return;
    e.preventDefault();
    beginSelection(e.clientX, e.clientY);
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!acceptsInteraction(e)) return;
    e.preventDefault();
    updateSelection(e.clientX, e.clientY);
  };

  const handleMouseUp = (e: MouseEvent) => {
    if (!acceptsInteraction(e)) return;
    e.preventDefault();
    finishSelection(e.clientX, e.clientY);
  };

  // Touch handlers
  const handleTouchStart = (e: TouchEvent) => {
    if (!acceptsInteraction(e)) return;
    e.preventDefault();
    const point = getTouchPoint(e);
    if (point) beginSelection(point.clientX, point.clientY);
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (!acceptsInteraction(e)) return;
    e.preventDefault();
    const point = getTouchPoint(e);
    if (point) updateSelection(point.clientX, point.clientY);
  };

  const handleTouchEnd = (e: TouchEvent) => {
    if (!acceptsInteraction(e)) return;
    e.preventDefault();
    const point = getTouchPoint(e);
    if (point) finishSelection(point.clientX, point.clientY);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!acceptsInteraction(e)) return;
    if (e.key === "Escape") {
      e.preventDefault();
      cleanup();
      sendCancellation();
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      overlay.focus({ preventScroll: true });
      return;
    }

    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      updateKeyboardCursor();
      if (!isSelecting) {
        beginSelection(keyboardX, keyboardY);
        updateSelection(keyboardX, keyboardY);
      } else if (e.key === "Enter") {
        finishSelection(keyboardX, keyboardY);
      }
      return;
    }

    const direction = {
      ArrowDown: { x: 0, y: 1 },
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
    }[e.key];
    if (!direction) return;

    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    keyboardX = Math.min(window.innerWidth, Math.max(0, keyboardX + direction.x * step));
    keyboardY = Math.min(window.innerHeight, Math.max(0, keyboardY + direction.y * step));
    updateKeyboardCursor();
    updateSelection(keyboardX, keyboardY);
  };

  let isCleanedUp = false;

  function cleanup() {
    if (isCleanedUp) return;
    isCleanedUp = true;

    const shouldRestoreUserSelect =
      overlay.isConnected || document.body.style.userSelect === "none";

    overlay.removeEventListener("mousedown", handleMouseDown);
    overlay.removeEventListener("mousemove", handleMouseMove);
    overlay.removeEventListener("mouseup", handleMouseUp);
    overlay.removeEventListener("touchstart", handleTouchStart);
    overlay.removeEventListener("touchmove", handleTouchMove);
    overlay.removeEventListener("touchend", handleTouchEnd);
    document.removeEventListener("keydown", handleKeyDown);
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    if (shouldRestoreUserSelect) {
      document.body.style.userSelect = previousUserSelect;
    }
    overlay.remove();
    if (activeRegionSelectorCleanup === cleanup) {
      activeRegionSelectorCleanup = null;
      activeRegionSelectorIdentity = null;
      activeRegionSelectorOverlay = null;
    }
  }

  function sendCancellation(): void {
    if (completed) return;
    completed = true;
    chrome.runtime.sendMessage(
      purpose === "video"
        ? { type: MessageType.VIDEO_REGION_CANCELED, ...identity }
        : { type: MessageType.REGION_CANCELED, ...identity },
    );
  }

  overlay.addEventListener("mousedown", handleMouseDown);
  overlay.addEventListener("mousemove", handleMouseMove);
  overlay.addEventListener("mouseup", handleMouseUp);
  overlay.addEventListener("touchstart", handleTouchStart, { passive: false });
  overlay.addEventListener("touchmove", handleTouchMove, { passive: false });
  overlay.addEventListener("touchend", handleTouchEnd, { passive: false });
  document.addEventListener("keydown", handleKeyDown);

  document.body.style.userSelect = "none";
  activeRegionSelectorCleanup = cleanup;
  activeRegionSelectorIdentity = { ...identity, purpose };
  activeRegionSelectorOverlay = overlay;
  document.body.appendChild(overlay);
  overlay.focus({ preventScroll: true });
  timeoutId = setTimeout(() => {
    cleanup();
    sendCancellation();
  }, REGION_SELECTOR_TIMEOUT_MS);
}

export function isRegionSelectorActive(
  identity: CaptureAttemptIdentity,
): boolean {
  const hasActiveOverlay =
    hasMatchingRegionSelectorIdentity(activeRegionSelectorIdentity, identity) &&
    activeRegionSelectorCleanup !== null &&
    activeRegionSelectorOverlay?.isConnected === true;
  const hasPendingTerminal =
    pendingRegionSelectorTerminal?.generation ===
      activeRegionSelectorGeneration &&
    hasMatchingRegionSelectorIdentity(
      pendingRegionSelectorTerminal.identity,
      identity,
    );

  return hasActiveOverlay || hasPendingTerminal;
}

function hasMatchingRegionSelectorIdentity(
  candidate: CaptureAttemptIdentity | null,
  identity: CaptureAttemptIdentity,
): boolean {
  return (
    candidate?.attemptId === identity.attemptId &&
    candidate.documentToken === identity.documentToken
  );
}

export function cancelRegionSelector(identity: CaptureAttemptIdentity): boolean {
  const hasActiveSelector =
    hasMatchingRegionSelectorIdentity(activeRegionSelectorIdentity, identity) &&
    activeRegionSelectorCleanup !== null;
  const hasPendingTerminal = hasMatchingRegionSelectorIdentity(
    pendingRegionSelectorTerminal?.identity ?? null,
    identity,
  );
  if (!hasActiveSelector && !hasPendingTerminal) {
    return false;
  }

  activeRegionSelectorGeneration += 1;
  if (hasActiveSelector) {
    activeRegionSelectorCleanup?.();
  }
  if (hasPendingTerminal) {
    pendingRegionSelectorTerminal = null;
  }
  return true;
}
