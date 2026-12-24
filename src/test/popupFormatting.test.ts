import { describe, expect, it } from "vitest";
import { formatCaptureMode, formatPresentation } from "@/popup/popupFormatting";
import { CaptureMode } from "@/shared/types";

describe("popupFormatting", () => {
  it("formats capture modes through locale labels", () => {
    expect(formatCaptureMode(CaptureMode.FullPage)).toBe("Full Page");
    expect(formatCaptureMode(CaptureMode.VisibleArea)).toBe("Visible Area");
    expect(formatCaptureMode(CaptureMode.Region)).toBe("Region");
    expect(formatCaptureMode("custom")).toBe("Capture");
  });

  it("formats export presentation names through locale labels", () => {
    expect(formatPresentation("raw")).toBe("Raw");
    expect(formatPresentation("studio")).toBe("Studio");
    expect(formatPresentation("paper")).toBe("Paper");
    expect(formatPresentation("spotlight")).toBe("Spotlight");
  });
});
