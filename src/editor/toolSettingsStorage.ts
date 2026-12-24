import {
  DEFAULT_TOOL_SETTINGS,
  normalizeToolSettings,
  type ToolSettings,
} from "./toolSettings";
import { withStorageLock } from "@/shared/storageLock";

export const EDITOR_TOOL_SETTINGS_STORAGE_KEY = "editorToolSettings";

interface StoredToolSettingsResult {
  found: boolean;
  value: unknown;
}

function hasOwnValue(source: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(source, key);
}

async function getSyncedToolSettings(): Promise<StoredToolSettingsResult> {
  const result = await chrome.storage.sync.get(EDITOR_TOOL_SETTINGS_STORAGE_KEY);

  return {
    found: hasOwnValue(result, EDITOR_TOOL_SETTINGS_STORAGE_KEY),
    value: result[EDITOR_TOOL_SETTINGS_STORAGE_KEY],
  };
}

function readLegacyToolSettings(): ToolSettings | null {
  try {
    const saved = localStorage.getItem(EDITOR_TOOL_SETTINGS_STORAGE_KEY);
    if (!saved) {
      return null;
    }

    return normalizeToolSettings(JSON.parse(saved));
  } catch {
    clearLegacyToolSettings();
    return null;
  }
}

function clearLegacyToolSettings(): void {
  try {
    localStorage.removeItem(EDITOR_TOOL_SETTINGS_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage in extension-disabled dev contexts.
  }
}

export async function loadStoredToolSettings(): Promise<ToolSettings> {
  try {
    const synced = await getSyncedToolSettings();
    if (synced.found) {
      return normalizeToolSettings(synced.value);
    }
  } catch {
    // Fall through to one-time legacy migration if Chrome sync storage is unavailable.
  }

  const legacySettings = readLegacyToolSettings();
  if (!legacySettings) {
    return DEFAULT_TOOL_SETTINGS;
  }

  try {
    await saveStoredToolSettings(legacySettings);
    clearLegacyToolSettings();
  } catch {
    // Keep returning the migrated value even if persistence has to retry later.
  }

  return legacySettings;
}

export async function saveStoredToolSettings(settings: ToolSettings): Promise<void> {
  const snapshot = normalizeToolSettings(settings);
  await withStorageLock("editor-tool-settings", async () => {
    await chrome.storage.sync.set({
      [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: snapshot,
    });
  });
}

export async function patchStoredToolSettings(
  updates: Partial<ToolSettings>,
): Promise<ToolSettings> {
  return withStorageLock("editor-tool-settings", async () => {
    const synced = await getSyncedToolSettings();
    const current = synced.found
      ? normalizeToolSettings(synced.value)
      : DEFAULT_TOOL_SETTINGS;
    const next = normalizeToolSettings({ ...current, ...updates });

    await chrome.storage.sync.set({
      [EDITOR_TOOL_SETTINGS_STORAGE_KEY]: next,
    });
    return next;
  });
}
