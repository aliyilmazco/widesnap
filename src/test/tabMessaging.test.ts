import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertContentDocument,
  ContentDocumentChangedError,
  ensureContentScript,
  getPageInfoWithRetry,
  sendToTab,
} from "@/background/tabMessaging";
import { MESSAGE_TIMEOUT_MS } from "@/shared/constants";
import { MessageType } from "@/shared/types";

const sendMessageMock = chrome.tabs.sendMessage as ReturnType<typeof vi.fn>;

describe("tabMessaging", () => {
  let executeScriptMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    sendMessageMock.mockReset();
    executeScriptMock = vi.fn();
    Object.assign(chrome, {
      scripting: {
        executeScript: executeScriptMock,
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("uses one manual attempt and three command attempts separated by 160 ms", async () => {
    sendMessageMock.mockRejectedValue(new Error("not connected"));
    executeScriptMock.mockRejectedValue(new Error("blocked"));

    await expect(ensureContentScript(42, "manual", ["content.js"])).resolves.toBeNull();
    expect(executeScriptMock).toHaveBeenCalledTimes(1);

    executeScriptMock.mockClear();
    const commandResult = ensureContentScript(42, "command", ["content.js"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(executeScriptMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(159);
    expect(executeScriptMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(executeScriptMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(160);
    await expect(commandResult).resolves.toBeNull();
    expect(executeScriptMock).toHaveBeenCalledTimes(3);
  });

  it("retries command page-info requests three times and does not retry manual requests", async () => {
    sendMessageMock.mockRejectedValue(new Error("not connected"));
    executeScriptMock.mockRejectedValue(new Error("blocked"));

    await expect(
      getPageInfoWithRetry(42, "manual", ["content.js"], "attempt-1", "document-1"),
    ).resolves.toBeNull();
    expect(sendMessageMock).toHaveBeenCalledTimes(1);
    expect(executeScriptMock).not.toHaveBeenCalled();

    sendMessageMock.mockClear();
    const commandResult = getPageInfoWithRetry(
      42,
      "command",
      ["content.js"],
      "attempt-1",
      "document-1",
    );
    await vi.advanceTimersByTimeAsync(320);

    await expect(commandResult).resolves.toBeNull();
    expect(sendMessageMock.mock.calls.filter(([, message]) => message.type === MessageType.GET_PAGE_INFO)).toHaveLength(
      3,
    );
    expect(executeScriptMock).toHaveBeenCalledTimes(2);
  });

  it("polls five times at 100 ms intervals after injecting the content script", async () => {
    sendMessageMock.mockRejectedValue(new Error("not connected"));
    executeScriptMock.mockResolvedValue([]);

    const result = ensureContentScript(42, "manual", ["content.js"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(sendMessageMock).toHaveBeenCalledTimes(1);
    expect(executeScriptMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(99);
    expect(sendMessageMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(sendMessageMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(400);
    await expect(result).resolves.toBeNull();
    expect(sendMessageMock).toHaveBeenCalledTimes(6);
  });

  it("coalesces concurrent injection attempts and returns one document token", async () => {
    sendMessageMock
      .mockRejectedValueOnce(new Error("not connected"))
      .mockResolvedValue({ status: "ready", documentToken: "document-1" });
    executeScriptMock.mockResolvedValue([]);

    const first = ensureContentScript(42, "manual", ["content.js"]);
    const second = ensureContentScript(42, "manual", ["content.js"]);
    await vi.advanceTimersByTimeAsync(100);

    await expect(first).resolves.toEqual({ status: "ready", documentToken: "document-1" });
    await expect(second).resolves.toEqual({ status: "ready", documentToken: "document-1" });
    expect(executeScriptMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a document token change before captured pixels are accepted", async () => {
    sendMessageMock.mockResolvedValue({
      status: "ready",
      documentToken: "document-2",
    });

    await expect(
      assertContentDocument(42, "document-1"),
    ).rejects.toThrow("document changed");
  });

  it("does not replace the pinned token after page-info reinjection", async () => {
    sendMessageMock
      .mockRejectedValueOnce(new Error("document disconnected"))
      .mockRejectedValueOnce(new Error("content script missing"))
      .mockResolvedValueOnce({
        status: "ready",
        documentToken: "document-2",
      });
    executeScriptMock.mockResolvedValue([]);

    const result = getPageInfoWithRetry(
      42,
      "command",
      ["content.js"],
      "attempt-1",
      "document-1",
    );
    const rejection = expect(result).rejects.toBeInstanceOf(
      ContentDocumentChangedError,
    );

    await vi.advanceTimersByTimeAsync(320);
    await rejection;
    expect(executeScriptMock).toHaveBeenCalledTimes(1);
    expect(
      sendMessageMock.mock.calls.filter(
        ([, message]) => message.type === MessageType.GET_PAGE_INFO,
      ),
    ).toHaveLength(1);
  });

  it("retries page info only when the original document token still matches", async () => {
    sendMessageMock
      .mockRejectedValueOnce(new Error("temporarily disconnected"))
      .mockResolvedValueOnce({
        status: "ready",
        documentToken: "document-1",
      })
      .mockResolvedValueOnce({
        scrollWidth: 1200,
        scrollHeight: 2400,
        clientWidth: 1200,
        clientHeight: 600,
        devicePixelRatio: 2,
        usesInnerScroll: false,
      });

    const result = getPageInfoWithRetry(
      42,
      "command",
      ["content.js"],
      "attempt-1",
      "document-1",
    );
    await vi.advanceTimersByTimeAsync(160);

    await expect(result).resolves.toMatchObject({
      documentToken: "document-1",
    });
    const pageInfoMessages = sendMessageMock.mock.calls
      .map(([, message]) => message)
      .filter((message) => message.type === MessageType.GET_PAGE_INFO);
    expect(pageInfoMessages).toHaveLength(2);
    expect(pageInfoMessages).toEqual([
      expect.objectContaining({ documentToken: "document-1" }),
      expect.objectContaining({ documentToken: "document-1" }),
    ]);
  });

  it("treats a disconnected identity check as a changed document", async () => {
    sendMessageMock.mockRejectedValueOnce(new Error("document disconnected"));

    await expect(
      assertContentDocument(42, "document-1"),
    ).rejects.toBeInstanceOf(ContentDocumentChangedError);
  });

  it("clears the message timeout after early success and immediate rejection", async () => {
    sendMessageMock.mockResolvedValueOnce({ status: "ready" });

    await expect(sendToTab(42, { type: MessageType.PING })).resolves.toEqual({ status: "ready" });
    expect(vi.getTimerCount()).toBe(0);

    const error = new Error("not connected");
    sendMessageMock.mockRejectedValueOnce(error);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(sendToTab(42, { type: MessageType.PING })).rejects.toBe(error);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("logs and rejects at the message timeout without leaving a timer behind", async () => {
    sendMessageMock.mockReturnValue(new Promise(() => {}));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = sendToTab(42, {
      type: MessageType.GET_PAGE_INFO,
      attemptId: "attempt-1",
      documentToken: "document-1",
    });
    const rejection = expect(result).rejects.toThrow(`sendToTab(${MessageType.GET_PAGE_INFO}) timed out`);

    await vi.advanceTimersByTimeAsync(MESSAGE_TIMEOUT_MS - 1);
    expect(consoleError).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await rejection;
    expect(consoleError).toHaveBeenCalledWith(
      "[WideSnap]",
      `sendToTab(${MessageType.GET_PAGE_INFO}) failed:`,
      expect.any(Error),
    );
    expect(vi.getTimerCount()).toBe(0);
  });
});
