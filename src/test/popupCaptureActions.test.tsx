import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PopupCaptureActions } from "@/popup/PopupCaptureActions";
import { CaptureMode } from "@/shared/types";
import type { CaptureModeAvailability } from "@/shared/captureSupport";

const available: CaptureModeAvailability = { enabled: true };

function renderActions(overrides: Partial<Parameters<typeof PopupCaptureActions>[0]> = {}) {
  const props = {
    fullPageAvailability: available,
    visibleAreaAvailability: available,
    timerMenu: null,
    onCapture: vi.fn(),
    onTimerMenuChange: vi.fn(),
    ...overrides,
  };

  render(<PopupCaptureActions {...props} />);
  return props;
}

describe("PopupCaptureActions", () => {
  it("dispatches the matching capture mode for each visible button", async () => {
    const user = userEvent.setup();
    const { onCapture } = renderActions();

    await user.click(screen.getByRole("button", { name: /Capture Full Page/ }));
    expect(onCapture).toHaveBeenLastCalledWith(CaptureMode.FullPage);

    await user.click(screen.getByRole("button", { name: /Visible Area/ }));
    expect(onCapture).toHaveBeenLastCalledWith(CaptureMode.VisibleArea);
    expect(screen.queryByRole("button", { name: /Select Region/ })).not.toBeInTheDocument();

    const fullPageButton = screen.getByRole("button", { name: /Capture Full Page/ });
    const visibleAreaButton = screen.getByRole("button", { name: /Visible Area/ });
    expect(fullPageButton.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(visibleAreaButton.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("toggles the delayed-capture menu open and closed", async () => {
    const user = userEvent.setup();

    const closed = renderActions();
    const closedButton = screen.getByRole("button", { name: "Delayed capture" });
    expect(closedButton).toHaveAttribute("aria-expanded", "false");
    expect(closedButton).not.toHaveAttribute("aria-controls");
    expect(closedButton.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    await user.click(closedButton);
    expect(closed.onTimerMenuChange).toHaveBeenCalledWith(CaptureMode.FullPage);

    cleanup();
    const open = renderActions({ timerMenu: CaptureMode.FullPage });
    const openButton = screen.getByRole("button", { name: "Delayed capture" });
    expect(openButton).toHaveAttribute("aria-expanded", "true");
    expect(openButton).toHaveAttribute("aria-controls", "popup-full-page-delay-menu");
    expect(screen.getByRole("group", { name: "Delayed capture" })).toHaveAttribute(
      "id",
      "popup-full-page-delay-menu",
    );
    await user.click(openButton);
    expect(open.onTimerMenuChange).toHaveBeenCalledWith(null);
  });

  it("captures with the selected delay from the timer menu", async () => {
    const user = userEvent.setup();
    const { onCapture } = renderActions({ timerMenu: CaptureMode.FullPage });

    expect(screen.getByRole("button", { name: "Delay 3s" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delay 10s" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delay 5s" }));
    expect(onCapture).toHaveBeenCalledWith(CaptureMode.FullPage, 5);
  });

  it("hides the timer menu while it is closed", () => {
    renderActions();

    expect(screen.queryByRole("button", { name: /Delay \d+s/ })).not.toBeInTheDocument();
  });

  it("disables unavailable modes and surfaces the reason as a tooltip", () => {
    renderActions({
      fullPageAvailability: { enabled: false, reason: "Full page unavailable" },
    });

    const fullPage = screen.getByRole("button", { name: /Capture Full Page/ });
    expect(fullPage).toBeDisabled();
    expect(fullPage).toHaveAttribute("title", "Full page unavailable");

    expect(screen.getByTitle("Delayed capture")).toBeDisabled();
    expect(screen.getByRole("button", { name: /Visible Area/ })).toBeEnabled();
  });
});
