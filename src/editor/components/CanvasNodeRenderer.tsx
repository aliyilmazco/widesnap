import { Arrow, Circle, Ellipse, Group, Image as KonvaImage, Line, Rect, Shape, Text } from "react-konva";
import { ToolType, type AnnotationNode, type StampKind } from "@/shared/types";
import { createObscuredRegion } from "../blurUtils";
import type Konva from "konva";
import { useMemo } from "react";

import { EDITOR_ACCENT_COLOR as ACCENT_COLOR } from "../editorColors";
import { getNumberLabelMetrics } from "../numberLabelMetrics";
import {
  getArrowHeadSize,
  getLayerPivot,
  getLayerRotation,
  getLayerVisualBounds,
  getMeasureLabelFontSize,
} from "../layerTransform";
import { STAMP_GLYPHS } from "../drawingUtils";

export interface CanvasNodeCommonProps {
  id: string;
  draggable: boolean;
  onDragStart: (event?: Konva.KonvaEventObject<DragEvent>) => void;
  onDragMove: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onClick: (event: Konva.KonvaEventObject<MouseEvent>) => void;
  onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformStart: (event: Konva.KonvaEventObject<Event>) => void;
  onTransformEnd: (event: Konva.KonvaEventObject<Event>) => void;
}

interface CanvasNodeRendererProps {
  node: AnnotationNode;
  sourceImage: HTMLImageElement | null;
  commonProps: CanvasNodeCommonProps;
  onOpenTextEditor: (nodeId: string, attrs: AnnotationNode["attrs"]) => void;
}

export function CanvasNodeRenderer({
  node,
  sourceImage,
  commonProps,
  onOpenTextEditor,
}: CanvasNodeRendererProps) {
  if (!node.visible) return null;

  const pivot = getLayerPivot(node);
  const toLocalPoints = (points: number[] | undefined) =>
    (points ?? []).map((point, index) => point - (index % 2 === 0 ? pivot.x : pivot.y));
  const presentationProps = {
    ...commonProps,
    x: pivot.x,
    y: pivot.y,
    rotation: getLayerRotation(node),
  };

  switch (node.type) {
    case ToolType.Freehand: {
      const attrs = node.attrs;
      return (
        <Group {...presentationProps}>
          <Line
            points={toLocalPoints(attrs.points)}
            stroke={attrs.stroke}
            strokeWidth={attrs.strokeWidth}
            hitStrokeWidth={20}
            lineCap="round"
            lineJoin="round"
            tension={0.5}
          />
        </Group>
      );
    }
    case ToolType.Arrow: {
      const attrs = node.attrs;
      const arrowHeadSize = getArrowHeadSize(attrs.strokeWidth);
      return (
        <Group {...presentationProps}>
          <Arrow
            points={toLocalPoints(attrs.points)}
            stroke={attrs.stroke}
            strokeWidth={attrs.strokeWidth}
            hitStrokeWidth={20}
            fill={attrs.fill}
            pointerLength={arrowHeadSize.pointerLength}
            pointerWidth={arrowHeadSize.pointerWidth}
            pointerAtBeginning={attrs.arrowEnd === "double"}
            dash={attrs.dash}
          />
        </Group>
      );
    }
    case ToolType.Rectangle: {
      const attrs = node.attrs;
      return (
        <Group {...presentationProps}>
          <Rect
            x={(attrs.x ?? 0) - pivot.x}
            y={(attrs.y ?? 0) - pivot.y}
            width={attrs.width ?? 0}
            height={attrs.height ?? 0}
            stroke={attrs.stroke}
            strokeWidth={attrs.strokeWidth}
            fill={attrs.fill}
            cornerRadius={attrs.cornerRadius ?? 0}
          />
        </Group>
      );
    }
    case ToolType.Ellipse: {
      const attrs = node.attrs;
      return (
        <Group {...presentationProps}>
          <Ellipse
            x={(attrs.x ?? 0) - pivot.x}
            y={(attrs.y ?? 0) - pivot.y}
            radiusX={attrs.radiusX ?? 0}
            radiusY={attrs.radiusY ?? 0}
            stroke={attrs.stroke}
            strokeWidth={attrs.strokeWidth}
            fill={attrs.fill}
          />
        </Group>
      );
    }
    case ToolType.Text: {
      const attrs = node.attrs;
      const hasBg = Boolean(attrs.backgroundFill && attrs.backgroundFill !== "transparent");
      const bgPadding = attrs.backgroundPadding ?? 6;
      const bgRadius = attrs.backgroundRadius ?? 4;
      const bgOpacity = attrs.backgroundOpacity ?? 1;
      const fontSize = attrs.fontSize ?? 20;
      const text = attrs.text ?? "";
      const lines = text.split("\n");
      const longestLine = lines.reduce((max, line) => Math.max(max, line.length), 0);
      const estimatedW = Math.max(fontSize, longestLine * fontSize * 0.58) + bgPadding * 2;
      const estimatedH = Math.max(fontSize * 1.3, lines.length * fontSize * 1.3) + bgPadding * 2;

      return (
        <Group {...presentationProps}>
          <Group x={(attrs.x ?? 0) - pivot.x} y={(attrs.y ?? 0) - pivot.y}>
            {hasBg && (
              <Rect
                x={-bgPadding}
                y={-bgPadding}
                width={estimatedW}
                height={estimatedH}
                fill={attrs.backgroundFill}
                opacity={bgOpacity}
                cornerRadius={bgRadius}
              />
            )}
            <Text
              id={`${node.id}-text`}
              text={attrs.text}
              fontSize={attrs.fontSize}
              fill={attrs.fill}
              fontFamily={attrs.fontFamily || "sans-serif"}
              onDblClick={() => onOpenTextEditor(node.id, attrs)}
            />
          </Group>
        </Group>
      );
    }
    case ToolType.Highlight: {
      const attrs = node.attrs;
      return (
        <Group {...presentationProps}>
          <Rect
            x={(attrs.x ?? 0) - pivot.x}
            y={(attrs.y ?? 0) - pivot.y}
            width={attrs.width ?? 0}
            height={attrs.height ?? 0}
            fill={attrs.fill}
            opacity={attrs.opacity}
          />
        </Group>
      );
    }
    case ToolType.Spotlight: {
      const attrs = node.attrs;
      const rectX = (attrs.x ?? 0) - pivot.x;
      const rectY = (attrs.y ?? 0) - pivot.y;
      const rectW = attrs.width ?? 0;
      const rectH = attrs.height ?? 0;
      const r = attrs.cornerRadius ?? 8;
      const opacity = attrs.opacity ?? 0.6;
      const stroke = attrs.stroke ?? ACCENT_COLOR;
      const strokeWidth = attrs.strokeWidth ?? 2;
      const imageW = sourceImage?.width ?? 4000;
      const imageH = sourceImage?.height ?? 4000;

      return (
        <Group {...presentationProps}>
          <Shape
            sceneFunc={(context, shape) => {
              context.beginPath();
              // Dimmed outer overlay
              context.rect(-pivot.x, -pivot.y, imageW, imageH);
              // Clear focus cut-out hole
              const ctx = context as unknown as { roundRect?: (x: number, y: number, w: number, h: number, r: number) => void };
              if (typeof ctx.roundRect === "function") {
                ctx.roundRect(rectX, rectY, rectW, rectH, r);
              } else {
                context.rect(rectX, rectY, rectW, rectH);
              }
              context.fillStrokeShape(shape);
            }}
            fill={`rgba(0, 0, 0, ${opacity})`}
            fillRule="evenodd"
            listening={false}
          />
          <Rect
            x={rectX}
            y={rectY}
            width={rectW}
            height={rectH}
            cornerRadius={r}
            stroke={stroke}
            strokeWidth={strokeWidth}
            shadowColor="rgba(0, 0, 0, 0.4)"
            shadowBlur={10}
            shadowOffsetY={2}
          />
        </Group>
      );
    }
    case ToolType.Magnifier: {
      const attrs = node.attrs;
      const radius = attrs.radius ?? 50;
      const zoomFactor = attrs.zoomFactor ?? 2;
      const stroke = attrs.stroke ?? ACCENT_COLOR;
      const strokeWidth = attrs.strokeWidth ?? 3;
      const centerX = (attrs.x ?? 0) - pivot.x;
      const centerY = (attrs.y ?? 0) - pivot.y;
      const sourceX = attrs.x ?? 0;
      const sourceY = attrs.y ?? 0;

      return (
        <Group {...presentationProps}>
          <Group x={centerX} y={centerY}>
            <Group
              clipFunc={(ctx) => {
                ctx.arc(0, 0, radius, 0, Math.PI * 2, false);
              }}
            >
              {sourceImage && (
                <KonvaImage
                  image={sourceImage}
                  x={-sourceX * zoomFactor}
                  y={-sourceY * zoomFactor}
                  scaleX={zoomFactor}
                  scaleY={zoomFactor}
                  listening={false}
                />
              )}
            </Group>
            <Circle
              radius={radius}
              stroke={stroke}
              strokeWidth={strokeWidth}
              shadowColor="rgba(0, 0, 0, 0.4)"
              shadowBlur={12}
              shadowOffsetY={3}
            />
            <Group x={radius * 0.52} y={radius * 0.52}>
              <Circle radius={11} fill={stroke} />
              <Text
                x={-11}
                y={-11}
                width={22}
                height={22}
                text={`${zoomFactor}x`}
                fontSize={10}
                fill="#FFFFFF"
                fontStyle="bold"
                align="center"
                verticalAlign="middle"
              />
            </Group>
          </Group>
        </Group>
      );
    }
    case ToolType.Stamp: {
      const attrs = node.attrs;
      const radius = attrs.radius ?? 28;
      const stampKind = (attrs.stampKind ?? "check") as StampKind;
      const stampInfo = STAMP_GLYPHS[stampKind] ?? STAMP_GLYPHS.check;
      const fill = attrs.fill ?? stampInfo.defaultColor;
      const stroke = attrs.stroke ?? "#FFFFFF";
      const strokeWidth = attrs.strokeWidth ?? 2;
      const isEmoji = stampKind === "thumbUp" || stampKind === "heart";

      return (
        <Group {...presentationProps}>
          <Group x={(attrs.x ?? 0) - pivot.x} y={(attrs.y ?? 0) - pivot.y}>
            <Circle
              radius={radius}
              fill={fill}
              stroke={stroke}
              strokeWidth={strokeWidth}
              shadowColor="rgba(0, 0, 0, 0.25)"
              shadowBlur={8}
              shadowOffsetY={2}
            />
            <Text
              x={-radius}
              y={-radius + (isEmoji ? 0 : 1)}
              width={radius * 2}
              height={radius * 2}
              text={stampInfo.symbol}
              fontSize={isEmoji ? radius * 1.1 : radius * 1.2}
              fill={isEmoji ? undefined : (attrs.stroke ?? "#FFFFFF")}
              fontStyle="bold"
              align="center"
              verticalAlign="middle"
            />
          </Group>
        </Group>
      );
    }
    case ToolType.Blur: {
      if (!sourceImage) return null;
      const attrs = node.attrs;
      const width = attrs.width ?? 0;
      const height = attrs.height ?? 0;
      const normalizedX = width < 0 ? (attrs.x ?? 0) + width : (attrs.x ?? 0);
      const normalizedY = height < 0 ? (attrs.y ?? 0) + height : (attrs.y ?? 0);
      const visualBounds = getLayerVisualBounds(node) ?? {
        x: normalizedX,
        y: normalizedY,
        width: Math.abs(width),
        height: Math.abs(height),
      };
      const imageWidth = Math.max(0, Math.floor(sourceImage.naturalWidth || sourceImage.width));
      const imageHeight = Math.max(0, Math.floor(sourceImage.naturalHeight || sourceImage.height));
      const visualLeft = Math.floor(visualBounds.x);
      const visualTop = Math.floor(visualBounds.y);
      const visualRight = Math.ceil(visualBounds.x + visualBounds.width);
      const visualBottom = Math.ceil(visualBounds.y + visualBounds.height);
      const sourceX = Math.min(imageWidth, Math.max(0, visualLeft));
      const sourceY = Math.min(imageHeight, Math.max(0, visualTop));
      const sourceRight = Math.min(imageWidth, Math.max(0, visualRight));
      const sourceBottom = Math.min(imageHeight, Math.max(0, visualBottom));
      const sourceWidth = Math.max(0, sourceRight - sourceX);
      const sourceHeight = Math.max(0, sourceBottom - sourceY);
      return (
        <Group {...presentationProps}>
          <BlurRegion
            sourceImage={sourceImage}
            sourceX={sourceX}
            sourceY={sourceY}
            sourceWidth={sourceWidth}
            sourceHeight={sourceHeight}
            canvasOffsetX={sourceX - pivot.x}
            canvasOffsetY={sourceY - pivot.y}
            x={normalizedX - pivot.x}
            y={normalizedY - pivot.y}
            width={Math.abs(width)}
            height={Math.abs(height)}
            blurIntensity={attrs.blurIntensity ?? 10}
            blurMode={attrs.blurMode ?? "pixelate"}
            rotation={getLayerRotation(node)}
          />
        </Group>
      );
    }
    case ToolType.NumberLabel: {
      const attrs = node.attrs;
      const metrics = getNumberLabelMetrics(attrs.number, attrs.radius);
      return (
        <Group {...presentationProps}>
          <Group x={(attrs.x ?? 0) - pivot.x} y={(attrs.y ?? 0) - pivot.y}>
            <Circle radius={metrics.effectiveRadius} fill={attrs.fill} />
            <Text
              x={-metrics.effectiveRadius}
              y={-metrics.effectiveRadius}
              width={metrics.diameter}
              height={metrics.diameter}
              text={metrics.text}
              fontSize={metrics.fontSize}
              fill={attrs.textFill}
              fontStyle="bold"
              align="center"
              verticalAlign="middle"
            />
          </Group>
        </Group>
      );
    }
    case ToolType.Measure: {
      const attrs = node.attrs;
      const points = attrs.points ?? [0, 0, 0, 0];
      const localPoints = toLocalPoints(points);
      const dx = points[2] - points[0];
      const dy = points[3] - points[1];
      const distance = Math.round(Math.sqrt(dx * dx + dy * dy));
      const midX = (localPoints[0] + localPoints[2]) / 2;
      const midY = (localPoints[1] + localPoints[3]) / 2;
      return (
        <Group {...presentationProps}>
          <Line points={localPoints} stroke={attrs.stroke} strokeWidth={attrs.strokeWidth} hitStrokeWidth={20} dash={attrs.dash} />
          <Text
            x={midX}
            y={midY - getMeasureLabelFontSize(attrs.strokeWidth) - 2}
            text={`${distance}px`}
            fontSize={getMeasureLabelFontSize(attrs.strokeWidth)}
            fill={attrs.stroke ?? ACCENT_COLOR}
            fontStyle="bold"
            align="center"
          />
        </Group>
      );
    }
  }
}

function BlurRegion({
  sourceImage,
  sourceX,
  sourceY,
  sourceWidth,
  sourceHeight,
  canvasOffsetX,
  canvasOffsetY,
  x,
  y,
  width,
  height,
  blurIntensity,
  blurMode = "pixelate",
  rotation,
}: {
  sourceImage: HTMLImageElement;
  sourceX: number;
  sourceY: number;
  sourceWidth: number;
  sourceHeight: number;
  canvasOffsetX: number;
  canvasOffsetY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  blurIntensity: number;
  blurMode?: "blur" | "pixelate";
  rotation: number;
}) {
  const absW = Math.abs(width);
  const absH = Math.abs(height);
  const sampleWidth = Math.abs(sourceWidth);
  const sampleHeight = Math.abs(sourceHeight);
  const intensity = Math.max(4, blurIntensity || 10);

  const obscuredCanvas = useMemo(() => {
    if (absW < 1 || absH < 1 || sampleWidth < 1 || sampleHeight < 1) return null;
    return createObscuredRegion(
      sourceImage,
      sourceX,
      sourceY,
      sampleWidth,
      sampleHeight,
      intensity,
      blurMode,
    );
  }, [
    absH,
    absW,
    blurMode,
    intensity,
    sampleHeight,
    sampleWidth,
    sourceImage,
    sourceX,
    sourceY,
  ]);
  const inverseRotation = -rotation;
  const radians = inverseRotation * Math.PI / 180;
  const inverseX = canvasOffsetX * Math.cos(radians) - canvasOffsetY * Math.sin(radians);
  const inverseY = canvasOffsetX * Math.sin(radians) + canvasOffsetY * Math.cos(radians);

  return (
    <Group>
      <Group clipX={x} clipY={y} clipWidth={absW} clipHeight={absH}>
        {obscuredCanvas && (
          <Group x={inverseX} y={inverseY} rotation={inverseRotation} listening={false}>
            <KonvaImage image={obscuredCanvas} width={sampleWidth} height={sampleHeight} />
          </Group>
        )}
      </Group>
      <Rect
        name="editor-blur-boundary"
        x={x}
        y={y}
        width={absW}
        height={absH}
        stroke={ACCENT_COLOR}
        strokeWidth={1}
        dash={[4, 4]}
      />
    </Group>
  );
}
