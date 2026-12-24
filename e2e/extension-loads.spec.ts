import { test, expect } from "./fixtures/extension";

test.describe("extension loads", () => {
  test("service worker registers with the extension runtime ID", async ({ extensionRuntime }) => {
    expect(extensionRuntime.extensionId).toBeTruthy();
    expect(extensionRuntime.initialServiceWorker.url()).toContain(
      extensionRuntime.extensionId,
    );
  });

  test("popup opens and renders capture actions", async ({ openPopup }) => {
    const popup = await openPopup();
    await expect(popup.locator("body")).toBeVisible();
    await expect(popup.getByText("Capture Full Page")).toBeVisible();
    await expect(popup.getByText("Visible Area")).toBeVisible();
    await expect(popup.getByRole("button", { name: "Record Video" })).toBeVisible();
    await expect(popup.getByRole("button", { name: "Record Selected Area" })).toBeVisible();
    await expect(popup.getByText("Select Region")).toHaveCount(0);
    await popup.close();
  });

  test("editor opens with the empty state when no capture is loaded", async ({
    openEditorTab,
  }) => {
    const editor = await openEditorTab();
    await expect(editor.locator(".editor")).toBeVisible({ timeout: 15_000 });
    await editor.close();
  });
});
