/// <reference types="node" />

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const videoEditorCss = readFileSync(
  resolve(process.cwd(), "src/video-editor/video-editor.css"),
  "utf8",
);
const videoEditorEntry = readFileSync(
  resolve(process.cwd(), "src/video-editor/index.tsx"),
  "utf8",
);
const videoResultCss = readFileSync(
  resolve(process.cwd(), "src/video-result/video-result.css"),
  "utf8",
);
const videoResultEntry = readFileSync(
  resolve(process.cwd(), "src/video-result/index.tsx"),
  "utf8",
);

describe("video editor utility visual system", () => {
  it("uses opaque page and card surfaces without decorative page effects", () => {
    const shellRule = videoEditorCss.match(/\.video-editor-shell\s*\{([^}]*)\}/s)?.[1] ?? "";
    const cardRule = videoEditorCss.match(/\.video-editor-card\s*\{([^}]*)\}/s)?.[1] ?? "";

    expect(shellRule).toContain("background: var(--ve-bg);");
    expect(shellRule).not.toContain("radial-gradient");
    expect(cardRule).toContain("background: var(--ve-surface-solid);");
    expect(cardRule).not.toContain("backdrop-filter");
  });

  it("contains terminal video-editor states without changing the loaded workspace", () => {
    const terminalCardRule = videoEditorCss.match(
      /\.video-editor-shell\s*>\s*\.video-editor-card\[role\]\s*\{([^}]*)\}/s,
    )?.[1] ?? "";

    expect(terminalCardRule).toContain("width: min(1320px, calc(100% - 32px));");
    expect(terminalCardRule).toContain("height: auto;");
    expect(terminalCardRule).toContain("min-height: 0;");
    expect(terminalCardRule).toContain("place-self: center;");
    expect(terminalCardRule).toContain("padding: 20px;");
    expect(terminalCardRule).toContain("border: 1px solid var(--ve-border);");
    expect(terminalCardRule).toContain("border-radius: var(--ws-radius-3);");
    expect(terminalCardRule).toContain("background: var(--ve-surface);");
    expect(terminalCardRule).toContain("box-shadow: var(--ve-shadow);");
    expect(videoEditorCss).not.toMatch(
      /@media\s*\(max-width:\s*520px\)\s*\{[\s\S]*?\.video-editor-shell\s*\{[^}]*display:\s*block;/s,
    );
  });

  it("keeps video-result body and card inside the padded viewport", () => {
    const bodyRule = videoResultCss.match(/(?:^|\n)body\s*\{([^}]*)\}/s)?.[1] ?? "";
    const cardRule = videoResultCss.match(/\.video-result-card\s*\{([^}]*)\}/s)?.[1] ?? "";

    expect(bodyRule).not.toMatch(/min-width:\s*320px;/);
    expect(cardRule).toContain("width: min(1320px, 100%);");
    expect(cardRule).not.toContain("96vw");
  });

  it("keeps a player-first desktop workspace with a compact inspector", () => {
    expect(videoEditorCss).toMatch(
      /\.video-editor-workspace\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+336px;/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-trim\s*\{[^}]*border-radius:\s*var\(--ws-radius-2\);/s,
    );
  });

  it("maps the video editor to Product Craft tokens", () => {
    for (const theme of ["dark", "light"]) {
      const block = videoEditorCss.match(
        new RegExp(`body\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "s"),
      )?.[1] ?? "";

      expect(block).toContain("--ve-bg: var(--ws-bg);");
      expect(block).toContain("--ve-surface: var(--ws-surface);");
      expect(block).toContain("--ve-accent: var(--ws-accent);");
      expect(block).toContain("--ve-on-accent: var(--ws-on-accent);");
      expect(block).toContain("--ve-on-danger: var(--ws-on-danger);");
      expect(block).toContain("--ve-danger-hover: var(--ws-danger-hover);");
      expect(block).toContain("--ve-focus: var(--ws-focus);");
      expect(block).toContain("--ve-shadow: var(--ws-shadow-raised);");
    }

    expect(videoEditorCss).toMatch(
      /\.video-editor-download\s*\{[^}]*min-height:\s*var\(--ws-control-primary\);/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-trim-header\s*\{[^}]*display:\s*grid;/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-trim-header h2\s*\{[^}]*white-space:\s*nowrap;/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-download\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-cancel\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-delete\s*\{[^}]*color:\s*var\(--ve-danger\);/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-section-kicker\s*\{[^}]*font-size:\s*11px;[^}]*text-transform:\s*none;/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-gif-action\s*\{[^}]*min-width:\s*0;/s,
    );
    expect(videoEditorCss).toMatch(
      /@media\s*\(max-width:\s*520px\)\s*\{[\s\S]*?\.video-editor-actions\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/s,
    );
  });

  it("maps both video-result themes to solid Product Craft semantics", () => {
    for (const theme of ["dark", "light"]) {
      const block = videoResultCss.match(
        new RegExp(`body\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "s"),
      )?.[1] ?? "";

      expect(block).toContain("--vr-bg: var(--ws-bg);");
      expect(block).toContain("--vr-surface: var(--ws-surface);");
      expect(block).toContain("--vr-accent: var(--ws-accent);");
      expect(block).toContain("--vr-on-accent: var(--ws-on-accent);");
      expect(block).toContain("--vr-on-danger: var(--ws-on-danger);");
      expect(block).toContain("--vr-danger-hover: var(--ws-danger-hover);");
      expect(block).toContain("--vr-focus: var(--ws-focus);");
    }

    expect(videoResultCss).toMatch(
      /\.video-result-card\s*\{[^}]*border-radius:\s*var\(--ws-radius-3\);[^}]*background:\s*var\(--vr-surface\);/s,
    );
    expect(videoResultCss).toMatch(
      /\.video-result-dialog\s*\{[^}]*border-radius:\s*var\(--ws-radius-3\);[^}]*background:\s*var\(--vr-surface\);/s,
    );
  });

  it("applies the system-theme bootstrap before either video surface renders", () => {
    for (const entry of [videoEditorEntry, videoResultEntry]) {
      expect(entry).toContain('applyTheme(resolveTheme("system"));');
      expect(entry.indexOf('applyTheme(resolveTheme("system"));')).toBeLessThan(
        entry.indexOf("createRoot("),
      );
    }
  });

  it("keeps disabled editor controls out of hover styling", () => {
    expect(videoEditorCss).toMatch(
      /\.video-editor-speed-btn:hover:not\(:disabled\)\s*\{/,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-range-wrap input\[type="range"\]:hover:not\(:disabled\)::-webkit-slider-thumb\s*\{/,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-number-fields input:hover:not\(:disabled\)\s*\{/,
    );
    expect(videoEditorCss).not.toMatch(/\.video-editor-speed-btn:hover\s*\{/);
    expect(videoEditorCss).not.toMatch(
      /\.video-editor-range-wrap input\[type="range"\]:hover::-webkit-slider-thumb\s*\{/,
    );
    expect(videoEditorCss).not.toMatch(/\.video-editor-number-fields input:hover\s*\{/);
  });

  it("gives both dialog surfaces semantic disabled-safe hover states", () => {
    expect(videoEditorCss).toMatch(
      /\.video-result-dialog-secondary:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--ve-surface-muted\);/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-result-dialog-primary:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--ve-accent-hover\);/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-result-dialog-primary\.danger:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--ve-danger-hover\);/s,
    );
    expect(videoResultCss).toMatch(
      /\.video-result-dialog-secondary:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--vr-surface-raised\);/s,
    );
    expect(videoResultCss).toMatch(
      /\.video-result-dialog-primary:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--vr-accent-hover\);/s,
    );
    expect(videoResultCss).toMatch(
      /\.video-result-dialog-primary\.danger:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--vr-danger-hover\);/s,
    );
    for (const css of [videoEditorCss, videoResultCss]) {
      expect(css).not.toMatch(
        /\.video-result-dialog-(?:primary|secondary)(?:\.danger)?:hover(?!:not\(:disabled\))\s*\{/,
      );
    }
  });

  it("keeps both video dialogs reachable in short viewports", () => {
    for (const css of [videoEditorCss, videoResultCss]) {
      expect(css).toMatch(
        /\.video-result-dialog-overlay\s*\{[^}]*overflow-y:\s*auto;[^}]*overscroll-behavior:\s*contain;/s,
      );
      expect(css).toMatch(
        /\.video-result-dialog\s*\{[^}]*max-height:\s*calc\(100dvh\s*-\s*48px\);[^}]*overflow-y:\s*auto;/s,
      );
    }
  });

  it("reserves the solid accent treatment for the primary edited download", () => {
    expect(videoEditorCss).toMatch(
      /\.video-editor-download\s*\{[^}]*background:\s*var\(--ve-accent\);[^}]*box-shadow:\s*none;/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-gif\s*\{[^}]*background:\s*transparent;/s,
    );
  });

  it("keeps original-recording actions inside the compact inspector", () => {
    expect(videoEditorCss).toMatch(
      /\.video-editor-original-actions\s*\{[^}]*flex-direction:\s*column;/s,
    );
    expect(videoEditorCss).toMatch(
      /\.video-editor-original-actions\s*>\s*div:last-child\s*>\s*button\s*\{[^}]*flex:\s*1;/s,
    );
  });

  it("retains responsive stacking and reduced-motion support", () => {
    expect(videoEditorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.video-editor-workspace\s*\{\s*display:\s*block;/s,
    );
    expect(videoEditorCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.video-editor-download/s,
    );
  });
});
