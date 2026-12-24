import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PopupSettingsView } from "@/popup/PopupSettingsView";
import { ExportFormat } from "@/shared/types";
import type { UserSettings } from "@/shared/storage";

const settings: UserSettings = {
  defaultFormat: ExportFormat.PNG,
  exportPadding: 72,
  exportPresentation: "studio",
  jpgQuality: 90,
  scrollDelay: 100,
  showRecentCaptures: true,
  videoQuality: "1080p",
  videoIncludeAudio: false,
  theme: "dark",
  themeExplicitlySet: true,
  showFocusedCaptureInfo: true,
  webpQuality: 85,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

describe("PopupSettingsView", () => {
  it("renders current preference selections and dispatches setting patches", async () => {
    const user = userEvent.setup();
    const onUpdatePreferences = vi.fn().mockResolvedValue(undefined);

    render(
      <PopupSettingsView
        settings={settings}
        historyCount={3}
        draftCount={1}
        preferenceSaveStatus="idle"
        onBack={vi.fn()}
        onUpdatePreferences={onUpdatePreferences}
        onRetryPreferences={vi.fn()}
        onClearHistory={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "PNG" })).toHaveClass("selected");
    expect(screen.getByRole("button", { name: "Studio" })).toHaveClass("selected");
    expect(screen.getByRole("switch", { name: "Show recent captures" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "1080p · High quality" })).toHaveClass("selected");
    expect(screen.getByRole("switch", { name: "Include tab audio" })).toHaveAttribute("aria-checked", "false");

    await user.click(screen.getByRole("button", { name: "WEBP" }));
    await user.click(screen.getByRole("button", { name: "Paper" }));
    await user.click(screen.getByRole("switch", { name: "Show recent captures" }));
    await user.click(screen.getByRole("button", { name: "720p · Balanced" }));
    await user.click(screen.getByRole("switch", { name: "Include tab audio" }));

    expect(onUpdatePreferences).toHaveBeenCalledWith({ defaultFormat: ExportFormat.WebP });
    expect(onUpdatePreferences).toHaveBeenCalledWith({ exportPresentation: "paper" });
    expect(onUpdatePreferences).toHaveBeenCalledWith({ showRecentCaptures: false });
    expect(onUpdatePreferences).toHaveBeenCalledWith({ videoQuality: "720p" });
    expect(onUpdatePreferences).toHaveBeenCalledWith({ videoIncludeAudio: true });
  });

  it("updates range preferences and protects empty history from clearing", async () => {
    const onUpdatePreferences = vi.fn().mockResolvedValue(undefined);
    const onClearHistory = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <PopupSettingsView
        settings={settings}
        historyCount={0}
        draftCount={0}
        preferenceSaveStatus="idle"
        onBack={vi.fn()}
        onUpdatePreferences={onUpdatePreferences}
        onRetryPreferences={vi.fn()}
        onClearHistory={onClearHistory}
      />
    );

    const captureSlider = screen.getByRole("slider", { name: "Capture settle" });
    const paddingSlider = screen.getByRole("slider", { name: "Export padding" });
    fireEvent.change(captureSlider, { target: { value: "160" } });
    fireEvent.change(captureSlider, { target: { value: "180" } });
    fireEvent.change(paddingSlider, { target: { value: "96" } });

    expect(onUpdatePreferences).not.toHaveBeenCalled();
    fireEvent.pointerUp(captureSlider);
    fireEvent.pointerUp(paddingSlider);
    expect(onUpdatePreferences).toHaveBeenCalledWith({ scrollDelay: 180 });
    expect(onUpdatePreferences).toHaveBeenCalledWith({ exportPadding: 96 });
    expect(screen.getByRole("button", { name: "Clear recent captures" })).toBeDisabled();

    rerender(
      <PopupSettingsView
        settings={settings}
        historyCount={2}
        draftCount={1}
        preferenceSaveStatus="idle"
        onBack={vi.fn()}
        onUpdatePreferences={onUpdatePreferences}
        onRetryPreferences={vi.fn()}
        onClearHistory={onClearHistory}
      />
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Clear recent captures" }));
    expect(screen.getByRole("alertdialog", { name: "Clear recent captures?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear captures" }));
    expect(onClearHistory).toHaveBeenCalledTimes(1);
  });

  it("announces preference failures and retries the last patch", async () => {
    const onRetryPreferences = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <PopupSettingsView
        settings={settings}
        historyCount={2}
        draftCount={0}
        preferenceSaveStatus="error"
        onBack={vi.fn()}
        onUpdatePreferences={vi.fn().mockResolvedValue(undefined)}
        onRetryPreferences={onRetryPreferences}
        onClearHistory={vi.fn()}
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Preferences were not saved.");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetryPreferences).toHaveBeenCalledOnce();
  });

  it("commits a changed slider value when a pointer gesture is cancelled", () => {
    const onUpdatePreferences = vi.fn().mockResolvedValue(undefined);
    render(
      <PopupSettingsView
        settings={settings}
        historyCount={0}
        draftCount={0}
        preferenceSaveStatus="idle"
        onBack={vi.fn()}
        onUpdatePreferences={onUpdatePreferences}
        onRetryPreferences={vi.fn()}
        onClearHistory={vi.fn()}
      />
    );

    const slider = screen.getByRole("slider", { name: "Capture settle" });
    fireEvent.change(slider, { target: { value: "220" } });
    fireEvent.pointerCancel(slider);

    expect(onUpdatePreferences).toHaveBeenCalledWith({ scrollDelay: 220 });
  });

  it.each([
    [0, 1],
    [1, 1],
    [3, 2],
  ])("uses count labels that remain grammatical for %i captures and %i drafts", async (historyCount, draftCount) => {
    render(
      <PopupSettingsView
        settings={settings}
        historyCount={historyCount}
        draftCount={draftCount}
        preferenceSaveStatus="idle"
        onBack={vi.fn()}
        onUpdatePreferences={vi.fn().mockResolvedValue(undefined)}
        onRetryPreferences={vi.fn()}
        onClearHistory={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "Clear recent captures" }));

    expect(screen.getByText(
      `Capture count: ${historyCount}. Draft count: ${draftCount}. This saved content will be permanently removed.`,
    )).toBeInTheDocument();
  });

  it("prevents Escape from dismissing the popup while history clearing is active", async () => {
    const clearRequest = deferred<void>();
    render(
      <PopupSettingsView
        settings={settings}
        historyCount={2}
        draftCount={1}
        preferenceSaveStatus="idle"
        onBack={vi.fn()}
        onUpdatePreferences={vi.fn().mockResolvedValue(undefined)}
        onRetryPreferences={vi.fn()}
        onClearHistory={vi.fn().mockReturnValue(clearRequest.promise)}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: "Clear recent captures" }));
    await userEvent.click(screen.getByRole("button", { name: "Clear captures" }));
    expect(screen.getByRole("button", { name: "Clearing…" })).toBeDisabled();

    const escape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(escape);

    expect(escape.defaultPrevented).toBe(true);
    expect(screen.getByRole("alertdialog", { name: "Clear recent captures?" })).toBeInTheDocument();

    await act(async () => {
      clearRequest.resolve();
      await clearRequest.promise;
    });
  });
});
