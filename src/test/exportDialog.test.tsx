import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExportDialog } from "@/editor/components/ExportDialog";
import { ExportFormat } from "@/shared/types";

const storageMocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
}));

vi.mock("@/shared/storage", async () => {
  const actual = await vi.importActual<typeof import("@/shared/storage")>("@/shared/storage");

  return {
    ...actual,
    getSettings: storageMocks.getSettings,
    saveSettings: storageMocks.saveSettings,
  };
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

describe("ExportDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageMocks.getSettings.mockResolvedValue({
      defaultFormat: ExportFormat.PNG,
      jpgQuality: 82,
      webpQuality: 76,
      scrollDelay: 100,
      exportPresentation: "studio",
      exportPadding: 72,
      theme: "dark",
      showRecentCaptures: true,
    });
    storageMocks.saveSettings.mockResolvedValue(undefined);
  });

  it("loads saved settings and generates a debounced preview", async () => {
    storageMocks.getSettings.mockResolvedValue({
      defaultFormat: ExportFormat.WebP,
      jpgQuality: 80,
      webpQuality: 64,
      scrollDelay: 100,
      exportPresentation: "paper",
      exportPadding: 64,
      theme: "dark",
      showRecentCaptures: true,
    });
    const onGeneratePreview = vi.fn().mockResolvedValue("data:image/png;base64,preview");

    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 1280, height: 720 }}
        onClose={vi.fn()}
        onGeneratePreview={onGeneratePreview}
        onExport={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(onGeneratePreview).toHaveBeenCalledWith({ presentation: "paper", padding: 64 });
    });
    const preview = await screen.findByAltText("Rendered export preview");
    expect(preview).toHaveAttribute(
      "src",
      "data:image/png;base64,preview"
    );
    expect(preview).toHaveAttribute("width", "1408");
    expect(preview).toHaveAttribute("height", "848");
    expect(screen.getByRole("button", { name: "WEBP" })).toHaveClass("selected");
    expect(screen.getByText("Quality: 64%")).toBeInTheDocument();
  });

  it("saves settings and shows export errors without closing the dialog", async () => {
    storageMocks.getSettings.mockResolvedValue({
      defaultFormat: ExportFormat.JPG,
      jpgQuality: 82,
      webpQuality: 76,
      scrollDelay: 100,
      exportPresentation: "studio",
      exportPadding: 72,
      theme: "dark",
      showRecentCaptures: true,
    });
    const onExport = vi.fn().mockRejectedValue(new Error("Export blocked"));

    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 1280, height: 720 }}
        onClose={vi.fn()}
        onGeneratePreview={vi.fn().mockResolvedValue(null)}
        onExport={onExport}
      />
    );

    await screen.findByText("Quality: 82%");
    fireEvent.change(screen.getByDisplayValue(/^screenshot-/), { target: { value: "review-shot" } });
    const download = screen.getByRole("button", { name: "Download" });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);

    await waitFor(() => {
      expect(storageMocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
        defaultFormat: ExportFormat.JPG,
        exportPresentation: "studio",
        exportPadding: 72,
      }));
    });
    expect(onExport).toHaveBeenCalledWith(
      ExportFormat.JPG,
      82,
      "review-shot",
      { presentation: "studio", padding: 72 }
    );
    expect(await screen.findByText("Export blocked")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Export Screenshot" })).toBeInTheDocument();
  });

  it("keeps fallback preview status when preview rendering fails", async () => {
    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 0, height: 0 }}
        onClose={vi.fn()}
        onGeneratePreview={vi.fn().mockRejectedValue(new Error("Preview failed"))}
        onExport={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Fallback")).toBeInTheDocument();
    });
    expect(screen.getAllByText("1440 × 900").length).toBeGreaterThan(0);
  });

  it("uses compact frame options without decorative preview metadata", async () => {
    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 1280, height: 720 }}
        onClose={vi.fn()}
        onGeneratePreview={vi.fn().mockResolvedValue(null)}
        onExport={vi.fn()}
      />,
    );

    expect(await screen.findByRole("group", { name: /Frame Presets/i })).toBeInTheDocument();
    expect(document.querySelector(".export-preview-chip-row")).not.toBeInTheDocument();
    expect(screen.queryByText("Source")).not.toBeInTheDocument();
    expect(screen.queryByText("Best when you need the clean canvas only.")).not.toBeInTheDocument();
    expect(screen.queryByText("Places the capture on a polished gradient stage with depth and shadow.")).not.toBeInTheDocument();
  });

  it("keeps exact presentation and padding values when a compact frame is selected", async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);
    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 1280, height: 720 }}
        onClose={vi.fn()}
        onGeneratePreview={vi.fn().mockResolvedValue(null)}
        onExport={onExport}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Social Card/ }));
    const download = screen.getByRole("button", { name: "Download" });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);

    await waitFor(() => {
      expect(onExport).toHaveBeenCalledWith(
        ExportFormat.PNG,
        90,
        expect.stringMatching(/^screenshot-/),
        { presentation: "studio", padding: 88 },
      );
    });
  });

  it("exports and closes even when saving export preferences fails", async () => {
    storageMocks.saveSettings.mockRejectedValue(new Error("sync unavailable"));
    const onClose = vi.fn();
    const onExport = vi.fn().mockResolvedValue(undefined);

    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 1280, height: 720 }}
        onClose={onClose}
        onGeneratePreview={vi.fn().mockResolvedValue(null)}
        onExport={onExport}
      />
    );

    const download = await screen.findByRole("button", { name: "Download" });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);

    await waitFor(() => expect(onExport).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("disables download but still lets Escape close while the Stage preview is rendering", async () => {
    let resolvePreview!: (value: string | null) => void;
    const preview = new Promise<string | null>((resolve) => {
      resolvePreview = resolve;
    });
    const onClose = vi.fn();

    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 1280, height: 720 }}
        onClose={onClose}
        onGeneratePreview={vi.fn().mockReturnValue(preview)}
        onExport={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
    });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    resolvePreview(null);
    await act(async () => {
      await preview;
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not overwrite early user input when settings load late", async () => {
    const settingsRead = deferred<Awaited<ReturnType<typeof storageMocks.getSettings>>>();
    storageMocks.getSettings.mockReturnValue(settingsRead.promise);
    const onExport = vi.fn().mockResolvedValue(undefined);
    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 1280, height: 720 }}
        onClose={vi.fn()}
        onGeneratePreview={vi.fn().mockResolvedValue(null)}
        onExport={onExport}
      />
    );

    fireEvent.change(screen.getByLabelText("Filename"), { target: { value: "my-review" } });
    fireEvent.click(screen.getByRole("button", { name: /Review Sheet/ }));
    await act(async () => {
      settingsRead.resolve({
        defaultFormat: ExportFormat.WebP,
        jpgQuality: 80,
        webpQuality: 64,
        scrollDelay: 100,
        exportPresentation: "raw",
        exportPadding: 0,
        theme: "dark",
        showRecentCaptures: true,
      });
      await settingsRead.promise;
    });

    expect(screen.getByLabelText("Filename")).toHaveValue("my-review");
    expect(screen.getByRole("button", { name: /Review Sheet/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "WEBP" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Quality: 64%")).toBeInTheDocument();

    const download = screen.getByRole("button", { name: "Download" });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);

    await waitFor(() => {
      expect(onExport).toHaveBeenCalledWith(
        ExportFormat.WebP,
        64,
        "my-review",
        { presentation: "paper", padding: 64 },
      );
    });
    expect(storageMocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      defaultFormat: ExportFormat.WebP,
      webpQuality: 64,
      exportPresentation: "paper",
      exportPadding: 64,
    }));
  });

  it("keeps the dialog open when Escape is pressed during an export", async () => {
    let resolveExport!: () => void;
    const exportRequest = new Promise<void>((resolve) => {
      resolveExport = resolve;
    });
    const onClose = vi.fn();

    render(
      <ExportDialog
        isOpen
        imageBounds={{ width: 1280, height: 720 }}
        onClose={onClose}
        onGeneratePreview={vi.fn().mockResolvedValue(null)}
        onExport={vi.fn().mockReturnValue(exportRequest)}
      />
    );

    const download = await screen.findByRole("button", { name: "Download" });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    await waitFor(() => expect(download).toBeDisabled());
    expect(screen.getByRole("dialog", { name: "Export Screenshot" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("slider", { name: "Export padding" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Review Sheet/ })).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).not.toHaveBeenCalled();
    resolveExport();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });
});
