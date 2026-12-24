import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useEditorTheme } from "@/editor/hooks/useEditorTheme";
import type { Theme, UserSettings } from "@/shared/storage";

const storageMocks = vi.hoisted(() => ({
  applyTheme: vi.fn(),
  getSettings: vi.fn(),
  resolveTheme: vi.fn((preference: string) => preference === "system" ? "dark" : preference),
  setTheme: vi.fn(),
  watchSystemTheme: vi.fn((_listener: (theme: Theme) => void) => vi.fn()),
}));

vi.mock("@/shared/storage", () => ({
  applyTheme: storageMocks.applyTheme,
  getSettings: storageMocks.getSettings,
  resolveTheme: storageMocks.resolveTheme,
  setTheme: storageMocks.setTheme,
  watchSystemTheme: storageMocks.watchSystemTheme,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

describe("useEditorTheme", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageMocks.getSettings.mockResolvedValue({ theme: "dark" });
    storageMocks.resolveTheme.mockImplementation((preference: string) => preference === "system" ? "dark" : preference);
    storageMocks.watchSystemTheme.mockReturnValue(vi.fn());
    storageMocks.setTheme.mockResolvedValue(undefined);
  });

  it("does not let a delayed initial read overwrite an early toggle", async () => {
    const initialSettings = deferred<UserSettings>();
    storageMocks.getSettings.mockReturnValue(initialSettings.promise);
    const { result } = renderHook(() => useEditorTheme());

    await act(async () => {
      await result.current.toggleTheme();
    });
    expect(result.current.theme).toBe("light");

    await act(async () => {
      initialSettings.resolve({ theme: "dark" } as UserSettings);
      await initialSettings.promise;
    });

    expect(result.current.theme).toBe("light");
    expect(storageMocks.applyTheme).not.toHaveBeenLastCalledWith("dark");
  });

  it("applies the resolved browser theme even when settings cannot be read", async () => {
    storageMocks.resolveTheme.mockImplementation((preference: string) => preference === "system" ? "light" : preference);
    storageMocks.getSettings.mockRejectedValueOnce(new Error("sync unavailable"));

    const { result } = renderHook(() => useEditorTheme());

    expect(result.current.theme).toBe("light");
    expect(storageMocks.applyTheme).toHaveBeenCalledWith("light");
    await waitFor(() => expect(storageMocks.getSettings).toHaveBeenCalledOnce());
  });

  it("surfaces a failed write and retries the optimistic theme", async () => {
    storageMocks.setTheme
      .mockRejectedValueOnce(new Error("sync unavailable"))
      .mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useEditorTheme());
    await waitFor(() => expect(storageMocks.getSettings).toHaveBeenCalledOnce());

    await act(async () => {
      await result.current.toggleTheme();
    });

    expect(result.current.theme).toBe("light");
    expect(result.current.themeSaveStatus).toBe("error");

    await act(async () => {
      await result.current.retryThemeSave();
    });

    expect(storageMocks.setTheme).toHaveBeenLastCalledWith("light");
    expect(result.current.themeSaveStatus).toBe("idle");
  });

  it("tracks browser theme changes until the user explicitly chooses a theme", async () => {
    let publishSystemTheme: ((theme: Theme) => void) | null = null;
    const unsubscribe = vi.fn();
    storageMocks.getSettings.mockResolvedValue({ theme: "system" });
    storageMocks.resolveTheme.mockReturnValue("dark");
    storageMocks.watchSystemTheme.mockImplementation((listener: (theme: Theme) => void) => {
      publishSystemTheme = listener;
      return unsubscribe;
    });
    const { result } = renderHook(() => useEditorTheme());

    await waitFor(() => expect(storageMocks.watchSystemTheme).toHaveBeenCalledOnce());
    act(() => publishSystemTheme?.("light"));
    expect(result.current.theme).toBe("light");
    expect(storageMocks.applyTheme).toHaveBeenLastCalledWith("light");

    await act(async () => {
      await result.current.toggleTheme();
    });
    expect(storageMocks.setTheme).toHaveBeenCalledWith("dark");
    expect(unsubscribe).toHaveBeenCalled();
  });
});
