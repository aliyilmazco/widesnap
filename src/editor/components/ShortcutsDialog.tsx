import { t } from "@/shared/i18n";
import { useDialogFocus } from "../hooks/useDialogFocus";

const SHORTCUT_SECTIONS = [
  {
    title: t("shortcutSectionDraftView"),
    items: [
      { keys: "?", description: t("shortcutTogglePanel") },
      { keys: "Ctrl/Cmd+S", description: t("shortcutSaveDraft") },
      { keys: "Ctrl/Cmd+Shift+C", description: t("shortcutCopyImage") },
      { keys: "Ctrl/Cmd+0", description: t("shortcutFitViewport") },
      { keys: "Ctrl/Cmd+1", description: t("shortcutActualZoom") },
      { keys: "Ctrl/Cmd+2", description: t("shortcutFocusSelection") },
      { keys: "Ctrl/Cmd +/-", description: t("shortcutZoom") },
    ],
  },
  {
    title: t("shortcutSectionTools"),
    items: [
      { keys: "V", description: t("shortcutSelectTool") },
      { keys: "C", description: t("shortcutCropTool") },
      { keys: "P / A / R / O", description: t("shortcutDrawTools") },
      { keys: "T / H / B / S / G / K / N / M", description: t("shortcutAnnotationTools") },
    ],
  },
  {
    title: t("shortcutSectionSelection"),
    items: [
      { keys: "Layers: ↑ / ↓", description: t("shortcutCycleLayers") },
      { keys: "Ctrl/Cmd+A", description: t("shortcutSelectVisibleLayers") },
      { keys: "Ctrl/Cmd+C / X / V", description: t("shortcutClipboardLayers") },
      { keys: "Ctrl/Cmd+D", description: t("shortcutDuplicateSelection") },
      { keys: "Delete / Backspace", description: t("shortcutRemoveSelection") },
      { keys: "Arrow keys", description: t("shortcutNudgeSmall") },
      { keys: "Shift + Arrow keys", description: t("shortcutNudgeLarge") },
    ],
  },
];

interface ShortcutsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ShortcutsDialog({ isOpen, onClose }: ShortcutsDialogProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>({ isOpen, onClose });

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="shortcuts-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="shortcuts-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        tabIndex={-1}
      >
        <div className="shortcuts-header">
          <div>
            <div className="shortcuts-kicker">{t("keyboardHelp")}</div>
            <h2 className="shortcuts-title" id="shortcuts-title">{t("editorShortcuts")}</h2>
          </div>
          <button type="button" className="shortcuts-close-btn" onClick={onClose} aria-label={t("closeShortcutsDialog")}>
            ×
          </button>
        </div>

        <div className="shortcuts-grid">
          {SHORTCUT_SECTIONS.map((section) => (
            <div key={section.title} className="shortcuts-section">
              <div className="shortcuts-section-title">{section.title}</div>
              <div className="shortcuts-list">
                {section.items.map((item) => (
                  <div key={`${section.title}-${item.keys}`} className="shortcuts-row">
                    <span className="shortcuts-keys">{item.keys}</span>
                    <span className="shortcuts-copy">{item.description}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
