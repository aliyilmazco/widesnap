import { useState, useCallback, useRef, useEffect } from "react";
import type Konva from "konva";
import { ToolType, type AnnotationNode } from "@/shared/types";
import { getNextLabelNumber } from "@/shared/layers";
import { DEFAULT_TOOL_SETTINGS, normalizeToolSettings, type ToolSettings } from "@/editor/toolSettings";
import {
  loadStoredToolSettings,
  patchStoredToolSettings,
} from "@/editor/toolSettingsStorage";

export type { ToolSettings } from "@/editor/toolSettings";
export { normalizeToolSettings } from "@/editor/toolSettings";

export type ToolSettingsSaveStatus = "idle" | "saving" | "error";

export function useEditorStore() {
  const [activeTool, setActiveTool] = useState<ToolType>(ToolType.Select);
  const [toolSettings, setToolSettings] = useState<ToolSettings>(DEFAULT_TOOL_SETTINGS);
  const [toolSettingsSaveStatus, setToolSettingsSaveStatus] =
    useState<ToolSettingsSaveStatus>("idle");
  const [zoom, setZoom] = useState(1);
  const stageRef = useRef<Konva.Stage>(null);
  const toolSettingsRef = useRef<ToolSettings>(DEFAULT_TOOL_SETTINGS);
  const toolSettingsHydratedRef = useRef(false);
  const pendingToolSettingsPatchRef = useRef<Partial<ToolSettings>>({});
  const unpersistedToolSettingsPatchRef = useRef<Partial<ToolSettings>>({});
  const toolSettingsSaveRevisionRef = useRef(0);

  const persistToolSettings = useCallback(async (updates: Partial<ToolSettings>) => {
    unpersistedToolSettingsPatchRef.current = {
      ...unpersistedToolSettingsPatchRef.current,
      ...updates,
    };
    const snapshot = { ...unpersistedToolSettingsPatchRef.current };
    if (Object.keys(snapshot).length === 0) return;

    const revision = toolSettingsSaveRevisionRef.current + 1;
    toolSettingsSaveRevisionRef.current = revision;
    setToolSettingsSaveStatus("saving");

    try {
      await patchStoredToolSettings(snapshot);
      Object.entries(snapshot).forEach(([key, value]) => {
        const setting = key as keyof ToolSettings;
        if (unpersistedToolSettingsPatchRef.current[setting] === value) {
          delete unpersistedToolSettingsPatchRef.current[setting];
        }
      });
      if (toolSettingsSaveRevisionRef.current === revision) {
        setToolSettingsSaveStatus("idle");
      }
    } catch {
      if (toolSettingsSaveRevisionRef.current === revision) {
        setToolSettingsSaveStatus("error");
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void loadStoredToolSettings()
      .catch(() => DEFAULT_TOOL_SETTINGS)
      .then((storedSettings) => {
        if (cancelled) return;

        const pendingPatch = pendingToolSettingsPatchRef.current;
        const next = normalizeToolSettings({ ...storedSettings, ...pendingPatch });
        pendingToolSettingsPatchRef.current = {};
        toolSettingsHydratedRef.current = true;
        toolSettingsRef.current = next;
        setToolSettings(next);

        if (Object.keys(pendingPatch).length > 0) {
          const normalizedPatch = getNormalizedToolSettingsPatch(next, pendingPatch);
          void persistToolSettings(normalizedPatch);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [persistToolSettings]);

  const updateToolSettings = useCallback(
    (updates: Partial<ToolSettings>) => {
      const next = normalizeToolSettings({ ...toolSettingsRef.current, ...updates });
      toolSettingsRef.current = next;
      setToolSettings(next);
      if (!toolSettingsHydratedRef.current) {
        pendingToolSettingsPatchRef.current = {
          ...pendingToolSettingsPatchRef.current,
          ...updates,
        };
        setToolSettingsSaveStatus("saving");
        return;
      }
      void persistToolSettings(getNormalizedToolSettingsPatch(next, updates));
    },
    [persistToolSettings]
  );

  const retryToolSettingsSave = useCallback(async () => {
    await persistToolSettings({});
  }, [persistToolSettings]);

  const getNextNumber = useCallback((layers: AnnotationNode[] = []) => {
    return getNextLabelNumber(layers);
  }, []);

  return {
    activeTool,
    setActiveTool,
    toolSettings,
    updateToolSettings,
    toolSettingsSaveStatus,
    retryToolSettingsSave,
    zoom,
    setZoom,
    getNextNumber,
    stageRef,
  };
}

function getNormalizedToolSettingsPatch(
  settings: ToolSettings,
  updates: Partial<ToolSettings>,
): Partial<ToolSettings> {
  return Object.fromEntries(
    Object.keys(updates).map((key) => [
      key,
      settings[key as keyof ToolSettings],
    ]),
  ) as Partial<ToolSettings>;
}
