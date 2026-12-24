import { ToolType } from "@/shared/types";
import type { Theme } from "@/shared/storage";
import type { ThemeSaveStatus } from "../hooks/useEditorTheme";
import { t } from "@/shared/i18n";
import brandMark from "@/assets/widesnap-mark.svg";

interface ToolbarProps {
  activeTool: ToolType;
  canUndo: boolean;
  canRedo: boolean;
  hasImage: boolean;
  isRestoring?: boolean;
  layerCount: number;
  theme: Theme;
  onUndo: () => void;
  onRedo: () => void;
  onExport: () => void;
  onCopy: () => void;
  onThemeToggle: () => void;
  themeSaveStatus?: ThemeSaveStatus;
  onThemeRetry?: () => void;
  onShortcutsOpen: () => void;
}

const TOOL_LABELS: Record<ToolType, string> = {
  [ToolType.Select]: t("toolSelect"),
  [ToolType.Crop]: t("toolCrop"),
  [ToolType.Freehand]: t("toolDraw"),
  [ToolType.Arrow]: t("toolArrow"),
  [ToolType.Rectangle]: t("toolRectangle"),
  [ToolType.Ellipse]: t("toolEllipse"),
  [ToolType.Text]: t("toolText"),
  [ToolType.Highlight]: t("toolHighlight"),
  [ToolType.Blur]: t("toolBlur"),
  [ToolType.Spotlight]: t("toolSpotlight"),
  [ToolType.Magnifier]: t("toolMagnifier"),
  [ToolType.Stamp]: t("toolStamp"),
  [ToolType.NumberLabel]: t("toolNumberLabel"),
  [ToolType.Measure]: t("toolMeasure"),
};

export function Toolbar({
  activeTool,
  canUndo,
  canRedo,
  hasImage,
  isRestoring = false,
  layerCount,
  theme,
  onUndo,
  onRedo,
  onExport,
  onCopy,
  onThemeToggle,
  themeSaveStatus = "idle",
  onThemeRetry,
  onShortcutsOpen,
}: ToolbarProps) {
  const activeToolLabel = TOOL_LABELS[activeTool];

  return (
    <div className="toolbar">
      <div className="toolbar-top">
        <div className="toolbar-brand">
          <div className="toolbar-brand-mark">
            <img src={brandMark} alt="" width="44" height="44" className="toolbar-brand-mark-image" />
          </div>
          <div className="toolbar-brand-copy">
            <h1 className="toolbar-brand-title">{t("captureStudio")}</h1>
            <div className="toolbar-brand-subtitle">
              {hasImage
                ? layerCount === 1
                  ? t("toolbarLoadedSubtitleOne", [String(layerCount), activeToolLabel])
                  : t("toolbarLoadedSubtitleOther", [String(layerCount), activeToolLabel])
                : isRestoring
                  ? t("toolbarRestoringSubtitle")
                  : t("toolbarEmptySubtitle")}
            </div>
          </div>
        </div>

        <div className="toolbar-top-actions">
          <div className="toolbar-icon-group">
            <button className="toolbar-icon-btn" onClick={onUndo} disabled={!canUndo} title={`${t("undo")} (Ctrl/Cmd+Z)`} aria-label={t("undo")}>
              <span aria-hidden="true"><UndoIcon /></span>
            </button>
            <button className="toolbar-icon-btn" onClick={onRedo} disabled={!canRedo} title={`${t("redo")} (Ctrl/Cmd+Shift+Z)`} aria-label={t("redo")}>
              <span aria-hidden="true"><RedoIcon /></span>
            </button>
          </div>

          <button
            className="toolbar-theme-btn"
            onClick={onThemeToggle}
            title={theme === "dark" ? t("lightMode") : t("darkMode")}
            aria-label={theme === "dark" ? t("switchToLightTheme") : t("switchToDarkTheme")}
          >
            <span aria-hidden="true">{theme === "dark" ? <SunSmall /> : <MoonSmall />}</span>
          </button>
          {themeSaveStatus === "saving" && (
            <span className="sr-only" role="status" aria-live="polite">
              {t("savingPreferences")}
            </span>
          )}
          {themeSaveStatus === "error" && onThemeRetry && (
            <>
              <span className="sr-only" role="alert">{t("preferenceSaveFailed")}</span>
              <button
                type="button"
                className="toolbar-theme-retry"
                onClick={onThemeRetry}
                title={t("preferenceSaveFailed")}
              >
                {t("retry")}
              </button>
            </>
          )}

          <button className="toolbar-theme-btn" onClick={onShortcutsOpen} title={t("keyboardShortcuts")} aria-label={t("openKeyboardShortcuts")}>
            <span aria-hidden="true"><HelpIcon /></span>
          </button>

          <button className="toolbar-copy-btn" onClick={onCopy} disabled={!hasImage} title={t("copyToClipboard")} aria-label={t("copyToClipboard")}>
            <span aria-hidden="true"><CopyIcon /></span>
          </button>

          <button className="toolbar-export-btn" onClick={onExport} disabled={!hasImage}>
            {t("export")}
          </button>
        </div>
      </div>
    </div>
  );
}

function UndoIcon() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="1 4 1 10 7 10" /><path d="M3.51 15a9 9 0 102.13-9.36L1 10" /></svg>; }
function RedoIcon() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10" /></svg>; }
function SunSmall() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>; }
function MoonSmall() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" /></svg>; }
function HelpIcon() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M9.75 9a2.25 2.25 0 014.22 1.12c0 1.58-1.97 1.95-1.97 3.38" /><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none" /></svg>; }
function CopyIcon() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg>; }
