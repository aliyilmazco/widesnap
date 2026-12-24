import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, expect, it, beforeEach, vi } from "vitest";
import { normalizeToolSettings, useEditorStore } from "@/editor/hooks/useEditorStore";
import {
  EDITOR_TOOL_SETTINGS_STORAGE_KEY,
  loadStoredToolSettings,
  patchStoredToolSettings,
} from "@/editor/toolSettingsStorage";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

describe("useEditorStore", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.clearAllMocks();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    });
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({});
    (chrome.storage.sync.set as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
  });

  it("normalizes invalid persisted tool settings from Chrome sync storage", async () => {
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: {
        strokeColor: "bad",
        fillColor: "#00ff00",
        strokeWidth: -5,
        fontSize: 999,
        opacity: 99,
        highlightOpacity: 0.01,
        blurIntensity: 2,
        markerRadius: 4,
      },
    });

    const { result } = renderHook(() => useEditorStore());

    await waitFor(() => {
      expect(result.current.toolSettings).toEqual({
        strokeColor: "#FF0000",
        fillColor: "#00ff00",
        strokeWidth: 1,
        fontSize: 120,
        fontFamily: "sans-serif",
        opacity: 1,
        highlightOpacity: 0.1,
        blurIntensity: 4,
        blurMode: "pixelate",
        markerRadius: 8,
        spotlightOpacity: 0.6,
        spotlightRadius: 8,
        magnifierZoom: 2,
        magnifierRadius: 50,
        stampKind: "check",
        stampRadius: 28,
        textBackgroundFill: "transparent",
        textBackgroundPadding: 6,
        textBackgroundRadius: 4,
        textBackgroundOpacity: 1,
      });
    });
  });

  it("persists normalized tool settings after updates", async () => {
    const { result } = renderHook(() => useEditorStore());

    act(() => {
      result.current.updateToolSettings({
        strokeWidth: 100,
        fillColor: "not-a-color",
      });
    });

    expect(result.current.toolSettings.strokeWidth).toBe(20);
    expect(result.current.toolSettings.fillColor).toBe("transparent");
    await waitFor(() => {
      expect(chrome.storage.sync.set).toHaveBeenCalledWith({
        [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: expect.objectContaining({
          strokeWidth: 20,
          fillColor: "transparent",
        }),
      });
    });
  });

  it("syncs and restores the selected marker radius", async () => {
    const syncedState: Record<string, unknown> = {};
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockImplementation(
      async () => ({ ...syncedState }),
    );
    (chrome.storage.sync.set as ReturnType<typeof vi.fn>).mockImplementation(
      async (values: Record<string, unknown>) => {
        Object.assign(syncedState, values);
      },
    );

    const firstEditor = renderHook(() => useEditorStore());
    await waitFor(() => expect(chrome.storage.sync.get).toHaveBeenCalled());

    act(() => {
      firstEditor.result.current.updateToolSettings({ markerRadius: 24 });
    });

    await waitFor(() => {
      expect(chrome.storage.sync.set).toHaveBeenCalledWith({
        [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: expect.objectContaining({ markerRadius: 24 }),
      });
    });
    firstEditor.unmount();

    const restoredEditor = renderHook(() => useEditorStore());
    await waitFor(() => {
      expect(restoredEditor.result.current.toolSettings.markerRadius).toBe(24);
    });
  });

  it("serializes rapid tool-setting writes in invocation order", async () => {
    const firstWrite = deferred<void>();
    const syncedState: Record<string, unknown> = {};
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockImplementation(
      async () => ({ ...syncedState }),
    );
    (chrome.storage.sync.set as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(async (values: Record<string, unknown>) => {
        await firstWrite.promise;
        Object.assign(syncedState, values);
      })
      .mockImplementationOnce(async (values: Record<string, unknown>) => {
        Object.assign(syncedState, values);
      });
    const { result } = renderHook(() => useEditorStore());
    await waitFor(() => expect(chrome.storage.sync.get).toHaveBeenCalled());

    act(() => {
      result.current.updateToolSettings({ strokeWidth: 5 });
      result.current.updateToolSettings({ opacity: 0.5 });
    });

    await waitFor(() => expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1));
    expect(result.current.toolSettingsSaveStatus).toBe("saving");

    await act(async () => {
      firstWrite.resolve();
      await firstWrite.promise;
    });

    await waitFor(() => expect(chrome.storage.sync.set).toHaveBeenCalledTimes(2));
    expect(chrome.storage.sync.set).toHaveBeenLastCalledWith({
      [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: expect.objectContaining({
        strokeWidth: 5,
        opacity: 0.5,
      }),
    });
    await waitFor(() => expect(result.current.toolSettingsSaveStatus).toBe("idle"));
  });

  it("merges independent editor-tab patches without reverting either field", async () => {
    const syncedState: Record<string, unknown> = {
      [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: {
        strokeColor: "#FF0000",
        fillColor: "transparent",
        strokeWidth: 3,
        fontSize: 20,
        opacity: 1,
        highlightOpacity: 0.28,
        blurIntensity: 10,
      },
    };
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockImplementation(
      async () => ({ ...syncedState }),
    );
    (chrome.storage.sync.set as ReturnType<typeof vi.fn>).mockImplementation(
      async (values: Record<string, unknown>) => {
        Object.assign(syncedState, values);
      },
    );

    await Promise.all([
      patchStoredToolSettings({ strokeColor: "#123456" }),
      patchStoredToolSettings({ fontSize: 48 }),
    ]);

    expect(syncedState[EDITOR_TOOL_SETTINGS_STORAGE_KEY]).toEqual(
      expect.objectContaining({
        strokeColor: "#123456",
        fontSize: 48,
      }),
    );
  });

  it("rebases an early setting change onto the delayed stored snapshot", async () => {
    const settingsRead = deferred<Record<string, unknown>>();
    (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockReturnValue(settingsRead.promise);
    const { result } = renderHook(() => useEditorStore());

    act(() => {
      result.current.updateToolSettings({ strokeWidth: 9 });
    });
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();

    await act(async () => {
      settingsRead.resolve({
        [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: {
          strokeColor: "#123456",
          fillColor: "#abcdef",
          strokeWidth: 4,
          fontSize: 36,
          opacity: 0.75,
          highlightOpacity: 0.4,
          blurIntensity: 18,
        },
      });
      await settingsRead.promise;
    });

    await waitFor(() => expect(chrome.storage.sync.set).toHaveBeenCalledOnce());
    expect(result.current.toolSettings).toMatchObject({
      strokeColor: "#123456",
      fillColor: "#abcdef",
      strokeWidth: 9,
      fontSize: 36,
      opacity: 0.75,
      highlightOpacity: 0.4,
      blurIntensity: 18,
    });
    expect(chrome.storage.sync.set).toHaveBeenCalledWith({
      [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: expect.objectContaining({
        strokeColor: "#123456",
        strokeWidth: 9,
        fontSize: 36,
      }),
    });
  });

  it("surfaces a failed tool-settings write and retries the latest snapshot", async () => {
    (chrome.storage.sync.set as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("sync unavailable"))
      .mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useEditorStore());
    await waitFor(() => expect(chrome.storage.sync.get).toHaveBeenCalled());

    act(() => {
      result.current.updateToolSettings({ strokeWidth: 7 });
    });

    await waitFor(() => expect(result.current.toolSettingsSaveStatus).toBe("error"));

    await act(async () => {
      await result.current.retryToolSettingsSave();
    });

    expect(chrome.storage.sync.set).toHaveBeenLastCalledWith({
      [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: expect.objectContaining({
        strokeWidth: 7,
      }),
    });
    expect(result.current.toolSettingsSaveStatus).toBe("idle");
  });

  it("migrates legacy localStorage tool settings into Chrome sync storage", async () => {
    localStorage.setItem(EDITOR_TOOL_SETTINGS_STORAGE_KEY, JSON.stringify({
      strokeColor: "#123456",
      fillColor: "not-a-color",
      strokeWidth: 100,
    }));

    const settings = await loadStoredToolSettings();

    expect(settings).toMatchObject({
      strokeColor: "#123456",
      fillColor: "transparent",
      strokeWidth: 20,
    });
    expect(chrome.storage.sync.set).toHaveBeenCalledWith({
      [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: expect.objectContaining({
        strokeColor: "#123456",
        fillColor: "transparent",
        strokeWidth: 20,
      }),
    });
    expect(localStorage.getItem(EDITOR_TOOL_SETTINGS_STORAGE_KEY)).toBeNull();
  });

  it("exports a reusable tool-settings normalizer", () => {
    expect(normalizeToolSettings({
      strokeColor: "#123456",
      fillColor: "transparent",
      strokeWidth: 6,
      fontSize: 24,
      opacity: 0.5,
      highlightOpacity: 0.3,
      blurIntensity: 12,
      blurMode: "blur",
      markerRadius: 16,
    })).toEqual({
      strokeColor: "#123456",
      fillColor: "transparent",
      strokeWidth: 6,
      fontSize: 24,
      fontFamily: "sans-serif",
      opacity: 0.5,
      highlightOpacity: 0.3,
      blurIntensity: 12,
      blurMode: "blur",
      markerRadius: 16,
      spotlightOpacity: 0.6,
      spotlightRadius: 8,
      magnifierZoom: 2,
      magnifierRadius: 50,
      stampKind: "check",
      stampRadius: 28,
      textBackgroundFill: "transparent",
      textBackgroundPadding: 6,
      textBackgroundRadius: 4,
      textBackgroundOpacity: 1,
    });
  });

  it("treats non-object persisted payloads as defaults", () => {
    expect(normalizeToolSettings(null)).toEqual({
      strokeColor: "#FF0000",
      fillColor: "transparent",
      strokeWidth: 3,
      fontSize: 20,
      fontFamily: "sans-serif",
      opacity: 1,
      highlightOpacity: 0.28,
      blurIntensity: 10,
      blurMode: "pixelate",
      markerRadius: 16,
      spotlightOpacity: 0.6,
      spotlightRadius: 8,
      magnifierZoom: 2,
      magnifierRadius: 50,
      stampKind: "check",
      stampRadius: 28,
      textBackgroundFill: "transparent",
      textBackgroundPadding: 6,
      textBackgroundRadius: 4,
      textBackgroundOpacity: 1,
    });
  });
});
