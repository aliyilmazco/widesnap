import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MessageType } from "@/shared/types";

// Mock the region-selector module (imported by content/index.ts)
const mockStartRegionSelector = vi.fn();
const mockCancelRegionSelector = vi.fn();
const mockIsRegionSelectorActive = vi.fn();
vi.mock("@/content/region-selector", () => ({
  cancelRegionSelector: (...args: unknown[]) =>
    mockCancelRegionSelector(...args),
  isRegionSelectorActive: (...args: unknown[]) =>
    mockIsRegionSelectorActive(...args),
  startRegionSelector: (...args: unknown[]) => mockStartRegionSelector(...args),
}));

// The content script registers a listener at module level.
// We capture it here so we can call it in tests.
let messageListener: (
  message: Record<string, unknown>,
  sender: unknown,
  sendResponse: (response?: unknown) => void
) => boolean | void;
let documentToken = "";
const ATTEMPT_ID = "attempt-1";
const CONTENT_RUNTIME_KEY = "__widesnapContentRuntimeV1__";

function setupListenerCapture() {
  (chrome.runtime.onMessage.addListener as ReturnType<typeof vi.fn>).mockImplementation(
    (fn: typeof messageListener) => {
      messageListener = fn;
    }
  );
}

async function loadContentScript() {
  vi.resetModules();
  setupListenerCapture();
  await import("@/content/index");
}

/** Helper: send a message to the captured listener and collect the response. */
function sendMessage(message: Record<string, unknown>): unknown {
  let response: unknown = undefined;
  const sendResponse = (r?: unknown) => {
    response = r;
  };
  const messageWithIdentity =
    message.type === MessageType.PING
      ? message
      : {
          attemptId: ATTEMPT_ID,
          documentToken,
          ...message,
        };
  messageListener(messageWithIdentity, {}, sendResponse);
  return response;
}

describe("content script", () => {
  beforeEach(async () => {
    const contentGlobal = globalThis as typeof globalThis & {
      [CONTENT_RUNTIME_KEY]?: { dispose: () => void };
    };
    contentGlobal[CONTENT_RUNTIME_KEY]?.dispose();
    delete contentGlobal[CONTENT_RUNTIME_KEY];
    vi.clearAllMocks();
    // Reset DOM
    document.body.innerHTML = "";
    document.documentElement.scrollTop = 0;
    await loadContentScript();
    documentToken = (
      sendMessage({ type: MessageType.PING }) as { documentToken: string }
    ).documentToken;
  });

  afterEach(() => {
    const contentGlobal = globalThis as typeof globalThis & {
      [CONTENT_RUNTIME_KEY]?: { dispose: () => void };
    };
    contentGlobal[CONTENT_RUNTIME_KEY]?.dispose();
    delete contentGlobal[CONTENT_RUNTIME_KEY];
    vi.restoreAllMocks();
  });

  // ── Listener Registration ──

  it("registers a message listener on import", () => {
    expect(messageListener).toBeDefined();
    expect(typeof messageListener).toBe("function");
  });

  // ── PING ──

  describe("PING message", () => {
    it("responds with a stable document token", () => {
      const response = sendMessage({ type: MessageType.PING });
      expect(response).toEqual({
        status: "ready",
        documentToken: expect.any(String),
      });
    });
  });

  it("registers the content listener only once across duplicate injection", async () => {
    const addListener = chrome.runtime.onMessage.addListener as ReturnType<typeof vi.fn>;
    expect(addListener).toHaveBeenCalledTimes(1);

    await loadContentScript();

    expect(addListener).toHaveBeenCalledTimes(1);
  });

  it("rejects stateful messages for a mismatched document token", () => {
    const ready = sendMessage({ type: MessageType.PING }) as {
      documentToken: string;
    };

    expect(
      sendMessage({
        type: MessageType.SAVE_SCROLL_POSITION,
        attemptId: "attempt-1",
        documentToken: `${ready.documentToken}-stale`,
      }),
    ).toEqual({ accepted: false });
  });

  // ── GET_PAGE_INFO ──

  describe("GET_PAGE_INFO", () => {
    it("returns PageInfo with scroll dimensions", () => {
      const response = sendMessage({ type: MessageType.GET_PAGE_INFO }) as Record<string, unknown>;

      expect(response).toHaveProperty("scrollWidth");
      expect(response).toHaveProperty("scrollHeight");
      expect(response).toHaveProperty("clientWidth");
      expect(response).toHaveProperty("clientHeight");
      expect(response).toHaveProperty("devicePixelRatio");
      expect(response).toHaveProperty("usesInnerScroll");
    });

    it("reports document-level scroll target for simple pages", () => {
      const response = sendMessage({ type: MessageType.GET_PAGE_INFO }) as Record<string, unknown>;

      // A plain jsdom document has no inner scroll container
      expect(response.usesInnerScroll).toBe(false);
      expect(response.containerRect).toBeUndefined();
    });

    it("resets cached scroll target on each GET_PAGE_INFO", () => {
      // First call caches the target
      const first = sendMessage({ type: MessageType.GET_PAGE_INFO }) as Record<string, unknown>;
      // Second call should re-evaluate
      const second = sendMessage({ type: MessageType.GET_PAGE_INFO }) as Record<string, unknown>;

      // Both should be valid PageInfo objects
      expect(first.scrollHeight).toBeDefined();
      expect(second.scrollHeight).toBeDefined();
    });
  });

  describe("GET_FIXED_TOP_OVERLAY_HEIGHT", () => {
    it("measures the fixed top overlay in the current settled layout", () => {
      const navbar = document.createElement("nav");
      navbar.style.position = "fixed";
      navbar.style.top = "0";
      navbar.style.left = "0";
      navbar.style.right = "0";
      navbar.style.height = "96px";
      vi.spyOn(navbar, "getBoundingClientRect").mockReturnValue({
        bottom: 96,
        height: 96,
        left: 0,
        right: window.innerWidth,
        top: 0,
        width: window.innerWidth,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      document.body.appendChild(navbar);

      sendMessage({ type: MessageType.GET_PAGE_INFO });

      expect(
        sendMessage({ type: MessageType.GET_FIXED_TOP_OVERLAY_HEIGHT }),
      ).toEqual({ fixedTopOverlayHeight: 96 });
    });
  });

  // ── SCROLL_TO ──

  describe("SCROLL_TO", () => {
    beforeEach(() => {
      sendMessage({ type: MessageType.SAVE_SCROLL_POSITION });
    });

    it("returns actualY and maxScrollY", () => {
      const response = sendMessage({ type: MessageType.SCROLL_TO, y: 100 }) as Record<string, unknown>;

      expect(response).toHaveProperty("scrolled", true);
      expect(response).toHaveProperty("actualY");
      expect(response).toHaveProperty("maxScrollY");
    });

    it("clamps negative scroll values to 0", () => {
      const response = sendMessage({ type: MessageType.SCROLL_TO, y: -500 }) as Record<string, unknown>;

      // actualY should never be negative
      expect(response.actualY).toBeGreaterThanOrEqual(0);
    });

    it("clamps scroll values above max to maxScrollY", () => {
      // jsdom has no real scrolling, so scrollHeight === clientHeight and maxScrollY === 0
      const response = sendMessage({ type: MessageType.SCROLL_TO, y: 99999 }) as Record<string, unknown>;

      const maxY = response.maxScrollY as number;
      const actualY = response.actualY as number;
      expect(actualY).toBeLessThanOrEqual(maxY);
    });

    it("scrolls to 0 correctly", () => {
      const response = sendMessage({ type: MessageType.SCROLL_TO, y: 0 }) as Record<string, unknown>;

      expect(response.scrolled).toBe(true);
      expect(response.actualY).toBe(0);
    });
  });

  // ── SAVE / RESTORE scroll position ──

  describe("SAVE_SCROLL_POSITION / RESTORE_SCROLL_POSITION round-trip", () => {
    it("saves and restores scroll position", () => {
      // Save the current position
      const saveResponse = sendMessage({ type: MessageType.SAVE_SCROLL_POSITION });
      expect(saveResponse).toBe(true);

      // Scroll somewhere
      sendMessage({ type: MessageType.SCROLL_TO, y: 100 });

      // Restore
      const restoreResponse = sendMessage({ type: MessageType.RESTORE_SCROLL_POSITION });
      expect(restoreResponse).toBe(true);
    });

    it("SAVE returns true", () => {
      expect(sendMessage({ type: MessageType.SAVE_SCROLL_POSITION })).toBe(true);
    });

    it("RESTORE returns true", () => {
      // Save first so there is something to restore
      sendMessage({ type: MessageType.SAVE_SCROLL_POSITION });
      expect(sendMessage({ type: MessageType.RESTORE_SCROLL_POSITION })).toBe(true);
    });
  });

  // ── HIDE / RESTORE fixed elements ──

  describe("hideFixedElements / restoreFixedElements", () => {
    beforeEach(() => {
      sendMessage({ type: MessageType.SAVE_SCROLL_POSITION });
    });

    it("hides elements with position:fixed", () => {
      const fixedEl = document.createElement("div");
      fixedEl.style.position = "fixed";
      fixedEl.style.top = "0";
      fixedEl.style.left = "0";
      fixedEl.style.width = "100%";
      fixedEl.style.height = "60px";
      document.body.appendChild(fixedEl);

      // Need GET_PAGE_INFO first to establish scroll target (resets cache)
      sendMessage({ type: MessageType.GET_PAGE_INFO });

      const hideResponse = sendMessage({ type: MessageType.HIDE_FIXED_ELEMENTS });
      expect(hideResponse).toBe(true);
      expect(fixedEl.style.visibility).toBe("hidden");
    });

    it("hides elements with position:sticky", () => {
      const stickyEl = document.createElement("div");
      stickyEl.style.position = "sticky";
      stickyEl.style.top = "0";
      stickyEl.style.width = "100%";
      stickyEl.style.height = "50px";
      document.body.appendChild(stickyEl);

      sendMessage({ type: MessageType.GET_PAGE_INFO });

      sendMessage({ type: MessageType.HIDE_FIXED_ELEMENTS });
      expect(stickyEl.style.visibility).toBe("hidden");
    });

    it("restores elements after hiding", () => {
      const fixedEl = document.createElement("div");
      fixedEl.style.position = "fixed";
      fixedEl.style.visibility = "visible";
      fixedEl.style.width = "100%";
      fixedEl.style.height = "60px";
      document.body.appendChild(fixedEl);

      sendMessage({ type: MessageType.GET_PAGE_INFO });

      sendMessage({ type: MessageType.HIDE_FIXED_ELEMENTS });
      expect(fixedEl.style.visibility).toBe("hidden");

      sendMessage({ type: MessageType.RESTORE_FIXED_ELEMENTS });
      expect(fixedEl.style.visibility).toBe("visible");
    });

    it("restores original visibility value (including empty string)", () => {
      const fixedEl = document.createElement("div");
      fixedEl.style.position = "fixed";
      fixedEl.style.width = "200px";
      fixedEl.style.height = "60px";
      // No explicit visibility set -> original is ""
      document.body.appendChild(fixedEl);

      sendMessage({ type: MessageType.GET_PAGE_INFO });
      sendMessage({ type: MessageType.HIDE_FIXED_ELEMENTS });
      expect(fixedEl.style.visibility).toBe("hidden");

      sendMessage({ type: MessageType.RESTORE_FIXED_ELEMENTS });
      expect(fixedEl.style.visibility).toBe("");
    });

    it("does not hide elements that are already display:none", () => {
      const hiddenEl = document.createElement("div");
      hiddenEl.style.position = "fixed";
      hiddenEl.style.display = "none";
      hiddenEl.style.width = "100%";
      hiddenEl.style.height = "60px";
      document.body.appendChild(hiddenEl);

      sendMessage({ type: MessageType.GET_PAGE_INFO });
      sendMessage({ type: MessageType.HIDE_FIXED_ELEMENTS });

      // Should NOT have been touched since it was already display:none
      expect(hiddenEl.style.visibility).not.toBe("hidden");
    });

    it("RESTORE_FIXED_ELEMENTS returns true", () => {
      sendMessage({ type: MessageType.HIDE_FIXED_ELEMENTS });
      expect(sendMessage({ type: MessageType.RESTORE_FIXED_ELEMENTS })).toBe(true);
    });
  });

  // ── Countdown ──

  describe("startCountdown / removeCountdown", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("creates a countdown overlay in the DOM", () => {
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 5 });

      const overlay = document.getElementById("fps-countdown-overlay");
      expect(overlay).not.toBeNull();
      expect(overlay!.parentElement).toBe(document.body);
    });

    it("displays the initial countdown number", () => {
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 3 });

      const overlay = document.getElementById("fps-countdown-overlay");
      expect(overlay!.textContent).toContain("3");
    });

    it("announces each visible count with solid Product Craft styling", () => {
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 3 });

      const overlay = document.getElementById("fps-countdown-overlay");
      expect(overlay).toHaveAttribute("role", "status");
      expect(overlay).toHaveAttribute("aria-live", "assertive");
      expect(overlay).toHaveAttribute("aria-atomic", "true");
      expect(overlay).toHaveAttribute(
        "aria-label",
        "Capture starts in 3 seconds.",
      );
      expect(overlay?.style.background).toBe("rgba(9, 19, 33, 0.72)");
      expect(overlay?.style.backdropFilter).toBe("");
      expect(overlay?.style.fontFamily).toBe(
        '"Avenir Next", "Segoe UI Variable", "SF Pro Display", "Segoe UI", sans-serif',
      );

      vi.advanceTimersByTime(1150);

      expect(overlay).toHaveTextContent("2");
      expect(overlay).toHaveAttribute(
        "aria-label",
        "Capture starts in 2 seconds.",
      );

      vi.advanceTimersByTime(1000);

      expect(overlay).toHaveTextContent("1");
      expect(overlay).toHaveAttribute(
        "aria-label",
        "Capture starts in 1 second.",
      );
    });

    it("updates each one-second tick without visual animation when reduced motion is preferred", () => {
      const originalMatchMedia = window.matchMedia;
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: query === "(prefers-reduced-motion: reduce)",
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });

      try {
        sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 3 });
        const overlay = document.getElementById("fps-countdown-overlay")!;
        const counter = overlay.firstElementChild as HTMLElement;

        expect(counter.style.transition).toBe("none");
        vi.advanceTimersByTime(999);
        expect(overlay).toHaveTextContent("3");
        expect(overlay).toHaveAttribute("aria-label", "Capture starts in 3 seconds.");

        vi.advanceTimersByTime(1);
        expect(overlay).toHaveTextContent("2");
        expect(overlay).toHaveAttribute("aria-label", "Capture starts in 2 seconds.");
        expect(counter.style.transform).toBe("");
        expect(counter.style.opacity).toBe("");

        vi.advanceTimersByTime(1000);
        expect(overlay).toHaveTextContent("1");
        expect(overlay).toHaveAttribute("aria-label", "Capture starts in 1 second.");
      } finally {
        Object.defineProperty(window, "matchMedia", {
          configurable: true,
          value: originalMatchMedia,
        });
      }
    });

    it("cancels a pending visual tick when the countdown is removed", () => {
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 3 });
      const overlay = document.getElementById("fps-countdown-overlay")!;

      vi.advanceTimersByTime(1000);
      sendMessage({ type: MessageType.REMOVE_COUNTDOWN });
      vi.advanceTimersByTime(150);

      expect(document.getElementById("fps-countdown-overlay")).toBeNull();
      expect(overlay).toHaveTextContent("3");
      expect(overlay).toHaveAttribute(
        "aria-label",
        "Capture starts in 3 seconds.",
      );
    });

    it("does not let a replaced countdown receive a stale visual tick", () => {
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 3 });
      const replacedOverlay = document.getElementById("fps-countdown-overlay")!;

      vi.advanceTimersByTime(1000);
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 5 });
      const activeOverlay = document.getElementById("fps-countdown-overlay")!;
      vi.advanceTimersByTime(150);

      expect(replacedOverlay).toHaveTextContent("3");
      expect(replacedOverlay).toHaveAttribute(
        "aria-label",
        "Capture starts in 3 seconds.",
      );
      expect(activeOverlay).toHaveTextContent("5");
      expect(activeOverlay).toHaveAttribute(
        "aria-label",
        "Capture starts in 5 seconds.",
      );
    });

    it("removes countdown overlay when REMOVE_COUNTDOWN is sent", () => {
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 5 });
      expect(document.getElementById("fps-countdown-overlay")).not.toBeNull();

      sendMessage({ type: MessageType.REMOVE_COUNTDOWN });
      expect(document.getElementById("fps-countdown-overlay")).toBeNull();
    });

    it("removes overlay automatically when countdown reaches zero", () => {
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 2 });
      expect(document.getElementById("fps-countdown-overlay")).not.toBeNull();

      // Advance past the 2-second countdown
      vi.advanceTimersByTime(2500);

      expect(document.getElementById("fps-countdown-overlay")).toBeNull();
    });

    it("replaces existing countdown when a new one starts", () => {
      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 5 });
      const firstOverlay = document.getElementById("fps-countdown-overlay");
      expect(firstOverlay).not.toBeNull();

      sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 3 });

      // Only one overlay should exist
      const overlays = document.querySelectorAll("#fps-countdown-overlay");
      expect(overlays.length).toBe(1);
      expect(overlays[0].textContent).toContain("3");
    });

    it("REMOVE_COUNTDOWN is safe to call when no countdown exists", () => {
      expect(() => sendMessage({ type: MessageType.REMOVE_COUNTDOWN })).not.toThrow();
    });

    it("START_COUNTDOWN returns true", () => {
      expect(sendMessage({ type: MessageType.START_COUNTDOWN, seconds: 3 })).toBe(true);
    });

    it("REMOVE_COUNTDOWN returns true", () => {
      expect(sendMessage({ type: MessageType.REMOVE_COUNTDOWN })).toBe(true);
    });
  });

  // ── START_REGION_SELECTION ──

  describe("START_REGION_SELECTION", () => {
    it("delegates to startRegionSelector", () => {
      sendMessage({ type: MessageType.START_REGION_SELECTION });
      expect(mockStartRegionSelector).toHaveBeenCalledWith({
        attemptId: ATTEMPT_ID,
        documentToken,
      });
    });

    it("returns true", () => {
      expect(sendMessage({ type: MessageType.START_REGION_SELECTION })).toBe(true);
    });

    it("cancels only the selector matching the abandoned capture identity", () => {
      mockCancelRegionSelector.mockReturnValueOnce(true);

      expect(sendMessage({ type: MessageType.CANCEL_REGION_SELECTION })).toBe(
        true,
      );
      expect(mockCancelRegionSelector).toHaveBeenCalledWith({
        attemptId: ATTEMPT_ID,
        documentToken,
      });
    });

    it("reports whether the matching selector is still active", () => {
      mockIsRegionSelectorActive.mockReturnValueOnce(true);

      expect(
        sendMessage({ type: MessageType.GET_REGION_SELECTION_STATE }),
      ).toEqual({ active: true });
      expect(mockIsRegionSelectorActive).toHaveBeenCalledWith({
        attemptId: ATTEMPT_ID,
        documentToken,
      });
    });

    it("rejects a selector state query for a stale document token", () => {
      expect(
        sendMessage({
          type: MessageType.GET_REGION_SELECTION_STATE,
          documentToken: `${documentToken}-stale`,
        }),
      ).toEqual({ accepted: false });
      expect(mockIsRegionSelectorActive).not.toHaveBeenCalled();
    });
  });

  // ── Default / unknown messages ──

  describe("unknown messages", () => {
    it("responds with null for unrecognized message types", () => {
      const response = sendMessage({ type: "UNKNOWN_TYPE" });
      expect(response).toBeNull();
    });
  });
});
