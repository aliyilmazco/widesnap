import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const storageMocks = vi.hoisted(() => ({
  getVideoRecording: vi.fn(),
  deleteVideoRecording: vi.fn(),
}));
const downloadMocks = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
const themeMocks = vi.hoisted(() => ({
  retryThemeSave: vi.fn(),
  theme: "dark" as "dark" | "light",
  themeSaveStatus: "idle" as "idle" | "saving" | "error",
  toggleTheme: vi.fn(),
}));

vi.mock("@/shared/videoStorage", async () => ({
  ...(await vi.importActual<typeof import("@/shared/videoStorage")>("@/shared/videoStorage")),
  getVideoRecording: storageMocks.getVideoRecording,
  deleteVideoRecording: storageMocks.deleteVideoRecording,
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

import { VideoResult } from "@/video-result/VideoResult";

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "?recordingId=video-1");
  URL.createObjectURL = vi.fn(() => "blob:video-preview");
  URL.revokeObjectURL = vi.fn();
  storageMocks.getVideoRecording.mockResolvedValue({
    id: "video-1",
    createdAt: Date.UTC(2026, 7, 6, 12, 0, 0),
    completedAt: Date.UTC(2026, 7, 6, 12, 0, 5),
    title: "Example",
    url: "https://example.com",
    options: { quality: "1080p", includeAudio: false },
    blob: new Blob(["video"], { type: "video/webm" }),
  });
  storageMocks.deleteVideoRecording.mockResolvedValue(undefined);
  downloadMocks.downloadBlob.mockResolvedValue({ downloadId: 42, state: "complete" });
  themeMocks.theme = "dark";
  themeMocks.themeSaveStatus = "idle";
});

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  window.history.replaceState({}, "", "/");
});

describe("VideoResult", () => {
  it("uses the shared theme controller and exposes preference save feedback", async () => {
    themeMocks.themeSaveStatus = "saving";
    const user = userEvent.setup();
    const { container, rerender } = render(<VideoResult />);

    await screen.findByRole("heading", { name: "Your video is ready" });
    const brand = container.querySelector(".video-result-brand");
    const brandImage = brand?.querySelector("img");
    expect(brandImage?.getAttribute("src")).toContain("widesnap-mark.svg");
    expect(brandImage).toHaveAttribute("alt", "");
    expect(brandImage).toHaveAttribute("aria-hidden", "true");
    expect(brandImage).toHaveAttribute("width", "28");
    expect(brandImage).toHaveAttribute("height", "28");
    expect(brand?.querySelector("span")).toHaveAttribute("translate", "no");
    expect(brand?.querySelector("span")).toHaveTextContent("WideSnap");
    expect(screen.getByRole("status")).toHaveTextContent("Saving preferences…");
    await user.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(themeMocks.toggleTheme).toHaveBeenCalledOnce();

    themeMocks.themeSaveStatus = "error";
    rerender(<VideoResult />);
    expect(screen.getByRole("alert")).toHaveTextContent("Preferences were not saved.");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(themeMocks.retryThemeSave).toHaveBeenCalledOnce();
  });

  it("keeps the original until the user decides after a completed download", async () => {
    const user = userEvent.setup();
    render(<VideoResult />);

    await screen.findByRole("heading", { name: "Your video is ready" });
    expect(document.querySelector("video")).toHaveAttribute("src", "blob:video-preview");
    await user.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByRole("alertdialog", { name: "Download complete" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete local copy" })).toHaveClass("danger");
    expect(document.querySelector(".video-result-card")).toHaveAttribute("inert");
    expect(downloadMocks.downloadBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      "widesnap-recording-2026-08-06T12-00-00-000Z.webm",
      { saveAs: false },
    );
    expect(storageMocks.deleteVideoRecording).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Keep until cleanup" }));
    expect(screen.queryByRole("alertdialog", { name: "Download complete" })).not.toBeInTheDocument();
    expect(document.querySelector(".video-result-card")).not.toHaveAttribute("inert");
    expect(storageMocks.deleteVideoRecording).not.toHaveBeenCalled();
  });

  it("deletes the original only after the post-download choice is confirmed", async () => {
    const user = userEvent.setup();
    render(<VideoResult />);

    await screen.findByRole("heading", { name: "Your video is ready" });
    await user.click(screen.getByRole("button", { name: "Download" }));
    await user.click(await screen.findByRole("button", { name: "Delete local copy" }));

    await waitFor(() => expect(storageMocks.deleteVideoRecording).toHaveBeenCalledWith("video-1"));
  });

  it("keeps the original when the download is interrupted or cannot be verified", async () => {
    downloadMocks.downloadBlob.mockResolvedValueOnce({
      downloadId: 42,
      reason: "USER_CANCELED",
      state: "interrupted",
    });
    const user = userEvent.setup();
    render(<VideoResult />);
    await screen.findByRole("heading", { name: "Your video is ready" });
    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The download did not complete. Your original video is still stored locally.",
    );
    expect(storageMocks.deleteVideoRecording).not.toHaveBeenCalled();

    downloadMocks.downloadBlob.mockResolvedValueOnce({ downloadId: 43, state: "unverified" });
    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The download started, but completion could not be verified. Your original video is still stored locally.",
    );
    expect(storageMocks.deleteVideoRecording).not.toHaveBeenCalled();
  });

  it("reports a missing local result and confirms before deleting a loaded result", async () => {
    storageMocks.getVideoRecording.mockResolvedValueOnce(null);
    render(<VideoResult />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This video is no longer available.");

    storageMocks.getVideoRecording.mockResolvedValueOnce({
      id: "video-1", createdAt: 1, completedAt: 2, title: "Example", url: "https://example.com",
      options: { quality: "480p", includeAudio: false }, blob: new Blob(["video"], { type: "video/webm" }),
    });
    const user = userEvent.setup();
    render(<VideoResult />);
    const deleteButton = await screen.findByRole("button", { name: "Delete video" });
    await user.click(deleteButton);
    expect(screen.getByRole("alertdialog", { name: "Delete this video?" })).toBeInTheDocument();
    expect(storageMocks.deleteVideoRecording).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog", { name: "Delete this video?" })).not.toBeInTheDocument();
    expect(deleteButton).toHaveFocus();

    await user.click(deleteButton);
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));
    await waitFor(() => expect(storageMocks.deleteVideoRecording).toHaveBeenCalledWith("video-1"));
  });

  it("opens the local trim editor without removing the original recording", async () => {
    Object.assign(chrome.tabs, { create: vi.fn().mockResolvedValue(undefined) });
    const user = userEvent.setup();
    render(<VideoResult />);

    await screen.findByRole("button", { name: "Edit video" });
    await user.click(screen.getByRole("button", { name: "Edit video" }));

    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: "chrome-extension://mock-id/src/video-editor/index.html?recordingId=video-1",
    });
    expect(storageMocks.deleteVideoRecording).not.toHaveBeenCalled();
  });
});
