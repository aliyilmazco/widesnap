import {
  test as base,
  chromium,
  type BrowserContext,
  type Page,
  type TestInfo,
  type Worker,
} from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type ExtensionFixtures = {
  extensionRuntime: ExtensionRuntime;
  extensionId: string;
  serviceWorkerContext: BrowserContext;
  openPopup: () => Promise<Page>;
  openEditorTab: () => Promise<Page>;
};

export type ExtensionOptions = {
  extensionLocale: string;
};

export type ExtensionRuntime = {
  context: BrowserContext;
  extensionId: string;
  initialServiceWorker: Worker;
};

type ExtensionManifest = {
  host_permissions?: string[];
};

type LocaleMessage = {
  message: string;
  placeholders?: Record<string, { content: string }>;
};

async function waitForExtensionRuntime(context: BrowserContext): Promise<ExtensionRuntime> {
  let serviceWorker = context.serviceWorkers()[0];
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent("serviceworker", { timeout: 15_000 });
  }

  const match = serviceWorker.url().match(/chrome-extension:\/\/([^/]+)/);
  if (!match) {
    throw new Error("Could not extract extension id from service worker URL");
  }
  return {
    context,
    extensionId: match[1],
    initialServiceWorker: serviceWorker,
  };
}

async function retainFailureArtifacts(context: BrowserContext, testInfo: TestInfo) {
  for (const [index, page] of context.pages().entries()) {
    if (page.isClosed()) continue;

    const screenshotPath = testInfo.outputPath(`page-${index + 1}.png`);
    try {
      await page.screenshot({
        animations: "disabled",
        fullPage: true,
        path: screenshotPath,
        timeout: 5_000,
      });
      await testInfo.attach(`page-${index + 1}`, {
        contentType: "image/png",
        path: screenshotPath,
      });
    } catch (error) {
      console.warn(`[e2e] Could not retain screenshot for page ${index + 1}:`, error);
    }
  }

  const tracePath = testInfo.outputPath("trace.zip");
  try {
    await context.tracing.stop({ path: tracePath });
    await testInfo.attach("trace", {
      contentType: "application/zip",
      path: tracePath,
    });
  } catch (error) {
    console.warn("[e2e] Could not retain the persistent-context trace:", error);
  }
}

function createExtensionTest(grantCaptureHostAccess: boolean) {
  return base.extend<ExtensionFixtures & ExtensionOptions>({
    extensionLocale: ["en", { option: true }],

    extensionRuntime: async ({ extensionLocale }, use, testInfo) => {
      const tempRoot = mkdtempSync(join(tmpdir(), "widesnap-e2e-"));
      const userDataDir = join(tempRoot, "profile");
      let pathToExtension = join(process.cwd(), "dist");
      let context: BrowserContext | undefined;
      let fixtureFailed = false;
      let tracingStarted = false;

      try {
        if (grantCaptureHostAccess) {
          const testExtensionDir = join(tempRoot, "extension");
          cpSync(pathToExtension, testExtensionDir, { recursive: true });

          const manifestPath = join(testExtensionDir, "manifest.json");
          const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as ExtensionManifest;
          // A directly opened popup cannot receive activeTab like a real toolbar click.
          // Add host access only to the disposable copy used by capture E2E tests.
          manifest.host_permissions = [...new Set([...(manifest.host_permissions ?? []), "<all_urls>"])];
          writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
          pathToExtension = testExtensionDir;
        }

        context = await chromium.launchPersistentContext(userDataDir, {
          channel: "chromium",
          headless: true,
          acceptDownloads: true,
          downloadsPath: join(tempRoot, "downloads"),
          locale: extensionLocale.replace(/_/g, "-"),
          args: [
            "--no-sandbox",
            `--lang=${extensionLocale.replace(/_/g, "-")}`,
            `--disable-extensions-except=${pathToExtension}`,
            `--load-extension=${pathToExtension}`,
          ],
        });

        if (extensionLocale !== "en") {
          const localeMessages = JSON.parse(
            readFileSync(
              join(process.cwd(), "public", "_locales", extensionLocale, "messages.json"),
              "utf8",
            ),
          ) as Record<string, LocaleMessage>;
          await context.addInitScript(
            ({ language, messages }) => {
              const i18n = globalThis.chrome?.i18n;
              if (!i18n) return;

              const formatMessage = (
                name: string,
                substitutions?: string | string[],
              ) => {
                const entry = messages[name];
                if (!entry) return "";
                const values = Array.isArray(substitutions)
                  ? substitutions
                  : substitutions === undefined
                    ? []
                    : [substitutions];
                let value = entry.message;
                for (const [placeholderName, placeholder] of Object.entries(entry.placeholders ?? {})) {
                  const position = Number(placeholder.content.match(/^\$(\d+)$/)?.[1] ?? 0);
                  const replacement = position > 0 ? values[position - 1] ?? "" : "";
                  value = value.replace(
                    new RegExp(`\\$${placeholderName}\\$`, "gi"),
                    replacement,
                  );
                }
                return value.replace(/\$(\d+)/g, (_match, position: string) => (
                  values[Number(position) - 1] ?? ""
                ));
              };

              Object.defineProperty(i18n, "getMessage", {
                configurable: true,
                value: formatMessage,
              });
              Object.defineProperty(i18n, "getUILanguage", {
                configurable: true,
                value: () => language,
              });
            },
            {
              language: extensionLocale.replace(/_/g, "-"),
              messages: localeMessages,
            },
          );
        }

        await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
        tracingStarted = true;

        const runtime = await waitForExtensionRuntime(context);
        await use(runtime);
      } catch (error) {
        fixtureFailed = true;
        throw error;
      } finally {
        try {
          if (context && tracingStarted) {
            if (fixtureFailed || testInfo.status !== testInfo.expectedStatus) {
              await retainFailureArtifacts(context, testInfo);
            } else {
              await context.tracing.stop();
            }
          }
        } catch (error) {
          console.warn("[e2e] Could not stop the persistent-context trace:", error);
        }

        try {
          await context?.close();
        } finally {
          rmSync(tempRoot, { recursive: true, force: true });
        }
      }
    },

    serviceWorkerContext: async ({ extensionRuntime }, use) => {
      await use(extensionRuntime.context);
    },

    extensionId: async ({ extensionRuntime }, use) => {
      await use(extensionRuntime.extensionId);
    },

    openPopup: async ({ extensionRuntime }, use) => {
      const open = async () => {
        const page = await extensionRuntime.context.newPage();
        await page.goto(
          `chrome-extension://${extensionRuntime.extensionId}/src/popup/index.html`,
        );
        return page;
      };
      await use(open);
    },

    openEditorTab: async ({ extensionRuntime }, use) => {
      const open = async () => {
        const page = await extensionRuntime.context.newPage();
        await page.goto(
          `chrome-extension://${extensionRuntime.extensionId}/src/editor/index.html`,
        );
        return page;
      };
      await use(open);
    },
  });
}

/**
 * The tests open the popup as a tab, and it reads the active tab once while loading.
 * Reload it behind the target so it never sees itself as the tab to capture.
 */
export async function focusCaptureTarget(popup: Page, target: Page): Promise<void> {
  await target.bringToFront();
  await popup.reload();
}

export const test = createExtensionTest(false);
export const captureHarnessTest = createExtensionTest(true);

export { expect } from "@playwright/test";
