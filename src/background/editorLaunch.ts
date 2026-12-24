import { createCapturedImageSession } from "@/shared/messages";
import { saveToHistory, updateHistoryThumbnail } from "@/shared/history";

export interface CaptureSourceMetadata {
  url?: string;
  title?: string;
}

interface PrepareEditorLaunchDeps {
  createCaptureSession?: (dataUrl: string) => Promise<string>;
  persistHistory?: (
    dataUrl: string,
    mode: string,
    pageUrl: string,
    pageTitle: string,
    options?: { thumbnailMode?: "eager" | "deferred" }
  ) => Promise<string>;
  persistThumbnail?: (id: string, dataUrl: string) => Promise<void>;
  log?: Pick<Console, "error">;
}

export interface EditorLaunchState {
  captureId?: string;
  historyId?: string;
}

export async function prepareEditorLaunchState(
  dataUrl: string,
  mode: string,
  source: CaptureSourceMetadata,
  deps: PrepareEditorLaunchDeps = {}
): Promise<EditorLaunchState> {
  const {
    createCaptureSession = createCapturedImageSession,
    persistHistory = saveToHistory,
    persistThumbnail = updateHistoryThumbnail,
    log = console,
  } = deps;

  let historyId: string | undefined;
  let captureId: string | undefined;
  let historyError: unknown;
  let captureError: unknown;

  try {
    historyId = await persistHistory(
      dataUrl,
      mode,
      source.url || "",
      source.title || "",
      { thumbnailMode: "deferred" }
    );
  } catch (error) {
    historyError = error;
    log.error("[WideSnap] Failed to save to history:", error);
  }

  if (!historyId) {
    try {
      captureId = await createCaptureSession(dataUrl);
    } catch (error) {
      captureError = error;
      log.error("[WideSnap] Failed to create capture session:", error);
    }
  }

  if (!historyId && !captureId) {
    throw captureError ?? historyError ?? new Error("Failed to persist capture");
  }

  if (historyId) {
    void persistThumbnail(historyId, dataUrl).catch((error) => {
      log.error("[WideSnap] Failed to update history thumbnail:", error);
    });
  }

  return { captureId, historyId };
}
