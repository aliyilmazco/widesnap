import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CaptureMode, MessageType } from "@/shared/types";
import {
  MAX_CAPTURE_DATA_URL_CHARS,
  MAX_CAPTURE_STEPS,
} from "@/background/captureBudget";

// ── Mocks (must be declared before the dynamic import) ──

// Track the listeners that the service worker registers at module level
let messageListeners: Array<(...args: unknown[]) => unknown> = [];
let commandListeners: Array<(command: string) => void> = [];
let tabRemovedListeners: Array<(tabId: number) => void> = [];
let tabUpdatedListeners: Array<(tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) => void> = [];
let sessionStorageState: Record<string, unknown> = {};
let defaultTabUrl = "https://example.com";
let defaultDocumentToken = "document-1";
let defaultRegionSelectionActive = true;

// Capture-support helpers
const mockGetCaptureSupport = vi.fn();
const mockGetCaptureModeAvailability = vi.fn();
vi.mock("@/shared/captureSupport", () => ({
  getCaptureSupport: (...args: unknown[]) => mockGetCaptureSupport(...args),
  getCaptureModeAvailability: (...args: unknown[]) => mockGetCaptureModeAvailability(...args),
}));

const mockGetSettings = vi.fn().mockResolvedValue({ scrollDelay: 100 });
vi.mock("@/shared/storage", () => ({
  getSettings: (...args: unknown[]) => mockGetSettings(...args),
}));

const mockSetCaptureFeedback = vi.fn().mockResolvedValue(undefined);
const mockClearCaptureFeedbackIfOwner = vi.fn().mockResolvedValue(false);
const mockClearAllOwnedCaptureFeedback = vi.fn().mockResolvedValue(undefined);
vi.mock("@/shared/captureFeedback", () => ({
  CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS: 1_000,
  setCaptureFeedback: (...args: unknown[]) => mockSetCaptureFeedback(...args),
  clearCaptureFeedbackIfOwner: (...args: unknown[]) =>
    mockClearCaptureFeedbackIfOwner(...args),
  clearAllOwnedCaptureFeedback: (...args: unknown[]) =>
    mockClearAllOwnedCaptureFeedback(...args),
}));

const mockGetEditorUrl = vi.fn().mockReturnValue("chrome-extension://mock-id/src/editor/index.html");
const mockCleanupExpiredCapturedImageSessions = vi.fn().mockResolvedValue(undefined);
const mockClearCapturedImage = vi.fn().mockResolvedValue(undefined);
vi.mock("@/shared/messages", () => ({
  cleanupExpiredCapturedImageSessions: (...args: unknown[]) =>
    mockCleanupExpiredCapturedImageSessions(...args),
  clearCapturedImage: (...args: unknown[]) => mockClearCapturedImage(...args),
  getEditorUrl: (...args: unknown[]) => mockGetEditorUrl(...args),
}));

const mockCleanupOrphanedHistoryStorage = vi.fn().mockResolvedValue(undefined);
vi.mock("@/shared/history", () => ({
  cleanupOrphanedHistoryStorage: (...args: unknown[]) =>
    mockCleanupOrphanedHistoryStorage(...args),
}));

const mockCleanupExpiredVideoRecordings = vi.fn().mockResolvedValue(undefined);
vi.mock("@/shared/videoStorage", () => ({
  cleanupExpiredVideoRecordings: (...args: unknown[]) => mockCleanupExpiredVideoRecordings(...args),
}));

const mockGetVideoRecordingSession = vi.fn().mockResolvedValue(null);
const mockGetVideoRegionSelectionSession = vi.fn().mockResolvedValue(null);
let mockJournalGeneration = 0;
const mockAllocateDurableJournalGeneration = vi.fn(async (
  minimumGeneration = 0,
  _timeoutMs = 0,
) => {
  mockJournalGeneration = Math.max(mockJournalGeneration + 1, minimumGeneration + 1);
  return mockJournalGeneration;
});
let mirroredVideoRecordingSession: { id: string; status: string } | null = null;
vi.mock("@/shared/journalGeneration", () => ({
  allocateDurableJournalGeneration: (...args: unknown[]) =>
    mockAllocateDurableJournalGeneration(...args as [number?, number?]),
}));
vi.mock("@/shared/videoSession", () => ({
  getVideoRecordingSession: (...args: unknown[]) => mockGetVideoRecordingSession(...args),
  getVideoRegionSelectionSession: (...args: unknown[]) => mockGetVideoRegionSelectionSession(...args),
}));

const mockStartVideoRecording = vi.fn().mockResolvedValue({
  id: "video-active",
  status: "starting",
});
const mockStartVideoRegionSelection = vi.fn().mockResolvedValue({
  id: "video-region-active",
  tabId: 1,
  documentToken: "document-1",
});
const mockCancelVideoRecordingStart = vi.fn().mockResolvedValue(true);
const mockControlVideoRecording = vi.fn().mockResolvedValue("recording");
const mockUpdateVideoRecordingStatus = vi.fn(
  async (...args: unknown[]): Promise<{ id: string; status: string } | null> => ({
    id: "video-active",
    status: typeof args[1] === "string" ? args[1] : "recording",
  }),
);
const mockMirrorVideoRecordingStatus = vi.fn(async (...args: unknown[]) => {
  const session = await mockUpdateVideoRecordingStatus(...args);
  mirroredVideoRecordingSession = session;
  return session;
});
const mockCompleteVideoRecording = vi.fn().mockResolvedValue(true);
const mockFailVideoRecording = vi.fn().mockResolvedValue(true);
const mockCompleteVideoRegionSelection = vi.fn().mockResolvedValue(undefined);
const mockCancelVideoRegionSelection = vi.fn().mockResolvedValue(undefined);
const mockAbandonVideoRegionSelectionForTab = vi.fn().mockResolvedValue(undefined);
const mockReconcileVideoRecordingState = vi.fn().mockResolvedValue({ activeStatus: null });
vi.mock("@/background/videoRecording", () => ({
  startVideoRecording: (...args: unknown[]) => mockStartVideoRecording(...args),
  startVideoRegionSelection: (...args: unknown[]) => mockStartVideoRegionSelection(...args),
  cancelVideoRecordingStart: (...args: unknown[]) => mockCancelVideoRecordingStart(...args),
  controlVideoRecording: (...args: unknown[]) => mockControlVideoRecording(...args),
  updateVideoRecordingStatus: (...args: unknown[]) => mockUpdateVideoRecordingStatus(...args),
  mirrorVideoRecordingStatus: (...args: unknown[]) => mockMirrorVideoRecordingStatus(...args),
  completeVideoRecording: (...args: unknown[]) => mockCompleteVideoRecording(...args),
  failVideoRecording: (...args: unknown[]) => mockFailVideoRecording(...args),
  completeVideoRegionSelection: (...args: unknown[]) => mockCompleteVideoRegionSelection(...args),
  cancelVideoRegionSelection: (...args: unknown[]) => mockCancelVideoRegionSelection(...args),
  abandonVideoRegionSelectionForTab: (...args: unknown[]) => mockAbandonVideoRegionSelectionForTab(...args),
  reconcileVideoRecordingState: (...args: unknown[]) => mockReconcileVideoRecordingState(...args),
}));

const mockBlobToDataUrl = vi.fn().mockResolvedValue("data:image/png;base64,cropped");
vi.mock("@/shared/dataUrl", () => ({
  blobToDataUrl: (...args: unknown[]) => mockBlobToDataUrl(...args),
}));

const mockPrepareEditorLaunchState = vi.fn().mockResolvedValue({
  captureId: "capture-test-123",
  historyId: "ss-test-456",
});
vi.mock("@/background/editorLaunch", () => ({
  prepareEditorLaunchState: (...args: unknown[]) => mockPrepareEditorLaunchState(...args),
}));

const mockGetCaptureModeForCommand = vi.fn();
const mockGetCanvasScaleInfo = vi.fn().mockReturnValue({ scale: 1, width: 800, height: 600 });
const mockGetCapturePlacementOffsets = vi.fn().mockReturnValue([0, 600]);
vi.mock("@/background/captureUtils", () => ({
  getCaptureModeForCommand: (...args: unknown[]) => mockGetCaptureModeForCommand(...args),
  getCanvasScaleInfo: (...args: unknown[]) => mockGetCanvasScaleInfo(...args),
  getCapturePlacementOffsets: (...args: unknown[]) => mockGetCapturePlacementOffsets(...args),
}));

// Mock the content script file import (Vite ?script suffix)
vi.mock("../content/index.ts?script&iife", () => ({
  default: "content-script.js",
}));

// Extend the global chrome mock before importing the module
function setupChromeMocks() {
  // chrome.commands
  (globalThis as Record<string, unknown>).chrome = {
    ...chrome,
    commands: {
      onCommand: {
        addListener: vi.fn((fn: (command: string) => void) => {
          commandListeners.push(fn);
        }),
      },
    },
    runtime: {
      ...chrome.runtime,
      onMessage: {
        addListener: vi.fn((fn: (...args: unknown[]) => unknown) => {
          messageListeners.push(fn);
        }),
        removeListener: vi.fn(),
      },
      getURL: vi.fn((path: string) => `chrome-extension://mock-id/${path}`),
      sendMessage: vi.fn(),
    },
    tabs: {
      ...chrome.tabs,
      onRemoved: {
        addListener: vi.fn((fn: (tabId: number) => void) => {
          tabRemovedListeners.push(fn);
        }),
      },
      onUpdated: {
        addListener: vi.fn((fn: (tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) => void) => {
          tabUpdatedListeners.push(fn);
        }),
      },
      get: vi.fn().mockResolvedValue({
        id: 1,
        windowId: 7,
        url: defaultTabUrl,
        title: "Example",
        incognito: false,
      }),
      query: vi.fn().mockResolvedValue([
        {
          id: 1,
          windowId: 7,
          url: defaultTabUrl,
          title: "Example",
          incognito: false,
        },
      ]),
      captureVisibleTab: vi.fn().mockResolvedValue("data:image/png;base64,mock"),
      sendMessage: vi.fn(
        (
          _tabId: number,
          message: { documentToken?: string; type: MessageType },
        ) =>
          Promise.resolve(
            message.type === MessageType.PING
              ? {
                  status: "ready",
                  documentToken: defaultDocumentToken,
                }
              : message.type === MessageType.GET_REGION_SELECTION_STATE
                ? {
                    active:
                      defaultRegionSelectionActive &&
                      message.documentToken === defaultDocumentToken,
                  }
              : true,
          ),
      ),
      create: vi.fn().mockResolvedValue({}),
    },
    scripting: {
      executeScript: vi.fn().mockResolvedValue([]),
    },
    action: {
      getBadgeText: vi.fn(async () => {
        const calls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        return (calls[calls.length - 1]?.[0] as { text?: string } | undefined)?.text ?? "";
      }),
      setBadgeText: vi.fn().mockResolvedValue(undefined),
      setBadgeBackgroundColor: vi.fn().mockResolvedValue(undefined),
    },
    storage: {
      ...chrome.storage,
      session: {
        get: vi.fn(async (
          keys: string | string[] | Record<string, unknown> | null = null,
        ) => {
          if (keys === null) return structuredClone(sessionStorageState);
          if (typeof keys === "string") {
            return {
              [keys]: sessionStorageState[keys] === undefined
                ? undefined
                : structuredClone(sessionStorageState[keys]),
            };
          }
          if (Array.isArray(keys)) {
            return Object.fromEntries(keys.map((key) => [
              key,
              sessionStorageState[key] === undefined
                ? undefined
                : structuredClone(sessionStorageState[key]),
            ]));
          }
          return Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [
            key,
            sessionStorageState[key] === undefined
              ? fallback
              : structuredClone(sessionStorageState[key]),
          ]));
        }),
        set: vi.fn(async (values: Record<string, unknown>) => {
          Object.assign(sessionStorageState, structuredClone(values));
        }),
        remove: vi.fn(async (keys: string | string[]) => {
          for (const key of Array.isArray(keys) ? keys : [keys]) {
            delete sessionStorageState[key];
          }
        }),
      },
    },
  };
}

// ── Helpers ──

/** Import the service worker module fresh (side effects register listeners). */
async function loadServiceWorker() {
  // Reset the vi module registry so side effects re-run
  vi.resetModules();
  messageListeners = [];
  commandListeners = [];
  tabRemovedListeners = [];
  tabUpdatedListeners = [];
  setupChromeMocks();
  await import("@/background/service-worker");
}

/** Find the message listener that handles START_CAPTURE (first one registered). */
function getStartCaptureListener() {
  return messageListeners[0];
}

/** Find the message listener that handles REGION_SELECTED (second one registered). */
function getRegionSelectedListener() {
  return messageListeners[1];
}

/** Find the command listener. */
function getCommandListener() {
  return commandListeners[0];
}

function getPersistedCapturePhase(): unknown {
  return getPersistedCaptureAttempt()?.phase;
}

function getPersistedCaptureAttempt(): Record<string, unknown> | undefined {
  const journalEvents = Object.entries(sessionStorageState)
    .filter(([key]) => key.startsWith("widesnapCaptureAttemptJournal:"))
    .map(([, value]) => value as {
      attempt?: Record<string, unknown>;
      eventGeneration?: number;
      kind?: string;
      ownerGeneration?: number;
      ownerId?: string;
    });
  if (journalEvents.length > 0) {
    const terminalGeneration = journalEvents.reduce(
      (latest, event) => event.kind === "tombstone"
        ? Math.max(latest, event.ownerGeneration ?? -1)
        : latest,
      -1,
    );
    return journalEvents
      .filter((event) => (
        event.kind === "snapshot"
        && typeof event.ownerGeneration === "number"
        && event.ownerGeneration > terminalGeneration
        && event.attempt
      ))
      .sort((left, right) => (
        (right.ownerGeneration ?? -1) - (left.ownerGeneration ?? -1)
        || (right.eventGeneration ?? -1) - (left.eventGeneration ?? -1)
      ))[0]?.attempt;
  }
  return (sessionStorageState.widesnapActiveCaptureAttempt as {
    attempt?: Record<string, unknown>;
  } | undefined)?.attempt;
}

function seedPersistedCaptureAttempt(
  phase: "countdown" | "capturing" | "selecting-region" | "capturing-region",
  mode: CaptureMode,
  documentToken = "document-1",
) {
  sessionStorageState.widesnapActiveCaptureAttempt = {
    attempt: {
      context: {
        attemptId: "abandoned-attempt",
        tabId: 1,
        windowId: 7,
        url: "https://example.com",
        title: "Example",
        incognito: false,
        createdAt: Date.now(),
      },
      documentToken,
      mode,
      phase,
    },
    updatedAt: Date.now(),
    version: 1,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, reject, resolve };
}

// ══ Tests ══

describe("service-worker", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    sessionStorageState = {};
    defaultTabUrl = "https://example.com";
    defaultDocumentToken = "document-1";
    defaultRegionSelectionActive = true;
    mirroredVideoRecordingSession = null;
    mockJournalGeneration = 0;
    mockGetVideoRecordingSession.mockImplementation(async () => mirroredVideoRecordingSession);
    mockGetVideoRegionSelectionSession.mockResolvedValue(null);
    vi.clearAllMocks();
    await loadServiceWorker();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── Listener Registration ──

  describe("listener registration", () => {
    it("registers capture, region, and offscreen-video message listeners", () => {
      expect(messageListeners.length).toBe(3);
      expect(commandListeners.length).toBe(1);
      expect(tabRemovedListeners.length).toBe(1);
      expect(tabUpdatedListeners.length).toBe(1);
    });

    it("abandons video region selection when its tab closes or starts a new document", async () => {
      tabRemovedListeners[0](17);
      tabUpdatedListeners[0](23, { status: "loading" });
      tabUpdatedListeners[0](31, { status: "complete" });

      await vi.waitFor(() => {
        expect(mockAbandonVideoRegionSelectionForTab).toHaveBeenCalledTimes(2);
      });
      expect(mockAbandonVideoRegionSelectionForTab).toHaveBeenNthCalledWith(1, 17);
      expect(mockAbandonVideoRegionSelectionForTab).toHaveBeenNthCalledWith(2, 23);
    });

    it("releases a persisted screenshot region selection when its tab closes or reloads", async () => {
      seedPersistedCaptureAttempt("selecting-region", CaptureMode.Region);

      tabRemovedListeners[0](1);

      await vi.waitFor(() => {
        expect(getPersistedCaptureAttempt()).toBeUndefined();
      });

      seedPersistedCaptureAttempt("selecting-region", CaptureMode.Region);
      tabUpdatedListeners[0](1, { status: "loading" });

      await vi.waitFor(() => {
        expect(getPersistedCaptureAttempt()).toBeUndefined();
      });
    });

    it("finishes captured-image cleanup before scanning orphaned history", async () => {
      vi.clearAllMocks();
      const callOrder: string[] = [];
      let releaseCapturedImageCleanup!: () => void;
      const capturedImageCleanupGate = new Promise<void>((resolve) => {
        releaseCapturedImageCleanup = resolve;
      });
      mockCleanupExpiredCapturedImageSessions.mockImplementationOnce(async () => {
        callOrder.push("captured-image:start");
        await capturedImageCleanupGate;
        callOrder.push("captured-image:end");
      });
      mockCleanupOrphanedHistoryStorage.mockImplementationOnce(async () => {
        callOrder.push("history");
      });

      await loadServiceWorker();
      await Promise.resolve();

      expect(callOrder).toEqual(["captured-image:start"]);

      releaseCapturedImageCleanup();
      await vi.waitFor(() => {
        expect(callOrder).toEqual([
          "captured-image:start",
          "captured-image:end",
          "history",
        ]);
      });
    });

    it("keeps worker startup available when maintenance fails", async () => {
      const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockCleanupExpiredCapturedImageSessions.mockRejectedValueOnce(
        new Error("storage unavailable"),
      );

      await loadServiceWorker();
      await Promise.resolve();

      expect(messageListeners).toHaveLength(3);
      expect(commandListeners).toHaveLength(1);
      expect(consoleWarn).toHaveBeenCalledWith(
        "[WideSnap]",
        "Startup cleanup failed for captured-image sessions:",
        expect.any(Error),
      );
      expect(mockCleanupOrphanedHistoryStorage).toHaveBeenCalled();
      expect(mockCleanupExpiredVideoRecordings).toHaveBeenCalled();
      expect(mockReconcileVideoRecordingState).toHaveBeenCalled();
    });

    it("surfaces a retained terminal recovery failure without clearing the session", async () => {
      vi.clearAllMocks();
      const recoveryError = new Error("Finalized result is not available yet");
      recoveryError.name = "VideoRecordingTerminalRecoveryError";
      Object.assign(recoveryError, { recordingId: "video-terminal-recovery" });
      mockReconcileVideoRecordingState.mockRejectedValueOnce(recoveryError);
      mockGetVideoRecordingSession.mockResolvedValue({
        id: "video-terminal-recovery",
        status: "finalizing",
      });
      vi.spyOn(console, "warn").mockImplementation(() => {});

      await loadServiceWorker();

      await vi.waitFor(() => {
        expect(mockSetCaptureFeedback).toHaveBeenCalledWith(expect.objectContaining({
          kind: "error",
          requestedMode: "video",
          message: "The video action could not be completed.",
          detail: "The recording session was retained so recovery can be retried.",
        }));
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });
      expect(mockFailVideoRecording).not.toHaveBeenCalled();
    });

    it("bounds a hung maintenance step before reconciling and accepting video work", async () => {
      vi.clearAllMocks();
      const cleanup = deferred<void>();
      mockCleanupExpiredVideoRecordings.mockImplementationOnce(() => cleanup.promise);
      const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

      await loadServiceWorker();
      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "maintenance-timeout-start",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.advanceTimersByTimeAsync(1_999);
      expect(mockReconcileVideoRecordingState).not.toHaveBeenCalled();
      expect(mockStartVideoRecording).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      await vi.waitFor(() => {
        expect(mockReconcileVideoRecordingState).toHaveBeenCalledOnce();
        expect(mockStartVideoRecording).toHaveBeenCalledOnce();
      });
      expect(consoleWarn).toHaveBeenCalledWith(
        "[WideSnap]",
        "Startup cleanup failed for expired video recordings:",
        expect.objectContaining({ name: "TimeoutError" }),
      );
    });

    it("waits for video reconciliation before starting a cold-start recording", async () => {
      vi.clearAllMocks();
      let finishReconciliation!: () => void;
      mockReconcileVideoRecordingState.mockImplementationOnce(() => new Promise<void>((resolve) => {
        finishReconciliation = resolve;
      }));

      await loadServiceWorker();
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalledTimes(1));

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "cold-start-recording",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.advanceTimersByTimeAsync(25);
      expect(mockStartVideoRecording).not.toHaveBeenCalled();

      finishReconciliation();
      await vi.waitFor(() => {
        expect(mockStartVideoRecording).toHaveBeenCalledWith(
          { quality: "720p", includeAudio: false },
          undefined,
          undefined,
          expect.any(AbortSignal),
          "cold-start-recording",
        );
      });
    });

    it("retries video reconciliation after a failed cold-start attempt", async () => {
      vi.clearAllMocks();
      const retry = deferred<void>();
      const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockReconcileVideoRecordingState
        .mockRejectedValueOnce(new Error("offscreen unavailable"))
        .mockImplementationOnce(() => retry.promise);

      await loadServiceWorker();
      await vi.waitFor(() => {
        expect(mockReconcileVideoRecordingState).toHaveBeenCalledTimes(1);
      });

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "retry-reconciliation-recording",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => {
        expect(mockReconcileVideoRecordingState).toHaveBeenCalledTimes(2);
      });
      expect(mockStartVideoRecording).not.toHaveBeenCalled();

      retry.resolve();
      await vi.waitFor(() => {
        expect(mockStartVideoRecording).toHaveBeenCalledOnce();
      });
      expect(consoleWarn).toHaveBeenCalledWith(
        "[WideSnap]",
        "Could not reconcile the active video recording:",
        expect.any(Error),
      );
    });

    it("re-probes recording readiness for each later lifecycle entry", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalledOnce());
      await Promise.resolve();
      await Promise.resolve();
      vi.clearAllMocks();
      mockGetVideoRecordingSession.mockResolvedValue({
        id: "video-reprobe",
        status: "recording",
      });

      getStartCaptureListener()({
        type: MessageType.CONTROL_VIDEO_RECORDING,
        recordingId: "video-reprobe",
        action: "pause",
      });
      await vi.waitFor(() => expect(mockControlVideoRecording).toHaveBeenCalledOnce());

      getStartCaptureListener()({
        type: MessageType.CONTROL_VIDEO_RECORDING,
        recordingId: "video-reprobe",
        action: "stop",
      });
      await vi.waitFor(() => expect(mockControlVideoRecording).toHaveBeenCalledTimes(2));

      getStartCaptureListener()({
        type: MessageType.CONTROL_VIDEO_RECORDING,
        recordingId: "video-reprobe",
        action: "pause",
      });
      await vi.waitFor(() => expect(mockControlVideoRecording).toHaveBeenCalledTimes(3));

      expect(mockReconcileVideoRecordingState).toHaveBeenCalledTimes(2);
    });

    it("lets a popup refresh force a bounded recording-state probe", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalledOnce());
      const initialRefreshResponse = vi.fn();
      getStartCaptureListener()(
        { type: MessageType.REFRESH_VIDEO_RECORDING_STATE },
        {},
        initialRefreshResponse,
      );
      await vi.waitFor(() => {
        expect(initialRefreshResponse).toHaveBeenCalledWith({ ok: true });
      });
      vi.clearAllMocks();
      const sendResponse = vi.fn();

      const keepsChannelOpen = getStartCaptureListener()(
        { type: MessageType.REFRESH_VIDEO_RECORDING_STATE },
        {},
        sendResponse,
      );

      expect(keepsChannelOpen).toBe(true);
      await vi.waitFor(() => {
        expect(mockReconcileVideoRecordingState).toHaveBeenCalledOnce();
        expect(sendResponse).toHaveBeenCalledWith({ ok: true });
      });
    });

    it("acknowledges video starts and marks the extension action as preparing", async () => {
      mockGetVideoRecordingSession
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ id: "video-active", status: "starting" });
      const sendResponse = vi.fn();
      const result = getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-request-1",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        sendResponse,
      );

      expect(result).toBe(true);
      await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ ok: true }));
      expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "…" });
    });

    it("uses the current persisted badge after a start result is overtaken by pause", async () => {
      mockStartVideoRecording.mockResolvedValueOnce({
        id: "video-start-badge-race",
        status: "recording",
      });
      mockGetVideoRecordingSession
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ id: "video-start-badge-race", status: "paused" });

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "start-badge-race",
        options: { quality: "720p", includeAudio: false },
      });

      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "II" });
      });
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "REC" });
    });

    it("cancels only the matching pending video-start request", async () => {
      let startSignal!: AbortSignal;
      mockStartVideoRecording.mockImplementationOnce(
        (_options, _region, _expectedTab, signal: AbortSignal) => {
          startSignal = signal;
          return new Promise((_resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
        },
      );
      const startResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-request-1",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        startResponse,
      );
      await vi.waitFor(() => expect(startSignal).toBeDefined());

      const staleCancelResponse = vi.fn();
      getStartCaptureListener()(
        { type: MessageType.CANCEL_VIDEO_START, requestId: "video-request-stale" },
        {},
        staleCancelResponse,
      );
      await vi.waitFor(() => expect(staleCancelResponse).toHaveBeenCalledWith({ ok: true }));
      expect(startSignal.aborted).toBe(false);

      const cancelResponse = vi.fn();
      getStartCaptureListener()(
        { type: MessageType.CANCEL_VIDEO_START, requestId: "video-request-1" },
        {},
        cancelResponse,
      );
      await vi.waitFor(() => {
        expect(startSignal.aborted).toBe(true);
        expect(cancelResponse).toHaveBeenCalledWith({ ok: true });
        expect(startResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
    });

    it("cancels a matching pending selected-area video request", async () => {
      let startSignal!: AbortSignal;
      mockStartVideoRegionSelection.mockImplementationOnce(
        (_options, _files, signal: AbortSignal) => {
          startSignal = signal;
          return new Promise((_resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
        },
      );

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_REGION_SELECTION,
        requestId: "video-region-request-1",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(startSignal).toBeDefined());

      const sendResponse = vi.fn();
      getStartCaptureListener()(
        { type: MessageType.CANCEL_VIDEO_START, requestId: "video-region-request-1" },
        {},
        sendResponse,
      );

      await vi.waitFor(() => {
        expect(startSignal.aborted).toBe(true);
        expect(sendResponse).toHaveBeenCalledWith({ ok: true });
      });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
    });

    it("cancels a completed selector by its persisted popup request id", async () => {
      const selection = {
        id: "video-region-complete-request",
        requestId: "video-region-request-complete",
        tabId: 1,
        windowId: 7,
        incognito: false,
        title: "Example",
        url: "https://example.com",
        documentToken: "document-complete",
        options: { quality: "720p" as const, includeAudio: false },
        createdAt: Date.now(),
      };
      mockGetVideoRegionSelectionSession
        .mockResolvedValueOnce(null)
        .mockResolvedValue(selection);
      mockStartVideoRegionSelection.mockResolvedValueOnce(selection);
      const startResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_REGION_SELECTION,
          requestId: selection.requestId,
          options: selection.options,
        },
        {},
        startResponse,
      );
      await vi.waitFor(() => expect(startResponse).toHaveBeenCalledWith({ ok: true }));

      const cancelResponse = vi.fn();
      getStartCaptureListener()(
        { type: MessageType.CANCEL_VIDEO_START, requestId: selection.requestId },
        {},
        cancelResponse,
      );

      await vi.waitFor(() => {
        expect(mockCancelVideoRegionSelection).toHaveBeenCalledWith(
          selection.id,
          selection.documentToken,
        );
        expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(selection.tabId, {
          type: MessageType.CANCEL_REGION_SELECTION,
          attemptId: selection.id,
          documentToken: selection.documentToken,
        });
        expect(cancelResponse).toHaveBeenCalledWith({ ok: true });
      });
    });

    it("bounds a completed selector cancel when the page never acknowledges", async () => {
      const selection = {
        id: "video-region-hung-cancel",
        requestId: "video-region-hung-request",
        tabId: 1,
        windowId: 7,
        incognito: false,
        title: "Example",
        url: "https://example.com",
        documentToken: "document-hung",
        options: { quality: "720p" as const, includeAudio: false },
        createdAt: Date.now(),
      };
      mockGetVideoRegionSelectionSession.mockResolvedValue(selection);
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise(() => {}));
      const cancelResponse = vi.fn();

      getStartCaptureListener()(
        { type: MessageType.CANCEL_VIDEO_START, requestId: selection.requestId },
        {},
        cancelResponse,
      );
      await vi.advanceTimersByTimeAsync(1_999);
      expect(cancelResponse).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      await vi.waitFor(() => expect(cancelResponse).toHaveBeenCalledWith({ ok: true }));
      expect(mockCancelVideoRegionSelection).toHaveBeenCalledWith(
        selection.id,
        selection.documentToken,
      );
    });

    it("cancels the exact recorder when Cancel arrives after bootstrap", async () => {
      const badgeWrite = deferred<void>();
      mockGetVideoRecordingSession
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ id: "video-bootstrap-complete", status: "starting" });
      mockStartVideoRecording.mockResolvedValueOnce({
        id: "video-bootstrap-complete",
        status: "starting",
      });
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => badgeWrite.promise);

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "video-request-after-bootstrap",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "…" });
      });

      const cancelResponse = vi.fn();
      getStartCaptureListener()(
        {
          type: MessageType.CANCEL_VIDEO_START,
          requestId: "video-request-after-bootstrap",
        },
        {},
        cancelResponse,
      );
      await vi.waitFor(() => {
        expect(mockCancelVideoRecordingStart).toHaveBeenCalledWith(
          "video-bootstrap-complete",
        );
        expect(cancelResponse).toHaveBeenCalledWith({ ok: true });
      });

      badgeWrite.resolve();
    });

    it("cancels a direct recorder by persisted request id after the start request map is gone", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const session = {
        id: "video-response-window",
        requestId: "video-response-window-request",
        status: "recording" as const,
      };
      mockGetVideoRecordingSession
        .mockResolvedValueOnce(null)
        .mockResolvedValue(session);
      mockStartVideoRecording.mockResolvedValueOnce(session);
      const startResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: session.requestId,
          options: { quality: "720p", includeAudio: false },
        },
        {},
        startResponse,
      );
      await vi.waitFor(() => expect(startResponse).toHaveBeenCalledWith({ ok: true }));

      const cancelResponse = vi.fn();
      getStartCaptureListener()(
        { type: MessageType.CANCEL_VIDEO_START, requestId: session.requestId },
        {},
        cancelResponse,
      );

      await vi.waitFor(() => {
        expect(mockCancelVideoRecordingStart).toHaveBeenCalledWith(session.id);
        expect(cancelResponse).toHaveBeenCalledWith({ ok: true });
      });
    });

    it("releases the shared capture-start lock after claiming a slow video start", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      const videoStart = deferred<{ id: string; status: "starting" }>();
      mockStartVideoRecording.mockImplementationOnce(() => videoStart.promise);

      const listener = getStartCaptureListener();
      listener({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "video-request-lock",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());

      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          message: expect.stringContaining("video"),
        }),
      ));
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();

      videoStart.resolve({ id: "video-lock", status: "starting" });
    });

    it("does not hold the shared capture-start lock while a screenshot claim is persisted", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      const stalledCaptureSave = deferred<void>();
      (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => stalledCaptureSave.promise);
      const listener = getStartCaptureListener();

      listener(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => expect(chrome.storage.session.set).toHaveBeenCalledOnce());

      const videoResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-during-screenshot-save",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        videoResponse,
      );

      await vi.waitFor(() => {
        expect(videoResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      }, { timeout: 200, interval: 10 });
      expect(mockStartVideoRecording).not.toHaveBeenCalled();

      stalledCaptureSave.resolve();
    });

    it("releases a failed screenshot bootstrap claim before error feedback settles", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(new Error("capture journal unavailable"));
      mockSetCaptureFeedback.mockImplementationOnce(
        () => new Promise<void>(() => undefined),
      );
      const listener = getStartCaptureListener();

      listener(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());

      const videoResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-failed-screenshot-bootstrap",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        videoResponse,
      );

      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(videoResponse).toHaveBeenCalledWith({ ok: true }));
    });

    it("keeps the capture journal sealed when a timed-out screenshot lands after video starts", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      const lateCaptureSet = deferred<void>();
      const captureSealSet = deferred<void>();
      let applyLateCaptureSet = () => {};
      let applyCaptureSealSet = () => {};
      (chrome.storage.session.set as ReturnType<typeof vi.fn>)
        .mockImplementationOnce((values: Record<string, unknown>) => {
          applyLateCaptureSet = () => {
            Object.assign(sessionStorageState, structuredClone(values));
          };
          return lateCaptureSet.promise;
        })
        .mockImplementationOnce((values: Record<string, unknown>) => {
          applyCaptureSealSet = () => {
            Object.assign(sessionStorageState, structuredClone(values));
          };
          return captureSealSet.promise;
        });
      const listener = getStartCaptureListener();

      listener(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(chrome.storage.session.set).toHaveBeenCalledOnce();
      });
      await vi.advanceTimersByTimeAsync(1_001);
      await vi.waitFor(() => {
        expect(chrome.storage.session.set).toHaveBeenCalledTimes(2);
      });

      const videoResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-capture-save-timeout",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        videoResponse,
      );
      await vi.advanceTimersByTimeAsync(100);
      expect(mockStartVideoRecording).not.toHaveBeenCalled();
      expect(videoResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));

      applyCaptureSealSet();
      captureSealSet.resolve();
      await captureSealSet.promise;
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalled());

      const retryResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-capture-seal",
          options: { quality: "1080p", includeAudio: true },
        },
        {},
        retryResponse,
      );
      await vi.waitFor(() => expect(retryResponse).toHaveBeenCalledWith({ ok: true }));

      applyLateCaptureSet();
      lateCaptureSet.resolve();
      await lateCaptureSet.promise;

      expect(getPersistedCaptureAttempt()).toBeUndefined();
    });

    it("releases an active screenshot attempt when local error feedback never settles", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      (chrome.tabs.captureVisibleTab as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(new Error("capture failed"));
      mockSetCaptureFeedback.mockImplementationOnce(
        () => new Promise<void>(() => undefined),
      );
      const listener = getStartCaptureListener();

      listener(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());
      await vi.advanceTimersByTimeAsync(1_500);
      await vi.waitFor(() => expect(getPersistedCaptureAttempt()).toBeUndefined());

      const videoResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-stalled-screenshot-feedback",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        videoResponse,
      );

      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(videoResponse).toHaveBeenCalledWith({ ok: true }));
    });

    it("releases an active screenshot attempt when the error badge transport never settles", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      (chrome.tabs.captureVisibleTab as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(new Error("capture failed"));
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise<void>(() => undefined));
      const listener = getStartCaptureListener();

      listener(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => expect(chrome.action.setBadgeText).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(1_500);
      await vi.waitFor(() => expect(getPersistedCaptureAttempt()).toBeUndefined());

      const videoResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-stalled-error-badge",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        videoResponse,
      );

      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(videoResponse).toHaveBeenCalledWith({ ok: true }));
    });

    it("evicts a stalled capture rehydrate so a later video start can retry", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      (chrome.storage.session.get as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => new Promise<Record<string, unknown>>(() => undefined))
        .mockResolvedValue({});
      const listener = getStartCaptureListener();
      const firstResponse = vi.fn();

      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-stalled-capture-rehydrate",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        firstResponse,
      );
      await vi.waitFor(() => expect(chrome.storage.session.get).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(2_500);
      await vi.waitFor(() => {
        expect(firstResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });

      const secondResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-stalled-capture-rehydrate",
          options: { quality: "1080p", includeAudio: true },
        },
        {},
        secondResponse,
      );

      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());
      await vi.waitFor(() => {
        expect(secondResponse).toHaveBeenCalledWith({ ok: true });
      });
    });

    it("freshly reconciles a capture journal owner that appears after readiness fulfilled", async () => {
      mockStartVideoRecording.mockRejectedValueOnce(
        new Error("first video bootstrap failed"),
      );
      const listener = getStartCaptureListener();
      const firstResponse = vi.fn();

      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-primes-capture-readiness",
          options: { quality: "480p", includeAudio: false },
        },
        {},
        firstResponse,
      );
      await vi.waitFor(() => {
        expect(firstResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });

      sessionStorageState["widesnapCaptureAttemptJournal:late-external-owner"] = {
        attempt: {
          context: {
            attemptId: "late-external-owner",
            tabId: 1,
            windowId: 7,
            url: "https://example.com",
            title: "Example",
            incognito: false,
            createdAt: Date.now(),
          },
          mode: CaptureMode.VisibleArea,
          phase: "countdown",
        },
        eventGeneration: 5,
        kind: "snapshot",
        ownerGeneration: 5,
        ownerId: "late-external-owner",
        updatedAt: Date.now(),
        version: 1,
      };

      const secondResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-late-external-owner",
          options: { quality: "720p", includeAudio: true },
        },
        {},
        secondResponse,
      );

      await vi.waitFor(() => expect(secondResponse).toHaveBeenCalledWith({ ok: true }));
      expect(getPersistedCaptureAttempt()).toBeUndefined();
      expect(Object.values(sessionStorageState).some((value) => {
        const event = value as { kind?: unknown; ownerGeneration?: unknown };
        return event.kind === "tombstone" && event.ownerGeneration === 5;
      })).toBe(true);
    });

    it("writes a durable idle frontier before video can outlive an unseen older capture", async () => {
      mockJournalGeneration = 5;
      const listener = getStartCaptureListener();
      const videoResponse = vi.fn();

      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-unseen-capture-allocation",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        videoResponse,
      );
      await vi.waitFor(() => expect(videoResponse).toHaveBeenCalledWith({ ok: true }));

      const durableBarrier = Object.values(sessionStorageState).find((value) => {
        const event = value as {
          kind?: unknown;
          ownerGeneration?: unknown;
          ownerId?: unknown;
        };
        return event.kind === "tombstone"
          && event.ownerId === "capture-idle-barrier"
          && event.ownerGeneration === 6;
      });
      expect(durableBarrier).toBeDefined();

      sessionStorageState["widesnapCaptureAttemptJournal:late-unseen-owner"] = {
        attempt: {
          context: {
            attemptId: "late-unseen-owner",
            tabId: 1,
            windowId: 7,
            url: "https://example.com",
            title: "Example",
            incognito: false,
            createdAt: Date.now(),
          },
          mode: CaptureMode.FullPage,
          phase: "countdown",
        },
        eventGeneration: 5,
        kind: "snapshot",
        ownerGeneration: 5,
        ownerId: "late-unseen-owner",
        updatedAt: Date.now(),
        version: 1,
      };
      expect(getPersistedCaptureAttempt()).toBeUndefined();

      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      listener(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledOnce();
      });
    });

    it("prevents a timed-out capture rehydrate from cleaning a later lifecycle", async () => {
      seedPersistedCaptureAttempt("capturing", CaptureMode.FullPage);
      const stalePing = deferred<{
        status: "ready";
        documentToken: string;
      }>();
      let pingCount = 0;
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            pingCount += 1;
            return pingCount === 1
              ? stalePing.promise
              : Promise.resolve({
                  status: "ready",
                  documentToken: "document-1",
                });
          }
          return Promise.resolve(true);
        },
      );
      const listener = getStartCaptureListener();
      const firstResponse = vi.fn();

      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-stale-rehydrate",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        firstResponse,
      );
      await vi.waitFor(() => expect(pingCount).toBe(1));
      await vi.advanceTimersByTimeAsync(1_100);
      await vi.waitFor(() => {
        expect(firstResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });

      const retryResponse = vi.fn();
      listener(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "video-after-rehydrate-retry",
          options: { quality: "1080p", includeAudio: true },
        },
        {},
        retryResponse,
      );
      await vi.waitFor(() => {
        expect(retryResponse).toHaveBeenCalledWith({ ok: true });
      });
      const cleanupCallsBeforeStaleResolution = (
        chrome.tabs.sendMessage as ReturnType<typeof vi.fn>
      ).mock.calls.filter(([, message]) => (
        (message as { type?: MessageType }).type !== MessageType.PING
      )).length;

      stalePing.resolve({ status: "ready", documentToken: "document-1" });
      await Promise.resolve();
      await Promise.resolve();

      expect(
        (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mock.calls.filter(
          ([, message]) => (
            (message as { type?: MessageType }).type !== MessageType.PING
          ),
        ),
      ).toHaveLength(cleanupCallsBeforeStaleResolution);
    });

    it("keeps the action badge aligned with recording, pause, and completion events", async () => {
      const listener = messageListeners[2];

      listener({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-badge",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      listener({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-badge",
        status: "paused",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "II" });
      });

      listener({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-badge",
        status: "stopped",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" });
      });
    });

    it("ignores stale offscreen events without changing the active recording badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockUpdateVideoRecordingStatus.mockResolvedValueOnce(null);
      mockCompleteVideoRecording.mockResolvedValueOnce(false);
      mockFailVideoRecording.mockResolvedValueOnce(false);
      const listener = messageListeners[2];

      listener({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-stale",
        status: "paused",
      });
      await vi.waitFor(() => expect(mockUpdateVideoRecordingStatus).toHaveBeenCalledOnce());

      listener({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-stale",
        status: "stopped",
      });
      await vi.waitFor(() => expect(mockCompleteVideoRecording).toHaveBeenCalledOnce());

      listener({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-stale",
        status: "error",
        error: "late failure",
      });
      await vi.waitFor(() => expect(mockFailVideoRecording).toHaveBeenCalledOnce());

      expect(chrome.action.setBadgeText).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
    });

    it("acknowledges and reports an exact cold-wake recorder error before reconciliation finishes", async () => {
      vi.clearAllMocks();
      const reconciliation = deferred<void>();
      mockReconcileVideoRecordingState.mockImplementationOnce(() => reconciliation.promise);
      mockFailVideoRecording.mockResolvedValueOnce(false);
      mockGetVideoRecordingSession.mockResolvedValue(null);
      await loadServiceWorker();
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalledOnce());
      const sendResponse = vi.fn();

      const keepsChannelOpen = messageListeners[2](
        {
          type: MessageType.OFFSCREEN_VIDEO_EVENT,
          recordingId: "video-cold-error",
          status: "error",
          error: "cold recorder failure",
        },
        {},
        sendResponse,
      );

      expect(keepsChannelOpen).toBe(true);
      await vi.waitFor(() => {
        expect(mockSetCaptureFeedback).toHaveBeenCalledWith(expect.objectContaining({
          kind: "error",
          detail: "No video was saved for this attempt.",
        }));
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
        expect(sendResponse).toHaveBeenCalledWith({ ok: true });
      });
      reconciliation.resolve();
      await Promise.resolve();
      await Promise.resolve();
      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "!" });
    });

    it("reports a cold-wake recorder error after null reconciliation cleared its exact session", async () => {
      vi.clearAllMocks();
      mockReconcileVideoRecordingState.mockResolvedValueOnce({
        activeStatus: null,
        clearedRecordingId: "video-cleared-during-wake",
      });
      mockFailVideoRecording.mockResolvedValueOnce(false);
      mockGetVideoRecordingSession.mockResolvedValue(null);
      await loadServiceWorker();
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalledOnce());
      const sendResponse = vi.fn();

      messageListeners[2](
        {
          type: MessageType.OFFSCREEN_VIDEO_EVENT,
          recordingId: "video-cleared-during-wake",
          status: "error",
          error: "recorder failed while waking",
        },
        {},
        sendResponse,
      );

      await vi.waitFor(() => {
        expect(mockSetCaptureFeedback).toHaveBeenCalledWith(expect.objectContaining({
          kind: "error",
          detail: "No video was saved for this attempt.",
        }));
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
        expect(sendResponse).toHaveBeenCalledWith({ ok: true });
      });
    });

    it("rejects a terminal error acknowledgement when exact session cleanup is not durable", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockFailVideoRecording.mockRejectedValueOnce(
        new Error("session tombstone failed"),
      );
      const sendResponse = vi.fn();

      messageListeners[2](
        {
          type: MessageType.OFFSCREEN_VIDEO_EVENT,
          recordingId: "video-terminal-cleanup-failure",
          status: "error",
          error: "finalization failed",
        },
        {},
        sendResponse,
      );

      await vi.waitFor(() => {
        expect(sendResponse).toHaveBeenCalledWith({
          ok: false,
          error: "The video action could not be completed.",
        });
      });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();

      const retryResponse = vi.fn();
      messageListeners[2](
        {
          type: MessageType.OFFSCREEN_VIDEO_EVENT,
          recordingId: "video-terminal-cleanup-failure",
          status: "error",
          error: "finalization failed",
        },
        {},
        retryResponse,
      );

      await vi.waitFor(() => {
        expect(retryResponse).toHaveBeenCalledWith({ ok: true });
      });
      expect(mockFailVideoRecording).toHaveBeenCalledTimes(2);
    });

    it("uses the persisted monotonic status for late nonterminal recorder events", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" });
      });
      vi.clearAllMocks();
      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-active",
        status: "finalizing",
      });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-active",
        status: "paused",
      });

      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "…" });
      });
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "II" });
    });

    it("resnapshots the current badge after an older recorder event lock completes late", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const oldEvent = deferred<{ id: string; status: string }>();
      mockUpdateVideoRecordingStatus.mockImplementationOnce(() => oldEvent.promise);
      mockControlVideoRecording.mockResolvedValueOnce("recording");
      mockGetVideoRecordingSession.mockResolvedValue({
        id: "video-event-race",
        status: "recording",
      });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-event-race",
        status: "paused",
      });
      await vi.waitFor(() => expect(mockUpdateVideoRecordingStatus).toHaveBeenCalledOnce());

      getStartCaptureListener()({
        type: MessageType.CONTROL_VIDEO_RECORDING,
        recordingId: "video-event-race",
        action: "resume",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      oldEvent.resolve({ id: "video-event-race", status: "paused" });
      await vi.waitFor(() => expect(chrome.action.setBadgeText).toHaveBeenCalledTimes(2));
      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "REC" });
    });

    it("rejects a replacement recording while terminal session cleanup is pending", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const completion = deferred<boolean>();
      mockCompleteVideoRecording.mockImplementationOnce(() => completion.promise);
      mockGetVideoRecordingSession.mockResolvedValue({
        id: "video-old",
        status: "finalizing",
      });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "stopped",
      });
      await vi.waitFor(() => expect(mockCompleteVideoRecording).toHaveBeenCalledOnce());

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "replacement-after-terminal",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.advanceTimersByTimeAsync(25);
      expect(mockStartVideoRecording).not.toHaveBeenCalled();

      completion.resolve(true);
      await vi.advanceTimersByTimeAsync(25);
      expect(mockStartVideoRecording).not.toHaveBeenCalled();
    });

    it("rejects a replacement recording while startup cancellation is pending", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const cancellation = deferred<null>();
      mockControlVideoRecording.mockImplementationOnce(() => cancellation.promise);
      mockGetVideoRecordingSession.mockResolvedValue({
        id: "video-old",
        status: "starting",
      });

      getStartCaptureListener()({
        type: MessageType.CONTROL_VIDEO_RECORDING,
        recordingId: "video-old",
        action: "stop",
      });
      await vi.waitFor(() => expect(mockControlVideoRecording).toHaveBeenCalledOnce());

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "replacement-after-cancel",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.advanceTimersByTimeAsync(25);
      expect(mockStartVideoRecording).not.toHaveBeenCalled();

      cancellation.resolve(null);
      await vi.advanceTimersByTimeAsync(25);
      expect(mockStartVideoRecording).not.toHaveBeenCalled();
    });

    it("processes a recorder status event while a control acknowledgement is pending", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const control = deferred<"paused">();
      mockControlVideoRecording.mockImplementationOnce(() => control.promise);

      getStartCaptureListener()({
        type: MessageType.CONTROL_VIDEO_RECORDING,
        recordingId: "video-active",
        action: "pause",
      });
      await vi.waitFor(() => expect(mockControlVideoRecording).toHaveBeenCalledOnce());

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-active",
        status: "paused",
      });
      await vi.waitFor(() => {
        expect(mockUpdateVideoRecordingStatus).toHaveBeenCalledWith("video-active", "paused");
      });

      control.resolve("paused");
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "II" });
      });
    });

    it("reapplies the newest badge after an older status write completes late", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const oldBadgeWrite = deferred<void>();
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => oldBadgeWrite.promise)
        .mockResolvedValue(undefined);
      mockUpdateVideoRecordingStatus
        .mockResolvedValueOnce({ id: "video-old", status: "paused" })
        .mockResolvedValueOnce({ id: "video-replacement", status: "recording" });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "paused",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "II" });
      });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-replacement",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
        expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledWith({
          color: "#c6283e",
        });
      });
      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "REC" });
      expect(chrome.action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({
        color: "#c6283e",
      });

      oldBadgeWrite.resolve();
      await vi.waitFor(() => {
        const textCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        expect(textCalls[textCalls.length - 1]).toEqual([{ text: "REC" }]);
        expect(chrome.action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({
          color: "#c6283e",
        });
      });
      expect(chrome.action.setBadgeBackgroundColor).not.toHaveBeenCalledWith({
        color: "#b45309",
      });
    });

    it("keeps a recording badge newer than a pending screenshot-error write", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" });
      });
      vi.clearAllMocks();
      const captureBadgeWrite = deferred<void>();
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementation(({ text }: { text: string }) => (
          text === "!" ? captureBadgeWrite.promise : Promise.resolve()
        ));
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });

      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-replacement",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-replacement",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
        expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledWith({
          color: "#c6283e",
        });
      });

      captureBadgeWrite.resolve();
      await vi.waitFor(() => {
        const textCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        const colorCalls = (
          chrome.action.setBadgeBackgroundColor as ReturnType<typeof vi.fn>
        ).mock.calls;
        expect(colorCalls).toHaveLength(2);
        expect(textCalls[textCalls.length - 1]).toEqual([{ text: "REC" }]);
        expect(colorCalls[colorCalls.length - 1]).toEqual([{ color: "#c6283e" }]);
      });
    });

    it("keeps a screenshot-error badge newer than a pending video write", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" });
      });
      vi.clearAllMocks();
      const videoBadgeWrite = deferred<void>();
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => videoBadgeWrite.promise)
        .mockResolvedValue(undefined);
      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-old",
        status: "recording",
      });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
        expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledWith({
          color: "#EF4444",
        });
      });

      videoBadgeWrite.resolve();
      await vi.waitFor(() => {
        const textCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        const colorCalls = (
          chrome.action.setBadgeBackgroundColor as ReturnType<typeof vi.fn>
        ).mock.calls;
        expect(colorCalls).toHaveLength(2);
        expect(textCalls[textCalls.length - 1]).toEqual([{ text: "!" }]);
        expect(colorCalls[colorCalls.length - 1]).toEqual([{ color: "#EF4444" }]);
      });
    });

    it("does not overwrite a recording badge after delayed screenshot feedback", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const feedback = deferred<void>();
      mockSetCaptureFeedback.mockImplementationOnce(() => feedback.promise);
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());

      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-during-screenshot-feedback",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-during-screenshot-feedback",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      feedback.resolve();
      await Promise.resolve();
      await Promise.resolve();

      const badgeCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
      expect(badgeCalls[badgeCalls.length - 1]).toEqual([{ text: "REC" }]);
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
    });

    it("reapplies REC after a timed-out screenshot badge text lands late", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const staleBadgeText = deferred<void>();
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => staleBadgeText.promise)
        .mockResolvedValue(undefined);
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });
      await vi.advanceTimersByTimeAsync(600);

      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-after-badge-text-timeout",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-after-badge-text-timeout",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      staleBadgeText.resolve();
      await vi.waitFor(() => {
        const calls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        expect(calls[calls.length - 1]).toEqual([{ text: "REC" }]);
      });
    });

    it("reapplies REC color after a timed-out screenshot badge color lands late", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const staleBadgeColor = deferred<void>();
      (chrome.action.setBadgeBackgroundColor as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => staleBadgeColor.promise)
        .mockResolvedValue(undefined);
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledWith({
          color: "#EF4444",
        });
      });
      await vi.advanceTimersByTimeAsync(600);

      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-after-badge-color-timeout",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-after-badge-color-timeout",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledWith({
          color: "#c6283e",
        });
      });

      staleBadgeColor.resolve();
      await vi.waitFor(() => {
        const calls = (
          chrome.action.setBadgeBackgroundColor as ReturnType<typeof vi.fn>
        ).mock.calls;
        expect(calls[calls.length - 1]).toEqual([{ color: "#c6283e" }]);
      });
    });

    it("does not recursively reapply an unchanged badge when slow writes eventually settle", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementation(() => new Promise<void>((resolve) => {
          setTimeout(resolve, 600);
        }));
      (chrome.action.setBadgeBackgroundColor as ReturnType<typeof vi.fn>)
        .mockImplementation(() => new Promise<void>((resolve) => {
          setTimeout(resolve, 600);
        }));
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });
      await vi.advanceTimersByTimeAsync(1_600);

      expect(chrome.action.setBadgeText).toHaveBeenCalledTimes(1);
      expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledTimes(1);
    });

    it("does not let an older video badge write erase a terminal error badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const oldBadgeWrite = deferred<void>();
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => oldBadgeWrite.promise)
        .mockResolvedValue(undefined);
      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-old",
        status: "paused",
      });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "paused",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "II" });
      });
      mockGetVideoRecordingSession.mockResolvedValue(null);

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "error",
        error: "recording failed",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });

      oldBadgeWrite.resolve();
      await vi.waitFor(() => {
        const badgeCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        expect(badgeCalls[badgeCalls.length - 1]).toEqual([{ text: "!" }]);
      });
    });

    it("does not let an expired error timer clear a replacement during a stale session read", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const staleSessionRead = deferred<null>();
      mockGetVideoRecordingSession
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockImplementationOnce(() => staleSessionRead.promise);

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "error",
        error: "recording failed",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });

      await vi.advanceTimersByTimeAsync(3_000);
      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-replacement",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-replacement",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      staleSessionRead.resolve(null);
      await Promise.resolve();
      const badgeCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
      expect(badgeCalls[badgeCalls.length - 1]).toEqual([{ text: "REC" }]);
    });

    it("does not let a video-error timer clear a newer screenshot error during its session read", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "error",
        error: "recording failed",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });

      const staleSessionRead = deferred<null>();
      mockGetVideoRecordingSession.mockClear();
      mockGetVideoRecordingSession
        .mockImplementationOnce(() => staleSessionRead.promise)
        .mockResolvedValue(null);
      await vi.advanceTimersByTimeAsync(3_000);
      await vi.waitFor(() => expect(mockGetVideoRecordingSession).toHaveBeenCalledOnce());

      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);
      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(mockSetCaptureFeedback).toHaveBeenCalledTimes(2);
        expect(chrome.action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({
          color: "#EF4444",
        });
      });

      staleSessionRead.resolve(null);
      await Promise.resolve();
      await Promise.resolve();

      const textCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
      const colorCalls = (
        chrome.action.setBadgeBackgroundColor as ReturnType<typeof vi.fn>
      ).mock.calls;
      expect(textCalls[textCalls.length - 1]).toEqual([{ text: "!" }]);
      expect(colorCalls[colorCalls.length - 1]).toEqual([{ color: "#EF4444" }]);
    });

    it("keeps delayed failed-start feedback from overwriting a replacement badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const feedback = deferred<void>();
      mockStartVideoRecording
        .mockRejectedValueOnce(new Error("old start failed"))
        .mockResolvedValueOnce({ id: "video-replacement", status: "starting" });
      mockGetVideoRecordingSession.mockImplementation(async () => (
        mockStartVideoRecording.mock.calls.length >= 2
          ? { id: "video-replacement", status: "starting" }
          : null
      ));
      mockSetCaptureFeedback.mockImplementationOnce(() => feedback.promise);

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "failed-start-old",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "failed-start-replacement",
        options: { quality: "1080p", includeAudio: true },
      });
      await vi.advanceTimersByTimeAsync(25);
      expect(mockStartVideoRecording).toHaveBeenCalledTimes(2);

      feedback.resolve();
      await vi.waitFor(() => {
        const badgeCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        expect(badgeCalls[badgeCalls.length - 1]).toEqual([{ text: "…" }]);
      });
    });

    it("removes a delayed failed-start feedback write after a replacement registers", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const feedbackWrite = deferred<void>();
      let persistedFeedback: { ownerToken?: string } | null = null;
      mockSetCaptureFeedback.mockImplementationOnce(async (feedback: unknown) => {
        await feedbackWrite.promise;
        persistedFeedback = feedback as { ownerToken?: string };
      });
      mockClearCaptureFeedbackIfOwner.mockImplementation(async (ownerToken: unknown) => {
        if (persistedFeedback?.ownerToken !== ownerToken) return false;
        persistedFeedback = null;
        return true;
      });
      mockStartVideoRecording
        .mockRejectedValueOnce(new Error("old start failed"))
        .mockResolvedValueOnce({ id: "video-feedback-replacement", status: "starting" });
      mockGetVideoRecordingSession.mockImplementation(async () => (
        mockStartVideoRecording.mock.calls.length >= 2
          ? { id: "video-feedback-replacement", status: "starting" }
          : null
      ));

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "failed-feedback-owner",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());
      const failedFeedback = mockSetCaptureFeedback.mock.calls[0][0] as {
        ownerToken?: string;
      };
      expect(failedFeedback.ownerToken).toEqual(expect.any(String));

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "replacement-after-feedback-check",
        options: { quality: "1080p", includeAudio: true },
      });
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledTimes(2));

      feedbackWrite.resolve();
      await vi.waitFor(() => {
        expect(mockClearCaptureFeedbackIfOwner).toHaveBeenCalledWith(
          failedFeedback.ownerToken,
        );
        expect(persistedFeedback).toBeNull();
      });
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "…" });
    });

    it("finishes bounded durable feedback invalidation before starting a new recorder", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const invalidation = deferred<void>();
      mockClearAllOwnedCaptureFeedback.mockImplementationOnce(() => invalidation.promise);
      mockStartVideoRecording.mockResolvedValueOnce({
        id: "video-after-feedback-invalidation",
        status: "starting",
      });

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "start-after-feedback-invalidation",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockClearAllOwnedCaptureFeedback).toHaveBeenCalledOnce());
      expect(mockStartVideoRecording).not.toHaveBeenCalled();

      invalidation.resolve();
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());
    });

    it("fails closed within the deadline when feedback invalidation never becomes durable", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockGetVideoRecordingSession.mockResolvedValue(null);
      mockClearAllOwnedCaptureFeedback.mockImplementationOnce(
        () => new Promise<void>(() => undefined),
      );
      const sendResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "start-with-undurable-feedback-frontier",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        sendResponse,
      );
      await vi.waitFor(() => expect(mockClearAllOwnedCaptureFeedback).toHaveBeenCalledOnce());

      await vi.advanceTimersByTimeAsync(5_000);

      expect(mockStartVideoRecording).not.toHaveBeenCalled();
      await vi.waitFor(() => {
        expect(sendResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });
    });

    it("uses a globally unique feedback owner after a service-worker restart", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockGetVideoRecordingSession.mockResolvedValue(null);
      mockStartVideoRecording.mockRejectedValueOnce(new Error("first worker failure"));
      const firstResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "same-request-after-restart",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        firstResponse,
      );
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());
      const firstOwner = (mockSetCaptureFeedback.mock.calls[0][0] as {
        ownerToken?: string;
      }).ownerToken;
      await vi.waitFor(() => expect(firstResponse).toHaveBeenCalled());

      vi.clearAllMocks();
      mockGetVideoRecordingSession.mockResolvedValue(null);
      mockStartVideoRecording.mockRejectedValueOnce(new Error("second worker failure"));
      await loadServiceWorker();
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "same-request-after-restart",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());
      const secondOwner = (mockSetCaptureFeedback.mock.calls[0][0] as {
        ownerToken?: string;
      }).ownerToken;

      expect(firstOwner).toEqual(expect.any(String));
      expect(secondOwner).toEqual(expect.any(String));
      expect(secondOwner).not.toBe(firstOwner);
    });

    it("bounds a failed-start feedback write that never acknowledges", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockStartVideoRecording.mockRejectedValueOnce(new Error("start failed"));
      mockSetCaptureFeedback.mockImplementationOnce(
        () => new Promise<void>(() => undefined),
      );
      mockGetVideoRecordingSession.mockResolvedValue(null);
      const sendResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "failed-feedback-never-settles",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        sendResponse,
      );
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());

      await vi.advanceTimersByTimeAsync(2_000);
      await vi.waitFor(() => {
        expect(sendResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });
    });

    it("bounds an exact stale-feedback tombstone that never acknowledges", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const feedbackWrite = deferred<void>();
      mockStartVideoRecording
        .mockRejectedValueOnce(new Error("old start failed"))
        .mockResolvedValueOnce({ id: "video-after-stalled-feedback-clear", status: "starting" });
      mockSetCaptureFeedback.mockImplementationOnce(() => feedbackWrite.promise);
      mockClearCaptureFeedbackIfOwner
        .mockImplementationOnce(() => new Promise<boolean>(() => undefined))
        .mockImplementationOnce(() => new Promise<boolean>(() => undefined));
      mockGetVideoRecordingSession.mockImplementation(async () => (
        mockStartVideoRecording.mock.calls.length >= 2
          ? { id: "video-after-stalled-feedback-clear", status: "starting" }
          : null
      ));
      const oldResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "failed-feedback-stalled-clear",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        oldResponse,
      );
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "replacement-after-stalled-feedback-clear",
        options: { quality: "1080p", includeAudio: true },
      });
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledTimes(2));
      feedbackWrite.resolve();
      await vi.waitFor(() => expect(mockClearCaptureFeedbackIfOwner).toHaveBeenCalledTimes(2));

      await vi.advanceTimersByTimeAsync(2_000);
      await vi.waitFor(() => {
        expect(oldResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });
      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "…" });
    });

    it("clears an owned failed-start badge as soon as a replacement registers", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const replacementStart = deferred<{ id: string; status: "starting" }>();
      mockStartVideoRecording
        .mockRejectedValueOnce(new Error("old start failed"))
        .mockImplementationOnce(() => replacementStart.promise);
      mockGetVideoRecordingSession.mockResolvedValue(null);

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "failed-badge-owner",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "replacement-clears-owned-badge",
        options: { quality: "1080p", includeAudio: true },
      });
      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "" });
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledTimes(2));

      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "" });
      replacementStart.resolve({ id: "replacement-clears-owned-badge", status: "starting" });
    });

    it("does not show an old start error when a replacement session is saved before its badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const regionRead = deferred<null>();
      mockStartVideoRecording
        .mockRejectedValueOnce(new Error("old start failed"))
        .mockResolvedValueOnce({
          id: "video-replacement-before-badge",
          status: "starting",
        });
      mockGetVideoRecordingSession.mockImplementation(async () => (
        mockStartVideoRecording.mock.calls.length >= 2
          ? { id: "video-replacement-before-badge", status: "starting" }
          : null
      ));
      mockGetVideoRegionSelectionSession
        .mockResolvedValueOnce(null)
        .mockImplementationOnce(() => regionRead.promise)
        .mockResolvedValue(null);

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "failed-before-replacement-badge",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockGetVideoRegionSelectionSession).toHaveBeenCalledTimes(2));

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "replacement-before-old-error-badge",
        options: { quality: "1080p", includeAudio: true },
      });
      await Promise.resolve();
      expect(mockStartVideoRecording).toHaveBeenCalledOnce();

      regionRead.resolve(null);
      await vi.waitFor(() => {
        expect(mockStartVideoRecording).toHaveBeenCalledTimes(2);
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "…" });
      });
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
    });

    it("rechecks durable error ownership after its badge reservation write", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const oldBadgeWrite = deferred<void>();
      (chrome.action.setBadgeText as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(() => oldBadgeWrite.promise)
        .mockResolvedValue(undefined);
      mockStartVideoRecording
        .mockRejectedValueOnce(new Error("old start failed"))
        .mockResolvedValueOnce({ id: "video-replacement-after-reservation", status: "starting" });
      mockGetVideoRecordingSession.mockImplementation(async () => (
        mockStartVideoRecording.mock.calls.length >= 2
          ? { id: "video-replacement-after-reservation", status: "starting" }
          : null
      ));

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "old-error-reservation",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" }));

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "replacement-after-error-reservation",
        options: { quality: "1080p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledTimes(2));

      oldBadgeWrite.resolve();
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "…" });
      });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
    });

    it("keeps a replacement badge when an older failed-start session read completes late", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" });
      });
      vi.clearAllMocks();
      const oldSessionReadStarted = deferred<void>();
      const oldSessionRead = deferred<null>();
      mockGetVideoRecordingSession
        .mockResolvedValueOnce(null)
        .mockImplementationOnce(() => {
          oldSessionReadStarted.resolve();
          return oldSessionRead.promise;
        })
        .mockImplementation(async () => (
          mockStartVideoRecording.mock.calls.length >= 2
            ? { id: "video-replacement", status: "starting" }
            : null
        ));
      mockStartVideoRecording
        .mockRejectedValueOnce(new Error("old start failed"))
        .mockResolvedValueOnce({ id: "video-replacement", status: "starting" });
      const oldResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "failed-start-old-read",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        oldResponse,
      );
      await oldSessionReadStarted.promise;

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "replacement-during-old-read",
        options: { quality: "1080p", includeAudio: true },
      });
      await Promise.resolve();
      expect(mockStartVideoRecording).toHaveBeenCalledOnce();

      oldSessionRead.resolve(null);
      await vi.waitFor(() => {
        expect(mockStartVideoRecording).toHaveBeenCalledTimes(2);
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "…" });
        expect(oldResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });

      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "…" });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
    });

    it("keeps delayed region-start feedback from overwriting a replacement badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const feedback = deferred<void>();
      mockStartVideoRegionSelection.mockRejectedValueOnce(new Error("old region failed"));
      mockStartVideoRecording.mockResolvedValueOnce({
        id: "video-replacement",
        status: "starting",
      });
      mockGetVideoRecordingSession.mockImplementation(async () => (
        mockStartVideoRecording.mock.calls.length >= 1
          ? { id: "video-replacement", status: "starting" }
          : null
      ));
      mockSetCaptureFeedback.mockImplementationOnce(() => feedback.promise);

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_REGION_SELECTION,
        requestId: "failed-region-old",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "failed-region-replacement",
        options: { quality: "1080p", includeAudio: true },
      });
      await vi.advanceTimersByTimeAsync(25);
      expect(mockStartVideoRecording).toHaveBeenCalledOnce();

      feedback.resolve();
      await vi.waitFor(() => {
        const badgeCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        expect(badgeCalls[badgeCalls.length - 1]).toEqual([{ text: "…" }]);
      });
    });

    it("does not let an older error timer clear a replacement recording badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockGetVideoRecordingSession.mockImplementation(async () => (
        mockStartVideoRecording.mock.calls.length >= 1
          ? { id: "video-active", status: "starting" }
          : null
      ));

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "error",
        error: "capture failed",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });

      getStartCaptureListener()({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "badge-replacement",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "…" });
      });

      await vi.advanceTimersByTimeAsync(3_000);

      const badgeCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
      expect(badgeCalls[badgeCalls.length - 1])
        .toEqual([{ text: "…" }]);
    });

    it("does not let a screenshot-error timer clear a newer recording badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" });
      });
      vi.clearAllMocks();
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
        expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledWith({
          color: "#EF4444",
        });
      });

      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-replacement",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-replacement",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      await vi.advanceTimersByTimeAsync(3_000);

      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "REC" });
      expect(chrome.action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({
        color: "#c6283e",
      });
    });

    it("does not let delayed video-error feedback overwrite a newer recording badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const feedback = deferred<void>();
      mockSetCaptureFeedback.mockImplementationOnce(() => feedback.promise);

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "error",
        error: "capture failed",
      });
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());

      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-replacement",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-replacement",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      feedback.resolve();
      await vi.waitFor(() => {
        const badgeCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        expect(badgeCalls[badgeCalls.length - 1]).toEqual([{ text: "REC" }]);
      });
    });

    it("does not bless an already-present replacement for an older video error badge", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockGetVideoRecordingSession.mockResolvedValue({
        id: "video-replacement",
        status: "recording",
      });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "error",
        error: "old recorder failed",
      });

      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
    });

    it("retains terminal recording state and reports a result handoff failure", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockCompleteVideoRecording.mockRejectedValueOnce(new Error("result tab failed"));
      mockGetVideoRecordingSession.mockResolvedValue({
        id: "video-terminal",
        status: "finalizing",
      });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-terminal",
        status: "stopped",
      });

      await vi.waitFor(() => {
        expect(mockSetCaptureFeedback).toHaveBeenCalledWith(expect.objectContaining({
          kind: "error",
          requestedMode: "video",
          message: "The video action could not be completed.",
          detail: "The recording is still saved locally. Open WideSnap again to retry.",
        }));
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      });
      expect(mockFailVideoRecording).not.toHaveBeenCalled();
    });

    it("clears the preparing badge when a starting recording is canceled", async () => {
      mockControlVideoRecording.mockResolvedValueOnce(null);
      const sendResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.CONTROL_VIDEO_RECORDING,
          recordingId: "video-starting",
          action: "stop",
          cancelStarting: true,
        },
        {},
        sendResponse,
      );

      await vi.waitFor(() => {
        expect(mockControlVideoRecording).toHaveBeenCalledWith(
          "stop",
          "video-starting",
          true,
          expect.any(Function),
        );
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" });
        expect(sendResponse).toHaveBeenCalledWith({ ok: true });
      });
    });

    it("invalidates successful readiness after a failed control and re-probes on retry", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      mockControlVideoRecording
        .mockRejectedValueOnce(new Error("Receiving end does not exist"))
        .mockResolvedValueOnce("recording");
      mockGetVideoRecordingSession.mockResolvedValue({
        id: "video-reprobe",
        status: "recording",
      });
      const firstResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.CONTROL_VIDEO_RECORDING,
          recordingId: "video-reprobe",
          action: "pause",
        },
        {},
        firstResponse,
      );
      await vi.waitFor(() => {
        expect(firstResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      });

      const retryResponse = vi.fn();
      getStartCaptureListener()(
        {
          type: MessageType.CONTROL_VIDEO_RECORDING,
          recordingId: "video-reprobe",
          action: "pause",
        },
        {},
        retryResponse,
      );

      await vi.waitFor(() => {
        expect(mockReconcileVideoRecordingState).toHaveBeenCalledOnce();
        expect(mockControlVideoRecording).toHaveBeenCalledTimes(2);
        expect(retryResponse).toHaveBeenCalledWith({ ok: true });
      });
    });

    it("treats starting Stop as a silent user cancellation of the in-flight start", async () => {
      const start = deferred<{ id: string; status: "starting" }>();
      mockStartVideoRecording.mockImplementationOnce(() => start.promise);
      mockControlVideoRecording.mockImplementationOnce(
        async (
          _action: string,
          recordingId: string,
          _cancelStarting: boolean,
          markCanceled: (recordingId: string) => void,
        ) => {
          markCanceled(recordingId);
          start.reject(new DOMException("Canceled", "AbortError"));
          return null;
        },
      );
      const startResponse = vi.fn();
      const controlResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "starting-stop-race",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        startResponse,
      );
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());
      getStartCaptureListener()(
        {
          type: MessageType.CONTROL_VIDEO_RECORDING,
          recordingId: "video-starting-race",
          action: "stop",
          cancelStarting: true,
        },
        {},
        controlResponse,
      );

      await vi.waitFor(() => {
        expect(controlResponse).toHaveBeenCalledWith({ ok: true });
        expect(startResponse).toHaveBeenCalledWith({ ok: true });
      });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
    });

    it("keeps a newer recorder badge when a control session read completes late", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const sessionRead = deferred<null>();
      mockControlVideoRecording.mockResolvedValueOnce(null);
      mockGetVideoRecordingSession.mockImplementationOnce(() => sessionRead.promise);
      const controlResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.CONTROL_VIDEO_RECORDING,
          recordingId: "video-old-control",
          action: "stop",
        },
        {},
        controlResponse,
      );
      await vi.waitFor(() => expect(mockGetVideoRecordingSession).toHaveBeenCalledOnce());

      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-replacement",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-replacement",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      sessionRead.resolve(null);
      await vi.waitFor(() => expect(controlResponse).toHaveBeenCalledWith({ ok: true }));
      expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "REC" });
    });

    it("waits for video reconciliation before completing a cold-start region selection", async () => {
      vi.clearAllMocks();
      let finishReconciliation!: () => void;
      mockReconcileVideoRecordingState.mockImplementationOnce(() => new Promise<void>((resolve) => {
        finishReconciliation = resolve;
      }));
      mockGetVideoRegionSelectionSession.mockResolvedValue({
        id: "video-region-1",
        tabId: 1,
        windowId: 7,
        incognito: false,
        title: "Example",
        url: "https://example.com",
        documentToken: "document-1",
        options: { quality: "720p", includeAudio: false },
        createdAt: Date.now(),
      });

      await loadServiceWorker();
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalledTimes(1));

      getRegionSelectedListener()(
        {
          type: MessageType.VIDEO_REGION_SELECTED,
          attemptId: "video-region-1",
          documentToken: "document-1",
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: { width: 800, height: 600, devicePixelRatio: 1 },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        vi.fn(),
      );
      await Promise.resolve();
      expect(mockCompleteVideoRegionSelection).not.toHaveBeenCalled();

      finishReconciliation();
      await vi.waitFor(() => {
        expect(mockCompleteVideoRegionSelection).toHaveBeenCalledWith(
          expect.objectContaining({
            type: MessageType.VIDEO_REGION_SELECTED,
            attemptId: "video-region-1",
          }),
          expect.any(AbortSignal),
        );
      });
    });

    it("rejects a screenshot while a video start owns the atomic claim", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      const videoStart = deferred<{ id: string; status: "starting" }>();
      mockStartVideoRecording.mockImplementationOnce(() => videoStart.promise);

      const listener = getStartCaptureListener();
      listener({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: "capture-race-recording",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());

      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(500);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();

      videoStart.resolve({ id: "video-race", status: "starting" });
      await vi.advanceTimersByTimeAsync(500);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    });

    it("rejects a screenshot while selected-area video startup owns the atomic claim", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      const regionStart = deferred<{
        id: string;
        tabId: number;
        documentToken: string;
      }>();
      mockStartVideoRegionSelection.mockImplementationOnce(() => regionStart.promise);

      const listener = getStartCaptureListener();
      listener({
        type: MessageType.START_VIDEO_REGION_SELECTION,
        requestId: "capture-race-region",
        options: { quality: "720p", includeAudio: false },
      });
      await vi.waitFor(() => expect(mockStartVideoRegionSelection).toHaveBeenCalledOnce());

      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(500);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();

      regionStart.resolve({
        id: "video-region-race",
        tabId: 1,
        documentToken: "document-1",
      });
      await vi.advanceTimersByTimeAsync(500);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    });

    it("rejects a screenshot while a selected-area result owns the atomic claim", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      mockGetVideoRegionSelectionSession
        .mockResolvedValueOnce({
          id: "video-region-1",
          tabId: 1,
          windowId: 7,
          incognito: false,
          title: "Example",
          url: "https://example.com",
          documentToken: "document-1",
          options: { quality: "720p", includeAudio: false },
          createdAt: Date.now(),
        })
        .mockResolvedValue(null);
      const completion = deferred<void>();
      mockCompleteVideoRegionSelection.mockImplementationOnce(() => completion.promise);

      getRegionSelectedListener()(
        {
          type: MessageType.VIDEO_REGION_SELECTED,
          attemptId: "video-region-1",
          documentToken: "document-1",
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: { width: 800, height: 600, devicePixelRatio: 1 },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        vi.fn(),
      );
      await vi.waitFor(() => expect(mockCompleteVideoRegionSelection).toHaveBeenCalledOnce());

      getStartCaptureListener()({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(500);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();

      completion.resolve();
      await vi.advanceTimersByTimeAsync(500);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    });

    it("marks a selected-area recording as preparing when its region is accepted", async () => {
      const selection = {
        id: "video-region-badge",
        tabId: 1,
        windowId: 7,
        incognito: false,
        title: "Example",
        url: "https://example.com",
        documentToken: "document-1",
        options: { quality: "720p" as const, includeAudio: false },
        createdAt: Date.now(),
      };
      mockGetVideoRegionSelectionSession.mockResolvedValue(selection);
      mockCompleteVideoRegionSelection.mockResolvedValue({
        id: "video-region-recording",
        tabId: 1,
        windowId: 7,
        title: "Example",
        url: "https://example.com",
        options: selection.options,
        startedAt: Date.now(),
        status: "starting",
      });
      mockGetVideoRecordingSession
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ id: "video-region-recording", status: "starting" });

      getRegionSelectedListener()(
        {
          type: MessageType.VIDEO_REGION_SELECTED,
          attemptId: selection.id,
          documentToken: selection.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: { width: 800, height: 600, devicePixelRatio: 1 },
        },
        { tab: { id: selection.tabId, windowId: selection.windowId, incognito: false } },
        vi.fn(),
      );

      await vi.waitFor(() => {
        expect(mockCompleteVideoRegionSelection).toHaveBeenCalledOnce();
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "…" });
      });
    });

    it("silently ignores a stale selected-area completion from a replaced selection", async () => {
      const currentSelection = {
        id: "video-region-new",
        tabId: 1,
        windowId: 7,
        incognito: false,
        title: "Example",
        url: "https://example.com",
        documentToken: "document-new",
        options: { quality: "720p" as const, includeAudio: false },
        createdAt: Date.now(),
      };
      mockGetVideoRegionSelectionSession.mockResolvedValue(currentSelection);
      const sendResponse = vi.fn();

      getRegionSelectedListener()(
        {
          type: MessageType.VIDEO_REGION_SELECTED,
          attemptId: "video-region-old",
          documentToken: "document-old",
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: { width: 800, height: 600, devicePixelRatio: 1 },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        sendResponse,
      );

      await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ accepted: false }));
      expect(mockCompleteVideoRegionSelection).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
    });

    it("treats Stop during selected-area bootstrap as a silent cancellation", async () => {
      const selection = {
        id: "video-region-cancel",
        tabId: 1,
        windowId: 7,
        incognito: false,
        title: "Example",
        url: "https://example.com",
        documentToken: "document-cancel",
        options: { quality: "720p" as const, includeAudio: false },
        createdAt: Date.now(),
      };
      const completion = deferred<{
        id: string;
        status: "starting";
      }>();
      mockGetVideoRegionSelectionSession.mockResolvedValue(selection);
      mockCompleteVideoRegionSelection.mockImplementationOnce(() => completion.promise);
      mockControlVideoRecording.mockImplementationOnce(
        async (
          _action: string,
          recordingId: string,
          _cancelStarting: boolean,
          markCanceled: (recordingId: string) => void,
        ) => {
          markCanceled(recordingId);
          completion.reject(new DOMException("Canceled", "AbortError"));
          return null;
        },
      );
      const regionResponse = vi.fn();
      const controlResponse = vi.fn();

      getRegionSelectedListener()(
        {
          type: MessageType.VIDEO_REGION_SELECTED,
          attemptId: selection.id,
          documentToken: selection.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: { width: 800, height: 600, devicePixelRatio: 1 },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        regionResponse,
      );
      await vi.waitFor(() => expect(mockCompleteVideoRegionSelection).toHaveBeenCalledOnce());
      getStartCaptureListener()(
        {
          type: MessageType.CONTROL_VIDEO_RECORDING,
          recordingId: "video-region-recording",
          action: "stop",
          cancelStarting: true,
        },
        {},
        controlResponse,
      );

      await vi.waitFor(() => {
        expect(controlResponse).toHaveBeenCalledWith({ ok: true });
        expect(regionResponse).toHaveBeenCalledWith({ accepted: false });
      });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
    });

    it("does not let delayed region-start feedback overwrite a newer recording badge", async () => {
      const selection = {
        id: "video-region-old",
        tabId: 1,
        windowId: 7,
        incognito: false,
        title: "Example",
        url: "https://example.com",
        documentToken: "document-1",
        options: { quality: "720p" as const, includeAudio: false },
        createdAt: Date.now(),
      };
      const feedback = deferred<void>();
      mockGetVideoRegionSelectionSession
        .mockResolvedValueOnce(selection)
        .mockResolvedValueOnce(selection)
        .mockResolvedValue(null);
      mockCompleteVideoRegionSelection.mockRejectedValueOnce(new Error("region start failed"));
      mockSetCaptureFeedback.mockImplementationOnce(() => feedback.promise);

      getRegionSelectedListener()(
        {
          type: MessageType.VIDEO_REGION_SELECTED,
          attemptId: selection.id,
          documentToken: selection.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: { width: 800, height: 600, devicePixelRatio: 1 },
        },
        { tab: { id: selection.tabId, windowId: selection.windowId, incognito: false } },
        vi.fn(),
      );
      await vi.waitFor(() => expect(mockSetCaptureFeedback).toHaveBeenCalledOnce());

      mockUpdateVideoRecordingStatus.mockResolvedValueOnce({
        id: "video-replacement",
        status: "recording",
      });
      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-replacement",
        status: "recording",
      });
      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });

      feedback.resolve();
      await vi.waitFor(() => {
        const badgeCalls = (chrome.action.setBadgeText as ReturnType<typeof vi.fn>).mock.calls;
        expect(badgeCalls[badgeCalls.length - 1]).toEqual([{ text: "REC" }]);
      });
    });

    it("does not show an old region failure over an already-present replacement", async () => {
      const selection = {
        id: "video-region-failed",
        tabId: 1,
        windowId: 7,
        incognito: false,
        title: "Example",
        url: "https://example.com",
        documentToken: "document-failed",
        options: { quality: "720p" as const, includeAudio: false },
        createdAt: Date.now(),
      };
      mockGetVideoRegionSelectionSession.mockResolvedValue(selection);
      mockCompleteVideoRegionSelection.mockRejectedValueOnce(new Error("old region failed"));
      mockGetVideoRecordingSession
        .mockResolvedValueOnce(null)
        .mockResolvedValue({
          id: "video-region-replacement",
          status: "recording",
        });

      getRegionSelectedListener()(
        {
          type: MessageType.VIDEO_REGION_SELECTED,
          attemptId: selection.id,
          documentToken: selection.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: { width: 800, height: 600, devicePixelRatio: 1 },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        vi.fn(),
      );

      await vi.waitFor(() => {
        expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "REC" });
      });
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
    });
  });

  // ── Message Listener: START_CAPTURE ──

  describe("START_CAPTURE message routing", () => {
    it("restores abandoned page state before a post-restart capture can begin", async () => {
      seedPersistedCaptureAttempt("capturing", CaptureMode.FullPage);
      await loadServiceWorker();
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      const callOrder: string[] = [];
      let releaseScrollRestoration!: () => void;
      const scrollRestorationGate = new Promise<boolean>((resolve) => {
        releaseScrollRestoration = () => resolve(true);
      });
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          callOrder.push(message.type);
          if (message.type === MessageType.RESTORE_SCROLL_POSITION) {
            return scrollRestorationGate;
          }
          return Promise.resolve(true);
        },
      );
      (
        chrome.tabs.captureVisibleTab as ReturnType<typeof vi.fn>
      ).mockImplementation(async () => {
        callOrder.push("CAPTURE_VISIBLE_TAB");
        return "data:image/png;base64,mock";
      });

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(callOrder).toEqual([
        MessageType.CANCEL_REGION_SELECTION,
        MessageType.REMOVE_COUNTDOWN,
        MessageType.RESTORE_FIXED_ELEMENTS,
        MessageType.RESTORE_SCROLL_POSITION,
      ]);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();

      releaseScrollRestoration();
      await vi.advanceTimersByTimeAsync(500);

      expect(callOrder).toEqual([
        MessageType.CANCEL_REGION_SELECTION,
        MessageType.REMOVE_COUNTDOWN,
        MessageType.RESTORE_FIXED_ELEMENTS,
        MessageType.RESTORE_SCROLL_POSITION,
        "CAPTURE_VISIBLE_TAB",
      ]);
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
    });

    it("keeps the abandoned attempt locked when exact-document cleanup fails", async () => {
      seedPersistedCaptureAttempt("capturing", CaptureMode.FullPage);
      await loadServiceWorker();
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          if (message.type === MessageType.RESTORE_SCROLL_POSITION) {
            return Promise.reject(new Error("transport unavailable"));
          }
          return Promise.resolve(true);
        },
      );

      const startCapture = getStartCaptureListener();
      startCapture(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(chrome.tabs.create).not.toHaveBeenCalled();
      expect(getPersistedCaptureAttempt()).toMatchObject({
        context: { attemptId: "abandoned-attempt" },
        documentToken: "document-1",
        phase: "capturing",
      });

      startCapture(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(getPersistedCaptureAttempt()).toMatchObject({
        context: { attemptId: "abandoned-attempt" },
      });
    });

    it("keeps the abandoned attempt locked when initial document PINGs fail transiently", async () => {
      seedPersistedCaptureAttempt("capturing", CaptureMode.FullPage);
      await loadServiceWorker();
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.reject(new Error("temporary messaging failure"));
          }
          return Promise.resolve(true);
        },
      );

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(2);
      expect(chrome.tabs.get).toHaveBeenCalledWith(1);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(chrome.tabs.create).not.toHaveBeenCalled();
      expect(getPersistedCaptureAttempt()).toMatchObject({
        context: { attemptId: "abandoned-attempt" },
        documentToken: "document-1",
        phase: "capturing",
      });
    });

    it("does not treat a URL-only change as a new document when PING fails", async () => {
      seedPersistedCaptureAttempt("capturing", CaptureMode.FullPage);
      await loadServiceWorker();
      (chrome.tabs.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        id: 1,
        windowId: 7,
        url: "https://example.com/after-route-change",
        title: "Example",
        incognito: false,
      });
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.reject(new Error("temporary messaging failure"));
          }
          return Promise.resolve(true);
        },
      );

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(chrome.tabs.create).not.toHaveBeenCalled();
      expect(getPersistedCaptureAttempt()).toMatchObject({
        context: { attemptId: "abandoned-attempt" },
        documentToken: "document-1",
        phase: "capturing",
      });
    });

    it("releases abandoned state when the document changes during failed cleanup", async () => {
      seedPersistedCaptureAttempt("capturing", CaptureMode.FullPage);
      await loadServiceWorker();
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      let pingCount = 0;
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            pingCount += 1;
            return Promise.resolve({
              status: "ready",
              documentToken:
                pingCount === 1 ? "document-1" : "document-after-reload",
            });
          }
          if (message.type === MessageType.CANCEL_REGION_SELECTION) {
            return Promise.reject(new Error("old receiver disconnected"));
          }
          return Promise.resolve(true);
        },
      );

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledOnce();
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
      expect(getPersistedCaptureAttempt()).toBeUndefined();
    });

    it("releases abandoned state when its original tab disappears during cleanup", async () => {
      seedPersistedCaptureAttempt("capturing", CaptureMode.FullPage);
      await loadServiceWorker();
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      (chrome.tabs.get as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error("No tab with id: 1"),
      );
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([
        {
          id: 2,
          windowId: 7,
          url: "https://example.com/next",
          title: "Next",
          incognito: false,
        },
      ]);
      let pingCount = 0;
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            pingCount += 1;
            return pingCount === 1
              ? Promise.resolve({
                  status: "ready",
                  documentToken: "document-1",
                })
              : Promise.reject(new Error("No receiving end"));
          }
          if (message.type === MessageType.CANCEL_REGION_SELECTION) {
            return Promise.reject(new Error("old receiver disconnected"));
          }
          return Promise.resolve(true);
        },
      );

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledOnce();
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
      expect(getPersistedCaptureAttempt()).toBeUndefined();
    });

    it("keeps abandoned state locked when tab lookup fails transiently during cleanup", async () => {
      seedPersistedCaptureAttempt("capturing", CaptureMode.FullPage);
      await loadServiceWorker();
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      (chrome.tabs.get as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error("temporary tabs.get failure"),
      );
      let pingCount = 0;
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            pingCount += 1;
            return pingCount === 1
              ? Promise.resolve({
                  status: "ready",
                  documentToken: "document-1",
                })
              : Promise.reject(new Error("temporary messaging failure"));
          }
          if (message.type === MessageType.CANCEL_REGION_SELECTION) {
            return Promise.reject(new Error("temporary cleanup failure"));
          }
          return Promise.resolve(true);
        },
      );

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, {
        type: MessageType.CANCEL_REGION_SELECTION,
        attemptId: "abandoned-attempt",
        documentToken: "document-1",
      });
      expect(chrome.tabs.get).toHaveBeenCalledWith(1);
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(chrome.tabs.create).not.toHaveBeenCalled();
      expect(getPersistedCaptureAttempt()).toMatchObject({
        context: { attemptId: "abandoned-attempt" },
        documentToken: "document-1",
        phase: "capturing",
      });
    });

    it("dispatches runCapture for START_CAPTURE with visible-area mode", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      const listener = getStartCaptureListener();
      const sendResponse = vi.fn();
      const result = listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, sendResponse);

      // Listener returns false (synchronous, async work happens in background)
      expect(result).toBe(false);

      // Let the async capture flow complete
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
    });

    it("returns false for non-START_CAPTURE messages", () => {
      const listener = getStartCaptureListener();
      const sendResponse = vi.fn();
      const result = listener({ type: MessageType.GET_PAGE_INFO }, {}, sendResponse);
      expect(result).toBe(false);
    });

    it("passes delay from message to capture flow", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          if (message.type === MessageType.START_COUNTDOWN) {
            expect(getPersistedCaptureAttempt()).toMatchObject({
              documentToken: "document-1",
              phase: "countdown",
            });
          }
          return Promise.resolve(true);
        },
      );

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea, delay: 3 }, {}, vi.fn());

      // The capture flow should wait for the countdown (3 seconds)
      await vi.advanceTimersByTimeAsync(4000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
    });

    it("pins the original tab before a delayed capture and aborts after a tab switch", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      (chrome.tabs.query as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce([
          {
            id: 1,
            windowId: 7,
            url: "https://example.com/original",
            title: "Original",
            incognito: false,
          },
        ])
        .mockResolvedValue([
          {
            id: 2,
            windowId: 7,
            url: "https://example.com/other",
            title: "Other",
            incognito: false,
          },
        ]);

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea, delay: 3 }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(4000);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.VisibleArea,
        }),
      );
    });

    it("aborts a delayed capture when the same URL reloads to a new document", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      let pingCount = 0;
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type !== MessageType.PING) {
            return Promise.resolve(true);
          }

          pingCount += 1;
          return Promise.resolve({
            status: "ready",
            documentToken:
              pingCount === 1 ? "document-before-delay" : "document-after-reload",
          });
        },
      );

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
          delay: 3,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(4000);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.VisibleArea,
        }),
      );
    });

    it("keeps a delayed capture pinned across a same-document URL change", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      let activeUrl = "https://example.com/original";
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockImplementation(
        async () => [
          {
            id: 1,
            windowId: 7,
            url: activeUrl,
            title: "Example",
            incognito: false,
          },
        ],
      );
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          if (message.type === MessageType.START_COUNTDOWN) {
            activeUrl = "https://example.com/after-route-change";
          }
          return Promise.resolve(true);
        },
      );

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
          delay: 3,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(4000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
      expect(mockPrepareEditorLaunchState).toHaveBeenCalled();
      expect(mockSetCaptureFeedback).not.toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.VisibleArea,
        }),
      );
    });

    it("rejects a duplicate trigger while the first global capture is active", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      let resolveCapture: ((value: string) => void) | undefined;
      (chrome.tabs.captureVisibleTab as ReturnType<typeof vi.fn>).mockImplementation(
        () =>
          new Promise<string>((resolve) => {
            resolveCapture = resolve;
          }),
      );

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(100);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);

      resolveCapture?.("data:image/png;base64,mock");
      await vi.advanceTimersByTimeAsync(100);
      expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    });

    it("discards visible pixels if the active tab changes during capture", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      const originalTab = {
        id: 1,
        windowId: 7,
        url: "https://example.com",
        title: "Example",
        incognito: false,
      };
      const otherTab = {
        id: 2,
        windowId: 7,
        url: "https://example.com/other",
        title: "Other",
        incognito: false,
      };
      (chrome.tabs.query as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce([originalTab])
        .mockResolvedValueOnce([originalTab])
        .mockResolvedValueOnce([originalTab])
        .mockResolvedValue([otherTab]);
      let resolveCapture: ((value: string) => void) | undefined;
      (chrome.tabs.captureVisibleTab as ReturnType<typeof vi.fn>).mockImplementation(
        () =>
          new Promise<string>((resolve) => {
            resolveCapture = resolve;
          }),
      );

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(100);
      resolveCapture?.("data:image/png;base64,mock");
      await vi.advanceTimersByTimeAsync(100);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.VisibleArea,
        }),
      );
    });
  });

  // ── Command Listener ──

  describe("command listener", () => {
    it("maps known commands to capture modes and triggers capture", async () => {
      mockGetCaptureModeForCommand.mockReturnValue(CaptureMode.VisibleArea);
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      const commandListener = getCommandListener();
      commandListener("capture-visible-area");

      // command trigger adds 120ms delay
      await vi.advanceTimersByTimeAsync(500);

      expect(mockGetCaptureModeForCommand).toHaveBeenCalledWith("capture-visible-area");
      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
    });

    it("routes pause, resume, and stop video commands without starting a screenshot", async () => {
      mockGetVideoRecordingSession
        .mockResolvedValueOnce({ id: "video-1", status: "paused" })
        .mockResolvedValueOnce({ id: "video-1", status: "recording" })
        .mockResolvedValueOnce({ id: "video-1", status: "recording" })
        .mockResolvedValueOnce({ id: "video-1", status: "paused" });

      const commandListener = getCommandListener();
      commandListener("pause-resume-video-recording");
      await vi.waitFor(() => {
        expect(mockControlVideoRecording).toHaveBeenCalledWith("resume", "video-1");
      });

      commandListener("pause-resume-video-recording");
      await vi.waitFor(() => {
        expect(mockControlVideoRecording).toHaveBeenCalledWith("pause", "video-1");
      });

      commandListener("stop-video-recording");
      await vi.waitFor(() => {
        expect(mockControlVideoRecording).toHaveBeenCalledWith(
          "stop",
          undefined,
          false,
          expect.any(Function),
        );
      });

      expect(mockGetCaptureModeForCommand).not.toHaveBeenCalled();
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    });

    it("treats a keyboard Stop during startup as a silent user cancellation", async () => {
      const start = deferred<{ id: string; status: "starting" }>();
      mockStartVideoRecording.mockImplementationOnce(() => start.promise);
      mockControlVideoRecording.mockImplementationOnce(
        async (
          _action: string,
          _recordingId: string | undefined,
          _cancelStarting: boolean,
          markCanceled: (recordingId: string) => void,
        ) => {
          markCanceled("video-keyboard-starting");
          start.reject(new DOMException("Canceled", "AbortError"));
          return null;
        },
      );
      const startResponse = vi.fn();

      getStartCaptureListener()(
        {
          type: MessageType.START_VIDEO_RECORDING,
          requestId: "keyboard-starting-stop",
          options: { quality: "720p", includeAudio: false },
        },
        {},
        startResponse,
      );
      await vi.waitFor(() => expect(mockStartVideoRecording).toHaveBeenCalledOnce());
      getCommandListener()("stop-video-recording");

      await vi.waitFor(() => expect(startResponse).toHaveBeenCalledWith({ ok: true }));
      expect(mockSetCaptureFeedback).not.toHaveBeenCalled();
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
    });

    it("keeps a delayed terminal command bound to the exact old recording", async () => {
      await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
      vi.clearAllMocks();
      const completion = deferred<boolean>();
      mockCompleteVideoRecording.mockImplementationOnce(() => completion.promise);
      mockGetVideoRecordingSession
        .mockResolvedValueOnce({ id: "video-old", status: "paused" })
        .mockResolvedValue({ id: "video-replacement", status: "recording" });

      messageListeners[2]({
        type: MessageType.OFFSCREEN_VIDEO_EVENT,
        recordingId: "video-old",
        status: "stopped",
      });
      await vi.waitFor(() => expect(mockCompleteVideoRecording).toHaveBeenCalledOnce());

      getCommandListener()("pause-resume-video-recording");
      await vi.advanceTimersByTimeAsync(25);
      expect(mockControlVideoRecording).toHaveBeenCalledWith(
        "resume",
        "video-old",
      );

      completion.resolve(true);
      await vi.advanceTimersByTimeAsync(25);
      expect(mockControlVideoRecording).not.toHaveBeenCalledWith(
        "pause",
        "video-replacement",
      );
    });

    it("does nothing for unknown commands", async () => {
      mockGetCaptureModeForCommand.mockReturnValue(null);

      const commandListener = getCommandListener();
      commandListener("unknown-command");

      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    });

    it("pins the full-page document before the command settle delay", async () => {
      mockGetCaptureModeForCommand.mockReturnValue(CaptureMode.FullPage);
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      let documentToken = "document-before-settle";
      (
        chrome.tabs.sendMessage as ReturnType<typeof vi.fn>
      ).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken,
            });
          }
          if (message.type === MessageType.GET_PAGE_INFO) {
            return Promise.resolve({
              scrollWidth: 1200,
              scrollHeight: 600,
              clientWidth: 1200,
              clientHeight: 600,
              devicePixelRatio: 2,
              usesInnerScroll: false,
            });
          }
          return Promise.resolve(true);
        },
      );

      getCommandListener()("capture-full-page");
      await vi.advanceTimersByTimeAsync(0);
      expect(
        (
          chrome.tabs.sendMessage as ReturnType<typeof vi.fn>
        ).mock.calls.some(
          ([, message]) =>
            (message as { type?: MessageType }).type === MessageType.PING,
        ),
      ).toBe(true);

      documentToken = "document-after-reload";
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
        }),
      );
    });

    it("keeps a shortcut capture pinned across a same-document URL change", async () => {
      mockGetCaptureModeForCommand.mockReturnValue(CaptureMode.FullPage);
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      let activeUrl = "https://example.com/original";
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockImplementation(
        async () => [
          {
            id: 1,
            windowId: 7,
            url: activeUrl,
            title: "Example",
            incognito: false,
          },
        ],
      );
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            activeUrl = "https://example.com/after-route-change";
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          if (message.type === MessageType.GET_PAGE_INFO) {
            return Promise.resolve({
              scrollWidth: 1200,
              scrollHeight: 600,
              clientWidth: 1200,
              clientHeight: 600,
              devicePixelRatio: 2,
              usesInnerScroll: false,
            });
          }
          return Promise.resolve(true);
        },
      );

      getCommandListener()("capture-full-page");
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
      expect(mockPrepareEditorLaunchState).toHaveBeenCalled();
      expect(mockSetCaptureFeedback).not.toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
        }),
      );
    });
  });

  // ── Region Selection Listener ──

  describe("REGION_SELECTED message handling", () => {
    function setupRegionCropMocks() {
      const mockCanvasCtx = {
        drawImage: vi.fn(),
        scale: vi.fn(),
      };
      const mockConvertToBlob = vi.fn().mockResolvedValue(
        new Blob(["fake"], { type: "image/png" }),
      );
      class MockOffscreenCanvas {
        width = 200;
        height = 200;

        getContext() {
          return mockCanvasCtx;
        }

        convertToBlob() {
          return mockConvertToBlob();
        }
      }
      vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);
      vi.stubGlobal(
        "createImageBitmap",
        vi.fn().mockResolvedValue({
          width: 800,
          height: 600,
          close: vi.fn(),
        }),
      );
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          blob: () => Promise.resolve(new Blob(["fake"])),
        }),
      );
    }

    async function startRegionAttempt() {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.Region },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      const startMessage = (
        chrome.tabs.sendMessage as ReturnType<typeof vi.fn>
      ).mock.calls
        .map(([, message]) => message as Record<string, unknown>)
        .find(
          (message) =>
            message.type === MessageType.START_REGION_SELECTION,
        );
      expect(startMessage).toBeDefined();
      return startMessage!;
    }

    it("persists selecting-region only after selector startup is acknowledged", async () => {
      let attemptAtSelectorStartup: Record<string, unknown> | undefined;
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          if (message.type === MessageType.START_REGION_SELECTION) {
            attemptAtSelectorStartup = structuredClone(
              getPersistedCaptureAttempt(),
            );
          }
          return Promise.resolve(true);
        },
      );

      const startMessage = await startRegionAttempt();

      expect(attemptAtSelectorStartup).toMatchObject({
        context: { attemptId: startMessage.attemptId },
        documentToken: startMessage.documentToken,
        phase: "capturing",
      });
      expect(getPersistedCaptureAttempt()).toMatchObject({
        context: { attemptId: startMessage.attemptId },
        documentToken: startMessage.documentToken,
        phase: "selecting-region",
      });
    });

    it("cleans the exact selector before clearing a region attempt whose startup acknowledgement is lost", async () => {
      let attemptAtSelectorCleanup: Record<string, unknown> | undefined;
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          if (message.type === MessageType.START_REGION_SELECTION) {
            return Promise.reject(new Error("startup acknowledgement lost"));
          }
          if (message.type === MessageType.CANCEL_REGION_SELECTION) {
            attemptAtSelectorCleanup = structuredClone(
              getPersistedCaptureAttempt(),
            );
          }
          return Promise.resolve(true);
        },
      );

      const startMessage = await startRegionAttempt();

      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, {
        type: MessageType.CANCEL_REGION_SELECTION,
        attemptId: startMessage.attemptId,
        documentToken: startMessage.documentToken,
      });
      expect(attemptAtSelectorCleanup).toMatchObject({
        context: { attemptId: startMessage.attemptId },
        documentToken: startMessage.documentToken,
        phase: "capturing",
      });
      expect(getPersistedCaptureAttempt()).toBeUndefined();

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledOnce();
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
    });

    it("keeps the original region attempt locked when selector startup cleanup fails", async () => {
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          if (message.type === MessageType.START_REGION_SELECTION) {
            return Promise.reject(new Error("startup acknowledgement lost"));
          }
          if (message.type === MessageType.CANCEL_REGION_SELECTION) {
            return Promise.reject(new Error("selector cleanup unavailable"));
          }
          return Promise.resolve(true);
        },
      );

      const startMessage = await startRegionAttempt();

      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, {
        type: MessageType.CANCEL_REGION_SELECTION,
        attemptId: startMessage.attemptId,
        documentToken: startMessage.documentToken,
      });
      expect(getPersistedCaptureAttempt()).toMatchObject({
        context: { attemptId: startMessage.attemptId },
        documentToken: startMessage.documentToken,
        phase: "capturing",
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(chrome.tabs.create).not.toHaveBeenCalled();
      expect(getPersistedCaptureAttempt()).toMatchObject({
        context: { attemptId: startMessage.attemptId },
        documentToken: startMessage.documentToken,
        phase: "capturing",
      });
    });

    it("handles region capture when sender has a tab id", async () => {
      const startMessage = await startRegionAttempt();
      setupRegionCropMocks();

      const listener = getRegionSelectedListener();
      listener(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: startMessage.attemptId,
          documentToken: startMessage.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
      );

      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
    });

    it("rehydrates a region attempt just before its five-minute timeout", async () => {
      const startMessage = await startRegionAttempt();

      await vi.advanceTimersByTimeAsync(5 * 60 * 1000 - 1000);
      await loadServiceWorker();
      setupRegionCropMocks();

      getRegionSelectedListener()(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: startMessage.attemptId,
          documentToken: startMessage.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
      expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    });

    it("rehydrates a region attempt across a same-document URL change", async () => {
      const startMessage = await startRegionAttempt();
      defaultTabUrl = "https://example.com/after-route-change";
      await loadServiceWorker();
      setupRegionCropMocks();

      getRegionSelectedListener()(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: startMessage.attemptId,
          documentToken: startMessage.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
      expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    });

    it("accepts a terminal region message that wakes a restarted worker", async () => {
      const startMessage = await startRegionAttempt();
      defaultRegionSelectionActive = false;
      await loadServiceWorker();
      setupRegionCropMocks();

      getRegionSelectedListener()(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: startMessage.attemptId,
          documentToken: startMessage.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledOnce();
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
      expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          type: MessageType.GET_REGION_SELECTION_STATE,
        }),
      );
    });

    it("preserves a terminal-pending region attempt until its message arrives", async () => {
      seedPersistedCaptureAttempt(
        "selecting-region",
        CaptureMode.Region,
        "document-1",
      );
      defaultRegionSelectionActive = true;
      await loadServiceWorker();
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, {
        type: MessageType.GET_REGION_SELECTION_STATE,
        attemptId: "abandoned-attempt",
        documentToken: "document-1",
      });
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(getPersistedCapturePhase()).toBe("selecting-region");

      defaultRegionSelectionActive = false;
      setupRegionCropMocks();
      getRegionSelectedListener()(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: "abandoned-attempt",
          documentToken: "document-1",
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledOnce();
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
    });

    it("clears a rehydrated region attempt when its document token changes", async () => {
      await startRegionAttempt();
      defaultTabUrl = "https://example.com/after-reload";
      defaultDocumentToken = "document-after-reload";
      await loadServiceWorker();
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledOnce();
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
    });

    it("clears a rehydrated region attempt when its selector was never installed", async () => {
      seedPersistedCaptureAttempt(
        "selecting-region",
        CaptureMode.Region,
        "document-1",
      );
      defaultRegionSelectionActive = false;
      await loadServiceWorker();
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, {
        type: MessageType.GET_REGION_SELECTION_STATE,
        attemptId: "abandoned-attempt",
        documentToken: "document-1",
      });
      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, {
        type: MessageType.CANCEL_REGION_SELECTION,
        attemptId: "abandoned-attempt",
        documentToken: "document-1",
      });
      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledOnce();
      expect(chrome.tabs.create).toHaveBeenCalledOnce();
    });

    it("does not revive a region attempt after its five-minute timeout", async () => {
      const startMessage = await startRegionAttempt();

      await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 1);
      await loadServiceWorker();
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      getStartCaptureListener()(
        {
          type: MessageType.START_CAPTURE,
          mode: CaptureMode.VisibleArea,
        },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, {
        type: MessageType.CANCEL_REGION_SELECTION,
        attemptId: startMessage.attemptId,
        documentToken: startMessage.documentToken,
      });
      const cancelCall = (
        chrome.tabs.sendMessage as ReturnType<typeof vi.fn>
      ).mock.calls.findIndex(
        ([, message]) =>
          (message as { type?: MessageType }).type ===
          MessageType.CANCEL_REGION_SELECTION,
      );
      expect(
        (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mock
          .invocationCallOrder[cancelCall],
      ).toBeLessThan(
        (chrome.tabs.captureVisibleTab as ReturnType<typeof vi.fn>).mock
          .invocationCallOrder[0],
      );
      expect(getPersistedCaptureAttempt()).toBeUndefined();
      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
      expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    });

    it("claims a matching region selection before duplicate messages can crop", async () => {
      const startMessage = await startRegionAttempt();
      setupRegionCropMocks();
      const selection = {
        type: MessageType.REGION_SELECTED,
        attemptId: startMessage.attemptId,
        documentToken: startMessage.documentToken,
        region: { x: 10, y: 20, width: 100, height: 80 },
        viewport: {
          devicePixelRatio: 1,
          height: 600,
          width: 800,
        },
      };
      const sender = {
        tab: { id: 1, windowId: 7, incognito: false },
      };
      const listener = getRegionSelectedListener();
      const firstResponse = vi.fn();
      const duplicateResponse = vi.fn();
      (
        chrome.tabs.captureVisibleTab as ReturnType<typeof vi.fn>
      ).mockImplementationOnce(() => {
        expect(getPersistedCapturePhase()).toBe("capturing-region");
        return Promise.resolve("data:image/png;base64,mock");
      });

      expect(listener(selection, sender, firstResponse)).toBe(true);
      expect(listener(selection, sender, duplicateResponse)).toBe(true);
      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
      expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
      expect(firstResponse).toHaveBeenCalledWith({ accepted: true });
      expect(duplicateResponse).toHaveBeenCalledWith({ accepted: false });
    });

    it("releases the active attempt when region selection is canceled", async () => {
      const startMessage = await startRegionAttempt();
      const canceledResponse = vi.fn();

      getRegionSelectedListener()(
        {
          type: MessageType.REGION_CANCELED,
          attemptId: startMessage.attemptId,
          documentToken: startMessage.documentToken,
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
        canceledResponse,
      );
      await vi.waitFor(() => {
        expect(canceledResponse).toHaveBeenCalledWith({ accepted: true });
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
    });

    it("releases the attempt when content rejects region selection startup", async () => {
      let attemptAtSelectorCleanup: Record<string, unknown> | undefined;
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-1",
            });
          }
          if (message.type === MessageType.START_REGION_SELECTION) {
            return Promise.resolve({ accepted: false });
          }
          if (message.type === MessageType.CANCEL_REGION_SELECTION) {
            attemptAtSelectorCleanup = structuredClone(
              getPersistedCaptureAttempt(),
            );
          }
          return Promise.resolve(true);
        },
      );
      const startMessage = await startRegionAttempt();

      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, {
        type: MessageType.CANCEL_REGION_SELECTION,
        attemptId: startMessage.attemptId,
        documentToken: startMessage.documentToken,
      });
      expect(attemptAtSelectorCleanup).toMatchObject({
        context: { attemptId: startMessage.attemptId },
        documentToken: startMessage.documentToken,
        phase: "capturing",
      });
      expect(getPersistedCaptureAttempt()).toBeUndefined();

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.Region,
        }),
      );
    });

    it("ignores a stale region document token", async () => {
      const startMessage = await startRegionAttempt();

      getRegionSelectedListener()(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: startMessage.attemptId,
          documentToken: `${String(startMessage.documentToken)}-stale`,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    });

    it("aborts if the selected document reloads before region pixels are captured", async () => {
      const startMessage = await startRegionAttempt();
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
        (_tabId: number, message: { type: MessageType }) => {
          if (message.type === MessageType.PING) {
            return Promise.resolve({
              status: "ready",
              documentToken: "document-reloaded",
            });
          }
          return Promise.resolve(true);
        },
      );

      getRegionSelectedListener()(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: startMessage.attemptId,
          documentToken: startMessage.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.Region,
        }),
      );
    });

    it("keeps region capture pinned across a same-document URL change", async () => {
      const startMessage = await startRegionAttempt();
      setupRegionCropMocks();
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([
        {
          id: 1,
          windowId: 7,
          url: "https://example.com/after-route-change",
          title: "Example",
          incognito: false,
        },
      ]);

      getRegionSelectedListener()(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: startMessage.attemptId,
          documentToken: startMessage.documentToken,
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        { tab: { id: 1, windowId: 7, incognito: false } },
      );
      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
      expect(mockPrepareEditorLaunchState).toHaveBeenCalled();
    });

    it("ignores REGION_SELECTED when sender has no tab id", async () => {
      const listener = getRegionSelectedListener();
      listener(
        {
          type: MessageType.REGION_SELECTED,
          attemptId: "attempt-1",
          documentToken: "document-1",
          region: { x: 10, y: 20, width: 100, height: 80 },
          viewport: {
            devicePixelRatio: 1,
            height: 600,
            width: 800,
          },
        },
        {}, // no tab
      );

      await vi.advanceTimersByTimeAsync(500);

      // captureVisibleTab should NOT have been called for region capture
      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    });

    it("ignores non-REGION_SELECTED messages on the second listener", () => {
      const listener = getRegionSelectedListener();
      const result = listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, { tab: { id: 42 } });
      expect(result).toBe(false);
    });
  });

  // ── getActiveTab fallback logic ──

  describe("getActiveTab fallback logic", () => {
    it("uses lastFocusedWindow query first, then currentWindow fallback", async () => {
      // First query (lastFocusedWindow) returns nothing
      (chrome.tabs.query as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 5, url: "https://fallback.com" }]);

      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(500);

      // Should have tried two queries
      expect(chrome.tabs.query).toHaveBeenCalledWith({ active: true, lastFocusedWindow: true });
      expect(chrome.tabs.query).toHaveBeenCalledWith({ active: true, currentWindow: true });
    });

    it("throws error when no active tab is found by any strategy", async () => {
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(500);

      // Error path: setBadgeText with "!" should have been called
      expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
    });
  });

  // ── Error Handling (badge "!") ──

  describe("error handling", () => {
    it("sets badge to '!' on capture failure", async () => {
      // Make getActiveTab return null (no tabs)
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      expect(chrome.action.setBadgeBackgroundColor).toHaveBeenCalledWith({ color: "#EF4444" });
    });

    it("sets error feedback when capture fails", async () => {
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(1000);

      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
    });

    it("clears badge after 3 seconds on failure", async () => {
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(1000);
      expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });

      // Advance to clear the badge
      await vi.advanceTimersByTimeAsync(3500);
      expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "" });
    });

    it.each([
      ["recording", "REC", "#c6283e"],
      ["paused", "II", "#b45309"],
    ] as const)(
      "restores the active %s video badge after a rejected screenshot attempt",
      async (status, text, color) => {
        await vi.waitFor(() => expect(mockReconcileVideoRecordingState).toHaveBeenCalled());
        vi.clearAllMocks();
        mockReconcileVideoRecordingState.mockResolvedValue({ activeStatus: status });
        mockGetVideoRecordingSession.mockResolvedValue({
          id: `video-${status}`,
          status,
        });

        getStartCaptureListener()(
          { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
          {},
          vi.fn(),
        );
        await vi.waitFor(() => {
          expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
        });

        await vi.advanceTimersByTimeAsync(3_000);
        await vi.waitFor(() => {
          expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text });
          expect(chrome.action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ color });
        });
      },
    );
  });

  // ── captureVisibleArea flow ──

  describe("captureVisibleArea flow", () => {
    it("captures visible tab and opens editor", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledWith(7, { format: "png" });
      expect(chrome.tabs.create).toHaveBeenCalled();
    });

    it("passes feedback through to editor launch", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(500);

      // openEditor should persist capture and open a tab
      expect(mockPrepareEditorLaunchState).toHaveBeenCalledWith(
        "data:image/png;base64,mock",
        CaptureMode.VisibleArea,
        {
          title: "Example",
          url: "https://example.com",
        },
      );
    });

    it("clears only the capture handoff when opening the editor tab fails", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      (chrome.tabs.create as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error("tab creation blocked"),
      );

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.VisibleArea },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(mockClearCapturedImage).toHaveBeenCalledWith("capture-test-123");
      expect(mockCleanupOrphanedHistoryStorage).toHaveBeenCalledTimes(1);
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.VisibleArea,
        }),
      );
    });
  });

  // ── Visible area fallback when full page unavailable ──

  describe("visible area fallback", () => {
    it("falls back to visible area when full page mode is unavailable but visible area is", async () => {
      const support = {
        category: "visible-only" as const,
        fullPage: { enabled: false, reason: "Not available" },
        visibleArea: { enabled: true },
        region: { enabled: false, reason: "Not available" },
        summary: "Browser-controlled pages support visible-area capture only.",
      };
      mockGetCaptureSupport.mockReturnValue(support);
      // First call for mode check, returns disabled for full page
      mockGetCaptureModeAvailability.mockReturnValue({
        enabled: false,
        reason: "Full page capture is not available on this tab.",
      });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(500);

      // Should fall back to captureVisibleArea
      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
      expect(chrome.tabs.create).toHaveBeenCalled();
    });

    it("falls back to visible area when content script injection fails for full page", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      // Make content script injection fail: ping fails, injection fails
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Not connected"));
      (chrome.scripting.executeScript as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Cannot inject"));

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(5000);

      // Should fall back to visible area capture
      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalled();
    });

    it("keeps restricted region-command feedback specific and localized", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "visible-only",
        fullPage: { enabled: false, reason: "Full page capture is not available on this tab." },
        visibleArea: { enabled: true },
        region: { enabled: false, reason: "Region capture is not available on this tab." },
        summary: "Browser-controlled pages support visible-area capture only.",
      });
      mockGetCaptureModeAvailability.mockReturnValue({
        enabled: false,
        reason: "Region capture is not available on this tab.",
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.Region },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(expect.objectContaining({
        kind: "error",
        requestedMode: CaptureMode.Region,
        message: "Region capture is not available on this tab.",
      }));
    });

    it("throws when region mode cannot inject content script", async () => {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        fullPage: { enabled: true },
        visibleArea: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });

      // Make injection fail
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Not connected"));
      (chrome.scripting.executeScript as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Cannot inject"));

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.Region }, {}, vi.fn());

      await vi.advanceTimersByTimeAsync(5000);

      // Should set error badge since region has no fallback
      expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(expect.objectContaining({
        kind: "error",
        requestedMode: CaptureMode.Region,
        message: "Region capture is not available on this tab.",
      }));
    });
  });

  // ── Full-Page: pristine frame preserves navbar ──

  describe("full-page capture — pristine frame", () => {
    interface MockMsg {
      type: string;
      y?: number;
    }
    interface MockBitmap {
      __id: number;
      width: number;
      height: number;
      close: ReturnType<typeof vi.fn>;
    }

    function setupFullPageArrange(
      options: {
        captureVisibleTabImpl?: () => Promise<string>;
        clientHeight?: number;
        fixedTopOverlayResponse?: () => Promise<unknown>;
        initialFixedTopOverlayHeight?: number;
        maxScrollY?: number;
        resolveMaxScrollY?: (targetY: number, requestCount: number) => number;
        resolveScrollY?: (targetY: number) => number;
        scrollHeight?: number;
        settledFixedTopOverlayHeight?: number;
        urlAfterScroll?: string;
      } = {},
    ) {
      mockGetCaptureSupport.mockReturnValue({
        category: "full",
        visibleArea: { enabled: true },
        fullPage: { enabled: true },
        region: { enabled: true },
      });
      mockGetCaptureModeAvailability.mockReturnValue({ enabled: true });
      mockGetCapturePlacementOffsets.mockReturnValue([0, 1200, 2400, 2800]);

      const sendMessageCalls: MockMsg[] = [];
      const scrollRequestCounts = new Map<number, number>();
      let activeUrl = "https://example.com";
      (chrome.tabs.query as ReturnType<typeof vi.fn>).mockImplementation(
        async () => [
          {
            id: 1,
            windowId: 7,
            url: activeUrl,
            title: "Example",
            incognito: false,
          },
        ],
      );
      (chrome.tabs.sendMessage as ReturnType<typeof vi.fn>).mockImplementation((_tabId: number, msg: MockMsg) => {
        sendMessageCalls.push(msg);
        if (msg.type === MessageType.PING) {
          return Promise.resolve({
            status: "ready",
            documentToken: "document-1",
          });
        }
        if (msg.type === MessageType.GET_PAGE_INFO) {
          return Promise.resolve({
            scrollWidth: 1200,
            scrollHeight: options.scrollHeight ?? 2000,
            clientWidth: 1200,
            clientHeight: options.clientHeight ?? 600,
            devicePixelRatio: 2,
            usesInnerScroll: false,
            fixedTopOverlayHeight:
              options.initialFixedTopOverlayHeight ?? 80,
          });
        }
        if (msg.type === MessageType.GET_FIXED_TOP_OVERLAY_HEIGHT) {
          if (options.fixedTopOverlayResponse) {
            return options.fixedTopOverlayResponse();
          }
          return Promise.resolve({
            fixedTopOverlayHeight:
              options.settledFixedTopOverlayHeight ??
              options.initialFixedTopOverlayHeight ??
              80,
          });
        }
        if (msg.type === MessageType.SCROLL_TO) {
          const targetY = msg.y ?? 0;
          const requestCount = (scrollRequestCounts.get(targetY) ?? 0) + 1;
          scrollRequestCounts.set(targetY, requestCount);
          activeUrl = options.urlAfterScroll ?? activeUrl;
          return Promise.resolve({
            scrolled: true,
            actualY: options.resolveScrollY?.(targetY) ?? targetY,
            maxScrollY:
              options.resolveMaxScrollY?.(targetY, requestCount) ??
              options.maxScrollY ??
              1400,
          });
        }
        return Promise.resolve(true);
      });

      const captureCallOrder: number[] = [];
      const defaultCaptureVisibleTabImpl = () => Promise.resolve("data:image/png;base64,frame");
      (chrome.tabs.captureVisibleTab as ReturnType<typeof vi.fn>).mockImplementation(() => {
        captureCallOrder.push(sendMessageCalls.length);
        return (options.captureVisibleTabImpl ?? defaultCaptureVisibleTabImpl)();
      });

      const drawImage = vi.fn();
      const mockCanvasCtx = { drawImage, scale: vi.fn() };
      const mockConvertToBlob = vi.fn().mockResolvedValue(new Blob(["fake"], { type: "image/png" }));
      class MockOffscreenCanvas {
        width: number;
        height: number;
        getContext = () => mockCanvasCtx;
        convertToBlob = mockConvertToBlob;
        constructor(w: number, h: number) {
          this.width = w;
          this.height = h;
        }
      }
      vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);

      let bitmapId = 0;
      vi.stubGlobal(
        "createImageBitmap",
        vi.fn(() => Promise.resolve({ __id: ++bitmapId, width: 1200, height: 600, close: vi.fn() } as MockBitmap)),
      );
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ blob: () => Promise.resolve(new Blob(["fake"])) }));

      return { sendMessageCalls, captureCallOrder, drawImage };
    }

    it("captures pristine before hiding fixed elements (document-scroll)", async () => {
      const { sendMessageCalls, captureCallOrder } = setupFullPageArrange();

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(15000);

      // First captureVisibleTab is the pristine — must happen before HIDE_FIXED_ELEMENTS
      const hideIdx = sendMessageCalls.findIndex((m) => m.type === MessageType.HIDE_FIXED_ELEMENTS);
      expect(hideIdx).toBeGreaterThanOrEqual(0);
      expect(captureCallOrder.length).toBeGreaterThan(0);
      expect(captureCallOrder[0]).toBeLessThanOrEqual(hideIdx);

      // SCROLL_TO y=0 must be sent before the pristine capture
      const firstScrollToZeroIdx = sendMessageCalls.findIndex((m) => m.type === MessageType.SCROLL_TO && m.y === 0);
      expect(firstScrollToZeroIdx).toBeGreaterThanOrEqual(0);
      expect(firstScrollToZeroIdx).toBeLessThan(captureCallOrder[0]);
    });

    it("continues when scrolling updates the URL in the pinned document", async () => {
      setupFullPageArrange({
        urlAfterScroll: "https://example.com/#current-section",
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(15000);

      expect(mockPrepareEditorLaunchState).toHaveBeenCalledWith(
        "data:image/png;base64,cropped",
        CaptureMode.FullPage,
        { title: "Example", url: "https://example.com" },
      );
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
    });

    it("overlays only the pristine top strip last in the document-scroll stitch", async () => {
      const { drawImage } = setupFullPageArrange();

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(15000);

      // The final draw restores only the top fixed/sticky strip from pristine,
      // not the full viewport that may contain bottom banners or side widgets.
      const calls = drawImage.mock.calls;
      expect(calls.length).toBeGreaterThan(1);
      const last = calls[calls.length - 1];
      expect(last.slice(1)).toEqual([0, 0, 1200, 160, 0, 0, 1200, 160]);

      // Pristine bitmap is the LAST one created via createImageBitmap.
      const bitmap = last[0] as MockBitmap;
      const totalBitmaps = (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mock.calls.length;
      expect(bitmap.__id).toBe(totalBitmaps);
    });

    it("remeasures a scroll-responsive navbar after returning to the top", async () => {
      const { captureCallOrder, drawImage, sendMessageCalls } =
        setupFullPageArrange({
          initialFixedTopOverlayHeight: 40,
          settledFixedTopOverlayHeight: 96,
        });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(15000);

      const measureIdx = sendMessageCalls.findIndex(
        (message) =>
          message.type === MessageType.GET_FIXED_TOP_OVERLAY_HEIGHT,
      );
      const hideIdx = sendMessageCalls.findIndex(
        (message) => message.type === MessageType.HIDE_FIXED_ELEMENTS,
      );
      expect(measureIdx).toBeGreaterThanOrEqual(0);
      expect(measureIdx).toBeLessThan(captureCallOrder[0]);
      expect(measureIdx).toBeLessThan(hideIdx);

      const lastDraw = drawImage.mock.calls[drawImage.mock.calls.length - 1];
      expect(lastDraw?.slice(1)).toEqual([
        0,
        0,
        1200,
        192,
        0,
        0,
        1200,
        192,
      ]);
    });

    it.each([
      {
        label: "invalid",
        response: () =>
          Promise.resolve({ fixedTopOverlayHeight: Number.NaN }),
      },
      {
        label: "rejected",
        response: () => Promise.reject(new Error("measurement unavailable")),
      },
    ])(
      "falls back to page info when the settled navbar measurement is $label",
      async ({ response }) => {
        const { drawImage } = setupFullPageArrange({
          fixedTopOverlayResponse: response,
          initialFixedTopOverlayHeight: 40,
        });

        getStartCaptureListener()(
          { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
          {},
          vi.fn(),
        );
        await vi.advanceTimersByTimeAsync(15000);

        const lastDraw =
          drawImage.mock.calls[drawImage.mock.calls.length - 1];
        expect(lastDraw?.slice(1)).toEqual([
          0,
          0,
          1200,
          80,
          0,
          0,
          1200,
          80,
        ]);
        expect(mockPrepareEditorLaunchState).toHaveBeenCalledWith(
          "data:image/png;base64,cropped",
          CaptureMode.FullPage,
          { title: "Example", url: "https://example.com" },
        );
      },
    );

    it("retries the pristine capture when captureVisibleTab is rate-limited", async () => {
      let captureIndex = 0;
      const rateLimitError = new Error("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND");
      const { sendMessageCalls, captureCallOrder } = setupFullPageArrange({
        captureVisibleTabImpl: () => {
          captureIndex += 1;
          if (captureIndex <= 2) {
            return Promise.reject(rateLimitError);
          }
          return Promise.resolve(`data:image/png;base64,frame-${captureIndex}`);
        },
      });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(16000);

      const hideIdx = sendMessageCalls.findIndex((m) => m.type === MessageType.HIDE_FIXED_ELEMENTS);
      expect(hideIdx).toBeGreaterThanOrEqual(0);
      expect(captureCallOrder.length).toBe(7);
      expect(captureCallOrder[0]).toBeLessThanOrEqual(hideIdx);
      expect(captureCallOrder[1]).toBeLessThanOrEqual(hideIdx);
      expect(captureCallOrder[2]).toBeLessThanOrEqual(hideIdx);
      expect(mockPrepareEditorLaunchState).toHaveBeenCalledWith(
        "data:image/png;base64,cropped",
        CaptureMode.FullPage,
        { title: "Example", url: "https://example.com" },
      );
    });

    it("continues full-page capture when pristine capture fails non-retryably", async () => {
      let captureIndex = 0;
      const { drawImage } = setupFullPageArrange({
        captureVisibleTabImpl: () => {
          captureIndex += 1;
          if (captureIndex === 1) {
            return Promise.reject(new Error("capture blocked"));
          }
          return Promise.resolve(`data:image/png;base64,frame-${captureIndex}`);
        },
      });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(15000);

      expect(drawImage.mock.calls.length).toBeGreaterThan(1);
      expect(mockPrepareEditorLaunchState).toHaveBeenCalledWith(
        "data:image/png;base64,cropped",
        CaptureMode.FullPage,
        { title: "Example", url: "https://example.com" },
      );
      expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({ text: "!" });
    });

    it("continues to the latest bottom when lazy loading grows the page", async () => {
      const { sendMessageCalls } = setupFullPageArrange({
        clientHeight: 600,
        scrollHeight: 1800,
        resolveMaxScrollY: (targetY, requestCount) =>
          targetY === 1200 && requestCount >= 2 ? 1800 : 1200,
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(20000);

      const scrollTargets = sendMessageCalls
        .filter((message) => message.type === MessageType.SCROLL_TO)
        .map((message) => message.y);
      expect(
        scrollTargets.some(
          (targetY, index) =>
            targetY === 1200 && scrollTargets[index + 1] === 1200,
        ),
      ).toBe(true);
      expect(scrollTargets).toContain(1800);
      expect(mockPrepareEditorLaunchState).toHaveBeenCalledWith(
        "data:image/png;base64,cropped",
        CaptureMode.FullPage,
        { title: "Example", url: "https://example.com" },
      );
    });

    it("does not open a partial full-page capture when a later step capture fails", async () => {
      let captureIndex = 0;
      setupFullPageArrange({
        captureVisibleTabImpl: () => {
          captureIndex += 1;
          if (captureIndex === 3) {
            return Promise.reject(new Error("step capture blocked"));
          }
          return Promise.resolve(`data:image/png;base64,frame-${captureIndex}`);
        },
      });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(15000);

      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
      expect(chrome.action.setBadgeText).toHaveBeenCalledWith({ text: "!" });
    });

    it("does not substitute visible area when no stable scroll capture is available", async () => {
      let captureIndex = 0;
      setupFullPageArrange({
        captureVisibleTabImpl: () => {
          captureIndex += 1;
          if (captureIndex === 1) {
            return Promise.reject(new Error("pristine blocked"));
          }
          if (captureIndex === 2) {
            return Promise.reject(new Error("step capture blocked"));
          }
          return Promise.resolve("data:image/png;base64,visible-fallback");
        },
      });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(15000);

      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
    });

    it("does not substitute visible area when a scrollable page never advances", async () => {
      setupFullPageArrange({ resolveScrollY: () => 0 });

      const listener = getStartCaptureListener();
      listener({ type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage }, {}, vi.fn());
      await vi.advanceTimersByTimeAsync(15000);

      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
    });

    it("keeps the pinned document when a URL update is followed by incomplete coverage", async () => {
      setupFullPageArrange({
        resolveScrollY: () => 0,
        urlAfterScroll: "https://example.com/section/current",
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(15000);

      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
    });

    it("does not substitute visible area when captured frames leave incomplete coverage", async () => {
      setupFullPageArrange({
        resolveScrollY: (targetY) => (targetY >= 1200 ? 600 : targetY),
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(15000);

      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
    });

    it("does not substitute visible area when the page needs more than 60 frames", async () => {
      setupFullPageArrange({
        clientHeight: 600,
        maxScrollY: 35_401,
        scrollHeight: 36_001,
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(1000);

      expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
    });

    it("stops safely when lazy loading grows beyond the 60-frame budget", async () => {
      setupFullPageArrange({
        clientHeight: 600,
        scrollHeight: 1200,
        resolveMaxScrollY: (targetY) => targetY + 600,
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(25000);

      expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(
        MAX_CAPTURE_STEPS + 1,
      );
      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
    });

    it("does not substitute visible area when encoded capture data exceeds 48 MiB", async () => {
      let captureIndex = 0;
      const overBudgetDataUrl = {
        length: MAX_CAPTURE_DATA_URL_CHARS + 1,
      } as unknown as string;
      setupFullPageArrange({
        captureVisibleTabImpl: () => {
          captureIndex += 1;
          if (captureIndex === 2) return Promise.resolve(overBudgetDataUrl);
          if (captureIndex === 3) {
            return Promise.resolve("data:image/png;base64,visible-fallback");
          }
          return Promise.resolve("data:image/png;base64,pristine");
        },
      });

      getStartCaptureListener()(
        { type: MessageType.START_CAPTURE, mode: CaptureMode.FullPage },
        {},
        vi.fn(),
      );
      await vi.advanceTimersByTimeAsync(15000);

      expect(mockPrepareEditorLaunchState).not.toHaveBeenCalled();
      expect(mockSetCaptureFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "error",
          requestedMode: CaptureMode.FullPage,
          resolvedMode: CaptureMode.FullPage,
        }),
      );
    });
  });
});
