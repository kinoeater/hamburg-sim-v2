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
        musicTrackIndex: 0,
        musicTrackElapsed: 0,
        musicGapTimer: 0,
        musicFadingOut: false,
        musicDuckUntil: 0,
        musicDuckGain: null,
        musicFilter: null,
        musicDelay: null,
        musicActiveVoices: 0,
        musicPrevMode: 'menu',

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
        scaryStingUntil: 0,
        businessmanStingUntil: 0,
        pleasantStingUntil: 0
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

        const musicDuckGain = ctx.createGain();
        musicDuckGain.gain.value = 1;

        const musicFilter = ctx.createBiquadFilter();
        musicFilter.type = 'lowpass';
        musicFilter.frequency.value = 2400;
        musicFilter.Q.value = 0.7;

        const musicDelay = ctx.createDelay(1.0);
        musicDelay.delayTime.value = 0.28;
        const musicFeedback = ctx.createGain();
        musicFeedback.gain.value = 0.18;
        const musicDelaySend = ctx.createGain();
        musicDelaySend.gain.value = 0.22;

        musicFilter.connect(musicDuckGain);
        musicFilter.connect(musicDelaySend);
        musicDelaySend.connect(musicDelay);
        musicDelay.connect(musicFeedback);
        musicFeedback.connect(musicDelay);
        musicDelay.connect(musicDuckGain);
        musicDuckGain.connect(musicGain);
        musicGain.connect(master);

        state.musicGain = musicGain;
        state.musicDuckGain = musicDuckGain;
        state.musicFilter = musicFilter;
        state.musicDelay = musicDelay;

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
        state.musicGain.gain.setTargetAtTime(state.musicMuted ? 0 : 1, now, 0.05);
        if (state.musicMuted) {
            state.musicGapTimer = 0.15;
            state.musicFadingOut = false;
        }
    }

    function duckMusic(durationSec, level = 0.26) {
        if (!state.ctx || !state.musicDuckGain) return;
        const now = state.ctx.currentTime;
        const until = now + Math.max(0.5, durationSec || 2.5);
        if (until > state.musicDuckUntil) state.musicDuckUntil = until;
        state.musicDuckGain.gain.setTargetAtTime(level, now, 0.12);
    }

    const MAX_MUSIC_VOICES = 10;
    const TRACK_GAP_SEC = 0.9;

    const MUSIC_PLAYLIST = [
        // #1: Original beloved ambient drive pad (preserved intact)
        {
            id: 'ambient_classic',
            mood: 'calm',
            type: 'pad',
            stepSec: 2.8,
            durationSec: 34,
            filterHz: 2200,
            chords: [
                [220.00, 261.63, 329.63],
                [174.61, 220.00, 261.63],
                [196.00, 246.94, 293.66],
                [164.81, 196.00, 246.94]
            ]
        },
        // #2: Original Superman Hero theme (moved to single central channel)
        {
            id: 'superman_hero',
            mood: 'heroic',
            type: 'layered',
            stepSec: 0.34,
            durationSec: 32,
            filterHz: 1900,
            volScale: 0.32,
            bassWave: 'triangle',
            chordWave: 'sawtooth',
            melodyWave: 'triangle',
            bass: [65.41, 65.41, 98.0, 65.41, 87.31, 87.31, 98.0, 73.42],
            chords: [
                [130.81, 196.0, 261.63, 329.63],
                [174.61, 220.0, 261.63, 349.23],
                [196.0, 246.94, 293.66, 392.0],
                [146.83, 220.0, 293.66, 349.23]
            ],
            melody: [
                523.25, 0, 783.99, 1046.5,
                987.77, 783.99, 659.25, 783.99,
                698.46, 0, 880.0, 1046.5,
                783.99, 659.25, 587.33, 0
            ]
        },
        // #3: Hamburg Evening Lo-Fi (D minor 7)
        {
            id: 'lofi_evening',
            mood: 'lofi',
            type: 'keys',
            stepSec: 1.35,
            durationSec: 32,
            filterHz: 1150,
            wave: 'triangle',
            subWave: 'sine',
            chords: [
                [146.83, 220.00, 261.63, 329.63],
                [174.61, 220.00, 261.63, 349.23],
                [130.81, 196.00, 246.94, 293.66],
                [116.54, 174.61, 220.00, 293.66]
            ],
            melody: [587.33, 523.25, 440.00, 0, 523.25, 440.00, 392.00, 0]
        },
        // #4: Sunny Playful Synth (G major)
        {
            id: 'sunny_synth',
            mood: 'playful',
            type: 'arp',
            stepSec: 0.42,
            durationSec: 28,
            filterHz: 2600,
            wave: 'triangle',
            notes: [392.00, 493.88, 587.33, 783.99, 329.63, 493.88, 587.33, 659.25, 261.63, 392.00, 493.88, 523.25, 293.66, 369.99, 440.00, 587.33],
            bass: [98.00, 82.41, 65.41, 73.42]
        },
        // #5: Soft Electric Piano Jazz (F maj7 / D m7)
        {
            id: 'electric_jazz',
            mood: 'jazz',
            type: 'keys',
            stepSec: 0.95,
            durationSec: 34,
            filterHz: 1550,
            wave: 'sine',
            subWave: 'triangle',
            chords: [
                [174.61, 220.00, 261.63, 329.63],
                [146.83, 220.00, 261.63, 349.23],
                [196.00, 233.08, 293.66, 349.23],
                [130.81, 196.00, 233.08, 329.63]
            ],
            melody: [523.25, 0, 440.00, 587.33, 523.25, 0, 392.00, 349.23]
        },
        // #6: Calm Minimalist Rain Piano (E minor)
        {
            id: 'calm_rain_piano',
            mood: 'calm',
            type: 'pluck',
            stepSec: 1.15,
            durationSec: 36,
            filterHz: 1800,
            wave: 'sine',
            notes: [329.63, 0, 493.88, 392.00, 0, 293.66, 440.00, 0, 261.63, 0, 392.00, 329.63, 246.94, 0, 369.99, 0],
            bass: [82.41, 73.42, 65.41, 61.74]
        },
        // #7: Original Superman Deep Space theme
        {
            id: 'superman_space',
            mood: 'heroic',
            type: 'layered',
            stepSec: 0.48,
            durationSec: 32,
            filterHz: 1650,
            volScale: 0.30,
            bassWave: 'triangle',
            chordWave: 'sine',
            melodyWave: 'triangle',
            bass: [73.42, 73.42, 65.41, 65.41, 58.27, 58.27, 65.41, 65.41],
            chords: [
                [146.83, 220.0, 293.66],
                [130.81, 196.0, 261.63],
                [116.54, 174.61, 233.08],
                [130.81, 196.0, 293.66]
            ],
            melody: [587.33, 0, 880.0, 783.99, 659.25, 0, 587.33, 523.25, 587.33, 0, 880.0, 1174.66, 1046.5, 880.0, 783.99, 0]
        },
        // #8: Night Autobahn Synthwave (A minor)
        {
            id: 'retro_cruise',
            mood: 'drive',
            type: 'arp',
            stepSec: 0.38,
            durationSec: 30,
            filterHz: 1400,
            wave: 'sawtooth',
            notes: [220.00, 329.63, 261.63, 329.63, 174.61, 261.63, 220.00, 261.63, 196.00, 293.66, 246.94, 293.66, 164.81, 246.94, 196.00, 246.94],
            bass: [55.00, 43.65, 49.00, 41.20]
        },
        // #9: Playful City Marimba (C major pentatonic)
        {
            id: 'playful_marimba',
            mood: 'playful',
            type: 'pluck',
            stepSec: 0.34,
            durationSec: 28,
            filterHz: 2400,
            wave: 'triangle',
            notes: [523.25, 659.25, 783.99, 659.25, 587.33, 0, 523.25, 392.00, 440.00, 523.25, 659.25, 0, 783.99, 659.25, 587.33, 0],
            bass: [130.81, 146.83, 110.00, 98.00]
        },
        // #10: Elbe Fog Ambient Drone (C minor)
        {
            id: 'nordic_fog',
            mood: 'calm',
            type: 'pad',
            stepSec: 3.2,
            durationSec: 38,
            filterHz: 950,
            chords: [
                [130.81, 196.00, 233.08, 311.13],
                [103.83, 155.56, 207.65, 233.08],
                [116.54, 174.61, 233.08, 293.66],
                [98.00, 146.83, 196.00, 233.08]
            ]
        },
        // #11: Light Bossa Drive (Bb major)
        {
            id: 'bossa_breeze',
            mood: 'jazz',
            type: 'keys',
            stepSec: 0.56,
            durationSec: 30,
            filterHz: 1900,
            wave: 'sine',
            subWave: 'triangle',
            chords: [
                [233.08, 293.66, 349.23, 440.00],
                [196.00, 233.08, 293.66, 349.23],
                [261.63, 311.13, 392.00, 466.16],
                [174.61, 220.00, 261.63, 311.13]
            ],
            melody: [587.33, 0, 523.25, 0, 466.16, 440.00, 0, 392.00]
        },
        // #12: Sunset Horizon Pad (Eb major)
        {
            id: 'golden_hour',
            mood: 'calm',
            type: 'pad',
            stepSec: 2.2,
            durationSec: 34,
            filterHz: 1650,
            chords: [
                [155.56, 196.00, 233.08, 311.13],
                [130.81, 155.56, 196.00, 233.08],
                [207.65, 261.63, 311.13, 392.00],
                [233.08, 293.66, 349.23, 466.16]
            ]
        },
        // #13: Retro Arcade Joy (D major)
        {
            id: 'playful_chiptune',
            mood: 'playful',
            type: 'pluck',
            stepSec: 0.28,
            durationSec: 26,
            filterHz: 2050,
            wave: 'square',
            gainMul: 0.35,
            notes: [587.33, 739.99, 880.00, 0, 739.99, 587.33, 659.25, 0, 493.88, 587.33, 739.99, 880.00, 987.77, 880.00, 739.99, 0],
            bass: [146.83, 123.47, 98.00, 110.00]
        },
        // #14: Late Night Velvet Blues (G minor 7)
        {
            id: 'velvet_blues',
            mood: 'lofi',
            type: 'keys',
            stepSec: 0.85,
            durationSec: 34,
            filterHz: 1200,
            wave: 'triangle',
            subWave: 'sine',
            chords: [
                [196.00, 233.08, 293.66, 349.23],
                [130.81, 155.56, 196.00, 233.08],
                [196.00, 233.08, 293.66, 349.23],
                [146.83, 174.61, 220.00, 261.63]
            ],
            melody: [392.00, 466.16, 0, 523.25, 466.16, 392.00, 349.23, 0]
        },
        // #15: Fresh Morning Chimes (A major)
        {
            id: 'morning_dew',
            mood: 'calm',
            type: 'pluck',
            stepSec: 0.68,
            durationSec: 32,
            filterHz: 2900,
            wave: 'sine',
            notes: [440.00, 554.37, 659.25, 880.00, 0, 659.25, 554.37, 493.88, 369.99, 440.00, 554.37, 739.99, 0, 659.25, 493.88, 0],
            bass: [110.00, 92.50, 73.42, 82.41]
        }
    ];

    function scheduleMusicVoice(freq, startOffset, dur, wave, vol) {
        if (!freq || !state.musicFilter || state.musicActiveVoices >= MAX_MUSIC_VOICES) return;
        const ctx = state.ctx;
        const now = ctx.currentTime + Math.max(0, startOffset || 0);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave || 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(Math.max(0.0002, vol), now + Math.min(0.18, dur * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(gain);
        gain.connect(state.musicFilter);
        state.musicActiveVoices++;
        osc.onended = () => {
            state.musicActiveVoices = Math.max(0, state.musicActiveVoices - 1);
            try { osc.disconnect(); gain.disconnect(); } catch (_) {}
        };
        osc.start(now);
        osc.stop(now + dur + 0.04);
    }

    function advanceTrack(targetIndex) {
        const nextIdx = (typeof targetIndex === 'number' && targetIndex >= 0)
            ? (targetIndex % MUSIC_PLAYLIST.length)
            : ((state.musicTrackIndex + 1) % MUSIC_PLAYLIST.length);
        state.musicTrackIndex = nextIdx;
        state.musicStep = 0;
        state.musicStepTimer = 0.05;
        state.musicTrackElapsed = 0;
        state.musicGapTimer = TRACK_GAP_SEC;
        state.musicFadingOut = false;
        if (state.ctx && state.musicGain && !state.musicMuted) {
            state.musicGain.gain.setTargetAtTime(0.0001, state.ctx.currentTime, 0.28);
        }
    }

    function requestTrack(trackId) {
        const idx = MUSIC_PLAYLIST.findIndex((t) => t.id === trackId);
        if (idx < 0 || idx === state.musicTrackIndex) return false;
        advanceTrack(idx);
        return true;
    }

    function nextTrack() {
        advanceTrack((state.musicTrackIndex + 1) % MUSIC_PLAYLIST.length);
        return MUSIC_PLAYLIST[state.musicTrackIndex].id;
    }

    function getPlaylistInfo() {
        const tr = MUSIC_PLAYLIST[state.musicTrackIndex] || MUSIC_PLAYLIST[0];
        return {
            index: state.musicTrackIndex,
            total: MUSIC_PLAYLIST.length,
            id: tr.id,
            mood: tr.mood,
            elapsed: state.musicTrackElapsed,
            muted: state.musicMuted
        };
    }

    function playAmbientMusicStep() {
        if (!canPlayOneShot() || state.musicMuted || !state.musicGain || !state.musicFilter) return 1.0;
        const track = MUSIC_PLAYLIST[state.musicTrackIndex] || MUSIC_PLAYLIST[0];
        const ctx = state.ctx;
        const now = ctx.currentTime;
        state.musicFilter.frequency.setTargetAtTime(track.filterHz || 2000, now, 0.25);

        const s = state.musicStep++;
        if (track.type === 'pad') {
            const chord = track.chords[s % track.chords.length];
            chord.forEach((freq, idx) => {
                scheduleMusicVoice(freq, 0, track.stepSec * 1.12, idx === 0 ? 'sine' : 'triangle', idx === 0 ? 0.020 : 0.011);
            });
        } else if (track.type === 'layered') {
            const vs = track.volScale || 0.30;
            const step16 = s % 16;
            if (step16 % 2 === 0 && track.bass) {
                const bFreq = track.bass[Math.floor(step16 / 2) % track.bass.length];
                scheduleMusicVoice(bFreq, 0, 0.32, track.bassWave || 'triangle', 0.24 * vs);
                if (step16 % 4 === 0) scheduleMusicVoice(bFreq * 1.5, 0, 0.22, 'sine', 0.14 * vs);
            }
            if (step16 % 4 === 0 && track.chords) {
                const ch = track.chords[(step16 / 4) % track.chords.length];
                for (let i = 0; i < ch.length; i++) {
                    scheduleMusicVoice(ch[i], 0, 1.15, track.chordWave || 'sawtooth', 0.055 * vs);
                }
            }
            const m = track.melody ? track.melody[step16 % track.melody.length] : 0;
            if (m > 0) scheduleMusicVoice(m, 0, 0.55, track.melodyWave || 'triangle', 0.17 * vs);
        } else if (track.type === 'keys') {
            const ch = track.chords[s % track.chords.length];
            ch.forEach((freq, idx) => {
                scheduleMusicVoice(freq, idx * 0.035, track.stepSec * 0.96, idx === 0 ? (track.subWave || 'sine') : (track.wave || 'triangle'), idx === 0 ? 0.022 : 0.014);
            });
            const m = track.melody ? track.melody[s % track.melody.length] : 0;
            if (m > 0) scheduleMusicVoice(m, track.stepSec * 0.35, track.stepSec * 0.55, 'sine', 0.016);
        } else if (track.type === 'arp') {
            const n = track.notes[s % track.notes.length];
            const mul = track.wave === 'sawtooth' ? 0.012 : 0.022;
            if (n > 0) scheduleMusicVoice(n, 0, track.stepSec * 0.85, track.wave || 'triangle', mul);
            if (s % 4 === 0 && track.bass) {
                const bf = track.bass[Math.floor(s / 4) % track.bass.length];
                scheduleMusicVoice(bf, 0, track.stepSec * 3.2, 'sine', 0.026);
            }
        } else if (track.type === 'pluck') {
            const n = track.notes[s % track.notes.length];
            const gm = track.gainMul || 1.0;
            if (n > 0) scheduleMusicVoice(n, 0, Math.min(0.95, track.stepSec * 1.45), track.wave || 'sine', 0.024 * gm);
            if (s % 4 === 0 && track.bass) {
                const bf = track.bass[Math.floor(s / 4) % track.bass.length];
                scheduleMusicVoice(bf, 0, track.stepSec * 3.4, 'sine', 0.022);
            }
        }
        return track.stepSec || 2.0;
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
        duckMusic(5.4, 0.22);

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

    function playBusinessmanSting() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;
        if (now < state.businessmanStingUntil) return;
        state.businessmanStingUntil = now + 4.4;
        duckMusic(4.0, 0.24);

        const bus = ctx.createGain();
        bus.gain.value = 1.0;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1350;
        lp.Q.value = 0.8;

        const delay = ctx.createDelay(1.0);
        delay.delayTime.value = 0.30;
        const fb = ctx.createGain();
        fb.gain.value = 0.24;

        bus.connect(lp);
        lp.connect(state.master);
        lp.connect(delay);
        delay.connect(fb);
        fb.connect(delay);
        delay.connect(state.master);

        // Cool noir/agent muted bass walk: A2 -> G2 -> F2 -> E2
        const bassWalk = [
            { f: 110.00, t: 0.00 },
            { f: 98.00, t: 0.85 },
            { f: 87.31, t: 1.70 },
            { f: 82.41, t: 2.55 }
        ];
        bassWalk.forEach((n) => {
            const t0 = now + n.t;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(n.f, t0);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(0.075, t0 + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.78);
            osc.connect(g);
            g.connect(bus);
            osc.start(t0);
            osc.stop(t0 + 0.82);
        });

        // Sleek minor-9th electric piano / synth chords with gentle echo
        const chords = [
            { notes: [220.00, 261.63, 329.63, 493.88], t: 0.15 },
            { notes: [196.00, 246.94, 293.66, 440.00], t: 1.85 }
        ];
        chords.forEach((ch) => {
            ch.notes.forEach((freq, idx) => {
                const t0 = now + ch.t + idx * 0.04;
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.type = idx === 0 ? 'sine' : 'triangle';
                osc.frequency.setValueAtTime(freq, t0);
                g.gain.setValueAtTime(0.0001, t0);
                g.gain.linearRampToValueAtTime(0.028, t0 + 0.03);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.85);
                osc.connect(g);
                g.connect(bus);
                osc.start(t0);
                osc.stop(t0 + 1.92);
            });
        });
    }

    function playPleasantSting() {
        if (!canPlayOneShot()) return;
        const ctx = state.ctx;
        const now = ctx.currentTime;
        if (now < state.pleasantStingUntil) return;
        state.pleasantStingUntil = now + 3.6;
        duckMusic(3.2, 0.28);

        const notes = [
            { f: 523.25, t: 0.0 },
            { f: 659.25, t: 0.18 },
            { f: 783.99, t: 0.36 },
            { f: 1046.50, t: 0.58 }
        ];
        notes.forEach((n) => {
            const t0 = now + n.t;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(n.f, t0);
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(0.045, t0 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.45);
            osc.connect(gain);
            gain.connect(state.master);
            osc.start(t0);
            osc.stop(t0 + 1.5);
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
                const cadence = Math.max(0.14, 0.52 - Math.min(supSpeed, 16) * 0.024);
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
            } else if (supPhase === 'grounded' && supSpeed > 6.5) {
                const sprintNorm = Math.min(1, (supSpeed - 6.5) / 8.5);
                state.windFilter.frequency.setTargetAtTime(300 + sprintNorm * 320, now, 0.08);
                state.windGain.gain.setTargetAtTime(0.010 + sprintNorm * 0.028, now, 0.08);
            } else {
                state.windGain.gain.setTargetAtTime(0, now, 0.08);
            }

            if (s.supermanTurbo && !state.prevTurbo && (isFlyingPhase || (supPhase === 'grounded' && supSpeed > 3.5))) {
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

        // 6. Single Central Background Music Channel (15-track playlist, gated strictly by musicMuted)
        if (state.musicDuckGain && now >= state.musicDuckUntil) {
            state.musicDuckGain.gain.setTargetAtTime(1.0, now, 0.35);
        }

        if (mode !== state.musicPrevMode) {
            if (mode === 'superman' && state.musicPrevMode === 'car') {
                // Smoothly switch to the heroic Superman track on the same single channel
                requestTrack('superman_hero');
            }
            state.musicPrevMode = mode;
        }

        if (!state.musicMuted && mode !== 'menu') {
            if (state.musicGapTimer > 0) {
                state.musicGapTimer -= dt;
                if (state.musicGapTimer <= 0 && state.musicGain) {
                    state.musicGain.gain.setTargetAtTime(1.0, now, 0.25);
                    state.musicStepTimer = 0.05;
                }
            } else {
                const track = MUSIC_PLAYLIST[state.musicTrackIndex] || MUSIC_PLAYLIST[0];
                state.musicTrackElapsed += dt;
                if (!state.musicFadingOut && state.musicTrackElapsed >= (track.durationSec || 32) - 1.2) {
                    state.musicFadingOut = true;
                    if (state.musicGain) state.musicGain.gain.setTargetAtTime(0.0001, now, 0.38);
                }
                if (state.musicTrackElapsed >= (track.durationSec || 32)) {
                    advanceTrack();
                } else {
                    state.musicStepTimer -= dt;
                    if (state.musicStepTimer <= 0) {
                        state.musicStepTimer = playAmbientMusicStep();
                    }
                }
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
        playBusinessmanSting,
        playPleasantSting,
        playBikeBell,
        updateTrain,
        nextTrack,
        requestTrack,
        getPlaylistInfo
    };
})();
