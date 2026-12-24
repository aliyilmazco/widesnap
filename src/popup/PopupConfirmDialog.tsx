import { useEffect, useRef, type RefObject } from "react";
import { t } from "@/shared/i18n";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

interface PopupConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel: string;
  isBusy: boolean;
  errorMessage: string | null;
  fallbackReturnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onConfirm: () => void;
}

export function PopupConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  busyLabel,
  isBusy,
  errorMessage,
  fallbackReturnFocusRef,
  onClose,
  onConfirm,
}: PopupConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const isBusyRef = useRef(isBusy);

  useEffect(() => {
    onCloseRef.current = onClose;
    isBusyRef.current = isBusy;
  }, [isBusy, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const fallbackReturnFocus = fallbackReturnFocusRef?.current ?? null;
    returnFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    queueMicrotask(() => {
      const dialog = dialogRef.current;
      (dialog?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? dialog)?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (!isBusyRef.current) {
          onCloseRef.current();
        }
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
      const returnFocus = returnFocusRef.current;
      if (
        returnFocus?.isConnected
        && !(returnFocus instanceof HTMLButtonElement && returnFocus.disabled)
      ) {
        returnFocus.focus();
      } else {
        fallbackReturnFocus?.focus();
      }
    };
  }, [fallbackReturnFocusRef, isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="popup-confirm-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBusy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="popup-confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="popup-confirm-title"
        aria-describedby="popup-confirm-description"
        tabIndex={-1}
      >
        <h2 id="popup-confirm-title" className="popup-confirm-title">{title}</h2>
        <p id="popup-confirm-description" className="popup-confirm-copy">{description}</p>
        {errorMessage && <div className="popup-confirm-error" role="alert">{errorMessage}</div>}
        <div className="popup-confirm-actions">
          <button type="button" className="popup-confirm-cancel" onClick={onClose} disabled={isBusy}>
            {t("cancel")}
          </button>
          <button type="button" className="popup-confirm-danger" onClick={onConfirm} disabled={isBusy}>
            {isBusy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
