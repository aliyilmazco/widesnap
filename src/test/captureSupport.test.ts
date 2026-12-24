import { describe, expect, it } from "vitest";
import { CaptureMode } from "@/shared/types";
import { getCaptureModeAvailability, getCaptureSupport } from "@/shared/captureSupport";

describe("capture support", () => {
  it("defaults to full support when the active tab url is unavailable", () => {
    const support = getCaptureSupport(null);

    expect(support.category).toBe("full");
    expect(support.summary).toBeUndefined();
    expect(getCaptureModeAvailability(CaptureMode.FullPage, support).enabled).toBe(true);
    expect(getCaptureModeAvailability(CaptureMode.Region, support).enabled).toBe(true);
  });

  it("allows all capture modes on regular web pages", () => {
    const support = getCaptureSupport("https://example.com/page");

    expect(support.category).toBe("full");
    expect(getCaptureModeAvailability(CaptureMode.FullPage, support).enabled).toBe(true);
    expect(getCaptureModeAvailability(CaptureMode.VisibleArea, support).enabled).toBe(true);
    expect(getCaptureModeAvailability(CaptureMode.Region, support).enabled).toBe(true);
  });

  it("limits browser pages to visible-area capture", () => {
    const support = getCaptureSupport("chrome://settings");

    expect(support.category).toBe("visible-only");
    expect(getCaptureModeAvailability(CaptureMode.FullPage, support)).toEqual({
      enabled: false,
      reason: "Full page capture is not available on this tab.",
    });
    expect(getCaptureModeAvailability(CaptureMode.VisibleArea, support).enabled).toBe(true);
    expect(getCaptureModeAvailability(CaptureMode.Region, support)).toEqual({
      enabled: false,
      reason: "Region capture is not available on this tab.",
    });
    expect(support.summary).toBe("Browser-controlled pages support visible-area capture only.");
  });

  it("treats extension pages as visible-area only", () => {
    const support = getCaptureSupport("chrome-extension://example-id/src/editor/index.html");

    expect(support.category).toBe("visible-only");
    expect(getCaptureModeAvailability(CaptureMode.VisibleArea, support).enabled).toBe(true);
    expect(getCaptureModeAvailability(CaptureMode.FullPage, support).enabled).toBe(false);
    expect(getCaptureModeAvailability(CaptureMode.Region, support).enabled).toBe(false);
    expect(support.summary).toBe("Extension and embedded viewer pages support visible-area capture only.");
  });

  it("resolves restricted-surface guidance through the locale catalog", () => {
    vi.mocked(chrome.i18n.getMessage).mockImplementation((key) => `localized:${key}`);

    const browserSupport = getCaptureSupport("chrome://settings");
    const extensionSupport = getCaptureSupport("chrome-extension://example-id/src/editor/index.html");

    expect(browserSupport.fullPage.reason).toBe("localized:captureUnavailableFullPage");
    expect(browserSupport.region.reason).toBe("localized:captureUnavailableRegion");
    expect(browserSupport.summary).toBe("localized:captureSupportBrowserVisibleOnly");
    expect(extensionSupport.summary).toBe("localized:captureSupportExtensionVisibleOnly");
  });
});
