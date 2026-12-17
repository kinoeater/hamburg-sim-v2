(function () {
    'use strict';

    const STORAGE_KEY = 'hamburgSim_cassettes_v1';

    // İleride yeni prosedürel synth kasetler eklemek için bu listeye yeni bir öğe eklemeniz yeterli.
    const SYNTH_TAPES = [
        {
            id: 'synth-gece-otobani',
            name: "Gece Otobanı '93",
            type: 'synth',
            locked: true,
            stepMs: 325,
            bass: [110, 110, 87.31, 98.0, 130.81, 130.81, 98.0, 82.41],
            chords: [
                [220, 261.63, 329.63],
                [174.61, 220, 261.63],
                [261.63, 329.63, 392.0],
                [196.0, 246.94, 293.66]
            ],
            lead: [440, 0, 523.25, 493.88, 392.0, 0, 329.63, 392.0]
        },
        {
            id: 'synth-sahil-yolu',
            name: "Sahil Yolu '95",
            type: 'synth',
            locked: true,
            stepMs: 360,
            bass: [130.81, 130.81, 146.83, 146.83, 110.0, 110.0, 98.0, 98.0],
            chords: [
                [261.63, 329.63, 392.0, 493.88],
                [293.66, 349.23, 440.0, 523.25],
                [220.0, 261.63, 329.63, 392.0],
                [196.0, 246.94, 293.66, 392.0]
            ],
            lead: [523.25, 587.33, 659.25, 0, 587.33, 523.25, 440.0, 0]
        }
    ];

    const state = {
        cassettes: [],
        activeId: SYNTH_TAPES[0].id,
        playing: false,
        pausedSupermanTheme: false,
        autoplay: true,
        volume: 45,
        panelOpen: false,
        drawerOpen: false,
        statusTag: 'STOP',
        statusDetail: ''
    };

    // --- Persistence ---
    function loadPersistedState() {
        let savedUser = [];
        let savedActive = SYNTH_TAPES[0].id;
        let savedVol = 45;
        let savedAutoplay = true;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed.userCassettes)) {
                    savedUser = parsed.userCassettes.filter(c => c && c.id && c.name && c.type === 'youtube');
                }
                if (typeof parsed.activeId === 'string') savedActive = parsed.activeId;
                if (typeof parsed.volume === 'number' && !Number.isNaN(parsed.volume)) {
                    savedVol = Math.max(0, Math.min(100, Math.round(parsed.volume)));
                }
                if (typeof parsed.autoplay === 'boolean') {
                    savedAutoplay = parsed.autoplay;
                }
            }
        } catch (_) { /* ignore storage errors */ }

        state.cassettes = [...SYNTH_TAPES, ...savedUser];
        state.volume = savedVol;
        state.autoplay = savedAutoplay;
        if (state.cassettes.some(c => c.id === savedActive)) {
            state.activeId = savedActive;
        } else {
            state.activeId = SYNTH_TAPES[0].id;
        }
    }

    function savePersistedState() {
        try {
            const userCassettes = state.cassettes
                .filter(c => !c.locked && c.type === 'youtube')
                .map(c => ({
                    id: c.id,
                    name: c.name,
                    type: 'youtube',
                    videoId: c.videoId || null,
                    listId: c.listId || null
                }));
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                activeId: state.activeId,
                volume: state.volume,
                autoplay: state.autoplay,
                userCassettes
            }));
        } catch (_) { /* ignore storage errors */ }
    }

    function getActiveCassette() {
        return state.cassettes.find(c => c.id === state.activeId) || state.cassettes[0];
    }

    function notifyUser(msg) {
        if (typeof window.showWarning === 'function') {
            window.showWarning(msg);
        }
    }

    // --- Web Audio Synth & Mechanical Click SFX ---
    const synthEngine = {
        ctx: null,
        master: null,
        filter: null,
        timer: null,
        step: 0,

        ensureCtx() {
            if (!this.ctx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return false;
                this.ctx = new AudioCtx();
                this.master = this.ctx.createGain();
                this.filter = this.ctx.createBiquadFilter();
                this.filter.type = 'lowpass';
                this.filter.frequency.value = 1850;
                this.filter.Q.value = 1.2;
                this.master.gain.value = (state.volume / 100) * 0.35;
                this.filter.connect(this.master);
                this.master.connect(this.ctx.destination);
            }
            if (this.ctx.state === 'suspended') {
                this.ctx.resume().catch(() => {});
            }
            return true;
        },

        playMechClick(kind = 'tap') {
            if (!this.ensureCtx()) return;
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            const isLatch = kind === 'eject' || kind === 'insert';
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(isLatch ? 210 : 320, now);
            osc.frequency.exponentialRampToValueAtTime(isLatch ? 75 : 110, now + (isLatch ? 0.055 : 0.032));
            g.gain.setValueAtTime(0.09, now);
            g.gain.exponentialRampToValueAtTime(0.0001, now + (isLatch ? 0.06 : 0.035));
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.07);
        },

        setVolume(vol01) {
            if (this.master && this.ctx) {
                this.master.gain.setTargetAtTime(vol01 * 0.35, this.ctx.currentTime, 0.04);
            }
        },

        playNote(freq, dur, type, gainVal, detune = 0) {
            if (!this.ctx || !this.filter) return;
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            if (detune) osc.detune.setValueAtTime(detune, now);
            g.gain.setValueAtTime(0.0001, now);
            g.gain.exponentialRampToValueAtTime(gainVal, now + 0.025);
            g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
            osc.connect(g);
            g.connect(this.filter);
            osc.start(now);
            osc.stop(now + dur + 0.03);
        },

        playPulse(isAccent) {
            if (!this.ctx || !this.master) return;
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(isAccent ? 105 : 68, now);
            osc.frequency.exponentialRampToValueAtTime(36, now + 0.11);
            g.gain.setValueAtTime(isAccent ? 0.18 : 0.08, now);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
            osc.connect(g);
            g.connect(this.master);
            osc.start(now);
            osc.stop(now + 0.15);
        },

        start(preset) {
            this.stop();
            if (!this.ensureCtx() || !preset) return false;
            this.setVolume(state.volume / 100);
            this.step = 0;

            const tick = () => {
                const s = this.step % 16;
                const bar = Math.floor(s / 4);
                const bassFreq = preset.bass[Math.floor(s / 2) % preset.bass.length];
                this.playNote(bassFreq, 0.28, 'triangle', 0.22);

                if (s % 4 === 0) {
                    const chord = preset.chords[bar % preset.chords.length];
                    chord.forEach((f, idx) => {
                        this.playNote(f, 1.15, 'sawtooth', 0.055, idx % 2 === 0 ? -4 : 4);
                    });
                }

                const leadF = preset.lead[s % preset.lead.length];
                if (leadF > 0 && s % 2 === 0) {
                    this.playNote(leadF, 0.35, 'sine', 0.11);
                }

                if (s % 2 === 0) {
                    this.playPulse(s % 4 === 0);
                }

                this.step++;
            };

            tick();
            this.timer = setInterval(tick, preset.stepMs || 325);
            return true;
        },

        stop() {
            if (this.timer) {
                clearInterval(this.timer);
                this.timer = null;
            }
        }
    };

    // --- YouTube IFrame API (API-keyless, lazy-loaded) ---
    const ytEngine = {
        apiLoading: false,
        apiReady: false,
        player: null,
        playerReady: false,
        pendingPlay: null,

        ensureApi(onReady) {
            if (window.YT && typeof window.YT.Player === 'function') {
                this.apiReady = true;
                if (onReady) onReady();
                return;
            }
            if (onReady) this.pendingPlay = onReady;
            if (this.apiLoading) return;
            this.apiLoading = true;

            const prevReady = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = () => {
                this.apiReady = true;
                this.apiLoading = false;
                if (typeof prevReady === 'function') {
                    try { prevReady(); } catch (_) {}
                }
                if (typeof this.pendingPlay === 'function') {
                    const cb = this.pendingPlay;
                    this.pendingPlay = null;
                    cb();
                }
            };

            const tag = document.createElement('script');
            tag.src = 'https://www.youtube.com/iframe_api';
            tag.async = true;
            tag.onerror = () => {
                this.apiLoading = false;
                state.playing = false;
                state.statusTag = 'YT ERR';
                state.statusDetail = 'YouTube yüklenemedi';
                renderUI();
                notifyUser('⚠️ YouTube IFrame API yüklenemedi (bağlantıyı kontrol et).');
            };
            document.head.appendChild(tag);
        },

        play(cassette) {
            this.pendingPlay = () => this._startPlayer(cassette);
            this.ensureApi(() => {
                if (this.pendingPlay) {
                    const fn = this.pendingPlay;
                    this.pendingPlay = null;
                    fn();
                }
            });
        },

        _startPlayer(cassette) {
            const host = document.getElementById('cassette-yt-host');
            if (!host || !window.YT || typeof window.YT.Player !== 'function') return;

            const loadIntoPlayer = (p) => {
                try {
                    p.setVolume(state.volume);
                    if (cassette.listId) {
                        p.loadPlaylist({ list: cassette.listId, listType: 'playlist', index: 0 });
                    } else if (cassette.videoId) {
                        p.loadVideoById(cassette.videoId);
                    }
                    p.playVideo();
                } catch (_) {}
            };

            if (this.player && this.playerReady) {
                loadIntoPlayer(this.player);
                return;
            }
            if (this.player) return;

            const initOpts = {
                height: '200',
                width: '200',
                playerVars: {
                    autoplay: 1,
                    controls: 0,
                    disablekb: 1,
                    fs: 0,
                    rel: 0,
                    playsinline: 1
                },
                events: {
                    onReady: (ev) => {
                        this.playerReady = true;
                        ev.target.setVolume(state.volume);
                        const active = getActiveCassette();
                        if (active && active.type === 'youtube' && state.playing) {
                            loadIntoPlayer(ev.target);
                        }
                    },
                    onStateChange: (ev) => {
                        const active = getActiveCassette();
                        if (!active || active.type !== 'youtube') return;
                        const YTState = window.YT && window.YT.PlayerState;
                        if (!YTState) return;
                        if (ev.data === YTState.PLAYING) {
                            state.playing = true;
                            state.statusTag = 'YOUTUBE';
                            const data = ev.target.getVideoData ? ev.target.getVideoData() : null;
                            if (data && data.title) state.statusDetail = data.title;
                            renderUI();
                        } else if (ev.data === YTState.PAUSED) {
                            state.playing = false;
                            state.statusTag = 'PAUSE';
                            renderUI();
                        } else if (ev.data === YTState.ENDED) {
                            if (!active.listId && ev.target.seekTo) {
                                ev.target.seekTo(0);
                                ev.target.playVideo();
                            }
                        }
                    },
                    onError: (ev) => {
                        const active = getActiveCassette();
                        if (!active || active.type !== 'youtube') return;
                        const code = ev && ev.data;
                        state.playing = false;
                        state.statusTag = 'YT ERR';
                        if (code === 101 || code === 150) {
                            state.statusDetail = 'Gömme engelli (101/150)';
                            notifyUser('⚠️ Bu video gömülü oynatmaya kapalı (Hata 101/150). Başka bir YouTube linki dene.');
                        } else {
                            state.statusDetail = 'Video oynatılamadı';
                            notifyUser('⚠️ YouTube videosu bulunamadı veya oynatılamadı.');
                        }
                        renderUI();
                    }
                }
            };

            if (cassette.listId) {
                initOpts.playerVars.listType = 'playlist';
                initOpts.playerVars.list = cassette.listId;
            } else if (cassette.videoId) {
                initOpts.videoId = cassette.videoId;
            }

            this.player = new window.YT.Player('cassette-yt-host', initOpts);
        },

        pause() {
            this.pendingPlay = null;
            if (this.player && this.playerReady && typeof this.player.pauseVideo === 'function') {
                try { this.player.pauseVideo(); } catch (_) {}
            }
        },

        next() {
            if (this.player && this.playerReady && typeof this.player.nextVideo === 'function') {
                try { this.player.nextVideo(); return true; } catch (_) {}
            }
            return false;
        },

        prev() {
            if (this.player && this.playerReady && typeof this.player.previousVideo === 'function') {
                try { this.player.previousVideo(); return true; } catch (_) {}
            }
            return false;
        },

        setVolume(vol) {
            if (this.player && this.playerReady && typeof this.player.setVolume === 'function') {
                try { this.player.setVolume(vol); } catch (_) {}
            }
        }
    };

    // --- URL Parser for YouTube ---
    function parseYouTubeUrl(rawUrl) {
        const trimmed = String(rawUrl || '').trim();
        if (!trimmed) return null;
        let url;
        try {
            url = new URL(trimmed.startsWith('http') ? trimmed : 'https://' + trimmed);
        } catch (_) {
            return null;
        }
        const host = url.hostname.replace(/^www\./, '').toLowerCase();
        let videoId = null;
        let listId = url.searchParams.get('list') || null;

        if (host === 'youtu.be') {
            videoId = url.pathname.replace(/^\/+/, '').split('/')[0] || null;
        } else if (host.endsWith('youtube.com')) {
            if (url.pathname === '/watch') {
                videoId = url.searchParams.get('v');
            } else if (url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/embed/') || url.pathname.startsWith('/live/')) {
                videoId = url.pathname.split('/')[2] || null;
            }
        } else {
            return null;
        }

        if (videoId) videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || null;
        if (listId) listId = listId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || null;
        if (!videoId && !listId) return null;
        return { videoId, listId };
    }

    // --- Mutual Exclusion Stop ---
    function stopAllEngines(exceptType) {
        if (exceptType !== 'synth') {
            synthEngine.stop();
        }
        if (exceptType !== 'youtube') {
            ytEngine.pause();
        }
    }

    function playCurrentCassette() {
        const cassette = getActiveCassette();
        if (!cassette) return;

        stopAllEngines(cassette.type);

        if (cassette.type === 'synth') {
            const ok = synthEngine.start(cassette);
            state.playing = !!ok;
            state.statusTag = ok ? 'SYNTH' : 'ERR';
            state.statusDetail = cassette.name;
            renderUI();
            return;
        }

        if (cassette.type === 'youtube') {
            state.playing = true;
            state.statusTag = 'YOUTUBE';
            state.statusDetail = cassette.name;
            renderUI();
            ytEngine.play(cassette);
        }
    }

    function pauseCurrentCassette() {
        stopAllEngines(null);
        state.playing = false;
        state.statusTag = 'PAUSE';
        renderUI();
    }

    function isSupermanThemeActive() {
        return !state.playing && !!(window.SupermanMode && typeof window.SupermanMode.isThemePlaying === 'function' && window.SupermanMode.isThemePlaying());
    }

    function canResumeSupermanTheme() {
        return !!(state.pausedSupermanTheme && !state.playing && window.SupermanMode && window.SupermanMode.active && typeof window.SupermanMode.isFlying === 'function' && window.SupermanMode.isFlying());
    }

    function togglePlayPause() {
        synthEngine.playMechClick('tap');
        if (state.playing) {
            pauseCurrentCassette();
        } else if (isSupermanThemeActive()) {
            state.pausedSupermanTheme = true;
            if (window.SupermanMode && typeof window.SupermanMode.setThemeEnabled === 'function') {
                window.SupermanMode.setThemeEnabled(false);
            }
            renderUI();
        } else if (canResumeSupermanTheme()) {
            state.pausedSupermanTheme = false;
            if (window.SupermanMode && typeof window.SupermanMode.setThemeEnabled === 'function') {
                window.SupermanMode.setThemeEnabled(true);
            }
            renderUI();
        } else {
            state.pausedSupermanTheme = false;
            playCurrentCassette();
        }
    }

    function setAutoplay(enabled) {
        state.autoplay = !!enabled;
        savePersistedState();
        if (!state.autoplay && state.playing) {
            pauseCurrentCassette();
        } else {
            renderUI();
        }
        try {
            window.dispatchEvent(new CustomEvent('cassette-autoplay-changed', {
                detail: { autoplay: state.autoplay }
            }));
        } catch (_) {}
    }

    function toggleAutoplay() {
        synthEngine.playMechClick('tap');
        setAutoplay(!state.autoplay);
    }

    function selectCassette(id, autoPlay = true) {
        const target = state.cassettes.find(c => c.id === id);
        if (!target) return;
        synthEngine.playMechClick('insert');
        state.pausedSupermanTheme = false;
        state.activeId = target.id;
        state.statusDetail = target.name;
        savePersistedState();
        if (autoPlay && state.autoplay) {
            playCurrentCassette();
        } else {
            stopAllEngines(null);
            state.playing = false;
            state.statusTag = 'READY';
            renderUI();
        }
    }

    function stepTrackOrCassette(dir) {
        synthEngine.playMechClick('tap');
        const active = getActiveCassette();
        if (active && active.type === 'youtube' && active.listId && state.playing) {
            const ok = dir > 0 ? ytEngine.next() : ytEngine.prev();
            if (ok) return;
        }
        if (!state.cassettes.length) return;
        const curIdx = state.cassettes.findIndex(c => c.id === state.activeId);
        const nextIdx = (curIdx + dir + state.cassettes.length) % state.cassettes.length;
        selectCassette(state.cassettes[nextIdx].id, state.playing && state.autoplay);
    }

    function setVolume(val) {
        const v = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
        state.volume = v;
        synthEngine.setVolume(v / 100);
        ytEngine.setVolume(v);
        savePersistedState();
        renderUI();
    }

    function addYouTubeCassette(nameRaw, urlRaw) {
        const parsed = parseYouTubeUrl(urlRaw);
        if (!parsed) {
            notifyUser('⚠️ Geçerli bir YouTube video veya playlist linki gir.');
            return false;
        }
        const cleanName = String(nameRaw || '').trim().slice(0, 32) || (parsed.listId ? 'YouTube Kaset Listesi' : 'YouTube Kaseti');
        const id = 'yt-' + Date.now();
        state.cassettes.push({
            id,
            name: cleanName,
            type: 'youtube',
            videoId: parsed.videoId,
            listId: parsed.listId,
            locked: false
        });
        savePersistedState();
        selectCassette(id, state.autoplay);
        return true;
    }

    function deleteCassette(id) {
        const idx = state.cassettes.findIndex(c => c.id === id && !c.locked);
        if (idx === -1) return;
        synthEngine.playMechClick('eject');
        state.cassettes.splice(idx, 1);
        if (state.activeId === id) {
            state.activeId = state.cassettes[0] ? state.cassettes[0].id : SYNTH_TAPES[0].id;
            pauseCurrentCassette();
        }
        savePersistedState();
        renderUI();
    }

    // --- UI Rendering ---
    function setPanelOpen(open) {
        state.panelOpen = !!open;
        const panel = document.getElementById('cassette-deck-panel');
        if (panel) {
            panel.classList.toggle('is-open', state.panelOpen);
            panel.setAttribute('aria-hidden', state.panelOpen ? 'false' : 'true');
        }
        renderUI();
    }

    function setDrawerOpen(open) {
        synthEngine.playMechClick('eject');
        state.drawerOpen = !!open;
        const drawer = document.getElementById('cassette-drawer');
        const ejectBtn = document.getElementById('cassette-btn-eject');
        if (drawer) drawer.classList.toggle('is-open', state.drawerOpen);
        if (ejectBtn) ejectBtn.classList.toggle('is-active', state.drawerOpen);
        if (state.drawerOpen && !state.playing) {
            state.statusTag = 'EJECT';
        }
        renderUI();
    }

    function renderShelfInto(listEl) {
        if (!listEl) return;
        listEl.innerHTML = '';

        state.cassettes.forEach(c => {
            const row = document.createElement('div');
            row.className = 'cassette-shelf-item' + (c.id === state.activeId ? ' is-active' : '');

            const pickBtn = document.createElement('button');
            pickBtn.type = 'button';
            pickBtn.className = 'cassette-shelf-pick';
            const typeBadge = c.type === 'youtube' ? 'YT' : 'SYNTH';
            pickBtn.innerHTML = `<span class="shelf-badge">${typeBadge}</span><span class="shelf-name"></span>`;
            pickBtn.querySelector('.shelf-name').textContent = c.name;
            pickBtn.addEventListener('click', () => {
                selectCassette(c.id, true);
                pickBtn.blur();
            });
            row.appendChild(pickBtn);

            if (!c.locked) {
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'cassette-shelf-del';
                delBtn.title = 'Kaseti Sil';
                delBtn.textContent = '×';
                delBtn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    deleteCassette(c.id);
                });
                row.appendChild(delBtn);
            }

            listEl.appendChild(row);
        });
    }

    function renderShelf() {
        renderShelfInto(document.getElementById('cassette-shelf-list'));
        renderShelfInto(document.getElementById('cassette-inline-shelf'));
    }

    function renderUI() {
        const active = getActiveCassette();
        const activeName = active ? active.name : 'Oto Teyp';
        const lcdTitle = state.statusDetail || activeName;
        const supermanPlaying = isSupermanThemeActive();
        const effectivePlaying = state.playing || supermanPlaying;
        const displayTitle = supermanPlaying ? 'Superman Tema' : lcdTitle;
        const displayTag = supermanPlaying ? 'FLY' : (state.statusTag || (state.playing ? 'PLAY' : 'STOP'));

        const hudBtn = document.getElementById('cassette-hud-btn');
        if (hudBtn) {
            hudBtn.classList.toggle('is-playing', effectivePlaying);
            hudBtn.classList.toggle('is-open', state.panelOpen);
            const hudTag = document.getElementById('cassette-hud-tag');
            if (hudTag) hudTag.textContent = displayTag;

            const hudPlay = document.getElementById('cassette-hud-play');
            if (hudPlay) {
                hudPlay.classList.toggle('is-active', effectivePlaying);
                hudPlay.innerHTML = effectivePlaying ? '&#10074;&#10074;' : '&#9654;';
                hudPlay.setAttribute('aria-label', effectivePlaying ? 'Duraklat' : 'Çal');
            }

            const hudTrack = document.getElementById('cassette-hud-track');
            const hudVp = hudBtn.querySelector('.hu-lcd-track-vp');
            if (hudTrack) {
                hudTrack.textContent = displayTitle;
                hudTrack.classList.remove('needs-scroll');
                const needsScroll = hudVp
                    ? (hudTrack.scrollWidth > hudVp.clientWidth + 2 || displayTitle.length > 14)
                    : (displayTitle.length > 14);
                if (needsScroll) {
                    void hudTrack.offsetWidth;
                    hudTrack.classList.add('needs-scroll');
                }
            }
        }

        const inlineSvgLabel = document.getElementById('cassette-inline-svg-label');
        if (inlineSvgLabel) {
            inlineSvgLabel.textContent = (supermanPlaying ? 'Superman Tema' : activeName).slice(0, 26);
        }

        const inlineVol = document.getElementById('cassette-inline-vol');
        if (inlineVol && Number(inlineVol.value) !== state.volume) {
            inlineVol.value = String(state.volume);
        }

        const deck = document.getElementById('cassette-deck-panel');
        if (deck) {
            deck.classList.toggle('is-playing', state.playing);
        }
        const lcdMode = document.getElementById('cassette-lcd-mode');
        if (lcdMode) lcdMode.textContent = state.statusTag;

        const lcdVol = document.getElementById('cassette-lcd-vol');
        if (lcdVol) lcdVol.textContent = `VOL ${state.volume}%`;

        const lcdTrack = document.getElementById('cassette-lcd-track');
        if (lcdTrack) lcdTrack.textContent = lcdTitle;

        const svgLabel = document.getElementById('cassette-svg-label');
        if (svgLabel) svgLabel.textContent = activeName.slice(0, 26);

        const playBtn = document.getElementById('cassette-btn-play');
        if (playBtn) {
            playBtn.classList.toggle('is-active', state.playing);
            playBtn.innerHTML = state.playing ? '&#10074;&#10074;' : '&#9654;';
            playBtn.setAttribute('aria-label', state.playing ? 'Duraklat' : 'Çal');
        }

        const volSlider = document.getElementById('cassette-vol');
        if (volSlider && Number(volSlider.value) !== state.volume) {
            volSlider.value = String(state.volume);
        }

        renderShelf();
    }

    function bindInputKeyGuard(el) {
        if (!el) return;
        ['keydown', 'keyup', 'keypress'].forEach(evtName => {
            el.addEventListener(evtName, (e) => {
                e.stopPropagation();
            });
        });
    }

    function init() {
        loadPersistedState();

        const hudBtn = document.getElementById('cassette-hud-btn');
        const hudPrev = document.getElementById('cassette-hud-prev');
        const hudPlay = document.getElementById('cassette-hud-play');
        const hudNext = document.getElementById('cassette-hud-next');
        const hudLcdArea = document.getElementById('cassette-hud-lcd-area');
        const drawerToggle = document.getElementById('cassette-drawer-toggle');
        const inlineDrawer = document.getElementById('cassette-inline-drawer');
        const inlineVol = document.getElementById('cassette-inline-vol');
        const inlineYtName = document.getElementById('cassette-inline-yt-name');
        const inlineYtUrl = document.getElementById('cassette-inline-yt-url');
        const inlineYtAdd = document.getElementById('cassette-inline-yt-add');
        const prevBtn = document.getElementById('cassette-btn-prev');
        const playBtn = document.getElementById('cassette-btn-play');
        const nextBtn = document.getElementById('cassette-btn-next');
        const ejectBtn = document.getElementById('cassette-btn-eject');
        const volSlider = document.getElementById('cassette-vol');
        const ytNameInput = document.getElementById('cassette-yt-name');
        const ytUrlInput = document.getElementById('cassette-yt-url');
        const ytAddBtn = document.getElementById('cassette-yt-add-btn');
        const panel = document.getElementById('cassette-deck-panel');

        const toggleInlineDrawer = () => {
            if (!inlineDrawer) return;
            synthEngine.playMechClick('eject');
            const open = !inlineDrawer.classList.contains('is-open');
            inlineDrawer.classList.toggle('is-open', open);
            inlineDrawer.setAttribute('aria-hidden', open ? 'false' : 'true');
            if (drawerToggle) {
                drawerToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                drawerToggle.textContent = open ? '▴' : '▾';
                drawerToggle.blur();
            }
        };

        if (hudPrev) hudPrev.addEventListener('click', () => { stepTrackOrCassette(-1); hudPrev.blur(); });
        if (hudPlay) hudPlay.addEventListener('click', () => { togglePlayPause(); hudPlay.blur(); });
        if (hudNext) hudNext.addEventListener('click', () => { stepTrackOrCassette(1); hudNext.blur(); });
        if (hudLcdArea) hudLcdArea.addEventListener('click', toggleInlineDrawer);
        if (drawerToggle && inlineDrawer) drawerToggle.addEventListener('click', toggleInlineDrawer);
        window.addEventListener('superman-theme-changed', renderUI);
        if (inlineVol) {
            inlineVol.addEventListener('input', (e) => setVolume(e.target.value));
            bindInputKeyGuard(inlineVol);
        }
        bindInputKeyGuard(inlineYtName);
        bindInputKeyGuard(inlineYtUrl);
        if (inlineYtAdd) {
            inlineYtAdd.addEventListener('click', () => {
                const ok = addYouTubeCassette(
                    inlineYtName ? inlineYtName.value : '',
                    inlineYtUrl ? inlineYtUrl.value : ''
                );
                if (ok) {
                    if (inlineYtName) inlineYtName.value = '';
                    if (inlineYtUrl) inlineYtUrl.value = '';
                }
                inlineYtAdd.blur();
            });
        }
        if (panel) {
            panel.addEventListener('click', (e) => {
                if (!state.panelOpen) return;
                if (e.target.closest('button, input, textarea, select, label, a, #cassette-drawer')) return;
                synthEngine.playMechClick('tap');
                setPanelOpen(false);
            });
        }
        if (prevBtn) prevBtn.addEventListener('click', () => { stepTrackOrCassette(-1); prevBtn.blur(); });
        if (playBtn) playBtn.addEventListener('click', () => { togglePlayPause(); playBtn.blur(); });
        if (nextBtn) nextBtn.addEventListener('click', () => { stepTrackOrCassette(1); nextBtn.blur(); });
        if (ejectBtn) ejectBtn.addEventListener('click', () => { setDrawerOpen(!state.drawerOpen); ejectBtn.blur(); });

        if (volSlider) {
            volSlider.addEventListener('input', (e) => setVolume(e.target.value));
            bindInputKeyGuard(volSlider);
        }
        bindInputKeyGuard(ytNameInput);
        bindInputKeyGuard(ytUrlInput);

        if (ytAddBtn) {
            ytAddBtn.addEventListener('click', () => {
                const ok = addYouTubeCassette(
                    ytNameInput ? ytNameInput.value : '',
                    ytUrlInput ? ytUrlInput.value : ''
                );
                if (ok) {
                    if (ytNameInput) ytNameInput.value = '';
                    if (ytUrlInput) ytUrlInput.value = '';
                }
                ytAddBtn.blur();
            });
        }

        document.addEventListener('pointerdown', (e) => {
            if (!state.panelOpen || !panel) return;
            const target = e.target;
            if (panel.contains(target)) return;
            if (hudBtn && hudBtn.contains(target)) return;
            setPanelOpen(false);
        });

        renderUI();
    }

    window.CarCassette = {
        togglePlayPause,
        isPlaying: () => !!state.playing,
        isAutoplayEnabled: () => !!state.autoplay,
        setAutoplay,
        openPanel: () => setPanelOpen(true),
        closePanel: () => setPanelOpen(false)
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
