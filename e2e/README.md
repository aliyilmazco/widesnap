# WideSnap E2E proof boundary

`npm run test:e2e` builds the production extension before Playwright starts, so
the suite never intentionally runs against a stale `dist/` directory.

## Production fixture

Tests importing `test` from `fixtures/extension` load `dist/` without changing
its manifest. They prove that the built extension starts, exposes the expected
permission contract, and renders its extension pages without persistent host
access.

## Capture harness fixture

Tests importing `captureHarnessTest` load a disposable copy of `dist/` whose
manifest is given `<all_urls>` host access. Playwright opens popup pages by URL,
which cannot reproduce the temporary `activeTab` grant created by a real toolbar
click. The harness therefore proves capture, stitching, storage, and editor
handoff behavior; it does not prove production toolbar or keyboard-shortcut
permission acquisition.

The region input tests additionally prove in real Chromium that page-script
synthetic events are rejected while browser-trusted pointer and keyboard input
can complete the focused selector. They still use the disposable host-access
harness, so they do not prove the production `activeTab` grant.

## Video lifecycle fixture

The video lifecycle tests seed synthetic `chrome.storage.session` and IndexedDB
records. They prove popup controls and local editor/result compatibility behavior, but not the
optional permission prompt, real `tabCapture`/MediaRecorder capture, tab audio,
or selected-area crop output.

Before release, manually load the unchanged `dist/` in branded Chrome. Verify
full-page and visible-area capture from the toolbar; region capture from its
keyboard shortcut with both trusted pointer input and the focused keyboard
selection path; and the real video permission, cancellation during each startup
stage, tab-audio, selected-area, stop, playback, and trim paths on an ordinary
HTTPS page.

## Failure diagnostics

The custom persistent-context fixture retains failure-only page screenshots and
a Playwright trace under `coverage/playwright-results`. CI and release validation
upload that directory for seven days when a failing gate leaves Playwright
artifacts.
