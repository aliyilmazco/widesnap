# Chrome Web Store Listing

This file keeps the public listing text and review notes in one place. Update it before every Chrome Web Store submission when permissions, storage behavior, screenshots, or user-facing features change.

Official references:

- Publish flow: https://developer.chrome.com/docs/webstore/publish/
- Store listing fields: https://developer.chrome.com/docs/webstore/cws-dashboard-listing/
- Privacy fields: https://developer.chrome.com/docs/webstore/cws-dashboard-privacy/
- Image requirements: https://developer.chrome.com/docs/webstore/images/
- Program policies: https://developer.chrome.com/docs/webstore/program-policies/

## Listing Metadata

- Name: WideSnap
- Category: Productivity
- Languages: English, Türkçe, Español, Deutsch, Français, Português (Brasil)
- Short description: Capture screenshots, selected-area and active-tab WebM videos locally; annotate images and export PNG, JPG, WebP, or PDF.
- Localized listing copy for the five non-English locales lives in `store-listing-localized.md`.

## Single Purpose

WideSnap captures screenshots plus user-started active-tab or selected-area WebM videos locally, opens screenshots in a local annotation editor, and exports user-requested files.

## Detailed Description

WideSnap is an open source screenshot extension for Chrome. It helps you capture full pages, the visible viewport, or a selected region, then annotate the capture without sending it to a hosted service.

WideSnap requires Chrome 130 or later.

Restricted-page, screenshot fallback, and video recovery guidance is localized in all 6 supported interface languages.

Use WideSnap to:

- capture full-page screenshots with scroll-and-stitch behavior
- preserve complete scroll-responsive fixed and sticky navigation bars in full-page captures
- capture the visible area from the popup or open region capture with its keyboard shortcut, then define the rectangle with a pointer or the keyboard
- start delayed captures with a countdown timer
- record the active tab or a fixed selected viewport area as 480p, 720p, or 1080p WebM from two compact popup actions, with quality and tab audio in Settings and live `REC` controls; stopping opens the result directly in a full-screen local editor with trim, stepping, loop, speed, audio, volume, reset, original download/delete, edited WebM and up-to-15-second GIF export, recent thumbnails, and browser-aware light/dark themes across video editing and retained-result pages
- annotate with spotlight focus, magnifier loupe, stamps, freehand draw, arrows, rectangles, ellipses, text with background styles, highlight, numbered labels, measure, crop, and Smooth Blur or Pixelate modes that stay aligned when drawn in any direction or rotated, with an opaque obscuring backing for Smooth Blur and editor-only boundaries that never enter exports
- Canvas-first editor with a grouped 264px desktop tool palette, overflow-safe Quick Settings, and a consistent Product Craft interface across popup, screenshot, and video surfaces
- resize and rotate annotations with selection handles and outlines that shrink with the canvas below 40% zoom while keeping a 10px drag target
- export PNG, JPG, WebP, or PDF files
- rely on fail-closed capture and export safeguards: full-page preparation is acknowledged before stitching, interrupted or unverified downloads are reported, invalid synced settings fall back safely, and corrupt retained videos are rejected
- reopen recent captures from local history
- recover editor drafts for captures you were still annotating

WideSnap is local-first. Screenshot history, full image data, editor drafts, and capture handoff data are stored in Chrome local extension storage. Screenshot/video coordination and short-lived feedback use generation-ordered local-only journals in `chrome.storage.session` and are never synced. Retired, superseded, consumed, or 10-minute-expired payload snapshots and superseded terminal events are compacted on a bounded best-effort basis; only the newest small frontiers and still-required exact-owner markers remain until Chrome clears session storage so delayed writes cannot revive retired work. The legacy local `captureFeedback` value is migration-only and removed after a durable frontier. User-started video chunks, completed original WebM preview results, and a small local index with an optional generated JPEG thumbnail for reopening retained results from the popup are stored only in local extension IndexedDB. They become eligible for cleanup after 24 hours and are removed on the next service-worker startup or result access; a future-dated result caused by wall-clock rollback is retained rather than deleted. After Chrome confirms a direct download completed, WideSnap asks whether to delete the local original immediately or keep it until that cleanup; interrupted or unverified downloads retain it. A locally rendered trimmed derivative or animated GIF downloads separately and also keeps the original result available. Capture-only recovery drafts without a history entry become eligible for cleanup once older than 24 hours and are removed by the next service-worker startup maintenance. A separate local IndexedDB sequence allocator retains only its internal auto-increment generator metadata to order screenshot, video, selected-area, and feedback journal owners across service-worker contexts and restarts; all temporary allocation rows are deleted in the same transaction, and it contains no capture, page, media, or session content. Preferences and editor tool settings use Chrome sync extension storage and may sync through the user's Chrome profile when Chrome Sync is enabled. WideSnap does not operate a backend service and does not upload captures or videos to a WideSnap server. WideSnap cannot be enabled in Incognito mode.

## Privacy Disclosure

Suggested dashboard data-use statement:

```text
WideSnap processes webpage screenshots, active-tab or selected-area video, and optional tab audio only after the user explicitly starts the relevant capture. Screenshot images, page titles/URLs used for local history, editor drafts, and capture handoff data are stored in Chrome local extension storage. Video chunks, completed original WebM preview results, and the small local index with an optional generated JPEG thumbnail used to reopen retained results from the popup are stored in local extension IndexedDB. They become eligible for cleanup after 24 hours and are removed on the next service-worker startup or result access; a future-dated result caused by wall-clock rollback is retained rather than deleted. After Chrome confirms a direct original-video download completed, WideSnap asks whether to delete the local result immediately or keep it until that cleanup; interrupted or unverified downloads retain it. A trimmed derivative or animated GIF is rendered and downloaded locally without replacing or deleting its original result. Capture-only recovery drafts without a history entry become eligible for cleanup once older than 24 hours and are removed by the next service-worker startup maintenance. Screenshot/video coordination and short-lived feedback use generation-ordered local-only journals in chrome.storage.session and are never synced. Retired payload snapshots and superseded terminal events are compacted on a bounded best-effort basis; only the newest small frontiers and still-required exact-owner markers remain until Chrome clears session storage so delayed writes cannot revive retired work. The legacy local captureFeedback value is migration-only and removed after a durable frontier. A separate local IndexedDB sequence allocator retains only its internal auto-increment generator metadata to order screenshot, video, selected-area, and feedback journal owners across service-worker contexts and restarts; all temporary allocation rows are deleted in the same transaction, and it contains no capture, page, media, or session content. Preferences and editor tool settings use Chrome sync extension storage and may sync through the user's Chrome profile when Chrome Sync is enabled.

WideSnap does not operate a backend service, does not sell or transfer user data, does not use data for advertising or creditworthiness, and does not use data for purposes unrelated to screenshot capture, active-tab or selected-area video recording, annotation, export, recent history, draft recovery, and settings. WideSnap sets incognito to not_allowed so it cannot capture from Incognito windows.

The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.
```

If the dashboard asks for collected data categories, disclose website content because screenshots can include webpage content. Disclose any page title or page URL category shown by the dashboard because recent history stores capture metadata locally.
Keep the dashboard privacy answers aligned with the Chrome Web Store data-use section in `PRIVACY.md`, including the statement that WideSnap does not sell, transfer, or use extension data for advertising, creditworthiness, or unrelated purposes.

## Submission Checklist

Before submitting the Chrome Web Store privacy and data-use forms, make the dashboard answers match the built extension and the repository privacy policy:

- Data categories: disclose website content and optional tab audio because user-initiated screenshots and video can include webpage content and tab audio.
- Metadata categories: disclose page title and page URL if the dashboard presents equivalent categories, because recent history stores capture metadata locally.
- Storage behavior: screenshot images, history, editor drafts, and capture handoff data stay in Chrome local extension storage; temporary video chunks, WebM preview results, and the local popup-reopen index with an optional generated JPEG thumbnail stay in local extension IndexedDB, become eligible for cleanup after 24 hours, and are removed on the next service-worker startup or result access.
- Session behavior: screenshot/video coordination and short-lived feedback stay in generation-ordered local-only `chrome.storage.session` journals and are never synced. Screenshot and selected-area entries older than five minutes are stale. Retired payload snapshots and superseded terminal events are compacted; only the newest frontiers and still-required exact-owner markers remain until Chrome clears session storage.
- Session ordering: the separate local IndexedDB allocator retains only internal auto-increment generator metadata; its temporary allocation rows are deleted in the same transaction, and it contains no capture, page, media, or session content.
- Cleanup behavior: capture-only recovery drafts and unfinished/completed video data become eligible for cleanup after 24 hours; explicit deletion removes an original video immediately. A confirmed direct download presents a delete-or-keep choice, while interrupted/unverified downloads and trimmed-derivative downloads retain the original.
- Sync behavior: preferences and editor tool settings use Chrome sync extension storage and may sync through the user's Chrome profile when Chrome Sync is enabled.
- Backend/service behavior: WideSnap does not operate a hosted backend service for extension usage.
- Data-use purposes: limit the stated purposes to screenshot capture, active-tab or selected-area video recording, annotation, export, recent history, draft recovery, and settings.
- Limited Use / user-data policy: certify only if the dashboard answers match the affirmative statement in `PRIVACY.md` and the packaged extension still has no backend upload path or unrelated data use.
- Incognito: disclose that the packaged extension sets `incognito` to `not_allowed`.
- Remote code: answer that the packaged extension does not execute remotely hosted code.
- Permissions: copy the justifications below only after checking that they still match `dist/manifest.json`.

## Remote Code Disclosure

```text
No. WideSnap does not execute remotely hosted code. The packaged extension runs its bundled JavaScript, CSS, HTML, and image assets only.
```

## Permission Justifications

- `activeTab`: temporary access to the active tab only after the user starts a screenshot from the popup or keyboard shortcut, or starts a video capture from the popup.
- `downloads`: save user-requested PNG, JPG, WebP, PDF, original WebM, and trimmed WebM exports.
- `storage`: store recent capture history, full screenshot images, editor drafts, capture handoff data, preferences, and editor tool settings; also hold local-only screenshot/video coordination that is never synced.
- `scripting`: inject the bundled capture helper only when a capture or region-selection flow needs page inspection.
- `unlimitedStorage`: reduce quota failures for large local screenshot history entries, editor handoff images, IndexedDB video chunks, and completed local WebM results.
- Optional `tabCapture`: captures the visible media stream of the active tab only after the user starts video recording and approves the runtime permission.
- Optional `offscreen`: loads the local MV3 MediaRecorder document after a user initiates video recording, releases all recorder/media resources when recording ends, and may reuse the media-free document until Chrome or the extension lifecycle discards it.

## Test Instructions for Reviewers

```text
1. Install the submitted build.
2. Open a regular https:// page.
3. Use the extension popup to run Full Page Capture and Visible Area Capture.
4. Run Region Capture with its keyboard shortcut (Ctrl+Shift+E / Cmd+Shift+E; manageable under chrome://extensions/shortcuts). Verify pointer selection and the focused keyboard path: arrows move the cursor, Space/Enter anchors, arrows resize, Enter confirms, Shift accelerates, and Esc cancels.
5. Confirm the editor opens with the capture.
6. Add an arrow, text, blur, highlight, rectangle, and crop.
7. Export PNG, JPG, WebP, and PDF files.
8. Reopen a recent capture from the popup history.
9. Choose video quality and tab audio in Settings. Return to the main popup, start either Record Video or Record Selected Area, review the in-product local-processing disclosure, and grant the optional permission.
10. While either video source is starting, confirm popup Cancel or the active-session Stop control promptly cancels only that request during permission, offscreen, stream-ID, and recorder-cleanup delays. For selected area, draw a viewport area; pause/resume and stop from the popup or keyboard shortcut, then confirm the full-screen video editor opens, plays, and trims to a separate derivative. Close the editor tab and confirm the retained recording can be reopened from the popup.
11. Download the original video, confirm the delete-or-keep choice appears only after Chrome reports completion, keep it, then use the editor confirmation dialog to delete it locally.
12. Open chrome://extensions and confirm unsupported restricted pages fail gracefully instead of capturing hidden content.
13. Confirm Chrome does not allow WideSnap to be enabled for Incognito.
```

No reviewer account or external service credentials are required.

## Screenshot and Promo Asset Checklist

Prepared store media candidates live in `docs/store-assets/`. Review them visually before upload and regenerate or replace them if the product UI or brand direction changes.

- Store icon: `docs/store-assets/store-icon-128x128.png`
- Small promo tile: `docs/store-assets/small-promo-440x280.png`
- Marquee promo tile: `docs/store-assets/marquee-promo-1400x560.png`
- Screenshots: `docs/store-assets/screenshots/` holds four generated 1280x800 product screenshots (`npm run build && npm run store:screenshots` regenerates them from the current build).
- Promo video: optional unless the dashboard requires it for the selected listing flow.

Current screenshot set:

- `screenshot-1-editor-1280x800.png`: full-page capture opened in the editor
- `screenshot-2-annotate-1280x800.png`: annotation tools applied to a realistic capture
- `screenshot-3-export-1280x800.png`: complete export dialog with format, presentation, filename, and download controls
- `screenshot-4-video-editor-1280x800.png`: full-screen local WebM editor with real preview, non-destructive trim and playback controls, WebM/GIF export, original download, and delete controls

## Manual QA Before Upload

- Run `npm run release:check` (includes `npm run smoke:build`)
- Run `npm run store:check`
- Inspect `dist/manifest.json`
- Load `dist` unpacked from `chrome://extensions`
- Smoke test the reviewer instructions above in branded Chrome 130 or later
- Confirm production `activeTab` capture from the toolbar/commands and the keyboard-only region shortcut; capture E2E injects temporary host permission into a disposable fixture and does not prove these grants
- Confirm the optional video permission prompt, active-tab and fixed selected-area sources, optional audio playback, WebM output, trim download, confirmed-download retention choice, 15-minute limit, and 24-hour cleanup in branded Chrome
