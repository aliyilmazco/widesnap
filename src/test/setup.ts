import "@testing-library/jest-dom/vitest";
import localeMessages from "../../public/_locales/en/messages.json";

function getLocaleMessage(
  key: string,
  substitutions?: string | Array<string | number>,
  _options?: unknown
): string {
  const entry = (localeMessages as Record<string, {
    message?: string;
    placeholders?: Record<string, { content: string }>;
  }>)[key];
  if (!entry?.message) return key;

  const values = Array.isArray(substitutions)
    ? substitutions.map(String)
    : substitutions
      ? [String(substitutions)]
      : [];

  const messageWithNamedPlaceholders = Object.entries(entry.placeholders ?? {}).reduce(
    (message, [placeholderName, placeholder]) => {
      const match = placeholder.content.match(/^\$(\d+)$/);
      const value = match ? values[Number(match[1]) - 1] : undefined;
      return value === undefined
        ? message
        : message.replace(new RegExp(`\\$${placeholderName}\\$`, "gi"), value);
    },
    entry.message
  );

  return values.reduce(
    (message, value, index) => message.replace(new RegExp(`\\$${index + 1}`, "g"), value),
    messageWithNamedPlaceholders
  );
}

// Mock Chrome APIs
const chromeMock = {
  runtime: {
    onMessage: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    onInstalled: {
      addListener: vi.fn(),
    },
    sendMessage: vi.fn(),
    getURL: vi.fn((path: string) => `chrome-extension://mock-id/${path}`),
    getManifest: vi.fn(() => ({
      version: "1.0.0",
      homepage_url: "https://github.com/aliyilmazco/widesnap",
    })),
  },
  i18n: {
    getMessage: vi.fn(getLocaleMessage),
    getUILanguage: vi.fn(() => "en-US"),
  },
  tabs: {
    query: vi.fn().mockResolvedValue([{ id: 1, url: "https://example.com" }]),
    captureVisibleTab: vi.fn().mockResolvedValue("data:image/png;base64,mock"),
    sendMessage: vi.fn(),
    create: vi.fn(),
  },
  permissions: {
    contains: vi.fn().mockResolvedValue(false),
    request: vi.fn().mockResolvedValue(true),
  },
  storage: {
    onChanged: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    local: {
      get: vi.fn().mockResolvedValue({}),
      getKeys: vi.fn().mockResolvedValue([]),
      set: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    },
    sync: {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined),
    },
    session: {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    },
  },
  downloads: {
    download: vi.fn(),
  },
};

// @ts-expect-error - mock chrome global
globalThis.chrome = chromeMock;

let mockedScrollX = 0;
let mockedScrollY = 0;

const scrollToMock = vi.fn((xOrOptions?: number | ScrollToOptions, y?: number) => {
  if (typeof xOrOptions === "object") {
    mockedScrollX = Number(xOrOptions.left ?? mockedScrollX);
    mockedScrollY = Number(xOrOptions.top ?? mockedScrollY);
    return;
  }

  mockedScrollX = Number(xOrOptions ?? mockedScrollX);
  mockedScrollY = Number(y ?? mockedScrollY);
});

Object.defineProperties(window, {
  scrollX: {
    configurable: true,
    get: () => mockedScrollX,
  },
  scrollY: {
    configurable: true,
    get: () => mockedScrollY,
  },
  scrollTo: {
    configurable: true,
    value: scrollToMock,
  },
});

beforeEach(() => {
  mockedScrollX = 0;
  mockedScrollY = 0;
  scrollToMock.mockClear();
  globalThis.chrome.i18n = {
    getMessage: vi.fn(getLocaleMessage),
    getUILanguage: vi.fn(() => "en-US"),
  } as unknown as typeof chrome.i18n;
});
