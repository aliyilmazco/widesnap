import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportFormat } from "@/shared/types";
import {
  applyTheme,
  DEFAULT_SETTINGS,
  getSettings,
  getSystemTheme,
  getTheme,
  resolveTheme,
  saveSettings,
  setTheme,
  watchSystemTheme,
} from "@/shared/storage";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("storage settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("merges stored values with defaults", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      settings: {
        defaultFormat: ExportFormat.WebP,
        scrollDelay: 180,
        exportPresentation: "paper",
      },
    });

    const settings = await getSettings();

    expect(settings.defaultFormat).toBe(ExportFormat.WebP);
    expect(settings.scrollDelay).toBe(180);
    expect(settings.exportPresentation).toBe("paper");
    expect(settings.exportPadding).toBe(72);
    expect(settings.jpgQuality).toBe(90);
  });

  it("saveSettings preserves existing values and overrides provided ones", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      settings: {
        defaultFormat: ExportFormat.PNG,
        jpgQuality: 92,
        webpQuality: 80,
        scrollDelay: 140,
        exportPresentation: "studio",
        exportPadding: 88,
        theme: "dark",
        themeExplicitlySet: true,
      },
    });

    await saveSettings({
      defaultFormat: ExportFormat.PDF,
      exportPresentation: "raw",
      exportPadding: 16,
    });

    expect(chrome.storage.sync.set).toHaveBeenCalledWith({
      settings: {
        defaultFormat: ExportFormat.PDF,
        jpgQuality: 92,
        webpQuality: 80,
        scrollDelay: 140,
        exportPresentation: "raw",
        exportPadding: 16,
        theme: "dark",
        themeExplicitlySet: true,
        showFocusedCaptureInfo: true,
        showRecentCaptures: true,
        videoQuality: "1080p",
        videoIncludeAudio: false,
      },
    });
  });

  it("falls back to defaults when nothing is stored", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({});

    const settings = await getSettings();

    expect(settings).toEqual({
      defaultFormat: ExportFormat.PNG,
      jpgQuality: 90,
      webpQuality: 85,
      scrollDelay: 100,
      exportPresentation: "studio",
      exportPadding: 72,
      theme: "system",
      themeExplicitlySet: false,
      showFocusedCaptureInfo: true,
      showRecentCaptures: true,
      videoQuality: "1080p",
      videoIncludeAudio: false,
    });
  });

  it("serializes overlapping settings writes", async () => {
    const firstWrite = createDeferred<void>();
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      settings: { theme: "dark" },
    });
    (chrome.storage.sync.set as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(firstWrite.promise)
      .mockResolvedValueOnce(undefined);

    const firstSave = saveSettings({ jpgQuality: 72 });
    const secondSave = saveSettings({ scrollDelay: 220 });
    await vi.waitFor(() => {
      expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
    });

    firstWrite.resolve();
    await firstSave;
    await secondSave;

    expect(chrome.storage.sync.set).toHaveBeenCalledTimes(2);
    expect(chrome.storage.sync.set).toHaveBeenLastCalledWith({
      settings: expect.objectContaining({ scrollDelay: 220 }),
    });
  });

  it("continues the settings queue after a rejected write", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      settings: { theme: "dark" },
    });
    (chrome.storage.sync.set as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("sync unavailable"))
      .mockResolvedValueOnce(undefined);

    await expect(saveSettings({ jpgQuality: 65 })).rejects.toThrow("sync unavailable");
    await expect(saveSettings({ jpgQuality: 75 })).resolves.toBeUndefined();

    expect(chrome.storage.sync.set).toHaveBeenCalledTimes(2);
  });
});

describe("storage theme helpers", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    document.body.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-theme");
    document.head.querySelector('meta[name="theme-color"]')?.remove();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: originalMatchMedia,
    });
  });

  it("getTheme returns the stored theme", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      settings: { theme: "light" },
    });

    await expect(getTheme()).resolves.toBe("light");
  });

  it("migrates ambiguous legacy dark defaults back to the browser theme", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      settings: { theme: "dark", exportPadding: 40 },
    });

    await expect(getSettings()).resolves.toEqual(expect.objectContaining({
      theme: "system",
      themeExplicitlySet: false,
      exportPadding: 40,
    }));
  });

  it("preserves legacy light and marked dark as explicit choices", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ settings: { theme: "light" } })
      .mockResolvedValueOnce({ settings: { theme: "dark", themeExplicitlySet: true } });

    await expect(getSettings()).resolves.toEqual(expect.objectContaining({
      theme: "light",
      themeExplicitlySet: true,
    }));
    await expect(getSettings()).resolves.toEqual(expect.objectContaining({
      theme: "dark",
      themeExplicitlySet: true,
    }));
  });

  it("follows the browser color scheme when no theme was selected", async () => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    let matches = true;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({
        get matches() { return matches; },
        media: "(prefers-color-scheme: dark)",
        onchange: null,
        addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({});

    await expect(getTheme()).resolves.toBe("dark");
    expect(DEFAULT_SETTINGS.theme).toBe("system");
    expect(getSystemTheme()).toBe("dark");
    expect(resolveTheme("system")).toBe("dark");

    const observed: string[] = [];
    const unsubscribe = watchSystemTheme((theme) => observed.push(theme));
    matches = false;
    listeners.forEach((listener) => listener({ matches: false } as MediaQueryListEvent));

    expect(observed).toEqual(["light"]);
    unsubscribe();
    expect(listeners).toHaveLength(0);
  });

  it("setTheme persists the theme while preserving other settings", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      settings: { jpgQuality: 77, theme: "dark" },
    });

    await setTheme("light");

    expect(chrome.storage.sync.set).toHaveBeenCalledWith({
      settings: expect.objectContaining({
        jpgQuality: 77,
        theme: "light",
        themeExplicitlySet: true,
      }),
    });
  });

  it("applyTheme synchronizes document surfaces and browser chrome", () => {
    const themeColor = document.createElement("meta");
    themeColor.name = "theme-color";
    document.head.append(themeColor);

    applyTheme("light");
    expect(document.body.getAttribute("data-theme")).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(themeColor.content).toBe("#edf1f5");

    applyTheme("dark");
    expect(document.body.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(themeColor.content).toBe("#091321");
  });
});
