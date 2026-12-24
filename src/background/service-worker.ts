import {
  type BackgroundMessage,
  CaptureMode,
  MessageType,
  type OffscreenVideoEventMessage,
  type RegionCanceledMessage,
  type RegionSelectedMessage,
  type VideoRecordingOptions,
  type VideoRecordingActionResponse,
  type VideoRegionCanceledMessage,
  type VideoRegionSelectedMessage,
  type VideoRecordingStatus,
} from "@/shared/types";
import {
  cleanupExpiredCapturedImageSessions,
  clearCapturedImage,
  getEditorUrl,
} from "@/shared/messages";
import { cleanupOrphanedHistoryStorage } from "@/shared/history";
import {
  CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS,
  clearAllOwnedCaptureFeedback,
  clearCaptureFeedbackIfOwner,
  setCaptureFeedback,
  type CaptureFeedbackInput,
} from "@/shared/captureFeedback";
import { getCaptureModeAvailability, getCaptureSupport } from "@/shared/captureSupport";
import { log } from "@/shared/debug";
import { t } from "@/shared/i18n";
import { waitForCaptureDelay } from "./captureDelay";
import {
  getActionBadgeGeneration,
  reapplyCurrentActionBadge,
  setActionBadge,
} from "./captureErrorBadge";
import { prepareEditorLaunchState } from "./editorLaunch";
import { getCaptureModeForCommand } from "./captureUtils";
import {
  CaptureModeUnavailableError,
  getCaptureErrorMessage,
  getSuccessMessage,
  getVideoErrorMessage,
} from "./captureFeedbackMessages";
import { captureFullPage } from "./fullPageCapture";
import { captureRegionFromVisibleTab } from "./regionCapture";
import {
  assertContentDocument,
  delay,
  ensureContentScript,
  sendToTab,
  type CaptureTrigger,
} from "./tabMessaging";
import { captureVisibleTabWithRetry } from "./visibleTabCapture";
import {
  assertCaptureTargetActive,
  createCaptureContext,
  type CaptureContext,
} from "./captureContext";
import {
  captureCoordinator,
  type CaptureAttempt,
  type CaptureCoordinatorRehydrateEpoch,
  type RegionAttemptSource,
} from "./captureCoordinator";
import contentScriptFile from "../content/index.ts?script&iife";
import {
  abandonVideoRegionSelectionForTab,
  completeVideoRecording,
  completeVideoRegionSelection,
  cancelVideoRecordingStart,
  cancelVideoRegionSelection,
  controlVideoRecording,
  failVideoRecording,
  mirrorVideoRecordingStatus,
  reconcileVideoRecordingState,
  startVideoRegionSelection,
  startVideoRecording,
} from "./videoRecording";
import { cleanupExpiredVideoRecordings } from "@/shared/videoStorage";
import { getVideoRecordingSession, getVideoRegionSelectionSession } from "@/shared/videoSession";
import { withStorageLock } from "@/shared/storageLock";

// Keep the ?script marker standalone; @crxjs expects its transformed marker
// to be followed by a semicolon before it is wrapped in an array.
const contentScriptEntryFile = contentScriptFile;
const CAPTURE_START_STORAGE_LOCK = "capture-start";

type VideoStartKind = "recording" | "region-selection" | "region-completion";

interface VideoStartRequest {
  readonly requestId: string;
  readonly kind: VideoStartKind;
  readonly controller: AbortController;
  readonly feedbackInvalidation: Promise<void>;
  canceledByUser: boolean;
  canceledByControl: boolean;
  recordingId?: string;
  regionSelection?: {
    id: string;
    documentToken: string;
    tabId: number;
  };
}

const videoStartRequests = new Map<string, VideoStartRequest>();
let pendingVideoStartClaim: VideoStartRequest | null = null;
let pendingCaptureStartClaim: CaptureContext | null = null;
let videoStartErrorFeedbackGeneration = 0;
let currentVideoStartErrorFeedbackOwner: string | null = null;
let currentVideoStartErrorBadgeGeneration: number | null = null;
const STARTUP_MAINTENANCE_STEP_TIMEOUT_MS = 2_000;
const VIDEO_SELECTOR_CANCEL_TIMEOUT_MS = 2_000;
const CAPTURE_FEEDBACK_OPERATION_TIMEOUT_MS =
  CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS + 250;
const VIDEO_START_ERROR_FEEDBACK_TIMEOUT_MS =
  CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS * 3 + 250;
const VIDEO_START_ERROR_INVALIDATION_TIMEOUT_MS =
  CAPTURE_FEEDBACK_MUTATION_TIMEOUT_MS * 4 + 250;

function getContentScriptFiles(): string[] {
  return [contentScriptEntryFile];
}

let captureCoordinatorReady: Promise<CaptureAttempt | null> | null = null;
let captureCoordinatorNeedsRehydrateRetry = false;
interface PendingRegionTerminalProof {
  readonly attemptId: string;
  readonly documentToken: string;
  readonly source: RegionAttemptSource;
}
const pendingRegionTerminalProofs = new Set<PendingRegionTerminalProof>();

function ensureCaptureCoordinatorReady(): Promise<CaptureAttempt | null> {
  const activeAttempt = captureCoordinator.getActive();
  if (activeAttempt && !captureCoordinatorNeedsRehydrateRetry) {
    return Promise.resolve(activeAttempt);
  }
  if (captureCoordinatorReady) return captureCoordinatorReady;

  const reconciliation = captureCoordinator.rehydrate({
    cleanupAbandonedAttempt: cleanupAbandonedCaptureAttempt,
    validateRegionSelection: validateRehydratedRegionSelection,
  });
  const guarded = reconciliation.then(
    (attempt) => {
      if (captureCoordinatorReady === guarded) {
        captureCoordinatorReady = null;
        captureCoordinatorNeedsRehydrateRetry = false;
      }
      return attempt;
    },
    (error) => {
      if (captureCoordinatorReady === guarded) {
        captureCoordinatorReady = null;
        captureCoordinatorNeedsRehydrateRetry = true;
      }
      throw error;
    },
  );
  captureCoordinatorReady = guarded;
  return guarded;
}

// Every lifecycle command waits for the cold-start reconciliation. Without
// this barrier, the maintenance pass can mistake a just-created session or
// offscreen document for stale state and tear down a recording as it starts.
const startupMaintenanceReady = runStartupMaintenance();
let videoRecordingStateReady: Promise<void> | null = null;
let videoRecordingStateReconciliationPending = false;
let videoRecordingStateEpoch = 0;
let recentlyReconciledVideoClear: { recordingId: string; expiresAt: number } | null = null;
const RECENT_RECONCILED_VIDEO_CLEAR_TTL_MS = 5_000;

function ensureVideoRecordingStateReady(): Promise<void> {
  if (videoRecordingStateReady) return videoRecordingStateReady;

  const reconciliationEpoch = videoRecordingStateEpoch;
  videoRecordingStateReconciliationPending = true;
  const reconciliation = startupMaintenanceReady.then(async () => {
    const outcome = await reconcileVideoRecordingState();
    if (reconciliationEpoch !== videoRecordingStateEpoch) return;
    if (outcome?.clearedRecordingId) {
      recentlyReconciledVideoClear = {
        recordingId: outcome.clearedRecordingId,
        expiresAt: Date.now() + RECENT_RECONCILED_VIDEO_CLEAR_TTL_MS,
      };
    }
    await syncVideoActionBadge(outcome?.activeStatus ?? null);
  });
  const guarded = reconciliation.then(
    () => {
      if (videoRecordingStateReady === guarded) {
        videoRecordingStateReady = null;
        videoRecordingStateReconciliationPending = false;
      }
    },
    async (error) => {
      if (videoRecordingStateReady === guarded) {
        videoRecordingStateReady = null;
        videoRecordingStateReconciliationPending = false;
      }
      if (
        reconciliationEpoch === videoRecordingStateEpoch
        && isVideoTerminalRecoveryError(error)
      ) {
        await reportVideoTerminalRecoveryError(error);
      }
      throw error;
    },
  );
  videoRecordingStateReady = guarded;
  return guarded;
}

function invalidateVideoRecordingStateReadiness(): void {
  videoRecordingStateEpoch += 1;
  videoRecordingStateReady = null;
  videoRecordingStateReconciliationPending = false;
}

void ensureVideoRecordingStateReady().catch((error) => {
  log.warn("Could not reconcile the active video recording:", error);
});

// ── Message Listener ──
chrome.runtime.onMessage.addListener((message: BackgroundMessage, _sender, sendResponse) => {
  if (message.type === MessageType.START_CAPTURE) {
    void runCapture(message.mode, message.delay || 0, "manual");
    return false;
  }
  if (message.type === MessageType.START_VIDEO_RECORDING) {
    void respondToVideoAction(
      beginVideoStartRequest(message.requestId, "recording", (request) => (
        handleStartVideoRecording(request, message.options)
      )),
      sendResponse,
    );
    return true;
  }
  if (message.type === MessageType.START_VIDEO_REGION_SELECTION) {
    void respondToVideoAction(
      beginVideoStartRequest(message.requestId, "region-selection", (request) => (
        handleStartVideoRegionSelection(request, message.options)
      )),
      sendResponse,
    );
    return true;
  }
  if (message.type === MessageType.CANCEL_VIDEO_START) {
    void respondToVideoAction(cancelVideoStartRequest(message.requestId), sendResponse);
    return true;
  }
  if (message.type === MessageType.REFRESH_VIDEO_RECORDING_STATE) {
    void respondToVideoAction(ensureVideoRecordingStateReady(), sendResponse);
    return true;
  }
  if (message.type === MessageType.CONTROL_VIDEO_RECORDING) {
    void respondToVideoAction(
      handleVideoRecordingControl(
        message.action,
        message.recordingId,
        message.cancelStarting ?? false,
      ),
      sendResponse,
    );
    return true;
  }
  return false;
});

function respondToVideoAction(
  action: Promise<void>,
  sendResponse: ((response: VideoRecordingActionResponse) => void) | undefined,
): void {
  void action.then(
    () => sendResponse?.({ ok: true }),
    () => sendResponse?.({
      ok: false,
      error: getVideoErrorMessage(),
    }),
  );
}

function beginVideoStartRequest(
  requestId: string,
  kind: VideoStartKind,
  task: (request: VideoStartRequest) => Promise<void>,
): Promise<void> {
  let request: VideoStartRequest;
  try {
    request = registerVideoStartRequest(requestId, kind);
  } catch (error) {
    return Promise.reject(error);
  }
  return task(request);
}

function registerVideoStartRequest(
  requestId: string,
  kind: VideoStartKind,
): VideoStartRequest {
  if (!requestId || videoStartRequests.has(requestId)) {
    throw new Error("The video start request is invalid or already active.");
  }
  const feedbackInvalidation = invalidateVideoStartErrorFeedback();
  const request: VideoStartRequest = {
    requestId,
    kind,
    controller: new AbortController(),
    feedbackInvalidation,
    canceledByUser: false,
    canceledByControl: false,
  };
  // Registration is deliberately synchronous so an immediate popup Cancel
  // cannot arrive before the request becomes addressable.
  videoStartRequests.set(requestId, request);
  return request;
}

interface VideoStartErrorFeedbackReservation {
  readonly generation: number;
  readonly ownerToken: string;
}

function reserveVideoStartErrorFeedback(
  failedRequest: VideoStartRequest | undefined,
): VideoStartErrorFeedbackReservation {
  const previousOwner = currentVideoStartErrorFeedbackOwner;
  const generation = ++videoStartErrorFeedbackGeneration;
  const ownerToken = [
    "video-start-error",
    failedRequest?.requestId ?? "unknown",
    globalThis.crypto.randomUUID(),
  ].join(":");
  currentVideoStartErrorFeedbackOwner = ownerToken;
  currentVideoStartErrorBadgeGeneration = null;
  if (previousOwner) {
    void clearCaptureFeedbackIfOwner(previousOwner).catch(() => {});
  }
  return { generation, ownerToken };
}

function invalidateVideoStartErrorFeedback(): Promise<void> {
  videoStartErrorFeedbackGeneration += 1;
  const previousOwner = currentVideoStartErrorFeedbackOwner;
  const previousBadgeGeneration = currentVideoStartErrorBadgeGeneration;
  currentVideoStartErrorFeedbackOwner = null;
  currentVideoStartErrorBadgeGeneration = null;
  if (previousOwner) {
    void clearCaptureFeedbackIfOwner(previousOwner).catch(() => {});
  }
  if (
    previousBadgeGeneration !== null
    && previousBadgeGeneration === getActionBadgeGeneration()
  ) {
    void setActionBadge(null);
  }
  return waitForServiceWorkerResult(
    clearAllOwnedCaptureFeedback(),
    VIDEO_START_ERROR_INVALIDATION_TIMEOUT_MS,
    "The video start error invalidation timed out.",
  );
}

function isCurrentVideoStartErrorFeedback(
  reservation: VideoStartErrorFeedbackReservation,
): boolean {
  return reservation.generation === videoStartErrorFeedbackGeneration
    && reservation.ownerToken === currentVideoStartErrorFeedbackOwner;
}

async function cancelVideoStartRequest(requestId: string): Promise<void> {
  let request: VideoStartRequest | undefined;
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    request = videoStartRequests.get(requestId);
    if (!request) return;
    request.canceledByUser = true;
    if (!request.controller.signal.aborted) {
      request.controller.abort(new DOMException(
        "Video recording startup was canceled.",
        "AbortError",
      ));
    }
    if (pendingVideoStartClaim === request) pendingVideoStartClaim = null;
    if (videoStartRequests.get(requestId) === request) {
      videoStartRequests.delete(requestId);
    }
  });
  if (!request) {
    const session = await getVideoRecordingSession();
    if (
      session?.requestId === requestId
      && session.status !== "finalizing"
    ) {
      await cancelVideoRecordingStart(session.id);
      await syncCurrentVideoActionBadge();
      return;
    }
    const selection = await getVideoRegionSelectionSession();
    if (!selection || selection.requestId !== requestId) return;
    await cancelVideoRegionSelection(selection.id, selection.documentToken);
    await sendVideoSelectorCancelBounded(selection.tabId, {
      type: MessageType.CANCEL_REGION_SELECTION,
      attemptId: selection.id,
      documentToken: selection.documentToken,
    });
    return;
  }
  if (request.recordingId) {
    await cancelVideoRecordingStart(request.recordingId);
    await syncCurrentVideoActionBadge();
    return;
  }
  if (request.regionSelection) {
    const selection = request.regionSelection;
    await cancelVideoRegionSelection(selection.id, selection.documentToken);
    await sendVideoSelectorCancelBounded(selection.tabId, {
      type: MessageType.CANCEL_REGION_SELECTION,
      attemptId: selection.id,
      documentToken: selection.documentToken,
    });
  }
}

async function sendVideoSelectorCancelBounded(
  tabId: number,
  message: {
    type: MessageType.CANCEL_REGION_SELECTION;
    attemptId: string;
    documentToken: string;
  },
): Promise<void> {
  let timeout = 0;
  await Promise.race([
    sendToTab(tabId, message).catch(() => {}),
    new Promise<void>((resolve) => {
      timeout = setTimeout(resolve, VIDEO_SELECTOR_CANCEL_TIMEOUT_MS) as unknown as number;
    }),
  ]);
  clearTimeout(timeout);
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "pause-resume-video-recording") {
    void toggleVideoRecordingPause();
    return;
  }
  if (command === "stop-video-recording") {
    void handleVideoRecordingControl("stop");
    return;
  }
  const mode = getCaptureModeForCommand(command);
  if (!mode) return;
  void runCapture(mode, 0, "command");
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void captureCoordinator.releaseRegionSelectionForTab(tabId).catch((error) => {
    log.warn("Could not clear abandoned screenshot region selection:", error);
  });
  void clearAbandonedVideoRegionSelection(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    void captureCoordinator.releaseRegionSelectionForTab(tabId).catch((error) => {
      log.warn("Could not clear abandoned screenshot region selection:", error);
    });
    void clearAbandonedVideoRegionSelection(tabId);
  }
});

async function clearAbandonedVideoRegionSelection(tabId: number): Promise<void> {
  try {
    await abandonVideoRegionSelectionForTab(tabId);
  } catch (error) {
    log.warn("Could not clear abandoned video region selection:", error);
  }
}

// ── Region Selection Listener ──
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (
    message.type !== MessageType.REGION_SELECTED &&
    message.type !== MessageType.REGION_CANCELED &&
    message.type !== MessageType.VIDEO_REGION_SELECTED &&
    message.type !== MessageType.VIDEO_REGION_CANCELED
  ) {
    return false;
  }

  const handler = message.type === MessageType.VIDEO_REGION_SELECTED
    || message.type === MessageType.VIDEO_REGION_CANCELED
    ? handleVideoRegionMessage(
        message as VideoRegionSelectedMessage | VideoRegionCanceledMessage,
        sender.tab,
      )
    : handleRegionMessage(message as RegionSelectedMessage | RegionCanceledMessage, sender.tab);
  void handler
    .then((accepted) => {
      sendResponse?.({ accepted });
    })
    .catch((error) => {
      log.error("Region message handling failed:", error);
      sendResponse?.({ accepted: false });
    });
  return true;
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isOffscreenVideoEvent(message)) return false;
  const handling = handleOffscreenVideoEvent(message);
  if (message.status !== "error" && message.status !== "stopped") {
    void handling;
    return false;
  }
  void handling.then(
    () => sendResponse?.({ ok: true }),
    () => sendResponse?.({ ok: false, error: getVideoErrorMessage() }),
  );
  return true;
});

function isOffscreenVideoEvent(message: unknown): message is OffscreenVideoEventMessage {
  if (!message || typeof message !== "object") return false;
  const candidate = message as Partial<OffscreenVideoEventMessage>;
  return (
    candidate.type === MessageType.OFFSCREEN_VIDEO_EVENT
    && typeof candidate.recordingId === "string"
    && ["recording", "paused", "finalizing", "stopped", "error"].includes(candidate.status ?? "")
  );
}

// ══ Capture Handlers ══

async function runCapture(mode: CaptureMode, captureDelay = 0, trigger: CaptureTrigger = "manual"): Promise<void> {
  let context: CaptureContext | null = null;
  let keepAttemptOpen = false;
  let captureStartClaim: CaptureContext | null = null;
  try {
    await invalidateVideoStartErrorFeedback();
    await ensureVideoRecordingStateReady();
    await ensureCaptureCoordinatorReady();
    const nextContext = await createCaptureContext();
    await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
      if (pendingVideoStartClaim || pendingCaptureStartClaim) {
        throw new Error("Finish the active video start before capturing a screenshot.");
      }
      if (captureCoordinator.getActive()) {
        throw new Error("A screenshot capture is already active.");
      }
      pendingCaptureStartClaim = nextContext;
      captureStartClaim = nextContext;
    });
    try {
      const [videoSession, videoRegionSelection] = await Promise.all([
        getVideoRecordingSession(),
        getVideoRegionSelectionSession(),
      ]);
      if (videoSession) {
        throw new Error("Finish the active video recording before capturing a screenshot.");
      }
      if (videoRegionSelection) {
        throw new Error("Finish the active video region selection before capturing a screenshot.");
      }
      await captureCoordinator.begin(nextContext, mode);
      context = nextContext;
    } finally {
      await releaseCaptureStartClaim(nextContext);
      captureStartClaim = null;
    }
    const attemptId = context.attemptId;

    const countdownDocumentToken = await waitForCaptureDelay({
      captureDelay,
      context,
      trigger,
      delay,
      ensureContentScript,
      getContentScriptFiles,
      pinDocumentToken: (documentToken) =>
        captureCoordinator
          .setPhase(attemptId, "countdown", documentToken)
          .then(() => undefined),
      sendToTab,
    });

    await captureCoordinator.setPhase(
      context.attemptId,
      "capturing",
      countdownDocumentToken ?? undefined,
    );
    keepAttemptOpen = await handleStartCapture(
      context,
      mode,
      trigger,
      countdownDocumentToken,
    );
  } catch (err) {
    log.error("Capture failed:", err);
    const expectedBadgeGeneration = getActionBadgeGeneration();
    await waitForServiceWorkerResult(
      setCaptureFeedback({
        kind: "error",
        requestedMode: mode,
        resolvedMode: mode,
        message: getCaptureErrorMessage(err),
        detail: t("captureEditorNotOpenedDetail"),
      }),
      CAPTURE_FEEDBACK_OPERATION_TIMEOUT_MS,
      "The screenshot error feedback update timed out.",
    ).catch(() => {});
    await showVideoErrorBadge(expectedBadgeGeneration);
  } finally {
    if (captureStartClaim) {
      await releaseCaptureStartClaim(captureStartClaim);
    }
    if (context && !keepAttemptOpen) {
      const activeAttempt = captureCoordinator.getActive();
      const needsRegionCleanup =
        activeAttempt?.context.attemptId === context.attemptId &&
        activeAttempt.mode === CaptureMode.Region &&
        typeof activeAttempt.documentToken === "string";
      const release = needsRegionCleanup
        ? captureCoordinator.abandon(context.attemptId)
        : captureCoordinator.finish(context.attemptId);
      await release.catch((error) => {
        log.error("Could not release capture attempt:", error);
      });
    }
  }
}

async function releaseCaptureStartClaim(context: CaptureContext): Promise<void> {
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    if (pendingCaptureStartClaim === context) {
      pendingCaptureStartClaim = null;
    }
  });
}

async function handleStartVideoRecording(
  request: VideoStartRequest,
  options: VideoRecordingOptions,
): Promise<void> {
  try {
    await request.feedbackInvalidation;
    await ensureVideoRecordingStateReady();
    await claimVideoStartRequest(request);
    const session = await startVideoRecording(
      options,
      undefined,
      undefined,
      request.controller.signal,
      request.requestId,
    );
    request.recordingId = session.id;
    throwIfVideoStartRequestCanceled(request);
    await releaseVideoStartClaim(request);
    throwIfVideoStartRequestCanceled(request);
    await syncCurrentVideoActionBadge();
    throwIfVideoStartRequestCanceled(request);
  } catch (error) {
    await releaseVideoStartClaim(request);
    if (!request.canceledByUser) {
      await reportVideoStartError(error, t("videoRecordingNotStartedDetail"), request);
    }
    if (request.canceledByControl) return;
    throw error;
  } finally {
    await finishVideoStartRequest(request);
  }
}

async function handleStartVideoRegionSelection(
  request: VideoStartRequest,
  options: VideoRecordingOptions,
): Promise<void> {
  try {
    await request.feedbackInvalidation;
    await ensureVideoRecordingStateReady();
    await claimVideoStartRequest(request);
    const selection = await startVideoRegionSelection(
      options,
      getContentScriptFiles(),
      request.controller.signal,
      request.requestId,
    );
    request.regionSelection = {
      id: selection.id,
      documentToken: selection.documentToken,
      tabId: selection.tabId,
    };
    throwIfVideoStartRequestCanceled(request);
    await releaseVideoStartClaim(request);
    throwIfVideoStartRequestCanceled(request);
  } catch (error) {
    await releaseVideoStartClaim(request);
    if (!request.canceledByUser) {
      await reportVideoStartError(error, t("videoRegionSelectionNotStartedDetail"), request);
    }
    throw error;
  } finally {
    await finishVideoStartRequest(request);
  }
}

async function claimVideoStartRequest(request: VideoStartRequest): Promise<void> {
  const [videoSession, selection] = await Promise.all([
    getVideoRecordingSession(),
    getVideoRegionSelectionSession(),
  ]);
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    if (
      videoStartRequests.get(request.requestId) !== request
      || request.controller.signal.aborted
    ) {
      throw request.controller.signal.reason
        ?? new DOMException("Video recording startup was canceled.", "AbortError");
    }
    if (pendingVideoStartClaim && pendingVideoStartClaim !== request) {
      throw new Error("Another video start is already active.");
    }
    if (
      pendingCaptureStartClaim
      || (captureCoordinator.getActive() && !captureCoordinatorNeedsRehydrateRetry)
    ) {
      throw new Error("Finish the active screenshot capture before recording video.");
    }
    if (videoSession) {
      throw new Error("A video recording is already active.");
    }
    if (request.kind !== "region-completion" && selection) {
      throw new Error("A video region selection is already active.");
    }
    pendingVideoStartClaim = request;
  });

  await ensureCaptureCoordinatorReady();
  await captureCoordinator.sealIdle();
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    if (
      pendingVideoStartClaim !== request
      || videoStartRequests.get(request.requestId) !== request
      || request.controller.signal.aborted
    ) {
      throw request.controller.signal.reason
        ?? new DOMException("Video recording startup was canceled.", "AbortError");
    }
    if (pendingCaptureStartClaim || captureCoordinator.getActive()) {
      throw new Error("Finish the active screenshot capture before recording video.");
    }
  });
}

async function releaseVideoStartClaim(request: VideoStartRequest): Promise<void> {
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    if (pendingVideoStartClaim === request) pendingVideoStartClaim = null;
  });
}

async function finishVideoStartRequest(request: VideoStartRequest): Promise<void> {
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    if (pendingVideoStartClaim === request) pendingVideoStartClaim = null;
    if (videoStartRequests.get(request.requestId) === request) {
      videoStartRequests.delete(request.requestId);
    }
  });
}

function throwIfVideoStartRequestCanceled(request: VideoStartRequest): void {
  if (!request.controller.signal.aborted && !request.canceledByUser) return;
  throw request.controller.signal.reason
    ?? new DOMException("Video recording startup was canceled.", "AbortError");
}

function markVideoStartRequestCanceledByControl(recordingId: string): void {
  const pending = pendingVideoStartClaim;
  const request = pending && (
    pending.kind === "recording" || pending.kind === "region-completion"
  )
    ? pending
    : [...videoStartRequests.values()].find((candidate) => (
        candidate.recordingId === recordingId
      ));
  if (!request) return;
  request.recordingId = recordingId;
  request.canceledByUser = true;
  request.canceledByControl = true;
}

async function reportVideoStartError(
  _error: unknown,
  detail: string,
  failedRequest?: VideoStartRequest,
): Promise<void> {
  const reservation: { current: {
    readonly ownsError: boolean;
    readonly write: Promise<number>;
  } | null } = { current: null };
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    const hasCompetingStart = () => [...videoStartRequests.values()].some(
      (request) => request !== failedRequest,
    );
    if (
      pendingVideoStartClaim
      || pendingCaptureStartClaim
      || hasCompetingStart()
      || captureCoordinator.getActive()
    ) return;
    const currentSession = await getVideoRecordingSession();
    if (currentSession) {
      reservation.current = {
        ownsError: false,
        write: syncVideoActionBadge(currentSession.status),
      };
      return;
    }
    if (await getVideoRegionSelectionSession()) return;
    if (
      pendingVideoStartClaim
      || pendingCaptureStartClaim
      || hasCompetingStart()
      || captureCoordinator.getActive()
    ) return;
    reservation.current = {
      ownsError: true,
      // Calling this inside the atomic ownership section reserves the badge
      // generation synchronously; the Chrome write itself is awaited outside.
      write: syncVideoActionBadge(null),
    };
  });
  const badgeReservation = reservation.current;
  if (!badgeReservation) return;
  const clearedBadgeGeneration = await badgeReservation.write;
  if (!badgeReservation.ownsError) return;
  const feedbackReservation = await reserveOwnedVideoStartError(
    failedRequest,
    clearedBadgeGeneration,
  );
  if (!feedbackReservation) return;
  await runVideoStartErrorFeedbackMutation(() => setCaptureFeedback({
    kind: "error",
    requestedMode: "video",
    resolvedMode: "video",
    message: getVideoErrorMessage(),
    detail,
    ownerToken: feedbackReservation.ownerToken,
  }));
  if (!await stillOwnsReservedVideoStartError(
    failedRequest,
    clearedBadgeGeneration,
    feedbackReservation,
  )) {
    await runVideoStartErrorFeedbackMutation(
      () => clearCaptureFeedbackIfOwner(feedbackReservation.ownerToken),
    );
    return;
  }
  await showOwnedVideoStartErrorBadge(
    clearedBadgeGeneration,
    feedbackReservation,
  );
}

async function runVideoStartErrorFeedbackMutation(
  mutation: () => Promise<unknown>,
  timeoutMs = VIDEO_START_ERROR_FEEDBACK_TIMEOUT_MS,
): Promise<void> {
  try {
    await waitForServiceWorkerResult(
      mutation(),
      timeoutMs,
      "The video start error feedback update timed out.",
    );
  } catch {
    // Feedback is best-effort and must never hold the startup response channel.
  }
}

async function reserveOwnedVideoStartError(
  failedRequest: VideoStartRequest | undefined,
  expectedBadgeGeneration: number,
): Promise<VideoStartErrorFeedbackReservation | null> {
  let reservation: VideoStartErrorFeedbackReservation | null = null;
  let hasReplacementSession = false;
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    if (expectedBadgeGeneration !== getActionBadgeGeneration()) return;
    const hasCompetingStart = [...videoStartRequests.values()].some(
      (request) => request !== failedRequest,
    );
    if (
      pendingVideoStartClaim
      || pendingCaptureStartClaim
      || hasCompetingStart
      || captureCoordinator.getActive()
    ) return;
    const currentSession = await getVideoRecordingSession();
    if (currentSession) {
      hasReplacementSession = true;
      return;
    }
    if (await getVideoRegionSelectionSession()) return;
    if (
      expectedBadgeGeneration !== getActionBadgeGeneration()
      || pendingVideoStartClaim
      || pendingCaptureStartClaim
      || [...videoStartRequests.values()].some((request) => request !== failedRequest)
      || captureCoordinator.getActive()
    ) return;
    reservation = reserveVideoStartErrorFeedback(failedRequest);
  });
  if (hasReplacementSession) {
    await syncCurrentVideoActionBadge(expectedBadgeGeneration);
    return null;
  }
  if (!reservation && expectedBadgeGeneration !== getActionBadgeGeneration()) {
    await reapplyCurrentActionBadge();
  }
  return reservation;
}

async function stillOwnsReservedVideoStartError(
  failedRequest: VideoStartRequest | undefined,
  expectedBadgeGeneration: number,
  reservation: VideoStartErrorFeedbackReservation,
): Promise<boolean> {
  let ownsError = false;
  let hasReplacementSession = false;
  await withStorageLock(CAPTURE_START_STORAGE_LOCK, async () => {
    if (
      !isCurrentVideoStartErrorFeedback(reservation)
      || expectedBadgeGeneration !== getActionBadgeGeneration()
    ) return;
    const hasCompetingStart = [...videoStartRequests.values()].some(
      (request) => request !== failedRequest,
    );
    if (
      pendingVideoStartClaim
      || pendingCaptureStartClaim
      || hasCompetingStart
      || captureCoordinator.getActive()
    ) return;
    const currentSession = await getVideoRecordingSession();
    if (currentSession) {
      hasReplacementSession = true;
      return;
    }
    if (await getVideoRegionSelectionSession()) return;
    ownsError = isCurrentVideoStartErrorFeedback(reservation)
      && expectedBadgeGeneration === getActionBadgeGeneration()
      && !pendingVideoStartClaim
      && !pendingCaptureStartClaim
      && ![...videoStartRequests.values()].some((request) => request !== failedRequest)
      && !captureCoordinator.getActive();
  });
  if (hasReplacementSession) {
    await syncCurrentVideoActionBadge(expectedBadgeGeneration);
    return false;
  }
  if (!ownsError && expectedBadgeGeneration !== getActionBadgeGeneration()) {
    await reapplyCurrentActionBadge();
  }
  return ownsError;
}

async function handleVideoRecordingControl(
  action: "pause" | "resume" | "stop",
  expectedRecordingId?: string,
  cancelStarting = false,
): Promise<void> {
  try {
    await ensureVideoRecordingStateReady();
    await controlVideoRecordingAndSync(action, expectedRecordingId, cancelStarting);
  } catch (error) {
    invalidateVideoRecordingStateReadiness();
    await reportVideoRecordingControlError(error);
    throw error;
  }
}

async function toggleVideoRecordingPause(): Promise<void> {
  try {
    await ensureVideoRecordingStateReady();
    const session = await getVideoRecordingSession();
    if (!session) return;
    await controlVideoRecordingAndSync(
      session.status === "paused" ? "resume" : "pause",
      session.id,
    );
  } catch (error) {
    invalidateVideoRecordingStateReadiness();
    await reportVideoRecordingControlError(error);
    throw error;
  }
}

async function controlVideoRecordingAndSync(
  action: "pause" | "resume" | "stop",
  expectedRecordingId?: string,
  cancelStarting = false,
): Promise<void> {
  if (action === "stop") {
    await controlVideoRecording(
      action,
      expectedRecordingId,
      cancelStarting,
      markVideoStartRequestCanceledByControl,
    );
  } else if (expectedRecordingId === undefined) {
    await controlVideoRecording(action);
  } else {
    await controlVideoRecording(action, expectedRecordingId);
  }
  await syncCurrentVideoActionBadge();
}

async function reportVideoRecordingControlError(_error: unknown): Promise<void> {
  await setCaptureFeedback({
    kind: "error",
    requestedMode: "video",
    resolvedMode: "video",
    message: getVideoErrorMessage(),
    detail: t("videoControlFailedDetail"),
  }).catch(() => {});
}

async function reportVideoTerminalRecoveryError(error: unknown): Promise<void> {
  const recordingId = typeof error === "object" && error !== null
    && typeof (error as { recordingId?: unknown }).recordingId === "string"
    ? (error as { recordingId: string }).recordingId
    : null;
  if (!recordingId) return;
  const badgeGeneration = await prepareExactVideoErrorBadge(recordingId);
  if (badgeGeneration === null) return;
  await setCaptureFeedback({
    kind: "error",
    requestedMode: "video",
    resolvedMode: "video",
    message: getVideoErrorMessage(),
    detail: t("videoRecoveryRetainedDetail"),
  }).catch(() => {});
  await showVideoErrorBadge(badgeGeneration);
}

function isVideoTerminalRecoveryError(error: unknown): boolean {
  return error instanceof Error
    && error.name === "VideoRecordingTerminalRecoveryError";
}

async function handleOffscreenVideoEvent(message: OffscreenVideoEventMessage): Promise<void> {
  try {
    if (message.status !== "error" && message.status !== "stopped") {
      await ensureVideoRecordingStateReady();
      const session = await mirrorVideoRecordingStatus(message.recordingId, message.status);
      if (session) await syncCurrentVideoActionBadge();
      return;
    }
    if (message.status === "error") {
      const reconciliationWasPending = videoRecordingStateReconciliationPending;
      const reconciledClearMatches = recentlyReconciledVideoClear?.recordingId
        === message.recordingId
        && recentlyReconciledVideoClear.expiresAt >= Date.now();
      if (reconciledClearMatches) recentlyReconciledVideoClear = null;
      const failedExactSession = await failVideoRecording(message.recordingId);
      invalidateVideoRecordingStateReadiness();
      if (!failedExactSession && !reconciliationWasPending && !reconciledClearMatches) return;
      await reportVideoStartError(
        message.error || "Video recording failed.",
        t("videoNoRecordingSavedDetail"),
      );
      return;
    }
    if (await completeVideoRecording(message.recordingId)) {
      await syncCurrentVideoActionBadge();
    }
  } catch (error) {
    log.error("Video recording event handling failed:", error);
    if (message.status === "error") throw error;
    if (message.status === "stopped") {
      const badgeGeneration = await prepareExactVideoErrorBadge(message.recordingId)
        .catch(() => null);
      if (badgeGeneration === null) return;
      await setCaptureFeedback({
        kind: "error",
        requestedMode: "video",
        resolvedMode: "video",
        message: getVideoErrorMessage(),
        detail: t("videoSavedRetryDetail"),
      }).catch(() => {});
      await showVideoErrorBadge(badgeGeneration);
    }
  }
}

async function prepareExactVideoErrorBadge(
  recordingId: string,
): Promise<number | null> {
  const generation = getActionBadgeGeneration();
  const session = await getVideoRecordingSession();
  if (generation !== getActionBadgeGeneration()) {
    await reapplyCurrentActionBadge();
    return null;
  }
  if (!session || session.id !== recordingId) {
    await syncVideoActionBadge(session?.status ?? null);
    return null;
  }
  return syncVideoActionBadge(session.status);
}

async function syncCurrentVideoActionBadge(
  expectedVideoGeneration?: number,
): Promise<number> {
  const generation = expectedVideoGeneration ?? getActionBadgeGeneration();
  const session = await getVideoRecordingSession();
  if (generation !== getActionBadgeGeneration()) {
    return getActionBadgeGeneration();
  }
  return syncVideoActionBadge(session?.status ?? null);
}

async function syncVideoActionBadge(
  status: VideoRecordingStatus | null,
): Promise<number> {
  const badge = status === "recording"
    ? { text: "REC", color: "#c6283e" }
    : status === "paused"
      ? { text: "II", color: "#b45309" }
      : status === "starting" || status === "finalizing"
        ? { text: "…", color: "#475569" }
        : null;
  return setActionBadge(badge);
}

async function showVideoErrorBadge(expectedVideoGeneration: number): Promise<void> {
  if (expectedVideoGeneration !== getActionBadgeGeneration()) {
    await reapplyCurrentActionBadge();
    return;
  }
  const errorGeneration = await setActionBadge({ text: "!", color: "#EF4444" });
  scheduleVideoErrorBadgeClear(errorGeneration);
}

async function showOwnedVideoStartErrorBadge(
  expectedVideoGeneration: number,
  reservation: VideoStartErrorFeedbackReservation,
): Promise<void> {
  if (
    !isCurrentVideoStartErrorFeedback(reservation)
    || expectedVideoGeneration !== getActionBadgeGeneration()
  ) {
    await reapplyCurrentActionBadge();
    return;
  }
  const badgeWrite = setActionBadge({ text: "!", color: "#EF4444" });
  const errorGeneration = getActionBadgeGeneration();
  currentVideoStartErrorBadgeGeneration = errorGeneration;
  await badgeWrite;
  if (
    !isCurrentVideoStartErrorFeedback(reservation)
    || errorGeneration !== getActionBadgeGeneration()
  ) {
    await reapplyCurrentActionBadge();
    return;
  }
  scheduleVideoErrorBadgeClear(errorGeneration);
}

function scheduleVideoErrorBadgeClear(errorGeneration: number): void {
  setTimeout(() => {
    if (getActionBadgeGeneration() !== errorGeneration) return;
    void syncCurrentVideoActionBadge(errorGeneration);
  }, 3_000);
}

async function handleVideoRegionMessage(
  message: VideoRegionSelectedMessage | VideoRegionCanceledMessage,
  senderTab: chrome.tabs.Tab | undefined,
): Promise<boolean> {
  await ensureVideoRecordingStateReady();
  const selection = await getVideoRegionSelectionSession();
  if (
    !selection
    || senderTab?.id !== selection.tabId
    || senderTab.windowId !== selection.windowId
    || senderTab.incognito !== selection.incognito
    || message.attemptId !== selection.id
    || message.documentToken !== selection.documentToken
  ) {
    return false;
  }
  if (message.type === MessageType.VIDEO_REGION_CANCELED) {
    await cancelVideoRegionSelection(message.attemptId, message.documentToken);
    return true;
  }
  const request = registerVideoStartRequest(
    `region-completion:${message.attemptId}:${message.documentToken}`,
    "region-completion",
  );
  try {
    await request.feedbackInvalidation;
    await claimVideoStartRequest(request);
    const session = await completeVideoRegionSelection(
      message,
      request.controller.signal,
    );
    request.recordingId = session.id;
    throwIfVideoStartRequestCanceled(request);
    await releaseVideoStartClaim(request);
    throwIfVideoStartRequestCanceled(request);
    await finishVideoStartRequest(request);
    throwIfVideoStartRequestCanceled(request);
    await syncCurrentVideoActionBadge();
    throwIfVideoStartRequestCanceled(request);
    return true;
  } catch (error) {
    await releaseVideoStartClaim(request);
    await finishVideoStartRequest(request);
    if (request.canceledByControl) return false;
    await reportVideoStartError(
      error,
      t("videoRecordingNotStartedDetail"),
      request,
    );
    return false;
  }
}

async function handleStartCapture(
  context: CaptureContext,
  mode: CaptureMode,
  trigger: CaptureTrigger,
  pinnedDocumentToken: string | null,
): Promise<boolean> {
  await assertCaptureTargetActive(context, {
    documentToken: pinnedDocumentToken,
  });
  const support = getCaptureSupport(context.url);
  const availability = getCaptureModeAvailability(mode, support);

  // Visible Area never needs content script
  if (mode === CaptureMode.VisibleArea) {
    if (!availability.enabled) {
      throw new CaptureModeUnavailableError(mode);
    }

    await waitForCommandSettle(trigger, context, pinnedDocumentToken);
    await captureVisibleArea(
      context,
      {
        kind: "success",
        requestedMode: mode,
        resolvedMode: CaptureMode.VisibleArea,
        message: t("captureSuccessVisibleArea"),
      },
      pinnedDocumentToken,
    );
    return false;
  }

  if (!availability.enabled) {
    if (mode === CaptureMode.FullPage && support.visibleArea.enabled) {
      await waitForCommandSettle(
        trigger,
        context,
        pinnedDocumentToken,
      );
      await captureVisibleArea(
        context,
        {
          kind: "warning",
          requestedMode: mode,
          resolvedMode: CaptureMode.VisibleArea,
          message: t("captureFallbackVisibleArea"),
          detail:
            support.summary ||
            availability.reason ||
            t("captureSupportBrowserVisibleOnly"),
        },
        pinnedDocumentToken,
      );
      return false;
    }

    throw new CaptureModeUnavailableError(mode);
  }

  // Try to inject content script
  const contentScriptReady = pinnedDocumentToken
    ? await assertContentDocument(context.tabId, pinnedDocumentToken).then(
        () => ({
          status: "ready" as const,
          documentToken: pinnedDocumentToken,
        }),
      )
    : await ensureContentScript(
        context.tabId,
        trigger,
        getContentScriptFiles(),
      );

  if (!contentScriptReady) {
    if (mode === CaptureMode.FullPage) {
      log.warn("No content script, falling back to visible area capture");
      await waitForCommandSettle(
        trigger,
        context,
        pinnedDocumentToken,
      );
      await captureVisibleArea(
        context,
        {
          kind: "warning",
          requestedMode: mode,
          resolvedMode: CaptureMode.VisibleArea,
          message: t("captureFallbackVisibleArea"),
          detail: t("captureFallbackBlockedPageDetail"),
        },
        pinnedDocumentToken,
      );
      return false;
    }

    throw new CaptureModeUnavailableError(CaptureMode.Region);
  }

  if (trigger === "command") {
    await captureCoordinator.setPhase(
      context.attemptId,
      "capturing",
      contentScriptReady.documentToken,
    );
  }
  await waitForCommandSettle(
    trigger,
    context,
    contentScriptReady.documentToken,
  );

  if (mode === CaptureMode.FullPage) {
    await captureCoordinator.setPhase(
      context.attemptId,
      "capturing",
      contentScriptReady.documentToken,
    );
    await captureFullPage({
      context,
      documentToken: contentScriptReady.documentToken,
      trigger,
      getContentScriptFiles,
      captureVisibleArea: (feedback) =>
        captureVisibleArea(
          context,
          feedback,
          contentScriptReady.documentToken,
        ),
      openEditor: (dataUrl, captureMode) => openEditor(context, dataUrl, captureMode),
    });
  } else if (mode === CaptureMode.Region) {
    await captureCoordinator.setPhase(
      context.attemptId,
      "capturing",
      contentScriptReady.documentToken,
    );
    const regionSelectionStarted = await sendToTab<unknown>(context.tabId, {
      type: MessageType.START_REGION_SELECTION,
      attemptId: context.attemptId,
      documentToken: contentScriptReady.documentToken,
    });
    if (regionSelectionStarted !== true) {
      throw new Error("The page rejected region selection startup.");
    }
    await captureCoordinator.setPhase(
      context.attemptId,
      "selecting-region",
      contentScriptReady.documentToken,
    );
    return true;
  }

  return false;
}

// ── Visible Area ──
async function waitForCommandSettle(
  trigger: CaptureTrigger,
  context: CaptureContext,
  documentToken?: string | null,
): Promise<void> {
  if (trigger !== "command") return;

  await delay(120);
  await assertCaptureTargetActive(context, { documentToken });
}

async function captureVisibleArea(
  context: CaptureContext,
  feedback?: CaptureFeedbackInput,
  documentToken?: string | null,
): Promise<void> {
  await assertCaptureTargetActive(context, { documentToken });
  const dataUrl = await captureVisibleTabWithRetry(context.windowId);
  await assertCaptureTargetActive(context, { documentToken });
  await openEditor(context, dataUrl, CaptureMode.VisibleArea, feedback);
}

// ── Region Capture ──
async function handleRegionMessage(
  message: RegionSelectedMessage | RegionCanceledMessage,
  senderTab: chrome.tabs.Tab | undefined,
): Promise<boolean> {
  const source = getRegionAttemptSource(senderTab);
  if (!source) {
    log.warn("Ignoring region selection message without a valid sender tab");
    return false;
  }

  const terminalProof: PendingRegionTerminalProof = {
    attemptId: message.attemptId,
    documentToken: message.documentToken,
    source,
  };
  pendingRegionTerminalProofs.add(terminalProof);
  try {
    await ensureCaptureCoordinatorReady();
  } finally {
    pendingRegionTerminalProofs.delete(terminalProof);
  }

  if (message.type === MessageType.REGION_CANCELED) {
    return captureCoordinator.cancelRegionSelection(
      message.attemptId,
      message.documentToken,
      source,
    );
  }

  const claimedAttempt = await captureCoordinator.consumeRegionSelection(
    message.attemptId,
    message.documentToken,
    source,
  );
  if (!claimedAttempt) {
    log.warn("Ignoring stale or mismatched region selection message");
    return false;
  }

  try {
    await handleRegionCapture(claimedAttempt, message);
    await captureCoordinator
      .finish(claimedAttempt.context.attemptId)
      .catch((error) => {
        log.error("Could not release region capture attempt:", error);
      });
    return true;
  } catch (err) {
    log.error("Region capture failed:", err);
    await captureCoordinator.finish(message.attemptId).catch((error) => {
      log.error("Could not release failed region capture attempt:", error);
    });
    await setCaptureFeedback({
      kind: "error",
      requestedMode: CaptureMode.Region,
      resolvedMode: CaptureMode.Region,
      message: getCaptureErrorMessage(err),
      detail: t("captureEditorNotOpenedDetail"),
    }).catch(() => {});
    return false;
  }
}

async function handleRegionCapture(
  attempt: CaptureAttempt,
  message: RegionSelectedMessage,
): Promise<void> {
  const croppedDataUrl = await captureRegionFromVisibleTab(
    attempt.context,
    message,
    captureVisibleTabWithRetry,
    async (context) => {
      return assertCaptureTargetActive(context, {
        documentToken: message.documentToken,
      });
    },
  );
  const activeAttempt = captureCoordinator.getActive();
  if (
    !activeAttempt ||
    activeAttempt.context.attemptId !== attempt.context.attemptId ||
    activeAttempt.documentToken !== message.documentToken ||
    activeAttempt.phase !== "capturing-region"
  ) {
    throw new Error("Region capture attempt is no longer active.");
  }
  await openEditor(activeAttempt.context, croppedDataUrl, CaptureMode.Region);
}

// ══ Utilities ══

async function openEditor(
  context: CaptureContext,
  dataUrl?: string,
  mode?: CaptureMode,
  feedback?: CaptureFeedbackInput,
): Promise<void> {
  let editorUrl = getEditorUrl();
  let persistedFeedback = feedback;
  let captureId: string | undefined;

  if (dataUrl && mode) {
    const launchState = await prepareEditorLaunchState(dataUrl, mode, {
      title: context.title,
      url: context.url,
    });
    captureId = launchState.captureId;
    editorUrl = getEditorUrl(launchState.captureId, launchState.historyId);
    persistedFeedback = persistedFeedback ?? {
      kind: "success",
      requestedMode: mode,
      resolvedMode: mode,
      message: getSuccessMessage(mode),
    };
  }

  try {
    await chrome.tabs.create({ url: editorUrl });
  } catch (error) {
    if (captureId) {
      await clearCapturedImage(captureId).catch((cleanupError) => {
        log.warn("Could not clear failed editor handoff:", cleanupError);
      });
    }
    throw error;
  }
  if (persistedFeedback) {
    await setCaptureFeedback(persistedFeedback).catch(() => {});
  }
}

function getRegionAttemptSource(
  senderTab: chrome.tabs.Tab | undefined,
): RegionAttemptSource | null {
  if (
    typeof senderTab?.id !== "number" ||
    typeof senderTab.windowId !== "number" ||
    typeof senderTab.incognito !== "boolean"
  ) {
    return null;
  }

  return {
    incognito: senderTab.incognito,
    tabId: senderTab.id,
    windowId: senderTab.windowId,
  };
}

async function validateRehydratedRegionSelection(
  attempt: CaptureAttempt,
  epoch: CaptureCoordinatorRehydrateEpoch,
): Promise<boolean> {
  if (!isCurrentCaptureCoordinatorEpoch(epoch)) return false;
  const { context, documentToken } = attempt;
  if (!documentToken) {
    return false;
  }

  if (hasPendingRegionTerminalProof(attempt)) {
    return true;
  }

  try {
    const tab = await chrome.tabs.get(context.tabId);
    if (!isCurrentCaptureCoordinatorEpoch(epoch)) return false;
    if (
      tab.id !== context.tabId ||
      tab.windowId !== context.windowId ||
      tab.incognito !== context.incognito
    ) {
      return false;
    }

    const response = await sendToTab<unknown>(context.tabId, {
      type: MessageType.GET_REGION_SELECTION_STATE,
      attemptId: context.attemptId,
      documentToken,
    });
    if (!isCurrentCaptureCoordinatorEpoch(epoch)) return false;
    if (
      typeof response === "object" &&
      response !== null &&
      (response as { active?: unknown }).active === true
    ) {
      return true;
    }
  } catch {
    if (!isCurrentCaptureCoordinatorEpoch(epoch)) return false;
    // A matching terminal message may arrive while the selector probe is in flight.
  }

  return isCurrentCaptureCoordinatorEpoch(epoch)
    && hasPendingRegionTerminalProof(attempt);
}

function isCurrentCaptureCoordinatorEpoch(
  epoch: CaptureCoordinatorRehydrateEpoch,
): boolean {
  return !epoch.signal.aborted && epoch.isCurrent();
}

function hasPendingRegionTerminalProof(attempt: CaptureAttempt): boolean {
  const { context, documentToken } = attempt;
  if (
    attempt.mode !== CaptureMode.Region ||
    attempt.phase !== "selecting-region" ||
    !documentToken
  ) {
    return false;
  }

  for (const proof of pendingRegionTerminalProofs) {
    if (
      proof.attemptId === context.attemptId &&
      proof.documentToken === documentToken &&
      proof.source.tabId === context.tabId &&
      proof.source.windowId === context.windowId &&
      proof.source.incognito === context.incognito
    ) {
      return true;
    }
  }

  return false;
}

async function cleanupAbandonedCaptureAttempt(
  attempt: CaptureAttempt,
  epoch: CaptureCoordinatorRehydrateEpoch,
): Promise<void> {
  if (!isCurrentCaptureCoordinatorEpoch(epoch)) return;
  const { context, documentToken } = attempt;
  if (!documentToken) {
    return;
  }

  try {
    await assertContentDocument(context.tabId, documentToken);
    if (!isCurrentCaptureCoordinatorEpoch(epoch)) return;
  } catch (error) {
    const documentChanged = await hasAbandonedCaptureDocumentChanged(attempt);
    if (!isCurrentCaptureCoordinatorEpoch(epoch)) return;
    if (documentChanged) {
      return;
    }

    throw error;
  }

  const identity = {
    attemptId: context.attemptId,
    documentToken,
  };
  const cleanupMessages = [
    { type: MessageType.CANCEL_REGION_SELECTION, ...identity },
    { type: MessageType.REMOVE_COUNTDOWN, ...identity },
    { type: MessageType.RESTORE_FIXED_ELEMENTS, ...identity },
    { type: MessageType.RESTORE_SCROLL_POSITION, ...identity },
  ] as const;

  for (const message of cleanupMessages) {
    if (!isCurrentCaptureCoordinatorEpoch(epoch)) return;
    try {
      await sendToTab(context.tabId, message);
      if (!isCurrentCaptureCoordinatorEpoch(epoch)) return;
    } catch (error) {
      const documentChanged = await hasAbandonedCaptureDocumentChanged(attempt);
      if (!isCurrentCaptureCoordinatorEpoch(epoch)) return;
      if (documentChanged) {
        return;
      }

      throw error;
    }
  }
}

async function hasAbandonedCaptureDocumentChanged(
  attempt: CaptureAttempt,
): Promise<boolean> {
  const { context, documentToken } = attempt;
  if (!documentToken) {
    return true;
  }

  try {
    const response = await sendToTab<unknown>(context.tabId, {
      type: MessageType.PING,
    });
    if (
      typeof response === "object" &&
      response !== null &&
      (response as { status?: unknown }).status === "ready" &&
      typeof (response as { documentToken?: unknown }).documentToken ===
        "string"
    ) {
      return (
        (response as { documentToken: string }).documentToken !== documentToken
      );
    }
  } catch {
    // Fall through to the tab identity check.
  }

  try {
    const tab = await chrome.tabs.get(context.tabId);
    return (
      tab.id !== context.tabId ||
      tab.windowId !== context.windowId ||
      tab.incognito !== context.incognito
    );
  } catch (error) {
    return isMissingTabError(error);
  }

  // A URL-only change can happen within the pinned document. An invalid or
  // unavailable PING therefore cannot prove that its capture lease is gone.
  return false;
}

function isMissingTabError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const message = (error as { message?: unknown }).message;
  return (
    typeof message === "string" &&
    /^No tab with id: -?\d+\.?$/.test(message)
  );
}

async function runStartupMaintenance(): Promise<void> {
  const cleanupSteps = [
    {
      label: "captured-image sessions",
      run: cleanupExpiredCapturedImageSessions,
    },
    {
      label: "history storage",
      run: cleanupOrphanedHistoryStorage,
    },
    {
      label: "expired video recordings",
      run: cleanupExpiredVideoRecordings,
    },
    {
      label: "stale video region selection",
      run: async () => {
        await getVideoRegionSelectionSession();
      },
    },
  ];

  for (const cleanup of cleanupSteps) {
    try {
      await waitForStartupMaintenanceStep(cleanup.run());
    } catch (error) {
      log.warn(`Startup cleanup failed for ${cleanup.label}:`, error);
    }
  }
}

async function waitForStartupMaintenanceStep(step: Promise<void>): Promise<void> {
  await waitForServiceWorkerResult(
    step,
    STARTUP_MAINTENANCE_STEP_TIMEOUT_MS,
    "Startup maintenance timed out.",
  );
}

async function waitForServiceWorkerResult<T>(
  step: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  let timeout = 0;
  try {
    return await Promise.race([
      step,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          reject(new DOMException(timeoutMessage, "TimeoutError"));
        }, timeoutMs) as unknown as number;
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}
