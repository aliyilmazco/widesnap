/// <reference types="node" />

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const editorCss = readFileSync(resolve(process.cwd(), "src/editor/editor.css"), "utf8");

describe("editor tool palette styles", () => {
  it("reserves a compact desktop width for overflow-safe quick settings", () => {
    expect(editorCss).toMatch(
      /\.tool-palette\s*\{[^}]*\bwidth:\s*264px;[^}]*\bflex:\s*0\s+0\s+264px;/s,
    );
    expect(editorCss).toMatch(
      /\.tool-palette\s*\{[^}]*\bdisplay:\s*flex;[^}]*\bflex-direction:\s*column;[^}]*\boverflow:\s*hidden;/s,
    );
    expect(editorCss).toMatch(
      /\.tool-palette-rail\s*\{[^}]*\bmin-height:\s*0;[^}]*\bflex:\s*0\s+1\s+auto;[^}]*\boverflow-y:\s*auto;/s,
    );
    expect(editorCss).toMatch(
      /\.tool-settings-dock\s*\{[^}]*\bwidth:\s*100%;[^}]*\bmin-width:\s*0;[^}]*\bflex:\s*0\s+0\s+auto;[^}]*\bgrid-template-columns:\s*minmax\(0,\s*1fr\);/s,
    );
  });

  it("keeps quick colors and option buttons inside the settings dock", () => {
    expect(editorCss).toMatch(
      /\.tool-settings-colors\s*\{[^}]*\bdisplay:\s*flex;[^}]*\balign-items:\s*center;[^}]*\bgap:\s*5px;[^}]*\bmax-width:\s*100%;[^}]*\bmin-width:\s*0;[^}]*\bflex-wrap:\s*wrap;/s,
    );
    expect(editorCss).toMatch(
      /\.tool-settings-eyedropper-btn\s*\{[^}]*\bwidth:\s*22px;[^}]*\bheight:\s*22px;[^}]*\bflex:\s*0\s+0\s+22px;/s,
    );
    expect(editorCss).toMatch(
      /\.tool-settings-option\s*\{[^}]*\bwidth:\s*100%;[^}]*\bmin-width:\s*0;[^}]*\bflex:\s*1\s+1\s+0;/s,
    );
  });

  it("uses the theme text color for active quick-setting content", () => {
    expect(editorCss).toMatch(
      /\.tool-settings-option\.active\s*\{[^}]*\bcolor:\s*var\(--ed-text\);/s,
    );
  });

  it("keeps the existing full-width responsive palette below 980px", () => {
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.tool-palette\s*\{[^}]*\bwidth:\s*100%;[^}]*\bflex:\s*0\s+0\s+auto;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.tool-settings-dock\s*\{[^}]*\boverflow-x:\s*auto;/s,
    );
    expect(editorCss).toMatch(
      /@media\s*\(max-width:\s*980px\)\s*\{[\s\S]*?\.tool-settings-colors\s*\{[^}]*\bflex:\s*0\s+0\s+auto;/s,
    );
  });
});
