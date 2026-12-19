(function () {
    'use strict';

    const STORAGE_KEY = 'hamburgSim_lang';
    const SUPPORTED = ['tr', 'en', 'de'];

    const DICT = {
        tr: {
            'app.title': '🚗 Hamburg Simülatörü',
            'menu.backToDrive': '✕ Sürüşe Dön',
            'menu.back': '← Geri',
            'menu.step1Label': 'Adım 1/2 · Mod Seçimi',
            'menu.step2PracticeLabel': 'Adım 2/2 · Bölge Seçimi',
            'menu.step2ExamLabel': 'Adım 2/2 · Senaryo Seçimi',
            'menu.chooseMode': 'Sürüş Modunu Seçin',
            'menu.modeDriveTitle': 'Pratik — Serbest Sürüş',
            'menu.modeDriveDesc': 'Hamburg sokaklarında trafik kuralları ve serbest sürüş pratiği',
            'menu.modeSupermanTitle': 'Pratik — Superman ile Keşif',
            'menu.modeSupermanDesc': 'Arabasız doğrudan haritada belirip uçarak şehri keşfet',
            'menu.modeExamTitle': 'Sınav Senaryoları Modu',
            'menu.modeExamDesc': 'Führerschein StVO sınav senaryoları ve hata denetimi',
            'menu.chooseRegionTitle': 'Başlangıç Bölgesi & Yarıçap Seçin',
            'menu.chooseSupermanRegionTitle': 'Superman Keşif Bölgesi & Yarıçap (2–3 km)',
            'menu.hamburgRegion': '📍 Hamburg Başlangıç Bölgesi',
            'menu.customLocationBtn': '🔍 Özel Konum Gir',
            'menu.radius': 'Yarıçap:',
            'menu.startDrive': '🚗 Sürüşe Başla',
            'menu.startSuperman': '🦸 Süpermen ile Başla',
            'menu.supLoading': '⏳ Bölge Yükleniyor...',
            'menu.supPickRegion': '📍 Önce Bölge Seçin',
            'menu.supWaitAddr': '🔍 Önce adres girin...',
            'menu.supRetry': '🔄 Bölgeyi Tekrar Yükle',
            'menu.supStatusPick': 'Lütfen keşfetmek istediğiniz bölgeyi ve yarıçapı seçin.',
            'menu.supStatusWaitAddr': 'Özel adres seçip ✓ Onayla butonuna basın.',
            'menu.supStatusReady': '✅ Bölge hazır: {label} ({rad} km)',
            'menu.supStatusLoading': '⏳ {label} ({rad} km) yükleniyor...',
            'menu.supStatusLoadingAddr': '⏳ Adres yükleniyor: {label} ({rad} km)...',
            'menu.selectedRegion': 'Seçili bölge',
            'menu.chooseScenarioTitle': 'Sınav Senaryosunu Seçin',
            'menu.scenarioLeftTurnTitle': 'Kavşakta Sola Dönüş (StVO § 9)',
            'menu.scenarioLeftTurnDesc': 'Karşı trafik, sinyal, omuz bakışı ve güvenli sola dönüş',
            'custom.title': '📍 Özel Konum Gir',
            'custom.placeholder': 'Cadde veya bölge yazın (örn. Moorgrund 50)...',
            'custom.confirm': '✓ Onayla',
            'custom.load': '📍 Yükle',
            'custom.loading': '⏳ Yükleniyor...',
            'custom.confirmed': '✅ Adres onaylandı: {label} — Yüklemek için "Yükle" butonuna basın.',
            'custom.loaded': '✅ Yüklendi: {label} ({rad} km)',
            'custom.loadingRegion': '⏳ Yükleniyor: {label} ({rad} km)...',
            'custom.loadFailed': '⚠️ Harita yüklenemedi: {label}. Tekrar deneyin.',
            'custom.close': 'Kapat',
            'toolbar.menu': 'Menü',
            'toolbar.camera': 'Kamera (C)',
            'toolbar.cameraAria': 'Kamera',
            'toolbar.soundOff': 'Sesi Kapat',
            'toolbar.soundOn': 'Sesi Aç',
            'toolbar.musicOff': 'Müziği Kapat',
            'toolbar.musicOn': 'Müziği Aç',
            'toolbar.map': 'Harita Aç / Kapat',
            'toolbar.weather': 'Gökyüzü / Hava Durumu',
            'toolbar.weatherSunny': '☀️ Güneşli',
            'toolbar.weatherCloudy': '☁️ Bulutlu',
            'toolbar.weatherSunset': '🌅 Gün Batımı',
            'toolbar.reset': 'Sıfırla',
            'hud.portraitHint': '📱 Daha rahat sürüş için telefonu yatay çevirin',
            'hud.uturn': 'U Dönüşü (U)',
            'hud.steerLeft': 'Sola Direksiyon',
            'hud.steerRight': 'Sağa Direksiyon',
            'hud.leftLane': 'Sol Şerit',
            'hud.rightLane': 'Sağ Şerit',
            'hud.brake': 'Fren',
            'hud.gas': 'Gaz',
            'hud.loadingMap': '⏳ Harita ve trafik levhaları yükleniyor...',
            'hud.streetLoading': 'Sokak yükleniyor...',
            'hud.mapLoading': 'Harita yükleniyor...',
            'hud.turnStraight': '⬆️ Düz Devam',
            'hud.turnLeft': '⬅️ İlk Soldan Dönülecek (İptal: A / ←)',
            'hud.turnRight': '➡️ İlk Sağdan Dönülecek (İptal: D / →)',
            'hud.signalLeft': 'SOL SİNYAL ✕',
            'hud.signalRight': 'SAĞ SİNYAL',
            'hud.startToast': '📍 Başlangıç: {label}',
            'hud.sideRoad': 'Yan Yol',
            'hud.serviceRoad': 'Otopark / Servis Yolu',
            'hud.catWarn': '🚨 GEFAHRENBREMSUNG! (Acil Durum Freni) — Yola Kedi Çıktı!',
            'hud.catWarnStop': '🚨 GEFAHRENBREMSUNG! (Acil Durum Freni) — Yola Kedi Çıktı! Frene sonuna kadar bas!',
            'hud.catWarnDone': '✅ GEFAHRENBREMSUNG Tamamlandı! (Acil Durum Freni) — Kedi geçene kadar bekle',
            'hud.zebraWarn': '🚶 Zebrastreifen (Yaya Geçidi) — Yayalara Dikkat!',
            'hud.ampelBlinkYellow': '⚠️ Gelbblinker',
            'hud.ampelBlinkRed': '🔴 Yanıp Sönen Kırmızı',
            'hud.ampelRed': 'Kırmızı',
            'hud.ampelRedYellow': 'Kırmızı + Sarı',
            'hud.ampelGreen': 'Yeşil',
            'hud.ampelYellow': 'Sarı',
            'hud.ampelArrowRight': ' • 🟢 Sağ Ok',
            'prio.priority': '🔶 Vorfahrtstraße (Z. 306) — Ana Yol Önceliği',
            'prio.priority_once': '⚠️ Vorfahrt (Z. 301) — Sadece Bu Kavşakta Öncelik',
            'prio.stop': '🛑 STOP — Tam dur! 3 sn bekle, yol boşsa geç',
            'prio.give_way': '🔻 Vorfahrt gewähren — Gelen varsa bekle',
            'prio.no_entry': '⛔ Verbot der Einfahrt — {detail} (Ters giriş yasak!)',
            'prio.baustelle': '🚧 Baustelle — 30 km/h ile yavaşla',
            'prio.autobahn': '🛣️ Autobahn (Zeichen 330.1) — Katılımda hızlan ve ayna/omuz kontrolü yap!',
            'prio.autobahn_end': '🛣️ Ende der Autobahn (Zeichen 330.2) — Şehir içi hıza in!',
            'prio.kraftfahrstrasse': '🚗 Kraftfahrstraße (Zeichen 331.1) — Min. 60 km/h',
            'prio.kraftfahrstrasse_end': '🚗 Ende der Kraftfahrstraße (Zeichen 331.2)',
            'prio.ausfahrt': '↗️ Ausfahrt (Zeichen 333) — Otoban Çıkışı (Çıkış şeridinde yavaşla)',
            'prio.ausfahrt_300': '📏 Ausfahrt 300 m (Zeichen 450) — Sağ şeride geç, çıkışa hazırlan!',
            'prio.ausfahrt_200': '📏 Ausfahrt 200 m (Zeichen 450) — Sağ şeritte kal, çıkış yaklaşıyor!',
            'prio.ausfahrt_100': '📏 Ausfahrt 100 m (Zeichen 450) — Şimdi sağ sinyali yak (D / →), 100 m sonra çıkış şeridi!',
            'prio.accel_lane': '🛣️ Einfädelungsstreifen (Hızlanma Şeridi) — Hızlan, ayna/omuz kontrolü yap ve katıl!',
            'prio.decel_lane': '↗️ Ausfädelungsstreifen (Yavaşlama Şeridi) — Ana yoldan ayrıldın, şimdi yavaşla!',
            'prio.richt_130': '🟦 Richtgeschwindigkeit 130 km/h — Tavsiye edilen otoban hızı',
            'prio.speed_end': '⚪ Hız Sınırı Sonu (Zeichen 282) — Richtgeschwindigkeit 130 km/h',
            'prio.rvl': '⚠️ Rechts vor Links — Sağdakine Yol Ver',
            'prio.gelbblinker': '⚠️ Gelbblinker — Rechts vor Links',
            'prio.signal': '🚦 Trafik Işığı (Ampel) — Işığa Göre Hareket Et',
            'prio.speed30_kita': '🧸 30 + Kindergarten (6-22h) — Çocuklara dikkat!',
            'prio.speed30_schule': '🏫 30 + Schule — Okul bölgesi (30 km/h)',
            'prio.speed30_krankenhaus': '🏥 30 + Krankenhaus — Hastane bölgesi',
            'prio.speed30_laerm': '🌙 30 + Lärmschutz (22-6h)',
            'prio.oncoming_left': '⚠️ Gegenverkehr — Sola dönüşte karşıdan gelene yol ver!',
            'prio.sperrflaeche_wait': '⏸️ Sperrfläche — Taralı alanın gerisinde bekle!',
            'prio.left_turn_yield': '⬅️ Karşıdan gelene yol ver!',
            'prio.zebra_yield': '🚶 Zebrastreifen (StVO § 26) — Yayaya yol ver!',
            'prio.cyclist_right': '🚲 Bisikletli geliyor! Sağa dönüşte yol ver!',
            'prio.roundabout': '🔄 Kreisverkehr — İçerideki araca yol ver! (Girerken sinyal verme)',
            'hud.mapLoaded': '✅ Harita yüklendi: {label}',
            'hud.mapLoadedDefault': '✅ Hamburg haritası yüklendi!',
            'hud.mapLoadError': '⚠️ Harita yüklenemedi. Tekrar deneyin.',
            'hud.downloadingOverpass': '🌐 Canlı Overpass\'tan indiriliyor ({r} km)...',
            'hud.preparingRegion': '⏳ Bölge hazırlanıyor ({lat}, {lon} — {r} km)...',
            'exam.time': '⏱️ SÜRE',
            'exam.dist': '📏 MESAFE',
            'exam.crit': '🔴 AĞIR',
            'exam.minor': '🟡 KÜÇÜK',
            'exam.retry': '🔄 Tekrar Dene',
            'exam.close': 'Kapat',
            'superman.takeoff': 'Havalan (Space)',
            'superman.land': 'Yere İn (Space)',
            'superman.up': 'Yüksel',
            'superman.down': 'Alçal',
            'superman.turbo': 'Turbo'
        },
        en: {
            'app.title': '🚗 Hamburg Simulator',
            'menu.backToDrive': '✕ Back to Drive',
            'menu.back': '← Back',
            'menu.step1Label': 'Step 1/2 · Mode Selection',
            'menu.step2PracticeLabel': 'Step 2/2 · Region Selection',
            'menu.step2ExamLabel': 'Step 2/2 · Scenario Selection',
            'menu.chooseMode': 'Select Driving Mode',
            'menu.modeDriveTitle': 'Practice — Free Drive',
            'menu.modeDriveDesc': 'Traffic rules and free driving practice on Hamburg streets',
            'menu.modeSupermanTitle': 'Practice — Superman Discovery',
            'menu.modeSupermanDesc': 'Spawn directly on the map without a car and fly to explore',
            'menu.modeExamTitle': 'Exam Scenarios Mode',
            'menu.modeExamDesc': 'Führerschein StVO exam scenarios and violation audit',
            'menu.chooseRegionTitle': 'Select Start Region & Radius',
            'menu.chooseSupermanRegionTitle': 'Superman Discovery Region & Radius (2–3 km)',
            'menu.hamburgRegion': '📍 Hamburg Start Region',
            'menu.customLocationBtn': '🔍 Enter Custom Location',
            'menu.radius': 'Radius:',
            'menu.startDrive': '🚗 Start Driving',
            'menu.startSuperman': '🦸 Start as Superman',
            'menu.supLoading': '⏳ Loading Region...',
            'menu.supPickRegion': '📍 Select a Region First',
            'menu.supWaitAddr': '🔍 Enter an address first...',
            'menu.supRetry': '🔄 Retry Loading Region',
            'menu.supStatusPick': 'Please select the region and radius you want to explore.',
            'menu.supStatusWaitAddr': 'Choose a custom address and press ✓ Confirm.',
            'menu.supStatusReady': '✅ Region ready: {label} ({rad} km)',
            'menu.supStatusLoading': '⏳ Loading {label} ({rad} km)...',
            'menu.supStatusLoadingAddr': '⏳ Loading address: {label} ({rad} km)...',
            'menu.selectedRegion': 'Selected region',
            'menu.chooseScenarioTitle': 'Select Exam Scenario',
            'menu.scenarioLeftTurnTitle': 'Left Turn at Intersection (StVO § 9)',
            'menu.scenarioLeftTurnDesc': 'Oncoming traffic, indicator, shoulder check and safe left turn',
            'custom.title': '📍 Enter Custom Location',
            'custom.placeholder': 'Type street or area (e.g. Moorgrund 50)...',
            'custom.confirm': '✓ Confirm',
            'custom.load': '📍 Load',
            'custom.loading': '⏳ Loading...',
            'custom.confirmed': '✅ Address confirmed: {label} — Press "Load" to start.',
            'custom.loaded': '✅ Loaded: {label} ({rad} km)',
            'custom.loadingRegion': '⏳ Loading: {label} ({rad} km)...',
            'custom.loadFailed': '⚠️ Could not load map: {label}. Try again.',
            'custom.close': 'Close',
            'toolbar.menu': 'Menu',
            'toolbar.camera': 'Camera (C)',
            'toolbar.cameraAria': 'Camera',
            'toolbar.soundOff': 'Turn sound off',
            'toolbar.soundOn': 'Turn sound on',
            'toolbar.musicOff': 'Turn music off',
            'toolbar.musicOn': 'Turn music on',
            'toolbar.map': 'Toggle Map',
            'toolbar.weather': 'Sky / Weather',
            'toolbar.weatherSunny': '☀️ Sunny',
            'toolbar.weatherCloudy': '☁️ Cloudy',
            'toolbar.weatherSunset': '🌅 Sunset',
            'toolbar.reset': 'Reset',
            'hud.portraitHint': '📱 Rotate phone to landscape for better driving',
            'hud.uturn': 'U-Turn (U)',
            'hud.steerLeft': 'Steer Left',
            'hud.steerRight': 'Steer Right',
            'hud.leftLane': 'Left Lane',
            'hud.rightLane': 'Right Lane',
            'hud.brake': 'Brake',
            'hud.gas': 'Gas',
            'hud.loadingMap': '⏳ Loading map and traffic signs...',
            'hud.streetLoading': 'Loading street...',
            'hud.mapLoading': 'Loading map...',
            'hud.turnStraight': '⬆️ Go Straight',
            'hud.turnLeft': '⬅️ Turn Left Ahead (Cancel: A / ←)',
            'hud.turnRight': '➡️ Turn Right Ahead (Cancel: D / →)',
            'hud.signalLeft': 'LEFT SIGNAL ✕',
            'hud.signalRight': 'RIGHT SIGNAL',
            'hud.startToast': '📍 Start: {label}',
            'hud.sideRoad': 'Side Street',
            'hud.serviceRoad': 'Parking / Service Road',
            'hud.catWarn': '🚨 EMERGENCY BRAKE! — Cat on the Road!',
            'hud.catWarnStop': '🚨 EMERGENCY BRAKE! — Cat on the Road! Brake hard!',
            'hud.catWarnDone': '✅ EMERGENCY BRAKE Complete! — Wait for the cat to pass',
            'hud.zebraWarn': '🚶 Pedestrian Crossing — Watch for Pedestrians!',
            'hud.ampelBlinkYellow': '⚠️ Flashing Amber',
            'hud.ampelBlinkRed': '🔴 Flashing Red',
            'hud.ampelRed': 'Red',
            'hud.ampelRedYellow': 'Red + Amber',
            'hud.ampelGreen': 'Green',
            'hud.ampelYellow': 'Amber',
            'hud.ampelArrowRight': ' • 🟢 Right Arrow',
            'prio.priority': '🔶 Vorfahrtstraße (Z. 306) — Priority Road',
            'prio.priority_once': '⚠️ Vorfahrt (Z. 301) — Priority at Next Intersection',
            'prio.stop': '🛑 STOP — Full stop! Wait 3s, proceed if clear',
            'prio.give_way': '🔻 Vorfahrt gewähren — Yield to oncoming traffic',
            'prio.no_entry': '⛔ Verbot der Einfahrt — {detail} (No entry!)',
            'prio.baustelle': '🚧 Roadworks — Slow down to 30 km/h',
            'prio.autobahn': '🛣️ Autobahn (Sign 330.1) — Accelerate & check mirrors/shoulder!',
            'prio.autobahn_end': '🛣️ End of Autobahn (Sign 330.2) — Slow to urban speed!',
            'prio.kraftfahrstrasse': '🚗 Kraftfahrstraße (Sign 331.1) — Min. 60 km/h',
            'prio.kraftfahrstrasse_end': '🚗 End of Kraftfahrstraße (Sign 331.2)',
            'prio.ausfahrt': '↗️ Ausfahrt (Sign 333) — Autobahn Exit (Slow on exit lane)',
            'prio.ausfahrt_300': '📏 Exit 300 m (Sign 450) — Keep right, prepare to exit!',
            'prio.ausfahrt_200': '📏 Exit 200 m (Sign 450) — Stay in right lane, exit approaching!',
            'prio.ausfahrt_100': '📏 Exit 100 m (Sign 450) — Signal right now (D / →), exit ahead!',
            'prio.accel_lane': '🛣️ Acceleration Lane — Accelerate, check mirrors/shoulder & merge!',
            'prio.decel_lane': '↗️ Deceleration Lane — Exited main road, slow down now!',
            'prio.richt_130': '🟦 Advisory Speed 130 km/h — Recommended Autobahn speed',
            'prio.speed_end': '⚪ End of Speed Limit (Sign 282) — Advisory 130 km/h',
            'prio.rvl': '⚠️ Rechts vor Links — Yield to the Right',
            'prio.gelbblinker': '⚠️ Flashing Amber — Yield to the Right (Rechts vor Links)',
            'prio.signal': '🚦 Traffic Light (Ampel) — Obey the Signal',
            'prio.speed30_kita': '🧸 30 + Kindergarten (6–22h) — Watch for children!',
            'prio.speed30_schule': '🏫 30 + School — School zone (30 km/h)',
            'prio.speed30_krankenhaus': '🏥 30 + Hospital — Hospital zone',
            'prio.speed30_laerm': '🌙 30 + Noise Control (22–6h)',
            'prio.oncoming_left': '⚠️ Oncoming Traffic — Yield when turning left!',
            'prio.sperrflaeche_wait': '⏸️ Hatched Area — Wait behind the marked area!',
            'prio.left_turn_yield': '⬅️ Yield to oncoming traffic!',
            'prio.zebra_yield': '🚶 Pedestrian Crossing (StVO § 26) — Yield to pedestrian!',
            'prio.cyclist_right': '🚲 Cyclist approaching! Yield when turning right!',
            'prio.roundabout': '🔄 Roundabout — Yield to traffic inside! (No signal on entry)',
            'hud.mapLoaded': '✅ Map loaded: {label}',
            'hud.mapLoadedDefault': '✅ Hamburg map loaded!',
            'hud.mapLoadError': '⚠️ Could not load map. Please try again.',
            'hud.downloadingOverpass': '🌐 Downloading live from Overpass ({r} km)...',
            'hud.preparingRegion': '⏳ Preparing region ({lat}, {lon} — {r} km)...',
            'exam.time': '⏱️ TIME',
            'exam.dist': '📏 DIST',
            'exam.crit': '🔴 MAJOR',
            'exam.minor': '🟡 MINOR',
            'exam.retry': '🔄 Retry',
            'exam.close': 'Close',
            'superman.takeoff': 'Take Off (Space)',
            'superman.land': 'Land (Space)',
            'superman.up': 'Ascend',
            'superman.down': 'Descend',
            'superman.turbo': 'Turbo'
        },
        de: {
            'app.title': '🚗 Hamburg Simulator',
            'menu.backToDrive': '✕ Zurück zur Fahrt',
            'menu.back': '← Zurück',
            'menu.step1Label': 'Schritt 1/2 · Moduswahl',
            'menu.step2PracticeLabel': 'Schritt 2/2 · Gebietswahl',
            'menu.step2ExamLabel': 'Schritt 2/2 · Szenariowahl',
            'menu.chooseMode': 'Fahrmodus wählen',
            'menu.modeDriveTitle': 'Übung — Freie Fahrt',
            'menu.modeDriveDesc': 'Verkehrsregeln und freies Fahren auf Hamburgs Straßen üben',
            'menu.modeSupermanTitle': 'Übung — Superman-Erkundung',
            'menu.modeSupermanDesc': 'Ohne Auto direkt auf der Karte erscheinen und fliegend erkunden',
            'menu.modeExamTitle': 'Prüfungsszenarien',
            'menu.modeExamDesc': 'Führerschein-StVO-Prüfungsszenarien und Fehlerauswertung',
            'menu.chooseRegionTitle': 'Startgebiet & Radius wählen',
            'menu.chooseSupermanRegionTitle': 'Superman-Erkundungsgebiet & Radius (2–3 km)',
            'menu.hamburgRegion': '📍 Hamburger Startgebiet',
            'menu.customLocationBtn': '🔍 Eigenen Standort eingeben',
            'menu.radius': 'Radius:',
            'menu.startDrive': '🚗 Fahrt starten',
            'menu.startSuperman': '🦸 Als Superman starten',
            'menu.supLoading': '⏳ Gebiet wird geladen...',
            'menu.supPickRegion': '📍 Zuerst Gebiet wählen',
            'menu.supWaitAddr': '🔍 Zuerst Adresse eingeben...',
            'menu.supRetry': '🔄 Gebiet erneut laden',
            'menu.supStatusPick': 'Bitte wählen Sie das gewünschte Gebiet und den Radius.',
            'menu.supStatusWaitAddr': 'Eigene Adresse wählen und ✓ Bestätigen drücken.',
            'menu.supStatusReady': '✅ Gebiet bereit: {label} ({rad} km)',
            'menu.supStatusLoading': '⏳ {label} ({rad} km) wird geladen...',
            'menu.supStatusLoadingAddr': '⏳ Adresse wird geladen: {label} ({rad} km)...',
            'menu.selectedRegion': 'Ausgewähltes Gebiet',
            'menu.chooseScenarioTitle': 'Prüfungsszenario wählen',
            'menu.scenarioLeftTurnTitle': 'Linksabbiegen an Kreuzung (StVO § 9)',
            'menu.scenarioLeftTurnDesc': 'Gegenverkehr, Blinker, Schulterblick und sicheres Linksabbiegen',
            'custom.title': '📍 Eigenen Standort eingeben',
            'custom.placeholder': 'Straße oder Stadtteil eingeben (z. B. Moorgrund 50)...',
            'custom.confirm': '✓ Bestätigen',
            'custom.load': '📍 Standort laden',
            'custom.loading': '⏳ Wird geladen...',
            'custom.confirmed': '✅ Adresse bestätigt: {label} — Zum Laden auf „Standort laden“ klicken.',
            'custom.loaded': '✅ Geladen: {label} ({rad} km)',
            'custom.loadingRegion': '⏳ Wird geladen: {label} ({rad} km)...',
            'custom.loadFailed': '⚠️ Karte konnte nicht geladen werden: {label}. Erneut versuchen.',
            'custom.close': 'Schließen',
            'toolbar.menu': 'Menü',
            'toolbar.camera': 'Kamera (C)',
            'toolbar.cameraAria': 'Kamera',
            'toolbar.soundOff': 'Ton ausschalten',
            'toolbar.soundOn': 'Ton einschalten',
            'toolbar.musicOff': 'Musik ausschalten',
            'toolbar.musicOn': 'Musik einschalten',
            'toolbar.map': 'Karte ein-/ausblenden',
            'toolbar.weather': 'Himmel / Wetter',
            'toolbar.weatherSunny': '☀️ Sonnig',
            'toolbar.weatherCloudy': '☁️ Bewölkt',
            'toolbar.weatherSunset': '🌅 Sonnenuntergang',
            'toolbar.reset': 'Zurücksetzen',
            'hud.portraitHint': '📱 Für besseres Fahren Gerät ins Querformat drehen',
            'hud.uturn': 'Wenden (U)',
            'hud.steerLeft': 'Links lenken',
            'hud.steerRight': 'Rechts lenken',
            'hud.leftLane': 'Linke Spur',
            'hud.rightLane': 'Rechte Spur',
            'hud.brake': 'Bremse',
            'hud.gas': 'Gas',
            'hud.loadingMap': '⏳ Karte und Verkehrszeichen werden geladen...',
            'hud.streetLoading': 'Straße wird geladen...',
            'hud.mapLoading': 'Karte wird geladen...',
            'hud.turnStraight': '⬆️ Geradeaus',
            'hud.turnLeft': '⬅️ Links abbiegen (Abbrechen: A / ←)',
            'hud.turnRight': '➡️ Rechts abbiegen (Abbrechen: D / →)',
            'hud.signalLeft': 'BLINKER LINKS ✕',
            'hud.signalRight': 'BLINKER RECHTS',
            'hud.startToast': '📍 Start: {label}',
            'hud.sideRoad': 'Nebenstraße',
            'hud.serviceRoad': 'Parkplatz / Zufahrt',
            'hud.catWarn': '🚨 GEFAHRENBREMSUNG! — Katze auf der Fahrbahn!',
            'hud.catWarnStop': '🚨 GEFAHRENBREMSUNG! — Katze auf der Fahrbahn! Vollbremsung!',
            'hud.catWarnDone': '✅ GEFAHRENBREMSUNG abgeschlossen! — Warten, bis Katze vorbei ist',
            'hud.zebraWarn': '🚶 Zebrastreifen — Auf Fußgänger achten!',
            'hud.ampelBlinkYellow': '⚠️ Gelbblinker',
            'hud.ampelBlinkRed': '🔴 Rotes Blinklicht',
            'hud.ampelRed': 'Rot',
            'hud.ampelRedYellow': 'Rot + Gelb',
            'hud.ampelGreen': 'Grün',
            'hud.ampelYellow': 'Gelb',
            'hud.ampelArrowRight': ' • 🟢 Grüner Pfeil',
            'prio.priority': '🔶 Vorfahrtstraße (Z. 306) — Vorfahrt auf Hauptstraße',
            'prio.priority_once': '⚠️ Vorfahrt (Z. 301) — Vorfahrt an der nächsten Kreuzung',
            'prio.stop': '🛑 STOP — Vollständig halten! 3 Sek. warten, dann weiter',
            'prio.give_way': '🔻 Vorfahrt gewähren — Querverkehr beachten',
            'prio.no_entry': '⛔ Verbot der Einfahrt — {detail} (Einfahrt verboten!)',
            'prio.baustelle': '🚧 Baustelle — Auf 30 km/h verlangsamen',
            'prio.autobahn': '🛣️ Autobahn (Z. 330.1) — Beschleunigen, Spiegel & Schulterblick!',
            'prio.autobahn_end': '🛣️ Ende der Autobahn (Z. 330.2) — Innerorts-Tempo!',
            'prio.kraftfahrstrasse': '🚗 Kraftfahrstraße (Z. 331.1) — Mind. 60 km/h',
            'prio.kraftfahrstrasse_end': '🚗 Ende der Kraftfahrstraße (Z. 331.2)',
            'prio.ausfahrt': '↗️ Ausfahrt (Z. 333) — Autobahnausfahrt (Auf Ausfädelungsstreifen bremsen)',
            'prio.ausfahrt_300': '📏 Ausfahrt 300 m (Z. 450) — Rechts einordnen, Ausfahrt vorbereiten!',
            'prio.ausfahrt_200': '📏 Ausfahrt 200 m (Z. 450) — Rechts bleiben, Ausfahrt naht!',
            'prio.ausfahrt_100': '📏 Ausfahrt 100 m (Z. 450) — Jetzt rechts blinken (D / →), Ausfahrt in 100 m!',
            'prio.accel_lane': '🛣️ Einfädelungsstreifen — Beschleunigen, Spiegel/Schulterblick & einfädeln!',
            'prio.decel_lane': '↗️ Ausfädelungsstreifen — Hauptfahrbahn verlassen, jetzt verlangsamen!',
            'prio.richt_130': '🟦 Richtgeschwindigkeit 130 km/h — Empfohlenes Autobahntempo',
            'prio.speed_end': '⚪ Streckenverbot Ende (Z. 282) — Richtgeschwindigkeit 130 km/h',
            'prio.rvl': '⚠️ Rechts vor Links — Vorfahrt von rechts beachten',
            'prio.gelbblinker': '⚠️ Gelbblinker — Rechts vor Links beachten',
            'prio.signal': '🚦 Ampel — Lichtzeichen beachten',
            'prio.speed30_kita': '🧸 30 + Kindergarten (6–22h) — Auf Kinder achten!',
            'prio.speed30_schule': '🏫 30 + Schule — Schulzone (30 km/h)',
            'prio.speed30_krankenhaus': '🏥 30 + Krankenhaus — Krankenhauszone',
            'prio.speed30_laerm': '🌙 30 + Lärmschutz (22–6h)',
            'prio.oncoming_left': '⚠️ Gegenverkehr — Beim Linksabbiegen Vorrang gewähren!',
            'prio.sperrflaeche_wait': '⏸️ Sperrfläche — Vor der schraffierten Fläche warten!',
            'prio.left_turn_yield': '⬅️ Gegenverkehr durchlassen!',
            'prio.zebra_yield': '🚶 Zebrastreifen (StVO § 26) — Fußgängern Vorrang gewähren!',
            'prio.cyclist_right': '🚲 Radfahrer kommt! Beim Rechtsabbiegen Vorrang gewähren!',
            'prio.roundabout': '🔄 Kreisverkehr — Verkehr im Kreis hat Vorfahrt! (Bei Einfahrt nicht blinken)',
            'hud.mapLoaded': '✅ Karte geladen: {label}',
            'hud.mapLoadedDefault': '✅ Hamburg-Karte geladen!',
            'hud.mapLoadError': '⚠️ Karte konnte nicht geladen werden. Erneut versuchen.',
            'hud.downloadingOverpass': '🌐 Live von Overpass wird geladen ({r} km)...',
            'hud.preparingRegion': '⏳ Gebiet wird vorbereitet ({lat}, {lon} — {r} km)...',
            'exam.time': '⏱️ ZEIT',
            'exam.dist': '📏 STRECKE',
            'exam.crit': '🔴 SCHWER',
            'exam.minor': '🟡 LEICHT',
            'exam.retry': '🔄 Erneut versuchen',
            'exam.close': 'Schließen',
            'superman.takeoff': 'Abheben (Leertaste)',
            'superman.land': 'Landen (Leertaste)',
            'superman.up': 'Steigen',
            'superman.down': 'Sinken',
            'superman.turbo': 'Turbo'
        }
    };

    function detectInitialLang() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved && SUPPORTED.includes(saved)) return saved;
        } catch (_) {}
        const nav = String(navigator.language || '').toLowerCase();
        if (nav.startsWith('de')) return 'de';
        if (nav.startsWith('en')) return 'en';
        if (nav.startsWith('tr')) return 'tr';
        return 'tr';
    }

    let currentLang = detectInitialLang();

    function t(key, vars) {
        const table = DICT[currentLang] || DICT.tr;
        let str = (table && table[key] !== undefined) ? table[key] : (DICT.tr[key] !== undefined ? DICT.tr[key] : key);
        if (vars && typeof vars === 'object') {
            Object.keys(vars).forEach((k) => {
                str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(vars[k]));
            });
        }
        return str;
    }

    function applyTranslations(root) {
        const scope = root || document;
        if (document.documentElement) {
            document.documentElement.lang = currentLang;
        }
        scope.querySelectorAll('[data-i18n]').forEach((el) => {
            const key = el.getAttribute('data-i18n');
            if (key) el.textContent = t(key);
        });
        scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
            const key = el.getAttribute('data-i18n-placeholder');
            if (key) el.setAttribute('placeholder', t(key));
        });
        scope.querySelectorAll('[data-i18n-title]').forEach((el) => {
            const key = el.getAttribute('data-i18n-title');
            if (key) el.setAttribute('title', t(key));
        });
        scope.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
            const key = el.getAttribute('data-i18n-aria-label');
            if (key) el.setAttribute('aria-label', t(key));
        });
        scope.querySelectorAll('[data-i18n-tooltip]').forEach((el) => {
            const key = el.getAttribute('data-i18n-tooltip');
            if (key) el.setAttribute('data-tooltip', t(key));
        });
        scope.querySelectorAll('.lang-btn[data-lang]').forEach((btn) => {
            const isActive = btn.getAttribute('data-lang') === currentLang;
            btn.classList.toggle('is-active', isActive);
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
    }

    function setLang(lang) {
        const next = SUPPORTED.includes(lang) ? lang : 'tr';
        currentLang = next;
        try {
            localStorage.setItem(STORAGE_KEY, next);
        } catch (_) {}
        applyTranslations(document);
        window.dispatchEvent(new CustomEvent('hamburgSim:langchange', { detail: { lang: next } }));
    }

    function bindSwitcher() {
        applyTranslations(document);
        document.querySelectorAll('.lang-btn[data-lang]').forEach((btn) => {
            btn.addEventListener('click', () => {
                setLang(btn.getAttribute('data-lang'));
                btn.blur();
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindSwitcher);
    } else {
        bindSwitcher();
    }

    window.I18N = {
        getLang: () => currentLang,
        setLang,
        t,
        applyTranslations
    };
    window.t = t;
})();
