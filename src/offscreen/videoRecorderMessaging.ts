import {
  MessageType,
  type OffscreenAbortVideoMessage,
  type OffscreenControlVideoMessage,
  type OffscreenGetVideoStateMessage,
  type OffscreenStartVideoMessage,
  type OffscreenVideoEventMessage,
  type VideoRecordingActionResponse,
} from "@/shared/types";
import type { VideoRecorderController } from "./videoRecorderController";

type OffscreenMessage =
  | OffscreenAbortVideoMessage
  | OffscreenControlVideoMessage
  | OffscreenGetVideoStateMessage
  | OffscreenStartVideoMessage;

type SendResponse = (response?: unknown) => void;

export async function publishOffscreenVideoEvent(
  message: OffscreenVideoEventMessage,
): Promise<void> {
  const response: unknown = await chrome.runtime.sendMessage(message);
  if (isVideoRecordingActionResponse(response) && response.ok === true) return;
  if (isVideoRecordingActionResponse(response) && response.ok === false) {
    throw new Error(
      response.error || "The background service worker rejected the video event.",
    );
  }
  throw new Error("The background service worker did not acknowledge the video event.");
}

export function handleOffscreenVideoMessage(
  controller: VideoRecorderController,
  message: unknown,
  sendResponse?: SendResponse,
): boolean {
  if (!isTargetedOffscreenMessage(message)) return false;

  if (message.type === MessageType.OFFSCREEN_GET_VIDEO_STATE) {
    sendResponse?.(controller.getState());
    return false;
  }
  if (message.type === MessageType.OFFSCREEN_START_VIDEO) {
    void respondToAction(controller.start(message), sendResponse);
    return true;
  }
  if (message.type === MessageType.OFFSCREEN_ABORT_VIDEO) {
    void respondToAction(controller.abort(message), sendResponse);
    return true;
  }

  void controller.control(message).then(
    () => sendResponse?.({ ok: true } satisfies VideoRecordingActionResponse),
    (error) => {
      sendResponse?.({
        ok: false,
        error: getErrorMessage(error),
      } satisfies VideoRecordingActionResponse);
    },
  );
  return true;
}

async function respondToAction(
  action: Promise<void>,
  sendResponse?: SendResponse,
): Promise<void> {
  try {
    await action;
    sendResponse?.({ ok: true } satisfies VideoRecordingActionResponse);
  } catch (error) {
    sendResponse?.({
      ok: false,
      error: getErrorMessage(error),
    } satisfies VideoRecordingActionResponse);
  }
}

function isTargetedOffscreenMessage(message: unknown): message is OffscreenMessage {
  return (
    typeof message === "object"
    && message !== null
    && (message as { target?: unknown }).target === "offscreen"
    && [
      MessageType.OFFSCREEN_START_VIDEO,
      MessageType.OFFSCREEN_CONTROL_VIDEO,
      MessageType.OFFSCREEN_GET_VIDEO_STATE,
      MessageType.OFFSCREEN_ABORT_VIDEO,
    ].includes((message as { type?: MessageType }).type as MessageType)
  );
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isVideoRecordingActionResponse(
  response: unknown,
): response is VideoRecordingActionResponse {
  if (!response || typeof response !== "object") return false;
  const candidate = response as Partial<VideoRecordingActionResponse>;
  return typeof candidate.ok === "boolean"
    && (candidate.error === undefined || typeof candidate.error === "string");
}
