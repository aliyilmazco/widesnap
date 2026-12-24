import { ToolType, type AnnotationNode, type StampKind } from "@/shared/types";
import { t } from "@/shared/i18n";
import { getNumberAttr, getStringAttr, type LayerAttrsPatch } from "../layerAttrs";
import { detectFillMode, getFillColorForMode, type FillMode } from "../stylePresets";
import { EDITOR_ACCENT_COLOR } from "../editorColors";
import {
  getNumberLabelMetrics,
  MAX_NUMBER_LABEL_RADIUS,
  MIN_NUMBER_LABEL_RADIUS,
} from "../numberLabelMetrics";
import { ColorField, NumberField, RangeField, TextField, TextInputField } from "./layerInspectorFields";
import { supportsFill, supportsStroke } from "./layerInspectorSupport";
import { getLayerIntrinsicBounds, getLayerResizePatch, getLayerRotation, MIN_TRANSFORM_SIZE, normalizeRotation } from "../layerTransform";
import { STAMP_GLYPHS } from "../drawingUtils";

const FILL_MODES: Array<{ value: FillMode; label: string }> = [
  { value: "outline", label: t("fillModeOutline") },
  { value: "soft", label: t("fillModeSoft") },
  { value: "solid", label: t("fillModeSolid") },
];

interface LayerInspectorFormProps {
  layer: AnnotationNode;
  layerLabel: string;
  onChangeAttrs: (layerId: string, updates: LayerAttrsPatch, description: string) => void;
  onRename: (layerId: string, name: string) => void;
}

export function LayerInspectorForm({ layer, layerLabel, onChangeAttrs, onRename }: LayerInspectorFormProps) {
  const strokeColor =
    layer.type === ToolType.Text
      ? getStringAttr(layer.attrs.fill, EDITOR_ACCENT_COLOR)
      : getStringAttr(layer.attrs.stroke, EDITOR_ACCENT_COLOR);
  const fillColor = getStringAttr(layer.attrs.fill, strokeColor);
  const fillMode = detectFillMode(strokeColor, fillColor);
  const fillInputValue = fillColor === "transparent" || fillColor.startsWith("rgb") ? strokeColor : fillColor;
  const textValue = getStringAttr(layer.attrs.text, t("defaultText"));
  const xValue = getNumberAttr(layer.attrs.x);
  const yValue = getNumberAttr(layer.attrs.y);
  const radiusXValue = getNumberAttr(layer.attrs.radiusX);
  const radiusYValue = getNumberAttr(layer.attrs.radiusY);
  const radiusValue =
    layer.type === ToolType.NumberLabel
      ? getNumberLabelMetrics(layer.attrs.number, layer.attrs.radius).baseRadius
      : layer.type === ToolType.Magnifier || layer.type === ToolType.Stamp
        ? getNumberAttr(layer.attrs.radius)
        : null;
  const strokeWidthValue = getNumberAttr(layer.attrs.strokeWidth);
  const fontSizeValue = getNumberAttr(layer.attrs.fontSize);
  const opacityValue = layer.type === ToolType.Spotlight ? null : getNumberAttr(layer.attrs.opacity);
  const spotlightOpacityValue = layer.type === ToolType.Spotlight ? getNumberAttr(layer.attrs.opacity, 0.6) : null;
  const blurIntensityValue = getNumberAttr(layer.attrs.blurIntensity);
  const numberValue = getNumberAttr(layer.attrs.number);
  const intrinsicBounds = getLayerIntrinsicBounds(layer);
  const geometryWidth = intrinsicBounds?.width ?? null;
  const geometryHeight = intrinsicBounds?.height ?? null;
  const rotationValue = getLayerRotation(layer);
  const applyChange = (updates: LayerAttrsPatch, description: string) => {
    onChangeAttrs(layer.id, updates, description);
  };

  const handleStrokeColorChange = (nextColor: string) => {
    if (layer.type === ToolType.Text) {
      applyChange({ fill: nextColor }, "Change text color");
      return;
    }

    if (layer.type === ToolType.Arrow) {
      applyChange({ stroke: nextColor, fill: nextColor }, `Change ${layerLabel.toLowerCase()} color`);
      return;
    }

    if (layer.type === ToolType.Rectangle || layer.type === ToolType.Ellipse) {
      applyChange(
        { stroke: nextColor, fill: getFillColorForMode(nextColor, fillMode) },
        `Change ${layerLabel.toLowerCase()} color`,
      );
      return;
    }

    applyChange({ stroke: nextColor }, `Change ${layerLabel.toLowerCase()} color`);
  };

  const handleGeometryResize = (dimension: "width" | "height", next: number) => {
    if (geometryWidth === null || geometryHeight === null) return;
    const updates = getLayerResizePatch(layer, {
      width: dimension === "width" ? next : geometryWidth,
      height: dimension === "height" ? next : geometryHeight,
    });
    applyChange(updates, `Resize ${layerLabel.toLowerCase()}`);
  };

  return (
    <div className="layer-inspector-grid">
      <TextInputField label={t("layerName")} value={layer.name} onCommit={(next) => onRename(layer.id, next)} />

      {layer.type === ToolType.Text && (
        <>
          <TextField
            label={t("copy")}
            value={textValue}
            rows={3}
            onCommit={(next) => applyChange({ text: next }, "Edit text")}
          />
          <div className="layer-inspector-field">
            <span className="layer-inspector-label">{t("fontFamily")}</span>
            <div className="layer-inspector-segment-group" role="group" aria-label={t("fontFamily")}>
              {[
                { id: "sans-serif", label: t("fontSans") },
                { id: "serif", label: t("fontSerif") },
                { id: "monospace", label: t("fontMono") },
                { id: "cursive", label: t("fontComic") },
              ].map((font) => (
                <button
                  key={font.id}
                  type="button"
                  className={`layer-inspector-segment ${(layer.attrs.fontFamily || "sans-serif") === font.id ? "active" : ""}`}
                  style={{ fontFamily: font.id }}
                  onClick={() => applyChange({ fontFamily: font.id }, "Change font family")}
                >
                  {font.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {layer.type === ToolType.Stamp && (
        <div className="layer-inspector-field">
          <span className="layer-inspector-label">{t("toolStamp")}</span>
          <div className="layer-inspector-segment-group" role="group" aria-label={t("toolStamp")}>
            {(Object.keys(STAMP_GLYPHS) as StampKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                className={`layer-inspector-segment ${(layer.attrs.stampKind ?? "check") === kind ? "active" : ""}`}
                onClick={() =>
                  applyChange(
                    { stampKind: kind, fill: STAMP_GLYPHS[kind].defaultColor },
                    `Change stamp to ${kind}`,
                  )
                }
              >
                {STAMP_GLYPHS[kind].symbol}
              </button>
            ))}
          </div>
        </div>
      )}

      {layer.type === ToolType.Magnifier && (
        <div className="layer-inspector-field">
          <span className="layer-inspector-label">{t("magnifierZoom")}</span>
          <div className="layer-inspector-segment-group" role="group" aria-label={t("magnifierZoom")}>
            {[1.5, 2, 3].map((factor) => (
              <button
                key={factor}
                type="button"
                className={`layer-inspector-segment ${(layer.attrs.zoomFactor ?? 2) === factor ? "active" : ""}`}
                onClick={() => applyChange({ zoomFactor: factor }, `Set zoom to ${factor}x`)}
              >
                {factor}x
              </button>
            ))}
          </div>
        </div>
      )}

      {(xValue !== null || yValue !== null) && (
        <div className="layer-inspector-row">
          {xValue !== null && (
            <NumberField
              label={t("positionX")}
              value={xValue}
              onCommit={(next) => applyChange({ x: next }, `Move ${layerLabel.toLowerCase()}`)}
            />
          )}
          {yValue !== null && (
            <NumberField
              label={t("positionY")}
              value={yValue}
              onCommit={(next) => applyChange({ y: next }, `Move ${layerLabel.toLowerCase()}`)}
            />
          )}
        </div>
      )}

      {geometryWidth !== null && geometryHeight !== null && (
        <div className="layer-inspector-row">
          <NumberField
            label={t("width")}
            value={geometryWidth}
            min={MIN_TRANSFORM_SIZE}
            onCommit={(next) => handleGeometryResize("width", next)}
          />
          <NumberField
            label={t("height")}
            value={geometryHeight}
            min={MIN_TRANSFORM_SIZE}
            onCommit={(next) => handleGeometryResize("height", next)}
          />
        </div>
      )}

      <div className="layer-inspector-row">
        <NumberField
          label={`${t("angle")} (${t("degrees")})`}
          value={rotationValue}
          min={0}
          max={359}
          onCommit={(next) => applyChange({ rotation: normalizeRotation(next) }, `Rotate ${layerLabel.toLowerCase()}`)}
        />
      </div>

      {(radiusXValue !== null || radiusYValue !== null) && (
        <div className="layer-inspector-row">
          {radiusXValue !== null && (
            <NumberField
              label={t("radiusX")}
              value={radiusXValue}
              min={MIN_TRANSFORM_SIZE / 2}
              onCommit={(next) => applyChange({ radiusX: next }, `Resize ${layerLabel.toLowerCase()}`)}
            />
          )}
          {radiusYValue !== null && (
            <NumberField
              label={t("radiusY")}
              value={radiusYValue}
              min={MIN_TRANSFORM_SIZE / 2}
              onCommit={(next) => applyChange({ radiusY: next }, `Resize ${layerLabel.toLowerCase()}`)}
            />
          )}
        </div>
      )}

      {supportsStroke(layer.type) && (
        <ColorField
          label={layer.type === ToolType.Text ? t("textColor") : t("stroke")}
          value={strokeColor}
          onChange={handleStrokeColorChange}
        />
      )}

      {layer.type === ToolType.Text && (
        <ColorField
          label={t("textBackground")}
          value={getStringAttr(layer.attrs.backgroundFill, "transparent")}
          onChange={(next) => applyChange({ backgroundFill: next }, "Change text background")}
        />
      )}

      {(layer.type === ToolType.Rectangle || layer.type === ToolType.Ellipse) && (
        <div className="layer-inspector-field">
          <span className="layer-inspector-label">{t("fillMode")}</span>
          <div className="layer-inspector-segmented" role="group" aria-label={t("fillMode")}>
            {FILL_MODES.map((mode) => (
              <button
                key={mode.value}
                type="button"
                className={`layer-inspector-segment ${fillMode === mode.value ? "active" : ""}`}
                aria-pressed={fillMode === mode.value}
                onClick={() =>
                  applyChange(
                    { fill: getFillColorForMode(strokeColor, mode.value) },
                    `Adjust ${layerLabel.toLowerCase()} fill`,
                  )
                }
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {supportsFill(layer.type) && (
        <ColorField
          label={layer.type === ToolType.Highlight ? t("tint") : t("fill")}
          value={fillInputValue}
          note={
            layer.type === ToolType.Rectangle || layer.type === ToolType.Ellipse
              ? fillMode === "soft"
                ? t("softFillActive")
                : fillColor === "transparent"
                  ? t("outlineOnly")
                  : undefined
              : undefined
          }
          onChange={(next) => applyChange({ fill: next }, `Change ${layerLabel.toLowerCase()} fill`)}
        />
      )}

      {strokeWidthValue !== null && (
        <RangeField
          label={t("strokeWidth")}
          value={strokeWidthValue}
          min={1}
          max={20}
          step={1}
          displayValue={`${Math.round(strokeWidthValue)}px`}
          onCommit={(next) => applyChange({ strokeWidth: next }, `Adjust ${layerLabel.toLowerCase()} stroke`)}
        />
      )}

      {fontSizeValue !== null && (
        <RangeField
          label={t("textSize")}
          value={fontSizeValue}
          min={8}
          max={120}
          step={1}
          displayValue={`${Math.round(fontSizeValue)}px`}
          onCommit={(next) => applyChange({ fontSize: next }, "Resize text")}
        />
      )}

      {(layer.type === ToolType.Rectangle || layer.type === ToolType.Spotlight) && (
        <RangeField
          label={t("cornerRadius")}
          value={getNumberAttr(layer.attrs.cornerRadius, layer.type === ToolType.Spotlight ? 8 : 0)}
          min={0}
          max={48}
          step={2}
          displayValue={`${Math.round(getNumberAttr(layer.attrs.cornerRadius, layer.type === ToolType.Spotlight ? 8 : 0))}px`}
          onCommit={(next) => applyChange({ cornerRadius: next }, "Adjust corner radius")}
        />
      )}

      {layer.type === ToolType.Spotlight && spotlightOpacityValue !== null && (
        <RangeField
          label={t("spotlightDimOpacity")}
          value={spotlightOpacityValue}
          min={0.1}
          max={0.95}
          step={0.05}
          displayValue={`${Math.round(spotlightOpacityValue * 100)}%`}
          onCommit={(next) => applyChange({ opacity: next }, "Adjust spotlight dim opacity")}
        />
      )}

      {layer.type === ToolType.Arrow && (
        <>
          <div className="layer-inspector-field">
            <span className="layer-inspector-label">{t("arrowEnd")}</span>
            <div className="layer-inspector-segment-group" role="group" aria-label={t("arrowEnd")}>
              <button
                type="button"
                className={`layer-inspector-segment ${layer.attrs.arrowEnd !== "double" ? "active" : ""}`}
                aria-pressed={layer.attrs.arrowEnd !== "double"}
                onClick={() => applyChange({ arrowEnd: "single" }, "Single arrow")}
              >
                {t("arrowSingle")}
              </button>
              <button
                type="button"
                className={`layer-inspector-segment ${layer.attrs.arrowEnd === "double" ? "active" : ""}`}
                aria-pressed={layer.attrs.arrowEnd === "double"}
                onClick={() => applyChange({ arrowEnd: "double" }, "Double arrow")}
              >
                {t("arrowDouble")}
              </button>
            </div>
          </div>
          <div className="layer-inspector-field">
            <span className="layer-inspector-label">{t("lineStyle")}</span>
            <div className="layer-inspector-segment-group" role="group" aria-label={t("lineStyle")}>
              <button
                type="button"
                className={`layer-inspector-segment ${(layer.attrs.dash?.length ?? 0) === 0 ? "active" : ""}`}
                aria-pressed={(layer.attrs.dash?.length ?? 0) === 0}
                onClick={() => applyChange({ dash: undefined }, "Solid line")}
              >
                {t("lineStyleSolid")}
              </button>
              <button
                type="button"
                className={`layer-inspector-segment ${(layer.attrs.dash?.length ?? 0) > 0 ? "active" : ""}`}
                aria-pressed={(layer.attrs.dash?.length ?? 0) > 0}
                onClick={() => applyChange({ dash: [8, 6] }, "Dashed line")}
              >
                {t("lineStyleDashed")}
              </button>
            </div>
          </div>
        </>
      )}

      {opacityValue !== null && (
        <RangeField
          label={t("opacity")}
          value={opacityValue}
          min={0.1}
          max={1}
          step={0.02}
          displayValue={`${Math.round(opacityValue * 100)}%`}
          onCommit={(next) => applyChange({ opacity: next }, `Adjust ${layerLabel.toLowerCase()} opacity`)}
        />
      )}

      {layer.type === ToolType.Blur && (
        <div className="layer-inspector-field">
          <span className="layer-inspector-label">{t("blurMode")}</span>
          <div className="layer-inspector-segment-group">
            {[
              { id: "pixelate", label: t("blurModePixelate") },
              { id: "blur", label: t("blurModeSmooth") },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                className={`layer-inspector-segment ${(layer.attrs.blurMode ?? "pixelate") === mode.id ? "active" : ""}`}
                onClick={() =>
                  applyChange(
                    { blurMode: mode.id as "blur" | "pixelate" },
                    "Adjust blur mode",
                  )
                }
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {blurIntensityValue !== null && (
        <RangeField
          label={t("intensity")}
          value={blurIntensityValue}
          min={4}
          max={24}
          step={1}
          displayValue={String(Math.round(blurIntensityValue))}
          onCommit={(next) => applyChange({ blurIntensity: next }, "Adjust blur intensity")}
        />
      )}

      {(layer.type === ToolType.NumberLabel || layer.type === ToolType.Magnifier || layer.type === ToolType.Stamp) && radiusValue !== null && (
        <RangeField
          label={t("markerSize")}
          value={radiusValue}
          min={layer.type === ToolType.Stamp ? 14 : layer.type === ToolType.Magnifier ? 20 : MIN_NUMBER_LABEL_RADIUS}
          max={layer.type === ToolType.Stamp ? 100 : layer.type === ToolType.Magnifier ? 200 : MAX_NUMBER_LABEL_RADIUS}
          step={1}
          displayValue={`${Math.round(radiusValue * 2)}px`}
          onCommit={(next) => applyChange({ radius: next }, `Resize ${layerLabel.toLowerCase()}`)}
        />
      )}

      {numberValue !== null && (
        <NumberField
          label={t("markerNumber")}
          value={numberValue}
          min={1}
          onCommit={(next) => applyChange({ number: next }, "Change marker number")}
        />
      )}
    </div>
  );
}
