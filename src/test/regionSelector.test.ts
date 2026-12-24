import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelRegionSelector,
  isRegionSelectorActive,
  startRegionSelector as startProductionRegionSelector,
} from "@/content/region-selector";
import { MessageType } from "@/shared/types";

const TEST_IDENTITY = {
  attemptId: "attempt-1",
  documentToken: "document-1",
};

function startRegionSelector(
  identity = TEST_IDENTITY,
  purpose: "capture" | "video" = "capture",
): void {
  startProductionRegionSelector(identity, purpose, { allowUntrustedEvents: true });
}

function fireMouseSequence(
  overlay: HTMLElement,
  start: { x: number; y: number },
  end: { x: number; y: number }
) {
  overlay.dispatchEvent(new MouseEvent("mousedown", { clientX: start.x, clientY: start.y, bubbles: true }));
  overlay.dispatchEvent(new MouseEvent("mousemove", { clientX: end.x, clientY: end.y, bubbles: true }));
  overlay.dispatchEvent(new MouseEvent("mouseup", { clientX: end.x, clientY: end.y, bubbles: true }));
}

function createTouchEvent(type: string, x: number, y: number): TouchEvent {
  const touch = { clientX: x, clientY: y, identifier: 0, target: document.body } as unknown as Touch;
  const init: TouchEventInit = {
    bubbles: true,
    cancelable: true,
    touches: type === "touchend" ? [] : [touch],
    changedTouches: [touch],
  };
  return new TouchEvent(type, init);
}

function getOverlay(): HTMLElement | null {
  return document.getElementById("fps-region-overlay");
}

describe("region-selector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        callback(0);
        return 1;
      }),
    );
    document.body.innerHTML = "";
    document.body.style.userSelect = "";
  });

  afterEach(() => {
    const overlay = getOverlay();
    overlay?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    cancelRegionSelector(TEST_IDENTITY);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("creates and appends the overlay to the body", () => {
    startRegionSelector(TEST_IDENTITY);

    const overlay = getOverlay();
    expect(overlay).not.toBeNull();
    expect(overlay!.style.cursor).toBe("crosshair");
    expect(overlay!.style.touchAction).toBe("none");
    expect(document.body.style.userSelect).toBe("none");
    expect(overlay).toHaveAttribute("tabindex", "0");
    expect(overlay).toHaveFocus();
    expect(overlay).toHaveAttribute("aria-describedby", "fps-region-selection-instructions");
    const selection = document.getElementById("fps-selection-box");
    const instructions = document.getElementById("fps-region-selection-instructions");
    const keyboardCursor = document.getElementById("fps-region-keyboard-cursor");
    const dimensionLabel = document.getElementById("fps-region-dimensions");
    expect(instructions).toHaveTextContent(
      "With the keyboard, move the cursor with the arrow keys",
    );
    expect(selection?.style.border).toBe("2px solid rgb(244, 123, 32)");
    expect(selection?.style.backgroundColor).toBe("rgba(244, 123, 32, 0.12)");
    expect(selection?.style.boxShadow).toBe(
      "rgb(16, 24, 39) 0px 0px 0px 1px inset, rgb(248, 250, 252) 0px 0px 0px 1px",
    );
    expect(instructions?.style.borderRadius).toBe("10px");
    expect(instructions?.style.backgroundColor).toBe("rgba(9, 19, 33, 0.96)");
    expect(instructions?.style.boxShadow).toBe(
      "rgba(3, 8, 16, 0.28) 0px 10px 28px",
    );
    expect(keyboardCursor?.style.border).toBe("2px solid rgb(244, 123, 32)");
    expect(keyboardCursor?.style.boxShadow).toBe(
      "rgb(16, 24, 39) 0px 0px 0px 2px, rgb(248, 250, 252) 0px 0px 0px 4px, rgba(0, 0, 0, 0.5) 0px 2px 8px",
    );
    expect(keyboardCursor?.getAttribute("style")).not.toMatch(
      /#4a90ff|rgb\(74,\s*144,\s*255\)/i,
    );
    expect(dimensionLabel?.style.backgroundColor).toBe("rgb(244, 123, 32)");
    expect(dimensionLabel?.style.color).toBe("rgb(16, 24, 39)");
    expect(dimensionLabel?.style.borderRadius).toBe("8px");
  });

  it.each([false, true])("keeps focus on the modal overlay for Tab (shift: %s)", (shiftKey) => {
    const pageButton = document.createElement("button");
    pageButton.textContent = "Page action";
    document.body.appendChild(pageButton);
    startRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;

    const event = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    overlay.dispatchEvent(event);
    if (!event.defaultPrevented) pageButton.focus();

    expect(event.defaultPrevented).toBe(true);
    expect(overlay).toHaveFocus();
  });

  it("ignores synthetic pointer, touch, and keyboard input unless the test seam is enabled", () => {
    startProductionRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;

    fireMouseSequence(overlay, { x: 10, y: 10 }, { x: 200, y: 150 });
    overlay.dispatchEvent(createTouchEvent("touchstart", 50, 50));
    overlay.dispatchEvent(createTouchEvent("touchmove", 200, 200));
    overlay.dispatchEvent(createTouchEvent("touchend", 200, 200));
    overlay.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    for (let index = 0; index < 4; index += 1) {
      overlay.dispatchEvent(new KeyboardEvent("keydown", {
        key: "ArrowRight",
        shiftKey: true,
        bubbles: true,
      }));
      overlay.dispatchEvent(new KeyboardEvent("keydown", {
        key: "ArrowDown",
        shiftKey: true,
        bubbles: true,
      }));
    }
    overlay.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(getOverlay()).not.toBeNull();
  });

  it("supports a complete keyboard selection with accelerated movement", () => {
    startRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;

    overlay.dispatchEvent(new KeyboardEvent("keydown", {
      key: "ArrowRight",
      shiftKey: true,
      bubbles: true,
    }));
    overlay.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    for (let index = 0; index < 4; index += 1) {
      overlay.dispatchEvent(new KeyboardEvent("keydown", {
        key: "ArrowRight",
        shiftKey: true,
        bubbles: true,
      }));
      overlay.dispatchEvent(new KeyboardEvent("keydown", {
        key: "ArrowDown",
        shiftKey: true,
        bubbles: true,
      }));
    }
    overlay.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.REGION_SELECTED,
      ...TEST_IDENTITY,
      region: {
        x: Math.floor(window.innerWidth / 2) + 10,
        y: Math.floor(window.innerHeight / 2),
        width: 40,
        height: 40,
      },
      viewport: {
        devicePixelRatio: window.devicePixelRatio,
        height: window.innerHeight,
        width: window.innerWidth,
      },
    });
  });

  it("removes existing overlay before creating a new one", () => {
    startRegionSelector(TEST_IDENTITY);
    startRegionSelector(TEST_IDENTITY);

    const overlays = document.querySelectorAll("#fps-region-overlay");
    expect(overlays.length).toBe(1);
  });

  it("removes only the selector owned by the matching capture identity", () => {
    startRegionSelector(TEST_IDENTITY);

    expect(
      cancelRegionSelector({
        ...TEST_IDENTITY,
        attemptId: "stale-attempt",
      }),
    ).toBe(false);
    expect(getOverlay()).not.toBeNull();

    expect(cancelRegionSelector(TEST_IDENTITY)).toBe(true);
    expect(getOverlay()).toBeNull();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it("reports an active selector only for its owning capture identity", () => {
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
    startRegionSelector(TEST_IDENTITY);

    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);
    expect(
      isRegionSelectorActive({
        ...TEST_IDENTITY,
        attemptId: "stale-attempt",
      }),
    ).toBe(false);
    expect(
      isRegionSelectorActive({
        ...TEST_IDENTITY,
        documentToken: "stale-document",
      }),
    ).toBe(false);

    cancelRegionSelector(TEST_IDENTITY);
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
  });

  it("does not report a selector whose overlay was detached", () => {
    startRegionSelector(TEST_IDENTITY);
    getOverlay()!.remove();

    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);

    cancelRegionSelector(TEST_IDENTITY);
  });

  it("sends REGION_SELECTED message for a valid mouse selection", () => {
    startRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;

    fireMouseSequence(overlay, { x: 10, y: 10 }, { x: 200, y: 150 });

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.REGION_SELECTED,
      attemptId: "attempt-1",
      documentToken: "document-1",
      region: { x: 10, y: 10, width: 190, height: 140 },
      viewport: {
        devicePixelRatio: window.devicePixelRatio,
        height: window.innerHeight,
        width: window.innerWidth,
      },
    });
  });

  it("uses the isolated video-region message contract for selected-area recording", () => {
    startRegionSelector(TEST_IDENTITY, "video");
    expect(getOverlay()).toHaveAttribute("aria-label", "Select the area to record");
    expect(getOverlay()).toHaveTextContent(
      "With the keyboard, move the cursor with the arrow keys",
    );
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.VIDEO_REGION_SELECTED,
      attemptId: "attempt-1",
      documentToken: "document-1",
      region: { x: 10, y: 10, width: 190, height: 140 },
      viewport: {
        devicePixelRatio: window.devicePixelRatio,
        height: window.innerHeight,
        width: window.innerWidth,
      },
    });
  });

  it("waits for an overlay-free paint before sending the selected region", () => {
    const animationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;
    fireMouseSequence(overlay, { x: 10, y: 10 }, { x: 200, y: 150 });

    expect(getOverlay()).toBeNull();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(animationFrames).toHaveLength(1);

    animationFrames.shift()!(0);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(animationFrames).toHaveLength(1);

    animationFrames.shift()!(16);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.REGION_SELECTED,
      ...TEST_IDENTITY,
      region: { x: 10, y: 10, width: 190, height: 140 },
      viewport: {
        devicePixelRatio: window.devicePixelRatio,
        height: window.innerHeight,
        width: window.innerWidth,
      },
    });
  });

  it("falls back after 250ms when paint frames do not run and delivers only once", () => {
    vi.useFakeTimers();
    const animationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });

    vi.advanceTimersByTime(249);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.REGION_SELECTED,
        ...TEST_IDENTITY,
      }),
    );

    let frameTime = 0;
    while (animationFrames.length > 0) {
      animationFrames.shift()!(frameTime);
      frameTime += 16;
    }
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
  });

  it("does not let a fallback deliver after its selector generation is canceled", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));

    startRegionSelector(TEST_IDENTITY, "video");
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });

    expect(cancelRegionSelector(TEST_IDENTITY)).toBe(true);
    vi.advanceTimersByTime(250);

    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
  });

  it("reports terminal selection state while completion waits for paint", async () => {
    const animationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });

    expect(getOverlay()).toBeNull();
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);

    animationFrames.shift()!(0);
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);

    animationFrames.shift()!(16);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.REGION_SELECTED,
        ...TEST_IDENTITY,
      }),
    );
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);
    await vi.waitFor(() => {
      expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
    });
  });

  it("keeps terminal selection state until background delivery settles", async () => {
    const animationFrames: FrameRequestCallback[] = [];
    let resolveDelivery!: (value: unknown) => void;
    const delivery = new Promise<unknown>((resolve) => {
      resolveDelivery = resolve;
    });
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockReturnValueOnce(
      delivery,
    );
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });
    animationFrames.shift()!(0);
    animationFrames.shift()!(16);

    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);
    resolveDelivery({ accepted: true });
    await vi.waitFor(() => {
      expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
    });
  });

  it("clears terminal selection state after background delivery rejects", async () => {
    const animationFrames: FrameRequestCallback[] = [];
    (
      chrome.runtime.sendMessage as ReturnType<typeof vi.fn>
    ).mockRejectedValueOnce(new Error("worker unavailable"));
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });
    animationFrames.shift()!(0);
    animationFrames.shift()!(16);

    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);
    await vi.waitFor(() => {
      expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
    });
  });

  it("clears terminal selection state when background delivery throws synchronously", async () => {
    const animationFrames: FrameRequestCallback[] = [];
    (
      chrome.runtime.sendMessage as ReturnType<typeof vi.fn>
    ).mockImplementationOnce(() => {
      throw new Error("worker unavailable");
    });
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });
    animationFrames.shift()!(0);

    expect(() => animationFrames.shift()!(16)).not.toThrow();
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);
    await vi.waitFor(() => {
      expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
    });
  });

  it("does not let an older delivery clear a newer terminal generation", async () => {
    const secondIdentity = {
      ...TEST_IDENTITY,
      attemptId: "attempt-2",
    };
    const animationFrames: FrameRequestCallback[] = [];
    let resolveFirstDelivery!: (value: unknown) => void;
    let resolveSecondDelivery!: (value: unknown) => void;
    const firstDelivery = new Promise<unknown>((resolve) => {
      resolveFirstDelivery = resolve;
    });
    const secondDelivery = new Promise<unknown>((resolve) => {
      resolveSecondDelivery = resolve;
    });
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(firstDelivery)
      .mockReturnValueOnce(secondDelivery);
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });
    animationFrames.shift()!(0);
    animationFrames.shift()!(16);
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);

    startRegionSelector(secondIdentity);
    fireMouseSequence(getOverlay()!, { x: 20, y: 20 }, { x: 220, y: 170 });
    animationFrames.shift()!(32);
    animationFrames.shift()!(48);
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
    expect(isRegionSelectorActive(secondIdentity)).toBe(true);

    resolveFirstDelivery({ accepted: true });
    await firstDelivery;
    await Promise.resolve();
    await Promise.resolve();
    expect(isRegionSelectorActive(secondIdentity)).toBe(true);

    resolveSecondDelivery({ accepted: true });
    await vi.waitFor(() => {
      expect(isRegionSelectorActive(secondIdentity)).toBe(false);
    });
  });

  it("cancels a pending completion before it can dispatch", () => {
    const animationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });

    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(true);
    expect(cancelRegionSelector(TEST_IDENTITY)).toBe(true);
    animationFrames.shift()!(0);
    animationFrames.shift()!(16);

    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(isRegionSelectorActive(TEST_IDENTITY)).toBe(false);
  });

  it("does not send a stale region after the selector restarts before capture", () => {
    const animationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        animationFrames.push(callback);
        return animationFrames.length;
      }),
    );

    startRegionSelector(TEST_IDENTITY);
    fireMouseSequence(getOverlay()!, { x: 10, y: 10 }, { x: 200, y: 150 });

    animationFrames.shift()!(0);
    expect(animationFrames).toHaveLength(1);

    startRegionSelector(TEST_IDENTITY);
    animationFrames.shift()!(16);

    expect(getOverlay()).not.toBeNull();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it("cancels when region is smaller than 30x30", () => {
    startRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;

    fireMouseSequence(overlay, { x: 10, y: 10 }, { x: 20, y: 20 });

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.REGION_CANCELED,
      ...TEST_IDENTITY,
    });
  });

  it("cleans up overlay after completed selection", () => {
    startRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;

    fireMouseSequence(overlay, { x: 0, y: 0 }, { x: 100, y: 100 });

    expect(getOverlay()).toBeNull();
    expect(document.body.style.userSelect).toBe("");
  });

  it("cleans up overlay when Escape is pressed", () => {
    startRegionSelector(TEST_IDENTITY);
    expect(getOverlay()).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(getOverlay()).toBeNull();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.REGION_CANCELED,
      attemptId: "attempt-1",
      documentToken: "document-1",
    });
  });

  it("cancels and restores the page after the selector watchdog expires", () => {
    vi.useFakeTimers();
    startRegionSelector(TEST_IDENTITY);

    vi.advanceTimersByTime(5 * 60 * 1000);

    expect(getOverlay()).toBeNull();
    expect(document.body.style.userSelect).toBe("");
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.REGION_CANCELED,
      ...TEST_IDENTITY,
    });
    vi.useRealTimers();
  });

  it("handles touch events for selection", () => {
    startRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;

    overlay.dispatchEvent(createTouchEvent("touchstart", 50, 50));
    overlay.dispatchEvent(createTouchEvent("touchmove", 200, 200));
    overlay.dispatchEvent(createTouchEvent("touchend", 200, 200));

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.REGION_SELECTED,
      ...TEST_IDENTITY,
      region: { x: 50, y: 50, width: 150, height: 150 },
      viewport: {
        devicePixelRatio: window.devicePixelRatio,
        height: window.innerHeight,
        width: window.innerWidth,
      },
    });
  });

  it("updates selection box dimensions during drag", () => {
    startRegionSelector(TEST_IDENTITY);
    const overlay = getOverlay()!;
    const selectionBox = document.getElementById("fps-selection-box")!;

    overlay.dispatchEvent(new MouseEvent("mousedown", { clientX: 20, clientY: 30, bubbles: true }));
    overlay.dispatchEvent(new MouseEvent("mousemove", { clientX: 120, clientY: 180, bubbles: true }));

    expect(selectionBox.style.display).toBe("block");
    expect(selectionBox.style.left).toBe("20px");
    expect(selectionBox.style.top).toBe("30px");
    expect(selectionBox.style.width).toBe("100px");
    expect(selectionBox.style.height).toBe("150px");
  });

  it("restores previous userSelect value on cleanup", () => {
    document.body.style.userSelect = "text";
    startRegionSelector(TEST_IDENTITY);

    expect(document.body.style.userSelect).toBe("none");

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(document.body.style.userSelect).toBe("text");
  });

  it("restores body selection state when selector is restarted before cleanup", () => {
    document.body.style.userSelect = "text";

    startRegionSelector(TEST_IDENTITY);
    startRegionSelector(TEST_IDENTITY);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(getOverlay()).toBeNull();
    expect(document.body.style.userSelect).toBe("text");
  });
});
