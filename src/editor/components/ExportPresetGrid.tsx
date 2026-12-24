import {
  EXPORT_FRAME_PRESETS,
  getExportOutputSize,
  type ExportFrameAppearance,
  type ExportFramePreset,
} from "@/editor/exportPresets";
import { t } from "@/shared/i18n";

interface ExportPresetGridProps {
  imageBounds: { width: number; height: number };
  activePreset: ExportFramePreset | null;
  isDisabled: boolean;
  onSelectPreset: (appearance: ExportFrameAppearance) => void;
}

export function ExportPresetGrid({
  imageBounds,
  activePreset,
  isDisabled,
  onSelectPreset,
}: ExportPresetGridProps) {
  return (
    <div className="export-preset-grid" role="group" aria-label={t("framePresets")}>
      {EXPORT_FRAME_PRESETS.map((preset) => {
        const isSelected = activePreset?.id === preset.id;
        const presetOutput = getExportOutputSize(imageBounds, preset.appearance);

        return (
          <button
            key={preset.id}
            type="button"
            disabled={isDisabled}
            onClick={() => onSelectPreset(preset.appearance)}
            className={`export-frame-option ${isSelected ? "selected" : ""}`}
            aria-pressed={isSelected}
            aria-label={`${preset.label}, ${presetOutput.width} × ${presetOutput.height}`}
          >
            <span>{preset.label}</span>
            <small>
              {presetOutput.width} × {presetOutput.height}
            </small>
          </button>
        );
      })}
    </div>
  );
}
