/// <reference types="node" />

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const editorCss = readFileSync(resolve(process.cwd(), "src/editor/editor.css"), "utf8");
const editorEntry = readFileSync(resolve(process.cwd(), "src/editor/index.tsx"), "utf8");

describe("editor utility visual system", () => {
  it("maps the editor to Product Craft while preserving the workspace", () => {
    expect(editorCss).toMatch(/--ed-bg:\s*var\(--ws-bg\);/);
    expect(editorCss).toMatch(/--ed-surface:\s*var\(--ws-surface\);/);
    expect(editorCss).toMatch(/--ed-accent:\s*var\(--ws-accent\);/);
    expect(editorCss).toMatch(/--ed-on-accent:\s*var\(--ws-on-accent\);/);
    for (const theme of ["dark", "light"]) {
      const block = editorCss.match(
        new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "s"),
      )?.[1] ?? "";
      expect(block).toContain("--ed-on-accent: var(--ws-on-accent);");
      expect(block).toContain("--ed-on-danger: var(--ws-on-danger);");
      expect(block).toContain("--ed-focus: var(--ws-focus);");
    }
    expect(editorCss).toMatch(
      /\.tool-palette\s*\{[^}]*width:\s*264px;[^}]*background:\s*var\(--ed-surface-2\);/s,
    );
    expect(editorCss).toMatch(
      /\.tool-palette \.tool-btn\s*\{[^}]*border-radius:\s*var\(--ws-radius-1\);/s,
    );
    const activeToolRule = editorCss.match(
      /\.tool-palette \.tool-btn\.active\s*\{([^}]*)\}/s,
    )?.[1] ?? "";
    expect(activeToolRule).not.toContain("box-shadow");
    expect(editorCss).toMatch(
      /\.tool-palette-group-label\s*\{[^}]*font-size:\s*11px;[^}]*letter-spacing:\s*0\.02em;[^}]*text-transform:\s*none;/s,
    );
    expect(editorCss).toMatch(
      /\.toolbar-export-btn\s*\{[^}]*color:\s*var\(--ed-on-accent\);/s,
    );
    expect(editorCss).toMatch(
      /\.crop-action-btn\.primary\s*\{[^}]*color:\s*var\(--ed-on-accent\);/s,
    );
    expect(editorCss).toMatch(
      /\.toast\s*\{[^}]*color:\s*var\(--ed-on-accent\);/s,
    );
    expect(editorCss).toMatch(
      /\.error-boundary-btn\s*\{[^}]*color:\s*var\(--ed-on-accent\);/s,
    );
    expect(editorCss).toMatch(
      /\.error-boundary-icon\s*\{[^}]*color:\s*var\(--ed-on-danger\);/s,
    );
    expect(editorCss).toMatch(
      /\.confirm-dialog-confirm\s*\{[^}]*color:\s*var\(--ed-on-danger\);/s,
    );
    expect(editorCss).toMatch(
      /:focus-visible[^{}]*\{[^}]*outline:\s*3px solid var\(--ed-focus\);/s,
    );
    expect(editorCss).toMatch(/\.toolbar-export-btn:not\(:disabled\):hover/);
    expect(editorCss).toMatch(/button\.tool-settings-color:not\(:disabled\):hover/);
    expect(editorCss).toMatch(
      /\.tool-settings-color\.custom:not\(\.is-disabled\):hover/,
    );
    expect(editorCss).toMatch(
      /\.layer-panel-header-btn:not\(:disabled\):hover/,
    );
    expect(editorCss).toMatch(/\.crop-action-btn:not\(:disabled\):hover/);
    expect(editorCss).toMatch(/\.confirm-dialog-cancel:not\(:disabled\):hover/);
    expect(editorCss).toMatch(/\.confirm-dialog-confirm:not\(:disabled\):hover/);
    expect(editorCss).toMatch(/\.layer-panel\s*\{[^}]*width:\s*320px;/s);
    expect(editorCss).not.toMatch(/transition:\s*all\b/);
  });

  it("applies a complete theme before the editor can render an error", () => {
    expect(editorEntry).toMatch(
      /applyTheme\(resolveTheme\("system"\)\);[\s\S]*const root = createRoot[\s\S]*root\.render\(/,
    );
  });

  it("uses the Product Craft radius scale for non-export editor chrome", () => {
    const contracts: Array<[RegExp, string]> = [
      [/\.tool-settings-eyedropper-btn\s*\{[^}]*border-radius:\s*var\(--ws-radius-1\);/s, "eyedropper"],
      [/\.toolbar-icon-group\s*\{[^}]*border-radius:\s*var\(--ws-radius-2\);/s, "toolbar icon group"],
      [/\.toolbar-toolrail\s*\{[^}]*border-radius:\s*var\(--ws-radius-3\);/s, "toolbar tool rail"],
      [/\.toolbar-zoom-card\s*\{[^}]*border-radius:\s*var\(--ws-radius-3\);/s, "toolbar zoom card"],
      [/\.toolbar-preset-btn\s*\{[^}]*border-radius:\s*var\(--ws-radius-3\);/s, "toolbar preset"],
      [/\.layer-panel-header-btn\s*\{[^}]*border-radius:\s*var\(--ws-radius-1\);/s, "layer header action"],
      [/\.layer-panel-count\s*\{[^}]*border-radius:\s*var\(--ws-radius-1\);/s, "layer count"],
      [/\.layer-inspector-summary-chip\s*\{[^}]*border-radius:\s*var\(--ws-radius-1\);/s, "layer summary"],
      [/\.layer-item-type\s*\{[^}]*border-radius:\s*var\(--ws-radius-1\);/s, "layer type"],
      [/\.shortcuts-keys\s*\{[^}]*border-radius:\s*var\(--ws-radius-1\);/s, "shortcut keys"],
      [/\.crop-actions-chip\s*\{[^}]*border-radius:\s*var\(--ws-radius-1\);/s, "crop action chip"],
    ];

    for (const [contract, label] of contracts) {
      expect(editorCss, label).toMatch(contract);
    }
  });

  it("uses an opaque workspace without a page-level decorative gradient", () => {
    expect(editorCss).toMatch(
      /\.editor\s*\{[^}]*\bbackground:\s*var\(--ed-bg\);/s,
    );
    const editorRule = editorCss.match(/\.editor\s*\{([^}]*)\}/s)?.[1] ?? "";
    expect(editorRule).not.toContain("radial-gradient");
  });

  it("gives the canvas more desktop room", () => {
    expect(editorCss).toMatch(
      /\.tool-palette\s*\{[^}]*\bwidth:\s*264px;[^}]*\bflex:\s*0\s+0\s+264px;/s,
    );
    expect(editorCss).toMatch(
      /\.layer-panel\s*\{[^}]*\bwidth:\s*320px;[^}]*\bflex:\s*0\s+0\s+320px;/s,
    );
  });

  it("uses flat contextual layers and three reachable status groups", () => {
    expect(editorCss).toMatch(
      /\.layer-panel-selection-hint\s*\{[^}]*\bborder-bottom:\s*1px\s+solid\s+var\(--ed-border\);/s,
    );
    expect(editorCss).toMatch(
      /\.statusbar-section\s*\{[^}]*\bdisplay:\s*flex;/s,
    );
    expect(editorCss).toMatch(
      /\.statusbar-action\s*\{[^}]*\bmin-height:\s*var\(--ws-control-compact\);/s,
    );
    expect(editorCss).toMatch(
      /\.statusbar-section-document\s*\{[^}]*\bflex:\s*0\s+0\s+auto;/s,
    );
    expect(editorCss).toMatch(
      /\.statusbar-zoom-btn\s*\{[^}]*\bmin-width:\s*32px;[^}]*\bmin-height:\s*var\(--ws-control-compact\);/s,
    );
  });

  it("keeps secondary dialogs and canvas utilities visually restrained", () => {
    expect(editorCss).toMatch(
      /\.shortcuts-dialog\s*\{[^}]*\bborder-radius:\s*var\(--ws-radius-3\);[^}]*\bbox-shadow:\s*0\s+18px\s+48px/s,
    );
    expect(editorCss).toMatch(
      /\.confirm-dialog\s*\{[^}]*\bborder-radius:\s*var\(--ws-radius-3\);/s,
    );
    expect(editorCss).toMatch(
      /\.crop-guide\s*\{[^}]*\bbackground:\s*var\(--ed-surface-3\);[^}]*\bbox-shadow:\s*none;/s,
    );
    expect(editorCss).toMatch(
      /\.error-boundary-card\s*\{[^}]*\bborder-radius:\s*var\(--ws-radius-3\);[^}]*\bbox-shadow:\s*none;/s,
    );
  });

  it("keeps export preview dominant and dialogs restrained", () => {
    expect(editorCss).toMatch(/\.export-dialog\s*\{[^}]*border-radius:\s*var\(--ws-radius-3\);[^}]*box-shadow:\s*var\(--ed-shadow\);/s);
    expect(editorCss).toMatch(/\.export-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.45fr\)\s+minmax\(360px,\s*0\.95fr\);/s);
    expect(editorCss).toMatch(/\.export-btn-download\s*\{[^}]*min-height:\s*var\(--ws-control-primary\);[^}]*color:\s*var\(--ed-on-accent\);[^}]*box-shadow:\s*none;/s);
    expect(editorCss).toMatch(/\.export-label\s*\{[^}]*font-size:\s*12px;[^}]*letter-spacing:\s*0;[^}]*text-transform:\s*none;/s);
    expect(editorCss).toMatch(/\.export-quality-range\s*\{[^}]*background:\s*var\(--ed-border-strong\);/s);
    expect(editorCss).toMatch(/\.toolbar-range::-webkit-slider-thumb,\s*\.export-quality-range::-webkit-slider-thumb\s*\{[^}]*background:\s*var\(--ed-accent\);[^}]*box-shadow:\s*none;/s);
    expect(editorCss).toMatch(/\.export-format-btn:not\(:disabled\):hover/);
    expect(editorCss).toMatch(/\.export-btn-download:not\(:disabled\):hover/);
    expect(editorCss).toMatch(/\.export-close-btn:disabled,[\s\S]*?\.export-btn-download:disabled\s*\{[^}]*opacity:\s*0\.52;[^}]*cursor:\s*not-allowed;/s);
    expect(editorCss).toMatch(/\.export-quality-range:disabled::-webkit-slider-thumb\s*\{[^}]*cursor:\s*not-allowed;/s);
    expect(editorCss).not.toMatch(/\.export-dialog\s*\{[^}]*backdrop-filter/s);
  });

  it("preserves stacked responsive and reduced-motion behavior", () => {
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.editor-main\s*\{[^}]*\bflex-direction:\s*column;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.statusbar-section-document,\s*\.statusbar-section-view\s*\{[^}]*\bflex-wrap:\s*wrap;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?transition-duration:\s*0\.01ms\s*!important;/s,
    );
  });

  it("keeps the stacked editor scroll-safe without clipping the canvas", () => {
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?body\s*\{[^}]*\boverflow-x:\s*hidden;[^}]*\boverflow-y:\s*auto;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.editor\s*\{[^}]*\bwidth:\s*100%;[^}]*\bheight:\s*auto;[^}]*\bmin-height:\s*100vh;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.editor-shell\s*\{[^}]*\bflex:\s*0\s+0\s+auto;[^}]*\bmin-height:\s*100vh;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.editor-main\s*\{[^}]*\bflex:\s*0\s+0\s+auto;[^}]*\bflex-direction:\s*column;[^}]*\boverflow:\s*visible;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.editor-canvas-area\s*\{[^}]*\bwidth:\s*100%;[^}]*\bmin-height:\s*520px;[^}]*\bflex:\s*0\s+0\s+auto;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.layer-panel\s*\{[^}]*\bwidth:\s*100%;[^}]*\bflex:\s*0\s+0\s+auto;[^}]*\bmin-height:\s*220px;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.toolbar,\s*\.statusbar\s*\{[^}]*\bflex:\s*0\s+0\s+auto;/s,
    );
    expect(editorCss).toMatch(
      /\.editor-canvas-area\s*\{[^}]*\btouch-action:\s*none;[^}]*\boverflow:\s*hidden;/s,
    );
  });
});
