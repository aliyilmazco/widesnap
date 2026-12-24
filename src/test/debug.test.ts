import { afterEach, describe, expect, it, vi } from "vitest";
import { log } from "@/shared/debug";
import { DEBUG_PREFIX } from "@/shared/constants";

describe("debug log", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("prefixes dev log, warn, and info output", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    log.log("capture started", { tabId: 1 });
    log.warn("capture slow");
    log.info("capture finished");

    expect(logSpy).toHaveBeenCalledWith(DEBUG_PREFIX, "capture started", { tabId: 1 });
    expect(warnSpy).toHaveBeenCalledWith(DEBUG_PREFIX, "capture slow");
    expect(infoSpy).toHaveBeenCalledWith(DEBUG_PREFIX, "capture finished");
  });

  it("does not double-prefix messages that already carry the prefix", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    log.error(`${DEBUG_PREFIX} capture failed`, "details");

    expect(errorSpy).toHaveBeenCalledWith(`${DEBUG_PREFIX} capture failed`, "details");
  });

  it("falls back to the bare prefix when called without arguments", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    log.error();

    expect(errorSpy).toHaveBeenCalledWith(DEBUG_PREFIX);
  });
});
