# hamburg-sim — Proje Hafızası

## Proje Özeti ve Amaç

`hamburg-sim`, Hamburg'daki gerçek OpenStreetMap verilerini kullanarak tarayıcıda çalışan 3D bir sürüş simülatörüdür. Odak; Almanya ehliyet sınavı (Führerschein) pratiği, StVO kuralları, yol işaretleri ve kavşak davranışıdır. Harita verisi Python'daki `pyosmium` filtresinden gelir; arayüz Three.js ile oluşturulur ve statik HTTP sunucusu üzerinden çalıştırılır. Proje kapsamındaki şehir/bölge adları Billstedt, Öjendorf ve Dulsberg'dir.

## Dosya Mimarisi ve Veri Akışı

- `pbf_filtrele.py`: `hamburg-latest.osm.pbf` dosyasını (veya `--pbf` ile verilen dosyayı) `HamburgFilter` ile işler. Varsayılan merkez `53.57961, 10.06056`, yarıçap `1.0 km`'dir. `apply_file(..., locations=True)` çağrısı koordinatları sağlar. `way()` yol, bisiklet yolu, bina, bina parçası ve ilgili POI'leri; `relation()` multipolygon bina/part dış ve iç halkalarını işler.
- Üretim çıktıları: `hamburg_osm.json` (merkez ve `elements`), `hamburg_pois.json` (merkez ve `pois`), `hamburg_signs.json`, `hamburg_lights.json`, `hamburg_trees.json`. Son üçü sırasıyla `verkehrszeichen*.zip`, `lichtsignalanlagen*.zip` ve `strassenbaumkataster*.zip` kaynaklarından filtrelenir. Bu dosyalar üretilmiş veridir; yalnızca açıkça istenirse yeniden üretin veya düzenleyin.
- `index.html`: UI/HUD, araç ve bölge seçimleri, Three.js r128, OrbitControls ve GLTFLoader CDN'lerini yükler. Klasik `<script>` etiketleri sırasıyla `signs.js`, `entities.js`, `building_detail.js`, `map.js`, `audit.js`, `nav.js`, `npc_ai.js`, `astra_audit.js`, `human_npcs.js`, `cyclists.js`, `left_turn_scenario.js` ve `main.js` dosyalarını yükler. Sıra önemlidir; `main.js` sonradan tanımlanan global API'leri kullanır.
- `style.css`: tam ekran canvas, kontrol paneli, HUD, sınav kartı ve hata modalı arayüz stilleri.
- `js/map.js`: OSM JSON yükleme/render, koordinat dönüşümü, `roadGraph`, yol/asfalt/şerit/işaretleme geometrileri, köprü kotları, bina/çatı, bisiklet yolu, POI/tabela/ağaç ve sinyal yerleşimi. `window.RENDER_LAYERS`, `window.navLandmarks`, `window.mandatorySigns`, `window.zebraCrossings` gibi paylaşılan veriler burada oluşturulur. `fetchOSMData()` bölge dosyasını, yoksa `./hamburg_osm.json` dosyasını `cache: 'no-store'` ile alır ve `data.center` değerini harita projeksiyonuna aktarır.
- `js/main.js`: Three.js sahnesi, renderer, oyuncu durumu, klavye/HUD, hareket ve animasyon (`animate()`), rota/sınav hedefleri ve simülasyon entegrasyonu. `window.SIM_CONFIG.enableFreeTraffic` varsayılanı `false`'tur.
- `js/entities.js`: oyuncu `.glb` yükleme (`loadCarModel`), otobüs durakları, NPC araç havuzu, kediler ve kuşlar. Araç seçeneğinin `data-rot-y` değeri `Box3` ölçümünden önce modele uygulanır; Volvo S60 seçeneği `Math.PI` (HTML'de `3.14159265`) kullanır.
- Yardımcı modüller: `signs.js` trafik ışıkları, tabela ve şerit/yaya geçidi işaretleri; `nav.js` Dijkstra tabanlı rota ve HUD; `building_detail.js` prosedürel cephe/çatı malzemeleri ve çatı detayları; `npc_ai.js` yaya/kedi/NPC etkileşimleri; `human_npcs.js` ve `cyclists.js` harita üzerinde NPC üretimi/güncellemesi; `left_turn_scenario.js` deterministik sola dönüş senaryosu; `audit.js` StVO sınavı, ihlal ve hata kartları; `astra_audit.js` sürekli otomatik denetim. Bu modüller sırasıyla `window.BuildingDetail`, `window.NpcAI`, `window.HumanNPCs`, `window.Cyclists`, `window.LeftTurnScenario` ve `window.AstraAudit` API'lerini sunar.
- `models/`: oyuncu/NPС `.glb` modelleri ve bus/model alt dizinleri. Model yön düzeltmesini tüm modellere değil, seçeneğe özel uygulayın.

## Koordinat Sistemi, Projeksiyon ve Three.js Eksen Kuralları

- `js/map.js` içindeki `latLonToXZ(lat, lon)`: `x = (lon - centerLon) * 66140`, `z = -(lat - centerLat) * 111320`. `x` doğu-batı, `z` kuzey-güney düzlemidir; Three.js'te `y` yükseklik eksenidir.
- Harita kodunun yedek merkezi `centerLat = 53.589691`, `centerLon = 10.103539`; yüklenen JSON'da `center.lat` ve `center.lon` varsa bu değerler değiştirilir. Bu yedek merkez, `pbf_filtrele.py` varsayılan merkeziyle aynı değildir; koordinat hatalarını incelerken verinin `center` alanını esas alın.
- Bina çatılarında en uzun kenardan `angle = Math.atan2(dz, dx)` hesaplanır; OBB yerel eksenlerine izdüşüm uygulanır ve çatı geometrisi Three.js eksen yönü için `rg.rotateY(-angle)` ile döndürülür. Mahya uzun OBB ekseni boyunca tutulur. İşaret değiştirip `+angle` kullanmayın.
- Araç yönü `Math.atan2(dx, dz)` konvansiyonunu kullanır. Model `rotY` ofsetini ölçekleme/konumlandırma ve sinyal lambası `Box3` hesabından önce uygulayın.

## Harita ve Geometri Kuralları (`js/map.js` & `pbf_filtrele.py`)

### Katmanlar ve yol geometrisi

- `LAYER_Y` / `RENDER_LAYERS` merkezi katman tablosu: `GROUND = -0.18`, `LANDUSE = -0.12`, `BIKE_LANE = -0.01`, `JUNCTION_FILL = 0.01`, `ROAD_ASPHALT = 0.025`, `ROAD_MARKINGS = 0.065`, `ROUTE_LINE = 0.10`, `BRIDGE_HEIGHT = 5.0`. `main.js`'teki yeşil zemin düzlemi (`plane.position.y = -0.18`) sıfırın altındadır (`polygonOffsetFactor: 2, polygonOffsetUnits: 2`); asfalt materyaline asla çizgileri yutan `polygonOffset` eklenmez, yalnızca en üstteki `ROAD_MARKINGS` negatif `polygonOffset` (`-1/-1`) kullanır. `PerspectiveCamera` `near = 0.5, far = 2200` korunur.
- İdealize yol motoru: `idealizeRoadPolyline` kavşaklar (`degree >= 3`) arasındaki `< 4 m` mikro düğümleri ve `< 8°` zig-zagları temizler; tüm asfalt/kavis üçgenleri yukarı bakan normalle (`pushUpwardTri` / `pushUpwardTriSloped`) üretilir ve keskin köşelerde `miter > 1.35 * halfW` durumunda düz `bevel` (pah) uygulanır.
- `buildJunctionCornerFillets` kavşak köşelerinde `R = clamp(8m .. 15m, max 0.48 * kenarUzunlugu)` ve `11` adımlı kuadratik Bézier dolgusu üretir; kapalı kavşak tabanı (`apron polygon`) kollar arası yeşil boşlukları kapatır.
- Eğimli yol düğümlerinde yatay köşe kapakları ve kavşak fillet'leri üretilmez (`meta.hasSlope` / yükselti kontrolleri). Köprü rampalarında yüzey ve çizgiler gerçek `y1`/`y2` değerlerini takip etmelidir.

### Köprü ve rampa sistemi

- `computeNodeElevations()` köprüyü yalnızca altından/üstünden `motorway`, `motorway_link`, `trunk`, `trunk_link` sınıfı bir araç yolu daha düşük `layer`'da geometrik olarak kesiyorsa `5.0 m` yüksekliğine çıkarır. Aynı OSM düğümünü paylaşan kesişimler alt geçiş sayılmaz.
- Nehir, kanal, demiryolu ve metro/U-Bahn/S-Bahn üstündeki yollar düz zemin yolu (`elev = 0`) olarak bırakılır; sahte alçak köprü duvarı (`isLowBridge`) üretilmez ve alttan geçen ray/metro/nehir çizilmez. Yükseltilmiş köprülerde levha ve trafik lambaları bağlı oldukları yol segmentinin/düğümünün gerçek `y` yüksekliğine oturtulur.
- Yükseltilmiş köprü kotu, çift yönlü düğüm komşuluğunda `RAMP_LEN = 95.0` ile `t = max(0, 1 - d / RAMP_LEN)` ve `t*t*(3 - 2*t)` smoothstep eğrisiyle yayılır; birden fazla kaynakta en yüksek kot korunur.

### Hamburg GeoJSON Levhaları & StVO İşaretlemeleri

- `data/regions/*.json` içindeki `d.signs` kayıtları yön/açı etiketi içermez; yönlendirme `computeSignRoadAlignment` / `computeStandardSignRotY` üzerinden yol segmentinden hesaplanır.
- `Z. 267 (no_entry)` yalnızca gerçekten `oneway=yes` olan yollarda ters girişe (`+T`) bakar (çift yönlü yollarda legal yöne dönük basılmaz); aynı direğe veya `5 m` içinde aynı yöne bakan çelişkili levhalar (`Z. 267` + `Z. 306`, `Z. 306` + `Z. 205/206`) filtrelenir.
- Kalın beyaz durma çizgisi (`Haltelinie`) yalnızca gerçek trafik ışığı (`isSignalNode`) veya `STOP (Z. 206)` düğümü önünde, kesikli geçit (`Furt`) yalnızca ışıklı kavşak veya gerçek OSM `crossing` önünde çizilir; düz yoldaki `turn:lanes` oklarının önüne sahte durma çizgisi konmaz (oklar durma çizgisinden `4.0 m`, yoksa kavşaktan `5.5 m` geride konumlanır).

### Binalar, çatılar ve bisiklet yolları

- `pbf_filtrele.py` bina `way`/`building:part` kayıtlarını ve `type=multipolygon` bina/part relation'larını dışa aktarır. Relation dış halkaları sentetik `type: "way"` öğesi olarak `geometry` ile; iç halkaları `holes` olarak yazılır. `renderMap()` `el.geometry` ve `el.holes` üzerinden `THREE.Shape`/`shape.holes` oluşturur; JSON'daki düğüm ID'lerinin tek başına yeterli olduğunu varsaymayın.
- Bina taban alanı Shoelace hesabıyla `areaM2` olarak bulunur. Yükseklik önceliği geçerli `tags.height` (en az `2.2 m`), `building:levels` (`3.2 m/kat`), sonra bina türü/alan varsayılanlarıdır. Örnekler: garaj/kulübe `2.8 m`, bungalow `3.2 m`, müstakil/ikiz/teras ev `4.8` veya `6.0 m`, retail/warehouse `5.5 m`, apartman/residential `10.5 m`, dormitory `13.5 m`; `building=yes` alan eşikleri `<45`, `<=170`, `<=500`, `>500 m²` için sırasıyla `2.8`, `5.2`, `11.0`, `9.5 m` kullanır.
- Müstakil ev çatısında `roofRise = max(1.8, min(2.8, lenV * 0.35))`; OBB eave payı her kenarda `0.125 m`'dir. Garaj/kulübe ve ticari/depo tipleri düz çatı sınıfındadır. Bina konturu, `height`/kat hesabı, UV/cephe materyali ve çarpışma kontrollerini değiştiren düzenlemelerde birbirini etkileyen kullanım yerlerini koruyun.
- Bisiklet yolu asfalt taşması, bisiklet/yol doğrultularının mutlak `dot` değeriyle ayrılır: `> 0.65` paralel taşmadır ve asfalt üstü `Radfahrerfurt` değildir; çapraz geçiş `<= 0.65` olabilir. Geçit kesikli çizgileri yalnızca yol kenarlarıyla sınırlı ve en az `2.5 m` uzunluğundaki asfalt içi aralıklar için üretilir. Kot karşılaştırması da yapılır.

## Sürüş Fiziği, Trafik ve StVO Kuralları (`js/main.js` & `js/entities.js`)

- `roadGraph` yönlü `neighbors`/`incoming` kenarlarıyla navigasyon ve sürüş için kullanılır. Oyuncu kenar boyunca `edgeDist` ve `speed` ile ilerler; `pickNextEdge()` dönüş niyetini ve yön vektörü skorlarını değerlendirir. Normal sağ/sol kol eşikleri `rightDot > 0.42` / `< -0.42`, `fwdDot > -0.5`; `_link` sağ bağlantı için `rightDot > 0.15` korunur. Gerçek dönüş adayı yoksa varsayılan devam seçimi sürücü niyetini kendiliğinden tüketmemelidir.
- Araç dönüşleri ham kavşak merkezine değil şeritten şeride kuadratik Bézier yayıyla yapılır (`startCornerTurn`); `*_link` ayrılma kollarında (`|angle| > 0.15`) gerekirse çıkış zincirinde ilerlenerek ters yöne kırılma (ör. sağa dönüşte sola zıplama) engellenir ve tüm açı geçişleri `shortestAngleDiff` (`[-π, π]`) kullanır. Dönüşsüz kenar geçişlerinde `currentLatOffset` aracın mevcut pozisyonu yeni kenara projekte edilerek yumuşak başlatılır.
- Otoyol katılım şeridi `motorway_link -> motorway` bağlamında üretilir: `ACCEL_LEN = 240 m`, `ACCEL_TAPER_LEN = 55 m`, `solidMergeLen = 18 m`. Otoyol çıkış yavaşlama şeridi `DECEL_LEN = 160 m`, taper `40 m`'dir. Katılımın son `40 m`'sinde `targetYaw` otoyol yönüne yumuşakça yaklaşır. `onAuxAccelLane` boyunca `Zeichen 295` düz çizgi ihlalini engelleyen kontrolü koruyun.
- Köprü eğiminde araç `y` ve `rotation.x` değerleri kenarın `y1`/`y2` kotundan hesaplanır. `animate()` içinde eğime bağlı yapay hız çarpanı yoktur; pitch hesabını hız sürtünmesiyle birleştirmeyin. Hız değişimleri hedef hız, dönüş, fren ve etkileşim kurallarıyla yapılır.
- `entities.js` içindeki NPC trafik havuzu 12 araçlık yapı kullanır; modeller `TRAFFIC_MODELS` listesinden yüklenir. `js/signs.js` tabela, trafik ışığı, yön oku, şerit oku ve yaya geçidi çizimlerini sağlar. `audit.js` sınav oturumu/ihlalleri; `npc_ai.js` yaya/kedi/NPC etkileşimini; `left_turn_scenario.js` kontrollü sola dönüş eğitimini yönetir.
- `followCamera` takip yaw'ını zaman tabanlı yumuşatır; serbest kamera ayrı kontrollerle çalışır. `nav.js` `findShortestPath()` ve koordinat hedefli Dijkstra aramasıyla rota kurar. `astra_audit.js` simülasyon durumundan denetim raporu üretir.

## Güncel Mimari, Özel Konum, Menü ve HUD Düzeni

### Harita & Özel Konum Yükleme

- Hibrit yükleme akışı: hazır bölgeler `./data/regions/*.json` yerel dosyalarından, özel konumlar ise ayrılmış `#custom-location-modal` (`Onayla` → `Yükle`) üzerinden canlı Overpass API ile yüklenir.
- `loadLocalHamburgOsmFiltered(lat, lon, radiusKm)` hedef `(lat, lon)` noktasına en yakın sürülebilir yol düğümü `<= 0.25 km` (`250 m`) değilse `null` döndürür; böylece uzak kenardaki yollar yerine `fetchOverpassWithMirrors()` devreye girer.
- `fetchOverpassWithMirrors()` `5` turlu ayna rotasyonu ve `1.2s–2.5s` arası artan bekleme ile sessiz auto-retry uygular (`AbortSignal` ile iptal edilebilir). `#custom-loc-radius` varsayılanı `1.0 km` olup (`0.5–2.0 km` arası) Overpass `overRadius` değeriyle birebir senkronize edilir ve `snapInitialSpawnToCoords()` başlangıcı seçili adrese sabitler.

### Menü & Direct-Launch Akışı

- Lobi/menü 2 adımlıdır (`Adım 1/2 · Mod Seçimi`, `Adım 2/2 · Bölge / Senaryo Seçimi`); araç seçimi adımı (`#lobby-step-3`) ve menü içi `Kontroller` paneli kaldırılmıştır.
- Bölge veya senaryo seçildiğinde varsayılan tek araç (`./models/2019_volvo_s60.glb`, gizli `#car-model-select`) ile doğrudan simülasyon başlatılır (`launchFromLobbyTree()`). Kullanılmayan `.glb` model dosyaları şimdilik korunur.

### HUD & Kontrol Mimarisi

- **Üst Sağ 6'lı Yuvarlak İkon Çubuğu (`#top-right-toolbar`):** Menü (`#info-toggle-btn`) · Kamera (`#hud-camera-btn`, yalnızca Araba modunda görünür) · Ses (`#hud-sound-btn`) · Harita (`#hud-map-btn`) · Gökyüzü (`#hud-weather-btn`: Güneşli/Bulutlu/Gün Batımı) · Reset (`#hud-reset-btn`). İkinci kare reset/kamera butonları kaldırılmıştır; tek `#hud-reset-btn` hem Araba hem Superman modunda görünür.
- **Sol Üst & Minimap:** Dijital ekranlı oto teyp (`#left-hud-dock` / `js/cassette.js`) ve `N` pusulalı yuvarlak minimap (`#minimap-canvas`, `border-radius: 50%`).
- **Araba (Drive) Modu Mobil HUD:** Sol altta `◀` (`arrowleft`) / `▶` (`arrowright`) yön butonları ve hemen üstünde tek tetiklemeli `#touch-uturn-btn` (U Dönüşü); sağ altta Fren (`s`) + Gaz (`w`) pedalları; şerit butonları (`f`/`g`) yalnızca 2+ şeritli yollarda (`.is-multi-lane`) görünür; 360° joystick Araba modunda gizlidir; hız göstergesi (`#bottom-right`) alt-ortada yalnızca görsel kompakt rozettir; omuz bakışı (`z`/`x`) buton yerine canvas üzerinde yatay kaydır-tut (swipe-and-hold) ile çalışır.
- **Superman Modu Mobil HUD:** Sol altta tekil 360° joystick (`#sim-joystick-wrap`); sağ altta 2×2 aksiyon bloğu (`#superman-land-btn`, `⚡`, `▲`, `▼`). Yerde yürürken `▲` ve `▼` gizlidir, havadayken `.superman-flying` sınıfıyla açılır.

## Overpass & Harita Veri Standardı

- **Tek Standart Şema:** Özel konumlarda Overpass API'den her zaman `[out:json]` ve standart OSM `elements` formatı kullanın; GeoJSON veya farklı bir özel şema kullanmayın. Yerel `data/regions/*.json` dosyaları ile Overpass çıktısı `{ center: { lat, lon, radiusKm }, elements: [...] }` yapısında birebir eşlenik tutulmalıdır.
- **Zorunlu 5 Katman (Asla Çıkarılamaz):** Hem `pbf_filtrele.py` hem `fetchOverpassWithMirrors()` sorgusu şu 5 katmanı eksiksiz içermek zorundadır:
  1. `highway` yol ağı (`way["highway"]` — ana yollar, sokaklar, bisiklet yolları, kavşaklar).
  2. Trafik kontrolleri (`node["highway"~"^(traffic_signals|stop|give_way|crossing|bus_stop)$"]` ve `node["traffic_sign"]`).
  3. Binalar (`way["building"]`, `way["building:part"]`).
  4. Su alanları (`way["natural"="water"]`, `relation["natural"="water"]`, `way["waterway"~"^(river|canal|stream)$"]`, `way["landuse"~"^(reservoir|basin)$"]`).
  5. Otobüs durakları (`highway=bus_stop`) ve temel ray/metro/oyun alanı katmanları (`railway`, `subway_entrance`, `station=subway`, `leisure=playground`).
- **Eşzamanlı Güncelleme Kuralı:** Yeni bir harita özelliği veya OSM etiketi eklendiğinde hem `pbf_filtrele.py` hem `js/main.js` içindeki Overpass sorgusu eşzamanlı güncellenmelidir. Gereksiz ağır POI'ler (tüm dükkânlar, çöp kutuları vb.) sorguya eklenmemelidir ("less is more").

## Kritik Uyarılar / Yapılmaması Gerekenler (Geçmiş Hata Tecrübeleri)

- `scene.environment` için global PMREM atamayın ve `ACESFilmicToneMapping`/yüksek exposure eklemeyin: çevresel yansıma tüm haritayı, binaları ve çimleri etkileyip parlaklığı bozabilir. Şu an sahne global environment ataması yapmıyor; renderer tone mapping değerlerini ayrıca değiştirmeyin.
- `followCamera`'ya sert yay/itme fiziği veya şerit sınırlarında ani yanal kuvvet eklemeyin. Yanal offset ve hedef yaw yumuşak geçişle güncellenir; ani düzeltme aracı yolun karşı tarafına sıçratabilir.
- Köprü eğimini yapay hız kaybına bağlamayın. Görsel pitch yalnızca kotu izlemelidir.
- Model yönünü global araç dönüşüne sabitlemeyin; Volvo gibi istisnalar HTML seçeneğindeki `data-rot-y` ile modele özel uygulanır. Ofset `Box3` ve sinyal lambası yerleşiminden önce uygulanmalıdır.
- Köprü kesişim/yükseklik filtrelerini, multipolygon `holes` desteğini ve bisiklet geçidi açı kontrolünü basitleştirirken önce mevcut kaynakta bunların kullandığı gerçek veri/katmanları takip edin. Geniş kapsamlı yeniden üretim, kullanıcı açıkça istemedikçe üretilmiş JSON/PBF/model dosyalarını değiştirmemelidir.

## Dokunulmaması Gereken Hassas Alanlar & Tasarım İlkesi

- **Dokunulmaması gerekenler:** `js/map.js` içindeki `pickNextEdge` / Y-ayrımı ve çıkmaz sokak yönelim mantığı, üretilmiş `data/regions/*.json` / `*.pbf` verileri, `pbf_filtrele.py` (açıkça istenmedikçe) ve `sw.js` içindeki harici origin (Overpass/Nominatim/CDN) atlama kuralı.
- **Tasarım ilkesi ("Less is more"):** Gereksiz karmaşıklıktan (ör. OSRM/Overpass koridor yükleme gibi) kaçının; mevcut stabil `main` mimarisini koruyun.

## Token Tasarrufu, Doğrulama & Çalışma Disiplini

- Yalnızca görevde belirtilen dosyalara bakıp düzenleyin; tüm repoyu gereksiz yere taramayın ve büyük dosyalarda görev dışı sistemlere dokunmayın.
- Her görev sonunda yalnızca değişen JS dosyalarında `node --check`, ardından `git diff --stat` ve `git diff --check` çalıştırın (`pbf_filtrele.py` değişirse `python3 -m py_compile pbf_filtrele.py`).
- Asla Playwright, tarayıcı veya yerel sunucu başlatmayın.
- Mevcut kullanıcı değişikliklerini geri almayın; dokümantasyon değişikliğinde gereksiz veri üretimi veya bağımlılık kurulumu yapmayın.
