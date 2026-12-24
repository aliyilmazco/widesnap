import { ToolType } from "@/shared/types";

export function supportsStroke(type: ToolType): boolean {
  return [
    ToolType.Freehand,
    ToolType.Arrow,
    ToolType.Rectangle,
    ToolType.Ellipse,
    ToolType.Text,
    ToolType.Measure,
    ToolType.Spotlight,
    ToolType.Magnifier,
    ToolType.Stamp,
  ].includes(type);
}

export function supportsFill(type: ToolType): boolean {
  return [ToolType.Rectangle, ToolType.Ellipse, ToolType.Highlight, ToolType.NumberLabel, ToolType.Stamp].includes(type);
}
