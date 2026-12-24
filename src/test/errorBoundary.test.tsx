import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorBoundary } from "@/editor/components/ErrorBoundary";

function ThrowingComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error("Test error");
  return <div>OK</div>;
}

function ThrowingNoMessageComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    const err = new Error();
    err.message = "";
    throw err;
  }
  return <div>OK</div>;
}

describe("ErrorBoundary", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("renders children when no error occurs", () => {
    render(
      <ErrorBoundary>
        <div>Child content</div>
      </ErrorBoundary>
    );

    expect(screen.getByText("Child content")).toBeInTheDocument();
  });

  it("shows error card when child throws", () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveAccessibleName("Something went wrong");
    expect(
      screen.getByRole("heading", { name: "Something went wrong" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reload Editor" })
    ).toBeInTheDocument();
    expect(screen.queryByText("OK")).not.toBeInTheDocument();
  });

  it("displays the error message from the thrown error", () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.getByText("Test error")).toBeInTheDocument();
  });

  it("shows default message when error has no message", () => {
    render(
      <ErrorBoundary>
        <ThrowingNoMessageComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(
      screen.getByText("An unexpected error occurred in the editor.")
    ).toBeInTheDocument();
  });

  it("Reload Editor button calls window.location.reload", async () => {
    const reloadMock = vi.fn();
    Object.defineProperty(window, "location", {
      value: { reload: reloadMock },
      writable: true,
      configurable: true,
    });

    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    const button = screen.getByRole("button", { name: "Reload Editor" });
    await userEvent.click(button);

    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it("componentDidCatch logs to console.error", () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    const catchCall = consoleErrorSpy.mock.calls.find(
      (args: unknown[]) => args[0] === "[Editor ErrorBoundary]"
    );
    expect(catchCall).toBeDefined();
    expect(catchCall![1]).toBeInstanceOf(Error);
    expect(catchCall![1].message).toBe("Test error");
    // Third argument is componentStack (a string)
    expect(typeof catchCall![2]).toBe("string");
  });
});
