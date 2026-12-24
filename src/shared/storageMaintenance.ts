type StorageAreaWithKeys = chrome.storage.StorageArea & {
  getKeys?: () => Promise<string[]>;
};

export async function getLocalStorageKeys(): Promise<string[]> {
  const storage = chrome.storage.local as StorageAreaWithKeys;
  if (typeof storage.getKeys !== "function") {
    throw new Error("WideSnap requires Chrome 130 or newer for storage.local.getKeys().");
  }

  return storage.getKeys();
}

export async function removeLocalStorageKeys(keys: string[]): Promise<void> {
  if (keys.length > 0) {
    await chrome.storage.local.remove(keys);
  }
}
