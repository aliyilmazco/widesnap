<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/logo-dark.svg"><img src="../images/logo-light.svg" width="112" alt="WideSnap"></picture>
</p>

<h1 align="center">WideSnap</h1>

<p align="center">
  <b>Captures de page entière, annotations et enregistrement d'onglet, dans Chrome.</b><br>
  Rien n'est envoyé. Chaque capture reste dans votre navigateur.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/badge/Ajouter%20%C3%A0%20Chrome-F97316?style=for-the-badge&amp;logo=googlechrome&amp;logoColor=white" height="36" alt="Ajouter à Chrome"></a>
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
  <a href="README.de.md">Deutsch</a> ·
  <b>Français</b> ·
  <a href="README.pt-BR.md">Português</a>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/hero-dark.png"><img src="../images/hero-light.png" width="840" alt="Une longue page web capturée de haut en bas, à côté de l'éditeur WideSnap où elle est annotée avec des numéros, une flèche, un surlignage et un numéro de téléphone flouté"></picture>
</p>

<p align="center">
  <a href="#fonctionnalités">Fonctionnalités</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#raccourcis">Raccourcis</a> ·
  <a href="#confidentialité">Confidentialité</a> ·
  <a href="#limites">Limites</a> ·
  <a href="#documentation">Documentation</a>
</p>

En un clic, WideSnap fait défiler la page, l'assemble en une seule image et l'ouvre dans un éditeur. Annotez-la, encadrez-la et exportez-la en PNG, JPG, WebP ou PDF. La même fenêtre permet d'enregistrer un onglet en vidéo et de couper le résultat.

<table>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/popup-dark.png"><img src="../images/popup-light.png" width="420" alt="Capturez la page entière, la zone visible ou une vidéo"></picture><br><sub><b>Capturez</b> la page entière, la zone visible ou une vidéo</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/full-page-dark.png"><img src="../images/full-page-light.png" width="420" alt="Assemblez une longue page en une seule image"></picture><br><sub><b>Assemblez</b> une longue page en une seule image</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/export-dark.png"><img src="../images/export-light.png" width="420" alt="Encadrez le résultat et exportez-le en quatre formats"></picture><br><sub><b>Encadrez</b> le résultat et exportez-le en quatre formats</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/video-dark.png"><img src="../images/video-light.png" width="420" alt="Coupez un enregistrement, puis gardez-le en WebM ou GIF"></picture><br><sub><b>Coupez</b> un enregistrement, puis gardez-le en WebM ou GIF</sub></td>
  </tr>
</table>

## Fonctionnalités

- **Page entière assemblée:** parcourt les longues pages et les zones à défilement interne, sans répéter les barres fixes
- **Zone visible et région:** capture ce qui est à l'écran ou une zone choisie à la souris ou au clavier
- **Capture différée:** un compte à rebours vous laisse le temps de préparer la page
- **14 outils d'édition:** sélection, recadrage, dessin, flèche, rectangle, ellipse, texte, surlignage, flou, projecteur, loupe, tampon, étiquette numérotée et mesure
- **Flou pour les données privées:** flou doux ou pixelisation, intégrés au fichier exporté
- **Cadres d'export:** Brut, Carte sociale, Feuille de révision et Projecteur, avec marge réglable
- **Enregistrement d'onglet:** l'onglet actif ou une zone choisie en 480p, 720p ou 1080p, avec le son de l'onglet en option
- **Éditeur vidéo:** coupez, lisez en boucle et changez la vitesse, puis enregistrez en WebM ou en GIF de 15 secondes maximum
- **Brouillons et historique:** les annotations sont enregistrées au fil du travail et les captures récentes se rouvrent depuis la fenêtre
- **Clair, sombre et six langues:** suit le thème de votre système et la langue de Chrome

## Installation

Installez WideSnap depuis le **[Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**. Il faut Chrome 130 ou une version ultérieure, ou un navigateur basé sur Chromium avec les mêmes API d'extension.

<details>
<summary><b>Compiler depuis les sources</b></summary>

<br>

Il vous faut Node.js `24.18.0` et npm `11.11.1`.

```bash
git clone https://github.com/aliyilmazco/widesnap.git
cd widesnap
npm ci
npm run build
```

Ouvrez ensuite `chrome://extensions`, activez le **Mode développeur**, cliquez sur **Charger l'extension non empaquetée** et choisissez le dossier `dist`. Les tests, les vérifications et la structure du projet sont décrits dans le [guide de développement](../development.md) (en anglais).

</details>

## Raccourcis

| Action | Windows, Linux, ChromeOS | macOS |
| --- | --- | --- |
| Capturer la page entière | `Ctrl+Shift+S` | `⌘⇧S` |
| Capturer la zone visible | `Ctrl+Shift+V` | `⌘⇧V` |
| Capturer une région | `Ctrl+Shift+E` | `⌘⇧E` |
| Mettre en pause ou reprendre un enregistrement | `Ctrl+Shift+P` | `⌘⇧P` |

La capture de région ne démarre qu'avec son raccourci. Vous pouvez changer les touches, ou en ajouter une pour arrêter l'enregistrement, dans `chrome://extensions/shortcuts`.

## Confidentialité

- Les captures, les brouillons, l'historique et les enregistrements sont conservés dans votre navigateur. Il n'y a ni serveur WideSnap ni outil d'analyse, et l'extension n'effectue aucune requête réseau.
- WideSnap ne peut lire une page qu'après le lancement d'une capture. L'accès à tous les sites n'est jamais demandé.
- Les enregistrements sont gardés 24 heures puis nettoyés, sauf si vous les supprimez avant.
- Les préférences peuvent être synchronisées entre vos appareils par la synchronisation Chrome.

Le texte complet se trouve dans la [politique de confidentialité](../../PRIVACY.md) (en anglais).

<details>
<summary><b>À quoi sert chaque autorisation</b></summary>

<br>

| Autorisation | Utilisation |
| --- | --- |
| `activeTab` | lire l'onglet actif après un clic ou un raccourci |
| `downloads` | enregistrer les fichiers que vous exportez |
| `storage` | conserver les réglages, les brouillons et l'historique |
| `scripting` | ajouter l'assistant de capture à la page quand une capture en a besoin |
| `unlimitedStorage` | conserver les grandes captures et l'historique |
| `tabCapture`, `offscreen` (facultatif) | enregistrer un onglet ; Chrome vous demande la première fois |

</details>

## Limites

- Sur les pages internes de Chrome et les pages d'extension, seule la capture de la zone visible fonctionne.
- Les pages très dynamiques, les listes virtualisées et les contenus intégrés d'autres sites peuvent être mal assemblés.
- WideSnap ne fonctionne pas en navigation privée : rien de ces fenêtres ne peut donc arriver dans votre historique.

## Documentation

Les guides sont en anglais.

| Guide | Contenu |
| --- | --- |
| [Développement](../development.md) | installation, tests, structure du projet et ajout d'une langue |
| [Architecture](../architecture.md) | fonctionnement de la capture, de l'assemblage, du stockage et de l'enregistrement |
| [Contribuer](../../CONTRIBUTING.md) | comment proposer une modification |
| [Politique de confidentialité](../../PRIVACY.md) | ce qui est conservé, où et combien de temps |
| [Sécurité](../../SECURITY.md) | comment signaler une faille en privé |
| [Assistance](../../SUPPORT.md) | où poser vos questions |
| [Journal des modifications](../../CHANGELOG.md) | ce qui a changé dans chaque version |

## Licence

[MIT](../../LICENSE). Les mentions des paquets inclus se trouvent dans [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
