# King of Trade

BIST, Emtia, Döviz ve Sentetik TR pariteleri için açık kaynak finansal terminal. GitHub Pages (Web/PWA) ve Android APK (Capacitor) olarak çalışır.

## Özellikler
- **Kapsam:** tüm BIST hisseleri (600+), 34 endeks grubu (BIST 30/50/100, Banka, Sınai, Katılım…), emtia, döviz, küresel endeksler, sentetik TR pariteleri.
- **Veri:** Yahoo Finance (mum verisi), toplu tarama kaynağından BIST fiyat/temel/performans verisi.
- **Para birimi:** her grafik TL, USD veya EUR bazında görüntülenebilir (zaman hizalamalı kur dönüşümü).
- **Grafik:** `klinecharts` — 1m…1w, Mum / Hollow / Heikin Ashi / Çizgi / Alan, logaritmik ölçek, tüm yerleşik indikatörler + ATR, 1x1 / 1x2 / 2x2 düzen; hazır aralıklar (1G…Tümü), yakınlaştırma ve fiyat ölçeği kontrolleri.
- **Çizim:** çizgiler (trend, ışın, uzatılmış, ok, yatay/dikey), kanallar ve Fibonacci, şekiller (dikdörtgen, daire, üçgen), fiyat ölçer, al/sat pozisyonu (R/R), metin/not/etiket; mıknatıs, gizle/göster, geri al, temizle; sembol bazlı kalıcı.
- **Paneller:** İzleme listesi (endeks grubu filtresi), BIST Tarama (performans, hacim, F/K, RSI… sıralama ve hazır taramalar), Temel analiz (değerleme, kârlılık, performans, endeks üyelikleri), çift cüzdanlı Paper Trading.
- **Karşılaştırma:** 4 sembole kadar yüzde ölçeğinde üst üste; **indikatör ayarları** (periyot ve renk); **çoklu izleme listesi**.
- **Zaman dilimleri:** 1m, 5m, 15m, 30m, 1h, 2h, 4h, 1d, 1w, 1M; 6 grafiğe kadar çoklu düzen; ekran görüntüsü ve tam ekran.
- **Ek indikatörler:** Hacim Profili (görünen aralık), Pivot Noktaları Standart, Chaikin Money Flow, VWAP, SuperTrend, Ichimoku, Stokastik RSI, MFI, Donchian, Keltner, Hull MA; grafik şablonları.
- **Grafik üzeri indikatör düğmeleri:** her indikatör satırında ayar (⚙), gizle/göster (◐) ve kaldır (✕); Ichimoku bulut dolgusu, pivot dönemi seçimi, sabit aralıklı hacim profili; Fibonacci uzatması, Gann yelpazesi, dalga çizimi; sembol notları.
- **Fiyat cetveli:** sağdaki cetveli parmakla/fareyle sürükleyerek ölçekleme, çift dokunuşla otomatik.
- **Bar Replay**, `Ctrl+K` sembol arama, başlıkta **Güncelle** butonu (yeni sürüm kontrolü, önbellek temizleme).
- **Ek araçlar:** fırça ile serbest çizim, emoji, XABCD formasyonu, geri al / yinele, tarihe git, saat (UTC+3), yüzde ölçeği, ₺ / $ / € hızlı düğmeleri, üst çubukta şablon kaydetme, grafik görünüm ayarları (ızgara, renkler, fiyat çizgisi), piyasa açık/kapalı göstergesi.
- **İndikatör ayar penceresi:** Girdiler (adlandırılmış parametreler, periyot ekle/kaldır), Stil (çizgi başına görünürlük, renk, kalınlık, düz/kesikli), Görünürlük (zaman dilimine göre); İptal / Tamam / sıfırla.
- **Genel ayarlar:** Sembol, Durum çizgisi, Ölçekler, Kanvas, Alarmlar ve Veri sekmeleri (renkler, ızgara, artı imleç, yazı boyutu, arka plan, başlık öğeleri, ses/bildirim).
- **İzleme listesi:** bölümlere ayırma (aç/kapat, yeniden adlandır), + ile arama penceresinden ekleme, satırdan çıkarma, sürükleyerek sıralama; seçilen sembolün ayrıntı kartı (fiyat, 52 haftalık aralık, temel ve performans verileri, endeks üyelikleri).
- **Pivot Noktaları:** Geleneksel, Fibonacci, Woodie, Klasik, DM ve Camarilla tipleri; günlük–yıllık dönem, geriye dönük pivot sayısı, etiket/fiyat gösterimi ve konumu, çizgi kalınlığı, seviye bazında renk ve görünürlük; gün içi grafikte dönem değerleri günlük mumlardan.
- **Portföyüm:** istenen maliyet, miktar ve tarihle alış/satış işlemleri; ortalama maliyet, potansiyel/günlük/gerçekleşen kâr-zarar, dağılım grafiği, nakit; pozisyonun maliyet çizgisi grafikte gösterilir.
- **Alarm penceresi:** kaynak (fiyat, RSI, günlük değişim, ortalama kesişimi) + işlem (kesişme, yukarı/aşağı kesişme, büyüktür, küçüktür) + değer veya EMA; "yalnızca bir kez / her seferinde", son kullanma tarihi, mesaj, bildirim kanalları.
- **Liste hareketleri:** kompakt tek satır, basılı tutunca menü (bayrak, bölüm ekle, taşı, alarm, işlem, kaldır), sola kaydırınca hızlı düğmeler.
- **Temel analiz:** genişletilmiş oranlar, İş Yatırım kaynaklı mali tablolar (bilanço, gelir tablosu, nakit akışı; çeyreklik/yıllık) ve KAP bildirimleri.
- **Akış:** fiyatlar (BIST, döviz, emtia, küresel endeksler) doğrudan tarayıcıdan tek istekle alınır ve Worker kotası harcamaz: listelerim, portföy ve açık grafikler 2 saniyede bir, izlenen diğer semboller 6 saniyede bir, kapalı piyasalar dakikada bir yenilenir. Grafiğin son mumu güncel fiyatı izler; mum verisi etkin panelde 8 saniyede bir (değişim yoksa 32 saniyeye kadar seyrelerek) yoklanır.
- **Bölmeler ve dokunma:** ana grafik ile indikatör bölmeleri arasındaki tutamaç sürüklenerek yükseklik ayarlanır; her bölmede yukarı taşı, kaldır, daralt ve büyüt düğmeleri; iki parmakla yakınlaştırma/uzaklaştırma.
- **Piyasa sekmesi:** endeks/döviz/emtia şeridi, yükselen-düşen sayısı, en çok yükselen/düşen/işlem gören, faiz ve tahvil, sektör performansı; ısı haritası (endeks seçimli, tam ekran); bilanço ve temettü takvimi; piyasa haberleri; döviz çevirici ve çapraz kurlar.
- **Analiz sekmesi:** teknik özet (5 dk–aylık; osilatör ve hareketli ortalama tabloları, Al/Sat/Nötr göstergeleri), günlük pivot tablosu, analist hedef fiyatı; BIST hisselerinde temel özet, mali tablolar, temettü ve sermaye artırımı geçmişi, KAP bildirimleri ve şirket haberleri.
- **Risk ve fırsat araçları:** pozisyon büyüklüğü ve işlem planı (sabit risk, ATR stop, Kelly, R hedefleri, alarm kurma), düşüş devre kesici (haftalık/aylık kayıp ve zarar serisi), piyasa genişliği puanı, BIST 100 dağıtım ve takip günleri, VCP kırılım taraması, hazır değer + temettü taramaları. Yöntemler tradermonty/claude-trading-skills (MIT) reposundaki becerilerden BIST'e uyarlanmıştır.
- **Çizim menüsü:** çizime dokununca renk, kalınlık, düz/kesikli, kilit ve sil düğmeleri; üç noktadan alarm ekle, öne getir/arkaya gönder, klonla, gizle ve nesne ağacı. Tek parmakla grafik yatay ve dikey serbestçe kaydırılır.
- **Dokunmatik çizim:** telefonda nokta, parmağın üstündeki halkaya konur; mıknatıs açıkken mumun en yakın açılış/yüksek/düşük/kapanış değerine yapışır ve fiyat ile tarih üstte gösterilir. Çizim ayarları penceresi: stil, metin, koordinatlar ve zaman dilimine göre görünürlük. Araç çubuğunda son kullanılan araçlar.
- **Sola / sağa uzat:** trend çizgisine dokununca çıkan çubuktaki ok düğmeleriyle (veya üç nokta menüsünden) çizgi sola, sağa ya da iki yana grafik kenarına kadar uzatılır.
- **İşlem günlüğü ve disiplin:** alışta stop, hedef, kurulum ve tez kaydı; kaydetmeden önce işlem riski, pozisyon payı, toplam açık risk, devre kesici ve zarar sonrası bekleme kontrolü; Portföy → Günlük sekmesinde açık pozisyonların planı ve R katı; VCP taramasında giriş/stop/hedef ve miktar içeren işlem planı.
- **Performans raporu:** Portföy → Rapor sekmesinde kapanmış işlemlerden kazanma oranı, beklenti, kâr faktörü, R katları, işlem içi en iyi/en kötü nokta (MFE/MAE); kuruluma, çıkış nedenine ve kurallara uyuma göre döküm; alışkanlık değerlendirmesi.
- **Hazır strateji taramaları:** Tarama → Hazır Stratejiler sekmesinde momentum patlaması, satış tükenişi (çekiç), bilanço sonrası güç (A–D notu), aşırı uzama uyarısı ve CANSLIM uyarlaması; her adayda puan, gerekçe ve işlem planı.
- **Piyasa duruşu:** Piyasa → Duruş sekmesinde önerilen hisse oranı, tepe riski puanı, yükseliş trendindeki hisse oranı, sektör rotasyonu, güçlü/zayıf temalar ve makro göstergeler; sonuç işlem öncesi kontrole de yansır.
- **Strateji sağlamlık testi:** test sonucunun altındaki düğmeyle parametre duyarlılığı, maliyet stresi, dönemlere bölme, işlem sayısı ve getiri/düşüş oranından 0–100 güven puanı; BIST 100’e göre beta, alfa ve t değeri.
- **Pozisyon raporu (COT), çiftler, temettü gözetimi, VİOP:** Piyasa → Pozisyon sekmesinde vadeli piyasalarda fonların net pozisyonu ve kalabalık pozisyon uyarıları; Tarama → Çiftler sekmesinde sektör içi makas taraması; Günlük sekmesinde temettü hisseleri için uyarılar; Pozisyon ve Risk sekmesinde VİOP sözleşme adedi hesaplayıcı.
- **Çizim düzenleme (v1.24.0):** sola/sağa uzatma yatay parça, dikdörtgen ve Fibonacci araçlarında; dokunmatik ekranda seçili çizimin noktaları tutamaçla taşınır (nokta parmağın üstünde kalır, muma yapışır). Kurulum taramalarının eşikleri BIST 100 üç yıllık günlük veride sınandı.
- **Otomatik eşitleme (v1.25.0):** aynı senkron kodunu kullanan cihazlar uygulama açılırken ve uygulamaya geri dönüldüğünde birbirinin son halini alır; arka plana geçerken bekleyen değişiklik hemen gönderilir.
- **Kararlılık (v1.25.1):** eşitleme sonrası sürekli yenilenme döngüsü ve seans içinde yedeğin gönderilmemesi giderildi; beklenmeyen hatada yeniden başlatma ekranı gösterilir.
- **Portföy geliştirmeleri (v1.30.0):** Bugün sekmesi (günlük K/Z, stop/hedefe yaklaşanlar, yaklaşan tarihler); temettü ve bedelsizlerin bulunup portföye işlenmesi; BIST 100 ve dolar karşılaştırmalı getiri grafiği; tam yedek ve CSV işlem listesi alma/verme; iki cihazdaki değişiklikleri birleştiren eşitleme.
- **Hisse hikâyeleri ve sade arayüz (v1.31.0):** portföydeki hisseler için dokununca açılan hikâye kartları (durum ve son üç önemli KAP bildiriminin sade özeti); seyrek kullanılan işlemler menülerde, telefonda beş düğmeli gezinme ve tam ekran paneller.
- **Veri ve doğruluk (v1.31.1):** Yahoo'da olmayan semboller (ALTIN, DMLKT) İş Yatırım kapanışlarıyla açılır; oluşmakta olan mumun çoğalması, "1.000" girişinin 1 sayılması ve eşitlemede veri kaybı yolları giderildi.
- **Hız ve kararlılık (v1.32.0):** grafik cihazdaki son kayıtla anında (internetsiz de) açılır, yoklamada yalnızca son mumlar indirilir, sunucu yavaşsa 3 saniyede yedeğe geçilir ve bağlantı gelince kendiliğinden toparlanır; haftalık ve aylık grafikler her sembolde gerçek haftalık/aylık mum gösterir.
- **Sunucu taraflı alarmlar:** fiyat, RSI, günlük % değişim, EMA üstü/altı, EMA/SMA kesişimi, yatay çizgiye dokunma; VE/VEYA ile çoklu koşul. Alarmlar Cloudflare Worker'da saklanır, uygulama kapalıyken de Telegram'a gönderilir.
- **Çok koşullu tarama:** alan + operatör + değer satırları (ör. F/K < 10, RSI < 30), isimle kaydedilen filtreler.
- **Bulut senkronu:** listeler, çizimler, şablonlar, tarama filtreleri, Pine scriptleri ve sanal portföy "senkron kodu" ile yedeklenir ve başka cihazda geri yüklenir.
- **Strateji testi:** indikatör kurallarıyla al/sat, komisyon, toplam getiri, kazanma oranı, maksimum düşüş; işlemler grafikte işaretlenir.
- **Pine Script editörü:** PineTS ile tarayıcıda çalışır; `plot()` çıktıları grafiğe çizilir, `input()` değerleri ayarlardan değiştirilir, scriptler "Benim İndikatörlerim" altında saklanır.

## Geliştirme
```bash
npm ci
npm run dev
npm run build
```

## Veri ve Cloudflare Worker
Tarayıcıda Yahoo Finance CORS engeli vardır. Uygulama sırayla şu kaynakları kullanır:
1. **Android APK:** istekler native HTTP ile doğrudan gider.
2. **Kendi Worker'ı (varsayılan):** `worker/` klasörü `deploy-worker.yml` ile Cloudflare'e deploy edilir; adresi derleme sırasında otomatik bulunur. Aynı Worker alarmları (KV + 5 dakikalık tek cron) ve bulut senkronunu da sunar.
3. **Yedekler:** Worker yanıt vermezse genel CORS proxy'leri ve yaklaşık 15 dakikada bir üretilen anlık görüntü (`data/`) kullanılır; ekranda uyarı ve "⏱ gecikmeli" etiketi görünür.

Gerekli repo secret'ları: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` ("Edit Cloudflare Workers" şablonu). Ücretsiz plan sınırlarına göre tasarlanmıştır: alarmlar toplu istekle kontrol edilir, KV'ye yalnızca alarm tetiklenince veya kullanıcı değişiklik yapınca yazılır.

Yahoo'nun BIST verisi kaynağında da yaklaşık 15 dakika gecikmelidir.

## Dağıtım
- **Web:** `main` dalına push → `.github/workflows/deploy-web.yml` → GitHub Pages. (Repo Ayarları → Pages → Source: *GitHub Actions*.)
- **APK:** `main` push veya manuel tetikleme → `.github/workflows/build-apk.yml` → `KingOfTrade_vX.Y.Z.apk` (GitHub release).
- **Worker:** `worker/` değişince → `.github/workflows/deploy-worker.yml` → Cloudflare Workers.

## Lisans
Bu repodaki kod MIT lisanslıdır. Pine Script editörü [PineTS](https://github.com/LuxAlgo/PineTS) (AGPL-3.0) kütüphanesini kullanır; bu yüzden derlenmiş uygulamanın dağıtımı AGPL-3.0 koşullarına tabidir (kaynak kodu bu repoda açıktır).
