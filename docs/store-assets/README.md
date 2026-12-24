# Chrome Web Store Assets

These files are prepared for Chrome Web Store submission media. The PNG files are upload-ready; the SVG files are editable sources for the promo tiles.

## Files

- `store-icon-128x128.png`: store icon candidate copied from the shipped extension icon.
- `icon-512.png`: high-resolution icon source for future store or social assets; intentionally kept out of `public/` so it does not ship in the extension bundle.
- `small-promo-440x280.png`: required small promo tile candidate.
- `marquee-promo-1400x560.png`: optional marquee promo tile candidate.
- `screenshots/screenshot-1-editor-1280x800.png`: full-page capture opened in the editor.
- `screenshots/screenshot-2-annotate-1280x800.png`: annotation tools applied to a capture.
- `screenshots/screenshot-3-export-1280x800.png`: complete export dialog with format, presentation, filename, and download controls.
- `screenshots/screenshot-4-video-editor-1280x800.png`: full-screen local WebM editor with a real generated preview plus trim, playback, export, original-download, and delete controls.

## Regenerating screenshots

The screenshot set is generated from the built extension driving a staged demo page in headless Chromium:

```bash
npm run build
npm run store:screenshots
npm run store:check
```

Like capture E2E, the generator uses a disposable test context rather than proving a production toolbar/command `activeTab` grant. Verify toolbar/command captures and the keyboard-only region shortcut manually in branded Chrome before submission.

Regenerate after any visible UI change and review each image before upload. The generator stages and validates all four images before replacing the existing set, and it fails if the export dialog or video editor requires page scrolling or clips required controls. All four screenshots are 1280x800, 24-bit PNG without alpha. Screenshot 4 records a valid local WebM fixture into IndexedDB v3 and captures the actual built full-screen video editor with no injected marketing frame or padding. `npm run store:check` also validates the store icon, promo dimensions, exact screenshot filename set, the 132-character limit for all six short descriptions, the 12-bullet detailed-description count in every locale, and release permission/single-purpose/screenshot-reference alignment.

The promo tiles are global and language-neutral except for the WideSnap brand name. Their capability graphics represent screenshot capture, video, annotation, and local export without locale-specific feature copy.
