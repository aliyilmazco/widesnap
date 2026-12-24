import { describe, expect, it } from "vitest";
import { enableDynamicWebAccessibleResourceUrls } from "../shared/manifestHardening";

describe("manifest hardening", () => {
  it("enables dynamic URLs for generated web-accessible resources", () => {
    const manifest = enableDynamicWebAccessibleResourceUrls({
      manifest_version: 3,
      web_accessible_resources: [
        {
          matches: ["https://*/*"],
          resources: ["assets/content.js"],
          use_dynamic_url: false,
        },
        {
          matches: ["http://*/*"],
          resources: ["assets/debug.js"],
        },
      ],
    });

    expect(manifest.web_accessible_resources).toEqual([
      {
        matches: ["https://*/*"],
        resources: ["assets/content.js"],
        use_dynamic_url: true,
      },
      {
        matches: ["http://*/*"],
        resources: ["assets/debug.js"],
        use_dynamic_url: true,
      },
    ]);
  });

  it("leaves manifests without web-accessible resources unchanged", () => {
    const manifest = { manifest_version: 3, name: "WideSnap" };

    expect(enableDynamicWebAccessibleResourceUrls(manifest)).toBe(manifest);
  });
});
