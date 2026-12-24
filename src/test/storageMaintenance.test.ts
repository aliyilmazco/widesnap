import { beforeEach, describe, expect, it, vi } from "vitest";
import { getLocalStorageKeys, removeLocalStorageKeys } from "../shared/storageMaintenance";

type MockLocalStorage = typeof chrome.storage.local & {
  getKeys?: ReturnType<typeof vi.fn>;
};

describe("storage maintenance", () => {
  const localStorage = chrome.storage.local as MockLocalStorage;

  beforeEach(() => {
    Reflect.deleteProperty(localStorage, "getKeys");
    vi.mocked(chrome.storage.local.get).mockReset();
    vi.mocked(chrome.storage.local.remove).mockReset();
  });

  it("enumerates keys through the Chrome 130 storage API without loading stored values", async () => {
    localStorage.getKeys = vi.fn().mockResolvedValue(["screenshotHistory", "ss-1"]);

    await expect(getLocalStorageKeys()).resolves.toEqual(["screenshotHistory", "ss-1"]);
    expect(localStorage.getKeys).toHaveBeenCalledOnce();
    expect(chrome.storage.local.get).not.toHaveBeenCalled();
  });

  it("fails explicitly when run below the declared Chrome compatibility floor", async () => {
    await expect(getLocalStorageKeys()).rejects.toThrow(
      "WideSnap requires Chrome 130 or newer for storage.local.getKeys().",
    );
    expect(chrome.storage.local.get).not.toHaveBeenCalled();
  });

  it("skips empty removals and removes non-empty key batches", async () => {
    await removeLocalStorageKeys([]);
    expect(chrome.storage.local.remove).not.toHaveBeenCalled();

    await removeLocalStorageKeys(["ss-1", "thumbnail:ss-1"]);
    expect(chrome.storage.local.remove).toHaveBeenCalledWith(["ss-1", "thumbnail:ss-1"]);
  });
});
