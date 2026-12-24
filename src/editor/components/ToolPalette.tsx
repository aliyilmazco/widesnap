import { type CSSProperties, type ReactNode } from "react";
import { ToolType, type StampKind } from "@/shared/types";
import { t } from "@/shared/i18n";
import { detectFillMode, getFillColorForMode } from "../stylePresets";
import type { ToolSettings } from "../hooks/useEditorStore";
import { STAMP_GLYPHS } from "../drawingUtils";

interface ToolDef {
  type: ToolType;
  label: string;
  shortcut: string;
  icon: ReactNode;
}

interface ToolGroup {
  label: string;
  tools: ToolDef[];
}

const TOOL_GROUPS: ToolGroup[] = [
  {
    label: t("toolGroupEdit"),
    tools: [
      { type: ToolType.Select, label: t("toolSelect"), shortcut: "V", icon: <SelectIcon /> },
      { type: ToolType.Crop, label: t("toolCrop"), shortcut: "C", icon: <CropIcon /> },
      { type: ToolType.Text, label: t("toolText"), shortcut: "T", icon: <TextIcon /> },
    ],
  },
  {
    label: t("toolGroupAnnotate"),
    tools: [
      { type: ToolType.Freehand, label: t("toolDraw"), shortcut: "P", icon: <PenIcon /> },
      { type: ToolType.Arrow, label: t("toolArrow"), shortcut: "A", icon: <ArrowIcon /> },
      { type: ToolType.Rectangle, label: t("toolRectangle"), shortcut: "R", icon: <RectIcon /> },
      { type: ToolType.Ellipse, label: t("toolEllipse"), shortcut: "O", icon: <EllipseIcon /> },
      { type: ToolType.Magnifier, label: t("toolMagnifier"), shortcut: "G", icon: <MagnifierIcon /> },
      { type: ToolType.Stamp, label: t("toolStamp"), shortcut: "K", icon: <StampIcon /> },
      { type: ToolType.NumberLabel, label: t("toolNumberLabel"), shortcut: "N", icon: <LabelIcon /> },
      { type: ToolType.Measure, label: t("toolMeasure"), shortcut: "M", icon: <MeasureIcon /> },
    ],
  },
  {
    label: t("toolGroupPrivacy"),
    tools: [
      { type: ToolType.Highlight, label: t("toolHighlight"), shortcut: "H", icon: <HighlightIcon /> },
      { type: ToolType.Blur, label: t("toolBlur"), shortcut: "B", icon: <BlurIcon /> },
      { type: ToolType.Spotlight, label: t("toolSpotlight"), shortcut: "S", icon: <SpotlightIcon /> },
    ],
  },
];

export interface ToolPaletteProps {
  activeTool: ToolType;
  toolSettings: ToolSettings;
  hasImage: boolean;
  onToolChange: (tool: ToolType) => void;
  onSettingsChange: (updates: Partial<ToolSettings>) => void;
}

export function ToolPalette({
  activeTool,
  toolSettings,
  hasImage,
  onToolChange,
  onSettingsChange,
}: ToolPaletteProps) {
  return (
    <aside className="tool-palette" aria-label={t("toolPalette")}>
      <div className="tool-palette-rail">
        {TOOL_GROUPS.map((group) => (
          <div key={group.label} className="tool-palette-group" role="group" aria-label={group.label}>
            <span className="tool-palette-group-label">{group.label}</span>
            <div className="tool-palette-group-tools">
              {group.tools.map((tool) => (
                <button
                  key={tool.type}
                  type="button"
                  className={`tool-btn ${activeTool === tool.type ? "active" : ""}`}
                  onClick={() => onToolChange(tool.type)}
                  title={`${tool.label} (${tool.shortcut})`}
                  aria-label={tool.label}
                  aria-pressed={activeTool === tool.type}
                  disabled={!hasImage}
                >
                  <span className="tool-btn-icon" aria-hidden="true">{tool.icon}</span>
                  <span className="tool-btn-label">{tool.label}</span>
                  <span className="tool-btn-shortcut" aria-hidden="true">{tool.shortcut}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <ToolSettingsDock
        activeTool={activeTool}
        toolSettings={toolSettings}
        disabled={!hasImage}
        onSettingsChange={onSettingsChange}
      />
    </aside>
  );
}

function getStampLabel(kind: StampKind): string {
  switch (kind) {
    case "check": return t("stampCheck");
    case "cross": return t("stampCross");
    case "warning": return t("stampWarning");
    case "question": return t("stampQuestion");
    case "star": return t("stampStar");
    case "thumbUp": return t("stampThumbUp");
    case "heart": return t("stampHeart");
  }
}

function ToolSettingsDock({
  activeTool,
  toolSettings,
  disabled,
  onSettingsChange,
}: Omit<ToolPaletteProps, "hasImage" | "onToolChange"> & { disabled: boolean }) {
  const supportsColor = ![ToolType.Select, ToolType.Crop, ToolType.Blur].includes(activeTool);
  const settingsLabel = getSettingsLabel(activeTool);

  if (!settingsLabel) {
    return null;
  }

  return (
    <section className="tool-settings-dock" role="group" aria-label={settingsLabel}>
      <span className="tool-settings-kicker">{t("quickSettings")}</span>
      {supportsColor && (
        <ColorSwatches
          color={toolSettings.strokeColor}
          disabled={disabled}
          onChange={(strokeColor) => {
            const updates: Partial<ToolSettings> = { strokeColor };
            if (activeTool === ToolType.Rectangle || activeTool === ToolType.Ellipse) {
              updates.fillColor = getFillColorForMode(
                strokeColor,
                detectFillMode(toolSettings.strokeColor, toolSettings.fillColor),
              );
            }
            onSettingsChange(updates);
          }}
        />
      )}
      {([ToolType.Freehand, ToolType.Arrow, ToolType.Rectangle, ToolType.Ellipse, ToolType.Measure, ToolType.Spotlight, ToolType.Magnifier] as ToolType[]).includes(activeTool) && (
        <OptionRow label={t("strokeWidth")}>
          {[2, 4, 8].map((strokeWidth) => (
            <OptionButton
              key={strokeWidth}
              active={toolSettings.strokeWidth === strokeWidth}
              disabled={disabled}
              label={`${t("strokeWidth")} ${strokeWidth}px`}
              onClick={() => onSettingsChange({ strokeWidth })}
            >
              <span className="tool-settings-line-preview" style={{ height: strokeWidth }} />
            </OptionButton>
          ))}
        </OptionRow>
      )}
      {([ToolType.Rectangle, ToolType.Ellipse] as ToolType[]).includes(activeTool) && (
        <OptionRow label={t("fill")}>
          {([
            ["outline", t("fillModeOutline")],
            ["soft", t("fillModeSoft")],
            ["solid", t("fillModeSolid")],
          ] as const).map(([mode, label]) => (
            <OptionButton
              key={mode}
              active={
                mode === "outline"
                  ? toolSettings.fillColor === "transparent"
                  : mode === "solid"
                    ? toolSettings.fillColor.toLowerCase() === toolSettings.strokeColor.toLowerCase()
                    : toolSettings.fillColor !== "transparent" && toolSettings.fillColor.toLowerCase() !== toolSettings.strokeColor.toLowerCase()
              }
              disabled={disabled}
              label={label}
              onClick={() => onSettingsChange({ fillColor: getFillColorForMode(toolSettings.strokeColor, mode) })}
            >
              {mode === "outline" ? "□" : mode === "soft" ? "◐" : "■"}
            </OptionButton>
          ))}
        </OptionRow>
      )}
      {activeTool === ToolType.Text && (
        <>
          <OptionRow label={t("textSize")}>
            {[16, 20, 28].map((fontSize) => (
              <OptionButton key={fontSize} active={toolSettings.fontSize === fontSize} disabled={disabled} label={`${t("textSize")} ${fontSize}px`} onClick={() => onSettingsChange({ fontSize })}>
                <span style={{ fontSize: Math.max(11, fontSize / 2) }}>A</span>
              </OptionButton>
            ))}
          </OptionRow>
          <OptionRow label={t("fontFamily")}>
            {([
              ["sans-serif", t("fontSans")],
              ["serif", t("fontSerif")],
              ["monospace", t("fontMono")],
              ["cursive", t("fontComic")],
            ] as const).map(([family, label]) => (
              <OptionButton
                key={family}
                active={toolSettings.fontFamily === family}
                disabled={disabled}
                label={label}
                onClick={() => onSettingsChange({ fontFamily: family })}
              >
                <span style={{ fontFamily: family, fontSize: 11 }}>{label}</span>
              </OptionButton>
            ))}
          </OptionRow>
        </>
      )}
      {activeTool === ToolType.Highlight && (
        <OptionRow label={t("opacity")}>
          {[0.2, 0.35, 0.5].map((highlightOpacity) => (
            <OptionButton key={highlightOpacity} active={toolSettings.highlightOpacity === highlightOpacity} disabled={disabled} label={`${Math.round(highlightOpacity * 100)}%`} onClick={() => onSettingsChange({ highlightOpacity })}>
              {Math.round(highlightOpacity * 100)}
            </OptionButton>
          ))}
        </OptionRow>
      )}
      {activeTool === ToolType.Spotlight && (
        <>
          <OptionRow label={t("spotlightDimOpacity")}>
            {[0.4, 0.6, 0.8].map((spotlightOpacity) => (
              <OptionButton key={spotlightOpacity} active={toolSettings.spotlightOpacity === spotlightOpacity} disabled={disabled} label={`${Math.round(spotlightOpacity * 100)}%`} onClick={() => onSettingsChange({ spotlightOpacity })}>
                {Math.round(spotlightOpacity * 100)}%
              </OptionButton>
            ))}
          </OptionRow>
          <OptionRow label={t("cornerRadius")}>
            {[0, 8, 16, 24].map((spotlightRadius) => (
              <OptionButton key={spotlightRadius} active={toolSettings.spotlightRadius === spotlightRadius} disabled={disabled} label={`${spotlightRadius}px`} onClick={() => onSettingsChange({ spotlightRadius })}>
                {spotlightRadius}
              </OptionButton>
            ))}
          </OptionRow>
        </>
      )}
      {activeTool === ToolType.Magnifier && (
        <>
          <OptionRow label={t("magnifierZoom")}>
            {[1.5, 2, 3].map((magnifierZoom) => (
              <OptionButton key={magnifierZoom} active={toolSettings.magnifierZoom === magnifierZoom} disabled={disabled} label={`${magnifierZoom}x`} onClick={() => onSettingsChange({ magnifierZoom })}>
                {magnifierZoom}x
              </OptionButton>
            ))}
          </OptionRow>
          <OptionRow label={t("markerSize")}>
            {[35, 50, 75].map((magnifierRadius) => (
              <OptionButton key={magnifierRadius} active={toolSettings.magnifierRadius === magnifierRadius} disabled={disabled} label={`${magnifierRadius * 2}px`} onClick={() => onSettingsChange({ magnifierRadius })}>
                {magnifierRadius * 2}
              </OptionButton>
            ))}
          </OptionRow>
        </>
      )}

      {activeTool === ToolType.Stamp && (
        <>
          <OptionRow label={t("toolStamp")}>
            {(Object.keys(STAMP_GLYPHS) as StampKind[]).map((kind) => (
              <OptionButton
                key={kind}
                active={toolSettings.stampKind === kind}
                disabled={disabled}
                label={getStampLabel(kind)}
                onClick={() => onSettingsChange({ stampKind: kind, strokeColor: STAMP_GLYPHS[kind].defaultColor })}
              >
                <span style={{ fontSize: 13 }}>{STAMP_GLYPHS[kind].symbol}</span>
              </OptionButton>
            ))}
          </OptionRow>
          <OptionRow label={t("markerSize")}>
            {[20, 28, 40].map((stampRadius) => (
              <OptionButton key={stampRadius} active={toolSettings.stampRadius === stampRadius} disabled={disabled} label={`${stampRadius * 2}px`} onClick={() => onSettingsChange({ stampRadius })}>
                {stampRadius * 2}
              </OptionButton>
            ))}
          </OptionRow>
        </>
      )}
      {activeTool === ToolType.Blur && (
        <>
          <OptionRow label={t("blurMode")}>
            {([
              ["pixelate", t("blurModePixelate")],
              ["blur", t("blurModeSmooth")],
            ] as const).map(([mode, label]) => (
              <OptionButton
                key={mode}
                active={toolSettings.blurMode === mode}
                disabled={disabled}
                label={label}
                onClick={() => onSettingsChange({ blurMode: mode })}
              >
                {mode === "pixelate" ? "▦" : "≋"}
              </OptionButton>
            ))}
          </OptionRow>
          <OptionRow label={t("intensity")}>
            {[4, 10, 18].map((blurIntensity) => (
              <OptionButton key={blurIntensity} active={toolSettings.blurIntensity === blurIntensity} disabled={disabled} label={`${t("intensity")} ${blurIntensity}`} onClick={() => onSettingsChange({ blurIntensity })}>
                {blurIntensity}
              </OptionButton>
            ))}
          </OptionRow>
        </>
      )}
      {activeTool === ToolType.NumberLabel && (
        <OptionRow label={t("markerSize")}>
          {[12, 16, 24].map((markerRadius) => (
            <OptionButton key={markerRadius} active={toolSettings.markerRadius === markerRadius} disabled={disabled} label={`${t("markerSize")} ${markerRadius * 2}px`} onClick={() => onSettingsChange({ markerRadius })}>
              {markerRadius * 2}
            </OptionButton>
          ))}
        </OptionRow>
      )}
    </section>
  );
}

function ColorSwatches({
  color,
  disabled,
  onChange,
}: {
  color: string;
  disabled: boolean;
  onChange: (color: string) => void;
}) {
  const colors = ["#FF0000", "#FF8800", "#FFD700", "#00CC44", "#0099FF", "#9933FF", "#FFFFFF", "#000000"];
  const isCustomColor = !colors.some((c) => c.toLowerCase() === color.toLowerCase());
  const hasEyeDropper = typeof window !== "undefined" && "EyeDropper" in window;

  const handleEyeDropper = async () => {
    if (!hasEyeDropper || disabled) return;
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
    <div className="tool-settings-colors" role="group" aria-label={t("quickColors")}>
      {colors.map((nextColor) => (
        <button
          key={nextColor}
          type="button"
          className={`tool-settings-color ${color.toLowerCase() === nextColor.toLowerCase() ? "active" : ""}`}
          style={{ "--swatch": nextColor } as CSSProperties}
          onClick={() => onChange(nextColor)}
          aria-label={`${t("quickColors")} ${nextColor}`}
          aria-pressed={color.toLowerCase() === nextColor.toLowerCase()}
          disabled={disabled}
        />
      ))}
      <label
        className={[
          "tool-settings-color",
          "custom",
          isCustomColor ? "active" : "",
          disabled ? "is-disabled" : "",
        ].filter(Boolean).join(" ")}
        style={{ "--swatch": isCustomColor ? color : "conic-gradient(from 180deg at 50% 50%, #ff0000, #ff8800, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)" } as CSSProperties}
        title={t("customColor")}
        aria-label={t("customColor")}
        aria-disabled={disabled || undefined}
      >
        <input
          type="color"
          className="tool-settings-color-picker"
          value={color.startsWith("#") && color.length === 7 ? color : "#f97316"}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {hasEyeDropper && (
        <button
          type="button"
          className="tool-settings-eyedropper-btn"
          title={t("eyeDropper")}
          aria-label={t("eyeDropper")}
          disabled={disabled}
          onClick={() => void handleEyeDropper()}
        >
          <EyeDropperIcon />
        </button>
      )}
    </div>
  );
}

function OptionRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="tool-settings-row"><span className="tool-settings-label">{label}</span><div className="tool-settings-options">{children}</div></div>;
}

function OptionButton({ active, disabled, label, onClick, children }: { active: boolean; disabled: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" className={`tool-settings-option ${active ? "active" : ""}`} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}>{children}</button>;
}

function getSettingsLabel(tool: ToolType): string | null {
  const labels: Partial<Record<ToolType, string>> = {
    [ToolType.Freehand]: t("drawingSettings"),
    [ToolType.Arrow]: t("drawingSettings"),
    [ToolType.Rectangle]: t("shapeSettings"),
    [ToolType.Ellipse]: t("shapeSettings"),
    [ToolType.Text]: t("textSettings"),
    [ToolType.Highlight]: t("highlightSettings"),
    [ToolType.Blur]: t("blurSettings"),
    [ToolType.Spotlight]: t("spotlightSettings"),
    [ToolType.Magnifier]: t("magnifierSettings"),
    [ToolType.Stamp]: t("stampSettings"),
    [ToolType.NumberLabel]: t("markerSettings"),
    [ToolType.Measure]: t("measureSettings"),
  };
  return labels[tool] ?? null;
}

function SelectIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" /><path d="M13 13l6 6" /></svg>; }
function CropIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6.13 1L6 16a2 2 0 002 2h15" /><path d="M1 6.13L16 6a2 2 0 012 2v15" /></svg>; }
function PenIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z" /><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" /><path d="M2 2l7.586 7.586" /><circle cx="11" cy="11" r="2" /></svg>; }
function ArrowIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>; }
function RectIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /></svg>; }
function EllipseIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /></svg>; }
function TextIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 7 4 4 20 4 20 7" /><line x1="9" y1="20" x2="15" y2="20" /><line x1="12" y1="4" x2="12" y2="20" /></svg>; }
function HighlightIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l-6 6v3h9l3-3" /><path d="M22 12l-4.6 4.6a2 2 0 01-2.8 0l-5.2-5.2a2 2 0 010-2.8L14 4" /></svg>; }
function BlurIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="3" y1="9" x2="21" y2="9" /><line x1="3" y1="15" x2="21" y2="15" /><line x1="9" y1="3" x2="9" y2="21" /><line x1="15" y1="3" x2="15" y2="21" /></svg>; }
function SpotlightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <rect x="5" y="5" width="14" height="14" rx="2" strokeDasharray="2 2" />
    </svg>
  );
}
function MagnifierIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16" y2="16" />
      <line x1="11" y1="8" x2="11" y2="14" />
      <line x1="8" y1="11" x2="14" y2="11" />
    </svg>
  );
}
function StampIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 22h14" />
      <path d="M19 18H5a2 2 0 01-2-2V9a2 2 0 012-2h3l2-4h4l2 4h3a2 2 0 012 2v7a2 2 0 01-2 2z" />
      <path d="M9 13l2 2 4-4" />
    </svg>
  );
}
function LabelIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><text x="12" y="16" textAnchor="middle" fill="currentColor" stroke="none" fontSize="12" fontWeight="bold">1</text></svg>; }
function MeasureIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h20" /><path d="M6 8v8" /><path d="M18 8v8" /><path d="M10 10v4" /><path d="M14 10v4" /></svg>; }
function EyeDropperIcon() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2l6 6-2 2-6-6 2-2z" />
      <path d="M16 6L6 16l-3 5 5-3 10-10" />
      <path d="M13 9l2 2" />
    </svg>
  );
}
