# WideSnap

[English](README.md) · **Türkçe** · [Español](README.es.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Português](README.pt_BR.md)

Tam sayfa ekran görüntüleri yakalamak, bunları yerleşik bir editörde işaretlemek ve dokümanlar, incelemeler ve hata raporları için şık çıktılar dışa aktarmak için açık kaynaklı Chrome uzantısı.

**[WideSnap'i Chrome Web Store'dan yükle](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**

## Özellikler

- Kaydır-ve-birleştir akışıyla tam sayfa yakalama
- Tam sayfa yakalamalarda kaydırmaya duyarlı sabit ve yapışkan gezinme çubuklarını eksiksiz koruma
- Popup'tan görünen alan ve klavye kısayoluyla açılan katmanda işaretçi veya klavyeyle bölge yakalama
- Geri sayım sayaçlı gecikmeli yakalama
- Ayrı ve kompakt popup eylemlerinden etkin sekmeyi veya seçili alanı 480p, 720p ya da 1080p WebM olarak kaydetme; kalite ve sekme sesi ayarları Settings içinde, canlı `REC` denetimleri popup'ta kalır. Kayıt durunca sonuç doğrudan tam ekran yerel editörde açılır; kesme, kare adımlama, döngü, hız, ses, seviye, sıfırlama, özgün kaydı indirme/silme, düzenlenmiş WebM ve 15 saniyeye kadar GIF dışa aktarımı, son video küçük önizlemeleri ile video düzenleme ve saklanan sonuç sayfalarında tarayıcıyı izleyen açık/koyu tema sunulur
- 14 araçlı yerleşik işaretleme editörü: seçim, kırpma, serbest çizim, oklar, dikdörtgenler, elipsler, yazı tipi ve arka plan stilli metin, vurgu, bulanıklık, spotlight odaklama, büyüteç, damgalar, numaralı etiketler ve ölçüm
- Smooth Blur ve Pixelate modları her yönde çizilen veya döndürülen seçimleri doğru hizada tutar; yumuşak bulanıklık opak bir gizleme tabanı kullanır ve yalnızca editöre ait sınırlar dışa aktarıma girmez
- Gruplanmış 264 px masaüstü araç paleti, taşma güvenli Hızlı Ayarlar ve popup, ekran görüntüsü ile video yüzeylerinde tutarlı Product Craft arayüzü sunan tuval odaklı editör
- Yüzde 40 yakınlaştırmanın altında tuvalle birlikte küçülen seçim noktaları ve çerçevesi; görünmez sürükleme alanı en az 10 piksel kalır
- Son yakalamalar için taslak otomatik kaydetme ve devam etme
- Birden çok dışa aktarma biçimi: PNG, JPG, WebP ve PDF
- Hata durumunda güvenli yakalama ve dışa aktarma korumaları: tam sayfa hazırlığı birleştirmeden önce doğrulanır, kesilen veya doğrulanamayan indirmeler bildirilir, geçersiz eşitlenmiş ayarlar güvenli varsayılanlara döner ve bozuk saklanan videolar reddedilir
- Ham, stüdyo, kağıt ve spot düzenleri için dışa aktarma sunum ön ayarları
- Yerel geçmiş, yerel ayarlar ve klavye kısayolları
- Kısıtlı sayfa, yakalama geri dönüşü ve video kurtarma yönlendirmeleri dahil, tarayıcı diline göre otomatik seçilen 6 dilde yerelleştirilmiş arayüz

## Teknoloji Yığını

- React 19
- TypeScript
- Vite
- CRXJS
- Konva / React Konva
- Vitest
- Playwright

## Başlarken

### Ön Koşullar

- Node.js `24.18.0`
- npm `11.11.1`
- Google Chrome 130 veya üzeri ya da Chrome 130 uzantı API'lerini uygulayan uyumlu bir Chromium tabanlı tarayıcı

### Kurulum

```bash
npm ci
```

### Testleri Çalıştır

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

Playwright paketi, üretim uzantısını kendi Chromium sürümünde yüklemeden önce yeniden derler; böylece `npm run test:e2e` her zaman güncel `dist` artefaktını sınar.

Yakalama E2E testleri, otomasyon gerçek bir araç çubuğu veya komut `activeTab` izni alamadığı için geçici ana bilgisayar izni eklenmiş tek kullanımlık bir uzantı kopyısı kullanır. Video yaşam döngüsü E2E testleri sentetik `chrome.storage.session` ve IndexedDB kayıtları hazırlar; isteğe bağlı izin istemini, gerçek `tabCapture`/MediaRecorder yakalamasını, sekme sesini veya seçili alan kırpmasını kanıtlamaz. Bu üretim yolları ile Chrome araç çubuğu/komutlarından `activeTab` yakalaması ve yalnızca klavye kısayoluyla çalışan bölge yakalama, markalı Chrome'da yine elle doğrulanmalıdır.

### Derle

```bash
npm run build
```

### Her Şeyi Doğrula

```bash
npm run release:check
```

Hızlı yerel geliştirme için `npm run check` birim test paketini ve üretim derlemesini çalıştırır. Pull request'lerden, etiketlerden ve Chrome Web Store yüklemelerinden önce `npm run release:check` kullanın; çünkü tam araç zincirini, yayın meta verilerini, iş akışı güvenliğini, araç testlerini, üçüncü taraf bildirimlerini, mağaza varlıklarını, kaynak/araç lint ve tip kontrollerini, kapsamı, artefakt sağlamlaştırmayı, derlenmiş uzantı duman testlerini, tarayıcı E2E testlerini ve bağımlılık denetimini de doğrular.

### Uzantıyı Chrome'a Yükle

1. `npm run build` çalıştırın.
2. `chrome://extensions` adresini açın.
3. `Geliştirici modu`nu etkinleştirin.
4. `Paketlenmemiş öğe yükle`ye tıklayın.
5. `dist` dizinini seçin.

## Geliştirme

```bash
npm run check
```

Uzantı kaynaktan derlenir ve oluşturulan `dist` klasöründen Chrome'a yüklenir.

## Proje Yapısı

- [`src/background`](src/background): yakalama yönetimi ve görsel birleştirme (stitching)
- [`src/content`](src/content): sayfa inceleme, kaydırma hedefi tespiti, bölge seçimi
- [`src/editor`](src/editor): işaretleme editörü, çizim tuvali, dışa aktarma akışları
- [`src/popup`](src/popup): açılır pencere (popup) arayüzü ve kısayol giriş noktası
- [`src/shared`](src/shared): ortak tipler, depolama, geçmiş, mesajlaşma
- [`src/test`](src/test): yardımcı işlevler ve davranışlar için Vitest kapsamı
- [`e2e`](e2e): derlenmiş uzantıya karşı Playwright kontrolleri

## Mimari ve En İyi Pratikler

- **Web Locks ile Manifest V3 Eşzamanlılık Yönetimi:** [`src/shared/storageLock.ts`](src/shared/storageLock.ts) içinde Web Locks API (`navigator.locks`) ve bellek içi kuyruk yedeği kullanılarak service worker, popup ve tuval editörü arasındaki yarış durumları (race condition) engellenir.
- **Service Worker Yaşam Döngüsü Dayanıklılığı:** Arka plan yakalama koordinasyonu, dayanıklı oturum günlükleri ve sıra ayırıcıları kullanır; böylece Chromium boşta kalan arka plan çalışanlarını sonlandırsa bile durum temiz bir şekilde yeniden yüklenir (rehydration).
- **İçerik Betiği İzolasyonu ve Güvenliği:** Bölge seçimi ve klavye kısayollarında `isTrusted` kontrolleriyle güvenilmeyen DOM olayları filtrelenir; böylece kötü niyetli sayfa betiklerinin sahte kullanıcı eylemleri tetiklemesi önlenir.
- **Akıllı Dikiş (Stitching) ve Sabit Element Yönetimi:** Tam sayfa yakalama sırasında `window` kaydırmasının yanı sıra iç kaydırma kapsayıcıları (`overflow: auto/scroll`) da tespit edilir; sabit (sticky/fixed) elementler çift basılmasın diye yakalama sırasında geçici olarak gizlenip ardından geri yüklenir.
- **Offscreen Belgeleri ile Medya İzolasyonu:** Sekme kaydı ve ses işleme, Manifest V3 standartlarına uygun şekilde yalıtılmış bir offscreen belgesinde yürütülür; ana iş parçacığı kararlılığı ve doğru kaynak temizliği sağlanır.
- **Otomatik Bellek ve Depolama Temizliği:** 24 saatten eski geçici yakalama oturumları, taslaklar ve video tamponları service worker başlangıç bakımı sırasında otomatik olarak temizlenir.

## Yerelleştirme

Arayüz 6 dilde tam olarak çevrilmiştir ve kullanıcının Chrome diline otomatik uyar, İngilizce'ye geri döner:

| Dil | Yerel ayar |
| --- | --- |
| English (varsayılan) | `en` |
| Türkçe | `tr` |
| Español | `es` |
| Deutsch | `de` |
| Français | `fr` |
| Português (Brasil) | `pt_BR` |

Çeviriler [`public/_locales/<locale>/messages.json`](public/_locales) içinde bulunur ve standart `chrome.i18n` mesaj biçimini kullanır. Bir dil eklemek için [`public/_locales/en/messages.json`](public/_locales/en/messages.json) dosyasını yeni bir yerel ayar klasörüne kopyalayın ve `$PLACEHOLDER$` belirteçlerini koruyarak her `message` değerini çevirin. [`src/test/i18nKeys.test.ts`](src/test/i18nKeys.test.ts) içindeki parite testi, her yerel ayarın İngilizce anahtarlarla eşleştiğini otomatik olarak doğrular; böylece yeni bir çeviri eklenir eklenmez doğrulanır.

## Gizlilik

- Yakalamalar, geçmiş ve editör taslakları Chrome yerel uzantı depolamasında saklanır.
- Özgün sekme/pencere, sayfa URL'si/başlığı, belge belirteci ve geçerli durumdan oluşan etkin ekran görüntüsü koordinasyonu, `chrome.storage.session` içindeki nesil sıralı değiştirilemez günlükleri kullanır. Yalnızca tarayıcıda yerel kalır ve hiçbir zaman eşitlenmez. Beş dakikadan eski olduğunda geçersizdir. Tamamlanma veya geçersiz durum temizliğinden sonra yük içeren anlık durumlar ile geçilmiş sonlandırma olayları sınırlı ve mümkün olan en kısa sürede kaldırılır; gecikmiş yazıları reddetmek için gereken yalnızca en yeni küçük sınır ve tam sahip işaretleri Chrome oturum depolamasını temizleyene kadar kalır.
- Etkin video koordinasyonu ve kısa ömürlü yakalama geri bildirimleri aynı yalnızca yerel oturum günlüğü modelini kullanır. Video koordinasyonu tamamlanma, başarısızlık veya iptalde etkisizleşir; geri bildirim yükleri görüntülendiğinde, yerini yenisi aldığında veya on dakikadan eski olduğunda kullanım dışı kalır. Kullanım dışı yük anlık durumları ve geçilmiş sonlandırma olayları sıkıştırılır; gecikmiş yazıları reddetmek için gereken asgari sınır/sonlandırma işaretleri tarayıcı oturumu boyunca korunur. Eski yerel `captureFeedback` değeri yalnızca geçiş sırasında okunur ve kalıcı bir sınır kaydedildikten sonra sınırlı, mümkün olan en kısa sürede kaldırılır.
- Yerel IndexedDB'deki ayrı bir sıra numarası ayırıcısı; ekran görüntüsü, video, seçili alan ve geri bildirim günlük sahiplerini service worker bağlamları ve yeniden başlatmaları arasında sıralamak için yalnızca otomatik artış üretecinin iç metadatasını korur. Tüm geçici ayırma satırları aynı işlemde silinir; ayırıcı yakalama, sayfa, medya veya oturum içeriği barındırmaz.
- Geçmişe bağlı olmayan yalnızca yakalama kurtarma taslakları 24 saatten eski olduğunda temizliğe uygun hale gelir ve bir sonraki service worker başlangıç bakımında kaldırılır.
- Özgün video kayıtları 24 saat dolduktan sonra yerel temizliğe uygun hale gelir ve bir sonraki service worker başlangıcında veya sonuç erişiminde kaldırılır. Popup, saklanan sonuçları doğrudan video editöründe yeniden açmak için listeler. Özgün kayıt indirildiğinde WideSnap, yerel kopyayı hemen silmek veya bu temizliğe kadar tutmak için seçim sunar; kesintiye uğrayan ya da doğrulanamayan indirmelerde özgün kayıt korunur. Düzenlenmiş WebM veya GIF indirmek de özgün kaydı korur; hiçbiri WideSnap hizmetine yüklenmez.
- Tercihler ve editör araç ayarları Chrome uzantı depolamasını kullanır ve Chrome Sync etkinken kullanıcının Chrome profili üzerinden senkronize olabilir.
- Uzantı bir arka uç hizmeti içermez.
- Uzantı verileri yalnızca yakalama, işaretleme, dışa aktarma, yerel geçmiş, taslak kurtarma ve ayarlar için kullanılır; Google API'lerinden alınan bilgilerin kullanımı, Sınırlı Kullanım gereksinimleri dahil Chrome Web Store Kullanıcı Verileri Politikası'na uyar.
- Sayfa inceleme içerik betiği, normal gezinme boyunca otomatik çalışacak şekilde önceden kaydedilmek yerine yakalama akışları sırasında isteğe bağlı olarak enjekte edilir.
- Uzantı, sıradan gezinme için kalıcı `<all_urls>` ana bilgisayar izinleri istemez.
- Uzantı gizli modda etkinleştirilemez; böylece yakalamalar ve meta veriler normal gezinmeyle paylaşılan depolamaya girmez.
- Tam gizlilik politikası için [`PRIVACY.md`](PRIVACY.md) dosyasına bakın.
- Yayınlamadan veya çatallamadan önce [`manifest.json`](manifest.json) içindeki izinleri gözden geçirin.

## İzinler

- `activeTab`: açık bir tıklama veya klavye komutundan sonra geçerli sekmeyi yakalamak için geçici erişim
- `downloads`: dışa aktarılan dosyaları kaydet
- `storage`: ayarları ve yerel geçmişi sakla; kısa ömürlü, yalnızca yerel yakalama koordinasyonunu tut
- `scripting`: yalnızca sayfa incelemesi veya bölge seçimi gerektiğinde paketlenmiş yakalama yardımcısını enjekte et
- `unlimitedStorage`: büyük yakalamalar ve yerel geçmiş için depolama baskısını azalt
- İsteğe bağlı `offscreen` ve `tabCapture`: uygulama içi açıklama ve çalışma zamanı izninden sonra yalnızca kullanıcının seçtiği etkin sekmeyi ya da onun seçili bir alanını kaydeder. Kayıt bittiğinde kaydedici ve medya kaynakları serbest bırakılır; medya içermeyen offscreen belgesi Chrome kaldırana kadar güvenli yeniden kullanım için hazır kalabilir

## Sınırlamalar

- Dahili Chrome URL'leri ve uzantı sayfaları gibi tarayıcı kontrollü sayfalar yalnızca görünen alan yakalamayı destekler; tam sayfa ve bölge yakalama Chromium API'leri tarafından engellenir.
- Bazı yüksek düzeyde dinamik siteler, sanallaştırılmış düzenler veya çapraz kaynak gömülü içerikler yine de uç durum düzeltmeleri gerektirebilir.
- Tam sayfa yakalama kalitesi, Chromium'un içerik betiklerine ve yakalama API'lerine erişime izin verdiği şeye bağlıdır.

## Açık Kaynak

- Lisans: [`MIT`](LICENSE)
- Katkı kılavuzu: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Güvenlik politikası: [`SECURITY.md`](SECURITY.md)
- Gizlilik politikası: [`PRIVACY.md`](PRIVACY.md)
- Davranış kuralları: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Destek kılavuzu: [`SUPPORT.md`](SUPPORT.md)
- Değişiklik günlüğü: [`CHANGELOG.md`](CHANGELOG.md)
- Yayınlama kılavuzu: [`PUBLISHING.md`](PUBLISHING.md)
- Üçüncü taraf bildirimleri: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)

## Yol Haritası Fikirleri

- Chrome Web Store paketlemesi için daha sağlam yayın otomasyonu
- Tam sayfa ve bölge yakalama akışları için daha geniş uçtan uca tarayıcı kapsamı
- Kısıtlı sayfalar ve desteklenmeyen yüzeyler için daha iyi işleme
- Ek dışa aktarma ön ayarları ve işbirliğine yönelik editör araçları

## Lisans

MIT Lisansı altında dağıtılmaktadır. Bkz. [`LICENSE`](LICENSE).
