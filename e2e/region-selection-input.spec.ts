import { captureHarnessTest as test, expect } from "./fixtures/extension";

const REGION_PAGE_URL = "http://widesnap.test/region-input";
const REGION_PAGE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>WideSnap Region Input Fixture</title>
    <style>
      html, body { margin: 0; min-height: 100%; }
      main { min-height: 900px; background: linear-gradient(135deg, #0f172a, #2563eb); }
    </style>
  </head>
  <body><main aria-label="Region fixture"></main></body>
</html>`;

async function openRegionSelector(
  context: import("@playwright/test").BrowserContext,
  openPopup: () => Promise<import("@playwright/test").Page>,
) {
  await context.route(REGION_PAGE_URL, (route) =>
    route.fulfill({ body: REGION_PAGE_HTML, contentType: "text/html" }),
  );
  const target = await context.newPage();
  await target.goto(REGION_PAGE_URL);
  const popup = await openPopup();
  await target.bringToFront();
  await popup.evaluate(() => {
    chrome.runtime.sendMessage({
      type: "START_CAPTURE",
      mode: "region",
      delay: 0,
    });
  });
  const overlay = target.locator("#fps-region-overlay");
  await expect(overlay).toBeVisible({ timeout: 15_000 });
  await expect(overlay).toBeFocused();
  return { overlay, popup, target };
}

test.describe("region selection input trust", () => {
  test("registers the region shortcut without exposing a popup capture button", async ({
    openPopup,
  }) => {
    const popup = await openPopup();
    const regionCommand = await popup.evaluate(async () => {
      const commands = await chrome.commands.getAll();
      return commands.find((command) => command.name === "capture-region");
    });
    expect(regionCommand).toEqual(expect.objectContaining({
      name: "capture-region",
      shortcut: process.platform === "darwin" ? "⇧⌘E" : "Ctrl+Shift+E",
    }));
    await expect(popup.getByText("Select Region")).toHaveCount(0);
    await popup.close();
  });

  test("ignores page-script events and accepts trusted pointer input", async ({
    serviceWorkerContext,
    openPopup,
  }) => {
    const { overlay, popup, target } = await openRegionSelector(
      serviceWorkerContext,
      openPopup,
    );

    await target.evaluate(() => {
      const selector = document.querySelector("#fps-region-overlay");
      if (!selector) throw new Error("Region selector is missing");
      for (const [type, x, y] of [
        ["mousedown", 100, 150],
        ["mousemove", 320, 360],
        ["mouseup", 320, 360],
      ] as const) {
        selector.dispatchEvent(new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
        }));
      }
    });

    await expect(overlay).toBeVisible();
    await expect(target.locator("#fps-selection-box")).toBeHidden();

    const editorPromise = serviceWorkerContext.waitForEvent("page", {
      predicate: (page) => page.url().includes("/src/editor/index.html"),
      timeout: 30_000,
    });
    await target.mouse.move(100, 150);
    await target.mouse.down();
    await target.mouse.move(320, 360);
    await target.mouse.up();

    const editor = await editorPromise;
    await expect(editor.locator(".konvajs-content canvas").first()).toBeVisible({
      timeout: 20_000,
    });
    await popup.close();
    await target.close();
    await editor.close();
  });

  test("completes the focused selector with keyboard input", async ({
    serviceWorkerContext,
    openPopup,
  }) => {
    const { popup, target } = await openRegionSelector(
      serviceWorkerContext,
      openPopup,
    );
    const editorPromise = serviceWorkerContext.waitForEvent("page", {
      predicate: (page) => page.url().includes("/src/editor/index.html"),
      timeout: 30_000,
    });

    await target.keyboard.press("Space");
    for (let step = 0; step < 4; step += 1) {
      await target.keyboard.press("Shift+ArrowRight");
      await target.keyboard.press("Shift+ArrowDown");
    }
    await target.keyboard.press("Enter");

    const editor = await editorPromise;
    await expect(editor.locator(".konvajs-content canvas").first()).toBeVisible({
      timeout: 20_000,
    });
    const latestCapture = await editor.evaluate(async () => {
      const result = await chrome.storage.local.get("screenshotHistory");
      return Array.isArray(result.screenshotHistory)
        ? result.screenshotHistory[0]
        : null;
    });
    expect(latestCapture).toEqual(expect.objectContaining({ mode: "region" }));
    await popup.close();
    await target.close();
    await editor.close();
  });
});
