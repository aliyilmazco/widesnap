import {
  CaptureMode,
  MessageType,
  type FixedTopOverlayHeightResponse,
} from "@/shared/types";
import type { CaptureFeedbackInput } from "@/shared/captureFeedback";
import { DEFAULT_SETTINGS, getSettings } from "@/shared/storage";
import { log } from "@/shared/debug";
import { t } from "@/shared/i18n";
import { stitchCaptures } from "./stitching";
import {
  ContentDocumentChangedError,
  delay,
  getPageInfoWithRetry,
  sendToTab,
  type CaptureTrigger,
} from "./tabMessaging";
import { captureVisibleTabWithRetry } from "./visibleTabCapture";
import {
  assertCaptureTargetActive,
  CaptureTargetChangedError,
  type CaptureContext,
} from "./captureContext";
import {
  MAX_CAPTURE_STEPS,
  isCaptureStepBudgetExceeded,
  wouldExceedCaptureDataBudget,
} from "./captureBudget";
import { validateCaptureCoverage } from "./captureCoverage";

interface FullPageCaptureOptions {
  context: CaptureContext;
  documentToken: string;
  trigger: CaptureTrigger;
  getContentScriptFiles: () => string[];
  captureVisibleArea: (feedback?: CaptureFeedbackInput) => Promise<void>;
  openEditor: (dataUrl: string, mode: CaptureMode) => Promise<void>;
}

// ── Full Page (Scroll & Stitch) ──
export async function captureFullPage({
  context,
  documentToken: initialDocumentToken,
  trigger,
  getContentScriptFiles,
  captureVisibleArea,
  openEditor,
}: FullPageCaptureOptions): Promise<void> {
  const { tabId } = context;
  const { scrollDelay } = await getSettings().catch(() => DEFAULT_SETTINGS);
  const pageInfoResult = await getPageInfoWithRetry(
    tabId,
    trigger,
    getContentScriptFiles(),
    context.attemptId,
    initialDocumentToken,
  );
  if (!pageInfoResult) {
    log.warn("Can't get page info, falling back to visible area");
    await captureVisibleArea({
      kind: "warning",
      requestedMode: CaptureMode.FullPage,
      resolvedMode: CaptureMode.VisibleArea,
      message: t("captureFallbackVisibleArea"),
      detail: t("captureFallbackNoScrollMetadataDetail"),
    });
    return;
  }
  const { documentToken, pageInfo } = pageInfoResult;
  const identity = {
    attemptId: context.attemptId,
    documentToken,
  };

  log.log("Page info:", JSON.stringify(pageInfo));

  const { scrollHeight, clientHeight, usesInnerScroll } = pageInfo;
  const scrollableAmount = scrollHeight - clientHeight;

  log.log(`scrollH=${scrollHeight}, clientH=${clientHeight}, scrollable=${scrollableAmount}, inner=${usesInnerScroll}`);

  if (scrollableAmount <= 5) {
    log.log("No scrollable content, capturing visible area");
    await captureVisibleArea({
      kind: "success",
      requestedMode: CaptureMode.FullPage,
      resolvedMode: CaptureMode.VisibleArea,
      message: t("captureSuccessVisibleArea"),
      detail: t("captureVisibleNoExtraContentDetail"),
    });
    return;
  }

  if (isCaptureStepBudgetExceeded(scrollHeight, clientHeight)) {
    failFullPageCapture("Full page capture exceeds the scroll-step budget");
  }

  const captures: string[] = [];
  const actualOffsets: number[] = [];
  let captureDataUrlChars = 0;
  let captureDataBudgetExceeded = false;
  let lastActualY = -1;
  let latestMaxScrollY = scrollableAmount;

  const scrollSaved = await sendToTab<boolean>(tabId, {
    type: MessageType.SAVE_SCROLL_POSITION,
    ...identity,
  }).catch(() => false);
  if (scrollSaved !== true) {
    failFullPageCapture("Content script rejected the full-page capture lease");
  }

  let settledPageInfo: typeof pageInfo | undefined;
  let pristineCapture: string | undefined;

  try {
    // Pristine frame (fixed elements still visible) taken from y=0 so the
    // stitcher can overlay the navbar/sidebar pixels that HIDE_FIXED_ELEMENTS
    // is about to clobber. Needed for both inner-scroll and document-scroll.
    // Larger settle wait for pristine only — JS-animated navbars commonly run
    // 200–400ms CSS transitions after the scroll class toggles back off.
    const initialScroll = await scrollAndSettle(
      tabId,
      0,
      identity,
      Math.max(500, scrollDelay),
    );
    if (Math.abs(initialScroll.actualY) > 0.5) {
      failFullPageCapture("Content script could not settle at the top of the page");
    }
    const settledFixedTopOverlayHeight =
      await getSettledFixedTopOverlayHeight(
        tabId,
        identity,
        pageInfo.fixedTopOverlayHeight,
      );
    settledPageInfo = {
      ...pageInfo,
      fixedTopOverlayHeight: settledFixedTopOverlayHeight,
    };

    try {
      await verifyCaptureTarget(context, documentToken);
      const capturedPristine = await captureVisibleTabWithRetry(context.windowId);
      await verifyCaptureTarget(context, documentToken);
      if (wouldExceedCaptureDataBudget(captureDataUrlChars, capturedPristine)) {
        captureDataBudgetExceeded = true;
        log.warn("Pristine capture exceeds the encoded-data budget");
      } else {
        pristineCapture = capturedPristine;
        captureDataUrlChars += capturedPristine.length;
      }
    } catch (error) {
      if (
        error instanceof CaptureTargetChangedError ||
        error instanceof ContentDocumentChangedError
      ) {
        throw error;
      }
      log.warn("Pristine capture failed, continuing without fixed-element overlay:", error);
    }

    const fixedElementsHidden = await sendToTab<boolean>(tabId, {
      type: MessageType.HIDE_FIXED_ELEMENTS,
      ...identity,
    });
    if (fixedElementsHidden !== true) {
      failFullPageCapture("Content script rejected fixed-element preparation");
    }

    let targetY = 0;
    for (let step = 0; step < MAX_CAPTURE_STEPS && !captureDataBudgetExceeded; step++) {
      log.log(`Step ${step + 1}/${MAX_CAPTURE_STEPS}: scroll to y=${targetY}`);

      try {
        const response = await scrollAndSettle(
          tabId,
          targetY,
          identity,
          Math.max(300, scrollDelay),
        );
        latestMaxScrollY = Math.max(latestMaxScrollY, response.maxScrollY);
        if (captures.length > 0 && response.actualY <= lastActualY + 1) {
          log.log(`Scroll target stalled at y=${response.actualY}; stopping before duplicate capture`);
          break;
        }
        lastActualY = response.actualY;
        actualOffsets.push(response.actualY);
      } catch {
        log.warn(`Scroll failed at step ${step}, using captures so far`);
        break;
      }

      let capturedUrl: string | undefined;
      try {
        await verifyCaptureTarget(context, documentToken);
        capturedUrl = await captureVisibleTabWithRetry(context.windowId);
        await verifyCaptureTarget(context, documentToken);
      } catch (captureErr) {
        log.warn(`Capture failed at step ${step + 1}`, captureErr);
        if (
          captures.length > 0 ||
          captureErr instanceof CaptureTargetChangedError ||
          captureErr instanceof ContentDocumentChangedError
        ) {
          throw captureErr;
        }
        break;
      }
      if (!capturedUrl) break;
      if (wouldExceedCaptureDataBudget(captureDataUrlChars, capturedUrl)) {
        captureDataBudgetExceeded = true;
        log.warn("Full page capture exceeded the encoded-data budget");
        break;
      }
      captureDataUrlChars += capturedUrl.length;
      captures.push(capturedUrl);
      log.log(`Step ${step + 1}/${MAX_CAPTURE_STEPS}: captured`);

      if (lastActualY >= latestMaxScrollY - 0.5) {
        break;
      }
      targetY = Math.min(lastActualY + clientHeight, latestMaxScrollY);
    }
  } finally {
    await sendToTab(tabId, {
      type: MessageType.RESTORE_FIXED_ELEMENTS,
      ...identity,
    }).catch(() => {});
    await sendToTab(tabId, {
      type: MessageType.RESTORE_SCROLL_POSITION,
      ...identity,
    }).catch(() => {});
  }

  const coverage = validateCaptureCoverage({
    actualOffsets,
    clientHeight,
    maxScrollY: latestMaxScrollY,
  });
  if (
    captureDataBudgetExceeded ||
    captures.length < 2 ||
    !coverage.complete
  ) {
    log.warn("Full page coverage is incomplete; refusing to substitute the visible area");
    captures.length = 0;
    throw new Error();
  }

  log.log(`Stitching ${captures.length} captures`);
  const stitchedDataUrl = await stitchCaptures(
    captures,
    {
      ...(settledPageInfo ?? pageInfo),
      scrollHeight: coverage.effectiveScrollHeight,
    },
    actualOffsets,
    pristineCapture,
  );
  await openEditor(stitchedDataUrl, CaptureMode.FullPage);
}

async function verifyCaptureTarget(
  context: CaptureContext,
  documentToken: string,
): Promise<void> {
  await assertCaptureTargetActive(context, { documentToken });
}

interface ScrollResponse {
  scrolled: boolean;
  actualY: number;
  maxScrollY: number;
}

async function scrollAndSettle(
  tabId: number,
  targetY: number,
  identity: { attemptId: string; documentToken: string },
  settleDelay: number,
): Promise<ScrollResponse> {
  await requestScroll(tabId, targetY, identity);
  await delay(settleDelay);
  return requestScroll(tabId, targetY, identity);
}

async function requestScroll(
  tabId: number,
  targetY: number,
  identity: { attemptId: string; documentToken: string },
): Promise<ScrollResponse> {
  const response = await sendToTab<ScrollResponse>(tabId, {
    type: MessageType.SCROLL_TO,
    y: targetY,
    ...identity,
  });
  if (
    response.scrolled !== true ||
    !Number.isFinite(response.actualY) ||
    !Number.isFinite(response.maxScrollY)
  ) {
    throw new Error("Content script rejected the scroll step.");
  }
  return response;
}

function failFullPageCapture(reason: string): never {
  log.warn(reason);
  throw new Error();
}

async function getSettledFixedTopOverlayHeight(
  tabId: number,
  identity: { attemptId: string; documentToken: string },
  fallback: number | undefined,
): Promise<number | undefined> {
  try {
    const response = await sendToTab<FixedTopOverlayHeightResponse>(tabId, {
      type: MessageType.GET_FIXED_TOP_OVERLAY_HEIGHT,
      ...identity,
    });
    if (
      Number.isFinite(response.fixedTopOverlayHeight) &&
      response.fixedTopOverlayHeight >= 0
    ) {
      return response.fixedTopOverlayHeight;
    }
    log.warn("Content script returned an invalid fixed top overlay height");
  } catch (error) {
    log.warn("Could not remeasure the fixed top overlay; using page info", error);
  }
  return fallback;
}
