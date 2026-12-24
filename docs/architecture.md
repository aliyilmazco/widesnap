# Architecture

This document describes the internal architecture and message flow of the WideSnap extension.

## Component Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                         Chrome Extension                             │
│                                                                      │
│  Popup / Commands ──> Service Worker <──> Content Script             │
│                              │                    │                  │
│                              │                    └──> Screenshot     │
│                              │                         Editor         │
│                              │                                       │
│                              └──> Offscreen MediaRecorder             │
│                                          │                           │
│                                          └──> IndexedDB v3           │
│                                                  │                   │
│                       ┌──────────────────────────┼──────────────┐    │
│                       v                          v              v    │
│                Popup recent videos ───────────────> Video Editor      │
│                                                                      │
│  Shared utilities: types · messages · storage · history · video      │
└──────────────────────────────────────────────────────────────────────┘
```

## Design Principles

- **Manifest V3 Concurrency with Web Locks:** Uses the Web Locks API (`navigator.locks`) with an in-memory queue fallback in [`src/shared/storageLock.ts`](../src/shared/storageLock.ts) to eliminate race conditions between the service worker, popup, and canvas editor.
- **Service Worker Lifecycle Resilience:** Background capture coordination maintains durable session journals and sequence allocation, enabling clean state rehydration if Chromium terminates idle background workers.
- **Content Script Hardening:** Region selection and keyboard shortcuts filter untrusted DOM events via `isTrusted` checks, preventing malicious page scripts from spoofing user actions.
- **Smart Stitching & Fixed-Element Handling:** Full-page capture detects inner scroll containers (`overflow: auto/scroll`) alongside document scrolling, temporarily hiding sticky/fixed elements to avoid duplication before restoring them seamlessly.
- **Media Isolation via Offscreen Documents:** Tab recording and audio processing operate strictly within an isolated MV3 offscreen document lifecycle, ensuring main-thread stability and proper resource cleanup.
- **Automatic Storage Garbage Collection:** Ephemeral capture sessions, stale history drafts, and temporary video buffers older than 24 hours are automatically purged during service worker maintenance.

## Capture Flow

### 1. Trigger

A capture starts from one of two sources:

- **Popup button** — starts full-page or visible-area capture by sending `START_CAPTURE`
- **Keyboard shortcut** — `chrome.commands.onCommand` starts full-page, visible-area, or region capture

Region capture is keyboard-shortcut-only. The popup intentionally has no region-selection button. Once opened, the focused overlay accepts trusted pointer/touch input or a keyboard path: arrows position the cursor, Space/Enter anchors, arrows resize, Enter confirms, Shift accelerates movement, and Escape cancels. Page-script-generated synthetic input is ignored.

### 2. Service Worker Orchestration

```
runCapture(mode, delay, trigger)
  │
  ├─ Create immutable capture context + attempt ID
  ├─ Optional countdown (inject content script, show overlay)
  │
  └─ handleStartCapture(mode, trigger)
       │
       ├─ VisibleArea ──> verify target ──> captureVisibleTab(windowId)
       │                    └─ verify target ──> openEditor()
       ├─ FullPage ──> captureFullPage(context, documentToken)
       │     │
       │     ├─ GET_PAGE_INFO with attempt/document identity
       │     ├─ enforce frame/data/canvas budgets
       │     ├─ acquire scroll-restoration lease
       │     ├─ capture pristine first frame
       │     ├─ HIDE_FIXED_ELEMENTS
       │     ├─ for each viewport:
       │     │     SCROLL_TO ──> verify ──> captureVisibleTab(windowId) ──> verify
       │     ├─ RESTORE_FIXED_ELEMENTS
       │     ├─ RESTORE_SCROLL_POSITION
       │     ├─ validate complete scroll coverage
       │     ├─ stitchCaptures() ──> bounded OffscreenCanvas compositing
       │     └─ openEditor()
       │
       └─ Region shortcut ──> START_REGION_SELECTION
             │
             └─ (user draws rectangle)
                   │
                   └─ REGION_SELECTED + viewport/identity
                         └─ verify ──> capture ──> validate/crop ──> openEditor()
```

The service worker keeps capture policy and fallback decisions in `src/background/service-worker.ts`. Reusable browser-boundary helpers live beside it:

| Module | Responsibility |
|---|---|
| `tabMessaging.ts` | Active-tab lookup, content-script injection, timed `tabs.sendMessage`, page-info retry, shared delay helper |
| `visibleTabCapture.ts` | `chrome.tabs.captureVisibleTab()` retry behavior for Chrome rate limits |
| `captureContext.ts` | Immutable tab/window/source snapshot and active-target verification |
| `captureCoordinator.ts` | Single active attempt, phase transitions, and region-attempt matching |
| `captureBudget.ts` | Full-page frame, encoded-data, and canvas pixel safety limits |
| `captureCoverage.ts` | Verifies captured offsets cover the complete effective scroll range |
| `captureDelay.ts` | Optional delayed-capture countdown orchestration before capture starts |
| `captureErrorBadge.ts` | Best-effort action badge feedback after capture failures |
| `fullPageCapture.ts` | Identity-bound scroll-and-stitch loop with leases, budgets, coverage checks, and fallbacks |
| `regionCapture.ts` | Validated region crop scaled from the selector viewport to captured bitmap pixels |
| `stitching.ts` | Full-page viewport compositing and canvas-limit handling |
| `captureFeedbackMessages.ts` | User-facing success/error copy for capture results |

The coordinator persists immutable snapshot and tombstone events under `widesnapCaptureAttemptJournal:*` in `chrome.storage.session` so a service-worker restart or delayed browser write cannot admit overlapping work. Active snapshots contain the original tab/window, page URL/title, capture mode/state, and (after injection) document token. They stay local to the browser and are never synced. A capture older than five minutes, including one made future-dated by a wall-clock rollback, is stale; the coordinator first cleans its attempt-owned page state and then stores a terminal frontier. Retired payload snapshots and superseded terminal events are removed by bounded best-effort compaction on completion or a later read, while only the newest frontier and any still-required exact-owner marker remain until Chrome clears session storage. The legacy `widesnapActiveCaptureAttempt` key is accepted only as migration input before the first valid journal event.

### 3. Content Script Role

The content script is injected on-demand via `chrome.scripting.executeScript()`. Its production entry is emitted as a self-contained IIFE so capture does not depend on page-side dynamic module imports; generated web-accessible resources remain protected by dynamic URLs. It handles:

| Message | Action |
|---|---|
| `PING` | Respond with `{status: "ready", documentToken}` |
| `GET_PAGE_INFO` | Return scroll dimensions, DPR, inner-scroll info |
| `SCROLL_TO` | Scroll the detected target, return actual position |
| `SAVE_SCROLL_POSITION` | Acquire an attempt-owned lease and save scroll state |
| `RESTORE_SCROLL_POSITION` | Restore attempt-owned scroll/fixed-element state and release the lease |
| `HIDE_FIXED_ELEMENTS` | Hide `position:fixed/sticky` elements |
| `RESTORE_FIXED_ELEMENTS` | Unhide previously hidden elements |
| `START_REGION_SELECTION` | Show interactive region overlay |
| `GET_REGION_SELECTION_STATE` | Report whether the exact attempt/document owns a live selector or pending completion |
| `CANCEL_REGION_SELECTION` | Remove the region selector owned by the exact attempt/document |
| `START_COUNTDOWN` | Show countdown overlay before delayed capture |
| `REMOVE_COUNTDOWN` | Remove countdown overlay |

Except for `PING`, capture-control messages carry both an attempt ID and a document token. The content script rejects stale identities before they can mutate page state. `captureLease.ts` owns saved scroll state and uses a watchdog to restore the page if a capture is interrupted; `contentMessageHandler.ts` owns the message switch.

### 4. Scroll Target Detection

The content script uses a scoring algorithm to find the primary scrollable container:

```
Score = scrollableAmount × 2.2
      + areaRatio × 900
      + widthRatio × 160
      + heightRatio × 240
      + centerScore × 360
      + kindBoost (document: 220, iframe: 120)
```

This handles modern web apps that scroll inside an inner `<div>` rather than the document.

### 5. Image Stitching

For full-page captures, the service worker composes multiple viewport screenshots:

- **Document scroll**: Captures are placed at their actual scroll offsets scaled by DPR
- **Inner scroll**: A pristine first frame preserves headers/sidebars, then the scrollable region is overlaid from subsequent captures
- **Canvas limits**: Enforces a 32767px dimension ceiling and a 32M-pixel working area with automatic downscaling

## Editor Architecture

```
Editor.tsx
  ├── Canvas.tsx (Konva Stage)
  │     ├── Background Image
  │     ├── Annotation Layers (Line, Arrow, Rect, Ellipse, Text, etc.)
  │     ├── Transformer (selection handles)
  │     └── Crop Overlay
  ├── Toolbar.tsx (brand, status, undo/redo, theme, shortcuts, copy, export)
  ├── ToolPalette.tsx (grouped tool selection and contextual quick styles)
  ├── LayerPanel.tsx (layer list, visibility, lock)
  ├── LayerInspector.tsx + LayerInspectorForm.tsx (property editing shell + fields)
  ├── ExportDialog.tsx + export dialog subcomponents (format, presentation, download)
  ├── ShortcutsDialog.tsx (keyboard reference)
  ├── StatusBar.tsx (zoom, dimensions)
  └── ErrorBoundary.tsx (crash recovery)
```

### State Management

| Hook | Purpose |
|---|---|
| `useEditorStore` | Active tool, tool settings, zoom, stage ref |
| `useLayers` | Layer CRUD, selection, visibility, ordering |
| `useLayerCommands` | Undoable layer commands (delete, clipboard, duplicate, align, reorder, nudge) and clipboard state |
| `useHistory` | Undo/redo command stack (50 max) |
| `useEditorDraftPersistence` | Draft baseline tracking, debounced autosave, forced save, pagehide persistence |
| `useCanvasImage` | Screenshot image load/reset state for the Konva canvas |
| `useCanvasViewport` | Canvas resize, fit/actual/selection view requests, zoom anchoring |
| `useCanvasViewRequests` | Sequenced fit/actual/selection requests from the editor shell |
| `useCanvasSpacePan` | Spacebar panning keyboard state for the Konva canvas |
| `useCanvasCrop` | Crop rect drag state, confirm/cancel, and crop keyboard shortcuts |
| `useCanvasDrawing` | Per-tool node creation, drag updates, and draw-finish command recording |
| `useCanvasMarquee` | Marquee selection rect state and intersection-based selection |
| `useCanvasNodeInteractions` | Node drag/click/transform handlers with multi-selection drag and undo commands |
| `useCanvasTextEditor` | Inline text-editing textarea lifecycle and command recording |
| `useEditorShortcuts` | Window keyboard shortcut listener and shortcut dispatch |
| `useEditorTheme` | Editor theme load/toggle persistence |
| `useEditorToast` | Toast display and timeout cleanup |

Layer geometry, alignment, selection, snapping, and identity helpers are split under `src/editor/layer*.ts`. These helpers keep persisted `AnnotationNode` objects compatible while reducing cast-heavy logic inside React components.

## Popup Architecture

```
Popup.tsx
  ├── PopupHeader.tsx
  ├── PopupHero.tsx
  ├── PopupCaptureActions.tsx
  ├── PopupVideoRecordingActions.tsx
  ├── PopupFeedbackList.tsx
  ├── usePopupState.ts (settings, history, drafts, capture support, live video session, video summaries)
  ├── PopupSettingsView.tsx (preference controls)
  │     └── PopupConfirmDialog.tsx
  ├── PopupRecentCaptures.tsx (history list)
  ├── PopupRecentVideos.tsx (retained local WebM results)
  ├── AboutView.tsx
  ├── PopupIcons.tsx
  └── popupFormatting.ts
```

The popup sends screenshot and video requests to the service worker, opens image-editor tabs for recent captures, and opens retained recordings directly in the video editor from their IndexedDB summaries. `usePopupState` subscribes to `chrome.storage.session` changes so starting, recording, paused, and finalizing video controls update while the popup remains open. Video quality, tab audio, the focused-capture-info dismissal, and explicit theme choices remain in `chrome.storage.sync`; the theme resolves from the browser color scheme until an explicit light or dark choice is saved. Recent capture data and draft summaries stay in `chrome.storage.local`; completed video blobs and lightweight reopen summaries stay in IndexedDB. Capture-only recovery drafts without a corresponding history entry become eligible for cleanup once older than 24 hours and are removed by the next service-worker startup maintenance.

### Export Pipeline

```
captureStageDataUrl() ──> renderStageToCanvas() ──> blob/PDF ──> download
        │                         │
        │                         ├─ Apply presentation background
        │                         ├─ Add drop shadow and border
        │                         └─ Scale to output size
        │
        └─ Temporarily hide transformer and crop overlay
```

The pipeline is split across focused modules: `exportStageCapture.ts` (temporary stage rescale and capture), `exportPresentation.ts` (background painters and framed-screenshot drawing), `exportDownload.ts` (chrome.downloads/anchor download plumbing), and `export.ts` (public API and format orchestration).

### Video Recording

Video recording is isolated from the screenshot pipeline. Two compact popup actions start active-tab or selected-area recording with quality and tab-audio preferences loaded from Settings; a dismissible focused-capture explanation precedes the optional `tabCapture`/`offscreen` permission request. Every start has an identity-bound cancellation controller registered before asynchronous work begins. The shared capture lock protects only the atomic screenshot/video ownership claim; offscreen creation, one-use media-stream ID acquisition, and recorder acknowledgement run outside it under one bounded bootstrap deadline. Popup Cancel and starting-session Stop abort only the matching request, while owner- and revision-bound journal cleanup cannot clear a replacement. Active-tab capture or a fixed-viewport selected-area overlay then sends the stream to `src/offscreen/index.html`, where a canvas cropper produces the selected-area stream when requested. The offscreen document keeps optional tab audio playing locally, writes non-empty `MediaRecorder` chunks to extension IndexedDB, and enforces the 15-minute limit. Pause/resume/finalizing/stopped publications report state but do not own media, so a transient notification failure cannot delete recorded data. The popup subscribes to journal changes in session storage so its controls reflect starting, recording, paused, and finalizing states without reopening. On service-worker startup and popup refresh, the coordinator queries any offscreen recorder, repairs matching session state, recovers a completed terminal handoff, and aborts orphaned media work. Video and screenshot lifecycle commands await a bounded cold-state reconciliation before running. When recording ends, all recorder, stream, audio, and canvas resources are released; the now media-free offscreen document can be reused safely until Chrome or the extension lifecycle discards it. On completion, the recorder rejects an empty output, assembles a local WebM result and its lightweight metadata index in one IndexedDB transaction, verifies the result, then enriches the retained result and summary with a best-effort 320x180 JPEG thumbnail without making thumbnail failure invalidate the WebM. It clears exact session ownership independently of the best-effort request to open `src/video-editor/index.html`; the popup reopens retained recordings through the same editor route. The legacy video-result route remains available for compatible direct links but is not part of the normal completion flow. The full-viewport video editor provides non-destructive trim, playhead stepping, loop, speed, audio/volume, reset, render cancellation, a separate edited WebM, and an animated GIF of at most 15 seconds; it never overwrites the original. GIF frames use a fixed 10 FPS, a maximum 720-pixel width, and an end-exclusive timeline so the selection boundary is not duplicated. Before enabling trim or render controls, the video editor resolves MediaRecorder WebM files whose metadata reports an infinite duration by seeking to the effective end and restoring the prior playback position. Results and abandoned chunks become eligible for cleanup after 24 hours and are removed on the next service-worker startup or result access. Direct deletion uses a confirmation dialog; a direct original download keeps the result until Chrome confirms completion, then lets the user delete it immediately or retain it until cleanup. Interrupted or unverified downloads retain the original.

Theme storage includes an explicit-choice marker. During the one-time migration from older settings, legacy `light` remains an explicit choice because it was only written after a user toggle; unmarked legacy `dark` returns to `system` because prior unrelated settings saves also wrote that former default.

## Storage Layout

| Key Pattern | Storage | Purpose |
|---|---|---|
| `capturedImage:{id}` | local | Temporary capture session data |
| `screenshotHistory` | local | History metadata array (20 max) |
| `screenshotHistoryImage:{id}` | local | Full-size history images |
| `screenshotHistoryThumbnail:{id}` | local | 200px thumbnail previews |
| `editorDraftMeta:{id}` | local | Draft metadata and layer state |
| `editorDraftImage:{id}` | local | Draft image data |
| `captureFeedback` | local | Read-only migration input for legacy status feedback; removed on bounded best-effort cleanup after a durable journal frontier |
| `captureFeedbackOwned:snapshot:*`, `captureFeedbackOwned:tombstone:*`, `captureFeedbackOwned:frontier:*` | session | Generation-ordered short-lived feedback snapshots plus exact-owner tombstones and terminal invalidation frontiers; superseded, consumed, or 10-minute-expired payloads are compacted |
| `widesnapCaptureAttemptJournal:*` | session | Generation-ordered screenshot-attempt snapshots, tombstones, and idle frontiers; legacy `widesnapActiveCaptureAttempt` remains read-only migration input |
| `widesnapVideoRecordingJournal:*` | session | Owner/revision-bound active-video snapshots and tombstones; legacy `widesnapActiveVideoRecording` remains read-only migration input |
| `widesnapVideoRegionSelectionJournal:*` | session | Owner/revision-bound five-minute selected-area handshakes and tombstones; legacy `widesnapVideoRegionSelection` remains read-only migration input |
| IndexedDB `widesnap-session-journal-sequence` v1 | IndexedDB | Internal rowless sequence allocator whose `sequence` store uses `autoIncrement` to order screenshot, video, selected-area, and feedback journal owners across service-worker contexts and restarts. All temporary allocation rows are deleted in the same read-write transaction; only IndexedDB's auto-increment generator metadata persists, never capture, page, media, or session content. |
| IndexedDB `widesnap-video-recordings` v3 | IndexedDB | `chunks` stores in-progress WebM pieces with `by-recording` and `by-created-at` indexes; `results` stores 24-hour original WebM previews with a `by-created-at` index; `summaries` stores the lightweight popup-reopen index and its optional generated JPEG thumbnail and is backfilled when upgrading from v1. Retention cleanup walks timestamp keys without materializing retained WebM blobs. |
| `settings` | sync | User preferences (format, theme, etc.) |
| `editorToolSettings` | sync | Tool settings (colors, sizes); legacy `localStorage` values migrate on first editor load |

`chrome.storage.session` data is not synced. Screenshot coordination older than five minutes is treated as stale on the next coordinator access or rehydration. Once a screenshot, video, selected-area, or feedback owner is retired, superseded, consumed, or expired, its payload snapshots and superseded terminal events are compacted on a bounded best-effort basis; only the newest small frontiers and any still-required exact-owner tombstones remain for the browser session so delayed snapshots cannot revive retired work. The legacy local `captureFeedback` value is migration-only and is removed after a durable frontier, with later reads retrying cleanup if an older worker writes it late.

## Message Protocol

All messages use typed interfaces defined in `src/shared/types.ts`:

- **BackgroundMessage** — screenshot/video requests and completion events the service worker receives, including capture starts, region results, video starts, and video controls
- **ContentScriptMessage** — on-demand page-context inspection, scrolling, countdown, screenshot-region, and video-region-selection messages received through `chrome.tabs.sendMessage()`
- **OffscreenMessage** — MediaRecorder start/control/state/abort commands and recorder events exchanged with the offscreen document through `chrome.runtime.sendMessage()`
- **ExtensionMessage** — union of all three message groups

Screenshot capture-control messages use attempt IDs plus per-document tokens to reject stale or cross-document work. Video controls and session events carry recording IDs so delayed work cannot mutate a replacement session; the offscreen adapter keeps the response channel open until a pause/resume/stop command is accepted or rejected. Messages use `chrome.runtime.sendMessage()` for background/offscreen routing or `chrome.tabs.sendMessage()` for the injected content script, with bounded response timeouts at browser boundaries.
