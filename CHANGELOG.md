# Changelog

All notable changes to this project should be documented in this file.

The format is based on Keep a Changelog and this project follows Semantic Versioning when releases are tagged.

## [Unreleased]

### Changed

- Updated the test and build tooling to Vitest 5, jsdom 31, jest-dom 8, CRXJS 3, and current Chrome type definitions
- Redesigned the README with product images, moved its translations to `docs/i18n/`, and moved the developer notes to `docs/development.md` and `docs/architecture.md`

### Fixed

- Included the Feather icon license in the packaged extension

### Removed

- Removed unused editor styles, an unused illustration, and the unused Tailwind CSS build step

## [1.0.0] - 2026-09-03

### Added

- Added Spotlight / Focus Annotation Tool with adjustable dim mask opacity and rounded corner frame
- Added Magnifier / Loupe Tool with customizable 1.5x/2x/3x magnification factor and lens diameter
- Added Stamp & Sticker Annotation Tool with review icons (Check, Cross, Warning, Question, Star, Thumbs Up, Heart)
- Added Typography enhancements for Text annotations with font family selector (Sans, Serif, Monospace, Comic) and customizable text background fill
- Added native EyeDropper color sampling (`window.EyeDropper`) in the annotation color swatches palette
- Added adjustable Corner Radius (0–48px) for rectangle annotations in the inspector and quick settings dock
- Added Arrow Head direction styles (Single vs Double Arrow) and Line Styles (Solid vs Dashed) in the inspector
- Added Video Trim Loop Playback toggle with seamless range looping in the focused cinema player
- Added Animated GIF Export for trim selections up to 15 seconds in the video editor with client-side zero-dependency LZW and color quantization
- Added dual blur modes: Smooth Gaussian-like Blur and Pixelate / Mosaic Obscurity in the image editor
- Added custom HTML5 color picker (`<input type="color">`) in the annotation color swatches palette
- Added macOS window mockup titlebar controls (traffic light dots) in framed export presentation modes (`Studio` & `Spotlight`)
- Added one-click "Copy to Clipboard" action directly on recent capture cards in the popup
- Added best-effort 320×180 JPEG video thumbnail snapshots in the popup recent recordings list without making thumbnail generation part of WebM success
- Added `ALLOW_LOCAL_TOOLCHAIN=true` / `--allow-local` bypass flag for developer workflow flexibility while preserving strict checks in CI
- Added Architecture and Best Practices sections across all 6 localized README files detailing Manifest V3 concurrency with Web Locks, service worker lifecycle resilience, content script hardening, and smart stitching mechanics
- Active-tab WebM video recording with 480p/720p/1080p selection, optional tab audio, local result preview, popup controls, and pause/resume and stop shortcuts
- Selected-area WebM recording with a fixed viewport crop, plus a local non-destructive trim editor that can keep or mute tab audio and downloads a separate edited file
- On-demand `tabCapture` and `offscreen` permission flow with a local-processing disclosure, offscreen MediaRecorder lifecycle, IndexedDB chunk storage, and 24-hour video cleanup
- Grouped vertical editor tool palette with contextual quick styles, synced marker-size defaults, and a calmer canvas workspace
- Exact Node.js 24.18.0 and npm 11.11.1 release-toolchain validation
- Release metadata checks that keep package, lockfile, manifest, changelog, and tag versions aligned
- Workflow security checks for immutable action pins, disabled checkout credentials, and the release trust split
- Deterministic extension ZIP packaging with a SHA-256 checksum
- Generated project and third-party license files in the packaged extension
- Automated Chrome Web Store asset dimensions, transparency, filename-set, and short-description checks
- Browser E2E coverage for the production permission contract, destructive confirmations, modal focus, editor shortcuts, and undo
- Browser E2E coverage for live popup recording state, verified video downloads, retention choices, and confirmed local deletion
- Full-page screenshot capture with scroll-and-stitch algorithm
- Visible area capture mode
- Region selection capture with interactive overlay, triggered by its keyboard shortcut (Ctrl+Shift+E)
- Delayed capture with countdown options in the popup
- Built-in annotation editor with 11 tools: Select, Crop, Freehand, Arrow, Rectangle, Ellipse, Text, Highlight, Blur, Number Label, Measure
- Export to PNG, JPG, WebP, and PDF formats
- Four export presentation presets: Raw, Studio, Paper, Spotlight
- Undo/redo with 50-command history
- Layer management with visibility, lock, and reordering
- Annotation layer rotation via the layer inspector
- Multi-layer selection with batch operations
- Keyboard shortcuts for all major actions
- Capture history with thumbnail previews (up to 20 items)
- Draft auto-save for in-progress edits
- Smart scroll target detection for inner-scroll pages
- Fixed/sticky element hiding during full-page capture
- Device pixel ratio handling for high-DPI displays
- Dark and light theme support
- User settings persistence via Chrome sync storage
- Content Security Policy compliant (Manifest V3)
- Copy to clipboard support
- Finalized WideSnap branding across product metadata, documentation, and release assets
- Initial open source documentation, community health files, templates, and CI setup
- Repository privacy policy and expanded manual release smoke-test coverage
- Chrome Web Store listing copy, permission justifications, data-use copy, and reviewer test instructions
- Release artifact hardening checks for generated extension bundles

### Changed

- Updated dependencies, including DOMPurify 3.5.2 (bundled through jsPDF) and the Vite build toolchain, to clear every open `npm audit` advisory
- Refined the popup, screenshot editor, export flow, video surfaces, and in-page capture overlays with a consistent Product Craft visual system, clearer operational states, and stronger keyboard/accessibility feedback.
- Refined the image and video editors into calmer, canvas/player-first workspaces with compact contextual controls, flatter dialogs and status surfaces, a 264px annotation palette, and a streamlined live-preview export flow without redundant metadata
- Redesigned the local video editor as a full-viewport, player-first workspace with trim, playhead stepping, loop, speed, audio/volume, reset, render progress and cancellation, edited WebM/GIF export, and original download/deletion controls
- Opened completed recordings directly in the video editor and changed retained-video popup links to reopen that editor instead of the intermediate result page
- Replaced the popup video option panel with compact `Record Video` and `Record Selected Area` actions, and moved video quality and tab-audio preferences into Settings
- Made the browser color scheme the default for popup, image editor, and video editor until the user explicitly selects light or dark, then persist that selection
- Added an explicit theme-choice marker: legacy light remains explicit, while ambiguous unmarked legacy dark settings migrate back to the browser color scheme
- Made the focused-capture information dismissible and permanently hidden after dismissal, and aligned the compact visible-area icon and title
- Made video recording lifecycle explicit with a preparing-to-recording transition, a persistent `REC` action badge, selected-area guidance, and a prominent popup finish control.
- Upgraded local video IndexedDB storage to v3 with timestamp indexes so 24-hour cleanup scans metadata keys instead of materializing retained WebM blobs
- Split release validation and publishing into read-only packaging and tag-only write jobs with immutable GitHub Action pins
- Expanded the Chrome Web Store screenshot set to four full-size product screenshots, including the full-bleed local video-result experience, and made clipped export and video-result controls a generation failure
- Made selection handles shrink at wide zoom levels while preserving a larger drag target
- Updated vulnerable PostCSS, DOMPurify, brace-expansion, nanoid, and undici resolution requirements
- Required Chrome 130 or later so production can use the bounded-key `chrome.storage.local.getKeys()` API without loading the full screenshot store into memory
- Bounded local history by item count and encoded byte size, and added service-worker startup cleanup for expired capture handoffs, capture-only recovery drafts older than 24 hours, and orphaned history storage
- Updated release tooling dependencies and transitive overrides so `npm audit --audit-level=moderate` passes cleanly
- Updated the CRXJS Vite/Rolldown config migration for the current CRXJS package layout
- Split oversized editor, canvas, export, and service-worker modules into focused hooks and helpers (`useLayerCommands`, `useCanvasCrop`, `useCanvasDrawing`, `useCanvasMarquee`, `useCanvasNodeInteractions`, `exportStageCapture`, `exportPresentation`, `exportDownload`, `fullPageCapture`)
- Centralized the editor accent color and restore-failed empty state into shared constants

### Fixed

- Reported interrupted or unverified screenshot downloads without closing the export dialog, required acknowledged full-page preparation before stitching, normalized invalid synced preferences, rejected corrupt retained videos and empty edited WebM output, and surfaced video decode failures instead of leaving disabled controls.
- Localized restricted-page, screenshot fallback, and video recovery feedback across all six locales, and removed the misleading Chrome Options entry while retaining the screenshot editor as an internal extension page
- Hardened blur privacy and export accuracy by aligning reverse, rotated, and out-of-bounds selections, backing smooth filters with opaque pixelated obscurity, failing closed on canvas allocation errors, and excluding dashed editor boundaries from exported output
- Kept the Quick Settings dock persistently visible while its tool rail scrolls independently, including compact and low-height editor layouts
- Applied the saved or system light/dark theme to retained video-result pages and exposed preference save/retry feedback there
- Improved editor heading landmarks, decorative image dimensions, muted-text contrast, reduced-motion coverage, and modal background isolation
- Kept the 264px desktop annotation palette, quick colors, eyedropper, and contextual style options contained inside the Quick Settings dock, with theme-readable active option text
- Capped visible selection-handle and outline growth below 40% zoom while preserving a 10px drag target
- Bounded animated GIF export to 10 FPS, 150 frames, 15 seconds, and 720px width, and excluded the trim endpoint so exact ranges do not gain a duplicate frame
- Announced pending and failed popup clipboard actions instead of silently ignoring unavailable clipboard writes
- Exposed loop and playback-speed selection state to assistive technologies
- Kept the local video-result preview and all actions visible without page scrolling on 1280×800 desktop viewports
- Preserved complete scroll-responsive fixed and sticky navigation bars in full-page captures started below the top of a page
- Made full-page capture follow scroll ranges that grow during lazy loading and reject incomplete scrollable captures instead of opening a misleading visible-area image
- Pinned capture attempts to their original tab, window, and document, validated region geometry against the selector viewport, and serialized concurrent work across service-worker restarts
- Persisted screenshot, video, selected-area, and short-lived feedback coordination as generation-ordered immutable journals in `chrome.storage.session`; bounded compaction removes retired payload snapshots and superseded terminal events while only the newest frontier and still-required exact-owner markers remain for the browser session so delayed writes cannot revive stale work
- Added capture watchdog restoration, complete-scroll coverage checks, and memory/canvas budgets for safe full-page capture
- Made region selection single-consumer and rejected stale, duplicate, cross-document, or out-of-bounds results before cropping
- Made editor drafts, settings, export previews/downloads, and history mutations resilient to overlapping asynchronous writes
- Restored reliable consecutive pointer drawing by keeping native pointer capture on Konva's event-owning content element
- Added keyboard focus traps, focus restoration, destructive-action confirmation, deletion announcements, and reduced-motion handling
- Kept original video results until Chrome confirms a direct download completed, then offered an explicit choice to delete the local copy or retain it until post-24-hour cleanup
- Reconciled live video session state with the offscreen recorder after service-worker startup, preserved the session when a bounded state probe cannot be verified, and reused a fully disposed idle offscreen document so an uncancellable late close cannot terminate a replacement recording
- Kept popup recording controls synchronized with session-storage changes while the popup remains open
- Cleared terminal recording ownership after verifying the durable local result, made automatic result-tab opening best-effort so a stalled browser request cannot block later captures, and kept every result recoverable from the popup
- Resolved indefinite MediaRecorder WebM duration metadata before initializing or rendering trims so real recordings no longer leave the video editor disabled
- Kept the Stop control available while video recording is starting so a pending start can be cancelled immediately, and prevented stale startup events from replacing a newer session
- Bound popup video controls and asynchronous badge updates to their recording identity, waited for real offscreen control acknowledgements, and serialized replacement sessions with terminal cleanup
- Retained a finalized local WebM when its terminal service-worker notification fails, and made startup timeout versus user cancellation follow the first abort reason deterministically
- Kept recorded media intact and recorder controls progressing when pause, resume, stop, or terminal status notifications fail or stall; rejected empty finalizations and verified the saved result before clearing terminal session ownership
- Bound the complete video bootstrap and abort-cleanup paths, released shared capture ownership before slow Chrome API work, and made popup Cancel stop only its exact pending request
- Accepted only trusted pointer/touch region input and added a focused keyboard selection path with movement, anchoring, resizing, confirmation, and cancellation
- Unified screenshot-error and video badge ownership so delayed action API writes cannot overwrite a newer state, and carried rounded video-editor tenths into the next second
- Preserved exact start ownership across late cancellation/status commits, bounded control acknowledgements, and serialized overlapping pause/resume/stop commands
- Journaled video and selected-area session transitions by owner and revision so timed-out storage writes cannot overwrite or delete a replacement session
- Moved focus into the popup video disclosure, added Escape cancellation, and restored focus to its opener
- Keyboard shortcut descriptions in the manifest and the region selector accessibility label are now localized
- Removed the unused `back` locale key and added a test guard against unused locale keys
- Full-page capture handles smooth-scrolling documents and inner scroll containers reliably
- The region selection overlay no longer appears in the captured image
- Region capture's default shortcut moved from Ctrl+Shift+R to Ctrl+Shift+E because Chrome refuses to bind Ctrl+Shift+R (browser hard-reload)

### Security

- Removed the redundant `tabs` permission; explicit popup actions and keyboard shortcuts use temporary `activeTab` access
- Disabled Incognito operation so captures and page metadata cannot enter Chrome storage shared with regular browsing
- Required exact built-manifest permission and Incognito contracts before packaging
- Parsed CI and release workflows structurally and exact-allowlisted their roots, jobs, nested steps, artifact paths, commands, shells, and working directories
- Validated PNG chunk boundaries, CRCs, compressed image data, and terminal structure before accepting Chrome Web Store assets

### Removed

- Dropped the unused `autoprefixer` dev dependency (Tailwind CSS v4 handles vendor prefixing)
