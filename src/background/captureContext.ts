import {
  assertContentDocument,
  getActiveTab,
} from "./tabMessaging";

export interface CaptureContext {
  readonly attemptId: string;
  readonly tabId: number;
  readonly windowId: number;
  readonly url: string;
  readonly title: string;
  readonly incognito: boolean;
  readonly createdAt: number;
}

interface CaptureContextDeps {
  createAttemptId?: () => string;
  now?: () => number;
  queryActiveTab?: (windowId?: number) => Promise<chrome.tabs.Tab | null | undefined>;
}

interface CaptureTargetAssertionOptions extends Pick<CaptureContextDeps, "queryActiveTab"> {
  documentToken?: string | null;
  verifyContentDocument?: (tabId: number, documentToken: string) => Promise<void>;
}

export class CaptureTargetChangedError extends Error {
  constructor(message = "The capture target changed before the screenshot was taken.") {
    super(message);
    this.name = "CaptureTargetChangedError";
  }
}

async function defaultQueryActiveTab(windowId?: number): Promise<chrome.tabs.Tab | null> {
  if (typeof windowId !== "number") {
    return getActiveTab();
  }

  const [tab] = await chrome.tabs.query({ active: true, windowId });
  return tab ?? null;
}

export async function createCaptureContext(deps: CaptureContextDeps = {}): Promise<CaptureContext> {
  const {
    createAttemptId = () => crypto.randomUUID(),
    now = Date.now,
    queryActiveTab = defaultQueryActiveTab,
  } = deps;
  const tab = await queryActiveTab();

  if (typeof tab?.id !== "number" || typeof tab.windowId !== "number") {
    throw new Error("No active tab");
  }

  return Object.freeze({
    attemptId: createAttemptId(),
    tabId: tab.id,
    windowId: tab.windowId,
    url: tab.url ?? "",
    title: tab.title ?? "",
    incognito: tab.incognito === true,
    createdAt: now(),
  });
}

export async function assertCaptureTargetActive(
  context: CaptureContext,
  options: CaptureTargetAssertionOptions = {},
): Promise<chrome.tabs.Tab> {
  const queryActiveTab = options.queryActiveTab ?? defaultQueryActiveTab;
  const pinnedDocumentToken =
    typeof options.documentToken === "string" && options.documentToken.length > 0
      ? options.documentToken
      : null;
  const tab = await queryActiveTab(context.windowId);

  if (
    typeof tab?.id !== "number" ||
    tab.id !== context.tabId ||
    tab.windowId !== context.windowId ||
    tab.incognito !== context.incognito ||
    (!pinnedDocumentToken && context.url.length > 0 && tab.url !== context.url)
  ) {
    throw new CaptureTargetChangedError();
  }

  if (pinnedDocumentToken) {
    await (options.verifyContentDocument ?? assertContentDocument)(
      context.tabId,
      pinnedDocumentToken,
    );
  }

  return tab;
}
