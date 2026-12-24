import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Popup } from "@/popup/Popup";
import { CaptureMode, ExportFormat, MessageType } from "@/shared/types";
import type { CaptureFeedback } from "@/shared/captureFeedback";
import { VIDEO_SESSION_STORAGE_KEY } from "@/shared/videoSession";
import localeMessages from "../../public/_locales/en/messages.json";

const storageMocks = vi.hoisted(() => ({
  applyTheme: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
}));

const historyMocks = vi.hoisted(() => ({
  clearHistory: vi.fn(),
  deleteHistoryItem: vi.fn(),
  getHistory: vi.fn(),
}));

const draftMocks = vi.hoisted(() => ({
  getEditorDraftSummaries: vi.fn(),
}));

const messageMocks = vi.hoisted(() => ({
  getEditorUrl: vi.fn((_captureId?: string, historyId?: string) => `chrome-extension://mock-id/editor?historyId=${historyId ?? ""}`),
}));

const feedbackMocks = vi.hoisted(() => ({
  clearCaptureFeedback: vi.fn(),
  getCaptureFeedback: vi.fn<() => Promise<CaptureFeedback | null>>(),
}));

const videoStorageMocks = vi.hoisted(() => ({
  listVideoRecordings: vi.fn(),
}));

vi.mock("@/shared/storage", async () => ({
  ...(await vi.importActual<typeof import("@/shared/storage")>("@/shared/storage")),
  applyTheme: storageMocks.applyTheme,
  getSettings: storageMocks.getSettings,
  saveSettings: storageMocks.saveSettings,
}));

vi.mock("@/shared/history", () => ({
  clearHistory: historyMocks.clearHistory,
  deleteHistoryItem: historyMocks.deleteHistoryItem,
  getHistory: historyMocks.getHistory,
}));

vi.mock("@/shared/editorDraft", () => ({
  getEditorDraftSummaries: draftMocks.getEditorDraftSummaries,
}));

vi.mock("@/shared/messages", () => ({
  getEditorUrl: messageMocks.getEditorUrl,
}));

vi.mock("@/shared/captureFeedback", () => ({
  clearCaptureFeedback: feedbackMocks.clearCaptureFeedback,
  getCaptureFeedback: feedbackMocks.getCaptureFeedback,
}));

vi.mock("@/shared/videoStorage", () => ({
  listVideoRecordings: videoStorageMocks.listVideoRecordings,
}));

const baseSettings = {
  defaultFormat: ExportFormat.PNG,
  jpgQuality: 90,
  webpQuality: 85,
  scrollDelay: 100,
  exportPresentation: "studio" as const,
  exportPadding: 72,
  theme: "dark" as const,
  themeExplicitlySet: true,
  showFocusedCaptureInfo: true,
  showRecentCaptures: true,
  videoQuality: "1080p" as const,
  videoIncludeAudio: false,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

function getLocaleMessage(
  key: string,
  substitutions?: string | Array<string | number>,
  _options?: unknown
): string {
  const entry = (localeMessages as Record<string, {
    message: string;
    placeholders?: Record<string, { content: string }>;
  }>)[key];
  if (!entry) return key;

  const values = Array.isArray(substitutions)
    ? substitutions.map(String)
    : substitutions
      ? [String(substitutions)]
      : [];

  const messageWithNamedPlaceholders = Object.entries(entry.placeholders ?? {}).reduce(
    (message, [placeholderName, placeholder]) => {
      const match = placeholder.content.match(/^\$(\d+)$/);
      const value = match ? values[Number(match[1]) - 1] : undefined;
      return value === undefined
        ? message
        : message.replace(new RegExp(`\\$${placeholderName}\\$`, "gi"), value);
    },
    entry.message
  );

  return values.reduce(
    (message, value, index) => message.replace(new RegExp(`\\$${index + 1}`, "g"), value),
    messageWithNamedPlaceholders
  );
}

function createHistoryItems(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `ss-${index + 1}`,
    timestamp: 1_710_000_000_000 + index * 1_000,
    thumbnail: `data:image/jpeg;base64,thumb-${index + 1}`,
    mode: index % 2 === 0 ? CaptureMode.FullPage : CaptureMode.VisibleArea,
    pageUrl: `https://example.com/${index + 1}`,
    pageTitle: `Page ${index + 1}`,
  }));
}

describe("Popup", () => {
  it("persists dismissal of the focused capture information and keeps it hidden", async () => {
    const user = userEvent.setup();
    const firstView = render(<Popup />);

    expect(await screen.findByText("Focused capture flow")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss focused capture flow" }));
    await waitFor(() => {
      expect(storageMocks.saveSettings).toHaveBeenCalledWith({ showFocusedCaptureInfo: false });
    });
    expect(screen.queryByText("Focused capture flow")).not.toBeInTheDocument();
    firstView.unmount();

    storageMocks.getSettings.mockResolvedValue({ ...baseSettings, showFocusedCaptureInfo: false });
    render(<Popup />);
    await screen.findByRole("button", { name: /Capture Full Page/ });
    expect(screen.queryByText("Focused capture flow")).not.toBeInTheDocument();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    storageMocks.getSettings.mockResolvedValue(baseSettings);
    storageMocks.saveSettings.mockResolvedValue(undefined);
    historyMocks.getHistory.mockResolvedValue(createHistoryItems(1));
    draftMocks.getEditorDraftSummaries.mockResolvedValue({});
    feedbackMocks.getCaptureFeedback.mockResolvedValue(null);
    feedbackMocks.clearCaptureFeedback.mockResolvedValue(undefined);
    videoStorageMocks.listVideoRecordings.mockResolvedValue([]);
    (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: 1, url: "https://example.com" }]);
    (chrome.runtime.getManifest as ReturnType<typeof vi.fn>).mockReturnValue({
      version: "1.0.0",
      homepage_url: "https://github.com/aliyilmazco/widesnap",
    });
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true });
    globalThis.chrome.i18n = {
      getMessage: vi.fn(getLocaleMessage),
    } as unknown as typeof chrome.i18n;
    Object.defineProperty(window, "close", {
      value: vi.fn(),
      writable: true,
    });
  });

  it("renders the simplified editorial hero", async () => {
    const { container } = render(<Popup />);

    await screen.findByRole("heading", {
      name: "Capture, annotate and share a polished screenshot in one pass.",
    });

    expect(screen.getByText("Stored locally")).toBeInTheDocument();
    expect(screen.queryByText("Latest")).not.toBeInTheDocument();
    expect(screen.queryByText("1 recent")).not.toBeInTheDocument();
    expect(container.querySelector(".popup-hero-art")).not.toBeInTheDocument();
    expect(container.querySelector(".popup-hero-latest")).not.toBeInTheDocument();
  });

  it("opens recent captures directly from history ids and highlights resumable drafts", async () => {
    historyMocks.getHistory.mockResolvedValue([
      {
        id: "ss-1",
        timestamp: 1_710_000_000_000,
        thumbnail: "data:image/jpeg;base64,thumb-1",
        mode: CaptureMode.FullPage,
        pageUrl: "https://example.com/1",
        pageTitle: "Landing Page",
      },
    ]);
    draftMocks.getEditorDraftSummaries.mockResolvedValue({
      "ss-1": { updatedAt: 1_710_000_600_000 },
    });

    render(<Popup />);

    await screen.findByText("Landing Page");

    expect(screen.queryByText("1 draft ready")).not.toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume Latest Draft" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset Draft" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Resume Latest Draft" }));

    expect(messageMocks.getEditorUrl).toHaveBeenCalledWith(undefined, "ss-1");
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: "chrome-extension://mock-id/editor?historyId=ss-1",
    });
    expect(window.close).toHaveBeenCalled();
  });

  it("reopens a retained video from the popup after its result tab was closed", async () => {
    videoStorageMocks.listVideoRecordings.mockResolvedValue([
      {
        id: "video-retained",
        createdAt: 1_710_000_000_000,
        completedAt: 1_710_000_100_000,
        title: "Product walkthrough",
        options: { quality: "1080p", includeAudio: true },
      },
    ]);
    render(<Popup />);

    const openVideo = await screen.findByRole("button", { name: "Open video: Product walkthrough" });
    await userEvent.click(openVideo);

    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: "chrome-extension://mock-id/src/video-editor/index.html?recordingId=video-retained",
    });
    expect(window.close).toHaveBeenCalled();
  });

  it("expands and prunes the recent history list without reloading popup state", async () => {
    historyMocks.getHistory.mockResolvedValue(createHistoryItems(7));

    render(<Popup />);

    await screen.findByText("Page 1");

    expect(screen.getByRole("button", { name: "Show all 7" })).toBeInTheDocument();
    expect(screen.queryByText("Page 7")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Show all 7" }));

    expect(screen.getByText("Page 7")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Remove from history: Page 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm removal: Page 1" }));

    await waitFor(() => {
      expect(historyMocks.deleteHistoryItem).toHaveBeenCalledWith("ss-1");
    });
    expect(screen.queryByText("Page 1")).not.toBeInTheDocument();
  });

  it("keeps the final deletion announcement mounted and moves focus to the recent section", async () => {
    render(<Popup />);

    await screen.findByText("Page 1");
    await userEvent.click(screen.getByRole("button", { name: "Remove from history: Page 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm removal: Page 1" }));

    await waitFor(() => {
      expect(historyMocks.deleteHistoryItem).toHaveBeenCalledWith("ss-1");
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Page 1 was removed from history",
    );
    expect(screen.getByRole("region", { name: "Recent Captures" })).toHaveFocus();
  });

  it("clears transient capture feedback after it is shown once", async () => {
    feedbackMocks.getCaptureFeedback.mockResolvedValue({
      kind: "warning",
      requestedMode: CaptureMode.FullPage,
      resolvedMode: CaptureMode.VisibleArea,
      message: "Full page capture used the visible area instead.",
      detail: "This tab blocks scroll-aware capture.",
      timestamp: Date.now(),
    });

    render(<Popup />);

    await screen.findByText("Full page capture used the visible area instead.");

    expect(feedbackMocks.clearCaptureFeedback).toHaveBeenCalledTimes(1);
  });

  it("surfaces a failed theme save on the main view and offers retry", async () => {
    storageMocks.saveSettings
      .mockRejectedValueOnce(new Error("sync unavailable"))
      .mockResolvedValueOnce(undefined);
    render(<Popup />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Switch to light theme" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Preferences were not saved.");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(storageMocks.saveSettings).toHaveBeenLastCalledWith({ theme: "light" }));
  });

  it.each([
    ["Record Video", "Allow and record", MessageType.START_VIDEO_RECORDING, false],
    ["Record Selected Area", "Select area", MessageType.START_VIDEO_REGION_SELECTION, true],
  ])(
    "starts video from %s even when persisting its defaults fails",
    async (startLabel, confirmLabel, expectedType, shouldCloseForPageSelector) => {
      storageMocks.saveSettings.mockRejectedValueOnce(new Error("sync unavailable"));
      render(<Popup />);
      const user = userEvent.setup();

      await user.click(await screen.findByRole("button", { name: startLabel }));
      await user.click(screen.getByRole("button", { name: confirmLabel }));

      await waitFor(() => {
        expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
          type: expectedType,
          requestId: expect.any(String),
          options: { quality: "1080p", includeAudio: false },
        });
      });
      expect(screen.getByRole("alert")).toHaveTextContent("Preferences were not saved.");
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
      await new Promise((resolve) => window.setTimeout(resolve, 75));
      if (shouldCloseForPageSelector) {
        expect(window.close).toHaveBeenCalledTimes(1);
      } else {
        expect(window.close).not.toHaveBeenCalled();
      }
    },
  );

  it.each([
    ["Record Video", "Allow and record", MessageType.START_VIDEO_RECORDING],
    ["Record Selected Area", "Select area", MessageType.START_VIDEO_REGION_SELECTION],
  ])("clears an old video failure when retrying from %s", async (
    startLabel,
    confirmLabel,
    expectedType,
  ) => {
    feedbackMocks.getCaptureFeedback.mockResolvedValue({
      kind: "error",
      requestedMode: "video",
      resolvedMode: "video",
      message: "The previous recording failed.",
      timestamp: Date.now(),
      ownerToken: "old-video-error",
    });
    render(<Popup />);
    const user = userEvent.setup();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The previous recording failed.",
    );
    await user.click(screen.getByRole("button", { name: startLabel }));
    await user.click(screen.getByRole("button", { name: confirmLabel }));

    await waitFor(() => {
      expect(screen.queryByText("The previous recording failed.")).not.toBeInTheDocument();
    });
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: expectedType,
      requestId: expect.any(String),
      options: { quality: "1080p", includeAudio: false },
    });
  });

  it("keeps the popup open after a video start is accepted", async () => {
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true });
    render(<Popup />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Record Video" }));
    await user.click(screen.getByRole("button", { name: "Allow and record" }));

    await waitFor(() => {
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        type: MessageType.START_VIDEO_RECORDING,
        requestId: expect.any(String),
        options: { quality: "1080p", includeAudio: false },
      });
    });
    expect(window.close).not.toHaveBeenCalled();
  });

  it("cancels the exact pending video start request", async () => {
    const pendingStart = deferred<{ ok: boolean }>();
    (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockImplementation(
      (message: { type?: MessageType }) =>
        message.type === MessageType.START_VIDEO_RECORDING
          ? pendingStart.promise
          : Promise.resolve({ ok: true }),
    );
    render(<Popup />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Record Video" }));
    await user.click(screen.getByRole("button", { name: "Allow and record" }));

    const startMessage = await waitFor(() => {
      const message = (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mock.calls
        .map(([value]) => value as { type?: MessageType; requestId?: string })
        .find(({ type }) => type === MessageType.START_VIDEO_RECORDING);
      expect(message?.requestId).toEqual(expect.any(String));
      return message!;
    });
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.CANCEL_VIDEO_START,
      requestId: startMessage.requestId,
    });
  });

  it("propagates the exact starting-session cancellation intent", async () => {
    (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      [VIDEO_SESSION_STORAGE_KEY]: {
        id: "video-starting",
        tabId: 1,
        windowId: 2,
        title: "Example",
        url: "https://example.com",
        options: { quality: "1080p", includeAudio: false },
        startedAt: Date.now(),
        status: "starting",
      },
    });
    render(<Popup />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Stop recording" }));

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageType.CONTROL_VIDEO_RECORDING,
      recordingId: "video-starting",
      action: "stop",
      cancelStarting: true,
    });
  });

  it.each([
    ["pause", "recording", "Pause"],
    ["resume", "paused", "Resume"],
    ["stop", "recording", "Stop recording"],
  ])("keeps the normal %s runtime payload unchanged", async (action, status, buttonName) => {
    (chrome.storage.session.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      [VIDEO_SESSION_STORAGE_KEY]: {
        id: "video-live",
        tabId: 1,
        windowId: 2,
        title: "Example",
        url: "https://example.com",
        options: { quality: "1080p", includeAudio: false },
        startedAt: Date.now(),
        status,
      },
    });
    render(<Popup />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: buttonName }));

    const controlMessage = (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mock.calls
      .map(([value]) => value as Record<string, unknown>)
      .find(({ type }) => type === MessageType.CONTROL_VIDEO_RECORDING);
    expect(controlMessage).toEqual({
      type: MessageType.CONTROL_VIDEO_RECORDING,
      recordingId: "video-live",
      action,
    });
    expect(controlMessage).not.toHaveProperty("cancelStarting");
  });

  it.each([
    ["Record Video", "Allow and record", MessageType.START_VIDEO_RECORDING, false],
    ["Record Selected Area", "Select area", MessageType.START_VIDEO_REGION_SELECTION, true],
  ])("does not dispatch %s after cancellation while permission is pending", async (
    startLabel,
    confirmLabel,
    startType,
    isRegion,
  ) => {
    const permissionRequest = deferred<boolean>();
    (chrome.permissions.request as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(permissionRequest.promise);
    render(<Popup />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: startLabel }));
    await user.click(screen.getByRole("button", { name: confirmLabel }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    const cancelMessage = await waitFor(() => {
      const message = (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mock.calls
        .map(([value]) => value as { type?: MessageType; requestId?: string })
        .find(({ type }) => type === MessageType.CANCEL_VIDEO_START);
      expect(message?.requestId).toEqual(expect.any(String));
      return message!;
    });
    permissionRequest.resolve(true);
    await permissionRequest.promise;
    await Promise.resolve();

    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith({
      type: startType,
      requestId: cancelMessage.requestId,
      options: { quality: "1080p", includeAudio: false },
    });
    if (isRegion) expect(window.close).not.toHaveBeenCalled();
  });

  it("waits for settings hydration before opening preferences after an early theme toggle", async () => {
    const settingsRead = deferred<typeof baseSettings>();
    storageMocks.getSettings.mockReturnValue(settingsRead.promise);
    render(<Popup />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Switch to light theme" }));
    await user.click(screen.getByRole("button", { name: "Open preferences" }));
    expect(screen.queryByText("Preferences")).not.toBeInTheDocument();

    settingsRead.resolve({
      ...baseSettings,
      scrollDelay: 300,
      exportPadding: 120,
    });

    expect(await screen.findByRole("slider", { name: "Capture settle" })).toHaveValue("300");
    expect(screen.getByRole("slider", { name: "Export padding" })).toHaveValue("120");
  });

  it("disables unsupported capture actions without showing a support warning", async () => {
    (chrome.tabs.query as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: 1, url: "chrome://settings" }]);

    render(<Popup />);

    await screen.findByRole("button", { name: /capture full page/i });

    expect(screen.getByRole("button", { name: /capture full page/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /select region/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /visible area/i })).toBeEnabled();
    expect(screen.queryByText("Current tab has limited capture support")).not.toBeInTheDocument();
    expect(screen.queryByText("Browser-controlled pages support visible-area capture only.")).not.toBeInTheDocument();
  });

  it("opens the about view and omits unconfigured support links", async () => {
    render(<Popup />);

    await screen.findByRole("button", { name: "About" });

    await userEvent.click(screen.getByRole("button", { name: "About" }));

    await screen.findByText("WideSnap · v1.0.0");
    expect(screen.queryByText("Support development")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /GitHub Sponsors/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Buy me a coffee/i })).not.toBeInTheDocument();

    expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", "https://github.com/aliyilmazco/widesnap");
    expect(screen.getByRole("link", { name: "Report issue" })).toHaveAttribute("href", "https://github.com/aliyilmazco/widesnap/issues");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "https://github.com/aliyilmazco/widesnap/blob/main/PRIVACY.md");
    expect(screen.getByRole("link", { name: "MIT License" })).toHaveAttribute("href", "https://github.com/aliyilmazco/widesnap/blob/main/LICENSE");

    await userEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.getByText("Page 1")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Open preferences" }));

    expect(screen.getByText("Preferences")).toBeInTheDocument();
  });
});
