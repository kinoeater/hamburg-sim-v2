(function () {
    'use strict';

    const MASTER_GAIN = 0.72;

    const state = {
        ctx: null,
        master: null,
        noiseBuffer: null,
        unlocked: false,
        muted: false,

        // Continuous nodes
        engineOsc1: null,
        engineOsc2: null,
        engineFilter: null,
        engineGain: null,

        windSource: null,
        windFilter: null,
        windGain: null,

        ambientSource: null,
        ambientFilter: null,
        ambientGain: null,

        trainSource: null,
        trainFilter: null,
        trainGain: null,

        // Timers & edge-detection caches
        prevSpeedKmh: 0,
        brakeCooldown: 0,
        blinkerTimer: 0,
        blinkerPhase: true,
        prevTurnSignal: null,
        stepTimer: 0,
        birdTimer: 3.5,
        passByCooldown: 0,
        prevTurbo: false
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

    function ensureAudioGraph() {
        if (state.ctx) return state.ctx;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;

        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = state.muted ? 0 : MASTER_GAIN;
        master.connect(ctx.destination);

        const noiseBuffer = createNoiseBuffer(ctx);

        // 1. Car Engine (dual detuned oscillators -> warm low-pass -> gain)
        const engineOsc1 = ctx.createOscillator();
        const engineOsc2 = ctx.createOscillator();
        engineOsc1.type = 'triangle';
        engineOsc2.type = 'sine';
        engineOsc1.frequency.value = 48;
        engineOsc2.frequency.value = 96;

        const engineFilter = ctx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 180;
        engineFilter.Q.value = 1.2;

        const engineGain = ctx.createGain();
        engineGain.gain.value = 0;

        engineOsc1.connect(engineFilter);
        engineOsc2.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(master);
        engineOsc1.start();
        engineOsc2.start();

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
        state.engineOsc1 = engineOsc1;
        state.engineOsc2 = engineOsc2;
        state.engineFilter = engineFilter;
        state.engineGain = engineGain;
        state.windSource = windSource;
        state.windFilter = windFilter;
        state.windGain = windGain;
        state.ambientSource = ambientSource;
        state.ambientFilter = ambientFilter;
        state.ambientGain = ambientGain;
        state.trainSource = trainSource;
        state.trainFilter = trainFilter;
        state.trainGain = trainGain;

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
        const speedKmh = Math.max(0, s.speedKmh || 0);

        // 1. Car Engine + Hard Brake + Blinker
        if (mode === 'car') {
            const rpm = computeGearRpm(speedKmh);
            const f1 = 46 + rpm * 66;
            const f2 = f1 * 2.0;
            const cutoff = 160 + rpm * 240;
            const engVol = 0.028 + Math.min(1, speedKmh / 90) * 0.032 + rpm * 0.018;

            state.engineOsc1.frequency.setTargetAtTime(f1, now, 0.06);
            state.engineOsc2.frequency.setTargetAtTime(f2, now, 0.06);
            state.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
            state.engineGain.gain.setTargetAtTime(engVol, now, 0.07);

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
    }

    bindLifecycle();

    window.SfxEngine = {
        setMuted,
        update,
        playBlinkerTick,
        playHardBrake,
        playSupermanTakeoff,
        playSupermanLand,
        playSupermanTurbo,
        playBikeBell,
        updateTrain
    };
})();
