import {
  type ContentScriptMessage,
  type ContentScriptReady,
  MessageType,
} from "@/shared/types";
import {
  assertCaptureTargetActive,
  type CaptureContext,
} from "./captureContext";
import type { CaptureTrigger } from "./tabMessaging";

interface CaptureDelayOptions {
  captureDelay: number;
  context: CaptureContext;
  trigger: CaptureTrigger;
  delay: (ms: number) => Promise<void>;
  ensureContentScript: (
    tabId: number,
    trigger: CaptureTrigger,
    files: string[],
  ) => Promise<ContentScriptReady | null>;
  getContentScriptFiles: () => string[];
  pinDocumentToken?: (documentToken: string) => Promise<void>;
  sendToTab: <T = unknown>(tabId: number, message: ContentScriptMessage) => Promise<T>;
  verifyTarget?: (
    context: CaptureContext,
    options?: { documentToken?: string | null },
  ) => Promise<chrome.tabs.Tab>;
}

export async function waitForCaptureDelay({
  captureDelay,
  context,
  trigger,
  delay,
  ensureContentScript,
  getContentScriptFiles,
  pinDocumentToken,
  sendToTab,
  verifyTarget = assertCaptureTargetActive,
}: CaptureDelayOptions): Promise<string | null> {
  if (captureDelay <= 0) return null;

  await verifyTarget(context);

  const ready = await ensureContentScript(context.tabId, trigger, getContentScriptFiles());
  if (ready) {
    await pinDocumentToken?.(ready.documentToken);
    const identity = {
      attemptId: context.attemptId,
      documentToken: ready.documentToken,
    };
    await sendToTab(context.tabId, {
      type: MessageType.START_COUNTDOWN,
      seconds: captureDelay,
      ...identity,
    });
    await delay(captureDelay * 1000);
    await sendToTab(context.tabId, {
      type: MessageType.REMOVE_COUNTDOWN,
      ...identity,
    }).catch(() => {});
    await verifyTarget(context, { documentToken: ready.documentToken });
    return ready.documentToken;
  }

  await delay(captureDelay * 1000);
  await verifyTarget(context);
  return null;
}
