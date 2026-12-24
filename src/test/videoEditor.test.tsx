import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const storageMocks = vi.hoisted(() => ({
  deleteVideoRecording: vi.fn(),
  getVideoRecording: vi.fn(),
}));
const themeMocks = vi.hoisted(() => ({
  retryThemeSave: vi.fn(),
  theme: "dark" as "dark" | "light",
  themeSaveStatus: "idle" as "idle" | "saving" | "error",
  toggleTheme: vi.fn(),
}));
const renderMocks = vi.hoisted(() => ({
  renderTrimmedVideo: vi.fn(),
  renderTrimmedGif: vi.fn(),
}));
const downloadMocks = vi.hoisted(() => ({ downloadBlob: vi.fn() }));

vi.mock("@/shared/videoStorage", async () => ({
  ...(await vi.importActual<typeof import("@/shared/videoStorage")>("@/shared/videoStorage")),
  deleteVideoRecording: storageMocks.deleteVideoRecording,
  getVideoRecording: storageMocks.getVideoRecording,
}));
vi.mock("@/video-editor/videoRender", async () => ({
  ...(await vi.importActual<typeof import("@/video-editor/videoRender")>("@/video-editor/videoRender")),
  renderTrimmedVideo: renderMocks.renderTrimmedVideo,
  renderTrimmedGif: renderMocks.renderTrimmedGif,
}));
vi.mock("@/editor/exportDownload", () => ({ downloadBlob: downloadMocks.downloadBlob }));
vi.mock("@/editor/hooks/useEditorTheme", () => ({
  useEditorTheme: () => ({
    theme: themeMocks.theme,
    themeSaveStatus: themeMocks.themeSaveStatus,
    toggleTheme: themeMocks.toggleTheme,
    retryThemeSave: themeMocks.retryThemeSave,
  }),
}));

import { VideoEditor } from "@/video-editor/VideoEditor";

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "?recordingId=video-1");
  URL.createObjectURL = vi.fn(() => "blob:video-editor-preview");
  URL.revokeObjectURL = vi.fn();
  storageMocks.getVideoRecording.mockResolvedValue({
    id: "video-1",
    createdAt: Date.UTC(2026, 7, 6, 12, 0, 0),
    completedAt: Date.UTC(2026, 7, 6, 12, 0, 8),
    title: "Example",
    url: "https://example.com",
    options: { quality: "1080p", includeAudio: true },
    blob: new Blob(["video"], { type: "video/webm" }),
  });
  storageMocks.deleteVideoRecording.mockResolvedValue(undefined);
  themeMocks.theme = "dark";
  themeMocks.themeSaveStatus = "idle";
  renderMocks.renderTrimmedVideo.mockResolvedValue(new Blob(["edited"], { type: "video/webm" }));
  downloadMocks.downloadBlob.mockResolvedValue({ downloadId: 42, state: "complete" });
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
});

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  window.history.replaceState({}, "", "/");
});

describe("VideoEditor", () => {
  it("uses the shared theme controller from the full-screen editor header", async () => {
    const user = userEvent.setup();
    const { container } = render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const brand = container.querySelector(".video-editor-brand");
    const brandImage = brand?.querySelector("img");
    expect(brandImage?.getAttribute("src")).toContain("widesnap-mark.svg");
    expect(brandImage).toHaveAttribute("alt", "");
    expect(brandImage).toHaveAttribute("aria-hidden", "true");
    expect(brandImage).toHaveAttribute("width", "28");
    expect(brandImage).toHaveAttribute("height", "28");
    expect(brand?.querySelector("span")).toHaveAttribute("translate", "no");
    expect(brand?.querySelector("span")).toHaveTextContent("WideSnap");
    await user.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(themeMocks.toggleTheme).toHaveBeenCalledOnce();
  });

  it("presents local recording metadata and keeps the timeline synchronized with trim and playback", async () => {
    const { container } = render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    expect(screen.getByText("Stored locally")).toBeVisible();
    expect(screen.getByText("1080p")).toBeVisible();
    expect(container.querySelector(".video-editor-workspace")).toBeInTheDocument();

    const video = document.querySelector("video")!;
    let currentTime = 0;
    Object.defineProperties(video, {
      duration: { configurable: true, value: 8 },
      currentTime: {
        configurable: true,
        get: () => currentTime,
        set: (value: number) => {
          currentTime = value;
        },
      },
    });
    fireEvent.loadedMetadata(video);
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "7" } });

    currentTime = 3;
    fireEvent.timeUpdate(video);

    const timeline = screen.getByLabelText("Trim range");
    await waitFor(() => {
      expect(timeline).toHaveStyle({
        "--trim-start-percent": "25%",
        "--trim-end-percent": "87.5%",
        "--playhead-percent": "37.5%",
      });
    });
  });

  it("announces render progress and lets the user cancel the active render", async () => {
    const abort = vi.spyOn(AbortController.prototype, "abort");
    renderMocks.renderTrimmedVideo.mockImplementationOnce(({ signal, onProgress }) => {
      onProgress(0.42);
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("Cancelled", "AbortError")));
      });
    });
    const user = userEvent.setup();
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "duration", { configurable: true, value: 8 });
    fireEvent.loadedMetadata(video);
    const trimStart = screen.getByLabelText("Start seconds");
    fireEvent.change(trimStart, { target: { value: "2" } });
    fireEvent.blur(trimStart);
    await user.click(screen.getByRole("button", { name: "Download edited video" }));

    const progress = await screen.findByRole("progressbar");
    expect(progress).toHaveAttribute("aria-valuenow", "42");
    expect(screen.getByRole("radio", { name: "2x" })).toBeDisabled();
    fireEvent.keyDown(window, { key: "[" });
    expect(trimStart).toHaveValue(2);
    await user.click(screen.getByRole("button", { name: "Cancel render" }));

    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    expect(abort).toHaveBeenCalled();
  });

  it("cancels an unfinished duration probe when the editor unmounts", async () => {
    const abort = vi.spyOn(AbortController.prototype, "abort");
    const { unmount } = render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    let currentTime = 0;
    Object.defineProperties(video, {
      duration: { configurable: true, value: Number.POSITIVE_INFINITY },
      currentTime: {
        configurable: true,
        get: () => currentTime,
        set: (value: number) => {
          currentTime = value;
        },
      },
    });

    fireEvent.loadedMetadata(video);
    await waitFor(() => expect(currentTime).toBe(Number.MAX_SAFE_INTEGER));

    unmount();

    expect(abort).toHaveBeenCalledOnce();
  });

  it("resolves MediaRecorder WebM files whose initial duration is Infinity", async () => {
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    let duration = Number.POSITIVE_INFINITY;
    let currentTime = 0;
    Object.defineProperties(video, {
      duration: { configurable: true, get: () => duration },
      currentTime: {
        configurable: true,
        get: () => currentTime,
        set: (value: number) => {
          currentTime = value;
          if (value === Number.MAX_SAFE_INTEGER) {
            duration = 8;
            currentTime = duration;
          }
          queueMicrotask(() => video.dispatchEvent(new Event("seeked")));
        },
      },
    });

    fireEvent.loadedMetadata(video);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Preview trim" })).toBeEnabled();
      expect(screen.getByLabelText("End seconds")).toHaveValue(8);
    });
    expect(currentTime).toBe(0);
  });

  it("carries rounded tenths into the next minute", async () => {
    const { container } = render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "duration", { configurable: true, value: 59.96 });
    fireEvent.loadedMetadata(video);

    await waitFor(() => {
      expect(container.querySelector(".video-editor-trim-header h2")).toHaveTextContent("00:00.0 — 01:00.0");
    });
  });

  it("publishes concise trim drafts for high-precision media durations", async () => {
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "duration", {
      configurable: true,
      value: 2.3746666666666667,
    });
    fireEvent.loadedMetadata(video);

    await waitFor(() => {
      expect((screen.getByLabelText("End seconds") as HTMLInputElement).value).toBe("2.375");
    });

    const endDraft = screen.getByLabelText("End seconds") as HTMLInputElement;
    fireEvent.change(endDraft, { target: { value: "1.23456" } });
    expect(endDraft.value).toBe("1.23456");
    fireEvent.blur(endDraft);
    await waitFor(() => expect(endDraft.value).toBe("1.2"));
  });

  it("renders a separate trimmed WebM without deleting the original result", async () => {
    const user = userEvent.setup();
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "duration", { configurable: true, value: 8 });
    fireEvent.loadedMetadata(video);

    await user.click(screen.getByRole("button", { name: "Preview trim" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Start seconds"));
    await user.type(screen.getByLabelText("Start seconds"), "2");
    await user.clear(screen.getByLabelText("End seconds"));
    await user.type(screen.getByLabelText("End seconds"), "7");
    await user.click(screen.getByLabelText("Keep tab audio"));
    await user.click(screen.getByRole("button", { name: "Download edited video" }));

    await waitFor(() => {
      expect(renderMocks.renderTrimmedVideo).toHaveBeenCalledWith(expect.objectContaining({
        start: 2,
        end: 7,
        includeAudio: false,
      }));
      expect(downloadMocks.downloadBlob).toHaveBeenCalledWith(
        expect.any(Blob),
        "widesnap-recording-2026-08-06T12-00-00-000Z-trimmed.webm",
        { saveAs: false },
      );
    });
  });

  it("reports a missing local recording", async () => {
    storageMocks.getVideoRecording.mockResolvedValueOnce(null);
    render(<VideoEditor />);

    expect(await screen.findByRole("alert")).toHaveTextContent("This video is no longer available.");
  });

  it("keeps browser render failures localized instead of displaying raw implementation errors", async () => {
    renderMocks.renderTrimmedVideo.mockRejectedValueOnce(new Error("Browser-specific MediaRecorder failure"));
    const user = userEvent.setup();
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "duration", { configurable: true, value: 8 });
    fireEvent.loadedMetadata(video);
    await user.click(screen.getByRole("button", { name: "Download edited video" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The edited video could not be rendered. Please try again.",
    );
  });

  it("warns when the edited-video download is interrupted or cannot be verified", async () => {
    downloadMocks.downloadBlob.mockResolvedValueOnce({
      downloadId: 42,
      reason: "USER_CANCELED",
      state: "interrupted",
    });
    const user = userEvent.setup();
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "duration", { configurable: true, value: 8 });
    fireEvent.loadedMetadata(video);
    await user.click(screen.getByRole("button", { name: "Download edited video" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The download did not complete. Your original video is still stored locally.",
    );

    downloadMocks.downloadBlob.mockResolvedValueOnce({ downloadId: 43, state: "unverified" });
    await user.click(screen.getByRole("button", { name: "Download edited video" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The download started, but completion could not be verified. Your original video is still stored locally.",
    );
  });

  it.each([
    ["Start seconds", "2", "0", { start: 0, end: 8 }],
    ["End seconds", "5", "8", { start: 0, end: 8 }],
  ])(
    "cancels the %s draft on Escape without committing it",
    async (label, draft, expectedValue, expectedTrim) => {
      const user = userEvent.setup();
      render(<VideoEditor />);

      await screen.findByRole("heading", { name: "Edit your video" });
      const video = document.querySelector("video")!;
      Object.defineProperty(video, "duration", { configurable: true, value: 8 });
      fireEvent.loadedMetadata(video);
      const field = screen.getByLabelText(label);
      await user.clear(field);
      await user.type(field, draft);
      await user.keyboard("{Escape}");

      expect(field).toHaveValue(Number(expectedValue));
      await user.click(screen.getByRole("button", { name: "Download edited video" }));
      await waitFor(() => {
        expect(renderMocks.renderTrimmedVideo).toHaveBeenCalledWith(expect.objectContaining(expectedTrim));
      });
    },
  );

  it("supports playback speed selection and mark buttons", async () => {
    const user = userEvent.setup();
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    let currentTime = 3.5;
    Object.defineProperties(video, {
      duration: { configurable: true, value: 10 },
      currentTime: { configurable: true, get: () => currentTime, set: (v: number) => { currentTime = v; } },
      playbackRate: { configurable: true, value: 1, writable: true },
    });
    fireEvent.loadedMetadata(video);
    fireEvent.timeUpdate(video);

    // Speed change
    const speedGroup = screen.getByRole("radiogroup", { name: "Speed" });
    const speed2x = screen.getByRole("radio", { name: "2x" });
    expect(speedGroup).toContainElement(speed2x);
    expect(screen.getByRole("radio", { name: "1x" })).toHaveAttribute("aria-checked", "true");
    await user.click(speed2x);
    expect(video.playbackRate).toBe(2);
    expect(speed2x).toHaveClass("active");
    expect(speed2x).toHaveAttribute("aria-checked", "true");

    // Mark in (Set start)
    const setStartBtn = screen.getByRole("button", { name: "Set start ( [ )" });
    await user.click(setStartBtn);
    expect(screen.getByLabelText("Start seconds")).toHaveValue(3.5);

    // Mark out (Set end) via keyboard shortcut
    currentTime = 8.5;
    fireEvent.timeUpdate(video);
    fireEvent.keyDown(window, { key: "]" });
    expect(screen.getByLabelText("End seconds")).toHaveValue(8.5);

    // Step playhead forward via Alt+ArrowRight
    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });
    expect(currentTime).toBeCloseTo(8.6);

    // Volume adjustment
    const volumeSlider = screen.getByLabelText("Volume").querySelector('input[type="range"]') as HTMLInputElement;
    fireEvent.change(volumeSlider, { target: { value: "1.2" } });
    expect(screen.getByText("120%")).toBeInTheDocument();


    await user.click(screen.getByRole("button", { name: "Download edited video" }));
    await waitFor(() => {
      expect(renderMocks.renderTrimmedVideo).toHaveBeenCalledWith(expect.objectContaining({
        volume: 1.2,
        playbackRate: 2,
      }));
    });
  });

  it("downloads the edited recording as an animated GIF", async () => {
    const user = userEvent.setup();
    renderMocks.renderTrimmedGif.mockResolvedValueOnce(new Blob(["gif-data"], { type: "image/gif" }));
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperties(video, {
      duration: { configurable: true, value: 8 },
    });
    fireEvent.loadedMetadata(video);

    const gifButton = await screen.findByRole("button", { name: "Download GIF" });
    await user.click(gifButton);

    await waitFor(() => {
      expect(renderMocks.renderTrimmedGif).toHaveBeenCalled();
      expect(downloadMocks.downloadBlob).toHaveBeenCalledWith(
        expect.any(Blob),
        expect.stringMatching(/\.gif$/),
        { saveAs: false },
      );
    });
  });

  it("disables GIF export and explains the limit for selections over 15 seconds", async () => {
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperty(video, "duration", { configurable: true, value: 20 });
    fireEvent.loadedMetadata(video);

    expect(screen.getByRole("button", { name: "Download GIF" })).toBeDisabled();
    expect(screen.getByText("GIF export is limited to 15 seconds per clip.")).toBeVisible();
  });

  it("toggles loop playback and seeks back to trim start when loop is enabled", async () => {
    const user = userEvent.setup();
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    let currentTime = 0;
    const play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperties(video, {
      duration: { configurable: true, value: 10 },
      paused: { configurable: true, value: false },
      currentTime: {
        configurable: true,
        get: () => currentTime,
        set: (value: number) => {
          currentTime = value;
        },
      },
      play: { configurable: true, value: play },
    });
    fireEvent.loadedMetadata(video);

    const loopBtn = screen.getByRole("button", { name: "Loop" });
    expect(loopBtn).not.toHaveClass("active");
    expect(loopBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(loopBtn);
    expect(loopBtn).toHaveClass("active");
    expect(loopBtn).toHaveAttribute("aria-pressed", "true");

    currentTime = 10;
    fireEvent.timeUpdate(video);

    expect(currentTime).toBe(0);
    expect(play).toHaveBeenCalled();
  });

  it("resets every non-destructive edit choice to the original recording", async () => {
    const user = userEvent.setup();
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    const video = document.querySelector("video")!;
    Object.defineProperties(video, {
      duration: { configurable: true, value: 10 },
      playbackRate: { configurable: true, value: 1, writable: true },
      currentTime: { configurable: true, value: 4, writable: true },
      volume: { configurable: true, value: 1, writable: true },
    });
    fireEvent.loadedMetadata(video);
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "8" } });
    await user.click(screen.getByRole("radio", { name: "2x" }));
    await user.click(screen.getByLabelText("Keep tab audio"));
    await user.click(screen.getByRole("button", { name: "Loop" }));

    await user.click(screen.getByRole("button", { name: "Reset edits" }));

    expect(screen.getByLabelText("Start seconds")).toHaveValue(0);
    expect(screen.getByLabelText("End seconds")).toHaveValue(10);
    expect(screen.getByRole("radio", { name: "1x" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Keep tab audio")).toBeChecked();
    expect(screen.getByRole("button", { name: "Loop" })).toHaveAttribute("aria-pressed", "false");
    expect(video.currentTime).toBe(0);
    expect(video.playbackRate).toBe(1);
  });

  it("downloads and permanently deletes the untouched original from the editor", async () => {
    const user = userEvent.setup();
    render(<VideoEditor />);

    await screen.findByRole("heading", { name: "Edit your video" });
    await user.click(screen.getByRole("button", { name: "Download original" }));

    expect(downloadMocks.downloadBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      "widesnap-recording-2026-08-06T12-00-00-000Z.webm",
      { saveAs: false },
    );
    expect(screen.getByRole("alertdialog", { name: "Download complete" })).toBeInTheDocument();
    expect(document.querySelector(".video-editor-card")).toHaveAttribute("inert");
    await user.click(screen.getByRole("button", { name: "Keep until cleanup" }));
    expect(document.querySelector(".video-editor-card")).not.toHaveAttribute("inert");

    await user.click(screen.getByRole("button", { name: "Delete video" }));
    expect(screen.getByRole("alertdialog", { name: "Delete this video?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));

    await waitFor(() => expect(storageMocks.deleteVideoRecording).toHaveBeenCalledWith("video-1"));
    expect(await screen.findByRole("alert")).toHaveTextContent("This video is no longer available.");
  });
});
