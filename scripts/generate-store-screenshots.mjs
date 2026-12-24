// Generates the Chrome Web Store screenshot set (1280x800, no alpha) from the
// built extension in dist. Run `npm run build` first, then:
//
//   npm run store:screenshots
//
// The captures drive the real extension in headless Chromium: a demo page is
// captured full-page, annotated in the editor, shown with the export dialog,
// and recorded into a valid local WebM opened in the real full-screen video editor.
// Output goes to docs/store-assets/screenshots/.
import { chromium } from "@playwright/test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { validateScreenshotDirectory } from "./check-store-assets.mjs";

const OUT_DIR = resolve(
  process.argv[2] ?? join(process.cwd(), "docs", "store-assets", "screenshots"),
);
const OUT_PARENT = dirname(OUT_DIR);
const DIST_DIR = join(process.cwd(), "dist");
if (!existsSync(join(DIST_DIR, "manifest.json"))) {
  throw new Error("dist/manifest.json is missing; run npm run build before generating screenshots");
}
mkdirSync(OUT_PARENT, { recursive: true });

const PAGE_CSS = `
  * { margin: 0; box-sizing: border-box; }
  body { font-family: -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; }
  .nav { display: flex; justify-content: space-between; align-items: center; padding: 20px 64px; background: #ffffff; border-bottom: 1px solid #e2e8f0; }
  .logo { font-weight: 800; font-size: 20px; letter-spacing: -0.02em; color: #0f172a; }
  .logo span { color: #4f46e5; }
  .nav-links { display: flex; gap: 28px; font-size: 14px; color: #475569; }
  .nav-cta { background: #4f46e5; color: white; padding: 9px 18px; border-radius: 8px; font-size: 14px; font-weight: 600; }
  .hero { padding: 88px 64px 72px; text-align: center; background: linear-gradient(180deg, #eef2ff 0%, #f8fafc 100%); }
  .hero h1 { font-size: 52px; letter-spacing: -0.03em; line-height: 1.08; max-width: 720px; margin: 0 auto 20px; }
  .hero h1 em { font-style: normal; color: #4f46e5; }
  .hero p { font-size: 19px; color: #475569; max-width: 560px; margin: 0 auto 32px; line-height: 1.6; }
  .hero-actions { display: flex; gap: 12px; justify-content: center; }
  .btn-primary { background: #4f46e5; color: white; padding: 13px 26px; border-radius: 10px; font-weight: 600; font-size: 15px; }
  .btn-ghost { background: white; color: #0f172a; padding: 13px 26px; border-radius: 10px; font-weight: 600; font-size: 15px; border: 1px solid #cbd5e1; }
  .stats { display: flex; justify-content: center; gap: 72px; padding: 48px 64px; background: white; border-block: 1px solid #e2e8f0; }
  .stat { text-align: center; }
  .stat b { display: block; font-size: 34px; letter-spacing: -0.02em; }
  .stat span { font-size: 14px; color: #64748b; }
  .features { padding: 72px 64px; }
  .features h2 { text-align: center; font-size: 34px; letter-spacing: -0.02em; margin-bottom: 12px; }
  .features .sub { text-align: center; color: #64748b; margin-bottom: 44px; font-size: 16px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; max-width: 1080px; margin: 0 auto; }
  .card { background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 26px; }
  .card .chip { width: 40px; height: 40px; border-radius: 10px; display: grid; place-items: center; font-size: 19px; margin-bottom: 16px; }
  .card h3 { font-size: 17px; margin-bottom: 8px; }
  .card p { font-size: 14px; color: #64748b; line-height: 1.6; }
  .chart { max-width: 1080px; margin: 24px auto 0; background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 28px; }
  .chart h3 { font-size: 16px; margin-bottom: 18px; color: #334155; }
  .bars { display: flex; align-items: flex-end; gap: 14px; height: 160px; }
  .bar { flex: 1; border-radius: 6px 6px 0 0; background: #c7d2fe; }
  .bar.hot { background: #4f46e5; }
  .bar-labels { display: flex; gap: 14px; margin-top: 10px; }
  .bar-labels span { flex: 1; text-align: center; font-size: 12px; color: #94a3b8; }
  .quote { padding: 72px 64px; background: #0f172a; color: white; text-align: center; }
  .quote blockquote { font-size: 26px; max-width: 720px; margin: 0 auto 18px; line-height: 1.45; letter-spacing: -0.01em; }
  .quote cite { color: #94a3b8; font-style: normal; font-size: 15px; }
  .footer { padding: 44px 64px; display: flex; justify-content: space-between; color: #64748b; font-size: 14px; background: #f1f5f9; }
`;

const NAV = `<nav class="nav">
  <div class="logo">nimbus<span>.</span></div>
  <div class="nav-links"><span>Product</span><span>Pricing</span><span>Docs</span><span>Changelog</span></div>
  <div class="nav-cta">Start free</div>
</nav>`;

const HERO = `<header class="hero">
  <h1>Weather intelligence, <em>built for product teams</em></h1>
  <p>Nimbus turns raw forecast feeds into decisions your team can act on — alerts, dashboards, and a forecast API with 99.99% uptime.</p>
  <div class="hero-actions"><div class="btn-primary">Get started</div><div class="btn-ghost">Live demo</div></div>
</header>`;

const STATS = `<section class="stats">
  <div class="stat"><b>2.4B</b><span>forecast calls / month</span></div>
  <div class="stat"><b>140+</b><span>countries covered</span></div>
  <div class="stat"><b>38ms</b><span>median API latency</span></div>
  <div class="stat"><b>99.99%</b><span>uptime SLA</span></div>
</section>`;

const FEATURES = `<section class="features">
  <h2>Everything your forecast stack needs</h2>
  <p class="sub">From hyperlocal nowcasts to seasonal outlooks, in one API.</p>
  <div class="grid">
    <div class="card"><div class="chip" style="background:#eef2ff">🌦️</div><h3>Hyperlocal nowcasts</h3><p>Minute-by-minute precipitation for any coordinate, refreshed every 60 seconds.</p></div>
    <div class="card"><div class="chip" style="background:#f0fdf4">📡</div><h3>Radar composites</h3><p>Merged global radar layers with a single tile endpoint for maps.</p></div>
    <div class="card"><div class="chip" style="background:#fff7ed">⚡</div><h3>Severe alerts</h3><p>Push webhooks the moment a warning is issued anywhere on Earth.</p></div>
    <div class="card"><div class="chip" style="background:#fef2f2">🌊</div><h3>Marine & tides</h3><p>Wave height, swell direction, and tide tables for 12,000 stations.</p></div>
    <div class="card"><div class="chip" style="background:#f5f3ff">🛫</div><h3>Aviation weather</h3><p>METAR, TAF, and turbulence indices normalized into clean JSON.</p></div>
    <div class="card"><div class="chip" style="background:#ecfeff">🗓️</div><h3>Seasonal outlooks</h3><p>Six-month temperature and precipitation anomalies for planning.</p></div>
  </div>
  <div class="chart">
    <h3>API requests this week</h3>
    <div class="bars">
      <div class="bar" style="height:42%"></div><div class="bar" style="height:58%"></div>
      <div class="bar" style="height:50%"></div><div class="bar hot" style="height:92%"></div>
      <div class="bar" style="height:74%"></div><div class="bar" style="height:66%"></div>
      <div class="bar" style="height:38%"></div>
    </div>
    <div class="bar-labels"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>
  </div>
</section>`;

const QUOTE_FOOTER = `<section class="quote">
  <blockquote>"We replaced three weather vendors with Nimbus and cut our forecast latency in half."</blockquote>
  <cite>— Amara Chen, VP Engineering at Fieldline</cite>
</section>
<footer class="footer"><span>© 2026 Nimbus Labs</span><span>Privacy · Terms · Status</span></footer>`;

function pageHtml(body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>Nimbus — Weather intelligence for teams</title><style>${PAGE_CSS}</style></head><body>${body}</body></html>`;
}

const TALL_URL = "http://widesnap.demo/product";
const TALL_HTML = pageHtml(NAV + HERO + STATS + FEATURES + QUOTE_FOOTER);
// Taller than the 800px viewport so the capture stays a real full-page stitch.
const SHORT_URL = "http://widesnap.demo/hero";
const SHORT_HTML = pageHtml(NAV + HERO + STATS + QUOTE_FOOTER);

function log(message) {
  console.log(`[store-screenshots] ${message}`);
}

const tempRoot = mkdtempSync(join(tmpdir(), "widesnap-store-shots-"));
const extensionDir = join(tempRoot, "extension");
let context;
try {
  // A tab-hosted popup page cannot receive activeTab like a real toolbar click,
  // so grant host access to a disposable copy of the build (same trick as e2e).
  cpSync(DIST_DIR, extensionDir, { recursive: true });
  const manifestPath = join(extensionDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.host_permissions = [...new Set([...(manifest.host_permissions ?? []), "<all_urls>"])];
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  context = await chromium.launchPersistentContext(join(tempRoot, "profile"), {
    channel: "chromium",
    headless: true,
    locale: "en-US",
    timezoneId: "UTC",
    viewport: { width: 1280, height: 800 },
    args: ["--no-sandbox", `--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
  });
} catch (error) {
  rmSync(tempRoot, { recursive: true, force: true });
  throw error;
}

async function captureToEditor(target, extensionId) {
  // Load the popup while the demo tab is the active tab, so the popup resolves
  // a supported capture target and enables its buttons.
  const popup = await context.newPage();
  await target.bringToFront();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  const button = popup.getByRole("button", { name: /Capture Full Page/ });
  await button.waitFor({ state: "visible" });
  await popup.waitForTimeout(800);

  const editorPromise = context.waitForEvent("page", {
    predicate: (page) => page.url().includes("/src/editor/index.html"),
    timeout: 45_000,
  });
  // The popup closes itself once the capture starts; the click call may reject
  // after the action already fired — tolerate that.
  await button.click().catch((error) => log(`click settled with: ${error.message.split("\n")[0]}`));
  const editor = await editorPromise;
  await editor.waitForLoadState("domcontentloaded");
  await editor.locator(".konvajs-content canvas").first().waitFor({ state: "visible", timeout: 20_000 });
  await editor.bringToFront();
  await editor.waitForTimeout(1200);
  // Normalize the viewport — the editor can open with a persisted zoom/pan
  // that leaves parts of the image off-canvas.
  await editor.getByRole("button", { name: "Fit" }).click();
  await editor.waitForTimeout(500);
  if (!popup.isClosed()) await popup.close();
  return editor;
}

async function imageScreenRect(editor) {
  const stageBox = await editor.locator(".konvajs-content").boundingBox();
  const rect = await editor.evaluate(() => {
    const stage = globalThis.Konva?.stages?.[0];
    const image = stage?.findOne("Image");
    if (!image) return null;
    return image.getClientRect();
  });
  if (!rect) throw new Error("Could not resolve the capture image rect via Konva");
  return { x: stageBox.x + rect.x, y: stageBox.y + rect.y, width: rect.width, height: rect.height };
}

function replaceScreenshotDirectory(stagedDirectory, targetDirectory) {
  const backupDirectory = mkdtempSync(
    join(dirname(targetDirectory), `.${basename(targetDirectory)}-backup-`),
  );
  rmSync(backupDirectory, { recursive: true });
  let movedExistingDirectory = false;

  try {
    if (existsSync(targetDirectory)) {
      renameSync(targetDirectory, backupDirectory);
      movedExistingDirectory = true;
    }
    renameSync(stagedDirectory, targetDirectory);
  } catch (error) {
    if (
      movedExistingDirectory &&
      !existsSync(targetDirectory) &&
      existsSync(backupDirectory)
    ) {
      renameSync(backupDirectory, targetDirectory);
    }
    throw error;
  }

  if (movedExistingDirectory) {
    rmSync(backupDirectory, { recursive: true, force: true });
  }
}

function isBoxInside(inner, outer) {
  const tolerance = 0.5;
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.width <= outer.x + outer.width + tolerance &&
    inner.y + inner.height <= outer.y + outer.height + tolerance
  );
}

async function assertCompleteExportDialog(exportDialog) {
  const viewport = { x: 0, y: 0, width: 1280, height: 800 };
  const dialogBox = await exportDialog.boundingBox();
  if (!dialogBox || !isBoxInside(dialogBox, viewport)) {
    throw new Error("Export dialog is clipped outside the 1280x800 screenshot viewport");
  }

  const layoutOverflow = await exportDialog.locator(".export-layout").evaluate((element) => ({
    clientHeight: element.clientHeight,
    clientWidth: element.clientWidth,
    scrollHeight: element.scrollHeight,
    scrollLeft: element.scrollLeft,
    scrollTop: element.scrollTop,
    scrollWidth: element.scrollWidth,
  }));
  if (
    layoutOverflow.scrollTop !== 0 ||
    layoutOverflow.scrollLeft !== 0 ||
    layoutOverflow.scrollHeight > layoutOverflow.clientHeight + 1 ||
    layoutOverflow.scrollWidth > layoutOverflow.clientWidth + 1
  ) {
    throw new Error(
      "Export dialog content requires scrolling and cannot fit completely in one screenshot "
      + `(client ${layoutOverflow.clientWidth}x${layoutOverflow.clientHeight}, `
      + `scroll ${layoutOverflow.scrollWidth}x${layoutOverflow.scrollHeight})`,
    );
  }

  const requiredControls = [
    ["format controls", exportDialog.getByRole("group", { name: "Format" })],
    ["frame preset controls", exportDialog.getByRole("group", { name: "Frame presets" })],
    ["padding control", exportDialog.getByRole("slider", { name: "Export padding" })],
    ["filename control", exportDialog.getByRole("textbox", { name: "Filename" })],
    ["cancel action", exportDialog.getByRole("button", { name: "Cancel" })],
    ["download action", exportDialog.getByRole("button", { name: "Download" })],
  ];

  for (const [label, locator] of requiredControls) {
    await locator.waitFor({ state: "visible" });
    const box = await locator.boundingBox();
    if (!box || !isBoxInside(box, dialogBox) || !isBoxInside(box, viewport)) {
      throw new Error(`Export dialog ${label} is clipped`);
    }
  }

  const presetCards = exportDialog.locator(".export-frame-option");
  const presetCount = await presetCards.count();
  if (presetCount === 0) {
    throw new Error("Export dialog frame presets are missing");
  }
  for (let index = 0; index < presetCount; index++) {
    const box = await presetCards.nth(index).boundingBox();
    if (!box || !isBoxInside(box, dialogBox) || !isBoxInside(box, viewport)) {
      throw new Error(`Export dialog frame preset ${index + 1} is clipped`);
    }
  }
}

async function assertCompleteToolSettings(editor) {
  const layout = await editor.locator(".tool-palette").evaluate((palette) => {
    const dock = palette.querySelector(".tool-settings-dock");
    const colors = palette.querySelector(".tool-settings-colors");
    if (!(dock instanceof globalThis.HTMLElement) || !(colors instanceof globalThis.HTMLElement)) {
      return null;
    }

    const dockRect = dock.getBoundingClientRect();
    const overflowingItem = Array.from(
      dock.querySelectorAll(
        ".tool-settings-colors, .tool-settings-row, .tool-settings-options, "
        + ".tool-settings-option, .tool-settings-color, .tool-settings-eyedropper-btn",
      ),
    ).find((element) => {
      const rect = element.getBoundingClientRect();
      return rect.left < dockRect.left - 0.5 || rect.right > dockRect.right + 0.5;
    });

    return {
      paletteWidth: palette.getBoundingClientRect().width,
      dockClientWidth: dock.clientWidth,
      dockScrollWidth: dock.scrollWidth,
      colorsClientWidth: colors.clientWidth,
      colorsScrollWidth: colors.scrollWidth,
      overflowingClass: overflowingItem?.className ?? null,
    };
  });

  if (!layout) {
    throw new Error("Quick settings layout is missing from the editor palette");
  }
  if (Math.abs(layout.paletteWidth - 264) > 1) {
    throw new Error(`Editor palette width is ${layout.paletteWidth}px instead of 264px`);
  }
  if (layout.dockScrollWidth > layout.dockClientWidth + 1) {
    throw new Error(
      `Quick settings dock overflows horizontally `
      + `(client ${layout.dockClientWidth}px, scroll ${layout.dockScrollWidth}px, `
      + `item ${layout.overflowingClass ?? "unknown"})`,
    );
  }
  if (layout.colorsScrollWidth > layout.colorsClientWidth + 1) {
    throw new Error(
      `Quick colors overflow horizontally `
      + `(client ${layout.colorsClientWidth}px, scroll ${layout.colorsScrollWidth}px)`,
    );
  }
  if (layout.overflowingClass) {
    throw new Error(`Quick settings item escapes the dock: ${layout.overflowingClass}`);
  }
}

async function assertStatusBarLayout(editor) {
  const layout = await editor.locator(".statusbar").evaluate((statusbar) => {
    const sectionNames = ["document", "context", "view"];
    const sections = sectionNames.map((name) => {
      const section = statusbar.querySelector(`.statusbar-section-${name}`);
      if (!(section instanceof globalThis.HTMLElement)) return null;
      const rect = section.getBoundingClientRect();
      const childRects = Array.from(section.children).map((child) => {
        const childRect = child.getBoundingClientRect();
        return { left: childRect.left, right: childRect.right };
      });
      return {
        name,
        left: rect.left,
        right: rect.right,
        childLeft: childRects.length > 0
          ? Math.min(...childRects.map((child) => child.left))
          : rect.left,
        childRight: childRects.length > 0
          ? Math.max(...childRects.map((child) => child.right))
          : rect.right,
      };
    });
    return sections;
  });

  if (layout.some((section) => !section)) {
    throw new Error("Status bar groups are missing");
  }

  const tolerance = 0.5;
  for (const section of layout) {
    if (
      section.childLeft < section.left - tolerance
      || section.childRight > section.right + tolerance
    ) {
      throw new Error(`Status bar ${section.name} content escapes its group`);
    }
  }
  for (let index = 0; index < layout.length - 1; index += 1) {
    if (layout[index].right > layout[index + 1].left + tolerance) {
      throw new Error(
        `Status bar ${layout[index].name} and ${layout[index + 1].name} groups overlap`,
      );
    }
  }
}

async function assertQuickSettingsVisible(editor, viewportWidth) {
  const layout = await editor.locator(".tool-palette").evaluate((palette) => {
    const dock = palette.querySelector(".tool-settings-dock");
    if (!(dock instanceof globalThis.HTMLElement)) return null;

    const paletteRect = palette.getBoundingClientRect();
    const dockRect = dock.getBoundingClientRect();
    const style = globalThis.getComputedStyle(dock);
    return {
      paletteTop: paletteRect.top,
      paletteBottom: paletteRect.bottom,
      paletteScrollTop: palette.scrollTop,
      paletteClientHeight: palette.clientHeight,
      paletteScrollHeight: palette.scrollHeight,
      dockTop: dockRect.top,
      dockBottom: dockRect.bottom,
      display: style.display,
      visibility: style.visibility,
      opacity: style.opacity,
    };
  });

  if (!layout) {
    throw new Error(`Quick Settings dock is missing at ${viewportWidth}px`);
  }

  const tolerance = 0.5;
  const isVisible = layout.display !== "none"
    && layout.visibility !== "hidden"
    && layout.opacity !== "0"
    && layout.dockTop >= layout.paletteTop - tolerance
    && layout.dockBottom <= layout.paletteBottom + tolerance;

  if (!isVisible) {
    throw new Error(
      `Quick Settings dock is outside the palette viewport at ${viewportWidth}px: `
      + JSON.stringify(layout),
    );
  }
}

async function assertResponsiveToolSettings(editor, viewportWidth) {
  const layout = await editor.locator(".editor").evaluate((root) => {
    const palette = root.querySelector(".tool-palette");
    const dock = root.querySelector(".tool-settings-dock");
    if (
      !(palette instanceof globalThis.HTMLElement)
      || !(dock instanceof globalThis.HTMLElement)
    ) {
      return null;
    }

    const rootRect = root.getBoundingClientRect();
    const paletteRect = palette.getBoundingClientRect();
    const viewportWidth = globalThis.document.documentElement.clientWidth;
    const documentScrollWidth = globalThis.document.documentElement.scrollWidth;
    const allOffenders = Array.from(root.querySelectorAll("*"))
      .filter((element) => {
        if (!(element instanceof globalThis.HTMLElement)) return false;
        const rect = element.getBoundingClientRect();
        return rect.left < -0.5 || rect.right > viewportWidth + 0.5;
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          className: element.className,
          left: Math.round(rect.left),
          overflowX: globalThis.getComputedStyle(element).overflowX,
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      });
    const edgeOffenders = allOffenders
      .filter((element) => Math.abs(element.right - documentScrollWidth) <= 2)
      .slice(0, 12);
    const offenders = allOffenders
      .sort((first, second) => second.right - first.right)
      .slice(0, 16);
    return {
      documentClientWidth: globalThis.document.documentElement.clientWidth,
      documentScrollWidth: globalThis.document.documentElement.scrollWidth,
      rootWidth: rootRect.width,
      paletteLeft: paletteRect.left,
      paletteRight: paletteRect.right,
      paletteWidth: paletteRect.width,
      dockOverflowX: globalThis.getComputedStyle(dock).overflowX,
      edgeOffenders,
      offenders,
    };
  });

  if (!layout) {
    throw new Error(`Responsive Quick Settings layout is missing at ${viewportWidth}px`);
  }
  if (Math.abs(layout.documentClientWidth - viewportWidth) > 1) {
    throw new Error(
      `Responsive viewport resolved to ${layout.documentClientWidth}px instead of ${viewportWidth}px`,
    );
  }
  if (layout.documentScrollWidth > layout.documentClientWidth + 1) {
    throw new Error(
      `Editor requires page-level horizontal scrolling at ${viewportWidth}px `
      + `(client ${layout.documentClientWidth}px, scroll ${layout.documentScrollWidth}px, `
      + `edge ${JSON.stringify(layout.edgeOffenders)}, offenders ${JSON.stringify(layout.offenders)})`,
    );
  }
  if (
    Math.abs(layout.paletteWidth - layout.rootWidth) > 1
    || layout.paletteLeft < -0.5
    || layout.paletteRight > layout.rootWidth + 0.5
  ) {
    throw new Error(`Responsive tool palette escapes the editor at ${viewportWidth}px`);
  }
  if (layout.dockOverflowX !== "auto") {
    throw new Error(
      `Quick Settings overflow is ${layout.dockOverflowX} instead of auto at ${viewportWidth}px`,
    );
  }
}

async function seedVideoResult(page, frameDataUrl, recordingId) {
  return page.evaluate(async ({ frameUrl, id }) => {
    const image = new globalThis.Image();
    image.src = frameUrl;
    await image.decode();

    const canvas = globalThis.document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 480;
    const drawing = canvas.getContext("2d");
    if (!drawing || typeof canvas.captureStream !== "function") {
      throw new Error("Canvas MediaRecorder fixture is unavailable");
    }

    const mimeType = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ].find((candidate) => globalThis.MediaRecorder.isTypeSupported(candidate));
    if (!mimeType) throw new Error("Chromium does not support a WebM MediaRecorder fixture");

    const stream = canvas.captureStream(12);
    const recorder = new globalThis.MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 2_500_000,
    });
    const chunks = [];
    const stopped = new Promise((resolve, reject) => {
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      recorder.addEventListener("stop", resolve, { once: true });
      recorder.addEventListener("error", () => reject(recorder.error), { once: true });
    });

    const drawFrame = (progress) => {
      drawing.drawImage(image, 0, 0, image.width, image.height * 0.6, 0, 0, 1280, 480);
      const cursorX = 330 + progress * 430;
      const cursorY = 218 + Math.sin(progress * Math.PI) * 42;
      drawing.beginPath();
      drawing.arc(cursorX, cursorY, 18, 0, Math.PI * 2);
      drawing.fillStyle = "rgba(255, 138, 40, 0.18)";
      drawing.fill();
      drawing.beginPath();
      drawing.arc(cursorX, cursorY, 6, 0, Math.PI * 2);
      drawing.fillStyle = "#ff8a28";
      drawing.fill();
    };

    drawFrame(0);
    recorder.start(200);
    for (let frame = 1; frame <= 24; frame += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      drawFrame(frame / 24);
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());

    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size === 0) throw new Error("Generated WebM fixture is empty");

    const database = await new Promise((resolve, reject) => {
      const request = globalThis.indexedDB.open("widesnap-video-recordings", 3);
      request.addEventListener("upgradeneeded", () => {
        const db = request.result;
        const transaction = request.transaction;
        const results = db.objectStoreNames.contains("results")
          ? transaction.objectStore("results")
          : db.createObjectStore("results", { keyPath: "id" });
        if (!results.indexNames.contains("by-created-at")) {
          results.createIndex("by-created-at", "createdAt", { unique: false });
        }
        const chunksStore = db.objectStoreNames.contains("chunks")
          ? transaction.objectStore("chunks")
          : db.createObjectStore("chunks", { keyPath: ["id", "sequence"] });
        if (!chunksStore.indexNames.contains("by-recording")) {
          chunksStore.createIndex("by-recording", "id", { unique: false });
        }
        if (!chunksStore.indexNames.contains("by-created-at")) {
          chunksStore.createIndex("by-created-at", "createdAt", { unique: false });
        }
        if (!db.objectStoreNames.contains("summaries")) {
          db.createObjectStore("summaries", { keyPath: "id" });
        }
      });
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => reject(request.error));
    });
    const completedAt = Date.now();
    const createdAt = completedAt - 2_400;
    const result = {
      id,
      createdAt,
      completedAt,
      title: "Nimbus — Weather intelligence for teams",
      url: "http://widesnap.demo/hero",
      options: { quality: "1080p", includeAudio: false },
      blob,
    };
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(["results", "summaries"], "readwrite");
      transaction.objectStore("results").put(result);
      transaction.objectStore("summaries").put({
        id: result.id,
        createdAt: result.createdAt,
        completedAt: result.completedAt,
        title: result.title,
        options: result.options,
      });
      transaction.addEventListener("complete", resolve, { once: true });
      transaction.addEventListener("abort", () => reject(transaction.error), { once: true });
      transaction.addEventListener("error", () => reject(transaction.error), { once: true });
    });
    database.close();
    return { mimeType, size: blob.size };
  }, { frameUrl: frameDataUrl, id: recordingId });
}

async function assertCompleteVideoEditor(page) {
  const viewport = { x: 0, y: 0, width: 1280, height: 800 };
  const layout = await page.evaluate(() => ({
    scrollHeight: globalThis.document.documentElement.scrollHeight,
    scrollWidth: globalThis.document.documentElement.scrollWidth,
  }));
  if (layout.scrollHeight > viewport.height + 1 || layout.scrollWidth > viewport.width + 1) {
    throw new Error(
      `Video editor requires page scrolling (${layout.scrollWidth}x${layout.scrollHeight})`,
    );
  }

  const requiredControls = [
    ["title", page.getByRole("heading", { name: "Edit your video" })],
    ["preview", page.locator(".video-editor-player")],
    ["trim range", page.getByLabel("Trim range")],
    ["reset action", page.getByRole("button", { name: "Reset edits" })],
    ["trim preview action", page.getByRole("button", { name: "Preview trim" })],
    ["GIF action", page.getByRole("button", { name: "Download GIF" })],
    ["edited download action", page.getByRole("button", { name: "Download edited video" })],
    ["original download action", page.getByRole("button", { name: "Download original" })],
    ["delete action", page.getByRole("button", { name: "Delete video" })],
  ];
  for (const [label, locator] of requiredControls) {
    await locator.waitFor({ state: "visible" });
    const box = await locator.boundingBox();
    if (!box || !isBoxInside(box, viewport)) {
      const inspector = await page.locator(".video-editor-trim").evaluate((element) => ({
        clientHeight: element.clientHeight,
        clientWidth: element.clientWidth,
        scrollHeight: element.scrollHeight,
        scrollTop: element.scrollTop,
      }));
      throw new Error(
        `Video editor ${label} is clipped `
        + `(box ${JSON.stringify(box)}, inspector ${JSON.stringify(inspector)})`,
      );
    }
  }
}

async function waitForStoredTheme(page, expectedTheme) {
  await page.waitForFunction(
    async (theme) => {
      const { settings } = await globalThis.chrome.storage.sync.get("settings");
      return settings?.theme === theme;
    },
    expectedTheme,
  );
}

async function assertCompleteVideoResult(page) {
  const viewport = { x: 0, y: 0, width: 1280, height: 800 };
  const layout = await page.evaluate(() => ({
    scrollHeight: globalThis.document.documentElement.scrollHeight,
    scrollWidth: globalThis.document.documentElement.scrollWidth,
  }));
  if (layout.scrollHeight > viewport.height + 1 || layout.scrollWidth > viewport.width + 1) {
    throw new Error(
      `Video result requires page scrolling (${layout.scrollWidth}x${layout.scrollHeight})`,
    );
  }

  const requiredControls = [
    ["title", page.getByRole("heading", { name: "Your video is ready" })],
    ["theme action", page.locator(".video-result-theme")],
    ["preview", page.locator(".video-result-player")],
    ["edit action", page.getByRole("button", { name: "Edit video" })],
    ["download action", page.getByRole("button", { name: "Download" })],
    ["delete action", page.getByRole("button", { name: "Delete video" })],
  ];
  for (const [label, locator] of requiredControls) {
    await locator.waitFor({ state: "visible" });
    const box = await locator.boundingBox();
    if (!box || !isBoxInside(box, viewport)) {
      throw new Error(`Video result ${label} is clipped`);
    }
  }

  const initialTheme = await page.locator("body").getAttribute("data-theme");
  await page.locator(".video-result-theme").click();
  await page.waitForFunction(
    (previousTheme) => globalThis.document.body.dataset.theme !== previousTheme,
    initialTheme,
  );
  const toggledTheme = await page.locator("body").getAttribute("data-theme");
  if (!initialTheme || !toggledTheme || initialTheme === toggledTheme) {
    throw new Error("Video result theme toggle did not apply the alternate theme");
  }
  await waitForStoredTheme(page, toggledTheme);
  await page.locator(".video-result-theme").click();
  await page.waitForFunction(
    (expectedTheme) => globalThis.document.body.dataset.theme === expectedTheme,
    initialTheme,
  );
  await waitForStoredTheme(page, initialTheme);
}

let stagedOutDir;
try {
  stagedOutDir = mkdtempSync(join(OUT_PARENT, `.${basename(OUT_DIR)}-stage-`));

  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent("serviceworker");
  const extensionId = worker.url().match(/chrome-extension:\/\/([^/]+)/)[1];
  log(`extension ${extensionId}`);

  await context.route(TALL_URL, (route) => route.fulfill({ body: TALL_HTML, contentType: "text/html" }));
  await context.route(SHORT_URL, (route) => route.fulfill({ body: SHORT_HTML, contentType: "text/html" }));

  // ── Shot 1: tall page captured, shown in the editor
  const tallTarget = await context.newPage();
  await tallTarget.goto(TALL_URL);
  const editor1 = await captureToEditor(tallTarget, extensionId);
  await editor1.screenshot({ path: join(stagedOutDir, "screenshot-1-editor-1280x800.png") });
  log("shot 1: editor");
  await editor1.close();
  await tallTarget.close();

  // ── Shot 2: shorter hero page captured, annotated
  const shortTarget = await context.newPage();
  await shortTarget.goto(SHORT_URL);
  const editor = await captureToEditor(shortTarget, extensionId);

  const img = await imageScreenRect(editor);
  const at = (fx, fy) => ({ x: img.x + img.width * fx, y: img.y + img.height * fy });

  async function waitForAnnotationCount(expectedCount, label) {
    try {
      await editor.waitForFunction(
        (count) => globalThis.document.querySelectorAll(".layer-item").length >= count,
        expectedCount,
        { timeout: 3_000 },
      );
    } catch {
      const actualCount = await editor.locator(".layer-item").count();
      throw new Error(
        `${label} did not create the expected annotation layer `
        + `(expected at least ${expectedCount}, found ${actualCount})`,
      );
    }
  }

  async function activateTool(tool) {
    const button = editor.getByTitle(new RegExp(`^${tool} \\(`));
    await button.click();
    await editor.waitForTimeout(120);
    if (await button.getAttribute("aria-pressed") !== "true") {
      throw new Error(`${tool} did not become the active editor tool`);
    }
  }

  async function drag(tool, from, to) {
    const previousCount = await editor.locator(".layer-item").count();
    await activateTool(tool);
    const a = at(from[0], from[1]);
    const b = at(to[0], to[1]);
    await editor.mouse.move(a.x, a.y);
    await editor.mouse.down();
    await editor.mouse.move(b.x, b.y, { steps: 12 });
    await editor.mouse.up();
    await waitForAnnotationCount(previousCount + 1, tool);
    await editor.waitForTimeout(250);
    await editor.keyboard.press("Escape");
    await editor.waitForTimeout(150);
  }

  await activateTool("Stamp");
  await assertCompleteToolSettings(editor);

  // Rectangle around the "38ms" stat
  await drag("Rectangle", [0.5, 0.5], [0.68, 0.63]);
  // Arrow pointing at that rectangle from the white space on the left
  await drag("Arrow", [0.3, 0.585], [0.485, 0.565]);
  // Highlight across the headline
  await drag("Highlight", [0.29, 0.24], [0.71, 0.29]);

  // Number label near the headline
  await activateTool("Number Label");
  const n1 = at(0.16, 0.17);
  await editor.mouse.click(n1.x, n1.y);
  await waitForAnnotationCount(4, "Number Label");
  await editor.waitForTimeout(250);
  await editor.keyboard.press("Escape");

  // Text note next to the arrow tail
  await activateTool("Text");
  const tPos = at(0.11, 0.575);
  await editor.mouse.click(tPos.x, tPos.y);
  await editor.waitForTimeout(400);
  await editor.keyboard.type("Latency looks great");
  await editor.keyboard.press("Enter");
  await waitForAnnotationCount(5, "Text");
  await editor.waitForTimeout(300);
  await editor.keyboard.press("Escape");

  await activateTool("Select");
  if (await editor.locator(".tool-settings-dock").count() !== 0) {
    throw new Error("Quick Settings should be hidden for the Select tool");
  }
  await editor.locator(".editor-canvas-area").focus();
  await editor.keyboard.press("Escape");
  await editor.locator(".selection-hud").waitFor({ state: "hidden" });
  await editor.waitForTimeout(500);
  await assertStatusBarLayout(editor);

  await editor.screenshot({ path: join(stagedOutDir, "screenshot-2-annotate-1280x800.png") });
  log("shot 2: annotations");

  await activateTool("Stamp");
  await editor.setViewportSize({ width: 1024, height: 800 });
  await editor.waitForTimeout(120);
  await assertCompleteToolSettings(editor);
  await assertQuickSettingsVisible(editor, 1024);
  for (const viewportWidth of [980, 979, 760, 520, 320]) {
    await editor.setViewportSize({ width: viewportWidth, height: 800 });
    await editor.waitForTimeout(120);
    await assertResponsiveToolSettings(editor, viewportWidth);
    await assertQuickSettingsVisible(editor, viewportWidth);
  }
  await editor.setViewportSize({ width: 1280, height: 650 });
  await activateTool("Stamp");
  await assertQuickSettingsVisible(editor, 1280);
  await editor.setViewportSize({ width: 1280, height: 800 });
  await editor.waitForTimeout(120);
  await activateTool("Select");
  await editor.getByRole("button", { name: "Fit" }).click();
  await editor.waitForTimeout(300);

  // ── Shot 3: export dialog over the annotated capture
  await editor.getByRole("button", { name: "Export" }).click();
  const exportDialog = editor.getByRole("dialog");
  await exportDialog.waitFor({ state: "visible", timeout: 10_000 });
  await editor.waitForTimeout(900);
  await assertCompleteExportDialog(exportDialog);
  await editor.screenshot({ path: join(stagedOutDir, "screenshot-3-export-1280x800.png") });
  log("shot 3: export dialog");

  // ── Shot 4: the full-screen built video editor backed by a valid local WebM
  await shortTarget.bringToFront();
  await shortTarget.evaluate(() => globalThis.window.scrollTo(0, 0));
  const demoFrame = await shortTarget.screenshot({ type: "png" });
  const videoEditor = await context.newPage();
  await videoEditor.goto(`chrome-extension://${extensionId}/src/video-editor/index.html`);
  const recordingId = "store-video-editor";
  const fixture = await seedVideoResult(
    videoEditor,
    `data:image/png;base64,${demoFrame.toString("base64")}`,
    recordingId,
  );
  log(`video fixture: ${fixture.mimeType}, ${fixture.size} bytes`);
  const videoResult = await context.newPage();
  await videoResult.goto(
    `chrome-extension://${extensionId}/src/video-result/index.html?recordingId=${recordingId}`,
  );
  await assertCompleteVideoResult(videoResult);
  await videoResult.close();
  await videoEditor.goto(
    `chrome-extension://${extensionId}/src/video-editor/index.html?recordingId=${recordingId}`,
  );
  const video = videoEditor.locator(".video-editor-player");
  await video.waitFor({ state: "visible", timeout: 10_000 });
  await video.evaluate(async (element) => {
    element.muted = true;
    await element.play();
    await new Promise((resolve) => setTimeout(resolve, 800));
    element.pause();
  });
  await video.hover();
  await videoEditor.waitForTimeout(300);
  await assertCompleteVideoEditor(videoEditor);
  await videoEditor.screenshot({
    path: join(stagedOutDir, "screenshot-4-video-editor-1280x800.png"),
  });
  log("shot 4: full-screen video editor");
  await videoEditor.close();
  await editor.close();
  await shortTarget.close();

  validateScreenshotDirectory(stagedOutDir);
  replaceScreenshotDirectory(stagedOutDir, OUT_DIR);
  stagedOutDir = undefined;
  log(`done -> ${OUT_DIR}`);
} finally {
  await context.close();
  rmSync(tempRoot, { recursive: true, force: true });
  if (stagedOutDir) {
    rmSync(stagedOutDir, { recursive: true, force: true });
  }
}
