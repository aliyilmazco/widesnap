import type Konva from "konva";
import { loadImageElement } from "./imageUtils";
import { t } from "@/shared/i18n";

export interface ExportBounds {
  width: number;
  height: number;
}

const stageCaptureQueues = new WeakMap<Konva.Stage, Promise<void>>();

function withStageCaptureQueue<T>(
  stage: Konva.Stage,
  task: () => Promise<T>,
): Promise<T> {
  const previous = stageCaptureQueues.get(stage);
  const run = previous
    ? previous.catch(() => undefined).then(task)
    : task();
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  stageCaptureQueues.set(stage, tail);
  void tail.finally(() => {
    if (stageCaptureQueues.get(stage) === tail) {
      stageCaptureQueues.delete(stage);
    }
  });
  return run;
}

export function clampRenderScale(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return Math.min(1, Math.max(0.02, scale));
}

function waitForNextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export async function captureStageDataUrl(
  stage: Konva.Stage,
  bounds: ExportBounds,
  renderScale = 1
): Promise<string> {
  return withStageCaptureQueue(stage, () =>
    captureStageDataUrlUnsafe(stage, bounds, renderScale)
  );
}

async function captureStageDataUrlUnsafe(
  stage: Konva.Stage,
  bounds: ExportBounds,
  renderScale: number,
): Promise<string> {
  const scale = clampRenderScale(renderScale);
  const width = Math.max(1, Math.round(bounds.width * scale));
  const height = Math.max(1, Math.round(bounds.height * scale));
  const container = stage.container();
  const previousContainerVisibility = container.style.visibility;
  const previousSize = { width: stage.width(), height: stage.height() };
  const previousScale = { x: stage.scaleX(), y: stage.scaleY() };
  const previousPosition = { x: stage.x(), y: stage.y() };
  const exportHiddenNodes = [
    stage.findOne(".editor-transformer"),
    stage.findOne(".editor-crop-overlay"),
    ...Array.from(stage.find(".editor-blur-boundary")),
  ].filter((node): node is Konva.Node => Boolean(node));
  const previousVisibility = exportHiddenNodes.map((node) => ({
    node,
    visible: node.visible(),
  }));

  try {
    container.style.visibility = "hidden";
    previousVisibility.forEach(({ node }) => node.visible(false));
    stage.scale({ x: scale, y: scale });
    stage.position({ x: 0, y: 0 });
    stage.width(width);
    stage.height(height);
    stage.batchDraw();
    await waitForNextFrame();

    return stage.toDataURL({
      x: 0,
      y: 0,
      width,
      height,
      pixelRatio: 1,
    });
  } finally {
    previousVisibility.forEach(({ node, visible }) => node.visible(visible));
    stage.scale(previousScale);
    stage.position(previousPosition);
    stage.width(previousSize.width);
    stage.height(previousSize.height);
    container.style.visibility = previousContainerVisibility;
    stage.batchDraw();
  }
}

export async function loadStageImage(
  stage: Konva.Stage,
  bounds: ExportBounds,
  renderScale = 1
): Promise<HTMLImageElement> {
  const dataUrl = await captureStageDataUrl(stage, bounds, renderScale);
  return loadImageElement(dataUrl, t("exportStageImageFailed"));
}
