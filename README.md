# WideSnap

**English** · [Türkçe](README.tr.md) · [Español](README.es.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Português](README.pt_BR.md)

Open source Chrome extension for capturing full-page screenshots, annotating them in a built-in editor, and exporting polished assets for docs, reviews, and bug reports.

**[Install WideSnap from the Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**

## Features

- Full page capture with scroll-and-stitch flow
- Complete scroll-responsive fixed and sticky navigation bars in full-page captures
- Visible-area capture from the popup and region capture via keyboard shortcut, with pointer or keyboard selection inside the overlay
- Delayed capture with a countdown timer
- Active-tab or selected-area video recording in 480p, 720p, or 1080p WebM from separate compact popup actions, with quality and tab-audio controls in Settings and live `REC` controls; stopping opens the retained recording directly in a full-screen local editor with trim, stepping, loop, speed, audio, volume, reset, original download/delete, edited WebM and up-to-15-second GIF export, recent thumbnails, and browser-aware light/dark themes across video editing and retained-result pages
- Built-in annotation editor with 14 tools: select, crop, freehand draw, arrows, rectangles, ellipses, text with fonts & backgrounds, highlight, blur, spotlight focus, magnifier loupe, stamps, numbered labels, and measure
- Smooth Blur and Pixelate modes keep selections aligned when drawn in any direction or rotated; smooth blur uses an opaque obscured backing, and editor-only boundaries stay out of exports
- Canvas-first editor with a grouped 264px desktop tool palette, overflow-safe Quick Settings, and a consistent Product Craft interface across popup, screenshot, and video surfaces
- Zoom-aware selection handles and outlines that shrink with the canvas below 40% zoom while preserving a 10px drag target
- Draft autosave and resume for recent captures
- Multiple export formats: PNG, JPG, WebP, and PDF
- Fail-closed capture and export safeguards: full-page preparation is acknowledged before stitching, interrupted or unverified downloads are reported, invalid synced settings fall back safely, and corrupt retained videos are rejected
- Export presentation presets for raw, studio, paper, and spotlight layouts
- Local history, local settings, and keyboard shortcuts
- Localized interface in 6 languages, including restricted-page, capture fallback, and video recovery guidance, selected automatically from the browser locale

## Tech Stack

- React 19
- TypeScript
- Vite
- CRXJS
- Konva / React Konva
- Vitest
- Playwright

## Getting Started

### Prerequisites

- Node.js `24.18.0`
- npm `11.11.1`
- Google Chrome 130 or later, or a compatible Chromium-based browser that implements the Chrome 130 extension APIs

### Install

```bash
npm ci
```

### Run Tests

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

The Playwright suite rebuilds the production extension before loading it in its bundled Chromium, so `npm run test:e2e` always exercises the current `dist` artifact.

Capture E2E uses a disposable copy of the extension with temporary host permission because automation cannot obtain a real toolbar or command `activeTab` grant. Video lifecycle E2E seeds synthetic `chrome.storage.session` and IndexedDB records, so it does not prove the optional permission prompt, real `tabCapture`/MediaRecorder capture, tab audio, or selected-area crop. These production paths and `activeTab` capture from the Chrome toolbar/commands plus the keyboard-only region shortcut must still be verified manually in branded Chrome.

### Build

```bash
npm run build
```

### Validate Everything

```bash
npm run release:check
```

For fast local iteration, `npm run check` runs the unit test suite and production build. Use `npm run release:check` before pull requests, tags, and Chrome Web Store uploads because it also verifies the exact toolchain, release metadata, workflow security, release-tooling tests, third-party notices, store assets, source/tooling lint, tooling types, coverage, artifact hardening, built-extension smoke checks, browser E2E tests, and the dependency audit.

### Load the Extension in Chrome

1. Run `npm run build`.
2. Open `chrome://extensions`.
3. Enable `Developer mode`.
4. Click `Load unpacked`.
5. Select the `dist` directory.

## Development

```bash
npm run check
```

The extension is built from source and loaded into Chrome from the generated `dist` folder.

## Project Structure

- [`src/background`](src/background): capture orchestration and stitching
- [`src/content`](src/content): page inspection, scroll targeting, region selection
- [`src/editor`](src/editor): annotation editor, canvas, export flows
- [`src/popup`](src/popup): popup UI and shortcuts entry point
- [`src/shared`](src/shared): shared types, storage, history, messaging
- [`src/test`](src/test): Vitest coverage for utilities and behavior
- [`e2e`](e2e): Playwright checks against the built extension

## Architecture & Best Practices

- **Manifest V3 Concurrency with Web Locks:** Uses the Web Locks API (`navigator.locks`) with an in-memory queue fallback in [`src/shared/storageLock.ts`](src/shared/storageLock.ts) to eliminate race conditions between the service worker, popup, and canvas editor.
- **Service Worker Lifecycle Resilience:** Background capture coordination maintains durable session journals and sequence allocation, enabling clean state rehydration if Chromium terminates idle background workers.
- **Content Script Hardening:** Region selection and keyboard shortcuts filter untrusted DOM events via `isTrusted` checks, preventing malicious page scripts from spoofing user actions.
- **Smart Stitching & Fixed-Element Handling:** Full-page capture detects inner scroll containers (`overflow: auto/scroll`) alongside document scrolling, temporarily hiding sticky/fixed elements to avoid duplication before restoring them seamlessly.
- **Media Isolation via Offscreen Documents:** Tab recording and audio processing operate strictly within an isolated MV3 offscreen document lifecycle, ensuring main-thread stability and proper resource cleanup.
- **Automatic Storage Garbage Collection:** Ephemeral capture sessions, stale history drafts, and temporary video buffers older than 24 hours are automatically purged during service worker maintenance.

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

Translations live in [`public/_locales/<locale>/messages.json`](public/_locales) and use the standard `chrome.i18n` message format. To add a language, copy [`public/_locales/en/messages.json`](public/_locales/en/messages.json) into a new locale folder and translate each `message` value, keeping the `$PLACEHOLDER$` tokens intact. The parity test in [`src/test/i18nKeys.test.ts`](src/test/i18nKeys.test.ts) automatically verifies that every locale matches the English keys, so a new translation is validated as soon as it is added.

## Privacy

- Captures, history, and editor drafts are stored in Chrome local extension storage.
- Active screenshot coordination—original tab/window, page URL/title, document token, and current state—uses generation-ordered immutable journals in `chrome.storage.session`. It stays local to the browser and is never synced. Once older than five minutes, it is stale. After completion or stale cleanup, payload snapshots and superseded terminal events are removed on a bounded best-effort basis; only the small newest frontier and exact-owner markers needed to reject delayed writes remain until Chrome clears session storage.
- Active video coordination and short-lived capture feedback use the same local-only session-journal pattern. Video coordination becomes inactive on completion, failure, or cancellation; feedback payloads are retired when consumed, superseded, or older than ten minutes. Retired payload snapshots and superseded terminal events are compacted, while only the minimum frontier/tombstone markers needed to reject delayed writes remain for the browser session. The legacy local `captureFeedback` value is migration-only and is removed on a bounded best-effort basis after a durable frontier.
- A separate sequence allocator in local IndexedDB retains only its internal auto-increment generator metadata to order screenshot, video, selected-area, and feedback journal owners across service-worker contexts and restarts. All temporary allocation rows are deleted in the same transaction; the allocator contains no capture, page, media, or session content.
- Capture-only recovery drafts that are not attached to history become eligible for cleanup once older than 24 hours and are removed by the next service-worker startup maintenance.
- Original video recordings become eligible for local cleanup after 24 hours and are removed on the next service-worker startup or result access. The popup lists retained results so they can be reopened directly in the video editor. After an original download completes, WideSnap asks whether to delete the local copy immediately or keep it until that cleanup; interrupted or unverified downloads keep the original. Downloading an edited WebM or GIF also keeps its original recording available. None is uploaded to a WideSnap service.
- Preferences and editor tool settings use Chrome extension storage and may sync through the user's Chrome profile when Chrome Sync is enabled.
- The extension does not ship a backend service.
- Extension data is used only for capture, annotation, export, local history, draft recovery, and settings; use of information received from Google APIs follows the Chrome Web Store User Data Policy, including Limited Use requirements.
- The page-inspection content script is injected on demand during capture flows instead of being pre-registered to auto-run across normal browsing.
- The extension does not request persistent `<all_urls>` host permissions for ordinary browsing.
- The extension cannot be enabled in Incognito mode, preventing captures and metadata from entering storage shared with regular browsing.
- See [`PRIVACY.md`](PRIVACY.md) for the full privacy policy.
- Review permissions in [`manifest.json`](manifest.json) before publishing or forking.

## Permissions

- `activeTab`: temporary access to capture the current tab after an explicit click or keyboard command
- `downloads`: save exported files
- `storage`: persist settings and local history, and hold short-lived local-only capture coordination
- `scripting`: inject the bundled capture helper only when page inspection or region selection is needed
- `unlimitedStorage`: reduce storage pressure for large captures and local history
- Optional `offscreen` and `tabCapture`: record only the user-selected active tab, or a selected area of it, after an in-product disclosure and runtime permission prompt. Recorder and media resources are released when recording ends; the media-free offscreen document may remain ready for safe reuse until Chrome discards it

## Limitations

- Browser-controlled pages such as internal Chrome URLs and extension pages support visible-area capture only; full-page and region capture are blocked by Chromium APIs.
- Some highly dynamic sites, virtualized layouts, or cross-origin embeds may still need edge-case fixes.
- Full-page capture quality depends on what Chromium allows content scripts and capture APIs to access.

## Open Source

- License: [`MIT`](LICENSE)
- Contributing guide: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Security policy: [`SECURITY.md`](SECURITY.md)
- Privacy policy: [`PRIVACY.md`](PRIVACY.md)
- Code of conduct: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Support guide: [`SUPPORT.md`](SUPPORT.md)
- Changelog: [`CHANGELOG.md`](CHANGELOG.md)
- Publishing guide: [`PUBLISHING.md`](PUBLISHING.md)
- Third-party notices: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)

## Roadmap Ideas

- More robust publish automation for Chrome Web Store packaging
- Broader end-to-end coverage for full-page and region capture flows
- Better handling for restricted pages and unsupported surfaces
- Additional export presets and collaboration-oriented editor tools

## License

Distributed under the MIT License. See [`LICENSE`](LICENSE).
