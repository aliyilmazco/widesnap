# Publishing

WideSnap is packaged as a Chrome extension, not published to npm. `package.json` remains `private: true` to prevent accidental npm publication.

Do not create or push a release tag until the owner explicitly approves it. A pushed `vX.Y.Z` tag triggers `.github/workflows/release.yml`.

## Release Toolchain

Use the exact versions committed to the repository:

- Node.js `24.18.0` from `.nvmrc`
- npm `11.11.1` from `package.json`

Verify them before installing or packaging:

```bash
npm run toolchain:check
```

CI installs the same npm version explicitly and reads Node.js from `.nvmrc`.

## Pre-Tag Checklist

1. Update `CHANGELOG.md`, all six `README*.md` files, `PRIVACY.md`, and both store-listing documents for user-visible changes.
2. Move release notes out of `[Unreleased]` into the exact version being tagged and use the intended release date.
3. Confirm `package.json`, the package-lock root, and `manifest.json` use the same version:

```bash
npm run metadata:check
```

4. Install the committed dependency graph and run the full release gate:

```bash
npm ci --ignore-scripts
npx playwright install chromium
npm run release:check
```

The gate verifies the exact toolchain, release metadata, workflow security, release-tooling tests, third-party notices, store assets, lint, tooling types, coverage, the production build, built-extension hardening, Playwright E2E, and the dependency audit.

5. Load `dist` from `chrome://extensions` with Developer mode enabled. After every rebuild, click **Reload** on the unpacked WideSnap card before testing so Chrome cannot mix a stale service worker with the new `dist` files. Record the branded-Chrome smoke-test evidence below.
6. Package locally only when a manual artifact is needed:

```bash
npm run package:extension -- --output widesnap-manual.zip
zipinfo -1 widesnap-manual.zip
shasum -a 256 -c widesnap-manual.zip.sha256
```

The packaging script copies `dist` into an isolated staging directory, normalizes timestamps, sorts paths, writes an uncompressed ZIP without extra metadata, and emits a SHA-256 file. It refuses to overwrite an existing artifact.

## Artifact Contract

The final ZIP must:

- place `manifest.json` at the archive root
- require Chrome 130 or later
- include `_locales`, icons, HTML, JavaScript, CSS, and required image assets
- include `src/editor/index.html`, `src/offscreen/index.html`, `src/video-result/index.html`, and `src/video-editor/index.html`
- include `licenses/LICENSE.txt` and `licenses/THIRD_PARTY_LICENSES.txt`
- omit dotfiles, source maps, `node_modules`, package metadata, and uncompiled source
- use Manifest V3
- set `incognito` to `not_allowed`
- contain exactly these required permissions: `activeTab`, `downloads`, `storage`, `scripting`, `unlimitedStorage`
- contain exactly these optional permissions: `offscreen`, `tabCapture`
- omit persistent manifest keys: `content_scripts`, `host_permissions`, `optional_host_permissions`
- omit `options_page`; the screenshot editor is an internal capture destination, not a Chrome Options surface
- use `use_dynamic_url: true` for generated web-accessible resources

`scripts/check-built-extension.mjs` and `scripts/smoke-built-extension.mjs` enforce this contract.

## GitHub Release Workflow

The release workflow uses two trust boundaries:

1. `validate-and-package` has read-only repository permission. Checkout credentials are not persisted. It installs the pinned toolchain, runs the full release gate, creates the deterministic ZIP/checksum pair, and uploads them as a workflow artifact.
2. `publish-release` runs only for a strict tag flow after validation. It has `contents: write`, does not check out the repository or execute project/dependency code, downloads the validated artifact, verifies its SHA-256 checksum with the runner's system utility, and creates the GitHub Release.

Manual workflow dispatch validates and packages but does not publish a GitHub Release. Every external GitHub Action is pinned to a verified full commit SHA.

On tag runs, `scripts/check-release-metadata.mjs` rejects:

- tags outside strict `vX.Y.Z`
- a tag that differs from `v${package.json.version}`
- version disagreement between package, lockfile, and manifest
- a missing dated changelog heading
- release notes still left under `[Unreleased]`

## Branded Chrome Manual Smoke Test

Automated capture E2E injects temporary host permission into a disposable extension copy because automation cannot receive a real production `activeTab` grant from the Chrome toolbar or commands. It does not prove the production toolbar/command grant or the keyboard-only region shortcut, so both remain required manual checks in branded Chrome.

| Check | Required evidence |
| --- | --- |
| Full-page capture | Popup action captures a regular `https://` page and opens the stitched image in the editor. |
| Visible-area capture | Popup action captures only the current viewport and opens the editor. |
| Region capture | `Ctrl+Shift+E` / `Cmd+Shift+E` shows the selector. Verify pointer selection and the focused keyboard path: arrows move the cursor, Space/Enter anchors, arrows resize, Enter confirms, Shift accelerates, and Esc cancels. The capture opens in the editor, and region capture remains keyboard-shortcut-only. |
| Capture shortcuts | Full-page, visible-area, and region shortcuts invoke the expected flows or show Chrome's shortcut-conflict behavior. |
| Editor tools | Freehand, arrow, rectangle, ellipse, blur, highlight, text, number label, measure, and crop can be applied. |
| Export | PNG, JPG, WebP, and PDF downloads complete. |
| History | A recent capture can be reopened and deleted. |
| Video permission | Starting either video source shows the local-processing disclosure; denying optional `tabCapture`/`offscreen` permissions fails cleanly and granting them starts only the requested flow. |
| Video startup cancellation | While active-tab or selected-area video is still starting, popup Cancel or the active-session Stop control cancels only that exact request promptly, releases screenshot/video ownership, and opens no result. Repeat while permission, offscreen creation, stream-ID acquisition, and recorder cleanup are delayed. |
| Video sources and controls | Active-tab and popup-started fixed selected-area recordings work at 480p, 720p, and 1080p; optional tab audio remains audible locally, and live `REC`, pause/resume, Stop, finalizing, and shortcuts reflect the actual state. Screenshot region capture remains keyboard-shortcut-only. |
| Video result and trim | A completed WebM opens and plays, gets a best-effort thumbnail in the popup, can be reopened, downloads directly, produces a separate locally rendered trimmed or muted derivative, and exports selections up to 15 seconds as a local animated GIF without replacing the original. |
| Video retention and cleanup | A confirmed direct download offers delete-or-keep; interrupted or unverified downloads retain the original, explicit deletion requires confirmation, the 15-minute cutoff stops recording, and data older than 24 hours is removed on the documented next cleanup trigger. |
| Restricted page | `chrome://extensions` follows the supported visible-area or graceful unsupported-page path without hidden page access. |
| Incognito | Chrome does not allow WideSnap to be enabled for Incognito. |

## Chrome Web Store Dashboard

The owner must complete these external checks:

- verified publisher email and 2-Step Verification
- public privacy-policy URL pointing to `PRIVACY.md`
- website content, optional tab audio, and page URL/title disclosures because captures, video, and history can contain them
- Limited Use certification matching the public policy
- single-purpose statement matching `docs/store-listing.md`
- No Remote Code answer
- permission justifications matching the generated manifest
- visibility, region, and immediate/deferred publication choices
- reviewer instructions and final store-media upload

### Single Purpose

```text
WideSnap captures screenshots plus user-started active-tab or selected-area WebM videos locally, opens screenshots in a local annotation editor, and exports user-requested files.
```

### Permission Justifications

```text
activeTab: WideSnap temporarily accesses the active tab only after the user starts a screenshot from the popup or a keyboard shortcut, or starts a video capture from the popup. This temporary access also supplies the active page title and URL used in local capture history.

downloads: WideSnap saves user-requested PNG, JPG, WebP, PDF, original WebM, and trimmed WebM exports.

storage: WideSnap stores recent capture history, screenshot images, editor drafts, capture handoff data, preferences, and editor tool settings in Chrome extension storage. Screenshot/video coordination and short-lived feedback use generation-ordered local-only journals in chrome.storage.session and are never synced. Screenshot and selected-area coordination older than five minutes is stale; video coordination becomes inactive when recording finishes, fails, or is cancelled. Retired, consumed, superseded, or 10-minute-expired payload snapshots and superseded terminal events are compacted on a bounded best-effort basis, while only the newest small frontiers and still-required exact-owner markers remain until Chrome clears session storage. The legacy local captureFeedback value is migration-only and removed after a durable frontier. A separate local IndexedDB sequence allocator retains only its internal auto-increment generator metadata to order screenshot, video, selected-area, and feedback journal owners across service-worker contexts and restarts; all temporary allocation rows are deleted in the same transaction, and it contains no capture, page, media, or session content.

scripting: WideSnap injects its bundled capture helper only when a user-started capture needs page inspection or region selection. It does not register persistent content scripts for normal browsing.

unlimitedStorage: WideSnap reduces quota failures for large local screenshot-history entries, editor handoff images, IndexedDB video chunks, and completed local WebM results.

tabCapture (optional): WideSnap captures the visible media stream of the active tab only after the user starts video recording and approves the runtime permission.

offscreen (optional): WideSnap loads its bundled local MV3 MediaRecorder document only after a user initiates video recording. It releases every recorder, media stream, audio, and canvas resource when recording ends; the media-free document may remain available for safe reuse until Chrome or the extension lifecycle discards it.
```

### Incognito

```text
WideSnap sets incognito to not_allowed. Chrome does not allow the extension to run in Incognito windows, preventing captures, page titles, URLs, history, and drafts from entering storage shared with regular browsing.
```

### Remote Code

```text
No. WideSnap does not execute remotely hosted code. The packaged extension runs only its bundled JavaScript, CSS, HTML, and image assets.
```

### Data Use and Limited Use

```text
WideSnap processes webpage screenshots, active-tab or selected-area video, and optional tab audio only after the user explicitly starts the relevant capture. Screenshot images, page titles/URLs used for local history, editor drafts, and capture handoff data are stored in Chrome local extension storage. Video chunks, completed original WebM preview results, and the small local index with an optional generated JPEG thumbnail used to reopen retained results from the popup are stored in local extension IndexedDB. They become eligible for cleanup after 24 hours and are removed on the next service-worker startup or result access; a future-dated result caused by wall-clock rollback is retained rather than deleted. After Chrome confirms a direct original-video download completed, WideSnap asks whether to delete the local result immediately or keep it until that cleanup; interrupted or unverified downloads retain it. A trimmed derivative or animated GIF is rendered and downloaded locally without replacing or deleting its original result. Capture-only recovery drafts without a history entry become eligible for cleanup once older than 24 hours and are removed by the next service-worker startup maintenance. Screenshot/video coordination and short-lived feedback use generation-ordered local-only journals in chrome.storage.session and are never synced. Retired payload snapshots and superseded terminal events are compacted on a bounded best-effort basis; only the newest small frontiers and still-required exact-owner markers remain until Chrome clears session storage so delayed writes cannot revive retired work. The legacy local captureFeedback value is migration-only and removed after a durable frontier. A separate local IndexedDB sequence allocator retains only its internal auto-increment generator metadata to order screenshot, video, selected-area, and feedback journal owners across service-worker contexts and restarts; all temporary allocation rows are deleted in the same transaction, and it contains no capture, page, media, or session content. Preferences and editor tool settings use Chrome sync extension storage and may sync through the user's Chrome profile when Chrome Sync is enabled.

WideSnap does not operate a backend service, does not sell or transfer user data, does not use data for advertising or creditworthiness, and does not use data for purposes unrelated to screenshot capture, active-tab or selected-area video recording, annotation, export, recent history, draft recovery, and settings. WideSnap sets incognito to not_allowed so it cannot capture from Incognito windows.

The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.
```

## Store Media

Store assets live in `docs/store-assets/`. The approved set contains:

- 128x128 store icon
- 440x280 small promo tile
- optional 1400x560 marquee tile
- `screenshot-1-editor-1280x800.png`: full-page capture opened in the editor
- `screenshot-2-annotate-1280x800.png`: annotation tools applied to a realistic capture
- `screenshot-3-export-1280x800.png`: complete export dialog with format, presentation, filename, and download controls
- `screenshot-4-video-editor-1280x800.png`: full-screen local WebM editor with real preview, non-destructive trim and playback controls, WebM/GIF export, original download, and delete controls

The global promo tiles are language-neutral except for the WideSnap brand name. Do not create per-locale promo variants; Chrome Web Store promo images are global rather than locale-specific.

Run:

```bash
npm run store:check
```

The check validates filenames, dimensions, PNG bit depth/transparency, and all six short-description limits. Regenerate screenshots only after a current build:

```bash
npm run build
npm run store:screenshots
npm run store:check
```

Visually inspect every PNG at 1280x800 and at the store's 640x400 downscale after regeneration. Store screenshots must show the real product experience. Screenshot 4 is the built full-screen video editor itself with no injected marketing frame, padding, or decorative store composition.
