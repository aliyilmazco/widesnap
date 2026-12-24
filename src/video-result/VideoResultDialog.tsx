import { useEffect, useId, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

interface VideoResultDialogProps {
  busyLabel: string;
  description: string;
  errorMessage?: string | null;
  isBusy: boolean;
  isOpen: boolean;
  primaryLabel: string;
  primaryTone?: "default" | "danger";
  returnFocusRef?: RefObject<HTMLElement | null>;
  secondaryLabel: string;
  title: string;
  onPrimary: () => void;
  onSecondary: () => void;
}

export function VideoResultDialog({
  busyLabel,
  description,
  errorMessage = null,
  isBusy,
  isOpen,
  primaryLabel,
  primaryTone = "default",
  returnFocusRef,
  secondaryLabel,
  title,
  onPrimary,
  onSecondary,
}: VideoResultDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onSecondaryRef = useRef(onSecondary);
  const isBusyRef = useRef(isBusy);

  useEffect(() => {
    onSecondaryRef.current = onSecondary;
    isBusyRef.current = isBusy;
  }, [isBusy, onSecondary]);

  useEffect(() => {
    if (!isOpen) return;
    const returnFocus = returnFocusRef?.current;
    queueMicrotask(() => {
      const dialog = dialogRef.current;
      (dialog?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? dialog)?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (!isBusyRef.current) onSecondaryRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      if (returnFocus?.isConnected && !(returnFocus instanceof HTMLButtonElement && returnFocus.disabled)) {
        returnFocus.focus();
      }
    };
  }, [isOpen, returnFocusRef]);

  if (!isOpen) return null;

  return (
    <div
      className="video-result-dialog-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBusy) onSecondary();
      }}
    >
      <div
        ref={dialogRef}
        className="video-result-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
      >
        <h2 id={titleId}>{title}</h2>
        <p id={descriptionId}>{description}</p>
        {errorMessage && <div className="video-result-dialog-error" role="alert">{errorMessage}</div>}
        <div className="video-result-dialog-actions">
          <button type="button" className="video-result-dialog-secondary" onClick={onSecondary} disabled={isBusy}>
            {secondaryLabel}
          </button>
          <button
            type="button"
            className={`video-result-dialog-primary ${primaryTone}`}
            onClick={onPrimary}
            disabled={isBusy}
          >
            {isBusy ? busyLabel : primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
