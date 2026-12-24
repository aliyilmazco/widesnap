/// <reference types="node" />

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const editorCss = readFileSync(resolve(process.cwd(), "src/editor/editor.css"), "utf8");

describe("layer panel scrollbar styles", () => {
  it("uses a shared thin theme-aware scrollbar for the inspector and layer list", () => {
    expect(editorCss).toMatch(
      /\.layer-inspector,\s*\.layer-panel-list\s*\{[^}]*scrollbar-width:\s*thin;[^}]*scrollbar-color:\s*var\(--ed-border-strong\)\s+transparent;/s,
    );
    expect(editorCss).toMatch(
      /\.layer-inspector::-webkit-scrollbar,\s*\.layer-panel-list::-webkit-scrollbar\s*\{[^}]*width:\s*6px;/s,
    );
    expect(editorCss).toMatch(
      /\.layer-inspector::-webkit-scrollbar-track,\s*\.layer-panel-list::-webkit-scrollbar-track\s*\{[^}]*background:\s*transparent;/s,
    );
    expect(editorCss).toMatch(
      /\.layer-inspector::-webkit-scrollbar-thumb,\s*\.layer-panel-list::-webkit-scrollbar-thumb\s*\{[^}]*border-radius:\s*999px;[^}]*background:\s*var\(--ed-border-strong\);/s,
    );
    expect(editorCss).toMatch(
      /\.layer-inspector::-webkit-scrollbar-thumb:hover,\s*\.layer-panel-list::-webkit-scrollbar-thumb:hover\s*\{[^}]*background:\s*var\(--ed-text-muted\);/s,
    );
  });
});
