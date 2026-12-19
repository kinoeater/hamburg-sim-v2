# Özel Konum (Overpass) — v2 Geliştirme Notları & Öğrenilenler

Bu belge, v1 lansmanı öncesinde geçici olarak gizlenen **Özel Konum (Overpass API)** özelliğinde elde edilen teknik tecrübeleri ve v2'de yeniden açarken dikkat edilmesi gereken kuralları özetler.

## 1. Standart Overpass Sorgusu & Veri Eşlenikliği
Yerel bölge JSON'ları (`data/regions/*.json`) ile birebir aynı şemayı korumak için:
- Format her zaman `[out:json]` (OSM `elements` dizisi) olmalı; GeoJSON'a geçilmemeli.
- Sorgudan asla çıkarılmayacak zorunlu 5 katman:
  1. `way["highway"]` (yol ağı + `name`, `maxspeed`, `oneway`, `lanes`, `turn:lanes`, `junction`)
  2. `node["highway"~"^(traffic_signals|stop|give_way|crossing|bus_stop)$"]` ve `node["traffic_sign"]`
  3. `way["building"]` / `way["building:part"]`
  4. `natural=water`, `waterway=river|canal|stream`, `landuse=reservoir|basin`
  5. `railway` / `leisure=playground` (varsa çevre detayları)

## 2. Güvenli Harita Geçişi (`validateOverpassData`)
- Eski harita sahnesi, Overpass yanıtı doğrulanmadan **asla** temizlenmemeli.
- `roads === 0` veya bozuk JSON gelirse mevcut harita korunmalı ve kullanıcıya uyarı gösterilmeli.
- Başarılı yüklemede konsola tek satırlık özet basılmalı:
  `[Overpass Check] { roads, buildings, signals, prioritySigns, water, busStops }`

## 3. Trafik İşaretleri (Kritik Bulgular)
- **Bölge JSON Hatası:** Özel konum aktifken (`window.preferredSpawnCoords.isCustomAddress === true`) eski yerel bölgenin `./regions/${regionId}_signs.json` dosyası çekilmemeli.
- **`hamburg_signs.json` Sınırı:** Kök dizindeki `hamburg_signs.json` tüm Hamburg'u değil, yalnızca Wandsbek/Barmbek (`53.57–53.58` / `10.04–10.07`) bölgesini kapsıyor. Bu nedenle özel konumda merkezden `<= 1200 m` mesafe filtresi uygulanmalı.
- **OSM Fallback (Yedek Tabela):** Resmi tabela sayısı azsa (`officialCount < 5`), Overpass `node` tabelalarına ek olarak `way` üzerindeki `maxspeed` ve `oneway=yes` etiketlerinden 3D tabela üretilmeli.
  - *Dikkat:* `60` levha sınırı 600+ yollu bölgelerde (ör. Sasel / Dannenrüsch) büyük caddeleri boş bırakıyor. Limit en az `250` olmalı ve yollar harita merkezine (`0, 0`) yakınlığa göre sıralanmalı.
- **v2 Hedefi:** Hamburg içindeki özel konumlar için canlı **Hamburg Geoportal WFS** üzerinden BBOX ile resmi tabela çekimi eklemek (OSM fallback yalnızca Hamburg dışı veya WFS hatasında devreye girmeli).

## 4. Test & Önbellek (Service Worker) Notu
- `js/map.js` veya `js/main.js` değişiklikleri test edilirken tarayıcı Service Worker'ı eski kodu sunabilir.
- Test öncesi **DevTools → Application → Service Workers → Bypass for network** (veya **Unregister**) + `Cmd + Shift + R` yapılmalı.
- Sessiz `.catch(() => {})` blokları yerine konsola anlamlı `[Signs Error]` / `[Signs Check]` logları basılmalı.
