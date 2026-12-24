import { t } from "@/shared/i18n";
import type { RefObject } from "react";
import { useDialogFocus } from "../hooks/useDialogFocus";

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  isBusy?: boolean;
  errorMessage?: string | null;
  fallbackReturnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  isBusy = false,
  errorMessage = null,
  fallbackReturnFocusRef,
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  const closeWhenIdle = () => {
    if (!isBusy) onClose();
  };
  const dialogRef = useDialogFocus<HTMLDivElement>({
    isOpen,
    onClose: closeWhenIdle,
    fallbackReturnFocusRef,
  });

  if (!isOpen) return null;

  return (
    <div
      className="confirm-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeWhenIdle();
      }}
    >
      <div
        ref={dialogRef}
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
        tabIndex={-1}
      >
        <h2 id="confirm-dialog-title" className="confirm-dialog-title">{title}</h2>
        <p id="confirm-dialog-description" className="confirm-dialog-copy">{description}</p>
        {errorMessage && (
          <div className="confirm-dialog-error" role="alert">
            {errorMessage}
          </div>
        )}
        <div className="confirm-dialog-actions">
          <button type="button" className="confirm-dialog-cancel" onClick={closeWhenIdle} disabled={isBusy}>
            {t("cancel")}
          </button>
          <button type="button" className="confirm-dialog-confirm" onClick={onConfirm} disabled={isBusy}>
            {isBusy ? t("resettingDraft") : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
