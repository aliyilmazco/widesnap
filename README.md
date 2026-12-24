<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg"><img src="docs/images/logo-light.svg" width="112" alt="WideSnap"></picture>
</p>

<h1 align="center">WideSnap</h1>

<p align="center">
  <b>Full-page screenshots, annotations and tab recordings, right in Chrome.</b><br>
  Nothing is uploaded. Every capture stays in your browser.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/badge/Add%20to%20Chrome-F97316?style=for-the-badge&amp;logo=googlechrome&amp;logoColor=white" height="36" alt="Add to Chrome"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/chrome-web-store/v/onicbgkgciahihhpfajilabieiemfnea?label=Chrome%20Web%20Store" alt="Chrome Web Store"></a>
  <a href="https://github.com/aliyilmazco/widesnap/actions/workflows/ci.yml"><img src="https://github.com/aliyilmazco/widesnap/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Chrome-130%2B-4285F4" alt="Chrome 130+">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT"></a>
</p>

<p align="center">
  <b>English</b> ·
  <a href="docs/i18n/README.tr.md">Türkçe</a> ·
  <a href="docs/i18n/README.es.md">Español</a> ·
  <a href="docs/i18n/README.de.md">Deutsch</a> ·
  <a href="docs/i18n/README.fr.md">Français</a> ·
  <a href="docs/i18n/README.pt-BR.md">Português</a>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png"><img src="docs/images/hero-light.png" width="840" alt="A long web page captured from top to bottom, next to the WideSnap editor where it is marked up with numbers, an arrow, a highlight and a blurred phone number"></picture>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#install">Install</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#limits">Limits</a> ·
  <a href="#documentation">Documentation</a>
</p>

Click once and WideSnap scrolls the page, stitches it into a single image and opens it in an editor. Mark it up, frame it and export it as PNG, JPG, WebP or PDF. The same popup records a tab as video and lets you trim the result.

<table>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/popup-dark.png"><img src="docs/images/popup-light.png" width="420" alt="Capture the full page, the visible area or a video"></picture><br><sub><b>Capture</b> the full page, the visible area or a video</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/full-page-dark.png"><img src="docs/images/full-page-light.png" width="420" alt="Stitch a long page into one image"></picture><br><sub><b>Stitch</b> a long page into one image</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/export-dark.png"><img src="docs/images/export-light.png" width="420" alt="Frame the result and export it in four formats"></picture><br><sub><b>Frame</b> the result and export it in four formats</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/video-dark.png"><img src="docs/images/video-light.png" width="420" alt="Trim a recording and save it as WebM or GIF"></picture><br><sub><b>Trim</b> a recording and save it as WebM or GIF</sub></td>
  </tr>
</table>

## Features

- **Full page, stitched:** scrolls long pages and inner scroll areas, and keeps fixed and sticky bars from repeating
- **Visible area and region:** takes what is on screen, or an area you select with the mouse or the keyboard
- **Delayed capture:** a countdown gives you time to set the page up
- **14 editor tools:** select, crop, draw, arrow, rectangle, ellipse, text, highlight, blur, spotlight, magnifier, stamp, number label and measure
- **Blur for private details:** smooth blur or pixelation, flattened into the exported file
- **Export frames:** Raw, Social Card, Review Sheet and Spotlight, with adjustable padding
- **Tab recording:** the active tab or a selected area in 480p, 720p or 1080p, with optional tab audio
- **Video editor:** trim, loop and change the speed, then save as WebM or as a GIF of up to 15 seconds
- **Drafts and history:** annotations are saved as you work, and recent captures reopen from the popup
- **Light, dark and six languages:** follows your system theme and your Chrome language

## Install

Install WideSnap from the **[Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**. It needs Chrome 130 or later, or a Chromium-based browser with the same extension APIs.

<details>
<summary><b>Build it from source</b></summary>

<br>

You need Node.js `24.18.0` and npm `11.11.1`.

```bash
git clone https://github.com/aliyilmazco/widesnap.git
cd widesnap
npm ci
npm run build
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the `dist` folder. Tests, checks and the project layout are described in the [development guide](docs/development.md).

</details>

## Shortcuts

| Action | Windows, Linux, ChromeOS | macOS |
| --- | --- | --- |
| Capture the full page | `Ctrl+Shift+S` | `⌘⇧S` |
| Capture the visible area | `Ctrl+Shift+V` | `⌘⇧V` |
| Capture a region | `Ctrl+Shift+E` | `⌘⇧E` |
| Pause or resume a recording | `Ctrl+Shift+P` | `⌘⇧P` |

Region capture starts only from its shortcut. You can change the keys, or add one for stopping a recording, at `chrome://extensions/shortcuts`.

## Privacy

- Captures, drafts, history and recordings are stored in your browser. There is no WideSnap server and no analytics, and the extension makes no network requests.
- WideSnap can read a page only after you start a capture. It never asks for access to all sites.
- Recordings are kept for 24 hours and then cleaned up, unless you delete them sooner.
- Preferences may sync between your own devices through Chrome Sync.

The full text is in the [privacy policy](PRIVACY.md).

<details>
<summary><b>What each permission is for</b></summary>

<br>

| Permission | Used for |
| --- | --- |
| `activeTab` | reading the current tab after you click or press a shortcut |
| `downloads` | saving the files you export |
| `storage` | keeping settings, drafts and history |
| `scripting` | adding the capture helper to the page when a capture needs it |
| `unlimitedStorage` | keeping large captures and history |
| `tabCapture`, `offscreen` (optional) | recording a tab; Chrome asks you the first time |

</details>

## Limits

- On Chrome's own pages and on extension pages, only visible-area capture works.
- Very dynamic pages, virtualized lists and cross-origin embeds can still produce an imperfect stitch.
- WideSnap does not run in Incognito windows, so nothing from them can end up in your history.

## Documentation

| Guide | What it covers |
| --- | --- |
| [Development](docs/development.md) | setup, tests, project layout and adding a language |
| [Architecture](docs/architecture.md) | how capture, stitching, storage and recording work |
| [Contributing](CONTRIBUTING.md) | how to propose a change |
| [Privacy policy](PRIVACY.md) | what is stored, where and for how long |
| [Security](SECURITY.md) | how to report a vulnerability in private |
| [Support](SUPPORT.md) | where to ask questions |
| [Changelog](CHANGELOG.md) | what changed in each version |

## License

[MIT](LICENSE). Notices for bundled packages are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
