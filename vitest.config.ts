import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
  test: {
    include: ["src/test/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    coverage: {
      provider: "istanbul",
      reporter: ["text", "text-summary", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/test/**",
        "src/stubs/**",
        "src/**/*.d.ts",
        "src/offscreen/index.ts",
      ],
      thresholds: {
        lines: 91,
        branches: 76,
        functions: 90,
        statements: 88,
        "src/video-editor/videoRender.ts": {
          lines: 85,
          branches: 75,
          functions: 80,
          statements: 85,
        },
        "src/offscreen/videoMedia.ts": {
          lines: 90,
          branches: 80,
          functions: 90,
          statements: 90,
        },
        "src/offscreen/videoRecorderController.ts": {
          lines: 90,
          branches: 80,
          functions: 90,
          statements: 90,
        },
        "src/offscreen/videoRecorderMessaging.ts": {
          lines: 90,
          branches: 80,
          functions: 90,
          statements: 90,
        },
      },
    },
  },
});
