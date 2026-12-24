import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  applyTheme,
  getSettings,
  resolveTheme,
  setTheme,
  watchSystemTheme,
  type Theme,
  type ThemePreference,
} from "@/shared/storage";

export type ThemeSaveStatus = "idle" | "saving" | "error";

export function useEditorTheme() {
  const [theme, setCurrentTheme] = useState<Theme>(() => resolveTheme("system"));
  const [themePreference, setThemePreference] = useState<ThemePreference>("system");
  const [themeSaveStatus, setThemeSaveStatus] = useState<ThemeSaveStatus>("idle");
  const interactionRevisionRef = useRef(0);
  const failedThemeRef = useRef<Theme | null>(null);
  const initialThemeRef = useRef(theme);

  useLayoutEffect(() => {
    applyTheme(initialThemeRef.current);
    // The initial resolved browser theme must be applied even if sync storage
    // is temporarily unavailable. Later changes are applied at their source.
  }, []);

  useEffect(() => {
    let cancelled = false;
    const interactionRevision = interactionRevisionRef.current;
    void getSettings()
      .then((settings) => {
        if (cancelled || interactionRevisionRef.current !== interactionRevision) return;
        const nextTheme = resolveTheme(settings.theme);
        setThemePreference(settings.theme);
        setCurrentTheme(nextTheme);
        applyTheme(nextTheme);
      })
      .catch(() => {
        // The default remains usable when sync storage cannot be read.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (themePreference !== "system") return;
    return watchSystemTheme((nextTheme) => {
      setCurrentTheme(nextTheme);
      applyTheme(nextTheme);
    });
  }, [themePreference]);

  const persistTheme = useCallback(async (next: Theme) => {
    const revision = interactionRevisionRef.current + 1;
    interactionRevisionRef.current = revision;
    setThemePreference(next);
    setCurrentTheme(next);
    applyTheme(next);
    setThemeSaveStatus("saving");
    try {
      await setTheme(next);
      if (interactionRevisionRef.current === revision) {
        failedThemeRef.current = null;
        setThemeSaveStatus("idle");
      }
    } catch {
      if (interactionRevisionRef.current === revision) {
        failedThemeRef.current = next;
        setThemeSaveStatus("error");
      }
    }
  }, []);

  const toggleTheme = useCallback(async () => {
    await persistTheme(theme === "dark" ? "light" : "dark");
  }, [persistTheme, theme]);

  const retryThemeSave = useCallback(async () => {
    const failedTheme = failedThemeRef.current;
    if (!failedTheme) return;
    await persistTheme(failedTheme);
  }, [persistTheme]);

  return {
    theme,
    themeSaveStatus,
    toggleTheme,
    retryThemeSave,
  };
}
