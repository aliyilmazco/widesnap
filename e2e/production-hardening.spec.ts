import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { test, expect } from "./fixtures/extension";

// Keep the deterministic fixture outside the `ss-*` namespace swept by
// asynchronous startup orphan cleanup. Production history ids remain `ss-*`.
const HISTORY_ID = "e2e-editor-hardening";
const UI_REVIEW_DIR = resolve(process.cwd(), "coverage", "ui-review");
const ICON_DATA_URL = `data:image/png;base64,${readFileSync(
  join(process.cwd(), "public/icons/icon-128.png"),
).toString("base64")}`;

mkdirSync(UI_REVIEW_DIR, { recursive: true });

const DRAFT_LAYER = {
  id: "e2e-rectangle",
  type: "rectangle",
  name: "E2E Rectangle",
  visible: true,
  locked: false,
  attrs: {
    x: 16,
    y: 20,
    width: 72,
    height: 48,
    stroke: "#ff7a18",
    strokeWidth: 4,
    fill: "transparent",
  },
};

async function openSeededEditor(
  context: BrowserContext,
  extensionId: string,
  openPopup: () => Promise<Page>,
): Promise<Page> {
  const popup = await openPopup();
  await popup.evaluate(
    async ({ historyId, imageDataUrl, layer }) => {
      const timestamp = Date.now();
      await chrome.storage.local.set({
        screenshotHistory: [
          {
            id: historyId,
            timestamp,
            thumbnail: imageDataUrl,
            mode: "visible-area",
            pageUrl: "https://example.test/editor-hardening",
            pageTitle: "WideSnap Editor Hardening",
          },
        ],
        [`screenshotHistoryImage:${historyId}`]: imageDataUrl,
        [`screenshotHistoryThumbnail:${historyId}`]: imageDataUrl,
        [`editorDraftImage:${historyId}`]: imageDataUrl,
        [`editorDraftMeta:${historyId}`]: {
          imageSize: { width: 128, height: 128 },
          layers: [layer],
          selectedId: layer.id,
          selectedIds: [layer.id],
          updatedAt: timestamp,
        },
      });
    },
    { historyId: HISTORY_ID, imageDataUrl: ICON_DATA_URL, layer: DRAFT_LAYER },
  );
  await popup.reload();
  await popup.setViewportSize({ width: 420, height: 600 });
  await expect(popup.getByText("WideSnap Editor Hardening")).toBeVisible();
  await popup.screenshot({
    animations: "disabled",
    path: resolve(UI_REVIEW_DIR, "popup-history-with-draft-420x600.png"),
  });
  await popup.close();

  const editor = await context.newPage();
  await editor.goto(
    `chrome-extension://${extensionId}/src/editor/index.html?historyId=${HISTORY_ID}`,
  );
  const persistedSeed = await editor.evaluate(async (historyId) => {
    const result = await chrome.storage.local.get([
      "screenshotHistory",
      `screenshotHistoryImage:${historyId}`,
      `editorDraftImage:${historyId}`,
      `editorDraftMeta:${historyId}`,
    ]);
    return {
      historyIds: Array.isArray(result.screenshotHistory)
        ? result.screenshotHistory.map((item: { id?: unknown }) => item.id)
        : [],
      hasHistoryImage:
        typeof result[`screenshotHistoryImage:${historyId}`] === "string",
      hasDraftImage: typeof result[`editorDraftImage:${historyId}`] === "string",
      hasDraftMeta:
        typeof result[`editorDraftMeta:${historyId}`] === "object",
    };
  }, HISTORY_ID);
  expect(persistedSeed).toEqual({
    historyIds: [HISTORY_ID],
    hasHistoryImage: true,
    hasDraftImage: true,
    hasDraftMeta: true,
  });
  await expect(editor.locator(".konvajs-content canvas").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(editor.getByText("E2E Rectangle")).toBeVisible();
  return editor;
}

test.describe("production hardening", () => {
  test("runs with the production permission set and no persistent host grants", async ({
    openPopup,
  }) => {
    const popup = await openPopup();
    const runtimePermissions = await popup.evaluate(async () => {
      const manifest = chrome.runtime.getManifest();
      const granted = await chrome.permissions.getAll();
      return {
        incognito: manifest.incognito,
        manifestPermissions: manifest.permissions ?? [],
        hostPermissions: manifest.host_permissions ?? [],
        optionalHostPermissions: manifest.optional_host_permissions ?? [],
        optionalPermissions: manifest.optional_permissions ?? [],
        grantedPermissions: granted.permissions ?? [],
        grantedOrigins: granted.origins ?? [],
      };
    });
    await popup.close();

    expect(runtimePermissions.incognito).toBe("not_allowed");
    expect(runtimePermissions.manifestPermissions).toEqual([
      "activeTab",
      "downloads",
      "storage",
      "scripting",
      "unlimitedStorage",
    ]);
    expect(runtimePermissions.hostPermissions).toEqual([]);
    expect(runtimePermissions.optionalHostPermissions).toEqual([]);
    expect(runtimePermissions.optionalPermissions).toEqual(["offscreen", "tabCapture"]);
    expect(runtimePermissions.grantedPermissions).not.toContain("tabs");
    expect(runtimePermissions.grantedOrigins).toEqual([]);
  });

  test("keeps destructive actions and export modal keyboard-accessible", async ({
    serviceWorkerContext,
    extensionId,
    openPopup,
  }) => {
    const editor = await openSeededEditor(
      serviceWorkerContext,
      extensionId,
      openPopup,
    );
    const editorShell = editor.locator(".editor-shell");

    const resetDraft = editor.getByRole("button", { name: "Reset Draft" });
    await expect(resetDraft).toBeVisible();
    await resetDraft.click();

    const resetDialog = editor.getByRole("alertdialog", {
      name: "Reset this draft?",
    });
    await expect(resetDialog).toBeVisible();
    await expect(resetDialog).toHaveAttribute("aria-modal", "true");
    await expect(editorShell).toHaveAttribute("inert", "");

    const cancelReset = resetDialog.getByRole("button", { name: "Cancel" });
    const confirmReset = resetDialog.getByRole("button", { name: "Reset Draft" });
    await expect(cancelReset).toBeFocused();
    await editor.keyboard.press("Shift+Tab");
    await expect(confirmReset).toBeFocused();
    await editor.keyboard.press("Escape");
    await expect(resetDialog).toBeHidden();
    await expect(resetDraft).toBeFocused();
    await expect(editorShell).not.toHaveAttribute("inert", "");

    const storedDraft = await editor.evaluate(async (historyId) => {
      const result = await chrome.storage.local.get([
        `editorDraftImage:${historyId}`,
        `editorDraftMeta:${historyId}`,
      ]);
      const draftMeta = result[`editorDraftMeta:${historyId}`] as
        | { layers?: unknown }
        | undefined;
      return {
        hasImage: typeof result[`editorDraftImage:${historyId}`] === "string",
        layerCount: Array.isArray(draftMeta?.layers) ? draftMeta.layers.length : 0,
      };
    }, HISTORY_ID);
    expect(storedDraft).toEqual({ hasImage: true, layerCount: 1 });

    const exportButton = editor.getByRole("button", { name: "Export" });
    await exportButton.click();

    const exportDialog = editor.getByRole("dialog", {
      name: "Export Screenshot",
    });
    await expect(exportDialog).toBeVisible();
    await expect(exportDialog).toHaveAttribute("aria-modal", "true");
    await expect(editorShell).toHaveAttribute("inert", "");

    const closeExport = exportDialog.getByRole("button", {
      name: "Close export dialog",
    });
    const download = exportDialog.getByRole("button", { name: "Download" });
    await expect(closeExport).toBeFocused();
    await expect(
      exportDialog.getByRole("img", { name: "Rendered export preview" }),
    ).toBeVisible();
    await expect(download).toBeEnabled();
    await editor.keyboard.press("Shift+Tab");
    await expect(download).toBeFocused();
    await editor.keyboard.press("Escape");
    await expect(exportDialog).toBeHidden();
    await expect(exportButton).toBeFocused();
    await expect(editorShell).not.toHaveAttribute("inert", "");

    await editorShell.focus();
    await editor.keyboard.press("r");
    await expect(
      editor.getByRole("button", { name: "Rectangle", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await editor.keyboard.press("v");
    await editor.keyboard.press("Delete");
    await expect(editor.getByText("E2E Rectangle")).toBeHidden();

    await editor.keyboard.press("Control+z");
    await expect(editor.getByText("E2E Rectangle")).toBeVisible();

    const canvas = editor.locator(".konvajs-content");
    const canvasBox = await canvas.boundingBox();
    if (!canvasBox) {
      throw new Error("Editor canvas is not measurable");
    }
    await editor.locator(".editor-canvas-area").focus();
    await editor.keyboard.press("r");
    await editor.mouse.move(canvasBox.x + 120, canvasBox.y + 120);
    await editor.mouse.down();
    await editor.mouse.move(canvasBox.x + 220, canvasBox.y + 180, { steps: 8 });
    await editor.mouse.up();
    await expect(editor.locator(".layer-item")).toHaveCount(2);

    await editor.keyboard.press("a");
    await editor.mouse.move(canvasBox.x + 280, canvasBox.y + 220);
    await editor.mouse.down();
    await editor.mouse.move(canvasBox.x + 390, canvasBox.y + 250, { steps: 8 });
    await editor.mouse.up();
    await expect(editor.locator(".layer-item")).toHaveCount(3);

    await editor.close();
  });

  test("keeps every editor tool and layer control operable in the built extension", async ({
    serviceWorkerContext,
    extensionId,
    openPopup,
  }) => {
    const editor = await openSeededEditor(
      serviceWorkerContext,
      extensionId,
      openPopup,
    );

    const toolNames = [
      "Select",
      "Crop",
      "Text",
      "Draw",
      "Arrow",
      "Rectangle",
      "Ellipse",
      "Magnifier",
      "Stamp",
      "Number Label",
      "Measure",
      "Highlight",
      "Blur",
      "Spotlight",
    ];

    for (const toolName of toolNames) {
      const tool = editor.getByRole("button", { name: toolName, exact: true });
      await expect(tool).toBeVisible();
      await tool.click();
      await expect(tool).toHaveAttribute("aria-pressed", "true");
    }

    await editor.getByRole("button", { name: "Select", exact: true }).click();
    await editor.locator(".layer-item-select").click();

    const hideLayer = editor.getByRole("button", { name: "Hide layer" });
    await hideLayer.click();
    await expect(editor.getByRole("button", { name: "Show layer" })).toBeVisible();
    await editor.getByRole("button", { name: "Show layer" }).click();
    await expect(editor.getByRole("button", { name: "Hide layer" })).toBeVisible();

    await editor.getByRole("button", { name: "Lock layer" }).click();
    await expect(editor.getByRole("button", { name: "Unlock layer" })).toBeVisible();
    await editor.getByRole("button", { name: "Unlock layer" }).click();
    await expect(editor.getByRole("button", { name: "Lock layer" })).toBeVisible();

    await editor.locator('.layer-inspector-inline-btn[title="Duplicate"]').click();
    await expect(editor.locator(".layer-item")).toHaveCount(2);
    await editor.getByRole("button", { name: "Undo" }).click();
    await expect(editor.locator(".layer-item")).toHaveCount(1);
    await editor.getByRole("button", { name: "Redo" }).click();
    await expect(editor.locator(".layer-item")).toHaveCount(2);

    await editor.close();
  });

  test("renders and downloads every screenshot export format in Chromium", async ({
    serviceWorkerContext,
    extensionId,
    openPopup,
  }) => {
    const editor = await openSeededEditor(
      serviceWorkerContext,
      extensionId,
      openPopup,
    );

    await editor.evaluate(() => {
      const nativeDownload = chrome.downloads.download.bind(chrome.downloads);
      const testState = globalThis as typeof globalThis & {
        __widesnapRequestedDownloadFilenames?: string[];
      };
      testState.__widesnapRequestedDownloadFilenames = [];
      Object.defineProperty(chrome.downloads, "download", {
        configurable: true,
        value: (options: chrome.downloads.DownloadOptions) => {
          testState.__widesnapRequestedDownloadFilenames?.push(options.filename ?? "");
          return nativeDownload({
            ...options,
            saveAs: false,
          });
        },
      });
    });

    const formats = [
      { extension: "png", label: "PNG", mime: "image/png" },
      { extension: "jpg", label: "JPG", mime: "image/jpeg" },
      { extension: "webp", label: "WEBP", mime: "image/webp" },
      { extension: "pdf", label: "PDF", mime: "application/pdf" },
    ];
    for (const format of formats) {
      await editor.getByRole("button", { name: "Export" }).click();
      const dialog = editor.getByRole("dialog", { name: "Export Screenshot" });
      await dialog.getByRole("button", { name: format.label, exact: true }).click();
      await expect(dialog.getByRole("img", { name: "Rendered export preview" })).toBeVisible();
      await dialog.getByRole("textbox", { name: "Filename" }).fill(`widesnap-e2e-${format.extension}`);
      const downloadStarted = editor.waitForEvent("download");
      await dialog.getByRole("button", { name: "Download" }).click();
      const download = await downloadStarted;
      await expect(download.path()).resolves.not.toBeNull();
      await expect(dialog).toBeHidden({ timeout: 60_000 });
    }

    const downloadEvidence = await editor.evaluate(async () => {
      const items = await chrome.downloads.search({ orderBy: ["-startTime"] });
      const testState = globalThis as typeof globalThis & {
        __widesnapRequestedDownloadFilenames?: string[];
      };
      return {
        requestedFilenames: testState.__widesnapRequestedDownloadFilenames ?? [],
        items: items.map((item) => ({
          mime: item.mime,
          state: item.state,
        })),
      };
    });

    for (const format of formats) {
      expect(downloadEvidence.requestedFilenames).toContain(
        `widesnap-e2e-${format.extension}.${format.extension}`,
      );
      expect(downloadEvidence.items).toContainEqual(expect.objectContaining({
        mime: format.mime,
        state: "complete",
      }));
    }

    await editor.close();
  });
});
