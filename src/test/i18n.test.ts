import { applyDocumentLanguage, formatUiDateTime, getUiLanguage, t } from "@/shared/i18n";

describe("i18n", () => {
  describe("t", () => {
    it("returns message from chrome.i18n when available", () => {
      const getMessage = vi.fn().mockReturnValue("Translated");
      // @ts-expect-error - mock chrome.i18n
      globalThis.chrome.i18n = { getMessage };

      expect(t("extensionName")).toBe("Translated");
      expect(getMessage).toHaveBeenCalledWith("extensionName", undefined);
    });

    it("passes substitutions to chrome.i18n.getMessage", () => {
      const getMessage = vi.fn().mockReturnValue("Quality: 90%");
      // @ts-expect-error - mock chrome.i18n
      globalThis.chrome.i18n = { getMessage };

      expect(t("quality", "90")).toBe("Quality: 90%");
      expect(getMessage).toHaveBeenCalledWith("quality", "90");
    });

    it("falls back to key when getMessage returns empty string", () => {
      // @ts-expect-error - mock chrome.i18n
      globalThis.chrome.i18n = { getMessage: vi.fn().mockReturnValue("") };

      expect(t("unknownKey")).toBe("unknownKey");
    });

    it("falls back to key when chrome.i18n is unavailable", () => {
      // @ts-expect-error - remove chrome.i18n
      delete globalThis.chrome.i18n;

      expect(t("extensionName")).toBe("extensionName");
    });

    it("falls back to key when getMessage throws", () => {
      // @ts-expect-error - mock chrome.i18n
      globalThis.chrome.i18n = {
        getMessage: vi.fn().mockImplementation(() => {
          throw new Error("Not in extension context");
        }),
      };

      expect(t("extensionName")).toBe("extensionName");
    });
  });

  it("uses the extension UI language for document metadata and date formatting", () => {
    const timestamp = 1_710_000_000_000;
    const options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
    globalThis.chrome.i18n = {
      getMessage: vi.fn().mockReturnValue("WideSnap"),
      getUILanguage: vi.fn().mockReturnValue("tr_TR"),
    } as unknown as typeof chrome.i18n;

    expect(getUiLanguage()).toBe("tr-TR");
    expect(formatUiDateTime(timestamp, options)).toBe(
      new Intl.DateTimeFormat("tr-TR", options).format(new Date(timestamp)),
    );

    applyDocumentLanguage("extensionName");
    expect(document.documentElement.lang).toBe("tr-TR");
    expect(document.title).toBe("WideSnap");
  });
});
