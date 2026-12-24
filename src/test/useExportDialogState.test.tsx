import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useExportDialogState } from "@/editor/components/useExportDialogState";
import { DEFAULT_SETTINGS, type UserSettings } from "@/shared/storage";
import { ExportFormat } from "@/shared/types";

const storageMocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
}));

vi.mock("@/shared/storage", async () => {
  const actual = await vi.importActual<typeof import("@/shared/storage")>("@/shared/storage");

  return {
    ...actual,
    getSettings: storageMocks.getSettings,
  };
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

describe("useExportDialogState", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    storageMocks.getSettings.mockResolvedValue(makeSettings());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ignores settings from an earlier open after a newer load completes", async () => {
    const staleSettings = createDeferred<UserSettings>();
    const currentSettings = createDeferred<UserSettings>();
    storageMocks.getSettings.mockReturnValueOnce(staleSettings.promise).mockReturnValueOnce(currentSettings.promise);

    const onGeneratePreview = vi.fn().mockResolvedValue(null);
    const { result, rerender } = renderHook(({ isOpen }) => useExportDialogState({ isOpen, onGeneratePreview }), {
      initialProps: { isOpen: true },
    });

    rerender({ isOpen: false });
    rerender({ isOpen: true });

    await act(async () => {
      currentSettings.resolve(
        makeSettings({
          defaultFormat: ExportFormat.WebP,
          jpgQuality: 81,
          webpQuality: 63,
          exportPresentation: "paper",
          exportPadding: 48,
        }),
      );
      await currentSettings.promise;
    });

    expect(result.current.format).toBe(ExportFormat.WebP);
    expect(result.current.quality).toBe(63);
    expect(result.current.presentation).toBe("paper");
    expect(result.current.padding).toBe(48);

    await act(async () => {
      staleSettings.resolve(
        makeSettings({
          defaultFormat: ExportFormat.JPG,
          jpgQuality: 25,
          exportPresentation: "spotlight",
          exportPadding: 96,
        }),
      );
      await staleSettings.promise;
    });

    expect(result.current.format).toBe(ExportFormat.WebP);
    expect(result.current.quality).toBe(63);
    expect(result.current.presentation).toBe("paper");
    expect(result.current.padding).toBe(48);
  });

  it("keeps the newest preview when an older request resolves last", async () => {
    const stalePreview = createDeferred<string | null>();
    const currentPreview = createDeferred<string | null>();
    const onGeneratePreview = vi
      .fn()
      .mockReturnValueOnce(stalePreview.promise)
      .mockReturnValueOnce(currentPreview.promise);

    const { result } = renderHook(() =>
      useExportDialogState({
        isOpen: true,
        onGeneratePreview,
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    act(() => {
      result.current.setPadding(80);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });

    await act(async () => {
      currentPreview.resolve("data:image/png;base64,current");
      await currentPreview.promise;
    });
    expect(result.current.previewUrl).toBe("data:image/png;base64,current");
    expect(result.current.isPreviewLoading).toBe(false);

    await act(async () => {
      stalePreview.resolve("data:image/png;base64,stale");
      await stalePreview.promise;
    });
    expect(result.current.previewUrl).toBe("data:image/png;base64,current");
    expect(result.current.isPreviewLoading).toBe(false);
  });

  it("invalidates an in-flight preview and clears preview state when closed", async () => {
    const preview = createDeferred<string | null>();
    const onGeneratePreview = vi.fn().mockReturnValue(preview.promise);
    const { result, rerender } = renderHook(({ isOpen }) => useExportDialogState({ isOpen, onGeneratePreview }), {
      initialProps: { isOpen: true },
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    expect(result.current.isPreviewLoading).toBe(true);

    rerender({ isOpen: false });
    expect(result.current.previewUrl).toBeNull();
    expect(result.current.isPreviewLoading).toBe(false);

    await act(async () => {
      preview.resolve("data:image/png;base64,late");
      await preview.promise;
    });
    expect(result.current.previewUrl).toBeNull();
    expect(result.current.isPreviewLoading).toBe(false);
  });

  it("starts loading only after the 120 ms debounce", async () => {
    const preview = createDeferred<string | null>();
    const onGeneratePreview = vi.fn().mockReturnValue(preview.promise);
    const { result } = renderHook(() =>
      useExportDialogState({
        isOpen: true,
        onGeneratePreview,
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(119);
    });
    expect(onGeneratePreview).not.toHaveBeenCalled();
    expect(result.current.isPreviewLoading).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(onGeneratePreview).toHaveBeenCalledOnce();
    expect(result.current.isPreviewLoading).toBe(true);

    await act(async () => {
      preview.resolve(null);
      await preview.promise;
    });
    expect(result.current.isPreviewLoading).toBe(false);
  });

  it("clears the current preview and loading state when generation rejects", async () => {
    const rejectedPreview = createDeferred<string | null>();
    const onGeneratePreview = vi.fn().mockReturnValue(rejectedPreview.promise);
    const { result } = renderHook(() =>
      useExportDialogState({
        isOpen: true,
        onGeneratePreview,
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    expect(result.current.isPreviewLoading).toBe(true);

    await act(async () => {
      rejectedPreview.reject(new Error("preview failed"));
      try {
        await rejectedPreview.promise;
      } catch {
        // The hook intentionally converts preview failures into fallback state.
      }
    });

    expect(result.current.previewUrl).toBeNull();
    expect(result.current.isPreviewLoading).toBe(false);
  });
});
