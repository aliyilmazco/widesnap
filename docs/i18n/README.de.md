<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/logo-dark.svg"><img src="../images/logo-light.svg" width="112" alt="WideSnap"></picture>
</p>

<h1 align="center">WideSnap</h1>

<p align="center">
  <b>Screenshots ganzer Seiten, Anmerkungen und Tab-Aufnahmen, direkt in Chrome.</b><br>
  Nichts wird hochgeladen. Jede Aufnahme bleibt in deinem Browser.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/badge/Zu%20Chrome%20hinzuf%C3%BCgen-F97316?style=for-the-badge&amp;logo=googlechrome&amp;logoColor=white" height="36" alt="Zu Chrome hinzufügen"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/chrome-web-store/v/onicbgkgciahihhpfajilabieiemfnea?label=Chrome%20Web%20Store" alt="Chrome Web Store"></a>
  <a href="https://github.com/aliyilmazco/widesnap/actions/workflows/ci.yml"><img src="https://github.com/aliyilmazco/widesnap/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Chrome-130%2B-4285F4" alt="Chrome 130+">
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT"></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.es.md">Español</a> ·
  <b>Deutsch</b> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt-BR.md">Português</a>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/hero-dark.png"><img src="../images/hero-light.png" width="840" alt="Eine lange Webseite, von oben bis unten erfasst, daneben der WideSnap-Editor, in dem sie mit Nummern, einem Pfeil, einer Hervorhebung und einer unkenntlich gemachten Telefonnummer versehen ist"></picture>
</p>

<p align="center">
  <a href="#funktionen">Funktionen</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#tastenkürzel">Tastenkürzel</a> ·
  <a href="#datenschutz">Datenschutz</a> ·
  <a href="#grenzen">Grenzen</a> ·
  <a href="#dokumentation">Dokumentation</a>
</p>

Ein Klick genügt: WideSnap scrollt durch die Seite, setzt sie zu einem einzigen Bild zusammen und öffnet es im Editor. Beschrifte es, gib ihm einen Rahmen und exportiere es als PNG, JPG, WebP oder PDF. Über dasselbe Popup nimmst du einen Tab als Video auf und schneidest das Ergebnis zu.

<table>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/popup-dark.png"><img src="../images/popup-light.png" width="420" alt="Erfassen ganze Seite, sichtbarer Bereich oder Video"></picture><br><sub><b>Erfassen:</b> ganze Seite, sichtbarer Bereich oder Video</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/full-page-dark.png"><img src="../images/full-page-light.png" width="420" alt="Zusammensetzen eine lange Seite als ein Bild"></picture><br><sub><b>Zusammensetzen:</b> eine lange Seite als ein Bild</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/export-dark.png"><img src="../images/export-light.png" width="420" alt="Rahmen Ergebnis in vier Formaten exportieren"></picture><br><sub><b>Rahmen:</b> Ergebnis in vier Formaten exportieren</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/video-dark.png"><img src="../images/video-light.png" width="420" alt="Zuschneiden Aufnahme als WebM oder GIF speichern"></picture><br><sub><b>Zuschneiden:</b> Aufnahme als WebM oder GIF speichern</sub></td>
  </tr>
</table>

## Funktionen

- **Ganze Seite, zusammengesetzt:** scrollt durch lange Seiten und innere Scrollbereiche und verhindert, dass sich fixierte Leisten wiederholen
- **Sichtbarer Bereich und Ausschnitt:** erfasst, was auf dem Bildschirm ist, oder einen Bereich, den du mit Maus oder Tastatur auswählst
- **Verzögerte Aufnahme:** ein Countdown gibt dir Zeit, die Seite vorzubereiten
- **14 Editor-Werkzeuge:** Auswählen, Zuschneiden, Zeichnen, Pfeil, Rechteck, Ellipse, Text, Hervorheben, Unschärfe, Spotlight, Lupe, Stempel, Nummernbeschriftung und Messen
- **Unschärfe für private Angaben:** weich oder verpixelt, fest in die exportierte Datei eingerechnet
- **Exportrahmen:** Original, Social Card, Prüfbogen und Spotlight mit einstellbarem Abstand
- **Tab-Aufnahme:** der aktive Tab oder ein ausgewählter Bereich in 480p, 720p oder 1080p, auf Wunsch mit Tab-Ton
- **Video-Editor:** zuschneiden, in Schleife abspielen und Tempo ändern, dann als WebM oder als GIF bis 15 Sekunden speichern
- **Entwürfe und Verlauf:** Anmerkungen werden beim Arbeiten gespeichert, letzte Aufnahmen öffnest du wieder über das Popup
- **Hell, dunkel und sechs Sprachen:** richtet sich nach deinem Systemdesign und deiner Chrome-Sprache

## Installation

Installiere WideSnap aus dem **[Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**. Du brauchst Chrome 130 oder neuer oder einen Chromium-Browser mit denselben Erweiterungs-APIs.

<details>
<summary><b>Aus dem Quellcode bauen</b></summary>

<br>

Du brauchst Node.js `24.18.0` und npm `11.11.1`.

```bash
git clone https://github.com/aliyilmazco/widesnap.git
cd widesnap
npm ci
npm run build
```

Öffne danach `chrome://extensions`, aktiviere den **Entwicklermodus**, klicke auf **Entpackte Erweiterung laden** und wähle den Ordner `dist`. Tests, Prüfungen und Projektaufbau stehen im [Entwicklungsleitfaden](../development.md) (auf Englisch).

</details>

## Tastenkürzel

| Aktion | Windows, Linux, ChromeOS | macOS |
| --- | --- | --- |
| Ganze Seite erfassen | `Ctrl+Shift+S` | `⌘⇧S` |
| Sichtbaren Bereich erfassen | `Ctrl+Shift+V` | `⌘⇧V` |
| Ausschnitt erfassen | `Ctrl+Shift+E` | `⌘⇧E` |
| Aufnahme pausieren oder fortsetzen | `Ctrl+Shift+P` | `⌘⇧P` |

Die Ausschnittaufnahme startet nur über ihr Tastenkürzel. Unter `chrome://extensions/shortcuts` kannst du die Tasten ändern oder eine zum Beenden der Aufnahme festlegen.

## Datenschutz

- Aufnahmen, Entwürfe, Verlauf und Videos werden in deinem Browser gespeichert. Es gibt keinen WideSnap-Server und keine Analyse, und die Erweiterung stellt keine Netzwerkanfragen.
- WideSnap kann eine Seite erst lesen, wenn du eine Aufnahme startest. Zugriff auf alle Websites verlangt es nie.
- Videos werden 24 Stunden aufbewahrt und danach entfernt, sofern du sie nicht früher löschst.
- Einstellungen können über die Chrome-Synchronisierung zwischen deinen Geräten abgeglichen werden.

Der vollständige Text steht in der [Datenschutzerklärung](../../PRIVACY.md) (auf Englisch).

<details>
<summary><b>Wofür jede Berechtigung gebraucht wird</b></summary>

<br>

| Berechtigung | Zweck |
| --- | --- |
| `activeTab` | den aktuellen Tab lesen, nachdem du geklickt oder ein Tastenkürzel gedrückt hast |
| `downloads` | exportierte Dateien speichern |
| `storage` | Einstellungen, Entwürfe und Verlauf speichern |
| `scripting` | die Aufnahmehilfe in die Seite einfügen, wenn eine Aufnahme sie braucht |
| `unlimitedStorage` | große Aufnahmen und Verlauf speichern |
| `tabCapture`, `offscreen` (optional) | einen Tab aufnehmen; Chrome fragt dich beim ersten Mal |

</details>

## Grenzen

- Auf Chrome-eigenen Seiten und Erweiterungsseiten lässt sich nur der sichtbare Bereich erfassen.
- Sehr dynamische Seiten, virtualisierte Listen und eingebettete Inhalte anderer Websites können unsauber zusammengesetzt werden.
- WideSnap läuft nicht in Inkognito-Fenstern, daher landet nichts davon in deinem Verlauf.

## Dokumentation

Die Leitfäden sind auf Englisch.

| Leitfaden | Inhalt |
| --- | --- |
| [Entwicklung](../development.md) | Einrichtung, Tests, Projektaufbau und neue Sprachen |
| [Architektur](../architecture.md) | wie Aufnahme, Zusammensetzen, Speicherung und Video funktionieren |
| [Mitwirken](../../CONTRIBUTING.md) | wie du eine Änderung vorschlägst |
| [Datenschutzerklärung](../../PRIVACY.md) | was wo und wie lange gespeichert wird |
| [Sicherheit](../../SECURITY.md) | wie du eine Schwachstelle vertraulich meldest |
| [Support](../../SUPPORT.md) | wo du Fragen stellen kannst |
| [Änderungsprotokoll](../../CHANGELOG.md) | was sich in jeder Version geändert hat |

## Lizenz

[MIT](../../LICENSE). Hinweise zu enthaltenen Paketen stehen in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
