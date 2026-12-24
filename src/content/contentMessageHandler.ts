import {
  type CaptureAttemptIdentity,
  MessageType,
  type ContentScriptMessage,
  type PageInfo,
} from "@/shared/types";
import { log } from "@/shared/debug";
import type { RegionSelectionPurpose } from "./region-selector";

interface FixedElementsController {
  hideFixedElements: (attemptId: string) => boolean;
  restoreFixedElements: (attemptId: string) => boolean;
}

interface CaptureLease {
  restore: (attemptId: string) => boolean;
  save: (attemptId: string) => boolean;
  touch: (attemptId: string) => boolean;
}

interface CreateContentMessageHandlerOptions {
  cancelRegionSelector: (identity: CaptureAttemptIdentity) => boolean;
  captureLease: CaptureLease;
  documentToken: string;
  fixedElements: FixedElementsController;
  getFixedTopOverlayHeight: () => number;
  getScrollInfo: () => PageInfo;
  isRegionSelectorActive: (identity: CaptureAttemptIdentity) => boolean;
  resetScrollTargetCache: () => void;
  scrollTo: (y: number) => { actualY: number; maxScrollY: number };
  removeCountdown: () => void;
  startCountdown: (seconds: number) => void;
  startRegionSelector: (identity: CaptureAttemptIdentity, purpose?: RegionSelectionPurpose) => void;
}

export function createContentMessageHandler({
  cancelRegionSelector,
  captureLease,
  documentToken,
  fixedElements,
  getFixedTopOverlayHeight,
  getScrollInfo,
  isRegionSelectorActive,
  resetScrollTargetCache,
  scrollTo,
  removeCountdown,
  startCountdown,
  startRegionSelector,
}: CreateContentMessageHandlerOptions) {
  return (message: ContentScriptMessage, _sender: unknown, sendResponse: (response?: unknown) => void) => {
    if (message.type === MessageType.PING) {
      sendResponse({ status: "ready", documentToken });
      return false;
    }

    if (!hasMatchingIdentity(message, documentToken)) {
      sendResponse({ accepted: false });
      return false;
    }

    switch (message.type) {
      case MessageType.GET_PAGE_INFO: {
        resetScrollTargetCache();
        const info = getScrollInfo();
        log.log("Page info:", JSON.stringify(info));
        sendResponse(info);
        break;
      }

      case MessageType.GET_FIXED_TOP_OVERLAY_HEIGHT: {
        // Re-arm the lease: measuring a DOM-heavy page can take seconds, and the
        // pristine capture follows before the next touch. Without this the lease
        // can expire mid-capture and fail the whole full-page run.
        captureLease.touch(message.attemptId);
        sendResponse({
          fixedTopOverlayHeight: getFixedTopOverlayHeight(),
        });
        break;
      }

      case MessageType.SAVE_SCROLL_POSITION: {
        sendResponse(captureLease.save(message.attemptId) || { accepted: false });
        break;
      }

      case MessageType.RESTORE_SCROLL_POSITION: {
        sendResponse(captureLease.restore(message.attemptId) || { accepted: false });
        break;
      }

      case MessageType.SCROLL_TO: {
        if (!captureLease.touch(message.attemptId)) {
          sendResponse({ accepted: false });
          break;
        }
        const { actualY, maxScrollY } = scrollTo(message.y);
        log.log(`Scroll to ${message.y}, actual: ${actualY}, max: ${maxScrollY}`);
        sendResponse({ scrolled: true, actualY, maxScrollY });
        break;
      }

      case MessageType.HIDE_FIXED_ELEMENTS: {
        const accepted =
          captureLease.touch(message.attemptId) &&
          fixedElements.hideFixedElements(message.attemptId);
        sendResponse(accepted || { accepted: false });
        break;
      }

      case MessageType.RESTORE_FIXED_ELEMENTS: {
        const accepted =
          captureLease.touch(message.attemptId) &&
          fixedElements.restoreFixedElements(message.attemptId);
        sendResponse(accepted || { accepted: false });
        break;
      }

      case MessageType.START_REGION_SELECTION:
        startRegionSelector({
          attemptId: message.attemptId,
          documentToken: message.documentToken,
        });
        sendResponse(true);
        break;

      case MessageType.START_VIDEO_REGION_SELECTION:
        startRegionSelector({
          attemptId: message.attemptId,
          documentToken: message.documentToken,
        }, "video");
        sendResponse(true);
        break;

      case MessageType.GET_REGION_SELECTION_STATE:
        sendResponse({
          active: isRegionSelectorActive({
            attemptId: message.attemptId,
            documentToken: message.documentToken,
          }),
        });
        break;

      case MessageType.CANCEL_REGION_SELECTION:
        sendResponse(
          cancelRegionSelector({
            attemptId: message.attemptId,
            documentToken: message.documentToken,
          }) || { accepted: false },
        );
        break;

      case MessageType.START_COUNTDOWN:
        startCountdown(message.seconds);
        sendResponse(true);
        break;

      case MessageType.REMOVE_COUNTDOWN:
        removeCountdown();
        sendResponse(true);
        break;

      default:
        sendResponse(null);
        break;
    }

    return false;
  };
}

function hasMatchingIdentity(
  message: ContentScriptMessage,
  documentToken: string,
): message is Exclude<ContentScriptMessage, { type: MessageType.PING }> {
  return (
    "attemptId" in message &&
    typeof message.attemptId === "string" &&
    message.attemptId.length > 0 &&
    "documentToken" in message &&
    message.documentToken === documentToken
  );
}
