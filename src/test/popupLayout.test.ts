/// <reference types="node" />

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const popupCss = readFileSync(resolve(process.cwd(), "src/popup/popup.css"), "utf8");

describe("popup layout", () => {
  it("reserves the approved width across the popup viewport chain", () => {
    expect(popupCss).toMatch(/html,\s*body\s*\{[^}]*\bwidth:\s*420px;/s);
    expect(popupCss).toMatch(/html,\s*body\s*\{[^}]*\bmin-width:\s*420px;/s);
    expect(popupCss).toMatch(/html,\s*body\s*\{[^}]*\bheight:\s*600px;/s);
    expect(popupCss).toMatch(/#root\s*\{[^}]*\bwidth:\s*100%;[^}]*\bheight:\s*100%;/s);
    expect(popupCss).toMatch(/\.popup\s*\{[^}]*\bwidth:\s*100%;[^}]*\bheight:\s*100%;/s);
    expect(popupCss).toMatch(/\.popup\s*\{[^}]*\bmax-height:\s*600px;/s);
    expect(popupCss).not.toMatch(/max-height:\s*100vh;/);
  });

  it("anchors the shortcut footer to the bottom of the popup", () => {
    expect(popupCss).toMatch(
      /\.popup\s*\{[^}]*\bdisplay:\s*flex;[^}]*\bflex-direction:\s*column;/s,
    );
    expect(popupCss).toMatch(/\.popup-footer\s*\{[^}]*\bmargin-top:\s*auto;/s);
  });

  it("uses the Product Craft solid hierarchy", () => {
    expect(popupCss).toMatch(/--popup-bg:\s*var\(--ws-bg\);/);
    expect(popupCss).toMatch(/--popup-accent:\s*var\(--ws-accent\);/);
    expect(popupCss).toMatch(/\.popup\s*\{[^}]*background:\s*var\(--popup-bg\);/s);
    expect(popupCss).toMatch(
      /\.popup-hero\s*\{[^}]*border-radius:\s*var\(--ws-radius-3\);[^}]*box-shadow:\s*none;/s,
    );
    expect(popupCss).toMatch(
      /\.popup-btn-primary\s*\{[^}]*min-height:\s*var\(--ws-control-primary\);/s,
    );
    expect(popupCss).not.toMatch(/\.popup\s*\{[^}]*radial-gradient/s);
    expect(popupCss).not.toMatch(/backdrop-filter:/);
    expect(popupCss).not.toMatch(/transition:\s*all\b/);
    expect(popupCss).toMatch(
      /\.popup button:disabled:hover\s*\{[^}]*cursor:\s*not-allowed;[^}]*transform:\s*none;/s,
    );
    expect(popupCss).toMatch(/\.popup-btn-primary:not\(:disabled\):hover/);
    expect(popupCss).toMatch(/\.popup-video-start:not\(:disabled\):hover/);
    expect(popupCss).toMatch(/\.popup-recent-copy:not\(:disabled\):hover/);
    expect(popupCss).toMatch(/\.popup-recent-delete:not\(:disabled\):hover/);
    expect(popupCss).toMatch(/\.popup-btn-secondary:not\(:disabled\):hover\s*\{/);
    expect(popupCss).toMatch(
      /\.popup-btn-secondary:not\(:disabled\):hover\s+\.popup-btn-secondary-icon\s*\{/,
    );
    expect(popupCss).not.toMatch(/\.popup-btn-secondary:hover\s*\{/);
    expect(popupCss).not.toMatch(
      /\.popup-btn-secondary:hover\s+\.popup-btn-secondary-icon\s*\{/,
    );
    expect(popupCss).toMatch(
      /\.popup-video-control\.danger\s*\{[^}]*color:\s*var\(--ws-on-danger\);/s,
    );
    expect(popupCss).toMatch(
      /\.popup-video-control\.danger:not\(:disabled\):hover\s*\{[^}]*background:\s*var\(--ws-danger-hover\);/s,
    );
    expect(popupCss).toMatch(
      /\.popup-confirm-danger\s*\{[^}]*color:\s*var\(--ws-on-danger\);/s,
    );
    expect(popupCss).toMatch(/\.popup-confirm-cancel:not\(:disabled\):hover/);
    expect(popupCss).toMatch(/\.popup-confirm-danger:not\(:disabled\):hover/);
    expect(popupCss).not.toMatch(/\.popup-btn-primary-desc\s*\{[^}]*opacity:/s);
    expect(popupCss).toMatch(
      /\.popup-recent-draft\s*\{[^}]*background:\s*var\(--ws-success-strong\);[^}]*color:\s*var\(--ws-on-success\);/s,
    );
    expect(popupCss).toMatch(
      /@media \(max-height:\s*500px\)[\s\S]*?\.popup-hero\s*\{[^}]*padding:\s*var\(--ws-space-2\);/s,
    );
  });
});
