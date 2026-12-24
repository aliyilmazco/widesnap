import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { captureHarnessTest as test, expect, focusCaptureTarget } from "./fixtures/extension";

const SAMPLE_PAGE = "http://widesnap.test/";
const SAMPLE_HTML = readFileSync(join(process.cwd(), "e2e/fixtures/test-pages/sample.html"), "utf8");

async function captureVisibleArea(
  serviceWorkerContext: import("@playwright/test").BrowserContext,
  popup: Page,
): Promise<Page> {
  const editorPromise = serviceWorkerContext.waitForEvent("page", {
    predicate: (page: Page) => page.url().includes("/src/editor/index.html"),
    timeout: 30_000,
  });

  await popup.getByRole("button", { name: "Visible Area" }).click();

  const editor = await editorPromise;
  await editor.waitForLoadState("domcontentloaded");
  return editor;
}

test.describe("visible area capture", () => {
  test("captures the active tab and opens the editor with the image", async ({ serviceWorkerContext, openPopup }) => {
    await serviceWorkerContext.route(SAMPLE_PAGE, (route) =>
      route.fulfill({ body: SAMPLE_HTML, contentType: "text/html" }),
    );

    const testPage = await serviceWorkerContext.newPage();
    await testPage.goto(SAMPLE_PAGE);

    const popup = await openPopup();
    await focusCaptureTarget(popup, testPage);
    const editor = await captureVisibleArea(serviceWorkerContext, popup);

    const canvas = editor.locator(".konvajs-content canvas").first();
    await expect(canvas).toBeVisible({ timeout: 20_000 });

    const history = await editor.evaluate(async () => {
      const result = await chrome.storage.local.get("screenshotHistory");
      return result.screenshotHistory;
    });
    expect(history).toEqual([
      expect.objectContaining({
        mode: "visible-area",
        pageTitle: "WideSnap E2E Test Page",
        pageUrl: SAMPLE_PAGE,
      }),
    ]);

    await testPage.close();
    await editor.close();
  });
});
