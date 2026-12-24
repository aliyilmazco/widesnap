import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PopupRecentCaptures } from "@/popup/PopupRecentCaptures";
import { CaptureMode } from "@/shared/types";

const item = {
  id: "ss-1",
  timestamp: 1_710_000_000_000,
  thumbnail: "data:image/jpeg;base64,thumb",
  mode: CaptureMode.FullPage,
  pageUrl: "https://example.com",
  pageTitle: "Landing page",
};
const secondItem = {
  ...item,
  id: "ss-2",
  timestamp: item.timestamp + 1,
  pageTitle: "Checkout page",
};

function renderRecent(onDeleteHistoryEntry = vi.fn().mockResolvedValue(undefined)) {
  render(
    <PopupRecentCaptures
      history={[item]}
      visibleHistory={[item]}
      draftSummaries={{}}
      hasHiddenHistory={false}
      showAllHistory={false}
      onToggleShowAll={vi.fn()}
      onOpenHistoryItem={vi.fn()}
      onDeleteHistoryEntry={onDeleteHistoryEntry}
    />,
  );
  return onDeleteHistoryEntry;
}

describe("PopupRecentCaptures", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("requires a second click within five seconds before deleting", async () => {
    const onDelete = renderRecent();

    fireEvent.click(screen.getByRole("button", { name: "Remove from history: Landing page" }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Confirm removal: Landing page" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirm removal: Landing page" }));
    await act(async () => {});
    expect(onDelete).toHaveBeenCalledWith("ss-1");
    expect(screen.getByRole("status")).toHaveTextContent("Landing page was removed from history");
  });

  it("disarms the destructive action after five seconds or Escape", () => {
    renderRecent();

    fireEvent.click(screen.getByRole("button", { name: "Remove from history: Landing page" }));
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByRole("button", { name: "Remove from history: Landing page" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove from history: Landing page" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Remove from history: Landing page" })).toBeInTheDocument();
  });

  it("announces deletion failures and keeps the capture available", async () => {
    const onDelete = vi.fn().mockRejectedValue(new Error("storage unavailable"));
    renderRecent(onDelete);

    fireEvent.click(screen.getByRole("button", { name: "Remove from history: Landing page" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal: Landing page" }));
    await act(async () => {});

    expect(screen.getByRole("alert")).toHaveTextContent("The capture could not be removed");
    expect(screen.getByText("Landing page")).toBeInTheDocument();
  });

  it("moves focus to a remaining delete action after a successful deletion", async () => {
    function StatefulRecentCaptures() {
      const [items, setItems] = useState([item, secondItem]);
      return (
        <PopupRecentCaptures
          history={items}
          visibleHistory={items}
          draftSummaries={{}}
          hasHiddenHistory={false}
          showAllHistory={false}
          onToggleShowAll={vi.fn()}
          onOpenHistoryItem={vi.fn()}
          onDeleteHistoryEntry={async (id) => {
            setItems((current) => current.filter((entry) => entry.id !== id));
          }}
        />
      );
    }

    render(<StatefulRecentCaptures />);
    fireEvent.click(screen.getByRole("button", { name: "Remove from history: Landing page" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal: Landing page" }));
    await act(async () => {});

    expect(screen.queryByText("Landing page")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove from history: Checkout page" })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Landing page was removed from history");
  });

  it("copies capture image to clipboard on copy button click", async () => {
    vi.useRealTimers();
    const writeMock = vi.fn().mockResolvedValue(undefined);
    class MockClipboardItem {
      constructor(public data: Record<string, unknown>) {}
    }
    (globalThis as unknown as { ClipboardItem: unknown }).ClipboardItem = MockClipboardItem;
    Object.assign(navigator, {
      clipboard: { write: writeMock },
    });
    // mock global fetch for dataUrl
    globalThis.fetch = vi.fn().mockResolvedValue({
      blob: vi.fn().mockResolvedValue(new Blob(["image-data"], { type: "image/png" })),
    }) as unknown as typeof fetch;

    renderRecent();
    const copyBtn = screen.getByRole("button", { name: "Copy to clipboard" });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(item.thumbnail);
      expect(writeMock).toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Copied to clipboard!" })).toBeInTheDocument();
    });
  });

  it("disables the copy action and announces progress while clipboard writing is pending", async () => {
    vi.useRealTimers();
    let finishCopy!: () => void;
    const writeMock = vi.fn(() => new Promise<void>((resolve) => {
      finishCopy = resolve;
    }));
    class MockClipboardItem {
      constructor(public data: Record<string, unknown>) {}
    }
    (globalThis as unknown as { ClipboardItem: unknown }).ClipboardItem = MockClipboardItem;
    Object.assign(navigator, { clipboard: { write: writeMock } });
    globalThis.fetch = vi.fn().mockResolvedValue({
      blob: vi.fn().mockResolvedValue(new Blob(["image-data"], { type: "image/png" })),
    }) as unknown as typeof fetch;

    renderRecent();
    fireEvent.click(screen.getByRole("button", { name: "Copy to clipboard" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Copying to clipboard…" })).toBeDisabled();
      expect(screen.getByRole("status")).toHaveTextContent("Copying to clipboard…");
    });
    finishCopy();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Copied to clipboard!" })).toBeEnabled();
    });
  });

  it("announces clipboard failures and restores the copy action", async () => {
    vi.useRealTimers();
    class MockClipboardItem {
      constructor(public data: Record<string, unknown>) {}
    }
    (globalThis as unknown as { ClipboardItem: unknown }).ClipboardItem = MockClipboardItem;
    Object.assign(navigator, {
      clipboard: { write: vi.fn().mockRejectedValue(new Error("permission denied")) },
    });
    globalThis.fetch = vi.fn().mockResolvedValue({
      blob: vi.fn().mockResolvedValue(new Blob(["image-data"], { type: "image/png" })),
    }) as unknown as typeof fetch;

    renderRecent();
    fireEvent.click(screen.getByRole("button", { name: "Copy to clipboard" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to copy");
    expect(screen.getByRole("button", { name: "Copy to clipboard" })).toBeEnabled();
  });
});
