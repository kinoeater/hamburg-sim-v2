# Hamburg Simülatörü — Kalıcı Proje Kuralları

## Görsel Katman Sırası (Z-Order)
- `RENDER_LAYERS = { GROUND: 0.000, CYCLEWAY: 0.008, FILLET: 0.014, ASPHALT: 0.015, MARKINGS: 0.025, BRIDGE_HEIGHT: 5.5 }`
- Tüm yol çizgileri, oklar ve geçitler `MARKINGS` (0.025) kullanır
- Köprü üzerinde: `RENDER_LAYERS.MARKINGS + bridgeYOffset`
- `cycleway` asla asfaltın veya `MARKINGS`'in üstüne çıkmaz

## Köprüler / Üst Geçitler
- `bridge=yes` veya `layer >= 1` → 5.5 m yüksekliğinde
- 25–35 m yumuşak rampa ile bağlanır
- Pillar yerleşimi: `!isInsideAnyBuilding && !isOnAnyRoad` (köprü ayakları ne binanın içine ne de alttan geçen yolun/şeridin ortasına düşer; sadece yeşil alana/refüje yerleşir)

## MVP Trafik Anahtarı (`SIM_CONFIG`)
- `SIM_CONFIG.enableFreeTraffic = false` (serbest sürüşte rastgele NPC kapalıdır; sadece Senaryo 3 kendi kontrollü araçlarını spawn eder)

## Tuş Atamaları
- `Q` = sol şerit, `E` = sağ şerit, `C` = kamera, `N` = mini harita
- `M` = radyo, `R` = reset, `U` = U dönüşü

## Sınav Başlangıçları
- Ana cadde çıkış kapısının ~25 m gerisinden
- Ana caddeye bakacak yönde
- Şerit okları görünecek pozisyonda
- `pickBestExitEdge()` algoritması uygular

## Veri Yenileme
- `pbf_filtrele.py` değişince: `rm -rf cache/*` + 🌍 Yükle
- `hamburg_osm.json` / `hamburg_signs.json` elle düzenlenmez

## Patch Kuralları
- Her patch öncesi `.bak` yedek
- Exact-string eşleşme, `[OK]`/`[FAIL]` raporu
- Patch scripti dosyayı baştan yazmaz
- İdempotent olmalı

## Sözdizimi Kontrolü
- Her JS dosyası için: `node --check js/*.js`
- Tarayıcı console'da SyntaxError / not defined yok

## Trafik Lambaları (Faz)
- 7s kırmızı → 1.5s kırmızı+sarı → 5.5s yeşil → 2s sarı (toplam 16s)
- Gelbblinker: sadece sarı yanıp söner → Rechts vor Links

## Hata Duraklatma (Scenario 3)
- `window.isPaused = true` → sadece render, fizik/NPC durur
- Klavye: sadece `Enter`/`Space` resume

## Dönüş Kuralları
- Sağ vektör (Three.js XZ): `rightX = -curDir.z, rightZ = curDir.x` (`rightDot > 0.25` = sağ, `< -0.25` = sol)
- Sağa dönüş: daire yayı, max 12 km/h, sağ kenar teğet
- Sola dönüş: Bezier, max 20 km/h, karşıdan gelene yol ver
- U dönüşü: `currentIsOneway` kontrolü

## Şerit Tutarlılığı
- Her zaman `laneIndexFromRight + getTargetLaneOffset()`
- Hardcoded offset sadece geçici (`resetCar`/`startCornerTurn`'da sıfırla)

## Otoyol Şeritleri
- Otoyollar (`motorway`/`motorway_link`/`trunk`): Asla enine durma çizgisi (Haltlinie) veya Furt çizilmez.
- Şerit sayısı 4→3 düştüğünde sol ana şeritler sabit kalır, sadece en sağdaki hızlanma şeridi 40–60 m boyunca üçgen (taper) gibi sönümlenir.

## Test Sonrası Kontrol Listesi
1. `node --check` tüm JS
2. Console hatasız
3. Harita + tabelalar yüklendi
4. Araç doğru yönde
5. `W/S/A/D/Q/E` çalışıyor
6. Değişen özellik test edildi
7. `localStorage` gerekirse temizlendi
