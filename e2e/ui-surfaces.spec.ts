import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/extension";

const UI_REVIEW_DIR = resolve(process.cwd(), "coverage", "ui-review");

async function expectNoHorizontalOverflow(
  page: Page,
  label = "page",
): Promise<void> {
  const overflow = await page.evaluate(() => ({
    body: document.body.scrollWidth - document.body.clientWidth,
    document:
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
    innerWidth: window.innerWidth,
    bodyWidth: {
      client: document.body.clientWidth,
      scroll: document.body.scrollWidth,
    },
    documentWidth: {
      client: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    },
    offenders: Array.from(document.querySelectorAll<HTMLElement>("body *"))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          className: element.className,
          left: Math.round(rect.left * 100) / 100,
          right: Math.round(rect.right * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
        };
      })
      .filter(({ left, right }) => left < -1 || right > window.innerWidth + 1),
  }));

  expect(
    overflow.body,
    `${label} body overflow: ${JSON.stringify(overflow)}`,
  ).toBeLessThanOrEqual(1);
  expect(
    overflow.document,
    `${label} document overflow`,
  ).toBeLessThanOrEqual(1);
}

test.beforeAll(() => {
  mkdirSync(UI_REVIEW_DIR, { recursive: true });
});

test("popup main, settings, and about stay inside the approved viewport", async ({
  openPopup,
}) => {
  const popup = await openPopup();
  await popup.setViewportSize({ width: 420, height: 600 });
  await expect(
    popup.getByRole("button", { name: "Record Video" }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(popup);

  const firstTheme = await popup.locator("body").getAttribute("data-theme");
  expect(firstTheme).toMatch(/^(dark|light)$/);
  await popup.screenshot({
    animations: "disabled",
    path: resolve(
      UI_REVIEW_DIR,
      `popup-main-${firstTheme}-420x600.png`,
    ),
  });

  await popup
    .getByRole("button", { name: /Switch to (light|dark) theme/ })
    .click();
  const secondTheme = await popup.locator("body").getAttribute("data-theme");
  expect(secondTheme).toMatch(/^(dark|light)$/);
  expect(secondTheme).not.toBe(firstTheme);
  await expectNoHorizontalOverflow(popup);
  await popup.screenshot({
    animations: "disabled",
    path: resolve(
      UI_REVIEW_DIR,
      `popup-main-${secondTheme}-420x600.png`,
    ),
  });

  await popup.setViewportSize({ width: 420, height: 500 });
  await expectNoHorizontalOverflow(popup);
  await popup.screenshot({
    animations: "disabled",
    path: resolve(
      UI_REVIEW_DIR,
      `popup-main-${secondTheme}-420x500.png`,
    ),
  });

  await popup.setViewportSize({ width: 420, height: 600 });
  await popup.getByRole("button", { name: "Open preferences" }).click();
  await expect(popup.getByText("Preferences", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(popup);
  await popup.screenshot({
    animations: "disabled",
    path: resolve(UI_REVIEW_DIR, "popup-settings-420x600.png"),
  });

  await popup.getByRole("button", { name: "Back" }).click();
  await popup.getByRole("button", { name: "About" }).click();
  await expectNoHorizontalOverflow(popup);
  await popup.screenshot({
    animations: "disabled",
    path: resolve(UI_REVIEW_DIR, "popup-about-420x600.png"),
  });
  await popup.close();
});

test("editor empty state remains reachable across the approved viewport matrix", async ({
  openEditorTab,
}) => {
  const editor = await openEditorTab();
  const viewports = [
    [1440, 900],
    [1280, 800],
    [980, 700],
    [760, 700],
    [520, 700],
    [320, 640],
  ] as const;

  for (let themeIndex = 0; themeIndex < 2; themeIndex += 1) {
    const theme = await editor.locator("body").getAttribute("data-theme");
    expect(theme).toMatch(/^(dark|light)$/);

    for (const [width, height] of viewports) {
      await editor.setViewportSize({ width, height });
      await expect(editor.locator(".editor")).toBeVisible();
      await expect(
        editor.getByRole("button", { name: "Export" }),
      ).toBeVisible();
      await expectNoHorizontalOverflow(editor);
      const emptyStateContainment = await editor
        .locator(".editor-canvas-empty-card")
        .evaluate((card) => {
          const canvas = card.closest(".editor-canvas-area");
          if (!canvas) return null;
          const cardRect = card.getBoundingClientRect();
          const canvasRect = canvas.getBoundingClientRect();
          return {
            top: cardRect.top >= canvasRect.top - 1,
            right: cardRect.right <= canvasRect.right + 1,
            bottom: cardRect.bottom <= canvasRect.bottom + 1,
            left: cardRect.left >= canvasRect.left - 1,
          };
        });
      expect(
        emptyStateContainment,
        `editor empty state containment at ${width}x${height}`,
      ).toEqual({ top: true, right: true, bottom: true, left: true });
      await editor.screenshot({
        animations: "disabled",
        path: resolve(
          UI_REVIEW_DIR,
          `editor-empty-${theme}-${width}x${height}.png`,
        ),
      });
    }

    if (themeIndex === 0) {
      await editor
        .getByRole("button", { name: /Switch to (light|dark) theme/ })
        .click();
    }
  }

  await editor.close();
});

test("video terminal states share the same geometry", async ({
  extensionRuntime,
}) => {
  for (const surface of ["video-editor", "video-result"] as const) {
    const page = await extensionRuntime.context.newPage();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(
      `chrome-extension://${extensionRuntime.extensionId}/src/${surface}/index.html`,
    );
    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    await expectNoHorizontalOverflow(page, surface);
    const terminalGeometry = await alert.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        inlineStart: Math.round(rect.left),
        inlineEnd: Math.round(window.innerWidth - rect.right),
        centerOffset: Math.round(
          Math.abs(rect.top + rect.height / 2 - window.innerHeight / 2),
        ),
      };
    });
    expect(
      terminalGeometry.inlineStart,
      `${surface} terminal inline start`,
    ).toBeGreaterThanOrEqual(15);
    expect(
      terminalGeometry.inlineEnd,
      `${surface} terminal inline end`,
    ).toBeGreaterThanOrEqual(15);
    expect(
      terminalGeometry.centerOffset,
      `${surface} terminal vertical centering`,
    ).toBeLessThanOrEqual(2);
    await page.screenshot({
      animations: "disabled",
      path: resolve(UI_REVIEW_DIR, `${surface}-unavailable-320x640.png`),
    });
    await page.close();
  }
});
