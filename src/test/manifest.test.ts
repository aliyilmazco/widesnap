import { describe, expect, it } from "vitest";
import manifest from "../../manifest.json";

const manifestContract = manifest as typeof manifest & {
  content_scripts?: unknown;
  host_permissions?: unknown;
  options_page?: unknown;
  optional_host_permissions?: unknown;
  optional_permissions?: string[];
};

describe("manifest contract", () => {
  it("requires the Chrome storage key enumeration floor", () => {
    expect(manifest.minimum_chrome_version).toBe("130");
  });

  it("keeps capture helper injection on demand", () => {
    expect(manifestContract.content_scripts).toBeUndefined();
    expect(manifest.permissions).toContain("activeTab");
    expect(manifest.permissions).toContain("scripting");
  });

  it("does not request persistent host permissions for ordinary browsing", () => {
    expect(manifestContract.host_permissions).toBeUndefined();
    expect(manifestContract.optional_host_permissions).toBeUndefined();
  });

  it("keeps video capture permissions optional until the user starts recording", () => {
    expect(manifest.permissions).not.toContain("tabCapture");
    expect(manifest.permissions).not.toContain("offscreen");
    expect(manifestContract.optional_permissions).toEqual(["offscreen", "tabCapture"]);
  });

  it("does not expose the capture editor as Chrome's options page", () => {
    expect(manifestContract.options_page).toBeUndefined();
  });

  it("keeps Chrome's suggested keyboard shortcuts within its four-command limit", () => {
    const commands = Object.values(manifest.commands);
    expect(commands.filter((command) => "suggested_key" in command)).toHaveLength(4);
    expect(manifest.commands["stop-video-recording"]).not.toHaveProperty("suggested_key");
  });

  it("references public icons from extension-root paths", () => {
    expect(manifest.action.default_icon).toEqual({
      "16": "icons/icon-16.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png",
    });
    expect(manifest.icons).toEqual({
      "16": "icons/icon-16.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png",
    });
  });
});
