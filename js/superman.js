(function () {
    'use strict';

    const MIN_ALTITUDE = 2.2;
    const MAX_ALTITUDE = 95.0;
    const STREET_SCAN_ALTITUDE = 12.0;
    const BASE_SPEED = 24.0;   // m/s (~86 km/h)
    const TURBO_SPEED = 70.0;  // m/s (~252 km/h)
    const PHASE1_DUR = 1.4;    // Crouch & tension
    const PHASE2_END = 2.2;    // Rocket launch to ~18m
    const MEOW_COOLDOWN_SEC = 3.2;

    const keysHeld = new Set();
    const touchState = {
        fwd: false,
        back: false,
        left: false,
        right: false,
        up: false,
        down: false,
        turbo: false
    };

    const state = {
        active: false,
        phase: 'idle', // 'takeoff' | 'flying' | 'landing' | 'grounded' | 'falling' | 'splat' | 'recover'
        stage: 'hazir', // 'hazir' | 'hedef-sorusu' | 'kalkis-comelme' | 'kalkis-firlama' | 'ucus' | 'yerde' | 'dusus' | 'arabaya-donus'
        takeoffTimer: 0,
        splatTimer: 0,
        takeoffPhase1: PHASE1_DUR,
        takeoffPhase2: PHASE2_END,
        altitudeLock: false,
        themeEnabled: true,
        themeStyle: 'hero', // 'hero' | 'space'
        pos: { x: 0, y: 0, z: 0 },
        yaw: 0,
        speed: 0,
        velY: 0,
        bankAngle: 0,
        flightPitch: 0,
        startPos: { x: 0, y: 0, z: 0 },
        camPos: { x: 0, y: 0, z: 0 },
        camInitialized: false,
        savedFollowCamera: true
    };

    const hudCache = {
        active: null,
        grounded: null,
        flyingUI: null
    };
    let cassetteHudBtnRef = null;

    function setStage(nextStage) {
        if (state.stage === nextStage) return;
        state.stage = nextStage;
        try { console.info('[SupermanStage]', nextStage); } catch (_) {}
    }

    // Three.js scene objects (disposed on exit)
    let sceneRef = null;
    let carRef = null;
    let rootGroup = null;
    let bodyPivot = null;
    let torsoPivot = null;
    let legL = null;
    let legR = null;
    let armLPivot = null;
    let armRPivot = null;
    let headMesh = null;
    const dustPool = [];
    const WATCHER_ORDER = ['detective', 'businessman', 'girl'];
    let watcherGroup = null;
    let watcherModels = { detective: null, businessman: null, girl: null };
    const watcherState = { active: false, cooldown: 12, life: 0, stung: false, orderIdx: 0, type: 'detective' };
    let capeMesh = null;
    let capeBasePos = null;
    let shockRing = null;
    let rocks = [];
    let disposableGeos = [];
    let disposableMats = [];

    // Web Audio (0 KB procedural)
    let audioCtx = null;

    function ensureAudioCtx() {
        try {
            if (!audioCtx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return null;
                audioCtx = new AC();
            }
            if (audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => {});
            }
            return audioCtx;
        } catch (_) {
            return null;
        }
    }

    function playTakeoffTensionSFX() {
        try {
            const ctx = ensureAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const filter = ctx.createBiquadFilter();

            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(48, now);
            osc.frequency.exponentialRampToValueAtTime(92, now + PHASE1_DUR);

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(140, now);
            filter.frequency.exponentialRampToValueAtTime(420, now + PHASE1_DUR);

            gain.gain.setValueAtTime(0.001, now);
            gain.gain.exponentialRampToValueAtTime(0.14, now + 0.35);
            gain.gain.setValueAtTime(0.14, now + PHASE1_DUR - 0.1);
            gain.gain.exponentialRampToValueAtTime(0.001, now + PHASE1_DUR);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + PHASE1_DUR + 0.05);
        } catch (_) { /* silent fallback */ }
    }

    function playSonicLaunchSFX() {
        try {
            const ctx = ensureAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime;

            // Sub-bass sonic boom
            const boom = ctx.createOscillator();
            const boomGain = ctx.createGain();
            boom.type = 'sine';
            boom.frequency.setValueAtTime(125, now);
            boom.frequency.exponentialRampToValueAtTime(30, now + 0.55);
            boomGain.gain.setValueAtTime(0.32, now);
            boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
            boom.connect(boomGain);
            boomGain.connect(ctx.destination);
            boom.start(now);
            boom.stop(now + 0.65);

            // Filtered noise whoosh
            const len = Math.floor(ctx.sampleRate * 0.9);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) {
                data[i] = (Math.random() * 2 - 1);
            }
            const noise = ctx.createBufferSource();
            noise.buffer = buf;

            const bp = ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(300, now);
            bp.frequency.exponentialRampToValueAtTime(1800, now + 0.25);
            bp.frequency.exponentialRampToValueAtTime(450, now + 0.85);
            bp.Q.value = 1.4;

            const nGain = ctx.createGain();
            nGain.gain.setValueAtTime(0.01, now);
            nGain.gain.exponentialRampToValueAtTime(0.22, now + 0.12);
            nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);

            noise.connect(bp);
            bp.connect(nGain);
            nGain.connect(ctx.destination);
            noise.start(now);
            noise.stop(now + 0.9);
        } catch (_) { /* silent fallback */ }
    }

    let lastMeowAtSec = -10;
    function playCatMeowSFX(nowSec) {
        if (nowSec - lastMeowAtSec < MEOW_COOLDOWN_SEC) return;
        lastMeowAtSec = nowSec;
        try {
            const ctx = ensureAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime;
            const dur = 0.45;
            const osc = ctx.createOscillator();
            const oscSub = ctx.createOscillator();
            const bp = ctx.createBiquadFilter();
            const lp = ctx.createBiquadFilter();
            const gain = ctx.createGain();

            // Doğal kedi "miau" perde eğrisi: 620 Hz -> %35'te 910 Hz -> 490 Hz
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(620, now);
            osc.frequency.exponentialRampToValueAtTime(910, now + dur * 0.35);
            osc.frequency.exponentialRampToValueAtTime(490, now + dur);

            oscSub.type = 'sine';
            oscSub.frequency.setValueAtTime(1240, now);
            oscSub.frequency.exponentialRampToValueAtTime(1820, now + dur * 0.35);
            oscSub.frequency.exponentialRampToValueAtTime(980, now + dur);

            // Formant geçişi ("m-i-a-u")
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(1150, now);
            bp.frequency.exponentialRampToValueAtTime(1350, now + dur * 0.35);
            bp.frequency.exponentialRampToValueAtTime(960, now + dur);
            bp.Q.value = 1.9;

            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(2100, now);

            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.20, now + 0.04);
            gain.gain.setValueAtTime(0.18, now + dur * 0.45);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

            osc.connect(bp);
            oscSub.connect(bp);
            bp.connect(lp);
            lp.connect(gain);
            gain.connect(ctx.destination);

            // Hafif nefes / hava katmanı
            const nLen = Math.floor(ctx.sampleRate * 0.18);
            const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
            const nData = nBuf.getChannelData(0);
            for (let i = 0; i < nLen; i++) nData[i] = Math.random() * 2 - 1;
            const noise = ctx.createBufferSource();
            noise.buffer = nBuf;
            const nBp = ctx.createBiquadFilter();
            nBp.type = 'bandpass';
            nBp.frequency.value = 1800;
            nBp.Q.value = 3.0;
            const nGain = ctx.createGain();
            nGain.gain.setValueAtTime(0.0001, now);
            nGain.gain.exponentialRampToValueAtTime(0.032, now + 0.04);
            nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
            noise.connect(nBp);
            nBp.connect(nGain);
            nGain.connect(ctx.destination);

            osc.onended = () => {
                try {
                    osc.disconnect(); oscSub.disconnect(); bp.disconnect();
                    lp.disconnect(); gain.disconnect();
                    noise.disconnect(); nBp.disconnect(); nGain.disconnect();
                } catch (_) {}
            };
            osc.start(now);
            oscSub.start(now);
            noise.start(now);
            osc.stop(now + dur + 0.02);
            oscSub.stop(now + dur + 0.02);
            noise.stop(now + 0.19);
        } catch (_) { /* silent fallback */ }
    }

    function playComedyUhSFX() {
        try {
            const ctx = ensureAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime;
            const variant = Math.floor(Math.random() * 3); // 0: of, 1: uf, 2: ih
            const jitter = 0.95 + Math.random() * 0.1;

            const osc = ctx.createOscillator();
            const bp = ctx.createBiquadFilter();
            const lp = ctx.createBiquadFilter();
            const gain = ctx.createGain();
            let dur = 0.24;

            if (variant === 2) {
                // "ih" — daha ince, kısa ve esprili tiz kıvrım
                dur = 0.18;
                osc.type = 'sine';
                osc.frequency.setValueAtTime(790 * jitter, now);
                osc.frequency.exponentialRampToValueAtTime(950 * jitter, now + 0.07);
                osc.frequency.exponentialRampToValueAtTime(720 * jitter, now + dur);
                bp.type = 'bandpass';
                bp.frequency.setValueAtTime(1150, now);
                bp.Q.value = 2.0;
                lp.type = 'lowpass';
                lp.frequency.setValueAtTime(2200, now);
            } else {
                // "of" (0) veya "uf" (1) — yuvarlak düşük-orta formantlı düşüş
                dur = variant === 0 ? 0.24 : 0.21;
                const startF = (variant === 0 ? 540 : 610) * jitter;
                const endF = (variant === 0 ? 250 : 290) * jitter;
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(startF, now);
                osc.frequency.exponentialRampToValueAtTime(endF, now + dur);
                bp.type = 'bandpass';
                bp.frequency.setValueAtTime(variant === 0 ? 480 : 560, now);
                bp.Q.value = 1.6;
                lp.type = 'lowpass';
                lp.frequency.setValueAtTime(variant === 0 ? 950 : 1080, now);
            }

            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.26, now + 0.018);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

            osc.connect(bp);
            bp.connect(lp);
            lp.connect(gain);
            gain.connect(ctx.destination);

            // Hafif zemin temas "güm" tonu
            const thud = ctx.createOscillator();
            const thudG = ctx.createGain();
            thud.type = 'sine';
            thud.frequency.setValueAtTime(86, now);
            thud.frequency.exponentialRampToValueAtTime(36, now + 0.11);
            thudG.gain.setValueAtTime(0.0001, now);
            thudG.gain.exponentialRampToValueAtTime(0.20, now + 0.01);
            thudG.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
            thud.connect(thudG);
            thudG.connect(ctx.destination);

            osc.onended = () => {
                try { osc.disconnect(); bp.disconnect(); lp.disconnect(); gain.disconnect(); thud.disconnect(); thudG.disconnect(); } catch (_) {}
            };
            osc.start(now);
            thud.start(now);
            osc.stop(now + dur + 0.02);
            thud.stop(now + 0.13);
        } catch (_) { /* silent fallback */ }
    }

    const roofCache = { x: NaN, z: NaN, y: 0 };
    function getSurfaceHeightAt(x, z, useCache = false) {
        if (useCache && Math.abs(x - roofCache.x) < 0.35 && Math.abs(z - roofCache.z) < 0.35) {
            return roofCache.y;
        }
        let y = 0;
        if (typeof window.getBuildingRoofTopY === 'function') {
            const r = window.getBuildingRoofTopY(x, z, 0.45);
            if (typeof r === 'number' && Number.isFinite(r) && r > 0) y = r;
        }
        if (useCache) {
            roofCache.x = x;
            roofCache.z = z;
            roofCache.y = y;
        }
        return y;
    }

    function moveWithBuildingCollision(dx, dz, footY, maxStepUp) {
        const nextX = state.pos.x + dx;
        const nextZ = state.pos.z + dz;
        const yBoth = getSurfaceHeightAt(nextX, nextZ, false);
        if (yBoth <= footY + maxStepUp) {
            state.pos.x = nextX;
            state.pos.z = nextZ;
            return;
        }
        const yOnlyX = getSurfaceHeightAt(nextX, state.pos.z, false);
        if (yOnlyX <= footY + maxStepUp) {
            state.pos.x = nextX;
            return;
        }
        const yOnlyZ = getSurfaceHeightAt(state.pos.x, nextZ, false);
        if (yOnlyZ <= footY + maxStepUp) {
            state.pos.z = nextZ;
        }
    }

    function pushAwayFrom(ex, ez, minDist) {
        const dx = state.pos.x - ex;
        const dz = state.pos.z - ez;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minDist * minDist) return Math.sqrt(d2);
        const d = Math.sqrt(d2) || 0.01;
        const push = minDist - d;
        state.pos.x += (dx / d) * push;
        state.pos.z += (dz / d) * push;
        return d;
    }

    function applyEntitySeparation(nowSec) {
        if (state.pos.y > 3.2) return;
        if (carRef && carRef.visible && carRef.position) {
            pushAwayFrom(carRef.position.x, carRef.position.z, 2.05);
        }
        if (typeof trafficCars !== 'undefined' && Array.isArray(trafficCars)) {
            for (let i = 0; i < trafficCars.length; i++) {
                const tc = trafficCars[i];
                if (tc && tc.group && tc.group.visible) {
                    pushAwayFrom(tc.group.position.x, tc.group.position.z, 2.05);
                }
            }
        }
        if (typeof pedestrians !== 'undefined' && Array.isArray(pedestrians)) {
            for (let i = 0; i < pedestrians.length; i++) {
                const p = pedestrians[i];
                if (p && p.group && p.group.visible) {
                    pushAwayFrom(p.group.position.x, p.group.position.z, 0.85);
                }
            }
        }
        if (typeof roadsideCats !== 'undefined' && Array.isArray(roadsideCats)) {
            for (let i = 0; i < roadsideCats.length; i++) {
                const c = roadsideCats[i];
                if (!c || !c.group) continue;
                const d = pushAwayFrom(c.x, c.z, 0.9);
                if (d < 4.0) playCatMeowSFX(nowSec);
            }
        }
        if (typeof crossingCats !== 'undefined' && Array.isArray(crossingCats)) {
            for (let i = 0; i < crossingCats.length; i++) {
                const c = crossingCats[i];
                if (!c || !c.group) continue;
                const d = pushAwayFrom(c.group.position.x, c.group.position.z, 0.9);
                if (d < 4.0) playCatMeowSFX(nowSec);
            }
        }
    }

    // --- Flight Theme Delegate (Single Central Music Channel in SfxEngine) ---
    // Prevents any audio overlap between Car/Ambient music and Superman theme.
    const flightTheme = {
        running: false,

        isCassettePlaying() {
            if (window.CarCassette && typeof window.CarCassette.isPlaying === 'function') {
                return !!window.CarCassette.isPlaying();
            }
            if (!cassetteHudBtnRef) cassetteHudBtnRef = document.getElementById('cassette-hud-btn');
            return !!(cassetteHudBtnRef && cassetteHudBtnRef.classList.contains('is-playing'));
        },

        isAutoplayAllowed() {
            if (window.CarCassette && typeof window.CarCassette.isAutoplayEnabled === 'function') {
                return !!window.CarCassette.isAutoplayEnabled();
            }
            return true;
        },

        playTakeoffMotif() {
            if (!state.themeEnabled || !this.isAutoplayAllowed() || this.isCassettePlaying()) return;
            if (window.SfxEngine && typeof window.SfxEngine.requestTrack === 'function') {
                window.SfxEngine.requestTrack(state.themeStyle === 'space' ? 'superman_space' : 'superman_hero');
            }
        },

        startLoop() {
            if (!state.themeEnabled || !this.isAutoplayAllowed()) return;
            this.running = true;
            if (window.SfxEngine && typeof window.SfxEngine.requestTrack === 'function') {
                window.SfxEngine.requestTrack(state.themeStyle === 'space' ? 'superman_space' : 'superman_hero');
            }
            notifyThemeChanged();
        },

        tickFrame() {
            // Driven centrally by SfxEngine.update() — no duplicate oscillator loop here.
        },

        stopLoop() {
            this.running = false;
            notifyThemeChanged();
        }
    };

    function notifyThemeChanged() {
        try {
            window.dispatchEvent(new CustomEvent('superman-theme-changed'));
        } catch (_) {}
    }

    window.addEventListener('cassette-autoplay-changed', (e) => {
        const allowed = !(e && e.detail && e.detail.autoplay === false);
        if (!allowed) {
            flightTheme.stopLoop(true);
        } else if (state.active && state.phase === 'flying' && state.themeEnabled) {
            flightTheme.startLoop();
        }
    });

    function trackGeo(g) { disposableGeos.push(g); return g; }
    function trackMat(m) { disposableMats.push(m); return m; }

    function buildHeroAndEffects(scene) {
        cleanupSceneObjects();
        sceneRef = scene;

        rootGroup = new THREE.Group();
        bodyPivot = new THREE.Group();
        torsoPivot = new THREE.Group();
        rootGroup.add(bodyPivot);
        bodyPivot.add(torsoPivot);

        const suitMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x1e3a8a }));
        const darkSuitMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x0f172a }));
        const skinMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xe5b899 }));
        const hairMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x111827 }));
        const redMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xdc2626 }));
        const goldMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xfbbf24 }));
        const capeMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xdc2626, side: THREE.DoubleSide }));

        // Torso
        const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.72, 0.28)), suitMat);
        torso.position.y = 1.12;
        torsoPivot.add(torso);

        // Chest emblem
        const emblem = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.16, 0.04)), goldMat);
        emblem.position.set(0, 1.24, 0.15);
        torsoPivot.add(emblem);
        const emblemCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.10, 0.045)), redMat);
        emblemCore.position.set(0, 1.24, 0.155);
        torsoPivot.add(emblemCore);

        // Belt
        const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.09, 0.30)), redMat);
        belt.position.y = 0.78;
        torsoPivot.add(belt);

        // Head & Hair
        headMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.17, 12, 10)), skinMat);
        headMesh.position.y = 1.66;
        torsoPivot.add(headMesh);

        const hair = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.178, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), hairMat);
        hair.position.set(0, 1.68, -0.02);
        hair.rotation.x = -0.18;
        torsoPivot.add(hair);

        // Arms (pivoted at shoulders)
        armRPivot = new THREE.Group();
        armRPivot.position.set(-0.34, 1.42, 0);
        const armR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.66, 0.16)), suitMat);
        armR.position.y = -0.28;
        const fistR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.14, 0.14)), skinMat);
        fistR.position.y = -0.64;
        armRPivot.add(armR, fistR);
        torsoPivot.add(armRPivot);

        armLPivot = new THREE.Group();
        armLPivot.position.set(0.34, 1.42, 0);
        const armL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.66, 0.16)), suitMat);
        armL.position.y = -0.28;
        const fistL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.14, 0.14)), skinMat);
        fistL.position.y = -0.64;
        armLPivot.add(armL, fistL);
        torsoPivot.add(armLPivot);

        // Legs
        legL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.19, 0.74, 0.21)), darkSuitMat);
        legL.position.set(0.14, 0.37, 0);
        const bootL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.20, 0.22, 0.25)), redMat);
        bootL.position.set(0, -0.28, 0.02);
        legL.add(bootL);
        bodyPivot.add(legL);

        legR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.19, 0.74, 0.21)), darkSuitMat);
        legR.position.set(-0.14, 0.37, 0);
        const bootR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.20, 0.22, 0.25)), redMat);
        bootR.position.set(0, -0.28, 0.02);
        legR.add(bootR);
        bodyPivot.add(legR);

        // Red Cape (dynamic sine-wave vertices)
        const capeGeo = trackGeo(new THREE.PlaneGeometry(0.68, 1.38, 4, 10));
        capeGeo.translate(0, -0.69, 0);
        capeBasePos = new Float32Array(capeGeo.attributes.position.array);
        capeMesh = new THREE.Mesh(capeGeo, capeMat);
        capeMesh.position.set(0, 1.44, -0.16);
        capeMesh.rotation.x = 0.16;
        torsoPivot.add(capeMesh);

        // Ground Shock Ring
        const ringGeo = trackGeo(new THREE.RingGeometry(0.65, 0.98, 32));
        const ringMat = trackMat(new THREE.MeshBasicMaterial({
            color: 0xbae6fd,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.7
        }));
        shockRing = new THREE.Mesh(ringGeo, ringMat);
        shockRing.rotation.x = -Math.PI / 2;
        shockRing.position.set(state.startPos.x, state.startPos.y + 0.06, state.startPos.z);
        scene.add(shockRing);

        // ~18 Levitating Gravel / Pebbles
        const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.16, 0));
        const rockMat = trackMat(new THREE.MeshLambertMaterial({
            color: 0x64748b,
            transparent: true,
            opacity: 0.95
        }));
        rocks = [];
        for (let i = 0; i < 18; i++) {
            const ang = (i / 18) * Math.PI * 2 + (i % 3) * 0.2;
            const rad = 1.4 + (i % 5) * 0.65;
            const m = new THREE.Mesh(rockGeo, rockMat);
            const s = 0.6 + (i % 4) * 0.25;
            m.scale.set(s, s * 0.75, s);
            const rx = state.startPos.x + Math.cos(ang) * rad;
            const rz = state.startPos.z + Math.sin(ang) * rad;
            m.position.set(rx, state.startPos.y + 0.1, rz);
            scene.add(m);
            rocks.push({
                mesh: m,
                ang,
                baseX: rx,
                baseZ: rz,
                baseY: state.startPos.y + 0.1,
                liftSpeed: 0.55 + (i % 4) * 0.32,
                spinX: (i % 2 === 0 ? 1 : -1) * (1.2 + (i % 3) * 0.6),
                spinY: (i % 3 === 0 ? -1 : 1) * 1.4
            });
        }

        const dustGeo = trackGeo(new THREE.SphereGeometry(0.055, 5, 5));
        for (let i = 0; i < 7; i++) {
            const dMat = trackMat(new THREE.MeshBasicMaterial({
                color: i % 2 === 0 ? 0xd6d3d1 : 0xe7e5e4,
                transparent: true,
                opacity: 0,
                depthWrite: false
            }));
            const dMesh = new THREE.Mesh(dustGeo, dMat);
            dMesh.visible = false;
            rootGroup.add(dMesh);
            dustPool.push({ mesh: dMesh, mat: dMat, vx: 0, vy: 0, vz: 0, age: 0, life: 0.6, active: false });
        }

        rootGroup.position.set(state.pos.x, state.pos.y, state.pos.z);
        rootGroup.rotation.y = state.yaw;
        scene.add(rootGroup);

        // Watcher NPC Trio (round-robin: detective -> businessman -> girl)
        watcherGroup = new THREE.Group();
        watcherGroup.visible = false;

        // 1) Dedektif / Gizemli Ajan (trençkot, koyu gözlük, fötr şapka)
        const detectiveMesh = new THREE.Group();
        const coatMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x8c7355 }));
        const coatTrimMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x52402d }));
        const watcherPantsMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x1e293b }));
        const watcherShoeMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x0f172a }));
        const sunglassMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x090d16 }));
        const hatMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x3b2f26 }));
        const hatBandMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x111827 }));

        // Ayakkabı & Pantolon
        const shoeGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.10, 0.24));
        const wShoeL = new THREE.Mesh(shoeGeo, watcherShoeMat); wShoeL.position.set(0.12, 0.05, 0.03);
        const wShoeR = new THREE.Mesh(shoeGeo, watcherShoeMat); wShoeR.position.set(-0.12, 0.05, 0.03);
        const pantGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.42, 0.18));
        const wPantL = new THREE.Mesh(pantGeo, watcherPantsMat); wPantL.position.set(0.12, 0.26, 0);
        const wPantR = new THREE.Mesh(pantGeo, watcherPantsMat); wPantR.position.set(-0.12, 0.26, 0);

        // Uzun Trençkot Palto, Kemer, Düğme Şeridi & Kalkık Yaka
        const wHem = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.52, 0.32)), coatMat);
        wHem.position.y = 0.62;
        const wTorso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.50, 0.68, 0.28)), coatMat);
        wTorso.position.y = 1.15;
        const wArmGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.64, 0.18));
        const wArmL = new THREE.Mesh(wArmGeo, coatMat); wArmL.position.set(0.32, 1.12, 0);
        const wArmR = new THREE.Mesh(wArmGeo, coatMat); wArmR.position.set(-0.32, 1.12, 0);
        const wBelt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.08, 0.30)), coatTrimMat);
        wBelt.position.y = 0.90;
        const wBtnStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.46, 0.02)), coatTrimMat);
        wBtnStrip.position.set(0, 1.08, 0.145);
        const wCollar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.12, 0.24)), coatTrimMat);
        wCollar.position.set(0, 1.50, -0.02);

        // Yüz & Koyu Güneş Gözlüğü (+Z ön yüz)
        const wHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.17, 12, 10)), skinMat);
        wHead.position.y = 1.68;
        const lensGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.055, 0.03));
        const wLensL = new THREE.Mesh(lensGeo, sunglassMat); wLensL.position.set(0.062, 1.70, 0.155);
        const wLensR = new THREE.Mesh(lensGeo, sunglassMat); wLensR.position.set(-0.062, 1.70, 0.155);
        const wBridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.02, 0.025)), sunglassMat);
        wBridge.position.set(0, 1.71, 0.158);

        // Fötr / Dedektif Şapkası
        const wHatBrim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 16)), hatMat);
        wHatBrim.position.y = 1.80;
        const wHatBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.185, 0.185, 0.04, 14)), hatBandMat);
        wHatBand.position.y = 1.835;
        const wHatCrown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.15, 0.18, 0.14, 14)), hatMat);
        wHatCrown.position.y = 1.90;

        detectiveMesh.add(
            wShoeL, wShoeR, wPantL, wPantR,
            wHem, wTorso, wArmL, wArmR, wBelt, wBtnStrip, wCollar,
            wHead, wLensL, wLensR, wBridge,
            wHatBrim, wHatBand, wHatCrown
        );

        // 2) Businessman (koyu takım elbise, beyaz gömlek, bordo kravat, evrak çantası)
        const businessmanMesh = new THREE.Group();
        businessmanMesh.visible = false;
        const bmSuitMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x1e293b }));
        const bmShirtMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
        const bmTieMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x991b1b }));
        const bmCaseMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x451a03 }));
        const bmShoeL = new THREE.Mesh(shoeGeo, watcherShoeMat); bmShoeL.position.set(0.12, 0.05, 0.03);
        const bmShoeR = new THREE.Mesh(shoeGeo, watcherShoeMat); bmShoeR.position.set(-0.12, 0.05, 0.03);
        const bmLegGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.68, 0.18));
        const bmLegL = new THREE.Mesh(bmLegGeo, bmSuitMat); bmLegL.position.set(0.12, 0.42, 0);
        const bmLegR = new THREE.Mesh(bmLegGeo, bmSuitMat); bmLegR.position.set(-0.12, 0.42, 0);
        const bmTorso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.50, 0.68, 0.27)), bmSuitMat);
        bmTorso.position.y = 1.12;
        const bmShirt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.28, 0.03)), bmShirtMat);
        bmShirt.position.set(0, 1.32, 0.13);
        const bmTie = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.34, 0.035)), bmTieMat);
        bmTie.position.set(0, 1.24, 0.135);
        const bmArmL = new THREE.Mesh(wArmGeo, bmSuitMat); bmArmL.position.set(0.32, 1.10, 0);
        const bmArmR = new THREE.Mesh(wArmGeo, bmSuitMat); bmArmR.position.set(-0.32, 1.10, 0);
        const bmCase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.10, 0.28, 0.38)), bmCaseMat);
        bmCase.position.set(-0.38, 0.68, 0.04);
        const bmHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.17, 12, 10)), skinMat);
        bmHead.position.y = 1.66;
        const bmHair = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.176, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), hatBandMat);
        bmHair.position.set(0, 1.68, -0.015);
        const bmLensL = new THREE.Mesh(lensGeo, sunglassMat); bmLensL.position.set(0.062, 1.68, 0.155);
        const bmLensR = new THREE.Mesh(lensGeo, sunglassMat); bmLensR.position.set(-0.062, 1.68, 0.155);
        businessmanMesh.add(
            bmShoeL, bmShoeR, bmLegL, bmLegR,
            bmTorso, bmShirt, bmTie, bmArmL, bmArmR, bmCase,
            bmHead, bmHair, bmLensL, bmLensR
        );

        // 3) Girl NPC (canlı mercan/pembe elbise, açık kahve uzun saç)
        const girlMesh = new THREE.Group();
        girlMesh.visible = false;
        const gDressMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xe11d48 }));
        const gTopMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xfb7185 }));
        const gHairMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x78350f }));
        const gShoeGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.08, 0.20));
        const gShoeL = new THREE.Mesh(gShoeGeo, bmShirtMat); gShoeL.position.set(0.10, 0.04, 0.02);
        const gShoeR = new THREE.Mesh(gShoeGeo, bmShirtMat); gShoeR.position.set(-0.10, 0.04, 0.02);
        const gLegGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.44, 0.12));
        const gLegL = new THREE.Mesh(gLegGeo, skinMat); gLegL.position.set(0.10, 0.28, 0);
        const gLegR = new THREE.Mesh(gLegGeo, skinMat); gLegR.position.set(-0.10, 0.28, 0);
        const gSkirt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.30, 0.48, 12)), gDressMat);
        gSkirt.position.y = 0.72;
        const gTorso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.48, 0.22)), gTopMat);
        gTorso.position.y = 1.18;
        const gArmGeo = trackGeo(new THREE.BoxGeometry(0.10, 0.50, 0.12));
        const gArmL = new THREE.Mesh(gArmGeo, skinMat); gArmL.position.set(0.24, 1.14, 0);
        const gArmR = new THREE.Mesh(gArmGeo, skinMat); gArmR.position.set(-0.24, 1.14, 0);
        const gHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 12, 10)), skinMat);
        gHead.position.y = 1.58;
        const gHairTop = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.172, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)), gHairMat);
        gHairTop.position.set(0, 1.60, -0.02);
        const gHairBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.30, 0.38, 0.12)), gHairMat);
        gHairBack.position.set(0, 1.44, -0.11);
        girlMesh.add(
            gShoeL, gShoeR, gLegL, gLegR,
            gSkirt, gTorso, gArmL, gArmR,
            gHead, gHairTop, gHairBack
        );

        watcherModels = { detective: detectiveMesh, businessman: businessmanMesh, girl: girlMesh };
        watcherGroup.add(detectiveMesh, businessmanMesh, girlMesh);
        scene.add(watcherGroup);
    }

    function cleanupSceneObjects() {
        if (sceneRef) {
            if (rootGroup) sceneRef.remove(rootGroup);
            if (shockRing) sceneRef.remove(shockRing);
            rocks.forEach(r => { if (r.mesh) sceneRef.remove(r.mesh); });
        }
        disposableGeos.forEach(g => { try { g.dispose(); } catch (_) {} });
        disposableMats.forEach(m => { try { m.dispose(); } catch (_) {} });
        disposableGeos = [];
        disposableMats = [];
        rocks = [];
        rootGroup = null;
        bodyPivot = null;
        torsoPivot = null;
        legL = null;
        legR = null;
        if (watcherGroup) {
            scene.remove(watcherGroup);
            watcherGroup = null;
        }
        watcherModels = { detective: null, businessman: null, girl: null };
        watcherState.active = false;
        watcherState.stung = false;
        armLPivot = null;
        armRPivot = null;
        headMesh = null;
        dustPool.length = 0;
        capeMesh = null;
        capeBasePos = null;
        shockRing = null;
    }

    function updateCapeWave(timeSec, speedMag) {
        if (!capeMesh || !capeBasePos) return;
        const posAttr = capeMesh.geometry.attributes.position;
        const arr = posAttr.array;
        const amp = Math.min(0.32, 0.06 + speedMag * 0.004);
        const freq = 5.5 + Math.min(14, speedMag * 0.22);
        for (let i = 0; i < arr.length; i += 3) {
            const bx = capeBasePos[i];
            const by = capeBasePos[i + 1];
            const bz = capeBasePos[i + 2];
            const distDown = Math.max(0, -by); // 0 at shoulders, 1.38 at hem
            const wave = Math.sin(timeSec * freq - distDown * 4.2 + bx * 2.0) * amp * (distDown / 1.38);
            arr[i] = bx;
            arr[i + 1] = by;
            arr[i + 2] = bz - wave - (speedMag * 0.004 * distDown);
        }
        posAttr.needsUpdate = true;
    }

    function enter(opts) {
        if (state.active) return;
        const scene = opts && opts.scene;
        const car = opts && opts.car;
        if (!scene || !car) return;

        const startGrounded = !!(opts && opts.startGrounded);
        carRef = car;
        roofCache.x = NaN;
        roofCache.z = NaN;
        state.active = true;
        state.phase = startGrounded ? 'grounded' : 'takeoff';
        state.takeoffTimer = 0;
        state.takeoffPhase1 = PHASE1_DUR;
        state.takeoffPhase2 = PHASE2_END;
        state.speed = 0;
        state.velY = 0;
        state.bankAngle = 0;
        state.flightPitch = 0;
        state.altitudeLock = false;
        state.splatTimer = 0;
        state.dustOffTimer = 0;
        state.camInitialized = false;
        watcherState.active = false;
        watcherState.cooldown = 12 + Math.random() * 8;
        watcherState.life = 0;
        watcherState.stung = false;

        if (startGrounded) {
            // Karakteri referans alınan arabanın hemen yanında ayakta/hazır konumlandır
            const sideX = Math.cos(car.rotation.y) * 2.3;
            const sideZ = -Math.sin(car.rotation.y) * 2.3;
            const sx = car.position.x + sideX;
            const sz = car.position.z + sideZ;
            const sy = getSurfaceHeightAt(sx, sz, false);
            state.startPos = { x: sx, y: sy, z: sz };
            state.pos = { x: sx, y: sy, z: sz };
            state.yaw = car.rotation.y;
            buildHeroAndEffects(scene);
            if (shockRing) shockRing.visible = false;
            for (let i = 0; i < rocks.length; i++) rocks[i].mesh.visible = false;
            setStage('yerde');
        } else {
            state.startPos = { x: car.position.x, y: car.position.y, z: car.position.z };
            state.pos = { x: car.position.x, y: car.position.y, z: car.position.z };
            state.yaw = car.rotation.y;
            buildHeroAndEffects(scene);
            playTakeoffTensionSFX();
            flightTheme.playTakeoffMotif();
            if (window.SfxEngine && typeof window.SfxEngine.playSupermanTakeoff === 'function') {
                window.SfxEngine.playSupermanTakeoff();
            }
            setStage('kalkis-comelme');
        }

        document.body.classList.add('superman-active');
        syncHUD();
    }

    function startTakeoffFromGround() {
        if (!state.active || state.phase !== 'grounded') return;
        state.phase = 'takeoff';
        state.takeoffTimer = 0;
        state.takeoffPhase1 = 0.65;
        state.takeoffPhase2 = 1.35;
        state.speed = 0;
        if (window.SfxEngine && typeof window.SfxEngine.playSupermanTakeoff === 'function') {
            window.SfxEngine.playSupermanTakeoff();
        }
        state.velY = 0;
        state.bankAngle = 0;
        state.flightPitch = 0;
        state.startPos = { x: state.pos.x, y: state.pos.y, z: state.pos.z };
        if (shockRing) {
            shockRing.visible = true;
            shockRing.position.set(state.startPos.x, state.startPos.y + 0.06, state.startPos.z);
            shockRing.scale.set(1, 1, 1);
            shockRing.material.opacity = 0.7;
        }
        rocks.forEach((r, i) => {
            const ang = r.ang;
            const rad = 1.4 + (i % 5) * 0.65;
            r.baseX = state.startPos.x + Math.cos(ang) * rad;
            r.baseZ = state.startPos.z + Math.sin(ang) * rad;
            r.baseY = 0.1;
            const s = 0.6 + (i % 4) * 0.25;
            r.mesh.scale.set(s, s * 0.75, s);
            r.mesh.position.set(r.baseX, r.baseY, r.baseZ);
            r.mesh.visible = true;
        });
        playTakeoffTensionSFX();
        flightTheme.playTakeoffMotif();
        setStage('kalkis-comelme');
        syncHUD();
    }

    function startLanding() {
        if (!state.active || (state.phase !== 'flying' && state.phase !== 'takeoff')) return;
        state.phase = 'landing';
        state.altitudeLock = false;
        flightTheme.stopLoop(true);
        syncHUD();
    }

    function toggleLandTakeoff() {
        if (!state.active) return;
        if (state.phase === 'grounded') {
            startTakeoffFromGround();
        } else if (state.phase === 'flying') {
            startLanding();
        }
    }

    function exit() {
        if (!state.active) return;
        setStage('arabaya-donus');
        state.active = false;
        state.phase = 'idle';
        keysHeld.clear();
        Object.keys(touchState).forEach(k => { touchState[k] = false; });

        flightTheme.stopLoop(false);
        cleanupSceneObjects();
        document.body.classList.remove('superman-active');
        syncHUD();
    }

    function setThemeEnabled(enabled) {
        state.themeEnabled = !!enabled;
        if (state.themeEnabled && state.active && state.phase === 'flying') {
            flightTheme.startLoop();
        } else if (!state.themeEnabled) {
            flightTheme.stopLoop(true);
        } else {
            notifyThemeChanged();
        }
        syncHUD();
    }

    function toggleThemeEnabled() {
        setThemeEnabled(!state.themeEnabled);
    }

    function toggleThemeStyle() {
        state.themeStyle = state.themeStyle === 'hero' ? 'space' : 'hero';
        if (state.active && state.phase === 'flying' && state.themeEnabled) {
            flightTheme.stopLoop(false);
            flightTheme.startLoop();
        }
        syncHUD();
    }

    function toggleAltitudeLock() {
        state.altitudeLock = !state.altitudeLock;
        syncHUD();
    }

    function syncHUD() {
        if (hudCache.active !== state.active) {
            hudCache.active = state.active;
            const hudEl = document.getElementById('superman-hud');
            if (hudEl) hudEl.classList.toggle('is-active', state.active);
            const badgeBtn = document.getElementById('superman-hud-btn');
            if (badgeBtn) badgeBtn.classList.toggle('is-active', state.active);
        }

        const isGrounded = state.phase === 'grounded';
        const isFlying = !!(state.active && !isGrounded);
        if (hudCache.grounded !== isGrounded || hudCache.flyingUI !== isFlying) {
            hudCache.grounded = isGrounded;
            hudCache.flyingUI = isFlying;
            const landBtn = document.getElementById('superman-land-btn');
            if (landBtn) {
                landBtn.classList.toggle('is-grounded', isGrounded);
                const lblKey = isGrounded ? 'superman.takeoff' : 'superman.land';
                const lblText = (window.I18N && typeof window.I18N.t === 'function')
                    ? window.I18N.t(lblKey)
                    : (isGrounded ? 'Havalan (Space)' : 'Yere İn (Space)');
                landBtn.setAttribute('title', lblText);
                landBtn.setAttribute('aria-label', lblText);
            }
            document.body.classList.toggle('superman-flying', isFlying);
            const mobCtrl = document.getElementById('superman-mobile-controls');
            if (mobCtrl) mobCtrl.classList.toggle('superman-flying', isFlying);
            if (!isFlying) {
                touchState.up = false;
                touchState.down = false;
                document.querySelectorAll('#superman-mobile-controls [data-fly="up"], #superman-mobile-controls [data-fly="down"]').forEach((b) => {
                    b.classList.remove('is-pressed');
                });
            }
        }
    }

    function update(rawDt, camera, totalTime) {
        if (!state.active || !rootGroup || !camera) return;
        const dt = Math.min(Math.max(rawDt || 0, 0), 0.05);

        let camShakeX = 0;
        let camShakeY = 0;

        const joy = window.simJoystick || { x: 0, y: 0 };
        const joyX = typeof joy.x === 'number' ? joy.x : 0;
        const joyY = typeof joy.y === 'number' ? joy.y : 0;

        if (state.phase === 'takeoff') {
            const prevT = state.takeoffTimer;
            state.takeoffTimer += dt;
            const t = state.takeoffTimer;
            const p1Dur = state.takeoffPhase1 || PHASE1_DUR;
            const p2End = state.takeoffPhase2 || PHASE2_END;

            if (t < p1Dur) {
                setStage('kalkis-comelme');
                // Phase 1: Crouch & Tension
                const p = t / p1Dur;
                bodyPivot.position.y = -0.32 * Math.sin(p * Math.PI * 0.5);
                torsoPivot.rotation.x = 0.28 * p;
                legL.rotation.x = -0.35 * p;
                legR.rotation.x = -0.35 * p;
                armRPivot.rotation.x = -0.45 * p;
                armLPivot.rotation.x = 0.25 * p;

                const shakeAmp = 0.03 + 0.08 * p;
                camShakeX = (Math.random() - 0.5) * 2 * shakeAmp;
                camShakeY = (Math.random() - 0.5) * 2 * shakeAmp;

                if (shockRing) {
                    const ringScale = 1 + p * 3.6;
                    shockRing.scale.set(ringScale, ringScale, 1);
                    shockRing.material.opacity = 0.75 * (1 - p * 0.35);
                }
                for (let i = 0; i < rocks.length; i++) {
                    const r = rocks[i];
                    r.mesh.position.y = r.baseY + r.liftSpeed * p * 1.4;
                    r.mesh.rotation.x += r.spinX * dt;
                    r.mesh.rotation.y += r.spinY * dt;
                }
                updateCapeWave(totalTime || t, 4);
            } else if (t < p2End) {
                setStage('kalkis-firlama');
                // Phase 2: Rocket Launch
                if (prevT < p1Dur) {
                    playSonicLaunchSFX();
                }
                const p = (t - p1Dur) / (p2End - p1Dur);
                const ease = 1 - Math.pow(1 - p, 3);
                state.pos.y = state.startPos.y + ease * 18.0;
                state.speed = BASE_SPEED * 0.5 * ease;

                bodyPivot.position.y = -0.32 * (1 - ease);
                torsoPivot.rotation.x = 0.28 * (1 - ease);
                legL.rotation.x = -0.35 * (1 - ease);
                legR.rotation.x = -0.35 * (1 - ease);

                state.flightPitch = -1.28 * ease;
                bodyPivot.rotation.x = -state.flightPitch;
                armRPivot.rotation.x = -Math.PI * 0.95 * ease;
                armLPivot.rotation.x = 0.15 * ease;

                if (shockRing) {
                    const ringScale = 4.6 + p * 8.0;
                    shockRing.scale.set(ringScale, ringScale, 1);
                    shockRing.material.opacity = Math.max(0, 0.5 * (1 - p));
                }
                for (let i = 0; i < rocks.length; i++) {
                    const r = rocks[i];
                    const blast = 1 + p * 12;
                    r.mesh.position.x = state.startPos.x + Math.cos(r.ang) * blast * 2.2;
                    r.mesh.position.z = state.startPos.z + Math.sin(r.ang) * blast * 2.2;
                    r.mesh.position.y += dt * 4;
                    r.mesh.scale.multiplyScalar(0.94);
                }
                updateCapeWave(totalTime || t, 28);
            } else {
                // Transition complete -> Free Fly
                state.phase = 'flying';
                setStage('ucus');
                if (shockRing) shockRing.visible = false;
                for (let i = 0; i < rocks.length; i++) rocks[i].mesh.visible = false;
                bodyPivot.position.y = 0;
                torsoPivot.rotation.x = 0;
                legL.rotation.x = 0;
                legR.rotation.x = 0;
                if (state.themeEnabled) flightTheme.startLoop();
                syncHUD();
            }
        } else if (state.phase === 'landing') {
            // Smooth descent to roof or ground surface
            const targetGroundY = getSurfaceHeightAt(state.pos.x, state.pos.z, true);
            state.speed *= Math.exp(-8 * dt);
            const drop = Math.max(7.5, (state.pos.y - targetGroundY) * 2.8) * dt;
            state.pos.y = Math.max(targetGroundY, state.pos.y - drop);
            state.bankAngle += (0 - state.bankAngle) * (1 - Math.exp(-10 * dt));
            state.flightPitch += (0 - state.flightPitch) * (1 - Math.exp(-10 * dt));
            bodyPivot.rotation.x = state.flightPitch;
            bodyPivot.rotation.z = state.bankAngle;
            armRPivot.rotation.x += (0 - armRPivot.rotation.x) * (1 - Math.exp(-10 * dt));
            armLPivot.rotation.x += (0 - armLPivot.rotation.x) * (1 - Math.exp(-10 * dt));
            legL.rotation.x = 0;
            legR.rotation.x = 0;
            updateCapeWave(totalTime || 0, Math.abs(state.speed) + 1);

            if (Math.abs(camera.fov - 60) > 0.05) {
                camera.fov += (60 - camera.fov) * (1 - Math.exp(-6 * dt));
                camera.updateProjectionMatrix();
            }

            if (state.pos.y <= targetGroundY + 0.05) {
                state.pos.y = targetGroundY;
                state.speed = 0;
                state.velY = 0;
                state.flightPitch = 0;
                state.bankAngle = 0;
                bodyPivot.rotation.set(0, 0, 0);
                armRPivot.rotation.x = 0;
                armLPivot.rotation.x = 0;
                state.phase = 'grounded';
                state.dustOffTimer = 0.9;
                setStage('yerde');
                for (let i = 0; i < dustPool.length; i++) {
                    const dp = dustPool[i];
                    const side = i % 2 === 0 ? 1 : -1;
                    dp.active = true;
                    dp.age = 0;
                    dp.life = 0.5 + (i % 3) * 0.09;
                    dp.vx = side * (0.35 + (i % 3) * 0.14);
                    dp.vy = -0.15 + (i % 2) * 0.12;
                    dp.vz = 0.25 + (i % 3) * 0.12;
                    dp.mesh.position.set(side * (0.18 + (i % 3) * 0.08), 1.25 + (i % 3) * 0.12, 0.22);
                    dp.mesh.scale.setScalar(0.85 + (i % 3) * 0.2);
                    dp.mat.opacity = 0.62;
                    dp.mesh.visible = true;
                }
                if (window.SfxEngine && typeof window.SfxEngine.playDustOff === 'function') {
                    window.SfxEngine.playDustOff();
                }
                if (window.SfxEngine && typeof window.SfxEngine.playSupermanLand === 'function') {
                    window.SfxEngine.playSupermanLand();
                }
                syncHUD();
            }
        } else if (state.phase === 'grounded') {
            // Standing on ground or building roof: look around (360° yaw) + slow walk
            const fwd = (keysHeld.has('w') || keysHeld.has('arrowup')) ? 1 : 0;
            const back = (keysHeld.has('s') || keysHeld.has('arrowdown')) ? 1 : 0;
            const left = (keysHeld.has('a') || keysHeld.has('arrowleft')) ? 1 : 0;
            const right = (keysHeld.has('d') || keysHeld.has('arrowright')) ? 1 : 0;

            if (state.dustOffTimer > 0) {
                const hasMoveOrFlyInput = !!(
                    fwd || back || left || right ||
                    Math.abs(joyX) > 0.08 || Math.abs(joyY) > 0.08 ||
                    keysHeld.has(' ') || keysHeld.has('e') || touchState.turbo
                );
                if (hasMoveOrFlyInput) {
                    state.dustOffTimer = 0;
                }
            }

        const turnInput = (left - right) - joyX;
            state.yaw += turnInput * 2.1 * dt;

            const turbo = keysHeld.has('e') || touchState.turbo;
            let walkInput = fwd - back;
            if (Math.abs(joyY) > 0.01) walkInput = joyY;
            const hasMoveInput = Math.abs(walkInput) > 0.05;
            const walkSpeed = 4.6;
            const sprintSpeed = 14.5; // ~3.15x walk speed (Flash sprint)
            const isSprintInput = turbo && hasMoveInput;
            const moveMaxSpd = isSprintInput ? sprintSpeed : walkSpeed;
            const targetSpd = hasMoveInput ? Math.max(-1, Math.min(1, walkInput)) * moveMaxSpd : 0;
            const accelRate = isSprintInput ? 12 : 10;
            state.speed += (targetSpd - state.speed) * (1 - Math.exp(-accelRate * dt));

            // Substepped building collision so high-speed sprint never tunnels through walls
            const totalDx = Math.sin(state.yaw) * state.speed * dt;
            const totalDz = Math.cos(state.yaw) * state.speed * dt;
            const moveDist = Math.hypot(totalDx, totalDz);
            const steps = moveDist > 0.35 ? Math.min(8, Math.ceil(moveDist / 0.35)) : 1;
            const subDx = totalDx / steps;
            const subDz = totalDz / steps;
            for (let si = 0; si < steps; si++) {
                moveWithBuildingCollision(subDx, subDz, state.pos.y, 0.75);
            }
            applyEntitySeparation(totalTime || 0);
            const groundY = getSurfaceHeightAt(state.pos.x, state.pos.z, true);
            if (state.pos.y - groundY > 1.2) {
                state.phase = 'falling';
                state.velY = 0;
                setStage('dusus');
                syncHUD();
            } else {
                state.pos.y += (groundY - state.pos.y) * Math.min(1, 14 * dt);
            }

            const absSpd = Math.abs(state.speed);
            const sprintFactor = Math.max(0, Math.min(1, (absSpd - walkSpeed) / (sprintSpeed - walkSpeed)));
            const swingFreq = 9.5 + sprintFactor * 10.0;
            const swingAmp = 0.42 + sprintFactor * 0.43;
            const walkSwing = absSpd > 0.35
                ? Math.sin((totalTime || 0) * swingFreq) * swingAmp * Math.min(1, absSpd / walkSpeed)
                : 0;
            legL.rotation.x = walkSwing;
            legR.rotation.x = -walkSwing;
            if (state.dustOffTimer > 0) {
                state.dustOffTimer = Math.max(0, state.dustOffTimer - dt);
                const t = 1 - state.dustOffTimer / 0.9;
                const env = Math.min(1, t * 5.0) * Math.min(1, state.dustOffTimer * 4.5);
                const brush = Math.sin(t * Math.PI * 5.5);
                armRPivot.rotation.set(
                    (-0.92 + brush * 0.24) * env,
                    0.38 * env,
                    (0.42 + Math.cos(t * Math.PI * 5.5) * 0.18) * env
                );
                armLPivot.rotation.set(
                    (-0.92 - brush * 0.24) * env,
                    -0.38 * env,
                    (-0.42 - Math.cos(t * Math.PI * 5.5) * 0.18) * env
                );
                if (headMesh) {
                    headMesh.rotation.set(0.28 * env, Math.sin(t * Math.PI * 2.0) * 0.22 * env, 0);
                }
            } else {
                const armGain = 0.6 + sprintFactor * 0.38;
                armRPivot.rotation.set(-walkSwing * armGain, 0, 0);
                armLPivot.rotation.set(walkSwing * armGain, 0, 0);
                if (headMesh) headMesh.rotation.set(-0.08 * sprintFactor, 0, 0);
            }
            const dirSign = state.speed >= 0 ? 1 : -1;
            const leanX = absSpd > 0.6 ? (0.28 * sprintFactor * dirSign) : 0;
            bodyPivot.rotation.set(leanX, 0, 0);
            updateCapeWave(totalTime || 0, 0.8 + absSpd * (0.5 + sprintFactor * 1.15));

            // Reuse existing dustPool for subtle Flash sprint trail puffs
            if (sprintFactor > 0.35 && state.dustOffTimer <= 0) {
                state.sprintDustTimer = (state.sprintDustTimer || 0) - dt;
                if (state.sprintDustTimer <= 0) {
                    state.sprintDustTimer = 0.095;
                    for (let i = 0; i < dustPool.length; i++) {
                        const dp = dustPool[i];
                        if (dp.active) continue;
                        dp.active = true;
                        dp.age = 0;
                        dp.life = 0.34;
                        dp.vx = (Math.random() - 0.5) * 0.7;
                        dp.vy = 0.35 + Math.random() * 0.35;
                        dp.vz = -1.6 - Math.random() * 0.8;
                        dp.mesh.position.set((Math.random() - 0.5) * 0.36, 0.18, -0.35);
                        dp.mesh.scale.setScalar(0.95);
                        dp.mat.opacity = 0.42;
                        dp.mesh.visible = true;
                        break;
                    }
                }
            } else {
                state.sprintDustTimer = 0;
            }

            const targetGroundedFov = 60 + sprintFactor * 8.5;
            if (Math.abs(camera.fov - targetGroundedFov) > 0.05) {
                camera.fov += (targetGroundedFov - camera.fov) * (1 - Math.exp(-6 * dt));
                camera.updateProjectionMatrix();
            }

            if (keysHeld.has(' ')) {
                startTakeoffFromGround();
            }
        } else if (state.phase === 'falling') {
            // Çatı kenarından boşluğa düşüş (yerçekimi)
            state.speed *= Math.exp(-3.0 * dt);
            state.velY = Math.max(-36, state.velY - 24.0 * dt);
            state.pos.y += state.velY * dt;

            const flail = Math.sin((totalTime || 0) * 18);
            armRPivot.rotation.x = -1.2 + flail * 0.65;
            armLPivot.rotation.x = -1.2 - flail * 0.65;
            legL.rotation.x = flail * 0.45;
            legR.rotation.x = -flail * 0.45;
            bodyPivot.rotation.x = 0.25;
            updateCapeWave(totalTime || 0, 22);

            const curGroundY = getSurfaceHeightAt(state.pos.x, state.pos.z, true);
            if (state.pos.y <= curGroundY) {
                state.pos.y = curGroundY;
                state.velY = 0;
                state.speed = 0;
                state.phase = 'splat';
                state.splatTimer = 0;
                playComedyUhSFX();
                syncHUD();
            }
        } else if (state.phase === 'splat') {
            // Minecraft tarzı yüzüstü (face-down) serilme pozu (0 - 0.95 sn)
            state.splatTimer += dt;
            bodyPivot.position.y = 0.22;
            bodyPivot.rotation.set(Math.PI * 0.48, 0, 0);
            torsoPivot.rotation.set(0, 0, 0);
            armRPivot.rotation.set(-0.35, 0, -1.15);
            armLPivot.rotation.set(-0.35, 0, 1.15);
            legL.rotation.set(0.05, 0, 0.14);
            legR.rotation.set(0.05, 0, -0.14);
            updateCapeWave(totalTime || 0, 0.6);

            if (state.splatTimer >= 0.95) {
                state.phase = 'recover';
                syncHUD();
            }
        } else if (state.phase === 'recover') {
            // Yüzüstü pozdan toparlanıp ayağa kalkma (0.95 - 1.60 sn)
            state.splatTimer += dt;
            const p = Math.min(1, (state.splatTimer - 0.95) / 0.65);
            const ease = p * p * (3 - 2 * p);
            const inv = 1 - ease;

            bodyPivot.position.y = 0.22 * inv;
            bodyPivot.rotation.set(Math.PI * 0.48 * inv, 0, 0);
            torsoPivot.rotation.set(0, 0, 0);
            armRPivot.rotation.set(-0.35 * inv, 0, -1.15 * inv);
            armLPivot.rotation.set(-0.35 * inv, 0, 1.15 * inv);
            legL.rotation.set(0.05 * inv, 0, 0.14 * inv);
            legR.rotation.set(0.05 * inv, 0, -0.14 * inv);
            updateCapeWave(totalTime || 0, 1.0);

            if (p >= 1) {
                bodyPivot.position.y = 0;
                bodyPivot.rotation.set(0, 0, 0);
                torsoPivot.rotation.set(0, 0, 0);
                armRPivot.rotation.set(0, 0, 0);
                armLPivot.rotation.set(0, 0, 0);
                legL.rotation.set(0, 0, 0);
                legR.rotation.set(0, 0, 0);
                state.phase = 'grounded';
                state.dustOffTimer = 0.9;
                setStage('yerde');
                for (let i = 0; i < dustPool.length; i++) {
                    const dp = dustPool[i];
                    const side = i % 2 === 0 ? 1 : -1;
                    dp.active = true;
                    dp.age = 0;
                    dp.life = 0.5 + (i % 3) * 0.09;
                    dp.vx = side * (0.35 + (i % 3) * 0.14);
                    dp.vy = -0.15 + (i % 2) * 0.12;
                    dp.vz = 0.25 + (i % 3) * 0.12;
                    dp.mesh.position.set(side * (0.18 + (i % 3) * 0.08), 1.25 + (i % 3) * 0.12, 0.22);
                    dp.mesh.scale.setScalar(0.85 + (i % 3) * 0.2);
                    dp.mat.opacity = 0.62;
                    dp.mesh.visible = true;
                }
                if (window.SfxEngine && typeof window.SfxEngine.playDustOff === 'function') {
                    window.SfxEngine.playDustOff();
                }
                if (window.SfxEngine && typeof window.SfxEngine.playSupermanLand === 'function') {
                    window.SfxEngine.playSupermanLand();
                }
                syncHUD();
            }
        } else {
            // Free Fly / Street Scan
            const fwd = (keysHeld.has('w') || keysHeld.has('arrowup')) ? 1 : 0;
            const back = (keysHeld.has('s') || keysHeld.has('arrowdown')) ? 1 : 0;
            const left = (keysHeld.has('a') || keysHeld.has('arrowleft')) ? 1 : 0;
            const right = (keysHeld.has('d') || keysHeld.has('arrowright')) ? 1 : 0;
            const up = (keysHeld.has(' ') || touchState.up) ? 1 : 0;
            const down = (keysHeld.has('shift') || keysHeld.has('c') || touchState.down) ? 1 : 0;
            const turbo = keysHeld.has('e') || touchState.turbo;

            const turnDir = Math.max(-1, Math.min(1, (left - right) - joyX));
            state.yaw += turnDir * 2.1 * dt;

            const maxSpd = turbo ? TURBO_SPEED : BASE_SPEED;
            let targetSpd = 0;
            if (Math.abs(joyY) > 0.01) {
                targetSpd = joyY >= 0 ? joyY * maxSpd : joyY * BASE_SPEED * 0.55;
            } else if (fwd && !back) {
                targetSpd = maxSpd;
            } else if (back && !fwd) {
                targetSpd = -BASE_SPEED * 0.55;
            } else if (turbo) {
                targetSpd = maxSpd;
            }

            state.speed += (targetSpd - state.speed) * (1 - Math.exp(-5.5 * dt));

            moveWithBuildingCollision(
                Math.sin(state.yaw) * state.speed * dt,
                Math.cos(state.yaw) * state.speed * dt,
                state.pos.y,
                0.5
            );
            applyEntitySeparation(totalTime || 0);

            const surfaceY = getSurfaceHeightAt(state.pos.x, state.pos.z, true);
            const minSafeY = surfaceY + MIN_ALTITUDE;

            // Vertical movement or Altitude Lock (~12m above street/surface)
            if (state.altitudeLock && !up && !down) {
                const lockTargetY = Math.max(minSafeY, surfaceY + STREET_SCAN_ALTITUDE);
                state.pos.y += (lockTargetY - state.pos.y) * (1 - Math.exp(-4.5 * dt));
                state.velY = 0;
            } else {
                const targetVelY = (up - down) * (turbo ? 18 : 11);
                state.velY += (targetVelY - state.velY) * (1 - Math.exp(-7 * dt));
                state.pos.y = state.pos.y + state.velY * dt;
                if (down && state.pos.y <= minSafeY) {
                    startLanding();
                } else {
                    state.pos.y = Math.max(minSafeY, Math.min(MAX_ALTITUDE, state.pos.y));
                }
            }

            // Banking & forward pitch
            const targetBank = -turnDir * 0.48;
            state.bankAngle += (targetBank - state.bankAngle) * (1 - Math.exp(-8 * dt));

            const speedRatio = Math.min(1, Math.abs(state.speed) / BASE_SPEED);
            const targetPitch = 0.28 + 1.12 * speedRatio;
            state.flightPitch += (targetPitch - state.flightPitch) * (1 - Math.exp(-6 * dt));

            bodyPivot.rotation.x = state.flightPitch;
            bodyPivot.rotation.z = state.bankAngle;
            armRPivot.rotation.x = -Math.PI * (0.4 + 0.58 * speedRatio);
            armLPivot.rotation.x = 0.15 * speedRatio;

            updateCapeWave(totalTime || 0, Math.abs(state.speed) + 4);
            flightTheme.tickFrame(dt);

            const targetFov = turbo && Math.abs(state.speed) > BASE_SPEED ? 76 : (60 + Math.min(8, Math.abs(state.speed) * 0.15));
            if (Math.abs(camera.fov - targetFov) > 0.05) {
                camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-5 * dt));
                camera.updateProjectionMatrix();
            }
        }

        rootGroup.position.set(state.pos.x, state.pos.y, state.pos.z);
        rootGroup.rotation.y = state.yaw;

        for (let i = 0; i < dustPool.length; i++) {
            const dp = dustPool[i];
            if (!dp.active) continue;
            dp.age += dt;
            if (dp.age >= dp.life) {
                dp.active = false;
                dp.mat.opacity = 0;
                dp.mesh.visible = false;
                continue;
            }
            const frac = dp.age / dp.life;
            dp.mesh.position.x += dp.vx * dt;
            dp.mesh.position.y += dp.vy * dt;
            dp.mesh.position.z += dp.vz * dt;
            dp.mesh.scale.setScalar(1 + frac * 0.65);
            dp.mat.opacity = 0.62 * (1 - frac);
        }

        // Watcher NPC Trio güncellemesi (detective -> businessman -> girl)
        if (watcherGroup) {
            if (!watcherState.active) {
                watcherState.cooldown -= dt;
                if (watcherState.cooldown <= 0 && (state.phase === 'flying' || state.phase === 'grounded')) {
                    const nextType = WATCHER_ORDER[watcherState.orderIdx % WATCHER_ORDER.length];
                    watcherState.orderIdx = (watcherState.orderIdx + 1) % WATCHER_ORDER.length;
                    watcherState.type = nextType;

                    let spawnX = null, spawnY = 0, spawnZ = null, spawnMode = 'ground';

                    const findSafeGroundSpot = () => {
                        const offsets = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, Math.PI];
                        const dists = [22, 28, 16, 36];
                        for (let di = 0; di < dists.length; di++) {
                            for (let oi = 0; oi < offsets.length; oi++) {
                                const ang = state.yaw + offsets[oi];
                                const cx = state.pos.x + Math.sin(ang) * dists[di];
                                const cz = state.pos.z + Math.cos(ang) * dists[di];
                                const hy = getSurfaceHeightAt(cx, cz, false);
                                if (hy <= 0.1) return { x: cx, y: 0, z: cz, mode: 'ground' };
                            }
                        }
                        return {
                            x: state.pos.x + Math.sin(state.yaw) * 22,
                            y: 0,
                            z: state.pos.z + Math.cos(state.yaw) * 22,
                            mode: 'ground'
                        };
                    };

                    const findSafeRoofSpot = () => {
                        if (typeof window.getBuildingRoofTopY !== 'function') return null;
                        const baseAng = Math.random() * Math.PI * 2;
                        for (let sIdx = 0; sIdx < 16; sIdx++) {
                            const ang = baseAng + (sIdx / 16) * Math.PI * 2;
                            const dist = 28 + (sIdx % 4) * 10;
                            const cx = state.pos.x + Math.sin(ang) * dist;
                            const cz = state.pos.z + Math.cos(ang) * dist;
                            const ry = window.getBuildingRoofTopY(cx, cz, 0.35);
                            if (typeof ry === 'number' && Number.isFinite(ry) && ry >= 4.0) {
                                return { x: cx, y: ry, z: cz, mode: 'roof' };
                            }
                        }
                        return null;
                    };

                    if (nextType === 'girl') {
                        // Never cancel Girl spawn: guaranteed sidewalk/ground fallback
                        const spot = findSafeGroundSpot();
                        spawnX = spot.x; spawnY = spot.y; spawnZ = spot.z; spawnMode = spot.mode;
                    } else if (state.phase === 'flying') {
                        const spot = findSafeRoofSpot() || findSafeGroundSpot();
                        spawnX = spot.x; spawnY = spot.y; spawnZ = spot.z; spawnMode = spot.mode;
                    } else {
                        const spot = findSafeGroundSpot();
                        spawnX = spot.x; spawnY = spot.y; spawnZ = spot.z; spawnMode = spot.mode;
                    }

                    WATCHER_ORDER.forEach((key) => {
                        if (watcherModels[key]) watcherModels[key].visible = (key === nextType);
                    });

                    watcherGroup.position.set(spawnX, spawnY, spawnZ);
                    watcherGroup.rotation.y = Math.atan2(state.pos.x - spawnX, state.pos.z - spawnZ);
                    watcherGroup.visible = true;
                    watcherState.active = true;
                    watcherState.life = 28.0;
                    watcherState.stung = false;
                    try { console.log('[NPC]', { type: nextType, mode: spawnMode }); } catch (_) {}
                }
            } else {
                const wx = watcherGroup.position.x;
                const wz = watcherGroup.position.z;
                const targetYaw = Math.atan2(state.pos.x - wx, state.pos.z - wz);
                watcherGroup.rotation.y += shortestAngleDiff(watcherGroup.rotation.y, targetYaw) * (1 - Math.exp(-8 * dt));

                const distToSup = Math.hypot(state.pos.x - wx, state.pos.z - wz);
                if (!watcherState.stung && distToSup <= 52) {
                    watcherState.stung = true;
                    if (window.SfxEngine) {
                        if (watcherState.type === 'detective' && typeof window.SfxEngine.playScarySting === 'function') {
                            window.SfxEngine.playScarySting();
                        } else if (watcherState.type === 'businessman' && typeof window.SfxEngine.playBusinessmanSting === 'function') {
                            window.SfxEngine.playBusinessmanSting();
                        } else if (watcherState.type === 'girl' && typeof window.SfxEngine.playPleasantSting === 'function') {
                            window.SfxEngine.playPleasantSting();
                        }
                    }
                }
                watcherState.life -= dt;
                if (distToSup > 92 || watcherState.life <= 0) {
                    watcherGroup.visible = false;
                    watcherState.active = false;
                    watcherState.stung = false;
                    watcherState.cooldown = 18 + Math.random() * 10;
                }
            }
        }

        // Camera tracking (eye-level over-shoulder when grounded/splat/recover, cinematic 3rd-person in flight)
        const isGroundedCam = state.phase === 'grounded' || state.phase === 'splat' || state.phase === 'recover';
        const followDist = isGroundedCam ? 3.2 : (7.2 + Math.abs(state.speed) * 0.065);
        const followHeight = isGroundedCam ? 2.05 : (state.phase === 'takeoff' ? 2.4 : (2.6 + Math.abs(state.speed) * 0.015));
        const desiredCamX = state.pos.x - Math.sin(state.yaw) * followDist + camShakeX;
        const desiredCamY = Math.max(1.6, state.pos.y + followHeight + camShakeY);
        const desiredCamZ = state.pos.z - Math.cos(state.yaw) * followDist;

        if (!state.camInitialized) {
            state.camPos.x = desiredCamX;
            state.camPos.y = desiredCamY;
            state.camPos.z = desiredCamZ;
            state.camInitialized = true;
        } else {
            const camLerp = 1 - Math.exp(-(isGroundedCam ? 12 : 9) * dt);
            state.camPos.x += (desiredCamX - state.camPos.x) * camLerp;
            state.camPos.y += (desiredCamY - state.camPos.y) * camLerp;
            state.camPos.z += (desiredCamZ - state.camPos.z) * camLerp;
        }

        camera.position.set(state.camPos.x, state.camPos.y, state.camPos.z);
        const lookAhead = isGroundedCam ? 10.0 : (state.phase === 'takeoff' ? 1.5 : (4.0 + Math.abs(state.speed) * 0.08));
        const lookY = isGroundedCam ? (state.pos.y + 1.85) : (state.pos.y + 0.8);
        camera.lookAt(
            state.pos.x + Math.sin(state.yaw) * lookAhead,
            lookY,
            state.pos.z + Math.cos(state.yaw) * lookAhead
        );

        syncHUD();
    }

    // --- Input Listeners ---
    function isInputFocused() {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    }

    function bindEvents() {
        window.addEventListener('keydown', (e) => {
            if (!state.active) return;
            if (isInputFocused()) return;
            const k = String(e.key || '').toLowerCase();
            if (!k) return;
            if (k === 'escape') {
                e.preventDefault();
                if (typeof window.resetSimulationFromSuperman === 'function') window.resetSimulationFromSuperman();
                else if (typeof window.exitSupermanMode === 'function') window.exitSupermanMode();
                return;
            }
            if (k === 'l') {
                e.preventDefault();
                toggleLandTakeoff();
                return;
            }
            if (['w', 'a', 's', 'd', 'e', 'c', 'shift', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
                e.preventDefault();
                keysHeld.add(k);
            }
        });

        window.addEventListener('keyup', (e) => {
            if (!state.active) return;
            const k = String(e.key || '').toLowerCase();
            keysHeld.delete(k);
        });

        window.addEventListener('blur', () => {
            keysHeld.clear();
            Object.keys(touchState).forEach(k => { touchState[k] = false; });
        });

        const exitBtn = document.getElementById('superman-exit-btn');
        if (exitBtn) {
            exitBtn.addEventListener('click', () => {
                if (typeof window.resetSimulationFromSuperman === 'function') window.resetSimulationFromSuperman();
                else if (typeof window.exitSupermanMode === 'function') window.exitSupermanMode();
                exitBtn.blur();
            });
        }

        const landBtn = document.getElementById('superman-land-btn');
        if (landBtn) {
            landBtn.addEventListener('click', () => {
                toggleLandTakeoff();
                landBtn.blur();
            });
        }

        const badgeBtn = document.getElementById('superman-hud-btn');
        if (badgeBtn) {
            badgeBtn.addEventListener('click', () => {
                if (state.active) {
                    if (typeof window.exitSupermanMode === 'function') window.exitSupermanMode();
                } else {
                    if (typeof window.enterSupermanMode === 'function') window.enterSupermanMode();
                }
                badgeBtn.blur();
            });
        }

        const mobBtns = document.querySelectorAll('#superman-mobile-controls [data-fly]');
        mobBtns.forEach(btn => {
            const action = btn.getAttribute('data-fly');
            if (!action || !(action in touchState)) return;
            let activePid = null;
            const setPressed = (on) => {
                touchState[action] = on;
                btn.classList.toggle('is-pressed', on);
            };
            btn.addEventListener('pointerdown', (e) => {
                if (activePid !== null) return;
                e.preventDefault();
                e.stopPropagation();
                activePid = e.pointerId;
                try { btn.setPointerCapture(e.pointerId); } catch (_) {}
                setPressed(true);
            });
            ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => {
                btn.addEventListener(ev, (e) => {
                    if (activePid !== null && e.pointerId !== undefined && e.pointerId !== activePid) return;
                    activePid = null;
                    try {
                        if (e.pointerId !== undefined && btn.hasPointerCapture && btn.hasPointerCapture(e.pointerId)) {
                            btn.releasePointerCapture(e.pointerId);
                        }
                    } catch (_) {}
                    setPressed(false);
                });
            });
        });
    }

    window.addEventListener('hamburgSim:langchange', () => {
        const landBtn = document.getElementById('superman-land-btn');
        if (landBtn && window.I18N && typeof window.I18N.t === 'function') {
            const isG = state.phase === 'grounded';
            const lbl = window.I18N.t(isG ? 'superman.takeoff' : 'superman.land');
            landBtn.setAttribute('title', lbl);
            landBtn.setAttribute('aria-label', lbl);
        }
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindEvents);
    } else {
        bindEvents();
    }

    window.SupermanMode = {
        get active() { return state.active; },
        get phase() { return state.phase; },
        get speed() { return Math.abs(state.speed || 0); },
        get turboActive() { return !!(keysHeld.has('e') || touchState.turbo); },
        get stage() { return state.stage; },
        get position() { return state.pos; },
        get yaw() { return state.yaw; },
        isFlying: () => !!(state.active && state.phase === 'flying'),
        isThemeEnabled: () => !!state.themeEnabled,
        isThemePlaying: () => !!(state.active && state.themeEnabled && flightTheme.running && !flightTheme.isCassettePlaying()),
        setThemeEnabled,
        setStage,
        enter,
        exit,
        update,
        toggleAltitudeLock,
        toggleLandTakeoff
    };
})();
