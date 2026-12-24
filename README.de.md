# WideSnap

[English](README.md) · [Türkçe](README.tr.md) · [Español](README.es.md) · **Deutsch** · [Français](README.fr.md) · [Português](README.pt_BR.md)

Open-Source-Chrome-Erweiterung zum Erfassen von Screenshots ganzer Seiten, zum Kommentieren in einem integrierten Editor und zum Exportieren gepflegter Ergebnisse für Dokumentationen, Reviews und Fehlerberichte.

**[WideSnap aus dem Chrome Web Store installieren](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**

## Funktionen

- Erfassung ganzer Seiten mit Scroll- und Zusammenfüge-Ablauf
- Vollständige Erhaltung scrollabhängiger fixierter und angehefteter Navigationsleisten in Ganzseitenaufnahmen
- Erfassung des sichtbaren Bereichs über das Popup und von Regionen per Tastenkürzel, mit Zeiger- oder Tastaturauswahl im Overlay
- Verzögerte Aufnahme mit Countdown-Timer
- Aufnahme des aktiven Tabs oder eines ausgewählten Bereichs als 480p-, 720p- oder 1080p-WebM über zwei kompakte Popup-Aktionen, mit Qualität und Tab-Audio in den Einstellungen sowie Live-`REC`-Steuerung; nach dem Stoppen öffnet sich direkt ein lokaler Vollbildeditor mit Schnitt, Einzelschritten, Schleife, Geschwindigkeit, Audio, Lautstärke, Zurücksetzen, Original-Download/-Löschen, bearbeitetem WebM und GIF-Export bis 15 Sekunden, letzten Vorschaubildern sowie browserabhängigen hellen/dunklen Themes auf Videoeditor- und aufbewahrten Ergebnisseiten
- Integrierter Anmerkungseditor mit 14 Werkzeugen: Auswahl, Zuschnitt, Freihandzeichnung, Pfeile, Rechtecke, Ellipsen, Text mit Schriftarten und Hintergründen, Hervorhebung, Unschärfe, Spotlight-Fokus, Lupe, Stempel, nummerierte Beschriftungen und Messung
- Weichzeichner- und Pixelierungsmodi richten in jeder Richtung gezeichnete oder gedrehte Bereiche korrekt aus; die Unschärfe nutzt eine opake Verdeckungsbasis und reine Editor-Rahmen werden nicht exportiert
- Leinwandorientierter Editor mit gruppierter 264-Pixel-Werkzeugpalette, überlaufsicheren Schnelleinstellungen und einer konsistenten Product-Craft-Oberfläche in Popup-, Screenshot- und Videoansichten
- Zoomabhängige Auswahlgriffe und -rahmen, die sich unter 40 % Zoom mit der Arbeitsfläche verkleinern und eine 10-Pixel-Ziehfläche beibehalten
- Automatisches Speichern und Fortsetzen von Entwürfen für aktuelle Aufnahmen
- Mehrere Exportformate: PNG, JPG, WebP und PDF
- Fehlersichere Aufnahme- und Exportprüfungen: Die Ganzseitenvorbereitung wird vor dem Zusammenfügen bestätigt, unterbrochene oder nicht bestätigte Downloads werden gemeldet, ungültige synchronisierte Einstellungen fallen auf sichere Werte zurück und beschädigte lokale Videos werden abgelehnt
- Export-Darstellungsvoreinstellungen für die Layouts Einfach, Studio, Papier und Spotlight
- Lokaler Verlauf, lokale Einstellungen und Tastenkürzel
- Lokalisierte Oberfläche in 6 Sprachen einschließlich Hinweisen zu eingeschränkten Seiten, Aufnahme-Ausweichpfaden und Videowiederherstellung, automatisch anhand der Browsersprache ausgewählt

## Technologie-Stack

- React 19
- TypeScript
- Vite
- CRXJS
- Konva / React Konva
- Vitest
- Playwright

## Erste Schritte

### Voraussetzungen

- Node.js `24.18.0`
- npm `11.11.1`
- Google Chrome 130 oder neuer beziehungsweise ein kompatibler Chromium-basierter Browser mit den Erweiterungs-APIs von Chrome 130

### Installation

```bash
npm ci
```

### Tests ausführen

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

Die Playwright-Suite baut die Produktions-Erweiterung neu, bevor sie sie in ihrem gebündelten Chromium lädt; dadurch prüft `npm run test:e2e` immer das aktuelle `dist`-Artefakt.

Die Capture-E2E-Tests verwenden eine temporäre Erweiterungskopie mit vorübergehender Host-Berechtigung, weil die Automatisierung keine echte `activeTab`-Freigabe über Symbolleiste oder Befehle erhalten kann. Die Video-Lebenszyklus-E2E-Tests legen synthetische `chrome.storage.session`- und IndexedDB-Datensätze an und belegen daher weder die optionale Berechtigungsabfrage noch echte Aufnahmen mit `tabCapture`/MediaRecorder, Tab-Audio oder den Zuschnitt des ausgewählten Bereichs. Diese Produktionspfade, `activeTab`-Aufnahmen über Chrome-Symbolleiste/-Befehle und das ausschließlich per Tastatur ausgelöste Regionskürzel müssen weiterhin manuell in der regulären Chrome-Version geprüft werden.

### Bauen

```bash
npm run build
```

### Alles prüfen

```bash
npm run release:check
```

Für schnelle lokale Iteration führt `npm run check` die Unit-Tests und den Produktions-Build aus. Verwende `npm run release:check` vor Pull Requests, Tags und Uploads in den Chrome Web Store, da es außerdem die exakte Toolchain, Release-Metadaten, Workflow-Sicherheit, Tooling-Tests, Drittanbieterhinweise, Store-Assets, Source-/Tooling-Lint und -Typen, Coverage, Artefakt-Härtung, Smoke-Tests, Browser-E2E und das Abhängigkeits-Audit prüft.

### Erweiterung in Chrome laden

1. Führe `npm run build` aus.
2. Öffne `chrome://extensions`.
3. Aktiviere den `Entwicklermodus`.
4. Klicke auf `Entpackte Erweiterung laden`.
5. Wähle das Verzeichnis `dist` aus.

## Entwicklung

```bash
npm run check
```

Die Erweiterung wird aus dem Quellcode gebaut und aus dem erzeugten `dist`-Ordner in Chrome geladen.

## Projektstruktur

- [`src/background`](src/background): Erfassungsorchestrierung und Zusammenfügen
- [`src/content`](src/content): Seiteninspektion, Scroll-Zielerkennung, Regionsauswahl
- [`src/editor`](src/editor): Anmerkungseditor, Leinwand, Export-Abläufe
- [`src/popup`](src/popup): Popup-Oberfläche und Einstiegspunkt für Tastenkürzel
- [`src/shared`](src/shared): gemeinsame Typen, Speicher, Verlauf, Nachrichten
- [`src/test`](src/test): Vitest-Abdeckung für Hilfsfunktionen und Verhalten
- [`e2e`](e2e): Playwright-Prüfungen der gebauten Erweiterung

## Architektur & Best Practices

- **Manifest V3 Nebenläufigkeit mit Web Locks:** Verwendet die Web Locks API (`navigator.locks`) mit speicherinterner Warteschlange in [`src/shared/storageLock.ts`](src/shared/storageLock.ts), um Race Conditions zwischen Service Worker, Popup und Canvas-Editor auszuschließen.
- **Ausfallsicherheit des Service-Worker-Lebenszyklus:** Die Erfassungskoordination im Hintergrund verwendet beständige Sitzungsjournale, sodass der Zustand nahtlos wiederhergestellt wird (Rehydration), wenn Chromium inaktive Worker beendet.
- **Content-Script-Härtung:** Regionsauswahl und Tastaturkürzel filtern nicht vertrauenswürdige DOM-Ereignisse über `isTrusted`-Prüfungen, um gefälschte Benutzeraktionen durch Seitenskripte zu verhindern.
- **Intelligentes Zusammenfügen (Stitching) & Behandlung fixer Elemente:** Die Ganzseitenaufnahme erkennt innere Scroll-Container (`overflow: auto/scroll`) und blendet fixierte Navigationselemente während des Scrollens vorübergehend aus, um Doppelungen zu vermeiden.
- **Medienisolierung über Offscreen-Dokumente:** Tab-Aufzeichnung und Audioverarbeitung laufen isoliert in einem MV3-Offscreen-Dokument, was Stabilität und saubere Ressourcenbereinigung garantiert.
- **Automatische Speicherbereinigung:** Veraltete temporäre Aufnahmesitzungen, Entwürfe und Videopuffer, die älter als 24 Stunden sind, werden beim Start des Service Workers automatisch entfernt.

## Lokalisierung

Die Oberfläche ist in 6 Sprachen vollständig übersetzt und folgt automatisch der Chrome-Sprache des Benutzers, mit Rückfall auf Englisch:

| Sprache | Gebietsschema |
| --- | --- |
| English (Standard) | `en` |
| Türkçe | `tr` |
| Español | `es` |
| Deutsch | `de` |
| Français | `fr` |
| Português (Brasil) | `pt_BR` |

Die Übersetzungen befinden sich in [`public/_locales/<locale>/messages.json`](public/_locales) und verwenden das Standard-Nachrichtenformat `chrome.i18n`. Um eine Sprache hinzuzufügen, kopiere [`public/_locales/en/messages.json`](public/_locales/en/messages.json) in einen neuen Gebietsschema-Ordner und übersetze jeden `message`-Wert, wobei die `$PLACEHOLDER$`-Token erhalten bleiben. Der Paritätstest in [`src/test/i18nKeys.test.ts`](src/test/i18nKeys.test.ts) überprüft automatisch, dass jedes Gebietsschema mit den englischen Schlüsseln übereinstimmt, sodass eine neue Übersetzung validiert wird, sobald sie hinzugefügt wird.

## Datenschutz

- Aufnahmen, Verlauf und Editor-Entwürfe werden im lokalen Erweiterungsspeicher von Chrome gespeichert.
- Die Koordination einer aktiven Bildschirmaufnahme – ursprünglicher Tab/Fenster, Seiten-URL/-Titel, Dokument-Token und aktueller Status – verwendet generationsgeordnete, unveränderliche Journale in `chrome.storage.session`. Sie bleibt lokal im Browser und wird nie synchronisiert. Nach mehr als fünf Minuten gilt sie als veraltet. Nach Abschluss oder Bereinigung veralteter Daten werden inhaltstragende Momentaufnahmen und überholte Abschlussereignisse zeitlich begrenzt nach Möglichkeit entfernt; nur die kleinen neuesten Grenz- und exakten Eigentümermarken, die verzögerte Schreibvorgänge abweisen, bleiben bis zum Leeren des Sitzungsspeichers durch Chrome erhalten.
- Die aktive Videokoordination und kurzlebige Aufnahme-Rückmeldungen verwenden dasselbe ausschließlich lokale Sitzungsjournal-Muster. Die Videokoordination wird bei Abschluss, Fehler oder Abbruch inaktiv; Rückmeldungen werden nach Anzeige, Ersetzung oder zehn Minuten verworfen. Ausgemusterte Momentaufnahmen und überholte Abschlussereignisse werden kompaktiert, während während der Browsersitzung nur die minimal nötigen Grenz-/Abschlussmarken gegen verzögerte Schreibvorgänge bestehen bleiben. Der alte lokale Wert `captureFeedback` wird nur zur Migration gelesen und nach einer dauerhaften Grenze zeitlich begrenzt nach Möglichkeit entfernt.
- Ein separater Sequenzzuweiser in der lokalen IndexedDB bewahrt nur die internen Metadaten seines Auto-Inkrement-Generators auf, um Journal-Eigentümer für Bildschirmaufnahmen, Video, ausgewählte Bereiche und Rückmeldungen über Service-Worker-Kontexte und -Neustarts hinweg zu ordnen. Alle temporären Zuweisungszeilen werden in derselben Transaktion gelöscht; der Zuweiser enthält keine Aufnahme-, Seiten-, Medien- oder Sitzungsinhalte.
- Nur zur Aufnahmewiederherstellung dienende Entwürfe ohne Verlaufseintrag werden ab einem Alter von mehr als 24 Stunden bereinigungsfähig und bei der nächsten Startwartung des Service Workers entfernt.
- Ursprüngliche Videoaufnahmen werden nach 24 Stunden für die lokale Bereinigung vorgemerkt und beim nächsten Start des Service Workers oder Ergebniszugriff entfernt. Das Popup listet aufbewahrte Ergebnisse, damit sie direkt im Videoeditor erneut geöffnet werden können. Nach dem Download des Originals fragt WideSnap, ob die lokale Kopie sofort gelöscht oder bis zu dieser Bereinigung behalten werden soll; bei unterbrochenen oder nicht bestätigten Downloads bleibt das Original erhalten. Auch ein bearbeitetes WebM oder GIF erhält das Original; nichts wird zu WideSnap hochgeladen.
- Einstellungen und Editor-Werkzeugeinstellungen verwenden den Erweiterungsspeicher von Chrome und können über das Chrome-Profil des Benutzers synchronisiert werden, wenn Chrome Sync aktiviert ist.
- Die Erweiterung liefert keinen Backend-Dienst aus.
- Erweiterungsdaten werden nur für Aufnahme, Anmerkung, Export, lokalen Verlauf, Entwurfswiederherstellung und Einstellungen verwendet; die Nutzung von Informationen aus Google-APIs folgt der Nutzerdatenrichtlinie des Chrome Web Store einschließlich der Anforderungen zur eingeschränkten Nutzung.
- Das Content-Skript zur Seiteninspektion wird bei Bedarf während der Erfassungsabläufe eingefügt, anstatt vorab registriert zu sein, um beim normalen Surfen automatisch zu laufen.
- Die Erweiterung fordert keine dauerhaften `<all_urls>`-Host-Berechtigungen für normales Surfen an.
- Die Erweiterung kann nicht im Inkognitomodus aktiviert werden; dadurch gelangen Aufnahmen und Metadaten nicht in den mit normalem Surfen geteilten Speicher.
- Die vollständige Datenschutzrichtlinie findest du in [`PRIVACY.md`](PRIVACY.md).
- Überprüfe die Berechtigungen in [`manifest.json`](manifest.json), bevor du veröffentlichst oder forkst.

## Berechtigungen

- `activeTab`: temporärer Zugriff zum Erfassen des aktuellen Tabs nach einem expliziten Klick oder Tastaturbefehl
- `downloads`: exportierte Dateien speichern
- `storage`: Einstellungen und lokalen Verlauf speichern sowie kurzlebige, ausschließlich lokale Aufnahmekoordination halten
- `scripting`: das gebündelte Erfassungs-Hilfsskript nur einfügen, wenn Seiteninspektion oder Regionsauswahl benötigt wird
- `unlimitedStorage`: den Speicherdruck bei großen Aufnahmen und dem lokalen Verlauf verringern
- optionale `offscreen` und `tabCapture`: zeichnen nach Erklärung und Laufzeitberechtigung nur den vom Nutzer gewählten aktiven Tab oder einen ausgewählten Bereich darin auf. Nach dem Ende werden Recorder- und Medienressourcen freigegeben; das medienfreie Offscreen-Dokument kann bis zum Verwerfen durch Chrome zur sicheren Wiederverwendung bereitbleiben

## Einschränkungen

- Vom Browser gesteuerte Seiten wie interne Chrome-URLs und Erweiterungsseiten unterstützen nur die Erfassung des sichtbaren Bereichs; die Erfassung ganzer Seiten und von Regionen wird durch Chromium-APIs blockiert.
- Einige hochdynamische Websites, virtualisierte Layouts oder ursprungsübergreifende Einbettungen benötigen möglicherweise weiterhin Korrekturen für Randfälle.
- Die Qualität der Erfassung ganzer Seiten hängt davon ab, worauf Chromium Content-Skripten und Erfassungs-APIs Zugriff gewährt.

## Open Source

- Lizenz: [`MIT`](LICENSE)
- Leitfaden für Beiträge: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Sicherheitsrichtlinie: [`SECURITY.md`](SECURITY.md)
- Datenschutzrichtlinie: [`PRIVACY.md`](PRIVACY.md)
- Verhaltenskodex: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Support-Leitfaden: [`SUPPORT.md`](SUPPORT.md)
- Änderungsprotokoll: [`CHANGELOG.md`](CHANGELOG.md)
- Veröffentlichungsleitfaden: [`PUBLISHING.md`](PUBLISHING.md)
- Hinweise zu Drittanbietern: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)

## Roadmap-Ideen

- Robustere Veröffentlichungsautomatisierung für das Chrome-Web-Store-Packaging
- Breitere End-to-End-Browserabdeckung für Ganzseiten- und Regionserfassung
- Bessere Behandlung eingeschränkter Seiten und nicht unterstützter Oberflächen
- Zusätzliche Export-Voreinstellungen und auf Zusammenarbeit ausgerichtete Editor-Werkzeuge

## Lizenz

Verteilt unter der MIT-Lizenz. Siehe [`LICENSE`](LICENSE).
