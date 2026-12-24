import { describe, expect, it } from "vitest";
import { ToolType, type AnnotationNode } from "@/shared/types";
import {
  DEFAULT_EMPTY_STATE,
  getEditorSessionParams,
  getRestoringCaptureEmptyState,
  getUnavailableCaptureEmptyState,
  hasValidImageSize,
  normalizeSelectionSnapshot,
  serializeDraftMeta,
} from "@/editor/editorSession";

describe("editorSession", () => {
  const layers: AnnotationNode[] = [
    { id: "node-1", type: ToolType.Rectangle, name: "rectangle-node-1", visible: true, locked: false, attrs: {} },
    { id: "node-2", type: ToolType.Text, name: "text-node-2", visible: true, locked: false, attrs: { text: "Label" } },
  ];

  it("parses editor session ids and prefers history as the restore target", () => {
    expect(getEditorSessionParams("?captureId=capture-1&historyId=history-1")).toEqual({
      captureId: "capture-1",
      historyId: "history-1",
      restoreId: "history-1",
    });
    expect(getEditorSessionParams("?captureId=%20%20")).toEqual({
      captureId: null,
      historyId: null,
      restoreId: null,
    });
  });

  it("normalizes selection to layers that still exist", () => {
    expect(normalizeSelectionSnapshot(layers, ["missing", "node-1", "node-2"], "missing")).toEqual({
      selectedIds: ["node-1", "node-2"],
      selectedId: "node-2",
    });
    expect(normalizeSelectionSnapshot(layers, ["node-1"], "node-1")).toEqual({
      selectedIds: ["node-1"],
      selectedId: "node-1",
    });
  });

  it("detects valid image dimensions", () => {
    expect(hasValidImageSize({ width: 1200, height: 800 })).toBe(true);
    expect(hasValidImageSize({ width: 0, height: 800 })).toBe(false);
    expect(hasValidImageSize({ width: 1200, height: 0 })).toBe(false);
  });

  it("serializes draft metadata with the same stable JSON shape", () => {
    expect(
      serializeDraftMeta({
        imageSize: { width: 100, height: 80 },
        layers,
        selectedId: "node-2",
        selectedIds: ["node-1", "node-2"],
      })
    ).toBe(JSON.stringify({
      imageSize: { width: 100, height: 80 },
      layers,
      selectedId: "node-2",
      selectedIds: ["node-1", "node-2"],
    }));
  });

  it("returns specific empty-state copy for restore failures", () => {
    expect(getUnavailableCaptureEmptyState({ captureId: null, historyId: "history-1", restoreId: "history-1" }).kicker).toBe("Capture unavailable");
    expect(getUnavailableCaptureEmptyState({ captureId: "capture-1", historyId: null, restoreId: "capture-1" }).kicker).toBe("Session expired");
    expect(getUnavailableCaptureEmptyState({ captureId: null, historyId: null, restoreId: null })).toBe(DEFAULT_EMPTY_STATE);
    expect(getRestoringCaptureEmptyState({ captureId: null, historyId: "history-1", restoreId: "history-1" }).kicker).toBe("Opening capture");
  });
});
