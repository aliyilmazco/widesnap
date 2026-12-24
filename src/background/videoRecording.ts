import {
  clearVideoRecordingSessionIfMatches,
  clearVideoRecordingSessionIfMatchesBounded,
  clearVideoRegionSelectionSessionIfMatches,
  failVideoRecordingSessionDurably,
  getVideoRecordingSession,
  getVideoRegionSelectionSession,
  saveVideoRecordingSession,
  saveVideoRegionSelectionSession,
  setVideoRecordingStatusIfMatches,
  setVideoRecordingStatusIfMatchesBounded,
  type VideoRecordingSession,
  type VideoRegionSelectionSession,
} from "@/shared/videoSession";
import { VIDEO_MAX_DURATION_MS } from "@/shared/videoCapture";
import { getVideoRecording } from "@/shared/videoStorage";
import { withStorageLock } from "@/shared/storageLock";
import { ensureContentScript, sendToTab } from "./tabMessaging";
import {
  type OffscreenControlVideoMessage,
  type OffscreenVideoState,
  type OffscreenStartVideoMessage,
  MessageType,
  type VideoCaptureRegion,
  type VideoRecordingAction,
  type VideoRecordingActionResponse,
  type VideoRecordingOptions,
  type VideoRecordingStatus,
  type VideoRegionSelectedMessage,
} from "@/shared/types";

const OFFSCREEN_DOCUMENT_PATH = "src/offscreen/index.html";
const VIDEO_RESULT_PATH = "src/video-result/index.html";
const VIDEO_EDITOR_PATH = "src/video-editor/index.html";
const VIDEO_START_STORAGE_LOCK = "video-recording-start";
const VIDEO_CONTROL_STORAGE_LOCK = "video-recording-control";
export const VIDEO_START_BOOTSTRAP_TIMEOUT_MS = 15_000;
export const VIDEO_ABORT_ACK_TIMEOUT_MS = 2_000;
export const VIDEO_STATE_PROBE_TIMEOUT_MS = 2_000;
export const VIDEO_RECONCILE_STORAGE_TIMEOUT_MS = 2_000;
export const VIDEO_TERMINAL_HANDOFF_TIMEOUT_MS = 10_000;
const activeVideoBootstrapAborters = new Map<string, (reason: unknown) => void>();
interface TerminalVideoHandoff {
  readonly token: symbol;
  readonly promise: Promise<boolean>;
}
const terminalVideoHandoffs = new Map<string, TerminalVideoHandoff>();

export interface VideoRecordingReconcileOutcome {
  readonly activeStatus: VideoRecordingStatus | null;
  readonly clearedRecordingId?: string;
}

interface ExpectedVideoTab {
  tabId: number;
  windowId: number;
  url: string;
}

export async function startVideoRecording(
  options: VideoRecordingOptions,
  region?: VideoCaptureRegion,
  expectedTab?: ExpectedVideoTab,
  signal?: AbortSignal,
  requestId?: string,
): Promise<VideoRecordingSession> {
  return withVideoStartDeadline(
    signal,
    (boundedSignal, abortBootstrap) => withStorageLock(
      VIDEO_START_STORAGE_LOCK,
      () => startVideoRecordingLocked(
        options,
        region,
        expectedTab,
        boundedSignal,
        abortBootstrap,
        requestId,
      ),
    ),
  );
}

async function startVideoRecordingLocked(
  options: VideoRecordingOptions,
  region?: VideoCaptureRegion,
  expectedTab?: ExpectedVideoTab,
  signal?: AbortSignal,
  abortBootstrap?: (reason: unknown) => void,
  requestId?: string,
): Promise<VideoRecordingSession> {
  throwIfAborted(signal);
  if (await getVideoRecordingSession()) {
    throw new Error("A video recording is already active.");
  }
  throwIfAborted(signal);

  const [tab] = await waitForAbortable(
    chrome.tabs.query({ active: true, currentWindow: true }),
    signal,
  );
  if (
    typeof tab?.id !== "number"
    || typeof tab.windowId !== "number"
    || tab.incognito
    || !isRecordableUrl(tab.url)
  ) {
    throw new Error("Video recording is not available on this tab.");
  }
  if (
    expectedTab
    && (tab.id !== expectedTab.tabId || tab.windowId !== expectedTab.windowId || tab.url !== expectedTab.url)
  ) {
    throw new Error("The selected recording tab changed before recording could begin.");
  }

  const permissionGranted = await waitForAbortable(
    chrome.permissions.contains({ permissions: ["tabCapture", "offscreen"] }),
    signal,
  );
  if (!permissionGranted) {
    throw new Error("Video recording permission was not granted.");
  }

  const recordingId = `video-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const session: VideoRecordingSession = {
    id: recordingId,
    requestId,
    tabId: tab.id,
    windowId: tab.windowId,
    title: tab.title || "WideSnap recording",
    url: tab.url || "",
    options,
    startedAt: Date.now(),
    status: "starting",
    region,
  };
  const aborter = (reason: unknown) => abortBootstrap?.(reason);
  activeVideoBootstrapAborters.set(recordingId, aborter);
  let startupAcknowledged = false;
  let statusPromotionFailed = false;

  try {
    throwIfAborted(signal);
    const sessionSave = saveVideoRecordingSession(session);
    void sessionSave.then(
      () => {
        if (signal?.aborted) {
          void clearVideoRecordingSessionIfMatches(recordingId);
        }
      },
      () => undefined,
    );
    await waitForAbortable(sessionSave, signal);
    throwIfAborted(signal);
    const offscreenReady = ensureOffscreenDocument();
    await waitForAbortable(offscreenReady, signal);
    // tabCapture stream IDs are deliberately short-lived, so obtain one only
    // once the first-use offscreen-document startup work has finished.
    const streamId = await waitForAbortable(
      chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }),
      signal,
    );
    const message: OffscreenStartVideoMessage = {
      type: MessageType.OFFSCREEN_START_VIDEO,
      target: "offscreen",
      recordingId,
      streamId,
      options,
      title: session.title,
      url: session.url,
      region,
    };
    const startDelivery = chrome.runtime.sendMessage(message);
    void startDelivery.then(
      () => {
        if (signal?.aborted) void abortOffscreenRecordingBounded(recordingId);
      },
      () => undefined,
    );
    const response = await waitForAbortable(startDelivery, signal) as
      | VideoRecordingActionResponse
      | undefined;
    throwIfAborted(signal);
    if (response?.ok !== true) {
      throw new Error(response?.ok === false
        ? response.error || "The offscreen video recorder did not start."
        : "The offscreen video recorder did not acknowledge startup.");
    }
    startupAcknowledged = true;
    let ownedSession: VideoRecordingSession | null;
    try {
      ownedSession = await setVideoRecordingStatusIfMatches(
        recordingId,
        "recording",
        "starting",
      );
    } catch (error) {
      statusPromotionFailed = true;
      throw error;
    }
    throwIfAborted(signal);
    if (!ownedSession) {
      throw new Error("Video recording startup no longer owns the active session.");
    }
    return ownedSession;
  } catch (error) {
    let shouldCleanup = !startupAcknowledged;
    if (startupAcknowledged) {
      try {
        const current = await waitForResultWithin(
          getVideoRecordingSession(),
          VIDEO_ABORT_ACK_TIMEOUT_MS,
          "The video recording startup ownership check timed out.",
        );
        shouldCleanup = current?.id === recordingId && (
          current.status === "starting"
          || (
            current.status === "recording"
            && (signal?.aborted === true || statusPromotionFailed)
          )
        );
      } catch {
        // Once the recorder has acknowledged startup, an unknown persisted
        // state is not proof that this bootstrap still owns terminal media.
        shouldCleanup = false;
      }
    }
    if (shouldCleanup) {
      await abortOffscreenRecordingBounded(recordingId);
      await clearVideoRecordingSessionIfMatches(recordingId);
    }
    throw error;
  } finally {
    if (activeVideoBootstrapAborters.get(recordingId) === aborter) {
      activeVideoBootstrapAborters.delete(recordingId);
    }
  }
}

export async function startVideoRegionSelection(
  options: VideoRecordingOptions,
  contentScriptFiles: string[],
  signal?: AbortSignal,
  requestId?: string,
): Promise<VideoRegionSelectionSession> {
  return withVideoStartDeadline(
    signal,
    (boundedSignal) => withStorageLock(
      VIDEO_START_STORAGE_LOCK,
      () => startVideoRegionSelectionLocked(
        options,
        contentScriptFiles,
        boundedSignal,
        requestId,
      ),
    ),
  );
}

async function startVideoRegionSelectionLocked(
  options: VideoRecordingOptions,
  contentScriptFiles: string[],
  signal?: AbortSignal,
  requestId?: string,
): Promise<VideoRegionSelectionSession> {
  throwIfAborted(signal);
  if (await getVideoRecordingSession()) {
    throw new Error("A video recording is already active.");
  }
  if (await getVideoRegionSelectionSession()) {
    throw new Error("A video region selection is already active.");
  }

  throwIfAborted(signal);
  const [tab] = await waitForAbortable(
    chrome.tabs.query({ active: true, currentWindow: true }),
    signal,
  );
  if (
    typeof tab?.id !== "number"
    || typeof tab.windowId !== "number"
    || tab.incognito
    || !isRecordableUrl(tab.url)
  ) {
    throw new Error("Video recording is not available on this tab.");
  }
  const permissionGranted = await waitForAbortable(
    chrome.permissions.contains({ permissions: ["tabCapture", "offscreen"] }),
    signal,
  );
  if (!permissionGranted) {
    throw new Error("Video recording permission was not granted.");
  }

  const content = await waitForAbortable(
    ensureContentScript(tab.id, "manual", contentScriptFiles),
    signal,
  );
  if (!content) throw new Error("The page is not ready for video region selection.");

  const selection: VideoRegionSelectionSession = {
    id: `video-region-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    requestId,
    tabId: tab.id,
    windowId: tab.windowId,
    incognito: false,
    title: tab.title || "WideSnap recording",
    url: tab.url || "",
    documentToken: content.documentToken,
    options,
    createdAt: Date.now(),
  };
  throwIfAborted(signal);
  const selectionSave = saveVideoRegionSelectionSession(selection);
  void selectionSave.then(
    () => {
      if (signal?.aborted) {
        void clearVideoRegionSelectionSessionIfMatches({
          id: selection.id,
          documentToken: selection.documentToken,
        });
      }
    },
    () => undefined,
  );
  try {
    await waitForAbortable(selectionSave, signal);
  } catch (error) {
    await clearVideoRegionSelectionSessionIfMatches({
      id: selection.id,
      documentToken: selection.documentToken,
    });
    throw error;
  }
  try {
    throwIfAborted(signal);
    const startMessage = {
      type: MessageType.START_VIDEO_REGION_SELECTION,
      attemptId: selection.id,
      documentToken: selection.documentToken,
    } as const;
    const startDelivery = sendToTab<unknown>(tab.id, startMessage);
    void startDelivery.then(
      () => {
        if (signal?.aborted) void cancelVideoSelectorBounded(selection);
      },
      () => undefined,
    );
    const started = await waitForAbortable(startDelivery, signal);
    throwIfAborted(signal);
    if (started !== true) throw new Error("The page rejected video region selection startup.");
    return selection;
  } catch (error) {
    await cancelVideoSelectorBounded(selection);
    await clearVideoRegionSelectionSessionIfMatches({
      id: selection.id,
      documentToken: selection.documentToken,
    });
    throw error;
  }
}

export async function completeVideoRegionSelection(
  message: VideoRegionSelectedMessage,
  signal?: AbortSignal,
): Promise<VideoRecordingSession> {
  const selection = await getVideoRegionSelectionSession();
  if (
    !selection
    || selection.id !== message.attemptId
    || selection.documentToken !== message.documentToken
  ) {
    throw new Error("The selected video region is no longer active.");
  }
  let region: VideoCaptureRegion;
  try {
    region = normalizeVideoRegion(message);
  } catch (error) {
    // Terminal selector messages must never leave the screenshot lock active,
    // even if a malformed page payload is rejected.
    await clearVideoRegionSelectionSessionIfMatches({
      id: selection.id,
      documentToken: selection.documentToken,
    });
    throw error;
  }
  const consumed = await clearVideoRegionSelectionSessionIfMatches({
    id: selection.id,
    documentToken: selection.documentToken,
  });
  if (!consumed) {
    throw new Error("The selected video region is no longer active.");
  }
  return startVideoRecording(
    selection.options,
    region,
    selection,
    signal,
    selection.requestId,
  );
}

export async function cancelVideoRegionSelection(
  attemptId: string,
  documentToken: string,
): Promise<void> {
  await clearVideoRegionSelectionSessionIfMatches({ id: attemptId, documentToken });
}

export async function abandonVideoRegionSelectionForTab(tabId: number): Promise<void> {
  await clearVideoRegionSelectionSessionIfMatches({ tabId });
}

export async function controlVideoRecording(
  action: VideoRecordingAction,
  expectedRecordingId?: string,
  cancelStarting = false,
  onCancelStarting?: (recordingId: string) => void,
): Promise<VideoRecordingStatus | null> {
  return withStorageLock(
    VIDEO_CONTROL_STORAGE_LOCK,
    () => controlVideoRecordingLocked(
      action,
      expectedRecordingId,
      cancelStarting,
      onCancelStarting,
    ),
  );
}

async function controlVideoRecordingLocked(
  action: VideoRecordingAction,
  expectedRecordingId?: string,
  cancelStarting = false,
  onCancelStarting?: (recordingId: string) => void,
): Promise<VideoRecordingStatus | null> {
  const session = await getVideoRecordingSession();
  if (!session) {
    throw new Error("There is no active video recording.");
  }
  if (expectedRecordingId !== undefined && session.id !== expectedRecordingId) {
    throw new Error("The requested video recording is no longer active.");
  }
  if (action === "pause" && session.status !== "recording") {
    throw new Error("The active video recording cannot be paused.");
  }
  if (action === "resume" && session.status !== "paused") {
    throw new Error("The active video recording cannot be resumed.");
  }
  if (action === "stop" && session.status === "finalizing") return "finalizing";

  if (
    action === "stop"
    && (
      cancelStarting
      || session.status === "starting"
      || activeVideoBootstrapAborters.has(session.id)
    )
  ) {
    onCancelStarting?.(session.id);
    if (!(await cancelVideoRecordingStart(session.id))) {
      return (await getVideoRecordingSession())?.status ?? null;
    }
    return null;
  }

  const message: OffscreenControlVideoMessage = {
    type: "OFFSCREEN_CONTROL_VIDEO" as OffscreenControlVideoMessage["type"],
    target: "offscreen",
    recordingId: session.id,
    action,
  };
  const response = await waitForResultWithin(
    chrome.runtime.sendMessage(message),
    VIDEO_ABORT_ACK_TIMEOUT_MS,
    "The video recorder control timed out.",
  ) as
    | VideoRecordingActionResponse
    | undefined;
  if (response?.ok !== true) {
    throw new Error(response?.ok === false
      ? response.error || "The video recorder rejected the control."
      : "The offscreen video recorder did not acknowledge the control.");
  }
  if (action === "stop") {
    return (await updateVideoRecordingStatusLocked(session.id, "finalizing"))?.status ?? null;
  }
  const nextStatus = action === "pause" ? "paused" : "recording";
  return (await updateVideoRecordingStatusLocked(session.id, nextStatus))?.status
    ?? (await getVideoRecordingSession())?.status
    ?? null;
}

export async function cancelVideoRecordingStart(recordingId: string): Promise<boolean> {
  activeVideoBootstrapAborters.get(recordingId)?.(
    new DOMException("Video recording startup was canceled.", "AbortError"),
  );
  await settleWithin(chrome.runtime.sendMessage({
    type: MessageType.OFFSCREEN_ABORT_VIDEO,
    target: "offscreen",
    recordingId,
  }), VIDEO_ABORT_ACK_TIMEOUT_MS);
  if (!(await clearVideoRecordingSessionIfMatches(recordingId))) return false;
  return true;
}

export async function updateVideoRecordingStatus(
  recordingId: string,
  status: VideoRecordingStatus,
): Promise<VideoRecordingSession | null> {
  return withStorageLock(
    VIDEO_CONTROL_STORAGE_LOCK,
    () => updateVideoRecordingStatusLocked(recordingId, status),
  );
}

/**
 * Applies detached recorder events without letting an older recording/paused
 * notification undo a newer acknowledged control. Those two events are
 * advisory; the serialized control acknowledgement owns their transition.
 */
export async function mirrorVideoRecordingStatus(
  recordingId: string,
  status: VideoRecordingStatus,
): Promise<VideoRecordingSession | null> {
  return withStorageLock(VIDEO_CONTROL_STORAGE_LOCK, async () => {
    const current = await getVideoRecordingSession();
    if (!current || current.id !== recordingId) return null;
    if (current.status === status) return current;
    if (current.status === "starting" && status === "recording") {
      if (activeVideoBootstrapAborters.has(recordingId)) return current;
      return setVideoRecordingStatusIfMatches(recordingId, status);
    }
    if (status !== "finalizing") return current;
    return setVideoRecordingStatusIfMatches(recordingId, status);
  });
}

async function updateVideoRecordingStatusLocked(
  recordingId: string,
  status: VideoRecordingStatus,
): Promise<VideoRecordingSession | null> {
  const current = await getVideoRecordingSession();
  if (!current || current.id !== recordingId) return null;
  if (current.status === "finalizing" && status !== "finalizing") return current;
  return setVideoRecordingStatusIfMatches(recordingId, status);
}

export async function completeVideoRecording(recordingId: string): Promise<boolean> {
  let handoff = terminalVideoHandoffs.get(recordingId);
  if (!handoff) {
    const token = Symbol(recordingId);
    const attempt = completeVideoRecordingHandoff(
      recordingId,
      () => terminalVideoHandoffs.get(recordingId)?.token === token,
    );
    const trackedAttempt = attempt.finally(() => {
      if (terminalVideoHandoffs.get(recordingId)?.token === token) {
        terminalVideoHandoffs.delete(recordingId);
      }
    });
    const entry: TerminalVideoHandoff = { token, promise: trackedAttempt };
    terminalVideoHandoffs.set(recordingId, entry);
    handoff = entry;
  }
  try {
    return await waitForResultWithin(
      handoff.promise,
      VIDEO_TERMINAL_HANDOFF_TIMEOUT_MS,
      "The finalized video result handoff timed out.",
    );
  } catch (error) {
    if (
      error instanceof DOMException
      && error.name === "TimeoutError"
      && terminalVideoHandoffs.get(recordingId) === handoff
    ) {
      terminalVideoHandoffs.delete(recordingId);
    }
    throw error;
  }
}

async function completeVideoRecordingHandoff(
  recordingId: string,
  ownsAttempt: () => boolean,
): Promise<boolean> {
  const session = await getVideoRecordingSession();
  if (!ownsAttempt()) return false;
  if (!session || session.id !== recordingId) return false;
  const result = await getVideoRecording(recordingId);
  if (!ownsAttempt()) return false;
  if (!result) {
    throw new Error("The video recording could not be finalized.");
  }
  const currentSession = await getVideoRecordingSession();
  if (!ownsAttempt()) return false;
  if (!currentSession || currentSession.id !== recordingId) return false;
  if (!(await clearVideoRecordingSessionIfMatches(recordingId))) return false;
  if (!ownsAttempt()) return true;
  launchVideoEditorTabBestEffort(recordingId);
  return true;
}

function launchVideoEditorTabBestEffort(recordingId: string): void {
  try {
    void chrome.tabs.create({ url: getVideoEditorUrl(recordingId) }).catch(() => {});
  } catch {
    // The verified recording remains available in Recent Videos.
  }
}

export async function failVideoRecording(recordingId: string): Promise<boolean> {
  terminalVideoHandoffs.delete(recordingId);
  return failVideoRecordingSessionDurably(recordingId);
}

export async function reconcileVideoRecordingState(): Promise<VideoRecordingReconcileOutcome> {
  const session = await waitForResultWithin(
    getVideoRecordingSession(),
    VIDEO_RECONCILE_STORAGE_TIMEOUT_MS,
    "The persisted video recording session read timed out.",
  );
  if (!(await hasOffscreenDocument(VIDEO_STATE_PROBE_TIMEOUT_MS))) {
    const result = session ? await readRecoveryResult(session) : null;
    if (session && result) {
      await completeVideoRecording(session.id);
    } else if (session?.status === "finalizing") {
      throw terminalRecoveryError(session.id);
    } else if (session) {
      const cleared = await clearVideoRecordingSessionIfMatchesBounded(
        session.id,
        VIDEO_RECONCILE_STORAGE_TIMEOUT_MS,
      );
      return cleared
        ? { activeStatus: null, clearedRecordingId: session.id }
        : { activeStatus: session.status };
    }
    return { activeStatus: null };
  }

  const stateResponse: unknown = await waitForResultWithin(
    chrome.runtime.sendMessage({
      type: MessageType.OFFSCREEN_GET_VIDEO_STATE,
      target: "offscreen",
    }),
    VIDEO_STATE_PROBE_TIMEOUT_MS,
    "The offscreen video recorder state probe timed out.",
  );
  if (stateResponse !== null && !isOffscreenVideoState(stateResponse)) {
    throw new Error("The offscreen video recorder returned an invalid state.");
  }
  const offscreenState = stateResponse;

  if (
    session
    && offscreenState
    && offscreenState.recordingId === session.id
  ) {
    if (
      session.status === "starting"
      && offscreenState.status === "recording"
      && activeVideoBootstrapAborters.has(session.id)
    ) {
      return { activeStatus: "starting" };
    }
    if (session.status !== offscreenState.status) {
      await setVideoRecordingStatusIfMatchesBounded(
        session.id,
        offscreenState.status,
        VIDEO_RECONCILE_STORAGE_TIMEOUT_MS,
      );
    }
    return { activeStatus: offscreenState.status };
  }

  if (
    session?.status === "finalizing"
    && offscreenState
    && offscreenState.recordingId !== session.id
  ) {
    await settleWithin(chrome.runtime.sendMessage({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: offscreenState.recordingId,
    }), VIDEO_ABORT_ACK_TIMEOUT_MS);
    const result = await readRecoveryResult(session);
    if (!result) throw terminalRecoveryError(session.id);
    await completeVideoRecording(session.id);
    return { activeStatus: null };
  }

  // The offscreen recorder can finish and persist its result immediately
  // before a worker restart. Recover that terminal handoff instead of
  // clearing the session and leaving the completed WebM inaccessible.
  if (session && !offscreenState) {
    const result = await readRecoveryResult(session);
    if (result) {
      await completeVideoRecording(session.id);
      return { activeStatus: null };
    }
    if (session.status === "finalizing") throw terminalRecoveryError(session.id);
  }

  if (offscreenState) {
    await settleWithin(chrome.runtime.sendMessage({
      type: MessageType.OFFSCREEN_ABORT_VIDEO,
      target: "offscreen",
      recordingId: offscreenState.recordingId,
    }), VIDEO_ABORT_ACK_TIMEOUT_MS);
  }
  const clearedRecordingId = session && await clearVideoRecordingSessionIfMatchesBounded(
    session.id,
    VIDEO_RECONCILE_STORAGE_TIMEOUT_MS,
  )
    ? session.id
    : undefined;
  return clearedRecordingId
    ? { activeStatus: null, clearedRecordingId }
    : { activeStatus: session?.status ?? null };
}

async function readRecoveryResult(
  session: VideoRecordingSession,
): Promise<Awaited<ReturnType<typeof getVideoRecording>>> {
  try {
    return await waitForResultWithin(
      getVideoRecording(session.id),
      VIDEO_RECONCILE_STORAGE_TIMEOUT_MS,
      "The finalized video recovery read timed out.",
    );
  } catch (error) {
    if (session.status !== "finalizing") throw error;
    throw terminalRecoveryError(session.id, error);
  }
}

function terminalRecoveryError(recordingId: string, cause?: unknown): Error {
  const error = new Error(
    "The finalized video result is not available yet; the recording session was retained.",
    cause === undefined ? undefined : { cause },
  );
  error.name = "VideoRecordingTerminalRecoveryError";
  Object.assign(error, { recordingId });
  return error;
}

export function getVideoResultUrl(recordingId: string): string {
  const url = new URL(chrome.runtime.getURL(VIDEO_RESULT_PATH));
  url.searchParams.set("recordingId", recordingId);
  return url.toString();
}

export function getVideoEditorUrl(recordingId: string): string {
  const url = new URL(chrome.runtime.getURL(VIDEO_EDITOR_PATH));
  url.searchParams.set("recordingId", recordingId);
  return url.toString();
}

export function isVideoRecordingExpired(startedAt: number, now = Date.now()): boolean {
  return now - startedAt >= VIDEO_MAX_DURATION_MS;
}

async function ensureOffscreenDocument(): Promise<void> {
  const documentUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [documentUrl],
  });
  if (contexts.length > 0) return;

  await chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    reasons: ["USER_MEDIA"],
    justification: "Record a user-selected active tab locally as a WebM video.",
  });
}

async function hasOffscreenDocument(timeoutMs?: number): Promise<boolean> {
  const documentUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);
  const contextsRequest = chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [documentUrl],
  });
  const contexts = timeoutMs === undefined
    ? await contextsRequest
    : await waitForResultWithin(
        contextsRequest,
        timeoutMs,
        "The offscreen video recorder context probe timed out.",
      );
  return contexts.length > 0;
}

function isRecordableUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /^(https?|file):/i.test(url);
}

function isOffscreenVideoState(value: unknown): value is OffscreenVideoState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<OffscreenVideoState>;
  return typeof candidate.recordingId === "string"
    && ["starting", "recording", "paused", "finalizing"].includes(candidate.status ?? "");
}

function normalizeVideoRegion(message: VideoRegionSelectedMessage): VideoCaptureRegion {
  const { region, viewport } = message;
  const values = [region.x, region.y, region.width, region.height, viewport.width, viewport.height];
  if (
    values.some((value) => !Number.isFinite(value))
    || region.x < 0
    || region.y < 0
    || region.width <= 0
    || region.height <= 0
    || viewport.width <= 0
    || viewport.height <= 0
    || region.x + region.width > viewport.width
    || region.y + region.height > viewport.height
  ) {
    throw new Error("The selected video region is outside the viewport.");
  }
  return {
    x: region.x / viewport.width,
    y: region.y / viewport.height,
    width: region.width / viewport.width,
    height: region.height / viewport.height,
  };
}

async function withVideoStartDeadline<T>(
  externalSignal: AbortSignal | undefined,
  task: (
    signal: AbortSignal,
    abort: (reason: unknown) => void,
  ) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const forwardAbort = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener("abort", forwardAbort, { once: true });
  if (externalSignal?.aborted) forwardAbort();
  const timeout = setTimeout(() => {
    if (!controller.signal.aborted) {
      controller.abort(new DOMException(
        "Video recording startup timed out.",
        "TimeoutError",
      ));
    }
  }, VIDEO_START_BOOTSTRAP_TIMEOUT_MS);

  try {
    return await task(controller.signal, (reason) => {
      if (!controller.signal.aborted) controller.abort(reason);
    });
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener("abort", forwardAbort);
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason;
}

function waitForAbortable<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    void promise.catch(() => {});
    return Promise.reject(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    void promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
  });
}

async function settleWithin(
  promise: Promise<unknown>,
  timeoutMs: number,
): Promise<void> {
  let timeout = 0;
  await Promise.race([
    promise.catch(() => {}),
    new Promise<void>((resolve) => {
      timeout = setTimeout(resolve, timeoutMs) as unknown as number;
    }),
  ]);
  clearTimeout(timeout);
}

async function waitForResultWithin<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  let timeout = 0;
  try {
    return await Promise.race([
      promise,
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

async function abortOffscreenRecordingBounded(recordingId: string): Promise<void> {
  await settleWithin(chrome.runtime.sendMessage({
    type: MessageType.OFFSCREEN_ABORT_VIDEO,
    target: "offscreen",
    recordingId,
  }), VIDEO_ABORT_ACK_TIMEOUT_MS);
}

async function cancelVideoSelectorBounded(
  selection: VideoRegionSelectionSession,
): Promise<void> {
  await settleWithin(sendToTab(selection.tabId, {
    type: MessageType.CANCEL_REGION_SELECTION,
    attemptId: selection.id,
    documentToken: selection.documentToken,
  }), VIDEO_ABORT_ACK_TIMEOUT_MS);
}
