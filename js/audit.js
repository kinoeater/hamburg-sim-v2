// --- OTOMATİK HARİTA & TRAFİK DENETLEYİCİSİ (HEADLESS AUDIT) ---
window.runAutoAudit = function runAutoAudit(simSteps = 1500) {
    const report = {
        farSigns: [],
        busOffRoad: [],
        npcCollisions: 0,
        busClips: 0,
        deadlocks: 0,
        checkedJunctions: 0
    };

    // 1. STATİK TABELA DENETİMİ (Yoldan 3.5 m'den fazla kopuk tabelalar)
    if (typeof hamburgPrioritySigns !== 'undefined' && typeof findNearestRoadInfo === 'function') {
        hamburgPrioritySigns.forEach(s => {
            const nr = findNearestRoadInfo(s.x, s.z);
            if (nr && nr.dist > (nr.width / 2) + 3.5) {
                report.farSigns.push({
                    type: s.type,
                    x: Math.round(s.x),
                    z: Math.round(s.z),
                    distFromEdge: +(nr.dist - nr.width / 2).toFixed(1)
                });
            }
        });
    }

    // 2. OTOBÜS DURAĞI KONUM DENETİMİ
    if (typeof busStops !== 'undefined' && typeof findNearestRoadInfo === 'function') {
        busStops.forEach((st, i) => {
            if (!st.hasBus) return;
            const nr = findNearestRoadInfo(st.busX, st.busZ);
            if (nr && nr.dist > (nr.width / 2) + 0.5) {
                report.busOffRoad.push({ index: i, distFromCenter: +nr.dist.toFixed(1), roadHalfW: +(nr.width / 2).toFixed(1) });
            }
        });
    }

    // 3. HIZLANDIRILMIŞ TRAFİK DENETİMİ (Mevcut NPC'lerin anlık mesafe/kilitlenme kontrolü)
    if (typeof trafficCars !== 'undefined' && typeof roadGraph !== 'undefined') {
        report.checkedJunctions = roadGraph.size;
        const dt = 0.05;
        // Mevcut NPC konumlarını yedekle
        const backup = trafficCars.map(tc => ({
            fromId: tc.fromId, toId: tc.toId, edge: tc.edge, edgeLen: tc.edgeLen,
            edgeDist: tc.edgeDist, currentSpeed: tc.currentSpeed, stuckTimer: tc.stuckTimer || 0,
            x: tc.group.position.x, y: tc.group.position.y, z: tc.group.position.z, rotY: tc.group.rotation.y
        }));

        for (let step = 0; step < simSteps; step++) {
            for (let i = 0; i < trafficCars.length; i++) {
                const tc = trafficCars[i];
                if (!tc.fromId || !tc.toId || !roadGraph.has(tc.fromId) || !roadGraph.has(tc.toId)) continue;
                tc.edgeDist += Math.max(tc.currentSpeed || tc.baseSpeed || 8, 2) * dt;
                if (tc.edgeDist >= tc.edgeLen) {
                    const nextE = typeof pickTrafficEdgeFrom === 'function' ? pickTrafficEdgeFrom(tc.toId, tc.fromId) : null;
                    if (nextE && roadGraph.has(nextE.to)) {
                        tc.fromId = tc.toId;
                        tc.toId = nextE.to;
                        tc.edge = nextE;
                        tc.edgeLen = Math.max(1, nextE.len);
                        tc.edgeDist = 0;
                    }
                }
                const fn = roadGraph.get(tc.fromId), tn = roadGraph.get(tc.toId);
                if (!fn || !tn) continue;
                const r = Math.min(1, tc.edgeDist / Math.max(1, tc.edgeLen));
                const nh = Math.atan2(tn.x - fn.x, tn.z - fn.z);
                const off = Math.max(1.35, tc.laneOff || 1.45);
                tc.group.position.x = fn.x + (tn.x - fn.x) * r - Math.cos(nh) * off;
                tc.group.position.z = fn.z + (tn.z - fn.z) * r + Math.sin(nh) * off;
            }

            // Çarpışma ve otobüs teması say
            for (let i = 0; i < trafficCars.length; i++) {
                const a = trafficCars[i];
                for (let j = i + 1; j < trafficCars.length; j++) {
                    const b = trafficCars[j];
                    if (Math.hypot(a.group.position.x - b.group.position.x, a.group.position.z - b.group.position.z) < 3.6) {
                        report.npcCollisions++;
                    }
                }
                if (typeof busStops !== 'undefined') {
                    for (let b = 0; b < busStops.length; b++) {
                        const st = busStops[b];
                        if (!st.hasBus) continue;
                        if (Math.hypot(a.group.position.x - st.busX, a.group.position.z - st.busZ) < 3.0) {
                            report.busClips++;
                        }
                    }
                }
            }
        }

        // Yedekten geri yükle (oyun bozulmasın)
        trafficCars.forEach((tc, i) => {
            const b = backup[i];
            Object.assign(tc, { fromId: b.fromId, toId: b.toId, edge: b.edge, edgeLen: b.edgeLen, edgeDist: b.edgeDist, currentSpeed: b.currentSpeed, stuckTimer: b.stuckTimer });
            tc.group.position.set(b.x, b.y, b.z);
            tc.group.rotation.y = b.rotY;
        });
    }

    console.group('🧪 HAMBURG SİMÜLASYON OTOMATİK DENETİM RAPORU');
    console.log(`✅ Taranan yol düğümü: ${report.checkedJunctions}`);
    console.log(`⚠️ Yoldan kopuk tabela (>3.5m): ${report.farSigns.length}`, report.farSigns.slice(0, 10));
    console.log(`🚌 Kaldırıma taşan otobüs: ${report.busOffRoad.length}`, report.busOffRoad);
    console.log(`💥 Simüle edilen NPC-NPC yakın temas: ${report.npcCollisions}`);
    console.log(`🚌 Simüle edilen NPC-Otobüs teması: ${report.busClips}`);
    console.groupEnd();

    if (typeof showWarning === 'function') {
        showWarning(`🧪 Denetim bitti (F12 Konsol): ${report.farSigns.length} uzak tabela, ${report.busOffRoad.length} taşan otobüs`);
    }
    return report;
};

// Sürüş sırasında gerçek çarpışma olduğunda NPC'nin karar kara kutusunu yazdırır
window.logCollisionForensics = function logCollisionForensics(tc, info) {
    if (info && info.isCrossingPath === false && Math.abs(info.latP || 0) >= 1.75) return;
    if (window.AutoAudit && window.AutoAudit.active) {
        window.AutoAudit.recordCollision();
    }
    console.warn('🔍 KAZA KARA KUTUSU:', JSON.stringify({
        npcState: tc.state,
        npcSpeed: +(tc.currentSpeed || 0).toFixed(2),
        distNpcToNode: +(info.distNpcToNode || 0).toFixed(1),
        npcHasYieldSign: info.npcHasYieldSign,
        npcHasPriority: info.npcHasPriority,
        playerHasPriority: info.playerHasPriority,
        playerIsOnNpcRight: info.playerIsOnNpcRight,
        isCrossingPath: info.isCrossingPath,
        fwdP: +(info.fwdP || 0).toFixed(1),
        latP: +(info.latP || 0).toFixed(1)
    }));
};

// --- SINAV OTURUMU TAKİBİ & SONUÇ MODALI ---
const ERROR_STVO_REFERENCES = {
    RED_LIGHT: {
        stvo: 'StVO § 37 Abs. 2',
        title: 'Kırmızı Işık İhlali (Rotlichtverstoß)',
        desc: 'Kırmızı ışıkta durma çizgisini geçmek kesinlikle yasaktır; yeşil yanana kadar beklenmelidir.'
    },
    ZEBRA_VIOLATION: {
        stvo: 'StVO § 26 Abs. 1',
        title: 'Yaya Geçidi İhlali (Fußgängerüberweg)',
        desc: 'Yaya geçidinden geçmek isteyen veya geçen yayalara öncelik verilmeli ve gerekirse durulmalıdır.'
    },
    STOP_VIOLATION: {
        stvo: 'StVO § 41 (Zeichen 206)',
        title: 'STOP Tabelasında Durmama',
        desc: 'Halt! Vorfahrt gewähren (Zeichen 206) levhasında durma çizgisinde tekerlekler tamamen durdurulmalıdır.'
    },
    RVL_VIOLATION: {
        stvo: 'StVO § 8 Abs. 1',
        title: 'Rechts vor Links İhlali',
        desc: 'İşaretsiz eş düzey kavşaklarda sağdaki yoldan gelen araçlara her zaman geçiş önceliği tanınmalıdır.'
    },
    EINBAHN_ENTRY: {
        stvo: 'StVO § 41 (Zeichen 267)',
        title: 'Tek Yönlü Yola Ters Giriş (Verbot der Einfahrt)',
        desc: 'Girilmez işareti olan tek yönlü sokağa ters yönden giriş yapılamaz.'
    },
    EINBAHN_UTURN: {
        stvo: 'StVO § 9 / Zeichen 220',
        title: 'Tek Yönlü Yolda U Dönüşü',
        desc: 'Einbahnstraße üzerinde yön tersine çevrilemez ve U dönüşü yapılamaz.'
    },
    LEFT_TURN_NO_YIELD: {
        stvo: 'StVO § 9 Abs. 3',
        title: 'Sola Dönüşte Karşı Araca Yol Vermeme',
        desc: 'Sola dönerken karşı yönden düz gelen araçlara ve yayalara öncelik verilmelidir.'
    },
    ONCOMING_LANE: {
        stvo: 'StVO § 2 / § 41 (Zeichen 295)',
        title: 'Karşı Şerit / Düz Çizgi İhlali',
        desc: 'Sürekli çizgi (Zeichen 295) aşılamaz ve karşıdan gelen trafik şeridine geçilemez.'
    },
    SPEED_LIMIT: {
        stvo: 'StVO § 3 Abs. 3 / § 41 (Zeichen 274)',
        title: 'Hız Sınırı İhlali (Geschwindigkeitsüberschreitung)',
        desc: 'Geçerli azami hız sınırı aşılmamalı, 30\'luk bölgeler ve şantiyelerde hıza uyulmalıdır.'
    },
    NPC_COLLISION: {
        stvo: 'StVO § 1 Abs. 2 / § 4 Abs. 1',
        title: 'Takip Mesafesi / Çarpışma Tehlikesi',
        desc: 'Öndeki araçla güvenli takip mesafesi korunmalı ve hiçbir araca tehlikeli biçimde yaklaşılmamalıdır.'
    },
    MANDATORY_LANE: {
        stvo: 'StVO § 41 (Zeichen 297)',
        title: 'Zorunlu Yön Şeridi İhlali (Pfeilmarkierung)',
        desc: 'Yalnızca sağa veya sola dönüş oku bulunan şeritten kavşağa düz devam edilemez.'
    },
    GREEN_ARROW_NO_STOP: {
        stvo: 'StVO § 37 (Zeichen 720)',
        ref: 'StVO § 37 (Zeichen 720)',
        title: 'Grünpfeil İhlali — Durmadan Sağa Dönüş',
        desc: 'Grünpfeil ile sağa dönmeden önce durma çizgisinde tam durulmalıdır.',
        text: 'Grünpfeil ile sağa dönmeden önce durma çizgisinde tam durulmalıdır.'
    },
    PEDESTRIAN_VIOLATION: {
        stvo: 'StVO § 9(3)',
        ref: 'StVO § 9(3)',
        title: 'Dönüşte Yaya Önceliği İhlali',
        desc: 'Dönüş yapan araç, yeşil ışıkta geçen yayalara yol vermek zorundadır.',
        text: 'Dönüş yapan araç, yeşil ışıkta geçen yayalara yol vermek zorundadır.'
    },
    ONCOMING_YIELD_VIOLATION: {
        stvo: 'StVO § 9(3)',
        ref: 'StVO § 9(3)',
        title: 'Sola Dönüşte Karşı Araca Yol Vermeme (Gegenverkehr)',
        desc: 'Sola dönerken karşıdan düz gelen veya sağa dönen araçlara yol verilmelidir.',
        text: 'Sola dönerken karşıdan düz gelen veya sağa dönen araçlara yol verilmelidir.'
    },
    SPERRFLAECHE_VIOLATION: {
        stvo: 'StVO § 41 Abs. 1 (Zeichen 298)',
        ref: 'StVO § 41 Abs. 1 (Zeichen 298)',
        title: 'Sperrfläche (Taralı Alan) İhlali',
        desc: 'Sperrfläche (taralı alan) üzerinden geçmek, üzerinde durmak veya park etmek yasaktır.',
        text: 'Sperrfläche (taralı alan) üzerinden geçmek, üzerinde durmak veya park etmek yasaktır.'
    },
    MANDATORY_DIRECTION_VIOLATION: {
        stvo: 'StVO § 41 (Zeichen 209/211/214)',
        ref: 'StVO § 41 (Zeichen 209/211/214)',
        title: 'Zorunlu Yön Levhası / Şerit Oku İhlali',
        desc: 'Mavi zorunlu yön levhalarına ve yerdeki şerit oklarına uyulmalıdır.',
        text: 'Mavi zorunlu yön levhalarına ve yerdeki şerit oklarına uyulmalıdır.'
    },
    ZEBRA_YIELD_VIOLATION: {
        stvo: 'StVO § 26 Abs. 1',
        ref: 'StVO § 26 Abs. 1',
        title: 'Yaya Geçidi Öncelik İhlali (Zebrastreifen)',
        desc: 'Yaya geçidinde (Zebrastreifen) bekleyen veya geçen yayalara yol verilmelidir.',
        text: 'Yaya geçidinde (Zebrastreifen) bekleyen veya geçen yayalara yol verilmelidir.'
    },
    ZEBRA_OVERTAKE_VIOLATION: {
        stvo: 'StVO § 26 Abs. 3',
        ref: 'StVO § 26 Abs. 3',
        title: 'Yaya Geçidinde Sollama İhlali',
        desc: 'Yaya geçitlerinde sollama yapmak kesinlikle yasaktır.',
        text: 'Yaya geçitlerinde sollama yapmak kesinlikle yasaktır.'
    },
    CYCLIST_YIELD_VIOLATION: {
        stvo: 'StVO § 9 Abs. 3',
        ref: 'StVO § 9 Abs. 3',
        title: 'Sağa Dönüşte Bisikletliye Yol Vermeme',
        desc: 'Sağa dönerken aynı yönde düz giden bisikletlilere yol verilmelidir.',
        text: 'Sağa dönerken aynı yönde düz giden bisikletlilere yol verilmelidir.'
    },
    NO_SHOULDER_CHECK: {
        stvo: 'StVO § 9 Abs. 1',
        ref: 'StVO § 9 Abs. 1',
        title: 'Omuz Kontrolü (Schulterblick) Eksikliği',
        desc: 'Sağa dönüş öncesinde kör noktayı kontrol etmek için omuz kontrolü (Schulterblick) yapılmalıdır.',
        text: 'Sağa dönüş öncesinde kör noktayı kontrol etmek için omuz kontrolü (Schulterblick) yapılmalıdır.'
    },
    ROUNDABOUT_YIELD_VIOLATION: {
        stvo: 'StVO § 8 Abs. 1a',
        ref: 'StVO § 8 Abs. 1a',
        title: 'Dönel Kavşak Öncelik İhlali (Kreisverkehr)',
        desc: 'Dönel kavşağa (Kreisverkehr) girerken içerideki araçlara yol verilmelidir.',
        text: 'Dönel kavşağa (Kreisverkehr) girerken içerideki araçlara yol verilmelidir.'
    },
    ROUNDABOUT_ENTRY_SIGNAL_VIOLATION: {
        stvo: 'StVO § 8 Abs. 1a',
        ref: 'StVO § 8 Abs. 1a',
        title: 'Dönel Kavşağa Girerken Sinyal Yasağı',
        desc: 'Dönel kavşağa girerken sinyal yakılması yasaktır.',
        text: 'Dönel kavşağa girerken sinyal yakılması yasaktır.'
    },
    ROUNDABOUT_EXIT_SIGNAL_VIOLATION: {
        stvo: 'StVO § 9 Abs. 1',
        ref: 'StVO § 9 Abs. 1',
        title: 'Dönel Kavşaktan Çıkışta Sinyal Eksikliği',
        desc: 'Dönel kavşaktan çıkarken mutlaka sağ sinyal verilmelidir.',
        text: 'Dönel kavşaktan çıkarken mutlaka sağ sinyal verilmelidir.'
    }
};

function getSelectedExamMode() {
    const sel = document.getElementById('exam-mode-select');
    return (sel && sel.value) ? sel.value : 'uebung';
}

window.examSession = {
    active: false,
    mode: 'uebung',
    startTime: 0,
    distanceM: 0,
    criticalErrors: [],
    minorErrors: [],
    passed: true
};

const examErrorCooldowns = new Map();
let isPaused = false;
let pauseStartedAt = 0;
let resumeCountdown = 0;
let errorCountdownTimer = null;
let lastErrorSeverity = null;
let lastErrorMode = null;

window.isSimulationPaused = function isSimulationPaused() {
    return isPaused;
};

function formatExamDuration(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const min = String(Math.floor(s / 60)).padStart(2, '0');
    const sec = String(s % 60).padStart(2, '0');
    return `${min}:${sec}`;
}

function escapeExamHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getCurrentExamStreet() {
    if (typeof currentEdge !== 'undefined' && currentEdge && currentEdge.name) {
        return currentEdge.name;
    }
    const el = document.getElementById('street-hud');
    return (el && el.innerText) ? el.innerText.trim() : 'Bilinmeyen Sokak';
}

window.updateExamHUD = function updateExamHUD() {
    const bar = document.getElementById('exam-status-bar');
    const btn = document.getElementById('btn-exam-toggle');
    if (btn) {
        btn.innerText = window.examSession.active ? '⏹️ Sınavı Bitir' : '🏁 Sınavı Başlat / Bitir';
        btn.style.background = window.examSession.active ? '#dc2626' : '#1d4ed8';
    }
    if (!bar) return;
    if (!window.examSession.active) {
        bar.style.display = 'none';
        return;
    }
    bar.style.display = 'flex';
    const refNow = isPaused && pauseStartedAt > 0 ? pauseStartedAt : Date.now();
    const elapsedSec = Math.max(0, Math.floor((refNow - window.examSession.startTime) / 1000));
    const distKm = (window.examSession.distanceM / 1000).toFixed(2);
    const timeEl = document.getElementById('exam-hud-time');
    const distEl = document.getElementById('exam-hud-dist');
    const critEl = document.getElementById('exam-hud-crit');
    const minEl = document.getElementById('exam-hud-minor');
    if (timeEl) timeEl.innerText = formatExamDuration(elapsedSec);
    if (distEl) distEl.innerText = `${distKm} km`;
    if (critEl) critEl.innerText = String(window.examSession.criticalErrors.length);
    if (minEl) minEl.innerText = String(window.examSession.minorErrors.length);
};

window.showErrorCard = function showErrorCard(severity, code, message, entry) {
    if (errorCountdownTimer) {
        clearInterval(errorCountdownTimer);
        errorCountdownTimer = null;
    }
    isPaused = true;
    pauseStartedAt = Date.now();

    const mode = (window.examSession && window.examSession.mode) || getSelectedExamMode();
    lastErrorSeverity = severity;
    lastErrorMode = mode;

    const overlay = document.getElementById('error-overlay');
    const card = document.getElementById('error-card');
    const badgeEl = document.getElementById('error-severity-badge');
    const codeEl = document.getElementById('error-code');
    const titleEl = document.getElementById('error-title');
    const descEl = document.getElementById('error-description');
    const noteEl = document.getElementById('error-exam-note');
    const statsEl = document.getElementById('error-stats');
    const btnEl = document.getElementById('error-continue-btn');

    if (!overlay || !card || !btnEl) {
        isPaused = false;
        pauseStartedAt = 0;
        return;
    }

    const ref = ERROR_STVO_REFERENCES[code] || {
        stvo: 'StVO',
        title: message || code,
        desc: message || 'Trafik kuralı ihlali tespit edildi.'
    };
    const isHeavy = severity === 'critical';
    card.className = `error-card ${isHeavy ? 'heavy' : 'medium'}`;
    if (badgeEl) badgeEl.innerText = isHeavy ? '🔴 AĞIR HATA (Schwerer Fehler)' : '🟡 HAFİF HATA (Leichter Fehler)';
    if (codeEl) codeEl.innerText = `${code} • ${ref.stvo}`;
    if (titleEl) titleEl.innerText = ref.title;
    if (descEl) descEl.innerText = message && message !== ref.title ? `${message} — ${ref.desc}` : ref.desc;

    if (noteEl) {
        if (mode === 'uebung') {
            noteEl.innerText = "📚 Alıştırma (Übung): Bu hata puana işlenmedi. 20 saniye içinde otomatik devam edilecek (veya hemen 'Anladım'a basın).";
        } else if (mode === 'pruefung' && isHeavy) {
            noteEl.innerText = '🎯 Sınav (Prüfung): Ağır hata nedeniyle devam ettiğinde sınav doğrudan başarısız (NICHT BESTANDEN) olarak bitecektir.';
        } else if (mode === 'pruefung') {
            noteEl.innerText = '🎯 Sınav (Prüfung): Küçük hata kaydedildi (3 küçük hata sınavı sonlandırır).';
        } else {
            noteEl.innerText = '📊 Sınav Simülasyonu: Hata kaydedildi; sürüş sonunda tüm ihlaller listelenecektir.';
        }
    }

    if (statsEl) {
        const sec = entry ? entry.timeSec : 0;
        const st = entry ? entry.street : getCurrentExamStreet();
        statsEl.innerText = `⏱️ Süre: ${formatExamDuration(sec)} (${sec}. sn)  •  📍 Sokak: ${st}`;
    }

    overlay.style.display = 'flex';
    overlay.classList.add('active');

    resumeCountdown = 20;
    btnEl.disabled = false;
    btnEl.innerText = `Anladım, Devam Et (${resumeCountdown})`;

    errorCountdownTimer = setInterval(() => {
        resumeCountdown--;
        if (resumeCountdown > 0) {
            btnEl.innerText = `Anladım, Devam Et (${resumeCountdown})`;
        } else {
            clearInterval(errorCountdownTimer);
            errorCountdownTimer = null;
            btnEl.innerText = 'Anladım, Devam Et';
            btnEl.disabled = false;
            if (mode === 'uebung') {
                window.resumeAfterError();
            }
        }
    }, 1000);
};

window.resumeAfterError = function resumeAfterError() {
    if (!isPaused) return;
    const mode = lastErrorMode || (window.examSession && window.examSession.mode) || getSelectedExamMode();

    if (errorCountdownTimer) {
        clearInterval(errorCountdownTimer);
        errorCountdownTimer = null;
    }
    resumeCountdown = 0;

    const overlay = document.getElementById('error-overlay');
    if (overlay) {
        overlay.style.display = 'none';
        overlay.classList.remove('active');
    }

    if (pauseStartedAt > 0 && window.examSession && window.examSession.active) {
        window.examSession.startTime += (Date.now() - pauseStartedAt);
    }
    pauseStartedAt = 0;
    isPaused = false;

    if (mode === 'pruefung' && lastErrorSeverity === 'critical') {
        window.examSession.passed = false;
        window.finishExamSession();
    }
};

window.recordExamError = function recordExamError(severity, code, message) {
    if (!window.examSession || !window.examSession.active) return false;
    const now = Date.now();
    const errKey = String(code || 'UNKNOWN');
    const lastTs = examErrorCooldowns.get(errKey) || 0;
    if (now - lastTs < 6000) return false;
    examErrorCooldowns.set(errKey, now);

    const timeSec = Math.max(0, Math.round((now - window.examSession.startTime) / 1000));
    const entry = {
        timeSec,
        code: errKey,
        message: String(message || errKey),
        street: getCurrentExamStreet()
    };

    const mode = window.examSession.mode || getSelectedExamMode();
    if (mode !== 'uebung') {
        if (severity === 'critical') {
            window.examSession.criticalErrors.push(entry);
        } else {
            window.examSession.minorErrors.push(entry);
        }

        window.examSession.passed =
            window.examSession.criticalErrors.length < 1 &&
            window.examSession.minorErrors.length < 3;

        window.updateExamHUD();
    }

    window.showErrorCard(severity, errKey, entry.message, entry);
    return true;
};

window.closeExamResultModal = function closeExamResultModal() {
    const modal = document.getElementById('exam-result-modal');
    if (modal) modal.style.display = 'none';
};

window.startExamSession = function startExamSession() {
    if (errorCountdownTimer) {
        clearInterval(errorCountdownTimer);
        errorCountdownTimer = null;
    }
    isPaused = false;
    pauseStartedAt = 0;
    resumeCountdown = 0;
    const overlay = document.getElementById('error-overlay');
    if (overlay) {
        overlay.style.display = 'none';
        overlay.classList.remove('active');
    }

    examErrorCooldowns.clear();
    window.examSession = {
        active: true,
        mode: getSelectedExamMode(),
        startTime: Date.now(),
        distanceM: 0,
        criticalErrors: [],
        minorErrors: [],
        passed: true
    };
    window.closeExamResultModal();
    window.updateExamHUD();
    if (typeof showWarning === 'function') {
        const modeLabel = window.examSession.mode === 'uebung' ? 'Alıştırma (Übung)' : (window.examSession.mode === 'pruefung' ? 'Sınav (Prüfung)' : 'Sınav Simülasyonu');
        showWarning(`🏁 ${modeLabel} başladı! StVO kurallarına dikkat et.`);
    }
};

window.finishExamSession = function finishExamSession() {
    const hadSession = window.examSession.startTime > 0;
    const elapsedSec = hadSession ? Math.max(0, Math.round((Date.now() - window.examSession.startTime) / 1000)) : 0;
    window.examSession.active = false;
    window.examSession.passed =
        window.examSession.criticalErrors.length < 1 &&
        window.examSession.minorErrors.length < 3;
    window.updateExamHUD();

    const modal = document.getElementById('exam-result-modal');
    if (!modal) return window.examSession;

    const badge = document.getElementById('exam-result-badge');
    const stats = document.getElementById('exam-result-stats');
    const errList = document.getElementById('exam-result-errors');

    if (badge) {
        if (window.examSession.passed) {
            badge.innerText = '✅ BESTANDEN (Geçti)';
            badge.className = 'exam-badge passed';
        } else {
            badge.innerText = '❌ NICHT BESTANDEN (Kaldı)';
            badge.className = 'exam-badge failed';
        }
    }

    if (stats) {
        const distKm = (window.examSession.distanceM / 1000).toFixed(2);
        stats.innerHTML =
            `<div class="exam-stat-box"><span>⏱️ Toplam Süre</span><strong>${formatExamDuration(elapsedSec)}</strong></div>` +
            `<div class="exam-stat-box"><span>📏 Mesafe</span><strong>${distKm} km</strong></div>` +
            `<div class="exam-stat-box"><span>🔴 Ağır Hata</span><strong>${window.examSession.criticalErrors.length}</strong></div>` +
            `<div class="exam-stat-box"><span>🟡 Küçük Hata</span><strong>${window.examSession.minorErrors.length}</strong></div>`;
    }

    if (errList) {
        const combined = [
            ...window.examSession.criticalErrors.map(e => ({ ...e, severity: 'critical' })),
            ...window.examSession.minorErrors.map(e => ({ ...e, severity: 'minor' }))
        ].sort((a, b) => a.timeSec - b.timeSec);

        if (combined.length === 0) {
            errList.innerHTML = '<div class="exam-no-errors">🎉 Kusursuz sürüş! Kaydedilen hiçbir StVO ihlali yok.</div>';
        } else {
            errList.innerHTML = combined.map(e => {
                const isCrit = e.severity === 'critical';
                const tag = isCrit ? '🔴 Ağır' : '🟡 Hafif';
                const stvoRef = (ERROR_STVO_REFERENCES[e.code] && ERROR_STVO_REFERENCES[e.code].stvo) || 'StVO';
                return `<div class="exam-err-item ${isCrit ? 'crit' : 'minor'}">` +
                    `<div class="exam-err-meta"><span>${tag} • <b>${escapeExamHtml(stvoRef)}</b></span><span>⏱️ ${formatExamDuration(e.timeSec)} (${e.timeSec}. sn) • 📍 ${escapeExamHtml(e.street)}</span></div>` +
                    `<div class="exam-err-msg">${escapeExamHtml(e.message)}</div>` +
                    `</div>`;
            }).join('');
        }
    }

    modal.style.display = 'flex';
    return window.examSession;
};

window.retryExamSession = function retryExamSession() {
    window.closeExamResultModal();
    window.startExamSession();
};

window.toggleExamSession = function toggleExamSession() {
    if (window.examSession && window.examSession.active) {
        window.finishExamSession();
    } else {
        window.startExamSession();
    }
};

// --- 60 SANİYELİK OTONOM SÜRÜŞ & DENETİM RAPORLAYICISI (AutoAudit) ---
(function () {
    const violationCooldowns = new Map();

    function ensureBadgeEl() {
        let el = document.getElementById('auto-audit-badge');
        if (!el && document.body) {
            el = document.createElement('div');
            el.id = 'auto-audit-badge';
            el.style.cssText = [
                'position:fixed',
                'top:14px',
                'left:50%',
                'transform:translateX(-50%)',
                'z-index:10000',
                'display:none',
                'align-items:center',
                'gap:8px',
                'padding:7px 15px',
                'border-radius:999px',
                'background:rgba(15,23,42,0.92)',
                'color:#38bdf8',
                'border:1px solid rgba(56,189,248,0.65)',
                'font:700 13px/1.2 system-ui,-apple-system,sans-serif',
                'box-shadow:0 6px 20px rgba(0,0,0,0.4)',
                'pointer-events:none'
            ].join(';');
            document.body.appendChild(el);
        }
        return el;
    }

    function ensureReportOverlayEl() {
        let overlay = document.getElementById('auto-audit-report-overlay');
        if (!overlay && document.body) {
            overlay = document.createElement('div');
            overlay.id = 'auto-audit-report-overlay';
            overlay.style.cssText = [
                'position:fixed',
                'inset:0',
                'z-index:10002',
                'display:none',
                'align-items:center',
                'justify-content:center',
                'padding:20px',
                'background:rgba(15,23,42,0.86)',
                'backdrop-filter:blur(8px)',
                'font-family:system-ui,-apple-system,sans-serif'
            ].join(';');
            overlay.addEventListener('click', (ev) => {
                if (ev.target === overlay) overlay.style.display = 'none';
            });
            document.body.appendChild(overlay);
        }
        return overlay;
    }

    const AutoAudit = {
        duration: 60,
        active: false,
        elapsed: 0,
        collisions: 0,
        deadlocksResolved: 0,
        plannedRouteDistM: 0,
        violationsByCode: {},
        maneuversTested: {
            leftTurns: 0,
            rightTurns: 0,
            roundabouts: 0,
            redLightStops: 0,
            shoulderChecks: 0
        },
        minFps: 999,
        avgFpsSamples: [],
        distanceDriven: 0,

        updateBadge() {
            const el = ensureBadgeEl();
            if (!el) return;
            if (!this.active) {
                el.style.display = 'none';
                return;
            }
            const rem = Math.max(0, Math.ceil(this.duration - this.elapsed));
            el.style.display = 'flex';
            el.innerText = `🤖 Otonom Denetim: ${rem}s`;
        },

        start(durationSec = 60) {
            this.duration = Math.max(5, Number(durationSec) || 60);
            this.active = true;
            this.elapsed = 0;
            this.collisions = 0;
            this.deadlocksResolved = 0;
            this.plannedRouteDistM = 0;
            this.violationsByCode = {};
            this.maneuversTested = {
                leftTurns: 0,
                rightTurns: 0,
                roundabouts: 0,
                redLightStops: 0,
                shoulderChecks: 0
            };
            this.minFps = 999;
            this.avgFpsSamples = [];
            this.distanceDriven = 0;
            violationCooldowns.clear();

            const overlay = document.getElementById('auto-audit-report-overlay');
            if (overlay) overlay.style.display = 'none';

            this.updateBadge();
            if (typeof window.initAutoAuditRoute === 'function') {
                window.initAutoAuditRoute();
            } else if (typeof showWarning === 'function') {
                showWarning(`🤖 Otonom Denetim başladı (${this.duration}s) — Durdurmak için Shift+A`);
            }
            return this;
        },

        recordManeuver(type) {
            if (!this.active || !this.maneuversTested) return;
            if (Object.prototype.hasOwnProperty.call(this.maneuversTested, type)) {
                this.maneuversTested[type] += 1;
            }
        },

        recordViolation(code) {
            if (!this.active) return;
            const key = String(code || 'UNKNOWN');
            const now = Date.now();
            const last = violationCooldowns.get(key) || 0;
            if (now - last < 4000) return;
            violationCooldowns.set(key, now);
            this.violationsByCode[key] = (this.violationsByCode[key] || 0) + 1;
        },

        recordCollision() {
            if (!this.active) return;
            this.collisions += 1;
        },

        recordDeadlock() {
            if (!this.active) return;
            this.deadlocksResolved += 1;
        },

        tick(dt, speedVal = 0) {
            if (!this.active) return false;
            const safeDt = Math.max(0.001, Number(dt) || 0.016);
            this.elapsed += safeDt;
            this.distanceDriven += Math.abs(Number(speedVal) || 0) * safeDt;

            const fps = Math.min(240, 1 / safeDt);
            if (this.elapsed > 0.25) {
                if (fps < this.minFps) this.minFps = fps;
                this.avgFpsSamples.push(fps);
            }

            this.updateBadge();
            if (this.elapsed >= this.duration) {
                this.finish();
                return true;
            }
            return false;
        },

        finish() {
            if (!this.active && this.elapsed === 0) return null;
            this.active = false;
            this.updateBadge();

            if (typeof window.stopAutoAuditVehicle === 'function') {
                window.stopAutoAuditVehicle();
            }

            const avgFps = this.avgFpsSamples.length
                ? +(this.avgFpsSamples.reduce((a, b) => a + b, 0) / this.avgFpsSamples.length).toFixed(1)
                : 0;
            const minFpsVal = this.minFps < 999 ? +this.minFps.toFixed(1) : avgFps;
            const totalViolations = Object.values(this.violationsByCode).reduce((a, b) => a + b, 0);

            const summary = {
                durationSec: +this.elapsed.toFixed(1),
                distanceM: Math.round(this.distanceDriven),
                plannedRouteDistM: Math.round(this.plannedRouteDistM || 0),
                avgFps,
                minFps: minFpsVal,
                collisions: this.collisions,
                deadlocksResolved: this.deadlocksResolved,
                maneuversTested: {
                    leftTurns: (this.maneuversTested && this.maneuversTested.leftTurns) || 0,
                    rightTurns: (this.maneuversTested && this.maneuversTested.rightTurns) || 0,
                    roundabouts: (this.maneuversTested && this.maneuversTested.roundabouts) || 0,
                    redLightStops: (this.maneuversTested && this.maneuversTested.redLightStops) || 0,
                    shoulderChecks: (this.maneuversTested && this.maneuversTested.shoulderChecks) || 0
                },
                violationsByCode: { ...this.violationsByCode }
            };
            const singleLineJson = JSON.stringify(summary);

            console.group('🤖 OTONOM DENETİM RAPORU (AutoAudit)');
            console.table({
                'Süre (sn)': summary.durationSec,
                'Mesafe (m)': summary.distanceM,
                'Planlı Hedef Mesafesi (m)': summary.plannedRouteDistM,
                'Ortalama FPS': summary.avgFps,
                'Min FPS': summary.minFps,
                'Kaza Sayısı': summary.collisions,
                'Çözülen Kilitlenme': summary.deadlocksResolved,
                'Sola Dönüş': summary.maneuversTested.leftTurns,
                'Sağa Dönüş': summary.maneuversTested.rightTurns,
                'Dönel Kavşak': summary.maneuversTested.roundabouts,
                'Kırmızı Işık Duruşu': summary.maneuversTested.redLightStops,
                'Omuz Kontrolü': summary.maneuversTested.shoulderChecks,
                'Toplam StVO İhlali': totalViolations
            });
            if (totalViolations > 0) {
                console.table(summary.violationsByCode);
            }
            console.groupEnd();
            console.log('📋 OTONOM TEST RAPORU: ' + singleLineJson);

            const overlay = ensureReportOverlayEl();
            if (overlay) {
                const violRows = Object.entries(summary.violationsByCode);
                const violHtml = violRows.length === 0
                    ? '<div style="padding:10px 12px;border-radius:10px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.4);color:#6ee7b7;font-size:13px;">✅ Kusursuz sürüş — hiçbir StVO ihlali kaydedilmedi.</div>'
                    : violRows.map(([code, cnt]) => {
                        const ref = ERROR_STVO_REFERENCES[code];
                        const label = ref ? `${escapeExamHtml(code)} (${escapeExamHtml(ref.stvo)})` : escapeExamHtml(code);
                        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-radius:8px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);color:#fecaca;font-size:13px;"><span>${label}</span><strong>${cnt}</strong></div>`;
                    }).join('');

                const hasIssues = summary.collisions > 0 || totalViolations > 0;
                const borderCol = hasIssues ? '#f59e0b' : '#10b981';

                overlay.innerHTML = `
                    <div style="width:100%;max-width:580px;background:#0f172a;color:#f8fafc;border:2px solid ${borderCol};border-radius:16px;padding:22px 24px;box-shadow:0 24px 60px rgba(0,0,0,0.6);">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                            <div>
                                <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;color:#38bdf8;text-transform:uppercase;">Hamburg-Sim AutoAudit</div>
                                <h2 style="margin:4px 0 0;font-size:20px;font-weight:800;">🤖 60s Denetim Raporu</h2>
                            </div>
                            <button id="auto-audit-close-x" type="button" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:8px;padding:6px 10px;cursor:pointer;font-weight:700;">✕</button>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px;">
                            <div style="background:#1e293b;padding:10px 12px;border-radius:10px;">
                                <div style="font-size:11px;color:#94a3b8;">⏱️ Süre</div>
                                <div style="font-size:17px;font-weight:800;margin-top:2px;">${summary.durationSec} s</div>
                            </div>
                            <div style="background:#1e293b;padding:10px 12px;border-radius:10px;">
                                <div style="font-size:11px;color:#94a3b8;">📏 Mesafe (Hedef: ${summary.plannedRouteDistM} m)</div>
                                <div style="font-size:17px;font-weight:800;margin-top:2px;">${summary.distanceM} m</div>
                            </div>
                            <div style="background:#1e293b;padding:10px 12px;border-radius:10px;">
                                <div style="font-size:11px;color:#94a3b8;">🎞️ Ort / Min FPS</div>
                                <div style="font-size:17px;font-weight:800;margin-top:2px;">${summary.avgFps} / ${summary.minFps}</div>
                            </div>
                            <div style="background:#1e293b;padding:10px 12px;border-radius:10px;">
                                <div style="font-size:11px;color:#94a3b8;">💥 Kaza Sayısı</div>
                                <div style="font-size:17px;font-weight:800;margin-top:2px;color:${summary.collisions > 0 ? '#f87171' : '#34d399'};">${summary.collisions}</div>
                            </div>
                            <div style="background:#1e293b;padding:10px 12px;border-radius:10px;">
                                <div style="font-size:11px;color:#94a3b8;">🔓 Çözülen Kilitlenme</div>
                                <div style="font-size:17px;font-weight:800;margin-top:2px;">${summary.deadlocksResolved}</div>
                            </div>
                            <div style="background:#1e293b;padding:10px 12px;border-radius:10px;">
                                <div style="font-size:11px;color:#94a3b8;">⚠️ Toplam İhlal</div>
                                <div style="font-size:17px;font-weight:800;margin-top:2px;color:${totalViolations > 0 ? '#fbbf24' : '#34d399'};">${totalViolations}</div>
                            </div>
                        </div>
                        <div style="font-size:11px;font-weight:700;color:#94a3b8;margin-bottom:6px;text-transform:uppercase;">Test Edilen Manevralar</div>
                        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-bottom:14px;">
                            <div style="background:#1e293b;padding:8px;border-radius:8px;text-align:center;">
                                <div style="font-size:10px;color:#94a3b8;">⬅️ Sol</div>
                                <div style="font-size:15px;font-weight:800;margin-top:2px;">${summary.maneuversTested.leftTurns}</div>
                            </div>
                            <div style="background:#1e293b;padding:8px;border-radius:8px;text-align:center;">
                                <div style="font-size:10px;color:#94a3b8;">➡️ Sağ</div>
                                <div style="font-size:15px;font-weight:800;margin-top:2px;">${summary.maneuversTested.rightTurns}</div>
                            </div>
                            <div style="background:#1e293b;padding:8px;border-radius:8px;text-align:center;">
                                <div style="font-size:10px;color:#94a3b8;">🔄 Dönel</div>
                                <div style="font-size:15px;font-weight:800;margin-top:2px;">${summary.maneuversTested.roundabouts}</div>
                            </div>
                            <div style="background:#1e293b;padding:8px;border-radius:8px;text-align:center;">
                                <div style="font-size:10px;color:#94a3b8;">🔴 Işık</div>
                                <div style="font-size:15px;font-weight:800;margin-top:2px;">${summary.maneuversTested.redLightStops}</div>
                            </div>
                            <div style="background:#1e293b;padding:8px;border-radius:8px;text-align:center;">
                                <div style="font-size:10px;color:#94a3b8;">👀 Omuz</div>
                                <div style="font-size:15px;font-weight:800;margin-top:2px;">${summary.maneuversTested.shoulderChecks}</div>
                            </div>
                        </div>
                        <div style="font-size:12px;font-weight:700;color:#94a3b8;margin-bottom:8px;text-transform:uppercase;">StVO İhlal Dağılımı</div>
                        <div style="display:flex;flex-direction:column;gap:6px;max-height:150px;overflow-y:auto;margin-bottom:14px;">
                            ${violHtml}
                        </div>
                        <pre style="margin:0 0 14px;padding:10px;border-radius:8px;background:#020617;border:1px solid #1e293b;color:#93c5fd;font-size:11px;line-height:1.4;overflow-x:auto;white-space:pre-wrap;word-break:break-all;">${escapeExamHtml(singleLineJson)}</pre>
                        <div style="display:flex;gap:10px;">
                            <button id="auto-audit-copy-btn" type="button" style="flex:1;padding:11px 16px;border:none;border-radius:10px;background:#0f766e;color:#ffffff;font-size:14px;font-weight:700;cursor:pointer;">📋 Raporu Kopyala</button>
                            <button id="auto-audit-close-btn" type="button" style="flex:1;padding:11px 16px;border:none;border-radius:10px;background:#0284c7;color:#ffffff;font-size:14px;font-weight:700;cursor:pointer;">Kapat</button>
                        </div>
                    </div>
                `;
                overlay.style.display = 'flex';
                const closeFn = () => { overlay.style.display = 'none'; };
                const xBtn = document.getElementById('auto-audit-close-x');
                const cBtn = document.getElementById('auto-audit-close-btn');
                const copyBtn = document.getElementById('auto-audit-copy-btn');
                if (xBtn) xBtn.onclick = closeFn;
                if (cBtn) cBtn.onclick = closeFn;
                if (copyBtn) {
                    copyBtn.onclick = () => {
                        const markCopied = () => {
                            copyBtn.innerText = '✅ Kopyalandı!';
                            setTimeout(() => { copyBtn.innerText = '📋 Raporu Kopyala'; }, 2000);
                        };
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(singleLineJson).then(markCopied).catch(() => {
                                const ta = document.createElement('textarea');
                                ta.value = singleLineJson;
                                document.body.appendChild(ta);
                                ta.select();
                                document.execCommand('copy');
                                document.body.removeChild(ta);
                                markCopied();
                            });
                        } else {
                            const ta = document.createElement('textarea');
                            ta.value = singleLineJson;
                            document.body.appendChild(ta);
                            ta.select();
                            document.execCommand('copy');
                            document.body.removeChild(ta);
                            markCopied();
                        }
                    };
                }
            }
            return summary;
        }
    };

    window.AutoAudit = AutoAudit;
})();
