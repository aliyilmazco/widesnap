import { useEffect, useId, useRef, useState } from "react";
import { t } from "@/shared/i18n";

function useTextDraftCommit(value: string, onCommit: (value: string) => void) {
  const [draft, setDraft] = useState(value);
  const cancelBlurCommitRef = useRef(false);

  useEffect(() => {
    // Sync the text draft when the external value changes (e.g. undo/redo).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(value);
    cancelBlurCommitRef.current = false;
  }, [value]);

  const commit = () => {
    if (cancelBlurCommitRef.current) {
      cancelBlurCommitRef.current = false;
      return;
    }

    const next = draft.trim();
    if (!next) {
      setDraft(value);
      return;
    }

    if (next !== value) {
      onCommit(next);
    }
  };

  const cancelAndReset = () => {
    cancelBlurCommitRef.current = true;
    setDraft(value);
  };

  return { draft, setDraft, commit, cancelAndReset };
}

export function TextField({
  label,
  value,
  rows,
  onCommit,
}: {
  label: string;
  value: string;
  rows?: number;
  onCommit: (value: string) => void;
}) {
  const { draft, setDraft, commit, cancelAndReset } = useTextDraftCommit(value, onCommit);

  return (
    <label className="layer-inspector-field wide">
      <span className="layer-inspector-label">{label}</span>
      <textarea
        className="layer-inspector-textarea"
        rows={rows ?? 3}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }

          if (event.key === "Escape") {
            event.preventDefault();
            cancelAndReset();
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

export function TextInputField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
}) {
  const { draft, setDraft, commit, cancelAndReset } = useTextDraftCommit(value, onCommit);

  return (
    <label className="layer-inspector-field wide">
      <span className="layer-inspector-label">{label}</span>
      <input
        type="text"
        className="layer-inspector-input"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }

          if (event.key === "Escape") {
            event.preventDefault();
            cancelAndReset();
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

export function NumberField({
  label,
  value,
  min,
  max,
  step,
  onCommit,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const cancelBlurCommitRef = useRef(false);

  useEffect(() => {
    // Sync the numeric draft when the external value/step changes (e.g. undo/redo).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(String(roundForStep(value, step)));
    cancelBlurCommitRef.current = false;
  }, [step, value]);

  const commit = () => {
    if (cancelBlurCommitRef.current) {
      cancelBlurCommitRef.current = false;
      return;
    }

    const normalizedDraft = draft.trim();
    const parsed = Number(normalizedDraft);
    if (!normalizedDraft || !Number.isFinite(parsed)) {
      setDraft(String(roundForStep(value, step)));
      return;
    }

    const next = clamp(parsed, min, max);
    const normalized = roundForStep(next, step);
    setDraft(String(normalized));
    if (normalized !== value) {
      onCommit(normalized);
    }
  };

  return (
    <label className="layer-inspector-field">
      <span className="layer-inspector-label">{label}</span>
      <input
        type="number"
        className="layer-inspector-input"
        value={draft}
        min={min}
        max={max}
        step={step ?? 1}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            (event.currentTarget as HTMLInputElement).blur();
          }

          if (event.key === "Escape") {
            event.preventDefault();
            cancelBlurCommitRef.current = true;
            setDraft(String(roundForStep(value, step)));
            (event.currentTarget as HTMLInputElement).blur();
          }
        }}
      />
    </label>
  );
}

export function RangeField({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(value);
  const lastCommittedRef = useRef(value);

  useEffect(() => {
    // Sync the slider draft when the external value changes (e.g. undo/redo).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(value);
    lastCommittedRef.current = value;
  }, [value]);

  const commit = (next: number) => {
    const normalized = roundForStep(clamp(next, min, max), step);
    if (normalized === lastCommittedRef.current) return;

    lastCommittedRef.current = normalized;
    onCommit(normalized);
  };

  return (
    <label className="layer-inspector-field wide">
      <span className="layer-inspector-label">{label}</span>
      <div className="layer-inspector-range-row">
        <input
          type="range"
          className="toolbar-range"
          min={min}
          max={max}
          step={step}
          value={draft}
          onChange={(event) => setDraft(Number(event.target.value))}
          onPointerUp={(event) => commit(Number((event.target as HTMLInputElement).value))}
          onPointerCancel={(event) => commit(Number((event.target as HTMLInputElement).value))}
          onKeyUp={(event) => commit(Number((event.target as HTMLInputElement).value))}
          onBlur={(event) => commit(Number((event.target as HTMLInputElement).value))}
        />
        <span className="layer-inspector-value">{displayValue}</span>
      </div>
    </label>
  );
}

export function ColorField({
  label,
  value,
  note,
  onChange,
}: {
  label: string;
  value: string;
  note?: string;
  onChange: (value: string) => void;
}) {
  const inputId = useId();
  const hasEyeDropper = typeof window !== "undefined" && "EyeDropper" in window;

  const handleEyeDropper = async () => {
    if (!hasEyeDropper) return;
    try {
      const eyeDropper = new (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper();
      const result = await eyeDropper.open();
      if (result?.sRGBHex) {
        onChange(result.sRGBHex);
      }
    } catch {
      // Ignore cancellation
    }
  };

  return (
    <div className="layer-inspector-field">
      <label className="layer-inspector-label" htmlFor={inputId}>{label}</label>
      <div className="layer-inspector-color-row">
        <input
          id={inputId}
          type="color"
          className="toolbar-color-input"
          value={value.startsWith("#") && value.length === 7 ? value : "#f97316"}
          onChange={(event) => onChange(event.target.value)}
        />
        <div className="layer-inspector-color-copy">
          <span className="layer-inspector-value">{value.toUpperCase()}</span>
          {note && <span className="layer-inspector-note">{note}</span>}
        </div>
        {hasEyeDropper && (
          <button
            type="button"
            className="tool-settings-eyedropper-btn"
            title={t("eyeDropper")}
            aria-label={t("eyeDropper")}
            onClick={(event) => {
              event.preventDefault();
              void handleEyeDropper();
            }}
          >
            <EyeDropperIcon />
          </button>
        )}
      </div>
    </div>
  );
}

function EyeDropperIcon() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2l6 6-2 2-6-6 2-2z" />
      <path d="M16 6L6 16l-3 5 5-3 10-10" />
      <path d="M13 9l2 2" />
    </svg>
  );
}

function clamp(value: number, min?: number, max?: number): number {
  let next = value;

  if (typeof min === "number") {
    next = Math.max(min, next);
  }

  if (typeof max === "number") {
    next = Math.min(max, next);
  }

  return next;
}

function roundForStep(value: number, step = 1): number {
  if (!step || step >= 1) {
    return Math.round(value);
  }

  return Number(value.toFixed(getStepPrecision(step)));
}

function getStepPrecision(step: number): number {
  const stepString = String(step);
  const decimalIndex = stepString.indexOf(".");
  return decimalIndex >= 0 ? stepString.length - decimalIndex - 1 : 0;
}
