# Development

Everything needed to build WideSnap from source, test it and add to it. To propose a change, read [`CONTRIBUTING.md`](../CONTRIBUTING.md) first. For the internal design, see [`architecture.md`](architecture.md).

## Tech Stack

- React 19
- TypeScript
- Vite
- CRXJS
- Konva / React Konva
- Vitest
- Playwright

## Prerequisites

- Node.js `24.18.0`
- npm `11.11.1`
- Google Chrome 130 or later, or a compatible Chromium-based browser that implements the Chrome 130 extension APIs

## Install

```bash
npm ci
```

## Run Tests

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

The Playwright suite rebuilds the production extension before loading it in its bundled Chromium, so `npm run test:e2e` always exercises the current `dist` artifact.

Capture E2E uses a disposable copy of the extension with temporary host permission because automation cannot obtain a real toolbar or command `activeTab` grant. Video lifecycle E2E seeds synthetic `chrome.storage.session` and IndexedDB records, so it does not prove the optional permission prompt, real `tabCapture`/MediaRecorder capture, tab audio, or selected-area crop. These production paths and `activeTab` capture from the Chrome toolbar/commands plus the keyboard-only region shortcut must still be verified manually in branded Chrome.

## Build

```bash
npm run build
```

## Validate Everything

```bash
npm run release:check
```

For fast local iteration, `npm run check` runs the unit test suite and production build. Use `npm run release:check` before pull requests, tags, and Chrome Web Store uploads because it also verifies the exact toolchain, release metadata, workflow security, release-tooling tests, third-party notices, store assets, source/tooling lint, tooling types, coverage, artifact hardening, built-extension smoke checks, browser E2E tests, and the dependency audit.

## Load the Extension in Chrome

1. Run `npm run build`.
2. Open `chrome://extensions`.
3. Enable `Developer mode`.
4. Click `Load unpacked`.
5. Select the `dist` directory.

## Project Structure

- [`src/background`](../src/background): capture orchestration and stitching
- [`src/content`](../src/content): page inspection, scroll targeting, region selection
- [`src/editor`](../src/editor): annotation editor, canvas, export flows
- [`src/popup`](../src/popup): popup UI and shortcuts entry point
- [`src/shared`](../src/shared): shared types, storage, history, messaging
- [`src/test`](../src/test): Vitest coverage for utilities and behavior
- [`e2e`](../e2e): Playwright checks against the built extension

## Localization

The interface is fully translated in 6 languages and follows the user's Chrome language automatically, falling back to English:

| Language           | Locale  |
| ------------------ | ------- |
| English (default)  | `en`    |
| Türkçe             | `tr`    |
| Español            | `es`    |
| Deutsch            | `de`    |
| Français           | `fr`    |
| Português (Brasil) | `pt_BR` |

Translations live in [`public/_locales/<locale>/messages.json`](../public/_locales) and use the standard `chrome.i18n` message format. To add a language, copy [`public/_locales/en/messages.json`](../public/_locales/en/messages.json) into a new locale folder and translate each `message` value, keeping the `$PLACEHOLDER$` tokens intact. The parity test in [`src/test/i18nKeys.test.ts`](../src/test/i18nKeys.test.ts) automatically verifies that every locale matches the English keys, so a new translation is validated as soon as it is added.

The README is translated too: the English version is [`README.md`](../README.md) and the others are in [`i18n`](i18n).

## Ideas Worth Picking Up

- More robust publish automation for Chrome Web Store packaging
- Broader end-to-end coverage for full-page and region capture flows
- Better handling for restricted pages and unsupported surfaces
- Additional export presets and collaboration-oriented editor tools
