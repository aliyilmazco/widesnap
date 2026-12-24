/// <reference types="node" />

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const foundationCss = read("src/styles/product-craft.css");

function themeBlock(theme: "dark" | "light"): string {
  return foundationCss.match(new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "s"))?.[1] ?? "";
}

function token(block: string, name: string): string | undefined {
  return block.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6});`, "i"))?.[1];
}

function contrastRatio(first: string, second: string): number {
  const luminance = (color: string) => {
    const channels = color.slice(1).match(/.{2}/g)?.map((channel) => {
      const normalized = Number.parseInt(channel, 16) / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    if (!channels || channels.length !== 3) throw new Error(`Invalid color: ${color}`);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const values = [luminance(first), luminance(second)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

const surfaceTokens = [
  "--ws-bg",
  "--ws-bg-soft",
  "--ws-surface",
  "--ws-surface-raised",
  "--ws-surface-muted",
];

describe("Product Craft foundation", () => {
  it("defines the approved geometry and motion tokens", () => {
    const css = read("src/styles/product-craft.css");
    expect(css).toContain("--ws-space-1: 4px;");
    expect(css).toContain("--ws-space-2: 8px;");
    expect(css).toContain("--ws-space-3: 12px;");
    expect(css).toContain("--ws-space-4: 16px;");
    expect(css).toContain("--ws-control-compact: 32px;");
    expect(css).toContain("--ws-control-standard: 36px;");
    expect(css).toContain("--ws-control-primary: 44px;");
    expect(css).toContain("--ws-radius-1: 8px;");
    expect(css).toContain("--ws-radius-2: 10px;");
    expect(css).toContain("--ws-radius-3: 12px;");
    expect(css).not.toMatch(/transition:\s*all\b/);
  });

  it("defines readable semantic pairs in each theme", () => {
    const darkTheme = themeBlock("dark");
    const lightTheme = themeBlock("light");

    expect(token(darkTheme, "--ws-focus")).toBe("#ffb36b");
    expect(token(lightTheme, "--ws-focus")).toBe("#8a3500");
    expect(token(darkTheme, "--ws-on-danger")).toBe("#101827");
    expect(token(lightTheme, "--ws-on-danger")).toBe("#ffffff");
    expect(token(darkTheme, "--ws-danger-hover")).toBe("#ff8fa0");
    expect(token(lightTheme, "--ws-danger-hover")).toBe("#9f1239");

    for (const [theme, block] of [["dark", darkTheme], ["light", lightTheme]] as const) {
      const accent = token(block, "--ws-accent");
      const onAccent = token(block, "--ws-on-accent");
      const focus = token(block, "--ws-focus");
      const onDanger = token(block, "--ws-on-danger");
      const danger = token(block, "--ws-danger");
      const dangerHover = token(block, "--ws-danger-hover");
      const successStrong = token(block, "--ws-success-strong");
      const onSuccess = token(block, "--ws-on-success");

      expect(accent, `${theme} accent must be a hex color`).toBeDefined();
      expect(onAccent, `${theme} accent foreground must be a hex color`).toBeDefined();
      expect(focus, `${theme} focus must be a hex color`).toBeDefined();
      expect(onDanger, `${theme} danger foreground must be a hex color`).toBeDefined();
      expect(danger, `${theme} danger background must be a hex color`).toBeDefined();
      expect(dangerHover, `${theme} danger hover must be a hex color`).toBeDefined();
      expect(successStrong, `${theme} success background must be a hex color`).toBeDefined();
      expect(onSuccess, `${theme} success foreground must be a hex color`).toBeDefined();
      expect(contrastRatio(accent!, onAccent!)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(danger!, onDanger!)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(dangerHover!, onDanger!)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(successStrong!, onSuccess!)).toBeGreaterThanOrEqual(4.5);

      for (const surfaceToken of surfaceTokens) {
        const surface = token(block, surfaceToken);
        expect(surface, `${theme} ${surfaceToken} must be a hex color`).toBeDefined();
        expect(
          contrastRatio(focus!, surface!),
          `${theme} focus against ${surfaceToken}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("keeps muted text readable across every Product Craft surface", () => {
    for (const theme of ["dark", "light"] as const) {
      const block = themeBlock(theme);
      const muted = token(block, "--ws-text-muted");
      expect(muted, `${theme} muted text must be a hex color`).toBeDefined();
      if (theme === "light") expect(muted).toBe("#5d6d84");

      for (const surfaceToken of surfaceTokens) {
        const surface = token(block, surfaceToken);
        expect(surface, `${theme} ${surfaceToken} must be a hex color`).toBeDefined();
        expect(
          contrastRatio(muted!, surface!),
          `${theme} muted text against ${surfaceToken}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each([
    ["src/popup/index.tsx", "./popup.css"],
    ["src/editor/index.tsx", "./editor.css"],
    ["src/video-editor/index.tsx", "./video-editor.css"],
    ["src/video-result/index.tsx", "./video-result.css"],
  ])("loads the foundation before %s", (entry, localStylesheet) => {
    const source = read(entry);
    expect(source.indexOf("@/styles/product-craft.css")).toBeGreaterThanOrEqual(0);
    expect(source.indexOf("@/styles/product-craft.css")).toBeLessThan(
      source.indexOf(localStylesheet),
    );
  });
});
