/// <reference types="node" />

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const editorCss = readFileSync(resolve(process.cwd(), "src/editor/editor.css"), "utf8");
const foundationCss = readFileSync(resolve(process.cwd(), "src/styles/product-craft.css"), "utf8");
const videoEditorCss = readFileSync(resolve(process.cwd(), "src/video-editor/video-editor.css"), "utf8");
const videoResultCss = readFileSync(resolve(process.cwd(), "src/video-result/video-result.css"), "utf8");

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

describe("UI style regressions", () => {
  it("keeps muted editor text readable in both themes", () => {
    const surfaceTokens = [
      "--ws-bg",
      "--ws-bg-soft",
      "--ws-surface",
      "--ws-surface-raised",
      "--ws-surface-muted",
    ];

    for (const theme of ["dark", "light"]) {
      const editorTheme = editorCss.match(
        new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "s"),
      )?.[1] ?? "";
      const foundationTheme = foundationCss.match(
        new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "s"),
      )?.[1] ?? "";
      const muted = foundationTheme.match(/--ws-text-muted:\s*(#[0-9a-f]{6});/i)?.[1];

      expect(editorTheme).toContain("--ed-text-muted: var(--ws-text-muted);");
      expect(muted, `${theme} muted text must be a hex color`).toBeDefined();
      if (theme === "light") expect(muted).toBe("#5d6d84");

      for (const surfaceToken of surfaceTokens) {
        const surface = foundationTheme.match(
          new RegExp(`${surfaceToken}:\\s*(#[0-9a-f]{6});`, "i"),
        )?.[1];
        expect(surface, `${theme} ${surfaceToken} must be a hex color`).toBeDefined();
        expect(
          contrastRatio(muted!, surface!),
          `${theme} muted text against ${surfaceToken}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("uses explicit transition properties instead of transition all", () => {
    expect(editorCss).not.toMatch(/transition:\s*all\b/);
    expect(videoEditorCss).not.toMatch(/transition:\s*all\b/);
    expect(videoResultCss).not.toMatch(/transition:\s*all\b/);
  });

  it("provides light theme tokens and reduced-motion coverage for video pages", () => {
    expect(videoResultCss).toMatch(/body\[data-theme="light"\]\s*\{/);
    expect(videoResultCss).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    const reducedMotion = videoEditorCss.slice(
      videoEditorCss.indexOf("@media (prefers-reduced-motion: reduce)"),
    );
    expect(reducedMotion).toContain(".video-editor-mark-btn");
    expect(reducedMotion).toContain(".video-editor-speed-btn");
    expect(reducedMotion).toContain("transition: none");
  });

  it("uses one readable solid video-result primary accent", () => {
    const darkTheme = foundationCss.match(/\[data-theme="dark"\]\s*\{([^}]*)\}/s)?.[1] ?? "";
    const lightTheme = foundationCss.match(/\[data-theme="light"\]\s*\{([^}]*)\}/s)?.[1] ?? "";
    const token = (block: string, name: string) =>
      block.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6});`, "i"))?.[1];
    const darkAccent = token(darkTheme, "--ws-accent");
    const darkOnAccent = token(darkTheme, "--ws-on-accent");
    const lightAccent = token(lightTheme, "--ws-accent");
    const lightOnAccent = token(lightTheme, "--ws-on-accent");
    expect(contrastRatio(darkAccent!, darkOnAccent!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightAccent!, lightOnAccent!)).toBeGreaterThanOrEqual(4.5);
    expect(videoResultCss).not.toMatch(/--vr-accent-end:/);
    expect(videoResultCss).not.toMatch(/backdrop-filter:/);
    expect(videoResultCss).not.toMatch(/\.video-result-shell\s*\{[^}]*gradient/s);
    expect(videoResultCss).toMatch(
      /\.video-result-download\s*\{[^}]*color:\s*var\(--vr-on-accent\);/s,
    );
  });

  it("keeps video-result keyboard focus indicators at 3:1 contrast", () => {
    for (const theme of ["dark", "light"]) {
      const surface = foundationCss.match(
        new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{[^}]*--ws-surface:\\s*(#[0-9a-f]{6});`, "is"),
      )?.[1];
      const focus = foundationCss.match(
        new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{[^}]*--ws-focus:\\s*(#[0-9a-f]{6});`, "is"),
      )?.[1];
      const resultTheme = videoResultCss.match(
        new RegExp(`body\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, "s"),
      )?.[1] ?? "";

      expect(resultTheme).toContain("--vr-focus: var(--ws-focus);");
      expect(focus).toBeDefined();
      expect(surface).toBeDefined();
      expect(contrastRatio(focus!, surface!)).toBeGreaterThanOrEqual(3);
    }
    expect(videoResultCss).not.toMatch(/:focus-visible\s*\{[^}]*outline:\s*none/);
    expect(videoResultCss).toMatch(/:focus-visible[^{}]*\{[^}]*outline:\s*3px solid var\(--vr-focus\);[^}]*outline-offset:\s*2px;/s);
  });
});
