import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures/extension";

const HISTORY_ID = "e2e-editor-blur-privacy";
type BlurFixture = "reverse" | "rotated-pattern";

async function openSeededBlurEditor(
  context: BrowserContext,
  extensionId: string,
  openPopup: () => Promise<Page>,
  fixture: BlurFixture = "reverse",
): Promise<Page> {
  const popup = await openPopup();
  const historyId = fixture === "reverse" ? HISTORY_ID : `${HISTORY_ID}-rotated`;
  await popup.evaluate(async ({ fixtureKind, seededHistoryId }) => {
    const source = document.createElement("canvas");
    source.width = fixtureKind === "rotated-pattern" ? 192 : 128;
    source.height = fixtureKind === "rotated-pattern" ? 160 : 128;
    const drawing = source.getContext("2d");
    if (!drawing) throw new Error("The blur privacy fixture requires a 2d canvas.");
    if (fixtureKind === "rotated-pattern") {
      const pixels = drawing.createImageData(source.width, source.height);
      for (let y = 0; y < source.height; y += 1) {
        for (let x = 0; x < source.width; x += 1) {
          const offset = (y * source.width + x) * 4;
          const value = (x + y) % 2 === 0 ? 0 : 255;
          pixels.data[offset] = value;
          pixels.data[offset + 1] = value;
          pixels.data[offset + 2] = value;
          pixels.data[offset + 3] = 255;
        }
      }
      drawing.putImageData(pixels, 0, 0);
    } else {
      drawing.fillStyle = "#ffffff";
      drawing.fillRect(0, 0, source.width, source.height);
    }
    const imageDataUrl = source.toDataURL("image/png");
    const timestamp = Date.now();
    const reverseLayer = {
      id: "blur-privacy-layer",
      type: "blur",
      name: "Blur Privacy Diagnostic",
      visible: true,
      locked: false,
      attrs: {
        x: 96,
        y: 80,
        width: -72,
        height: -48,
        blurIntensity: 12,
        blurMode: "blur",
      },
    };
    const layers = fixtureKind === "rotated-pattern" ? [
      {
        id: "rotated-smooth-blur-90",
        type: "blur",
        name: "Rotated Smooth Blur 90",
        visible: true,
        locked: false,
        attrs: {
          x: 60,
          y: 50,
          width: -40,
          height: -20,
          rotation: 90,
          blurIntensity: 12,
          blurMode: "blur",
        },
      },
      {
        id: "rotated-pixelated-blur-90",
        type: "blur",
        name: "Rotated Pixelated Blur 90",
        visible: true,
        locked: false,
        attrs: {
          x: 120,
          y: 30,
          width: 40,
          height: 20,
          rotation: 90,
          blurIntensity: 12,
          blurMode: "pixelate",
        },
      },
      {
        id: "rotated-smooth-blur-45",
        type: "blur",
        name: "Rotated Smooth Blur 45",
        visible: true,
        locked: false,
        attrs: {
          x: 20,
          y: 100,
          width: 40,
          height: 20,
          rotation: 45,
          blurIntensity: 12,
          blurMode: "blur",
        },
      },
      {
        id: "rotated-pixelated-blur-45",
        type: "blur",
        name: "Rotated Pixelated Blur 45",
        visible: true,
        locked: false,
        attrs: {
          x: 160,
          y: 120,
          width: -40,
          height: -20,
          rotation: 45,
          blurIntensity: 12,
          blurMode: "pixelate",
        },
      },
    ] : [reverseLayer];

    await chrome.storage.local.set({
      screenshotHistory: [{
        id: seededHistoryId,
        timestamp,
        thumbnail: imageDataUrl,
        mode: "visible-area",
        pageUrl: "https://example.test/blur-privacy",
        pageTitle: "Blur Privacy Diagnostic",
      }],
      [`screenshotHistoryImage:${seededHistoryId}`]: imageDataUrl,
      [`screenshotHistoryThumbnail:${seededHistoryId}`]: imageDataUrl,
      [`editorDraftImage:${seededHistoryId}`]: imageDataUrl,
      [`editorDraftMeta:${seededHistoryId}`]: {
        imageSize: { width: source.width, height: source.height },
        layers,
        selectedId: null,
        selectedIds: [],
        updatedAt: timestamp,
      },
    });
    const current = await chrome.storage.sync.get("settings");
    await chrome.storage.sync.set({
      settings: {
        ...(current.settings ?? {}),
        exportPresentation: "raw",
        exportPadding: 0,
      },
    });
  }, { fixtureKind: fixture, seededHistoryId: historyId });
  await popup.close();

  const editor = await context.newPage();
  await editor.goto(
    `chrome-extension://${extensionId}/src/editor/index.html?historyId=${historyId}`,
  );
  await expect(editor.locator(".konvajs-content canvas").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(editor.getByText(
    fixture === "reverse" ? "Blur Privacy Diagnostic" : "Rotated Smooth Blur 90",
  )).toBeVisible();
  return editor;
}

test.describe("editor blur privacy", () => {
  test("normalizes reverse geometry, keeps smooth blur opaque, and excludes its boundary from export", async ({
    serviceWorkerContext,
    extensionId,
    openPopup,
  }) => {
    const editor = await openSeededBlurEditor(
      serviceWorkerContext,
      extensionId,
      openPopup,
    );

    await expect.poll(() => editor.evaluate(() => {
      type RuntimeNode = {
        dash?: () => number[];
        getClientRect?: (options?: { skipStroke?: boolean }) => {
          x: number;
          y: number;
          width: number;
          height: number;
        };
        image?: () => CanvasImageSource;
      };
      type RuntimeStage = { find: (selector: string) => Iterable<RuntimeNode> };
      const runtime = globalThis as typeof globalThis & {
        Konva?: { stages?: RuntimeStage[] };
      };
      const stage = runtime.Konva?.stages?.[0];
      if (!stage) return null;
      const boundary = Array.from(stage.find("Rect")).find((node) => (
        node.dash?.().join(",") === "4,4"
      ));
      const blurCanvas = Array.from(stage.find("Image"))
        .map((node) => node.image?.())
        .find((image): image is HTMLCanvasElement => (
          image instanceof HTMLCanvasElement
          && image.width === 72
          && image.height === 48
        ));
      const clientRect = boundary?.getClientRect?.({
        skipStroke: true,
        relativeTo: stage,
      } as { skipStroke: boolean });
      if (!clientRect || !blurCanvas) return null;
      const drawing = blurCanvas.getContext("2d");
      if (!drawing) return null;
      const pixels = drawing.getImageData(0, 0, blurCanvas.width, blurCanvas.height).data;
      let minimumAlpha = 255;
      let translucentPixels = 0;
      for (let index = 3; index < pixels.length; index += 4) {
        minimumAlpha = Math.min(minimumAlpha, pixels[index]);
        if (pixels[index] !== 255) translucentPixels += 1;
      }
      return {
        clientRect: {
          x: Math.round(clientRect.x),
          y: Math.round(clientRect.y),
          width: Math.round(clientRect.width),
          height: Math.round(clientRect.height),
        },
        minimumAlpha,
        translucentPixels,
      };
    }), { timeout: 10_000 }).toEqual({
      clientRect: { x: 24, y: 32, width: 72, height: 48 },
      minimumAlpha: 255,
      translucentPixels: 0,
    });

    await editor.getByRole("button", { name: "Export" }).click();
    const preview = editor.getByAltText("Rendered export preview");
    await expect(preview).toBeVisible({ timeout: 10_000 });
    const exportedPixels = await preview.evaluate(async (image) => {
      if (!(image instanceof HTMLImageElement)) {
        throw new Error("The rendered export preview is not an image.");
      }
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const drawing = canvas.getContext("2d");
      if (!drawing) throw new Error("The export assertion requires a 2d canvas.");
      drawing.drawImage(image, 0, 0);
      const pixels = drawing.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonWhiteOpaquePixels = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (
          pixels[index + 3] === 255
          && (pixels[index] < 250 || pixels[index + 1] < 250 || pixels[index + 2] < 250)
        ) {
          nonWhiteOpaquePixels += 1;
        }
      }
      return {
        width: canvas.width,
        height: canvas.height,
        nonWhiteOpaquePixels,
      };
    });
    expect(exportedPixels).toEqual({
      width: 128,
      height: 128,
      nonWhiteOpaquePixels: 0,
    });
    await editor.close();
  });

  test("fully obscures reverse and forward blur regions after rotation", async ({
    serviceWorkerContext,
    extensionId,
    openPopup,
  }) => {
    const editor = await openSeededBlurEditor(
      serviceWorkerContext,
      extensionId,
      openPopup,
      "rotated-pattern",
    );

    await editor.getByRole("button", { name: "Export" }).click();
    const preview = editor.getByAltText("Rendered export preview");
    await expect(preview).toBeVisible({ timeout: 10_000 });
    const comparison = await preview.evaluate(async (image) => {
      if (!(image instanceof HTMLImageElement)) {
        throw new Error("The rendered export preview is not an image.");
      }
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const drawing = canvas.getContext("2d");
      if (!drawing) throw new Error("The rotated blur assertion requires a 2d canvas.");
      drawing.drawImage(image, 0, 0);
      const pixels = drawing.getImageData(0, 0, canvas.width, canvas.height).data;
      const regions = [
        { name: "smooth-90-reverse", centerX: 40, centerY: 40, rotation: 90 },
        { name: "pixelate-90", centerX: 140, centerY: 40, rotation: 90 },
        { name: "smooth-45", centerX: 40, centerY: 110, rotation: 45 },
        { name: "pixelate-45-reverse", centerX: 140, centerY: 110, rotation: 45 },
      ];
      return regions.map((region) => {
        let unchangedPixels = 0;
        let checkedPixels = 0;
        const radians = -region.rotation * Math.PI / 180;
        const cosine = Math.cos(radians);
        const sine = Math.sin(radians);
        for (let y = 0; y < canvas.height; y += 1) {
          for (let x = 0; x < canvas.width; x += 1) {
            const deltaX = x + 0.5 - region.centerX;
            const deltaY = y + 0.5 - region.centerY;
            const localX = deltaX * cosine - deltaY * sine;
            const localY = deltaX * sine + deltaY * cosine;
            if (Math.abs(localX) > 18 || Math.abs(localY) > 8) continue;
            const offset = (y * canvas.width + x) * 4;
            const expected = (x + y) % 2 === 0 ? 0 : 255;
            checkedPixels += 1;
            if (
              pixels[offset] === expected
              && pixels[offset + 1] === expected
              && pixels[offset + 2] === expected
              && pixels[offset + 3] === 255
            ) {
              unchangedPixels += 1;
            }
          }
        }
        return { name: region.name, checkedPixels, unchangedPixels };
      });
    });

    expect(comparison.map(({ name, unchangedPixels }) => ({ name, unchangedPixels }))).toEqual([
      { name: "smooth-90-reverse", unchangedPixels: 0 },
      { name: "pixelate-90", unchangedPixels: 0 },
      { name: "smooth-45", unchangedPixels: 0 },
      { name: "pixelate-45-reverse", unchangedPixels: 0 },
    ]);
    comparison.forEach(({ checkedPixels }) => expect(checkedPixels).toBeGreaterThan(500));
    await editor.close();
  });
});
