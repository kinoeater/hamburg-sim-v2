(function () {
    'use strict';

    const MASTER_GAIN = 0.72;

    const state = {
        ctx: null,
        master: null,
        noiseBuffer: null,
        unlocked: false,
        muted: false,
        musicMuted: false,
        musicStep: 0,
        musicStepTimer: 0,

        // Continuous nodes
        engineOsc: null,
        engineFilter: null,
        engineGain: null,

        roadSource: null,
        roadFilter: null,
        roadGain: null,

        windSource: null,
        windFilter: null,
        windGain: null,

        ambientSource: null,
        ambientFilter: null,
        ambientGain: null,

        trainSource: null,
        trainFilter: null,
        trainGain: null,

        musicGain: null,

        // Timers & edge-detection caches
        prevSpeedKmh: 0,
        brakeCooldown: 0,
        blinkerTimer: 0,
        blinkerPhase: true,
        prevTurnSignal: null,
        stepTimer: 0,
        birdTimer: 3.5,
        passByCooldown: 0,
        prevTurbo: false,
        scaryStingUntil: 0
    };

    function createNoiseBuffer(ctx) {
        const len = Math.floor(ctx.sampleRate * 2.0);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        return buf;
    }

    function createSeamlessCabinNoiseBuffer(ctx) {
        const len = Math.floor(ctx.sampleRate * 3.0);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let b = 0;
        for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            b = b * 0.96 + white * 0.12;
            data[i] = Math.max(-1, Math.min(1, b * 1.4));
        }
        // Crossfade loop seam so 3s buffer loops without any pulse
        const fadeLen = Math.min(2048, Math.floor(len * 0.05));
        for (let i = 0; i < fadeLen; i++) {
            const t = i / fadeLen;
            data[i] = data[i] * t + data[len - fadeLen + i] * (1 - t);
        }
        return buf;
    }

    function ensureAudioGraph() {
        if (state.ctx) return state.ctx;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;

        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = state.muted ? 0 : MASTER_GAIN;
        master.connect(ctx.destination);

        const noiseBuffer = createNoiseBuffer(ctx);
        const cabinNoiseBuffer = createSeamlessCabinNoiseBuffer(ctx);

        // 1. Single Clean Car Engine Tone (1 triangle oscillator, no detune -> soft low-pass -> gain)
        const engineOsc = ctx.createOscillator();
        engineOsc.type = 'triangle';
        engineOsc.frequency.value = 38;

        const engineFilter = ctx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 140;
        engineFilter.Q.value = 0.7;

        const engineGain = ctx.createGain();
        engineGain.gain.value = 0;

        engineOsc.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(master);
        engineOsc.start();

        // 1b. Main Cabin / Road Hum (seamless soft brown/pink noise -> low-pass -> gain)
        const roadSource = ctx.createBufferSource();
        roadSource.buffer = cabinNoiseBuffer;
        roadSource.loop = true;

        const roadFilter = ctx.createBiquadFilter();
        roadFilter.type = 'lowpass';
        roadFilter.frequency.value = 110;
        roadFilter.Q.value = 0.65;

        const roadGain = ctx.createGain();
        roadGain.gain.value = 0;

        roadSource.connect(roadFilter);
        roadFilter.connect(roadGain);
        roadGain.connect(master);
        roadSource.start();

        // 2. Superman Flight Wind (noise -> band-pass -> gain)
        const windSource = ctx.createBufferSource();
        windSource.buffer = noiseBuffer;
        windSource.loop = true;

        const windFilter = ctx.createBiquadFilter();
        windFilter.type = 'bandpass';
        windFilter.frequency.value = 320;
        windFilter.Q.value = 1.5;

        const windGain = ctx.createGain();
        windGain.gain.value = 0;

        windSource.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(master);
        windSource.start();

        // 3. Sky Ambient Breeze (noise -> gentle low-pass -> gain)
        const ambientSource = ctx.createBufferSource();
        ambientSource.buffer = noiseBuffer;
        ambientSource.loop = true;

        const ambientFilter = ctx.createBiquadFilter();
        ambientFilter.type = 'lowpass';
        ambientFilter.frequency.value = 260;
        ambientFilter.Q.value = 0.7;

        const ambientGain = ctx.createGain();
        ambientGain.gain.value = 0;

        ambientSource.connect(ambientFilter);
        ambientFilter.connect(ambientGain);
        ambientGain.connect(master);
        ambientSource.start();

        // 4. Train Distance Rumble Hook (noise -> low-pass -> gain)
        const trainSource = ctx.createBufferSource();
        trainSource.buffer = noiseBuffer;
        trainSource.loop = true;

        const trainFilter = ctx.createBiquadFilter();
        trainFilter.type = 'lowpass';
        trainFilter.frequency.value = 150;
        trainFilter.Q.value = 1.1;

        const trainGain = ctx.createGain();
        trainGain.gain.value = 0;

        trainSource.connect(trainFilter);
        trainFilter.connect(trainGain);
        trainGain.connect(master);
        trainSource.start();

        state.ctx = ctx;
        state.master = master;
        state.noiseBuffer = noiseBuffer;
        state.engineOsc = engineOsc;
        state.engineFilter = engineFilter;
        state.engineGain = engineGain;
        state.roadSource = roadSource;
        state.roadFilter = roadFilter;
        state.roadGain = roadGain;
        state.windSource = windSource;
        state.windFilter = windFilter;
        state.windGain = windGain;
        state.ambientSource = ambientSource;
        state.ambientFilter = ambientFilter;
        state.ambientGain = ambientGain;
        state.trainSource = trainSource;
        state.trainFilter = trainFilter;
        state.trainGain = trainGain;

        const musicGain = ctx.createGain();
        musicGain.gain.value = state.musicMuted ? 0 : 1;
        musicGain.connect(master);
        state.musicGain = musicGain;

        return ctx;
    }

    function unlockAudio() {
        const ctx = ensureAudioGraph();
        if (!ctx) return;
        state.unlocked = true;
        if (ctx.state === 'suspended' && !document.hidden) {
            ctx.resume().catch(() => {});
        }
    }

    function bindLifecycle() {
        const onInteract = () => unlockAudio();
        ['touchstart', 'pointerdown', 'keydown'].forEach((ev) => {
            window.addEventListener(ev, onInteract, { passive: true });
        });

        document.addEventListener('visibilitychange', () => {
            if (!state.ctx) return;
            if (document.hidden) {
                silenceContinuous(state.ctx.currentTime);
                if (state.ctx.state === 'running') {
                    state.ctx.suspend().catch(() => {});
                }
            } else if (state.unlocked && state.ctx.state === 'suspended') {
                state.ctx.resume().catch(() => {});
            }
        });
    }

    function silenceContinuous(now) {
        if (!state.ctx) return;
        const t = now !== undefined ? now : state.ctx.currentTime;
        if (state.engineGain) state.engineGain.gain.setTargetAtTime(0, t, 0.03);
        if (state.roadGain) state.roadGain.gain.setTargetAtTime(0, t, 0.03);
        if (state.windGain) state.windGain.gain.setTargetAtTime(0, t, 0.04);
        if (state.ambientGain) state.ambientGain.gain.setTargetAtTime(0, t, 0.06);
        if (state.trainGain) state.trainGain.gain.setTargetAtTime(0, t, 0.05);
    }

    function canPlayOneShot() {
        return !!(state.ctx && state.unlocked && !state.muted && !document.hidden && state.ctx.state === 'running');
    }

    function setMuted(muted) {
        state.muted = !!muted;
        if (!state.ctx || !state.master) return;
        const now = state.ctx.currentTime;
        state.master.gain.setTargetAtTime(state.muted ? 0 : MASTER_GAIN, now, 0.02);
        if (state.muted) {
            silenceContinuous(now);
        }
    }

    function setMusicMuted(muted) {
        state.musicMuted = !!muted;
        if (!state.ctx || !state.musicGain) return;
        const now = state.ctx.currentTime;
        state.musicGain.gain.setTargetAtTime(state.musicMuted ? 0 : 1, now, 0.04);
    }

    function playAmbientMusicStep() {
        if (!canPlayOneShot() || state.musicMuted || !state.musicGain) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;
        const chords = [
            [220.00, 261.63, 329.63],
            [174.61, 220.00, 261.63],
            [196.00, 246.94, 293.66],
            [164.81, 196.00, 246.94]
        ];
        const chord = chords[state.musicStep % chords.length];
        state.musicStep++;
        chord.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = idx === 0 ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(freq, now);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(idx === 0 ? 0.020 : 0.011, now + 0.55);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.0);
            osc.connect(gain);
            gain.connect(state.musicGain);
            osc.start(now);
            osc.stop(now + 3.1);
        });
    }

    function computeGearRpm(speedKmh) {
        const s = Math.max(0, speedKmh);
        if (s < 25) return s / 25;
        if (s < 50) return 0.28 + ((s - 25) / 25) * 0.72;
        if (s < 80) return 0.34 + ((s - 50) / 30) * 0.66;
        return Math.min(1.0, 0.40 + ((s - 80) / 55) * 0.60);
    }

    function playBlinkerTick(isTickOn) {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const freq = isTickOn === false ? 740 : 960;
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.55, now + 0.022);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.055, now + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);

        osc.connect(gain);
        gain.connect(state.master);
        osc.start(now);
        osc.stop(now + 0.03);
    }

    function playHardBrake() {
        if (!canPlayOneShot() || state.brakeCooldown > 0) return;
        state.brakeCooldown = 1.15;
        const ctx = state.ctx;
        const now = ctx.currentTime;

        const src = ctx.createBufferSource();
        src.buffer = state.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1150, now);
        filter.frequency.exponentialRampToValueAtTime(780, now + 0.2);
        filter.Q.value = 2.6;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.065, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(state.master);
        src.start(now);
        src.stop(now + 0.24);
    }

    function playFootstep() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118 + Math.random() * 18, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.045);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

        osc.connect(gain);
        gain.connect(state.master);
        osc.start(now);
        osc.stop(now + 0.06);
    }

    function playSupermanTakeoff() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;

        const src = ctx.createBufferSource();
        src.buffer = state.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(220, now);
        filter.frequency.exponentialRampToValueAtTime(920, now + 0.42);
        filter.Q.value = 1.8;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.09, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(state.master);
        src.start(now);
        src.stop(now + 0.48);
    }

    function playSupermanLand() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(115, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);

        osc.connect(gain);
        gain.connect(state.master);
        osc.start(now);
        osc.stop(now + 0.22);
    }

    function playSupermanTurbo() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;

        const src = ctx.createBufferSource();
        src.buffer = state.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(520, now);
        filter.frequency.exponentialRampToValueAtTime(240, now + 0.35);
        filter.Q.value = 1.3;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.085, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(state.master);
        src.start(now);
        src.stop(now + 0.4);
    }

    function playDustOff() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;
        [0, 0.18].forEach((offset) => {
            const t0 = now + offset;
            const src = ctx.createBufferSource();
            src.buffer = state.noiseBuffer;

            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(1350, t0);
            filter.frequency.exponentialRampToValueAtTime(860, t0 + 0.11);
            filter.Q.value = 1.6;

            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(0.048, t0 + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);

            src.connect(filter);
            filter.connect(gain);
            gain.connect(state.master);
            src.start(t0);
            src.stop(t0 + 0.13);
        });
    }

    function playScarySting() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;
        if (now < state.scaryStingUntil) return;
        state.scaryStingUntil = now + 5.6;

        // 1. Deep Dark Bass Drone (~58.27 Hz)
        const droneOsc = ctx.createOscillator();
        const droneFilter = ctx.createBiquadFilter();
        const droneGain = ctx.createGain();
        droneOsc.type = 'sine';
        droneOsc.frequency.setValueAtTime(58.27, now);
        droneFilter.type = 'lowpass';
        droneFilter.frequency.setValueAtTime(135, now);

        droneGain.gain.setValueAtTime(0.0001, now);
        droneGain.gain.linearRampToValueAtTime(0.085, now + 1.35);
        droneGain.gain.exponentialRampToValueAtTime(0.0001, now + 5.2);

        droneOsc.connect(droneFilter);
        droneFilter.connect(droneGain);
        droneGain.connect(state.master);
        droneOsc.start(now);
        droneOsc.stop(now + 5.3);

        // 2. Echo Delay Chain for Minor Music-Box / Detuned Piano Notes
        const delay = ctx.createDelay(1.0);
        delay.delayTime.value = 0.36;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.34;
        const echoFilter = ctx.createBiquadFilter();
        echoFilter.type = 'lowpass';
        echoFilter.frequency.value = 1750;
        const melodyBus = ctx.createGain();
        melodyBus.gain.value = 1.0;

        melodyBus.connect(state.master);
        melodyBus.connect(delay);
        delay.connect(echoFilter);
        echoFilter.connect(feedback);
        feedback.connect(delay);
        echoFilter.connect(state.master);

        // Eerie minor/half-step sequence: C#5 -> D5 -> A4 -> G#4 -> F4
        const notes = [
            { f: 554.37, t: 0.25 },
            { f: 587.33, t: 1.05 },
            { f: 440.00, t: 1.85 },
            { f: 415.30, t: 2.65 },
            { f: 349.23, t: 3.50 }
        ];
        notes.forEach((n) => {
            const t0 = now + n.t;
            [
                { type: 'sine', detune: -7, vol: 0.042 },
                { type: 'triangle', detune: 8, vol: 0.022 }
            ].forEach((voice) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = voice.type;
                osc.frequency.setValueAtTime(n.f, t0);
                osc.detune.setValueAtTime(voice.detune, t0);

                gain.gain.setValueAtTime(0.0001, t0);
                gain.gain.linearRampToValueAtTime(voice.vol, t0 + 0.008);
                gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.55);

                osc.connect(gain);
                gain.connect(melodyBus);
                osc.start(t0);
                osc.stop(t0 + 1.65);
            });
        });
    }

    function playBirdChirp() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;
        const notes = Math.random() > 0.45 ? 2 : 1;

        for (let i = 0; i < notes; i++) {
            const t0 = now + i * 0.11;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            const f0 = 2400 + Math.random() * 900;
            osc.frequency.setValueAtTime(f0, t0);
            osc.frequency.exponentialRampToValueAtTime(f0 * 1.25, t0 + 0.035);
            osc.frequency.exponentialRampToValueAtTime(f0 * 0.92, t0 + 0.075);

            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(0.016, t0 + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);

            osc.connect(gain);
            gain.connect(state.master);
            osc.start(t0);
            osc.stop(t0 + 0.085);
        }
    }

    function playVehiclePassBy(speedKmh) {
        if (!canPlayOneShot() || state.passByCooldown > 0) return;
        state.passByCooldown = 2.8;
        const ctx = state.ctx;
        const now = ctx.currentTime;

        const src = ctx.createBufferSource();
        src.buffer = state.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        const hiFreq = Math.min(480, 240 + (speedKmh || 40) * 3.2);
        filter.frequency.setValueAtTime(hiFreq, now);
        filter.frequency.exponentialRampToValueAtTime(135, now + 0.42);
        filter.Q.value = 1.4;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.065, now + 0.14);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(state.master);
        src.start(now);
        src.stop(now + 0.46);
    }

    function playBikeBell() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;
        [0, 0.11].forEach((offset) => {
            const t0 = now + offset;
            [1760, 2640].forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, t0);
                gain.gain.setValueAtTime(0.0001, t0);
                gain.gain.linearRampToValueAtTime(idx === 0 ? 0.045 : 0.022, t0 + 0.004);
                gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
                osc.connect(gain);
                gain.connect(state.master);
                osc.start(t0);
                osc.stop(t0 + 0.25);
            });
        });
    }

    function updateTrain(distance) {
        if (!state.ctx || !state.trainGain || !state.unlocked || state.muted || document.hidden) return;
        const now = state.ctx.currentTime;
        if (typeof distance !== 'number' || !isFinite(distance) || distance > 90) {
            state.trainGain.gain.setTargetAtTime(0, now, 0.08);
            return;
        }
        const prox = Math.max(0, 1 - distance / 90);
        state.trainGain.gain.setTargetAtTime(prox * prox * 0.06, now, 0.08);
        state.trainFilter.frequency.setTargetAtTime(110 + prox * 160, now, 0.08);
    }

    function update(s) {
        if (!s) return;
        const dt = Math.min(Math.max(s.dt || 0, 0), 0.1);
        if (state.brakeCooldown > 0) state.brakeCooldown = Math.max(0, state.brakeCooldown - dt);
        if (state.passByCooldown > 0) state.passByCooldown = Math.max(0, state.passByCooldown - dt);

        if (!state.ctx || !state.unlocked || state.muted || document.hidden || state.ctx.state !== 'running') {
            state.prevSpeedKmh = s.speedKmh || 0;
            state.prevTurbo = !!s.supermanTurbo;
            return;
        }

        const now = state.ctx.currentTime;
        const mode = s.mode || 'car';
        const isSupermanActive = mode === 'superman' || !!s.isSuperman || document.body.classList.contains('superman-active');
        const isCarMode = mode === 'car' && !isSupermanActive;
        const speedKmh = Math.max(0, s.speedKmh || 0);

        // 1. Smooth Cabin Road Hum + Single Clean Engine Tone + Hard Brake + Blinker
        if (isCarMode) {
            const rpm = computeGearRpm(speedKmh);
            const speedNorm = Math.min(1, speedKmh / 110);

            // Main layer: seamless soft cabin/road hum (110 Hz idle -> 340 Hz speed)
            const roadCutoff = 110 + speedNorm * 230;
            const roadVol = 0.006 + speedNorm * 0.052;
            state.roadFilter.frequency.setTargetAtTime(roadCutoff, now, 0.12);
            state.roadGain.gain.setTargetAtTime(roadVol, now, 0.12);

            // Support layer: single clean triangle engine tone (calm at idle, smooth gear curve)
            const toneFreq = 38 + rpm * 46;
            const toneCutoff = 140 + rpm * 140;
            const toneVol = 0.007 + speedNorm * 0.012 + rpm * 0.010;
            state.engineOsc.frequency.setTargetAtTime(toneFreq, now, 0.12);
            state.engineFilter.frequency.setTargetAtTime(toneCutoff, now, 0.12);
            state.engineGain.gain.setTargetAtTime(toneVol, now, 0.12);

            const decelRate = dt > 0.001 ? (state.prevSpeedKmh - speedKmh) / dt : 0;
            if (s.braking && speedKmh > 16 && decelRate > 28) {
                playHardBrake();
            }

            if (s.turnSignal) {
                if (s.turnSignal !== state.prevTurnSignal) {
                    state.blinkerTimer = 0;
                    state.blinkerPhase = true;
                    playBlinkerTick(true);
                } else {
                    state.blinkerTimer += dt;
                    if (state.blinkerTimer >= 0.36) {
                        state.blinkerTimer = 0;
                        state.blinkerPhase = !state.blinkerPhase;
                        playBlinkerTick(state.blinkerPhase);
                    }
                }
            } else {
                state.blinkerTimer = 0;
            }
            state.prevTurnSignal = s.turnSignal || null;
        } else {
            state.engineGain.gain.setTargetAtTime(0, now, 0.05);
            state.roadGain.gain.setTargetAtTime(0, now, 0.05);
            state.prevTurnSignal = null;
        }
        state.prevSpeedKmh = speedKmh;

        // 2. Superman Walk & Flight Wind & Turbo
        if (mode === 'superman') {
            const supPhase = s.supermanPhase || 'grounded';
            const supSpeed = Math.max(0, s.supermanSpeed || 0);
            const isFlyingPhase = supPhase === 'flying' || supPhase === 'takeoff' || supPhase === 'landing' || supPhase === 'falling';

            if (supPhase === 'grounded' && supSpeed > 0.8) {
                state.stepTimer += dt;
                const cadence = Math.max(0.28, 0.52 - Math.min(supSpeed, 14) * 0.016);
                if (state.stepTimer >= cadence) {
                    state.stepTimer = 0;
                    playFootstep();
                }
            } else {
                state.stepTimer = 0.25;
            }

            if (isFlyingPhase) {
                const spdNorm = Math.min(1, supSpeed / 55);
                const windFreq = 260 + spdNorm * 480 + (s.supermanTurbo ? 120 : 0);
                const windVol = 0.018 + spdNorm * 0.065 + (s.supermanTurbo ? 0.025 : 0);
                state.windFilter.frequency.setTargetAtTime(windFreq, now, 0.08);
                state.windGain.gain.setTargetAtTime(windVol, now, 0.08);
            } else {
                state.windGain.gain.setTargetAtTime(0, now, 0.08);
            }

            if (s.supermanTurbo && !state.prevTurbo && isFlyingPhase) {
                playSupermanTurbo();
            }
        } else {
            state.windGain.gain.setTargetAtTime(0, now, 0.06);
        }
        state.prevTurbo = !!s.supermanTurbo;

        // 3. Sky-Aware Ambient (Birds in sunny, calm evening breeze in cloudy/sunset)
        const weather = s.weatherMode || 'sunny';
        const alt = s.supermanAltitude || 0;
        if (mode === 'menu') {
            state.ambientGain.gain.setTargetAtTime(0, now, 0.08);
        } else if (weather === 'sunny') {
            state.ambientGain.gain.setTargetAtTime(0.004, now, 0.2);
            if (alt < 35) {
                state.birdTimer -= dt;
                if (state.birdTimer <= 0) {
                    state.birdTimer = 4.0 + Math.random() * 5.0;
                    playBirdChirp();
                }
            }
        } else {
            state.ambientFilter.frequency.setTargetAtTime(weather === 'sunset' ? 220 : 280, now, 0.25);
            state.ambientGain.gain.setTargetAtTime(0.016, now, 0.25);
        }

        // 4. Nearby Fast NPC Vehicle Pass-By
        if (mode !== 'menu' && typeof s.nearestNpcDist === 'number' && s.nearestNpcDist < 9.5 && (s.nearestNpcSpeedKmh || 0) > 22) {
            playVehiclePassBy(s.nearestNpcSpeedKmh);
        }

        // 5. Train Hook
        if (typeof s.trainDist === 'number') {
            updateTrain(s.trainDist);
        }

        // 6. Background Ambient Music Channel (isolated from SFX/NPC, gated by musicMuted)
        if (!state.musicMuted && mode !== 'menu') {
            state.musicStepTimer -= dt;
            if (state.musicStepTimer <= 0) {
                state.musicStepTimer = 2.8;
                playAmbientMusicStep();
            }
        }
    }

    bindLifecycle();

    window.SfxEngine = {
        setMuted,
        setMusicMuted,
        update,
        playBlinkerTick,
        playHardBrake,
        playSupermanTakeoff,
        playSupermanLand,
        playSupermanTurbo,
        playDustOff,
        playScarySting,
        playBikeBell,
        updateTrain
    };
})();
