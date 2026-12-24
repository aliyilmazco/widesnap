import { describe, expect, it } from "vitest";
import localeMessages from "../../public/_locales/en/messages.json";
import manifestSource from "../../manifest.json?raw";

type LocaleMessages = Record<
  string,
  {
    description?: string;
    message?: string;
    placeholders?: Record<string, { content?: string }>;
  }
>;

const singularCountdownMessages: Record<string, string> = {
  de: "Die Aufnahme beginnt in 1 Sekunde.",
  en: "Capture starts in 1 second.",
  es: "La captura comienza en 1 segundo.",
  fr: "La capture commence dans 1 seconde.",
  pt_BR: "A captura começa em 1 segundo.",
  tr: "Yakalama 1 saniye sonra başlayacak.",
};

const T_CALL_PATTERN = /(?:^|[^\w$])t\s*\(\s*["']([A-Za-z0-9_]+)["']/g;
const sourceModules = import.meta.glob<string>("../**/*.{ts,tsx}", {
  eager: true,
  import: "default",
  query: "?raw",
});

// Every locale file except English, so any translation added under
// public/_locales is validated for parity automatically.
const localeModules = import.meta.glob<LocaleMessages>("../../public/_locales/*/messages.json", {
  eager: true,
  import: "default",
});
const translationLocales = Object.entries(localeModules)
  .map(([path, messages]) => [path.match(/_locales\/([^/]+)\//)?.[1] ?? path, messages] as const)
  .filter(([locale]) => locale !== "en")
  .sort(([a], [b]) => a.localeCompare(b));

interface I18nUsage {
  key: string;
  file: string;
}

function collectI18nUsages(): I18nUsage[] {
  return Object.entries(sourceModules).flatMap(([file, source]) => {
    if (file.includes("/test/") || file.includes(".test.") || file.endsWith(".d.ts")) {
      return [];
    }

    const usages: I18nUsage[] = [];

    for (const match of source.matchAll(T_CALL_PATTERN)) {
      usages.push({
        key: match[1],
        file: file.replace(/^\.\.\//, "src/"),
      });
    }

    return usages;
  });
}

describe("i18n key coverage", () => {
  it("defines locale messages for every production t() key", () => {
    const messages = localeMessages as Record<string, { message?: string }>;
    const usages = collectI18nUsages();
    const missingKeys = usages
      .filter(({ key }) => typeof messages[key]?.message !== "string" || messages[key].message.length === 0)
      .map(({ key, file }) => `${key} (${file})`);

    expect(missingKeys).toEqual([]);
  });

  it("references every defined locale key from source or the manifest", () => {
    const usedKeys = new Set(collectI18nUsages().map(({ key }) => key));
    for (const match of manifestSource.matchAll(/__MSG_(\w+)__/g)) {
      usedKeys.add(match[1]);
    }

    const unusedKeys = Object.keys(localeMessages).filter((key) => !usedKeys.has(key));

    expect(unusedKeys).toEqual([]);
  });

  it("states the 24-hour local video retention limit in every disclosure", () => {
    for (const [locale, messages] of Object.entries(localeModules)) {
      expect(messages.videoRecordingDisclosure?.message, locale).toMatch(/24/);
      expect(messages.videoRegionDisclosure?.message, locale).toMatch(/24/);
    }
  });

  it("keeps the localized countdown placeholder contract in every locale", () => {
    for (const [path, messages] of Object.entries(localeModules)) {
      expect(messages.captureCountdown?.message, path).toContain("$SECONDS$");
      expect(
        messages.captureCountdown?.placeholders?.seconds?.content,
        path,
      ).toBe("$1");
    }
  });

  it("provides an exact singular countdown without a placeholder", () => {
    for (const [path, messages] of Object.entries(localeModules)) {
      const locale = path.match(/_locales\/([^/]+)\//)?.[1] ?? path;
      expect(messages.captureCountdownOne?.message, locale).toBe(
        singularCountdownMessages[locale],
      );
      expect(messages.captureCountdownOne?.description, locale).toMatch(/\S/);
      expect(messages.captureCountdownOne?.placeholders, locale).toBeUndefined();
    }
  });

});

describe.each(translationLocales)("locale parity: %s", (_locale, messages) => {
  const en = localeMessages as LocaleMessages;

  it("provides a non-empty translation for every English locale key", () => {
    const missingOrEmpty = Object.keys(en).filter(
      (key) => typeof messages[key]?.message !== "string" || messages[key].message.length === 0
    );

    expect(missingOrEmpty).toEqual([]);
  });

  it("has no keys that do not exist in English", () => {
    const extraKeys = Object.keys(messages).filter((key) => !(key in en));

    expect(extraKeys).toEqual([]);
  });
});
