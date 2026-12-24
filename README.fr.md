# WideSnap

[English](README.md) · [Türkçe](README.tr.md) · [Español](README.es.md) · [Deutsch](README.de.md) · **Français** · [Português](README.pt_BR.md)

Extension Chrome open source pour capturer des captures de page entière, les annoter dans un éditeur intégré et exporter des ressources soignées pour la documentation, les revues et les rapports de bogues.

**[Installer WideSnap depuis le Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**

## Fonctionnalités

- Capture de page entière avec un flux de défilement et d'assemblage
- Conservation complète des barres de navigation fixes et adhésives réactives au défilement dans les captures de page entière
- Capture de la zone visible depuis le popup et d'une région via le raccourci, avec sélection au pointeur ou au clavier dans la superposition
- Capture différée avec compte à rebours
- Enregistrement de l’onglet actif ou d’une zone sélectionnée en WebM 480p, 720p ou 1080p depuis deux actions compactes du popup, avec qualité et audio de l’onglet dans les réglages et commandes `REC` en direct ; à l’arrêt, ouverture directe d’un éditeur local plein écran avec découpe, pas, boucle, vitesse, audio, volume, réinitialisation, téléchargement/suppression de l’original, WebM modifié et GIF de 15 secondes maximum, vignettes récentes et thèmes clair/sombre suivant le navigateur sur les pages de montage et de résultat conservé
- Éditeur d'annotations intégré avec 14 outils : sélection, recadrage, dessin à main levée, flèches, rectangles, ellipses, texte avec polices et arrière-plans, surlignage, flou, projecteur, loupe de grossissement, tampons, étiquettes numérotées et mesure
- Les modes Flou doux et Pixellisation alignent les zones tracées dans toutes les directions ou pivotées ; le flou repose sur une base d’occultation opaque et les contours réservés à l’éditeur ne sont pas exportés
- Éditeur centré sur le canevas avec palette groupée de 264 px sur ordinateur, Réglages rapides sans débordement et interface Product Craft cohérente dans le popup et les vues de capture et de vidéo
- Poignées et contours de sélection qui rétrécissent avec le canevas sous 40 % de zoom tout en conservant une zone de glissement de 10 px
- Enregistrement automatique et reprise des brouillons pour les captures récentes
- Plusieurs formats d'export : PNG, JPG, WebP et PDF
- Protections de capture et d’export à fermeture sûre : la préparation de page entière est confirmée avant l’assemblage, les téléchargements interrompus ou non vérifiés sont signalés, les réglages synchronisés invalides reviennent à des valeurs sûres et les vidéos locales corrompues sont rejetées
- Préréglages de présentation d'export pour les mises en page brut, studio, papier et projecteur
- Historique local, paramètres locaux et raccourcis clavier
- Interface localisée en 6 langues, y compris les indications sur les pages restreintes, le repli de capture et la récupération vidéo, sélectionnée automatiquement selon la langue du navigateur

## Pile technique

- React 19
- TypeScript
- Vite
- CRXJS
- Konva / React Konva
- Vitest
- Playwright

## Prise en main

### Prérequis

- Node.js `24.18.0`
- npm `11.11.1`
- Google Chrome 130 ou version ultérieure, ou un navigateur compatible basé sur Chromium qui implémente les API d'extension de Chrome 130

### Installation

```bash
npm ci
```

### Lancer les tests

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

La suite Playwright recompile l'extension de production avant de la charger dans son Chromium intégré ; ainsi, `npm run test:e2e` teste toujours l'artefact `dist` actuel.

Les tests E2E de capture utilisent une copie jetable de l'extension avec une autorisation d'hôte temporaire, car l'automatisation ne peut pas obtenir une véritable autorisation `activeTab` depuis la barre d'outils ou les commandes. Les tests E2E du cycle vidéo préparent des enregistrements synthétiques dans `chrome.storage.session` et IndexedDB ; ils ne prouvent donc ni la demande d'autorisation facultative, ni une capture réelle avec `tabCapture`/MediaRecorder, ni l'audio de l'onglet, ni le recadrage de la zone sélectionnée. Ces parcours de production, la capture `activeTab` depuis la barre Chrome/les commandes et le raccourci de région uniquement au clavier doivent encore être vérifiés manuellement dans la version standard de Chrome.

### Compiler

```bash
npm run build
```

### Tout valider

```bash
npm run release:check
```

Pour une itération locale rapide, `npm run check` exécute les tests unitaires et la compilation de production. Utilisez `npm run release:check` avant les pull requests, les tags et les envois vers le Chrome Web Store, car il vérifie aussi la toolchain exacte, les métadonnées de publication, la sécurité des workflows, les tests d'outillage, les avis de tiers, les ressources du Store, le linting et les types source/outillage, la couverture, le durcissement des artefacts, les tests de fumée, les tests E2E et l'audit des dépendances.

### Charger l'extension dans Chrome

1. Exécutez `npm run build`.
2. Ouvrez `chrome://extensions`.
3. Activez le `Mode développeur`.
4. Cliquez sur `Charger l'extension non empaquetée`.
5. Sélectionnez le répertoire `dist`.

## Développement

```bash
npm run check
```

L'extension est compilée à partir du code source et chargée dans Chrome depuis le dossier `dist` généré.

## Structure du projet

- [`src/background`](src/background) : orchestration de la capture et assemblage
- [`src/content`](src/content) : inspection de la page, ciblage du défilement, sélection de région
- [`src/editor`](src/editor) : éditeur d'annotations, canevas, flux d'export
- [`src/popup`](src/popup) : interface du popup et point d'entrée des raccourcis
- [`src/shared`](src/shared) : types partagés, stockage, historique, messagerie
- [`src/test`](src/test) : couverture Vitest pour les utilitaires et le comportement
- [`e2e`](e2e) : vérifications Playwright de l'extension compilée

## Architecture et bonnes pratiques

- **Concurrence Manifest V3 avec Web Locks :** Utilise l'API Web Locks (`navigator.locks`) avec file d'attente en mémoire de secours dans [`src/shared/storageLock.ts`](src/shared/storageLock.ts) pour éliminer les conditions de concurrence entre le service worker, le popup et l'éditeur de canevas.
- **Résilience du cycle de vie du Service Worker :** La coordination de capture en arrière-plan maintient des journaux de session durables, permettant une réhydratation propre de l'état si Chromium interrompt les workers inactifs.
- **Sécurisation du Content Script :** La sélection de région et les raccourcis clavier filtrent les événements DOM non fiables via des vérifications `isTrusted`, empêchant les scripts de page malveillants d'usurper des actions utilisateur.
- **Assemblage intelligent (Stitching) et gestion des éléments fixes :** La capture de page entière détecte les conteneurs de défilement internes (`overflow: auto/scroll`) et masque temporairement les éléments fixes/adhésifs pendant le défilement pour éviter les doublons.
- **Isolation des médias via les documents Offscreen :** L'enregistrement d'onglets et le traitement audio s'exécutent strictement au sein d'un document offscreen isolé conforme à MV3.
- **Nettoyage automatique du stockage :** Les sessions de capture éphémères, les brouillons obsolètes et les tampons vidéo de plus de 24 heures sont automatiquement purgés lors de la maintenance au démarrage du service worker.

## Localisation

L'interface est entièrement traduite en 6 langues et suit automatiquement la langue Chrome de l'utilisateur, avec repli sur l'anglais :

| Langue | Paramètre régional |
| --- | --- |
| English (par défaut) | `en` |
| Türkçe | `tr` |
| Español | `es` |
| Deutsch | `de` |
| Français | `fr` |
| Português (Brasil) | `pt_BR` |

Les traductions se trouvent dans [`public/_locales/<locale>/messages.json`](public/_locales) et utilisent le format de messages standard `chrome.i18n`. Pour ajouter une langue, copiez [`public/_locales/en/messages.json`](public/_locales/en/messages.json) dans un nouveau dossier de paramètre régional et traduisez chaque valeur `message`, en conservant intacts les jetons `$PLACEHOLDER$`. Le test de parité dans [`src/test/i18nKeys.test.ts`](src/test/i18nKeys.test.ts) vérifie automatiquement que chaque paramètre régional correspond aux clés anglaises, de sorte qu'une nouvelle traduction est validée dès qu'elle est ajoutée.

## Confidentialité

- Les captures, l'historique et les brouillons de l'éditeur sont stockés dans le stockage local de l'extension Chrome.
- La coordination d'une capture d'écran active — onglet/fenêtre d'origine, URL/titre de la page, jeton de document et état courant — utilise des journaux immuables ordonnés par génération dans `chrome.storage.session`. Elle reste locale au navigateur et n'est jamais synchronisée. Une fois âgée de plus de cinq minutes, elle est périmée. Après la fin ou le nettoyage d'un état périmé, les instantanés de contenu et les événements terminaux dépassés sont supprimés au mieux dans un délai borné ; seules les petites marques les plus récentes de frontière et de propriétaire exact, nécessaires pour rejeter les écritures retardées, subsistent jusqu'à ce que Chrome efface le stockage de session.
- La coordination vidéo active et les retours de capture de courte durée utilisent le même modèle de journal de session local. La coordination vidéo devient inactive à la fin, en cas d'échec ou d'annulation ; les retours sont retirés après lecture, remplacement ou dix minutes. Les instantanés retirés et les événements terminaux dépassés sont compactés, tandis que seules les marques minimales de frontière/terminaison requises contre les écritures retardées restent pendant la session du navigateur. L'ancienne valeur locale `captureFeedback` ne sert qu'à la migration et est supprimée au mieux dans un délai borné après l'enregistrement d'une frontière durable.
- Un allocateur de séquence distinct dans IndexedDB local ne conserve que les métadonnées internes de son générateur auto-incrémenté afin d'ordonner les propriétaires des journaux de captures d'écran, de vidéo, de zone sélectionnée et de retours entre les contextes et redémarrages du service worker. Toutes les lignes d'allocation temporaire sont supprimées dans la même transaction ; l'allocateur ne contient aucun contenu de capture, de page, multimédia ou de session.
- Les brouillons de récupération propres à une capture et non liés à l'historique deviennent admissibles au nettoyage après plus de 24 heures et sont supprimés lors de la prochaine maintenance au démarrage du service worker.
- Les vidéos originales deviennent admissibles au nettoyage local après 24 heures et sont supprimées au prochain démarrage du service worker ou accès au résultat. Le popup liste les résultats conservés pour les rouvrir directement dans l’éditeur vidéo. Après le téléchargement de l’original, WideSnap propose de supprimer immédiatement la copie locale ou de la conserver jusqu’à ce nettoyage ; les téléchargements interrompus ou non vérifiés conservent l’original. Télécharger un WebM modifié ou un GIF conserve également l’original ; rien n’est envoyé à WideSnap.
- Les préférences et les paramètres des outils de l'éditeur utilisent le stockage de l'extension Chrome et peuvent se synchroniser via le profil Chrome de l'utilisateur lorsque Chrome Sync est activé.
- L'extension ne fournit pas de service backend.
- Les données de l'extension servent uniquement à la capture, l'annotation, l'export, l'historique local, la récupération des brouillons et les réglages ; l'utilisation des informations reçues des API Google respecte la politique des données utilisateur du Chrome Web Store, y compris les exigences d'utilisation limitée.
- Le script de contenu d'inspection de la page est injecté à la demande pendant les flux de capture au lieu d'être préenregistré pour s'exécuter automatiquement lors de la navigation normale.
- L'extension ne demande pas d'autorisations d'hôte `<all_urls>` persistantes pour la navigation ordinaire.
- L'extension ne peut pas être activée en navigation privée, ce qui empêche les captures et métadonnées d'entrer dans le stockage partagé avec la navigation normale.
- Consultez [`PRIVACY.md`](PRIVACY.md) pour la politique de confidentialité complète.
- Vérifiez les autorisations dans [`manifest.json`](manifest.json) avant de publier ou de forker.

## Autorisations

- `activeTab` : accès temporaire pour capturer l'onglet actuel après un clic explicite ou une commande clavier
- `downloads` : enregistrer les fichiers exportés
- `storage` : conserver les paramètres et l'historique local, et maintenir une coordination de capture locale de courte durée
- `scripting` : injecter l'assistant de capture empaqueté uniquement lorsque l'inspection de la page ou la sélection de région est nécessaire
- `unlimitedStorage` : réduire la pression de stockage pour les grandes captures et l'historique local
- `offscreen` et `tabCapture` facultatifs : enregistrer seulement l'onglet actif choisi par l'utilisateur, ou une zone sélectionnée de celui-ci, après explication et autorisation à l'exécution. À la fin, les ressources de l'enregistreur et des médias sont libérées ; le document offscreen sans média peut rester prêt à être réutilisé en toute sécurité jusqu'à ce que Chrome l'écarte

## Limitations

- Les pages contrôlées par le navigateur, comme les URL internes de Chrome et les pages d'extension, ne prennent en charge que la capture de zone visible ; la capture de page entière et de région est bloquée par les API de Chromium.
- Certains sites très dynamiques, mises en page virtualisées ou intégrations cross-origin peuvent encore nécessiter des corrections pour des cas limites.
- La qualité de la capture de page entière dépend de ce que Chromium autorise les scripts de contenu et les API de capture à consulter.

## Open source

- Licence : [`MIT`](LICENSE)
- Guide de contribution : [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Politique de sécurité : [`SECURITY.md`](SECURITY.md)
- Politique de confidentialité : [`PRIVACY.md`](PRIVACY.md)
- Code de conduite : [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Guide d'assistance : [`SUPPORT.md`](SUPPORT.md)
- Journal des modifications : [`CHANGELOG.md`](CHANGELOG.md)
- Guide de publication : [`PUBLISHING.md`](PUBLISHING.md)
- Avis de tiers : [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)

## Idées de feuille de route

- Automatisation de publication plus robuste pour l'empaquetage Chrome Web Store
- Couverture de navigateur E2E élargie pour les flux de page entière et de région
- Meilleure gestion des pages restreintes et des surfaces non prises en charge
- Préréglages d'export supplémentaires et outils d'éditeur orientés collaboration

## Licence

Distribué sous licence MIT. Voir [`LICENSE`](LICENSE).
