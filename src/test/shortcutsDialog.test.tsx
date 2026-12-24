import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ShortcutsDialog } from "@/editor/components/ShortcutsDialog";

describe("ShortcutsDialog", () => {
  it("renders editor shortcut groups when opened", () => {
    const onClose = vi.fn();

    render(<ShortcutsDialog isOpen onClose={onClose} />);

    expect(screen.getByText("Editor Shortcuts")).toBeInTheDocument();
    expect(screen.getByText("Ctrl/Cmd+S")).toBeInTheDocument();
    expect(screen.getByText("Save the current draft immediately")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close shortcuts dialog" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not render when closed", () => {
    render(<ShortcutsDialog isOpen={false} onClose={vi.fn()} />);

    expect(screen.queryByText("Editor Shortcuts")).not.toBeInTheDocument();
  });
});
