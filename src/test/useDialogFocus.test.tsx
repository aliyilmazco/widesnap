import { useRef } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useDialogFocus } from "@/editor/hooks/useDialogFocus";

function Harness({ open, onClose }: { open: boolean; onClose: () => void }) {
  const fallbackRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>({
    isOpen: open,
    onClose,
    fallbackReturnFocusRef: fallbackRef,
  });

  return (
    <>
      <button ref={fallbackRef}>Open dialog</button>
      {open && (
        <div ref={dialogRef} role="dialog" aria-label="Test dialog">
          <button>First</button>
          <button>Last</button>
        </div>
      )}
    </>
  );
}

describe("useDialogFocus", () => {
  it("moves focus inside, traps Tab, and closes on Escape", async () => {
    const onClose = vi.fn();
    render(<Harness open onClose={onClose} />);

    await waitFor(() => expect(screen.getByRole("button", { name: "First" })).toHaveFocus());
    const user = userEvent.setup();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "First" })).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("restores focus to the opener when the dialog closes", async () => {
    const onClose = vi.fn();
    const view = render(<Harness open={false} onClose={onClose} />);
    screen.getByRole("button", { name: "Open dialog" }).focus();

    view.rerender(<Harness open onClose={onClose} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "First" })).toHaveFocus());
    view.rerender(<Harness open={false} onClose={onClose} />);

    expect(screen.getByRole("button", { name: "Open dialog" })).toHaveFocus();
  });
});
