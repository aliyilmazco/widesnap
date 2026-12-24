import type { Plugin } from "vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { crx } from "@crxjs/vite-plugin";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "path";
import manifest from "./manifest.json";
import { enableDynamicWebAccessibleResourceUrls } from "./src/shared/manifestHardening";

function hardenManifestJson(source: string): string {
  const parsedManifest = JSON.parse(source) as Record<string, unknown>;

  return `${JSON.stringify(
    enableDynamicWebAccessibleResourceUrls(parsedManifest),
    null,
    2,
  )}\n`;
}

function hardenExtensionManifest(): Plugin {
  return {
    name: "widesnap-extension-manifest-hardening",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const manifestAsset = bundle["manifest.json"];

      if (!manifestAsset || manifestAsset.type !== "asset") {
        return;
      }

      const source =
        typeof manifestAsset.source === "string"
          ? manifestAsset.source
          : new TextDecoder().decode(manifestAsset.source);

      manifestAsset.source = hardenManifestJson(source);
    },
    writeBundle(options) {
      const outputDir = options.dir ?? "dist";
      const manifestPath = resolve(process.cwd(), outputDir, "manifest.json");
      const source = readFileSync(manifestPath, "utf8");

      writeFileSync(manifestPath, hardenManifestJson(source));
    },
  };
}

// @crxjs/vite-plugin targets Vite < 8 and writes its build options to
// `build.rollupOptions`. Vite 8 / Rolldown reads `build.rolldownOptions`
// instead, so CRXJS's `preserveEntrySignatures` (and any other settings)
// would silently be dropped. This post-plugin moves CRXJS's contribution
// over to the Rolldown key after all `config` hooks have run, replacing
// the fragile node_modules string patch that used to run on postinstall.
function migrateCrxjsRollupOptionsToRolldown(): Plugin {
  return {
    name: "widesnap-migrate-crxjs-rollup-to-rolldown",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      const crxRollupOptions = config.build.rollupOptions;
      if (!crxRollupOptions || typeof crxRollupOptions !== "object") return;
      if (Object.keys(crxRollupOptions).length === 0) return;

      config.build.rolldownOptions = {
        ...crxRollupOptions,
        ...config.build.rolldownOptions,
      };
      config.build.rollupOptions = {};
    },
  };
}

function addExtensionPageEntries(): Plugin {
  return {
    name: "widesnap-extension-pages",
    apply: "build",
    enforce: "post",
    config(config) {
      const currentInput = config.build?.rollupOptions?.input;
      const input =
        currentInput && typeof currentInput === "object" && !Array.isArray(currentInput)
          ? currentInput
          : {};

      return {
        build: {
          rollupOptions: {
            input: {
              ...input,
              "src/editor/index": resolve(__dirname, "src/editor/index.html"),
              "src/offscreen/index": resolve(__dirname, "src/offscreen/index.html"),
              "src/video-result/index": resolve(__dirname, "src/video-result/index.html"),
              "src/video-editor/index": resolve(__dirname, "src/video-editor/index.html"),
            },
          },
        },
      };
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    crx({ manifest }),
    addExtensionPageEntries(),
    migrateCrxjsRollupOptionsToRolldown(),
    hardenExtensionManifest(),
  ],
  server: {
    port: 5174,
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
      // Exclude unused optional jsPDF dependencies from the bundle.
      // jsPDF only requires these for its .html() and .svg() methods,
      // which this extension does not use (we use .addImage() only).
      "html2canvas": resolve(__dirname, "src/stubs/empty.js"),
      "canvg": resolve(__dirname, "src/stubs/empty.js"),
      "dompurify": resolve(__dirname, "src/stubs/empty.js"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/jspdf")) return "editor-export";
          if (id.includes("node_modules/konva") || id.includes("node_modules/react-konva")) return "editor-canvas";
          if (id.includes("node_modules/react") || id.includes("node_modules/react-dom")) return "react-vendor";
        },
      },
    },
  },
});
