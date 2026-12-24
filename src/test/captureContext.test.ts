import { describe, expect, it, vi } from "vitest";
import {
  CaptureTargetChangedError,
  assertCaptureTargetActive,
  createCaptureContext,
} from "@/background/captureContext";

describe("captureContext", () => {
  it("pins immutable tab metadata at invocation time", async () => {
    const queryActiveTab = vi.fn().mockResolvedValue({
      id: 42,
      windowId: 7,
      url: "https://example.com/original",
      title: "Original",
      incognito: false,
    });

    const context = await createCaptureContext({
      createAttemptId: () => "attempt-1",
      now: () => 123,
      queryActiveTab,
    });

    expect(context).toEqual({
      attemptId: "attempt-1",
      tabId: 42,
      windowId: 7,
      url: "https://example.com/original",
      title: "Original",
      incognito: false,
      createdAt: 123,
    });
    expect(Object.isFrozen(context)).toBe(true);
  });

  it("rejects tabs without a concrete id and window id", async () => {
    await expect(
      createCaptureContext({
        queryActiveTab: vi.fn().mockResolvedValue({ id: 42 }),
      }),
    ).rejects.toThrow("No active tab");
  });

  it("verifies the original tab is still active in the original window", async () => {
    const context = Object.freeze({
      attemptId: "attempt-1",
      tabId: 42,
      windowId: 7,
      url: "https://example.com/original",
      title: "Original",
      incognito: false,
      createdAt: 123,
    });
    const queryActiveTab = vi.fn().mockResolvedValue({
      id: 42,
      windowId: 7,
      url: "https://example.com/original",
      incognito: false,
    });

    await expect(assertCaptureTargetActive(context, { queryActiveTab })).resolves.toMatchObject({
      id: 42,
      windowId: 7,
    });
    expect(queryActiveTab).toHaveBeenCalledWith(7);
  });

  it("uses pinned document identity when the same tab updates its URL", async () => {
    const context = Object.freeze({
      attemptId: "attempt-1",
      tabId: 42,
      windowId: 7,
      url: "https://example.com/original",
      title: "Original",
      incognito: false,
      createdAt: 123,
    });
    const queryActiveTab = vi.fn().mockResolvedValue({
      id: 42,
      windowId: 7,
      url: "https://example.com/updated",
      incognito: false,
    });
    const verifyContentDocument = vi.fn().mockResolvedValue(undefined);

    await expect(
      assertCaptureTargetActive(context, {
        documentToken: "document-1",
        queryActiveTab,
        verifyContentDocument,
      }),
    ).resolves.toMatchObject({ id: 42 });
    expect(verifyContentDocument).toHaveBeenCalledWith(42, "document-1");

    const documentChanged = new Error("document changed");
    verifyContentDocument.mockRejectedValueOnce(documentChanged);
    await expect(
      assertCaptureTargetActive(context, {
        documentToken: "document-1",
        queryActiveTab,
        verifyContentDocument,
      }),
    ).rejects.toBe(documentChanged);
  });

  it("rejects a tab switch or navigation before pixels are captured", async () => {
    const context = Object.freeze({
      attemptId: "attempt-1",
      tabId: 42,
      windowId: 7,
      url: "https://example.com/original",
      title: "Original",
      incognito: false,
      createdAt: 123,
    });

    await expect(
      assertCaptureTargetActive(context, {
        queryActiveTab: vi.fn().mockResolvedValue({
          id: 99,
          windowId: 7,
          url: "https://example.com/other",
          incognito: false,
        }),
      }),
    ).rejects.toBeInstanceOf(CaptureTargetChangedError);

    await expect(
      assertCaptureTargetActive(context, {
        queryActiveTab: vi.fn().mockResolvedValue({
          id: 42,
          windowId: 7,
          url: "https://example.com/navigated",
          incognito: false,
        }),
      }),
    ).rejects.toBeInstanceOf(CaptureTargetChangedError);

    await expect(
      assertCaptureTargetActive(context, {
        queryActiveTab: vi.fn().mockResolvedValue({
          id: 42,
          windowId: 7,
          url: "https://example.com/original",
          incognito: true,
        }),
      }),
    ).rejects.toBeInstanceOf(CaptureTargetChangedError);
  });
});
