/// <reference types="node" />

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AboutView } from "@/popup/AboutView";
import { PopupHeader } from "@/popup/PopupHeader";
import { PopupRecentVideos } from "@/popup/PopupRecentVideos";
import { PopupSettingsView } from "@/popup/PopupSettingsView";
import { ColorField } from "@/editor/components/layerInspectorFields";
import { DEFAULT_SETTINGS } from "@/shared/storage";
import type { VideoRecordingSummary } from "@/shared/videoStorage";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("Web Interface Guidelines contracts", () => {
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(window, "EyeDropper");
  });

  it.each([
    "src/popup/index.html",
    "src/editor/index.html",
    "src/video-editor/index.html",
    "src/video-result/index.html",
  ])("declares a theme color for %s before React starts", (path) => {
    expect(read(path)).toMatch(/<meta name="theme-color" content="#091321" \/>/);
  });

  it("uses one level-one heading on each popup view", () => {
    render(
      <PopupHeader
        theme="dark"
        onAboutOpen={vi.fn()}
        onSettingsOpen={vi.fn()}
        onThemeToggle={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "WideSnap" })).toBeInTheDocument();
    cleanup();

    render(
      <PopupSettingsView
        settings={{ ...DEFAULT_SETTINGS, theme: "dark" }}
        historyCount={0}
        draftCount={0}
        preferenceSaveStatus="idle"
        onBack={vi.fn()}
        onUpdatePreferences={vi.fn().mockResolvedValue(undefined)}
        onRetryPreferences={vi.fn().mockResolvedValue(undefined)}
        onClearHistory={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Preferences" })).toBeInTheDocument();
    cleanup();

    render(<AboutView onBack={vi.fn()} />);
    expect(screen.getByRole("heading", { level: 1, name: /WideSnap · v/ })).toBeInTheDocument();
  });

  it("reserves intrinsic space for popup brand and recording images", () => {
    const { container: header } = render(
      <PopupHeader
        theme="dark"
        onAboutOpen={vi.fn()}
        onSettingsOpen={vi.fn()}
        onThemeToggle={vi.fn()}
      />,
    );
    expect(header.querySelector(".popup-logo-mark")).toHaveAttribute("width", "40");
    expect(header.querySelector(".popup-logo-mark")).toHaveAttribute("height", "40");
    cleanup();

    const { container: about } = render(<AboutView onBack={vi.fn()} />);
    expect(about.querySelector(".popup-about-mark")).toHaveAttribute("width", "40");
    expect(about.querySelector(".popup-about-mark")).toHaveAttribute("height", "40");
    cleanup();

    const recording = {
      id: "video-1",
      title: "Demo recording",
      createdAt: 1_710_000_000_000,
      completedAt: 1_710_000_001_000,
      thumbnailUrl: "data:image/png;base64,thumb",
      options: { quality: "1080p", includeAudio: false },
    } as VideoRecordingSummary;
    const { container: videos } = render(
      <PopupRecentVideos recordings={[recording]} onOpenRecording={vi.fn()} />,
    );
    expect(videos.querySelector(".popup-recent-video-thumb")).toHaveAttribute("width", "42");
    expect(videos.querySelector(".popup-recent-video-thumb")).toHaveAttribute("height", "26");
  });

  it("hides decorative icons inside already-labelled controls", () => {
    const { container: about } = render(<AboutView onBack={vi.fn()} />);
    expect(about.querySelector(".popup-settings-back svg")).toHaveAttribute("aria-hidden", "true");
    cleanup();

    Object.defineProperty(window, "EyeDropper", {
      configurable: true,
      value: class EyeDropper {},
    });
    render(<ColorField label="Color" value="#f97316" onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Pick color from screen" }).querySelector("svg"))
      .toHaveAttribute("aria-hidden", "true");
  });
});
