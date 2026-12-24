import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PopupVideoRecordingActions } from "@/popup/PopupVideoRecordingActions";
import type { VideoRecordingSession } from "@/shared/videoSession";

const initialOptions = { quality: "1080p" as const, includeAudio: false };

function renderActions(
  session: VideoRecordingSession | null = null,
  overrides: Partial<React.ComponentProps<typeof PopupVideoRecordingActions>> = {},
) {
  const props = {
    initialOptions,
    session,
    onStart: vi.fn().mockResolvedValue(undefined),
    onStartRegion: vi.fn().mockResolvedValue(undefined),
    onCancelStart: vi.fn().mockResolvedValue(undefined),
    onControl: vi.fn(),
    ...overrides,
  };
  render(<PopupVideoRecordingActions {...props} />);
  return props;
}

describe("PopupVideoRecordingActions", () => {
  it("shows only compact start buttons before the local-only disclosure", async () => {
    const user = userEvent.setup();
    const { onStart } = renderActions();

    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Include tab audio")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record Video" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Record Selected Area" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Record Video" }));

    expect(screen.getByRole("dialog", { name: "Record this tab?" }))
      .toHaveTextContent("automatically removes it after 24 hours");
    await user.click(screen.getByRole("button", { name: "Allow and record" }));
    expect(onStart).toHaveBeenCalledWith(
      initialOptions,
      expect.any(String),
    );
  });

  it("uses an inline nonmodal disclosure with natural Tab flow", async () => {
    const user = userEvent.setup();
    renderActions();

    await user.click(screen.getByRole("button", { name: "Record Video" }));

    const dialog = screen.getByRole("dialog", { name: "Record this tab?" });
    expect(dialog).not.toHaveAttribute("aria-modal");
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());

    await user.tab();
    expect(screen.getByRole("button", { name: "Allow and record" })).toHaveFocus();
    await user.tab();
    expect(dialog).not.toContainElement(document.activeElement as HTMLElement);
  });

  it("closes the disclosure with Escape and restores the opener", async () => {
    const user = userEvent.setup();
    renderActions();

    await user.click(screen.getByRole("button", { name: "Record Video" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Record this tab?" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Record Video" })).toHaveFocus());
  });

  it("cancels the exact pending start request instead of only hiding the disclosure", async () => {
    const user = userEvent.setup();
    const pendingStart = new Promise<void>(() => {});
    const onStart = vi.fn(() => pendingStart);
    const onCancelStart = vi.fn().mockResolvedValue(undefined);
    renderActions(null, { onStart, onCancelStart });

    await user.click(screen.getByRole("button", { name: "Record Video" }));
    await user.click(screen.getByRole("button", { name: "Allow and record" }));

    expect(onStart).toHaveBeenCalledWith(initialOptions, expect.any(String));
    const requestId = (
      onStart.mock.calls as unknown as Array<[typeof initialOptions, string]>
    )[0][1];
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancelStart).toHaveBeenCalledWith(requestId);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Record this tab?" })).not.toBeInTheDocument();
    });
  });

  it("cancels the exact pending selected-area start request", async () => {
    const user = userEvent.setup();
    const pendingStart = new Promise<void>(() => {});
    const onStartRegion = vi.fn(() => pendingStart);
    const onCancelStart = vi.fn().mockResolvedValue(undefined);
    renderActions(null, { onStartRegion, onCancelStart });

    await user.click(screen.getByRole("button", { name: "Record Selected Area" }));
    await user.click(screen.getByRole("button", { name: "Select area" }));

    expect(onStartRegion).toHaveBeenCalledWith(initialOptions, expect.any(String));
    const requestId = (
      onStartRegion.mock.calls as unknown as Array<[typeof initialOptions, string]>
    )[0][1];
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancelStart).toHaveBeenCalledWith(requestId);
  });

  it("shows pause/resume and stop controls for the persisted active recording", async () => {
    const user = userEvent.setup();
    const { onControl } = renderActions({
      id: "video-1",
      tabId: 1,
      windowId: 2,
      title: "Example",
      url: "https://example.com",
      options: initialOptions,
      startedAt: Date.now() - 3_000,
      status: "recording",
    });

    await waitFor(() => expect(screen.getByText(/Recording.*00:03/)).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Pause" }));
    await user.click(screen.getByRole("button", { name: "Stop recording" }));
    expect(onControl).toHaveBeenNthCalledWith(1, "video-1", "pause");
    expect(onControl).toHaveBeenNthCalledWith(2, "video-1", "stop");
  });

  it("makes the active recording source and finish action unmissable", async () => {
    renderActions({
      id: "video-region-1",
      tabId: 1,
      windowId: 2,
      title: "Example",
      url: "https://example.com",
      options: initialOptions,
      startedAt: Date.now() - 3_000,
      status: "recording",
      region: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
    });

    const recording = screen.getByLabelText("Video recording");
    expect(recording).toHaveAttribute("data-video-status", "recording");
    expect(recording).toHaveTextContent("Selected area");
    expect(screen.getByRole("button", { name: "Stop recording" })).toBeInTheDocument();
  });

  it("lets the user stop a recording that is still starting", async () => {
    const user = userEvent.setup();
    const { onControl } = renderActions({
      id: "video-starting",
      tabId: 1,
      windowId: 2,
      title: "Example",
      url: "https://example.com",
      options: initialOptions,
      startedAt: Date.now(),
      status: "starting",
    });

    const stop = screen.getByRole("button", { name: "Stop recording" });
    expect(stop).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Pause" })).not.toBeInTheDocument();
    await user.click(stop);

    expect(onControl).toHaveBeenCalledWith("video-starting", "stop", true);
  });

  it("discloses selected-area recording before starting the selector", async () => {
    const user = userEvent.setup();
    const { onStartRegion } = renderActions();

    await user.click(screen.getByRole("button", { name: "Record Selected Area" }));
    expect(screen.getByRole("dialog", { name: "Record a selected area?" })).toHaveTextContent(
      "only the area you select",
    );
    await user.click(screen.getByRole("button", { name: "Select area" }));

    expect(onStartRegion).toHaveBeenCalledWith(initialOptions, expect.any(String));
  });
});
