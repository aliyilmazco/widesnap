# Localized Chrome Web Store Listing Copy

Translations of the listing text in `store-listing.md` for the five non-English locales the extension ships. Paste each block into the matching language tab of the Chrome Web Store listing dashboard. Short descriptions stay within the 132-character dashboard limit.

Keep this file in sync with the English copy in `store-listing.md` and with `public/_locales/` terminology whenever user-facing features change.

## Türkçe (tr)

Short description:

```text
Yerel ekran görüntüsü, seçili alan ve etkin sekme WebM videosu; işaretleme, PNG, JPG, WebP veya PDF dışa aktarma.
```

Detailed description:

```text
WideSnap, Chrome için açık kaynaklı bir ekran görüntüsü uzantısıdır. Tam sayfaları, görünen alanı veya seçilen bir bölgeyi yakalamanıza ve görüntüyü hiçbir sunucuya göndermeden yerel düzenleyicide işaretlemenize yardımcı olur.

WideSnap, Chrome 130 veya üzerini gerektirir.

Kısıtlı sayfa, yakalama geri dönüşü ve video kurtarma yönlendirmeleri desteklenen 6 arayüz dilinde yerelleştirilmiştir.

WideSnap ile şunları yapabilirsiniz:

- kaydır-ve-birleştir davranışıyla tam sayfa ekran görüntüleri yakalama
- tam sayfa yakalamalarda kaydırmaya duyarlı sabit ve yapışkan gezinme çubuklarını eksiksiz koruma
- etkin sekmeden görünen alanı yakalama veya bölge kısayoluyla seçim katmanını açıp dikdörtgeni işaretçi ya da klavyeyle belirleme
- geri sayım sayacıyla gecikmeli yakalama başlatma
- etkin sekmeyi veya sabit seçili görüntü alanını iki kompakt popup eyleminden 480p, 720p ya da 1080p WebM olarak kaydetme; kalite ve sekme sesi Settings içinde, canlı `REC` denetimleri popup'ta kalır. Kayıt durunca sonuç doğrudan tam ekran yerel editörde açılır; kesme, kare adımlama, döngü, hız, ses, seviye, sıfırlama, özgün kaydı indirme/silme, düzenlenmiş WebM ve 15 saniyeye kadar GIF dışa aktarımı, son video küçük önizlemeleri ile video düzenleme ve saklanan sonuç sayfalarında tarayıcıyı izleyen açık/koyu tema sunulur
- spotlight odaklama, büyüteç, damgalar, serbest çizim, ok, dikdörtgen, elips, arka plan stilli metin, vurgu, numaralı etiket, ölçüm, kırpma ve her yönde çizildiğinde veya döndürüldüğünde hizasını koruyan Smooth Blur ya da Pixelate modlarıyla işaretleme; Smooth Blur opak bir gizleme tabanı kullanır ve yalnızca editöre ait blur sınırları dışa aktarıma girmez
- Gruplanmış 264 px masaüstü araç paleti, taşma güvenli Hızlı Ayarlar ve popup, ekran görüntüsü ile video yüzeylerinde tutarlı Product Craft arayüzü sunan tuval odaklı editör
- yüzde 40 yakınlaştırmanın altında tuvalle birlikte küçülen, 10 piksellik sürükleme alanını koruyan seçim noktaları ve çerçevesiyle işaretlemeleri yeniden boyutlandırma ve döndürme
- PNG, JPG, WebP veya PDF dosyaları dışa aktarma
- hata durumunda güvenli yakalama ve dışa aktarma korumalarını kullanma: tam sayfa hazırlığı birleştirmeden önce doğrulanır, kesilen veya doğrulanamayan indirmeler bildirilir, geçersiz eşitlenmiş ayarlar güvenli varsayılanlara döner ve bozuk saklanan videolar reddedilir
- son yakalamaları yerel geçmişten yeniden açma
- işaretlemeye devam ettiğiniz yakalamalar için düzenleyici taslaklarını kurtarma

Kullanıcının başlattığı video parçaları, tamamlanmış özgün WebM sonuçları ve saklanan sonuçları popup'tan yeniden açmaya yarayan isteğe bağlı oluşturulmuş JPEG küçük resmi içeren küçük yerel dizin yerel IndexedDB'de saklanır. Bunlar 24 saat dolduktan sonra temizliğe uygun hale gelir ve bir sonraki service worker başlangıcında veya sonuç erişiminde kaldırılır. Chrome doğrudan indirmenin tamamlandığını doğruladığında WideSnap, yerel kopyayı hemen silmek veya bu temizliğe kadar tutmak için seçim sunar; kesintiye uğrayan ya da doğrulanamayan indirmelerde özgün kayıt korunur. Yerel olarak oluşturulan kırpılmış türev veya animasyonlu GIF ayrı indirilir ve özgün kaydı da korur.

WideSnap yerel önceliklidir. Ekran görüntüsü geçmişi, tam görüntü verileri, düzenleyici taslakları ve yakalama aktarım verileri Chrome yerel uzantı depolamasında tutulur. Geçmiş kaydı olmayan yalnızca yakalama kurtarma taslakları 24 saatten eski olduğunda temizliğe uygun hale gelir ve bir sonraki service worker başlangıç bakımında kaldırılır. Ekran görüntüsü/video koordinasyonu ile kısa ömürlü geri bildirimler `chrome.storage.session` içindeki nesil sıralı, değiştirilemez ve yalnızca yerel günlükleri kullanır; hiçbir zaman eşitlenmez. Ekran görüntüsü ve seçili alan koordinasyonu beş dakikadan eski olduğunda geçersizdir. Tamamlanan, geçersiz, görüntülenmiş, yerini yenisi almış veya on dakikayı aşmış geri bildirim yükleri ile geçilmiş sonlandırma olayları sınırlı ve mümkün olan en kısa sürede sıkıştırılır; gecikmiş yazıların kullanım dışı işi yeniden canlandırmasını engelleyen yalnızca en yeni küçük sınır ve tam sahip işaretleri tarayıcı oturumu boyunca kalır. Eski yerel `captureFeedback` değeri yalnızca geçiş için okunur ve kalıcı bir sınırdan sonra sınırlı, mümkün olan en kısa sürede kaldırılır. Yerel IndexedDB'deki ayrı bir sıra numarası ayırıcısı; ekran görüntüsü, video, seçili alan ve geri bildirim günlük sahiplerini service worker bağlamları ve yeniden başlatmaları arasında sıralamak için yalnızca otomatik artış üretecinin iç metadatasını korur; tüm geçici ayırma satırları aynı işlemde silinir ve ayırıcı yakalama, sayfa, medya veya oturum içeriği barındırmaz. Tercihler ve düzenleyici araç ayarları Chrome eşitleme uzantı depolamasını kullanır ve Chrome Sync açıksa kullanıcının Chrome profili üzerinden eşitlenebilir. WideSnap bir arka uç hizmeti çalıştırmaz ve yakalamaları bir WideSnap sunucusuna yüklemez. WideSnap gizli modda çalışmaz; Chrome, uzantının gizli pencerelerde etkinleştirilmesine izin vermez.
```

## Español (es)

Short description:

```text
Capturas y vídeo WebM local de la pestaña activa o del área seleccionada, anotación y exportación a PNG, JPG, WebP o PDF.
```

Detailed description:

```text
WideSnap es una extensión de capturas de pantalla de código abierto para Chrome. Te ayuda a capturar páginas enteras, el área visible o una región seleccionada, y a anotar la captura sin enviarla a ningún servicio alojado.

WideSnap requiere Chrome 130 o posterior.

Los avisos de páginas restringidas, captura alternativa y recuperación de vídeo están localizados en los 6 idiomas de la interfaz.

Usa WideSnap para:

- capturar páginas enteras con desplazamiento y unión automáticos
- conservar completas las barras de navegación fijas y adhesivas que cambian con el desplazamiento en capturas de página entera
- capturar el área visible o abrir la captura de región con su atajo y definir el rectángulo con el puntero o el teclado
- iniciar capturas retardadas con temporizador de cuenta regresiva
- grabar la pestaña activa o un área fija seleccionada como WebM a 480p, 720p o 1080p desde dos acciones compactas del popup, con calidad y audio de pestaña en Ajustes y controles `REC` en vivo; al detenerse, abrir directamente un editor local a pantalla completa con recorte, avance por pasos, bucle, velocidad, audio, volumen, restablecimiento, descarga/eliminación del original, WebM editado y GIF de hasta 15 segundos, miniaturas recientes y temas claro/oscuro que siguen al navegador en las páginas de edición y resultados conservados
- anotar con foco de atención, lupa de aumento, sellos, dibujo a mano alzada, flechas, rectángulos, elipses, texto con estilos de fondo, resaltado, etiquetas numeradas, medición, recorte y los modos Desenfoque suave o Pixelado, alineados al dibujarlos en cualquier dirección o rotarlos, con una base opaca de ocultación para Desenfoque suave y sin exportar los bordes exclusivos del editor
- Editor centrado en el lienzo con una paleta agrupada de 264 px en escritorio, Ajustes rápidos sin desbordamientos y una interfaz Product Craft coherente en el popup y las superficies de captura y vídeo
- redimensionar y girar anotaciones con controles y contornos que se reducen con el lienzo por debajo del 40 % de zoom y conservan un área de arrastre de 10 px
- exportar archivos PNG, JPG, WebP o PDF
- usar protecciones de captura y exportación de cierre seguro: la preparación de página entera se confirma antes de unir, las descargas interrumpidas o no verificadas se notifican, los ajustes sincronizados no válidos vuelven a valores seguros y los vídeos locales dañados se rechazan
- reabrir capturas recientes desde el historial local
- recuperar borradores del editor de capturas que seguías anotando

Los fragmentos de vídeo iniciados por el usuario, los resultados WebM originales completados y el pequeño índice local con una miniatura JPEG generada opcional para reabrir resultados conservados desde el popup se guardan en IndexedDB local. Pasan a ser aptos para limpieza después de 24 horas y se eliminan al iniciar de nuevo el service worker o al acceder al resultado. Cuando Chrome confirma que una descarga directa ha terminado, WideSnap permite eliminar la copia local de inmediato o conservarla hasta esa limpieza; las descargas interrumpidas o no verificadas mantienen el original. Un derivado recortado o GIF animado se genera y descarga localmente por separado y también conserva el original.

WideSnap prioriza lo local. El historial de capturas, los datos completos de imagen, los borradores del editor y los datos de transferencia de captura se guardan en el almacenamiento local de extensiones de Chrome. Los borradores de recuperación solo de captura sin entrada de historial pasan a ser aptos para limpieza cuando superan las 24 horas y se eliminan durante el siguiente mantenimiento al iniciar el service worker. La coordinación de capturas/vídeo y los avisos de corta duración usan diarios inmutables, ordenados por generación y solo locales en `chrome.storage.session`; nunca se sincronizan. La coordinación de capturas de pantalla y áreas seleccionadas queda obsoleta después de cinco minutos. Las instantáneas con contenido ya terminadas, obsoletas, consumidas, sustituidas o cuyos avisos superan los diez minutos, junto con los eventos terminales superados, se compactan de forma oportunista y acotada; durante la sesión del navegador solo permanecen las pequeñas marcas más recientes de frontera y propietario exacto que impiden que una escritura retrasada reactive trabajo retirado. El valor local heredado `captureFeedback` se lee solo para migración y se elimina de forma oportunista y acotada después de una frontera duradera. Un asignador de secuencia independiente en IndexedDB local conserva solo los metadatos internos de su generador autoincremental para ordenar los propietarios de los diarios de capturas, vídeo, área seleccionada y avisos entre contextos y reinicios del service worker; todas las filas temporales de asignación se eliminan en la misma transacción y el asignador no contiene contenido de captura, página, multimedia ni sesión. Las preferencias y los ajustes de herramientas del editor usan el almacenamiento de sincronización de extensiones de Chrome y pueden sincronizarse a través del perfil de Chrome del usuario cuando Chrome Sync está activado. WideSnap no opera un servicio de backend ni sube capturas a un servidor de WideSnap. WideSnap no funciona en modo Incógnito; Chrome no permite activar la extensión en ventanas de incógnito.
```

## Deutsch (de)

Short description:

```text
Screenshots sowie Tab- und Bereichs-WebM-Videos lokal aufnehmen, kommentieren und als PNG, JPG, WebP oder PDF exportieren.
```

Detailed description:

```text
WideSnap ist eine Open-Source-Screenshot-Erweiterung für Chrome. Sie hilft dir, ganze Seiten, den sichtbaren Bereich oder eine ausgewählte Region aufzunehmen und die Aufnahme zu kommentieren, ohne sie an einen gehosteten Dienst zu senden.

WideSnap benötigt Chrome 130 oder neuer.

Hinweise zu eingeschränkten Seiten, Aufnahme-Ausweichpfaden und Videowiederherstellung sind in allen 6 Oberflächensprachen lokalisiert.

Mit WideSnap kannst du:

- ganze Seiten mit Scroll- und Zusammenfüge-Ablauf aufnehmen
- scrollabhängige fixierte und angeheftete Navigationsleisten in Ganzseitenaufnahmen vollständig erhalten
- den sichtbaren Bereich erfassen oder die Regionsauswahl per Tastenkürzel öffnen und das Rechteck mit Zeiger oder Tastatur festlegen
- verzögerte Aufnahmen mit Countdown-Timer starten
- den aktiven Tab oder einen festen ausgewählten Bereich als 480p-, 720p- oder 1080p-WebM über zwei kompakte Popup-Aktionen aufnehmen, mit Qualität und Tab-Audio in den Einstellungen sowie Live-`REC`-Steuerung; nach dem Stoppen direkt einen lokalen Vollbildeditor mit Schnitt, Einzelschritten, Schleife, Geschwindigkeit, Audio, Lautstärke, Zurücksetzen, Original-Download/-Löschen, bearbeitetem WebM und GIF-Export bis 15 Sekunden, letzten Vorschaubildern sowie browserabhängigen hellen/dunklen Themes auf Videoeditor- und aufbewahrten Ergebnisseiten öffnen
- mit Spotlight-Fokus, Lupe, Stempeln, Freihandzeichnung, Pfeilen, Rechtecken, Ellipsen, Text mit Hintergrundstilen, Hervorhebung, nummerierten Beschriftungen, Messung, Zuschnitt sowie Weichzeichner- oder Pixelierungsmodi kommentieren, die beim Zeichnen in jeder Richtung oder beim Drehen ausgerichtet bleiben, eine opake Verdeckungsbasis für den Weichzeichner nutzen und reine Editor-Rahmen nicht exportieren
- Leinwandorientierter Editor mit gruppierter 264-Pixel-Werkzeugpalette, überlaufsicheren Schnelleinstellungen und einer konsistenten Product-Craft-Oberfläche in Popup-, Screenshot- und Videoansichten
- Anmerkungen mit Auswahlgriffen und -rahmen skalieren und drehen, die sich unter 40 % Zoom mit der Arbeitsfläche verkleinern und eine 10-Pixel-Ziehfläche beibehalten
- PNG-, JPG-, WebP- oder PDF-Dateien exportieren
- fehlersichere Aufnahme- und Exportprüfungen nutzen: Die Ganzseitenvorbereitung wird vor dem Zusammenfügen bestätigt, unterbrochene oder nicht bestätigte Downloads werden gemeldet, ungültige synchronisierte Einstellungen fallen auf sichere Werte zurück und beschädigte lokale Videos werden abgelehnt
- letzte Aufnahmen aus dem lokalen Verlauf erneut öffnen
- Editor-Entwürfe von Aufnahmen wiederherstellen, die du noch kommentiert hast

Vom Nutzer gestartete Videoblöcke, abgeschlossene Original-WebM-Ergebnisse und der kleine lokale Index mit einem optional erzeugten JPEG-Vorschaubild zum erneuten Öffnen aufbewahrter Ergebnisse im Popup bleiben in der lokalen IndexedDB. Sie werden nach 24 Stunden für die Bereinigung vorgemerkt und beim nächsten Start des Service Workers oder Ergebniszugriff entfernt. Nachdem Chrome einen direkten Download als abgeschlossen bestätigt, bietet WideSnap an, die lokale Kopie sofort zu löschen oder bis zu dieser Bereinigung zu behalten; bei unterbrochenen oder nicht bestätigten Downloads bleibt das Original erhalten. Ein lokal erzeugtes geschnittenes Derivat oder animiertes GIF wird separat heruntergeladen und behält das Original ebenfalls bei.

WideSnap arbeitet lokal zuerst. Aufnahmeverlauf, vollständige Bilddaten, Editor-Entwürfe und Übergabedaten liegen im lokalen Chrome-Erweiterungsspeicher. Nur zur Aufnahmewiederherstellung dienende Entwürfe ohne Verlaufseintrag werden ab einem Alter von mehr als 24 Stunden bereinigungsfähig und bei der nächsten Startwartung des Service Workers entfernt. Bildschirmaufnahme-/Videokoordination und kurzlebige Rückmeldungen verwenden generationsgeordnete, unveränderliche und ausschließlich lokale Journale in `chrome.storage.session`; sie werden nie synchronisiert. Die Koordination von Bildschirmaufnahmen und ausgewählten Bereichen gilt nach fünf Minuten als veraltet. Abgeschlossene, veraltete, gelesene, ersetzte oder über zehn Minuten alte Rückmeldungs-Momentaufnahmen sowie überholte Abschlussereignisse werden zeitlich begrenzt nach Möglichkeit kompaktiert; während der Browsersitzung bleiben nur die kleinen neuesten Grenz- und exakten Eigentümermarken bestehen, die verhindern, dass verzögerte Schreibvorgänge ausgemusterte Arbeit reaktivieren. Der alte lokale Wert `captureFeedback` wird nur zur Migration gelesen und nach einer dauerhaften Grenze zeitlich begrenzt nach Möglichkeit entfernt. Ein separater Sequenzzuweiser in der lokalen IndexedDB bewahrt nur die internen Metadaten seines Auto-Inkrement-Generators auf, um Journal-Eigentümer für Bildschirmaufnahmen, Video, ausgewählte Bereiche und Rückmeldungen über Service-Worker-Kontexte und -Neustarts hinweg zu ordnen; alle temporären Zuweisungszeilen werden in derselben Transaktion gelöscht und der Zuweiser enthält keine Aufnahme-, Seiten-, Medien- oder Sitzungsinhalte. Einstellungen und Editor-Werkzeugeinstellungen nutzen den Chrome-Sync-Erweiterungsspeicher und können über das Chrome-Profil synchronisiert werden, wenn Chrome Sync aktiviert ist. WideSnap betreibt keinen Backend-Dienst und lädt Aufnahmen nicht auf einen WideSnap-Server hoch. WideSnap läuft nicht im Inkognitomodus; Chrome lässt die Aktivierung der Erweiterung in Inkognitofenstern nicht zu.
```

## Français (fr)

Short description:

```text
Captures et vidéo WebM locale de l'onglet actif ou d'une zone sélectionnée, annotation et export en PNG, JPG, WebP ou PDF.
```

Detailed description:

```text
WideSnap est une extension de capture d'écran open source pour Chrome. Elle vous aide à capturer des pages entières, la zone visible ou une région sélectionnée, puis à annoter la capture sans l'envoyer à un service hébergé.

WideSnap nécessite Chrome 130 ou version ultérieure.

Les indications sur les pages restreintes, le repli de capture et la récupération vidéo sont localisées dans les 6 langues de l’interface.

Utilisez WideSnap pour :

- capturer des pages entières avec défilement et assemblage automatiques
- conserver entièrement les barres de navigation fixes et adhésives réactives au défilement dans les captures de page entière
- capturer la zone visible ou ouvrir la capture de région avec son raccourci, puis définir le rectangle au pointeur ou au clavier
- lancer des captures différées avec compte à rebours
- enregistrer l’onglet actif ou une zone fixe sélectionnée en WebM 480p, 720p ou 1080p depuis deux actions compactes du popup, avec qualité et audio de l’onglet dans les réglages et commandes `REC` en direct ; à l’arrêt, ouvrir directement un éditeur local plein écran avec découpe, pas, boucle, vitesse, audio, volume, réinitialisation, téléchargement/suppression de l’original, WebM modifié et GIF de 15 secondes maximum, vignettes récentes et thèmes clair/sombre suivant le navigateur sur les pages de montage et de résultat conservé
- annoter avec projecteur, loupe de grossissement, tampons, dessin à main levée, flèches, rectangles, ellipses, texte avec styles d'arrière-plan, surlignage, étiquettes numérotées, mesure, recadrage et les modes Flou doux ou Pixellisation, alignés dans tous les sens de tracé ou après rotation, avec une base d’occultation opaque pour le Flou doux et sans exporter les contours réservés à l’éditeur
- Éditeur centré sur le canevas avec palette groupée de 264 px sur ordinateur, Réglages rapides sans débordement et interface Product Craft cohérente dans le popup et les vues de capture et de vidéo
- redimensionner et faire pivoter les annotations avec des poignées et contours qui rétrécissent avec le canevas sous 40 % de zoom tout en conservant une zone de glissement de 10 px
- exporter des fichiers PNG, JPG, WebP ou PDF
- utiliser des protections de capture et d’export à fermeture sûre : la préparation de page entière est confirmée avant l’assemblage, les téléchargements interrompus ou non vérifiés sont signalés, les réglages synchronisés invalides reviennent à des valeurs sûres et les vidéos locales corrompues sont rejetées
- rouvrir les captures récentes depuis l'historique local
- récupérer les brouillons de l'éditeur pour les captures encore en cours d'annotation

Les fragments vidéo lancés par l'utilisateur, les résultats WebM originaux terminés et le petit index local avec une vignette JPEG générée facultative servant à rouvrir les résultats conservés depuis le popup restent dans IndexedDB local. Ils deviennent admissibles au nettoyage après 24 heures et sont supprimés au prochain démarrage du service worker ou accès au résultat. Une fois que Chrome confirme la fin d'un téléchargement direct, WideSnap propose de supprimer immédiatement la copie locale ou de la conserver jusqu'à ce nettoyage ; les téléchargements interrompus ou non vérifiés conservent l'original. Un dérivé découpé ou GIF animé est généré et téléchargé localement séparément et conserve lui aussi l'original.

WideSnap privilégie le local. L'historique des captures, les données d'image complètes, les brouillons de l'éditeur et les données de transfert de capture sont stockés dans le stockage local des extensions Chrome. Les brouillons de récupération propres à une capture sans entrée d'historique deviennent admissibles au nettoyage après plus de 24 heures et sont supprimés lors de la prochaine maintenance au démarrage du service worker. La coordination des captures/vidéos et les retours de courte durée utilisent des journaux immuables, ordonnés par génération et exclusivement locaux dans `chrome.storage.session` ; ils ne sont jamais synchronisés. La coordination des captures d'écran et des zones sélectionnées est périmée après cinq minutes. Les instantanés de contenu terminés, périmés, consommés, remplacés ou dont le retour dépasse dix minutes, ainsi que les événements terminaux dépassés, sont compactés au mieux dans un délai borné ; seules les petites marques les plus récentes de frontière et de propriétaire exact qui empêchent une écriture retardée de réactiver un travail retiré restent pendant la session du navigateur. L'ancienne valeur locale `captureFeedback` n'est lue que pour la migration et est supprimée au mieux dans un délai borné après une frontière durable. Un allocateur de séquence distinct dans IndexedDB local ne conserve que les métadonnées internes de son générateur auto-incrémenté afin d'ordonner les propriétaires des journaux de captures d'écran, de vidéo, de zone sélectionnée et de retours entre les contextes et redémarrages du service worker ; toutes les lignes d'allocation temporaire sont supprimées dans la même transaction et l'allocateur ne contient aucun contenu de capture, de page, multimédia ou de session. Les préférences et les réglages des outils de l'éditeur utilisent le stockage de synchronisation des extensions Chrome et peuvent se synchroniser via le profil Chrome de l'utilisateur lorsque Chrome Sync est activé. WideSnap n'exploite aucun service backend et n'envoie pas les captures vers un serveur WideSnap. WideSnap ne fonctionne pas en navigation privée ; Chrome n'autorise pas son activation dans les fenêtres de navigation privée.
```

## Português (Brasil) (pt_BR)

Short description:

```text
Capturas e vídeo WebM local da aba ativa ou de uma área selecionada, anotação e exportação em PNG, JPG, WebP ou PDF.
```

Detailed description:

```text
WideSnap é uma extensão de capturas de tela de código aberto para o Chrome. Ela ajuda você a capturar páginas inteiras, a área visível ou uma região selecionada e a anotar a captura sem enviá-la a nenhum serviço hospedado.

O WideSnap requer o Chrome 130 ou posterior.

As orientações para páginas restritas, captura alternativa e recuperação de vídeo estão localizadas nos 6 idiomas da interface.

Use o WideSnap para:

- capturar páginas inteiras com rolagem e junção automáticas
- preservar por completo as barras de navegação fixas e aderentes que reagem à rolagem em capturas de página inteira
- capturar a área visível ou abrir a captura de região pelo atalho e definir o retângulo com o ponteiro ou o teclado
- iniciar capturas com atraso usando temporizador de contagem regressiva
- gravar a aba ativa ou uma área fixa selecionada em WebM 480p, 720p ou 1080p por duas ações compactas do popup, com qualidade e áudio da guia em Configurações e controles `REC` ao vivo; ao parar, abrir diretamente um editor local em tela cheia com corte, avanço em passos, loop, velocidade, áudio, volume, redefinição, download/exclusão do original, WebM editado e GIF de até 15 segundos, miniaturas recentes e temas claro/escuro que seguem o navegador nas páginas de edição e de resultado mantido
- anotar com foco spotlight, lupa de aumento, carimbos, desenho livre, setas, retângulos, elipses, texto com estilos de fundo, destaque, marcadores numéricos, medição, corte e os modos Desfoque suave ou Pixelização, alinhados ao desenhar em qualquer direção ou girar, com uma base opaca de ocultação no Desfoque suave e sem exportar as bordas exclusivas do editor
- Editor centrado na tela com paleta agrupada de 264 px no desktop, Configurações rápidas sem transbordamento e interface Product Craft consistente no popup e nas superfícies de captura e vídeo
- redimensionar e girar anotações com alças e contornos que encolhem com a tela abaixo de 40% de zoom e preservam uma área de arraste de 10px
- exportar arquivos PNG, JPG, WebP ou PDF
- usar proteções de captura e exportação com falha segura: a preparação da página inteira é confirmada antes da junção, downloads interrompidos ou não verificados são informados, configurações sincronizadas inválidas voltam a valores seguros e vídeos locais corrompidos são rejeitados
- reabrir capturas recentes do histórico local
- recuperar rascunhos do editor de capturas que você ainda estava anotando

Os blocos de vídeo iniciados pelo usuário, os resultados WebM originais concluídos e o pequeno índice local com uma miniatura JPEG gerada opcional para reabrir resultados mantidos pelo popup ficam no IndexedDB local. Eles se tornam elegíveis para limpeza após 24 horas e são removidos na próxima inicialização do service worker ou acesso ao resultado. Depois que o Chrome confirma a conclusão de um download direto, o WideSnap permite excluir a cópia local imediatamente ou mantê-la até essa limpeza; downloads interrompidos ou não verificados preservam o original. Um derivado cortado ou GIF animado é gerado e baixado localmente em separado e também preserva o original.

O WideSnap prioriza o local. O histórico de capturas, os dados completos de imagem, os rascunhos do editor e os dados de transferência de captura ficam no armazenamento local de extensões do Chrome. Rascunhos de recuperação exclusivos de captura sem entrada no histórico tornam-se elegíveis para limpeza quando passam de 24 horas e são removidos pela próxima manutenção de inicialização do service worker. A coordenação de capturas/vídeos e os avisos de curta duração usam diários imutáveis, ordenados por geração e apenas locais no `chrome.storage.session`; nunca são sincronizados. A coordenação de capturas de tela e áreas selecionadas fica obsoleta após cinco minutos. Os instantâneos com conteúdo concluídos, obsoletos, consumidos, substituídos ou cujos avisos passam de dez minutos, junto com eventos terminais superados, são compactados quando possível dentro de um limite; durante a sessão do navegador permanecem somente as pequenas marcas mais recentes de fronteira e proprietário exato que impedem uma gravação atrasada de reativar trabalho retirado. O valor local legado `captureFeedback` é lido apenas para migração e removido quando possível dentro de um limite depois de uma fronteira durável. Um alocador de sequência separado no IndexedDB local mantém apenas os metadados internos do gerador de incremento automático para ordenar os proprietários dos diários de capturas de tela, vídeo, área selecionada e avisos entre contextos e reinicializações do service worker; todas as linhas temporárias de alocação são excluídas na mesma transação e o alocador não contém conteúdo de captura, página, mídia ou sessão. As preferências e as configurações de ferramentas do editor usam o armazenamento de sincronização de extensões do Chrome e podem sincronizar pelo perfil do Chrome quando o Chrome Sync está ativado. O WideSnap não opera um serviço de backend e não envia capturas para um servidor do WideSnap. O WideSnap não funciona no modo de navegação anônima; o Chrome não permite ativar a extensão em janelas anônimas.
```
