import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

interface UseDialogFocusOptions {
  isOpen: boolean;
  onClose: () => void;
  fallbackReturnFocusRef?: RefObject<HTMLElement | null>;
}

export function useDialogFocus<T extends HTMLElement>({
  isOpen,
  onClose,
  fallbackReturnFocusRef,
}: UseDialogFocusOptions): RefObject<T | null> {
  const dialogRef = useRef<T>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const fallbackReturnFocus = fallbackReturnFocusRef?.current ?? null;
    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    const focusFirstControl = () => {
      const dialog = dialogRef.current;
      const firstFocusable = dialog?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? dialog)?.focus();
    };
    queueMicrotask(focusFirstControl);

    const handleKeyDown = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;

      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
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
      const previousFocus = previousFocusRef.current;
      const previousFocusIsAvailable = Boolean(
        previousFocus
        && previousFocus.isConnected
        && previousFocus !== document.body
        && !(previousFocus instanceof HTMLButtonElement && previousFocus.disabled),
      );
      if (previousFocusIsAvailable && previousFocus) {
        previousFocus.focus();
      } else {
        fallbackReturnFocus?.focus();
      }
    };
  }, [fallbackReturnFocusRef, isOpen]);

  return dialogRef;
}
