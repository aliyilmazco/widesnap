import {
  type ContentScriptMessage,
  type ContentScriptReady,
  MessageType,
  type PageInfo,
} from "@/shared/types";
import { log } from "@/shared/debug";
import { MESSAGE_TIMEOUT_MS } from "@/shared/constants";

export type CaptureTrigger = "manual" | "command";

const PING_MESSAGE = { type: MessageType.PING } satisfies ContentScriptMessage;
const MANUAL_TOTAL_ATTEMPTS = 1;
const COMMAND_TOTAL_ATTEMPTS = 3;
const RETRY_INTERVAL_MS = 160;
const INJECTION_POLL_TOTAL_ATTEMPTS = 5;
const INJECTION_POLL_INTERVAL_MS = 100;
const contentScriptInjectionByTab = new Map<number, Promise<ContentScriptReady | null>>();

export interface PageInfoResult {
  pageInfo: PageInfo;
  documentToken: string;
}

export class ContentDocumentChangedError extends Error {
  constructor() {
    super("The capture document changed before pixels were accepted.");
    this.name = "ContentDocumentChangedError";
  }
}

export async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const queryAttempts: chrome.tabs.QueryInfo[] = [
    { active: true, lastFocusedWindow: true },
    { active: true, currentWindow: true },
  ];

  for (const query of queryAttempts) {
    const [tab] = await chrome.tabs.query(query);
    if (tab?.id) {
      return tab;
    }
  }

  return null;
}

export async function sendToTab<T>(tabId: number, message: ContentScriptMessage): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const result = await Promise.race([
      chrome.tabs.sendMessage(tabId, message),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`sendToTab(${message.type}) timed out`)), MESSAGE_TIMEOUT_MS);
      }),
    ]);
    return result as T;
  } catch (err) {
    log.error(`sendToTab(${message.type}) failed:`, err);
    throw err;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function assertContentDocument(
  tabId: number,
  expectedDocumentToken: string,
): Promise<void> {
  try {
    const response = await sendToTab<unknown>(tabId, PING_MESSAGE);
    const ready = asContentScriptReady(response);
    if (ready?.documentToken === expectedDocumentToken) {
      return;
    }
  } catch {
    // A disconnected document cannot prove that it is still the pinned page.
  }

  throw new ContentDocumentChangedError();
}

function isRejectedContentMessage(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { accepted?: unknown }).accepted === false
  );
}

function assertPinnedDocument(
  ready: ContentScriptReady | null,
  expectedDocumentToken: string,
): void {
  if (ready && ready.documentToken !== expectedDocumentToken) {
    throw new ContentDocumentChangedError();
  }
}

export async function ensureContentScript(
  tabId: number,
  trigger: CaptureTrigger,
  contentScriptFiles: string[],
): Promise<ContentScriptReady | null> {
  const inFlight = contentScriptInjectionByTab.get(tabId);
  if (inFlight) return inFlight;

  const injection = ensureContentScriptUncoordinated(tabId, trigger, contentScriptFiles);
  contentScriptInjectionByTab.set(tabId, injection);

  try {
    return await injection;
  } finally {
    if (contentScriptInjectionByTab.get(tabId) === injection) {
      contentScriptInjectionByTab.delete(tabId);
    }
  }
}

async function ensureContentScriptUncoordinated(
  tabId: number,
  trigger: CaptureTrigger,
  contentScriptFiles: string[],
): Promise<ContentScriptReady | null> {
  const attempts = trigger === "command" ? COMMAND_TOTAL_ATTEMPTS : MANUAL_TOTAL_ATTEMPTS;

  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) {
      await delay(RETRY_INTERVAL_MS);
    }

    const ready = await tryInjectContentScript(tabId, contentScriptFiles);
    if (ready) {
      return ready;
    }
  }

  return null;
}

export async function getPageInfoWithRetry(
  tabId: number,
  trigger: CaptureTrigger,
  contentScriptFiles: string[],
  attemptId: string,
  initialDocumentToken: string,
): Promise<PageInfoResult | null> {
  const attempts = trigger === "command" ? COMMAND_TOTAL_ATTEMPTS : MANUAL_TOTAL_ATTEMPTS;
  const documentToken = initialDocumentToken;

  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const pageInfo = await sendToTab<unknown>(tabId, {
        type: MessageType.GET_PAGE_INFO,
        attemptId,
        documentToken,
      });
      if (isRejectedContentMessage(pageInfo)) {
        throw new ContentDocumentChangedError();
      }
      if (!isPageInfo(pageInfo)) {
        throw new Error("Content script returned invalid page metadata");
      }
      return { pageInfo, documentToken };
    } catch (error) {
      if (error instanceof ContentDocumentChangedError) {
        throw error;
      }
      if (attempt === attempts - 1) {
        break;
      }

      await delay(RETRY_INTERVAL_MS);
      const ready = await ensureContentScript(tabId, "manual", contentScriptFiles);
      assertPinnedDocument(ready, documentToken);
    }
  }

  return null;
}

async function tryInjectContentScript(
  tabId: number,
  contentScriptFiles: string[],
): Promise<ContentScriptReady | null> {
  try {
    const r = await chrome.tabs.sendMessage(tabId, PING_MESSAGE);
    const ready = asContentScriptReady(r);
    if (ready) return ready;
  } catch {
    // Content script not loaded yet.
  }

  if (contentScriptFiles.length === 0) {
    log.warn("No packaged content script entry was generated");
    return null;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: contentScriptFiles,
    });
  } catch (err) {
    log.warn("Content script injection failed:", err);
    return null;
  }

  for (let i = 0; i < INJECTION_POLL_TOTAL_ATTEMPTS; i++) {
    await delay(INJECTION_POLL_INTERVAL_MS);
    try {
      const r = await chrome.tabs.sendMessage(tabId, PING_MESSAGE);
      const ready = asContentScriptReady(r);
      if (ready) return ready;
    } catch {
      // Keep waiting for the content script to initialize.
    }
  }

  log.warn("Content script not responding after injection");
  return null;
}

function asContentScriptReady(value: unknown): ContentScriptReady | null {
  if (
    typeof value === "object" &&
    value !== null &&
    (value as Partial<ContentScriptReady>).status === "ready" &&
    typeof (value as Partial<ContentScriptReady>).documentToken === "string" &&
    (value as Partial<ContentScriptReady>).documentToken!.length > 0
  ) {
    return value as ContentScriptReady;
  }

  return null;
}

function isPageInfo(value: unknown): value is PageInfo {
  if (typeof value !== "object" || value === null) return false;
  const pageInfo = value as Partial<PageInfo>;
  const dimensions = [
    pageInfo.scrollWidth,
    pageInfo.scrollHeight,
    pageInfo.clientWidth,
    pageInfo.clientHeight,
    pageInfo.devicePixelRatio,
  ];
  return (
    dimensions.every(
      (dimension) =>
        typeof dimension === "number" &&
        Number.isFinite(dimension) &&
        dimension > 0,
    ) &&
    typeof pageInfo.usesInnerScroll === "boolean"
  );
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
