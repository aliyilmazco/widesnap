import type { BrowserContext, Page } from "@playwright/test";
import { captureHarnessTest as test, expect, focusCaptureTarget } from "./fixtures/extension";

const DOCUMENT_URL = "http://widesnap.test/full-page-document";
const SMOOTH_DOCUMENT_URL = "http://widesnap.test/full-page-smooth-document";
const DYNAMIC_DOCUMENT_URL = "http://widesnap.test/full-page-dynamic-document";
const RESPONSIVE_NAVBAR_URL = "http://widesnap.test/full-page-responsive-navbar";
const INNER_SCROLL_URL = "http://widesnap.test/full-page-inner-scroll";

function createDocumentHtml(smooth: boolean): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>WideSnap Full Page Fixture</title>
    <style>
      html { scroll-behavior: ${smooth ? "smooth" : "auto"}; }
      body { margin: 0; }
      .section { height: 720px; display: grid; place-items: center; font: 700 64px system-ui; }
      .section:nth-child(1) { background: #ef4444; }
      .section:nth-child(2) { background: #22c55e; }
      .section:nth-child(3) { background: #3b82f6; }
    </style>
  </head>
  <body>
    <section class="section">One</section>
    <section class="section">Two</section>
    <section class="section">Three</section>
    <script>
      window.__scrollSamples = [];
      addEventListener("scroll", () => window.__scrollSamples.push(scrollY));
    </script>
  </body>
</html>`;
}

const DYNAMIC_DOCUMENT_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>WideSnap Dynamic Full Page Fixture</title>
    <style>
      body { margin: 0; }
      .section { height: 720px; display: grid; place-items: center; font: 700 64px system-ui; }
      .section:nth-of-type(1) { background: #ef4444; }
      .section:nth-of-type(2) { background: #22c55e; }
      .section:nth-of-type(3) { background: #3b82f6; }
      .section:nth-of-type(4) { background: #a855f7; }
    </style>
  </head>
  <body>
    <section class="section">One</section>
    <section class="section">Two</section>
    <script>
      window.__scrollSamples = [];
      let expanded = false;
      addEventListener("scroll", () => {
        window.__scrollSamples.push(scrollY);
        const maxScrollY = document.documentElement.scrollHeight - innerHeight;
        if (!expanded && scrollY >= maxScrollY - 1) {
          expanded = true;
          document.body.insertAdjacentHTML(
            "beforeend",
            '<section class="section">Three</section><section class="section">Four</section>',
          );
        }
      });
    </script>
  </body>
</html>`;

const RESPONSIVE_NAVBAR_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>WideSnap Responsive Navbar Fixture</title>
    <style>
      body { margin: 0; }
      nav {
        position: fixed;
        inset: 0 0 auto;
        z-index: 10;
        height: 96px;
        background: #0f172a;
        transition: height 200ms ease;
      }
      body.scrolled nav { height: 40px; }
      .section { height: 720px; }
      .section:nth-of-type(1) { background: #ef4444; }
      .section:nth-of-type(2) { background: #22c55e; }
      .section:nth-of-type(3) { background: #3b82f6; }
    </style>
  </head>
  <body>
    <nav aria-label="Fixture navigation"></nav>
    <section class="section"></section>
    <section class="section"></section>
    <section class="section"></section>
    <script>
      const syncNavbar = () => document.body.classList.toggle("scrolled", scrollY > 200);
      addEventListener("scroll", syncNavbar);
      syncNavbar();
    </script>
  </body>
</html>`;

const INNER_SCROLL_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>WideSnap Inner Scroll Fixture</title>
    <style>
      html, body { margin: 0; height: 100%; overflow: hidden; }
      header { height: 64px; display: grid; place-items: center; background: #111827; color: white; }
      main { height: 480px; overflow-y: auto; scroll-behavior: smooth; }
      .panel { height: 480px; display: grid; place-items: center; font: 700 56px system-ui; }
      .panel:nth-child(1) { background: #f97316; }
      .panel:nth-child(2) { background: #14b8a6; }
      .panel:nth-child(3) { background: #8b5cf6; }
    </style>
  </head>
  <body>
    <header>Static header</header>
    <main>
      <section class="panel">One</section>
      <section class="panel">Two</section>
      <section class="panel">Three</section>
    </main>
    <script>
      window.__innerScrollSamples = [];
      document.querySelector("main").addEventListener("scroll", (event) => {
        window.__innerScrollSamples.push(event.currentTarget.scrollTop);
      });
    </script>
  </body>
</html>`;

interface StoredCapture {
  image: string;
  item: { id: string; mode: string };
}

async function captureFullPage(context: BrowserContext, popup: Page): Promise<Page> {
  const editorPromise = context.waitForEvent("page", {
    predicate: (page: Page) => page.url().includes("/src/editor/index.html"),
    timeout: 30_000,
  });

  await popup.getByRole("button", { name: "Full Page" }).click();

  const editor = await editorPromise;
  await editor.waitForLoadState("domcontentloaded");
  await expect(editor.locator(".konvajs-content canvas").first()).toBeVisible({ timeout: 20_000 });
  return editor;
}

async function getLatestStoredCapture(extensionPage: Page): Promise<StoredCapture> {
  return extensionPage.evaluate(async () => {
    const stored = await chrome.storage.local.get(null);
    const item = (stored.screenshotHistory as Array<{ id: string; mode: string }> | undefined)?.[0];
    if (!item) {
      throw new Error("No capture was stored");
    }

    const image = stored[`screenshotHistoryImage:${item.id}`];
    if (typeof image !== "string") {
      throw new Error("The latest capture image is missing");
    }

    return { image, item };
  });
}

function readPngDimensions(dataUrl: string): { height: number; width: number } {
  const encoded = dataUrl.split(",", 2)[1];
  if (!encoded) {
    throw new Error("Capture is not a base64 data URL");
  }

  const png = Buffer.from(encoded, "base64");
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
  };
}

interface CaptureSamplePoint {
  x: number;
  y: number;
}

async function samplePngPixels(
  page: Page,
  dataUrl: string,
  points: CaptureSamplePoint[],
): Promise<number[][]> {
  return page.evaluate(
    async ({ imageUrl, samplePoints }) => {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.addEventListener("load", () => resolve(), { once: true });
        image.addEventListener("error", () => reject(new Error("Could not decode captured PNG")), {
          once: true,
        });
        image.src = imageUrl;
      });

      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not create PNG sampling canvas");
      context.drawImage(image, 0, 0);

      return samplePoints.map(({ x, y }) =>
        Array.from(context.getImageData(x, y, 1, 1).data),
      );
    },
    { imageUrl: dataUrl, samplePoints: points },
  );
}

async function runDocumentCapture(
  context: BrowserContext,
  openPopup: () => Promise<Page>,
  url: string,
  html: string,
  samplePoints: CaptureSamplePoint[] = [],
  initialScrollY = 0,
): Promise<{
  dimensions: { height: number; width: number };
  initialMaxScrollY: number;
  pixels: number[][];
  samples: number[];
}> {
  await context.route(url, (route) => route.fulfill({ body: html, contentType: "text/html" }));

  const target = await context.newPage();
  await target.goto(url);
  if (initialScrollY > 0) {
    await target.evaluate((y) => scrollTo(0, y), initialScrollY);
    await expect.poll(() => target.evaluate(() => scrollY)).toBe(initialScrollY);
  }
  const initialMaxScrollY = await target.evaluate(
    () => document.documentElement.scrollHeight - innerHeight,
  );
  const popup = await openPopup();
  await focusCaptureTarget(popup, target);
  const editor = await captureFullPage(context, popup);
  const stored = await getLatestStoredCapture(editor);

  expect(stored.item.mode).toBe("full-page");

  const samples = await target.evaluate(
    () => (globalThis as typeof globalThis & { __scrollSamples?: number[] }).__scrollSamples ?? [],
  );
  const pixels = await samplePngPixels(target, stored.image, samplePoints);
  await expect.poll(() => target.evaluate(() => scrollY)).toBe(initialScrollY);

  await popup.close();
  await editor.close();
  await target.close();

  return {
    dimensions: readPngDimensions(stored.image),
    initialMaxScrollY,
    pixels,
    samples,
  };
}

test.describe("full-page capture", () => {
  test("captures the complete document and restores its scroll position", async ({
    serviceWorkerContext,
    openPopup,
  }) => {
    const result = await runDocumentCapture(serviceWorkerContext, openPopup, DOCUMENT_URL, createDocumentHtml(false));

    expect(result.dimensions.height).toBe(2160);
    expect(result.samples.some((offset) => offset > 0)).toBe(true);
  });

  test("captures a smooth-scrolling document without waiting on CSS animation", async ({
    serviceWorkerContext,
    openPopup,
  }) => {
    const result = await runDocumentCapture(
      serviceWorkerContext,
      openPopup,
      SMOOTH_DOCUMENT_URL,
      createDocumentHtml(true),
    );

    expect(result.dimensions.height).toBe(2160);
    expect(result.samples.some((offset) => offset > 0)).toBe(true);
  });

  test("captures content appended when the initially known bottom is reached", async ({
    serviceWorkerContext,
    openPopup,
  }) => {
    const result = await runDocumentCapture(
      serviceWorkerContext,
      openPopup,
      DYNAMIC_DOCUMENT_URL,
      DYNAMIC_DOCUMENT_HTML,
      [360, 1080, 1800, 2520].map((y) => ({ x: 20, y })),
    );

    expect(result.dimensions.height).toBe(2880);
    expect(result.pixels).toEqual([
      [239, 68, 68, 255],
      [34, 197, 94, 255],
      [59, 130, 246, 255],
      [168, 85, 247, 255],
    ]);
    expect(
      result.samples.some((offset) => offset > result.initialMaxScrollY),
    ).toBe(true);
  });

  test("preserves the complete navbar when capture starts below the top", async ({
    serviceWorkerContext,
    openPopup,
  }) => {
    const result = await runDocumentCapture(
      serviceWorkerContext,
      openPopup,
      RESPONSIVE_NAVBAR_URL,
      RESPONSIVE_NAVBAR_HTML,
      [{ x: 20, y: 70 }],
      720,
    );

    expect(result.dimensions.height).toBe(2160);
    expect(result.pixels).toEqual([[15, 23, 42, 255]]);
  });

  test("captures all content from a smooth inner scroll container", async ({ serviceWorkerContext, openPopup }) => {
    await serviceWorkerContext.route(INNER_SCROLL_URL, (route) =>
      route.fulfill({ body: INNER_SCROLL_HTML, contentType: "text/html" }),
    );

    const target = await serviceWorkerContext.newPage();
    await target.goto(INNER_SCROLL_URL);
    const metrics = await target.evaluate(() => {
      const container = document.querySelector("main");
      if (!(container instanceof HTMLElement)) throw new Error("Inner container is missing");
      return {
        clientHeight: container.clientHeight,
        devicePixelRatio,
        scrollHeight: container.scrollHeight,
        viewportHeight: innerHeight,
      };
    });

    const popup = await openPopup();
    await focusCaptureTarget(popup, target);
    const editor = await captureFullPage(serviceWorkerContext, popup);
    const stored = await getLatestStoredCapture(editor);
    const dimensions = readPngDimensions(stored.image);
    const samples = await target.evaluate(
      () => (globalThis as typeof globalThis & { __innerScrollSamples?: number[] }).__innerScrollSamples ?? [],
    );
    const restoredScrollTop = await target.locator("main").evaluate((element) => element.scrollTop);

    expect(stored.item.mode).toBe("full-page");
    expect(dimensions.height).toBeGreaterThanOrEqual(Math.round(metrics.scrollHeight * metrics.devicePixelRatio));
    expect(dimensions.height).toBeLessThanOrEqual(
      Math.round((metrics.viewportHeight + metrics.scrollHeight - metrics.clientHeight) * metrics.devicePixelRatio),
    );
    expect(samples.some((offset) => offset > 0)).toBe(true);
    expect(restoredScrollTop).toBe(0);

    await popup.close();
    await editor.close();
    await target.close();
  });
});
