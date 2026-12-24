import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "./fixtures/extension";

const UI_REVIEW_DIR = resolve(process.cwd(), "coverage", "ui-review");
mkdirSync(UI_REVIEW_DIR, { recursive: true });

const locales = ["en", "tr", "es", "de", "fr", "pt_BR"] as const;

function messagesFor(locale: typeof locales[number]) {
  return JSON.parse(
    readFileSync(
      resolve(process.cwd(), `public/_locales/${locale}/messages.json`),
      "utf8",
    ),
  ) as Record<string, { message: string }>;
}

for (const locale of locales) {
  test.describe(`popup locale layout: ${locale}`, () => {
    test.use({ extensionLocale: locale });

    test("keeps main, settings, and about inside the popup viewport", async ({
      openPopup,
    }) => {
      const messages = messagesFor(locale);
      const popup = await openPopup();
      await popup.setViewportSize({ width: 420, height: 600 });

      await expect(popup.locator("html")).toHaveAttribute(
        "lang",
        new RegExp(`^${locale.replace("_", "-").split("-")[0]}`, "i"),
      );
      await expect(popup.getByRole("heading", {
        level: 1,
        name: messages.extensionName.message,
      })).toBeVisible();
      await expect(popup.getByRole("button", {
        name: messages.captureFullPage.message,
      })).toBeVisible();
      await assertViewportContainment(popup);
      await popup.screenshot({
        animations: "disabled",
        path: resolve(UI_REVIEW_DIR, `popup-main-${locale}-420x600.png`),
      });

      await popup.getByRole("button", {
        name: messages.openPreferences.message,
      }).click();
      await expect(popup.getByRole("heading", {
        level: 1,
        name: messages.preferences.message,
      })).toBeVisible();
      await assertViewportContainment(popup);

      await popup.getByRole("button", { name: messages.backToMain.message }).click();
      await popup.getByRole("button", { name: messages.aboutNavLabel.message }).click();
      await expect(popup.getByRole("heading", {
        level: 1,
        name: new RegExp(`^${messages.extensionName.message} · v`),
      })).toBeVisible();
      await assertViewportContainment(popup);

      await popup.close();
    });
  });
}

async function assertViewportContainment(
  popup: import("@playwright/test").Page,
): Promise<void> {
  await expect.poll(() => popup.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))).toEqual({ clientWidth: 420, scrollWidth: 420 });

  const escapedControls = await popup.locator("button:visible, a:visible, input:visible")
    .evaluateAll((elements) => elements
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          label: element.getAttribute("aria-label") || element.textContent?.trim() || element.tagName,
          left: Math.round(rect.left),
          right: Math.round(rect.right),
        };
      })
      .filter(({ left, right }) => left < -1 || right > document.documentElement.clientWidth + 1));
  expect(escapedControls).toEqual([]);
}
