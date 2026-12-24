import type { CaptureFeedback } from "@/shared/captureFeedback";

interface PopupFeedbackListProps {
  captureFeedback: CaptureFeedback | null;
}

export function PopupFeedbackList({ captureFeedback }: PopupFeedbackListProps) {
  return (
    <>
      {captureFeedback && (
        <div
          className={`popup-feedback ${captureFeedback.kind}`}
          role={captureFeedback.kind === "error" ? "alert" : "status"}
          aria-live={captureFeedback.kind === "error" ? "assertive" : "polite"}
        >
          <div className="popup-feedback-title">{captureFeedback.message}</div>
          {captureFeedback.detail && (
            <div className="popup-feedback-copy">{captureFeedback.detail}</div>
          )}
        </div>
      )}
    </>
  );
}
