import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/extension";

const VIDEO_SESSION_JOURNAL_PREFIX = "widesnapVideoRecordingJournal:";
const REFRESH_VIDEO_RECORDING_STATE = "REFRESH_VIDEO_RECORDING_STATE";
const UI_REVIEW_DIR = resolve(process.cwd(), "coverage", "ui-review");

mkdirSync(UI_REVIEW_DIR, { recursive: true });

async function waitForVideoRecordingReconciliation(page: Page): Promise<void> {
  const response = await page.evaluate(async (messageType) => (
    chrome.runtime.sendMessage({ type: messageType })
  ), REFRESH_VIDEO_RECORDING_STATE) as { ok?: boolean; error?: string } | undefined;
  if (response?.ok !== true) {
    throw new Error(response?.error ?? "Video recording reconciliation failed.");
  }
}

async function appendSyntheticVideoSessionEvent(
  page: Page,
  event: {
    version: 1;
    ownerId: string;
    ownerGeneration: number;
    revision: number;
    kind: "snapshot" | "tombstone";
    session?: Record<string, unknown>;
  },
): Promise<void> {
  await page.evaluate(async ({ prefix, journalEvent }) => {
    await chrome.storage.session.set({
      [`${prefix}${crypto.randomUUID()}`]: journalEvent,
    });
  }, { prefix: VIDEO_SESSION_JOURNAL_PREFIX, journalEvent: event });
}

async function seedSyntheticVideoResult(
  page: Page,
  id: string,
  options: { playable?: boolean } = {},
): Promise<void> {
  await page.evaluate(async ({ recordingId, playable }) => {
    let videoBlob = new Blob(["widesnap-video-e2e"], { type: "video/webm" });
    if (playable) {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 180;
      const drawing = canvas.getContext("2d");
      const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
        .find((candidate) => MediaRecorder.isTypeSupported(candidate));
      if (!drawing || typeof canvas.captureStream !== "function" || !mimeType) {
        throw new Error("A playable WebM fixture is unavailable.");
      }

      const stream = canvas.captureStream(12);
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      const stopped = new Promise<void>((resolve, reject) => {
        recorder.addEventListener("dataavailable", (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        });
        recorder.addEventListener("stop", () => resolve(), { once: true });
        recorder.addEventListener(
          "error",
          () => reject(new Error("The playable WebM fixture could not be recorded.")),
          { once: true },
        );
      });
      recorder.start(100);
      for (let frame = 0; frame < 10; frame += 1) {
        drawing.fillStyle = frame % 2 === 0 ? "#07101d" : "#173657";
        drawing.fillRect(0, 0, canvas.width, canvas.height);
        drawing.fillStyle = "#f47b20";
        drawing.fillRect(24, 126, 24 + frame * 24, 8);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      recorder.stop();
      await stopped;
      stream.getTracks().forEach((track) => track.stop());
      videoBlob = new Blob(chunks, { type: mimeType });
      if (videoBlob.size === 0) throw new Error("The playable WebM fixture is empty.");
    }

    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("widesnap-video-recordings", 3);
      request.addEventListener("upgradeneeded", () => {
        const db = request.result;
        const transaction = request.transaction!;
        const results = db.objectStoreNames.contains("results")
          ? transaction.objectStore("results")
          : db.createObjectStore("results", { keyPath: "id" });
        if (!results.indexNames.contains("by-created-at")) {
          results.createIndex("by-created-at", "createdAt", { unique: false });
        }
        const chunks = db.objectStoreNames.contains("chunks")
          ? transaction.objectStore("chunks")
          : db.createObjectStore("chunks", { keyPath: ["id", "sequence"] });
        if (!chunks.indexNames.contains("by-recording")) {
          chunks.createIndex("by-recording", "id", { unique: false });
        }
        if (!chunks.indexNames.contains("by-created-at")) {
          chunks.createIndex("by-created-at", "createdAt", { unique: false });
        }
        if (!db.objectStoreNames.contains("summaries")) {
          db.createObjectStore("summaries", { keyPath: "id" });
        }
      });
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => reject(request.error));
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(["results", "summaries"], "readwrite");
      const result = {
        id: recordingId,
        createdAt: Date.now(),
        completedAt: Date.now(),
        title: "Video result test",
        url: "https://example.com/video",
        options: { quality: "1080p", includeAudio: false },
        blob: videoBlob,
      };
      transaction.objectStore("results").put(result);
      transaction.objectStore("summaries").put({
        id: result.id,
        createdAt: result.createdAt,
        completedAt: result.completedAt,
        title: result.title,
        options: result.options,
      });
      transaction.addEventListener("complete", () => resolve());
      transaction.addEventListener("abort", () => reject(transaction.error));
      transaction.addEventListener("error", () => reject(transaction.error));
    });
    database.close();
  }, { recordingId: id, playable: options.playable ?? false });
}

test.describe("video lifecycle", () => {
  test("updates recording controls from live session storage changes", async ({ openPopup }) => {
    const popup = await openPopup();
    const session: Record<string, unknown> = {
      id: "video-e2e",
      tabId: 7,
      windowId: 3,
      title: "Video test",
      url: "https://example.com/video",
      options: { quality: "1080p", includeAudio: false },
      startedAt: Date.now(),
      status: "recording",
    };

    await waitForVideoRecordingReconciliation(popup);
    await appendSyntheticVideoSessionEvent(popup, {
      version: 1,
      ownerId: "video-e2e",
      ownerGeneration: 1,
      revision: 1,
      kind: "snapshot",
      session,
    });
    const recordingStatus = popup.getByLabel("Video recording");
    await expect(recordingStatus).toHaveAttribute("data-video-status", "recording");
    await expect(popup.getByText("Active tab")).toBeVisible();
    await expect(popup.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(popup.getByRole("button", { name: "Stop recording" })).toBeVisible();
    await popup.setViewportSize({ width: 420, height: 600 });
    await popup.screenshot({
      animations: "disabled",
      path: resolve(UI_REVIEW_DIR, "popup-recording-active-420x600.png"),
    });

    await appendSyntheticVideoSessionEvent(popup, {
      version: 1,
      ownerId: "video-e2e",
      ownerGeneration: 1,
      revision: 2,
      kind: "snapshot",
      session: { ...session, status: "paused" },
    });
    await expect(popup.getByRole("button", { name: "Resume" })).toBeVisible();

    await appendSyntheticVideoSessionEvent(popup, {
      version: 1,
      ownerId: "video-e2e",
      ownerGeneration: 1,
      revision: 3,
      kind: "tombstone",
    });
    await expect(popup.getByRole("button", { name: "Record Video" })).toBeVisible();
    await popup.close();
  });

  test("keeps a completed download until the user chooses and confirms permanent deletion", async ({
    extensionId,
    serviceWorkerContext,
  }) => {
    const recordingId = "video-result-e2e";
    const page = await serviceWorkerContext.newPage();
    await page.goto(`chrome-extension://${extensionId}/src/video-result/index.html`);
    await seedSyntheticVideoResult(page, recordingId);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/src/video-result/index.html?recordingId=${recordingId}`);
    await expect(page.getByRole("heading", { name: "Your video is ready" })).toBeVisible();
    await page.screenshot({
      animations: "disabled",
      path: resolve(UI_REVIEW_DIR, "video-result-loaded-1280x800.png"),
    });
    await page.getByRole("button", { name: "Download" }).click();
    const completedDialog = page.getByRole("alertdialog", { name: "Download complete" });
    await expect(completedDialog).toBeVisible();
    await completedDialog.getByRole("button", { name: "Keep until cleanup" }).click();
    await expect(page.getByRole("heading", { name: "Your video is ready" })).toBeVisible();

    await page.getByRole("button", { name: "Delete video" }).click();
    const deleteDialog = page.getByRole("alertdialog", { name: "Delete this video?" });
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: "Your video is ready" })).toBeVisible();

    await page.getByRole("button", { name: "Delete video" }).click();
    await page.getByRole("alertdialog", { name: "Delete this video?" })
      .getByRole("button", { name: "Delete permanently" })
      .click();
    await expect(page.getByRole("alert")).toContainText("This video is no longer available.");
    await page.close();
  });

  test("opens the focused video editor in the saved theme without narrow-screen overflow", async ({
    extensionId,
    serviceWorkerContext,
  }) => {
    const recordingId = "video-editor-e2e";
    const page = await serviceWorkerContext.newPage();
    await page.goto(`chrome-extension://${extensionId}/src/video-editor/index.html`);
    await seedSyntheticVideoResult(page, recordingId, { playable: true });
    await page.evaluate(async () => {
      const current = await chrome.storage.sync.get("settings");
      await chrome.storage.sync.set({
        settings: { ...(current.settings ?? {}), theme: "light" },
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/src/video-editor/index.html?recordingId=${recordingId}`);
    await expect(page.getByRole("heading", { name: "Edit your video" })).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-theme", "light");
    await expect.poll(() => page.locator(".video-editor-card").evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        height: Math.round(rect.height),
        width: Math.round(rect.width),
        x: Math.round(rect.x),
        y: Math.round(rect.y),
      };
    })).toEqual({ height: 800, width: 1280, x: 0, y: 0 });
    await expect(page.getByText("Stored locally", { exact: true })).toBeVisible();
    await expect(page.getByText("1080p")).toBeVisible();
    await expect(page.getByLabel("Trim range")).toBeVisible();
    await expect(page.getByText("Your original recording stays unchanged and stored locally.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reset edits" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Download original" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete video" })).toBeVisible();
    await page.screenshot({
      animations: "disabled",
      path: resolve(UI_REVIEW_DIR, "video-editor-loaded-1280x800.png"),
    });

    await page.evaluate(() => {
      const nativeDownload = chrome.downloads.download.bind(chrome.downloads);
      const testState = globalThis as typeof globalThis & {
        __widesnapRequestedVideoFilenames?: string[];
      };
      testState.__widesnapRequestedVideoFilenames = [];
      Object.defineProperty(chrome.downloads, "download", {
        configurable: true,
        value: (options: chrome.downloads.DownloadOptions) => {
          testState.__widesnapRequestedVideoFilenames?.push(options.filename ?? "");
          return nativeDownload({ ...options, saveAs: false });
        },
      });
    });

    await page.getByRole("button", { name: "Preview trim" }).click();
    await expect.poll(() => page.locator("video").evaluate((video) => (
      (video as HTMLVideoElement).currentTime
    ))).toBeGreaterThan(0);

    const editedVideoDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download edited video" }).click();
    await expect(await editedVideoDownload.then((download) => download.path())).not.toBeNull();
    await expect(page.getByRole("button", { name: "Download edited video" })).toBeVisible({
      timeout: 30_000,
    });

    const gifDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download GIF" }).click();
    await expect(await gifDownload.then((download) => download.path())).not.toBeNull();
    await expect(page.getByRole("button", { name: "Download GIF" })).toBeVisible({
      timeout: 30_000,
    });

    const renderEvidence = await page.evaluate(async () => {
      const items = await chrome.downloads.search({ orderBy: ["-startTime"] });
      const testState = globalThis as typeof globalThis & {
        __widesnapRequestedVideoFilenames?: string[];
      };
      return {
        requestedFilenames: testState.__widesnapRequestedVideoFilenames ?? [],
        completedMimes: items
          .filter((item) => item.state === "complete")
          .map((item) => item.mime),
      };
    });
    expect(renderEvidence.requestedFilenames).toEqual([
      expect.stringMatching(/-trimmed\.webm$/),
      expect.stringMatching(/-trimmed\.gif$/),
    ]);
    expect(renderEvidence.completedMimes).toEqual(expect.arrayContaining([
      expect.stringMatching(/^video\/webm/),
      "image/gif",
    ]));

    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");
    // The theme is applied before it is stored, so wait for the write before reloading.
    await expect.poll(() => page.evaluate(async () => {
      const { settings } = await chrome.storage.sync.get("settings");
      return (settings as { theme?: string } | undefined)?.theme;
    })).toBe("dark");
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");

    await page.setViewportSize({ width: 375, height: 812 });
    await expect.poll(() => page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }))).toEqual({ clientWidth: 375, scrollWidth: 375 });
    await expect(page.getByRole("button", { name: "Preview trim" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Download edited video" })).toBeEnabled();
    await page.close();
  });
});
