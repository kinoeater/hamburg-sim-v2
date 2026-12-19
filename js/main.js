// --- SAHNE KURULUMU, SÜRÜŞ FİZİĞİ, HUD, EDİTÖR VE ANİMASYON DÖNGÜSÜ ---
const ENABLE_CUSTOM_LOCATION = false;
window.ENABLE_CUSTOM_LOCATION = ENABLE_CUSTOM_LOCATION;
window.SIM_CONFIG = { enableFreeTraffic: false };
const isFreeTrafficEnabled = () => (!window.SIM_CONFIG || window.SIM_CONFIG.enableFreeTraffic !== false);

(function applyCustomLocationFlag() {
    const enabled = !!window.ENABLE_CUSTOM_LOCATION;
    document.querySelectorAll('.region-grid-btn[data-coords="custom_address"]').forEach((btn) => {
        btn.style.display = enabled ? '' : 'none';
        btn.hidden = !enabled;
    });
    const customOpt = document.querySelector('#region-preset option[value="custom_address"]');
    if (customOpt) {
        customOpt.hidden = !enabled;
        customOpt.disabled = !enabled;
    }
    if (!enabled) {
        const customModal = document.getElementById('custom-location-modal');
        if (customModal) customModal.style.display = 'none';
    }
})();

function showLoading(msg) {
    document.getElementById('loading-text').innerText = msg;
    document.getElementById('loading-overlay').style.display = 'flex';
}
function hideLoading() {
    document.getElementById('loading-overlay').style.display = 'none';
}

// 1. Sahne, Kamera ve Renderer
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec2ee);
scene.fog = new THREE.FogExp2(0xcfe2f3, 0.0019);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 2200);
camera.position.set(0, 150, 200);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
document.getElementById('canvas-container').appendChild(renderer.domElement);

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const ambientLight = new THREE.AmbientLight(0xfff9ee, 0.44);
scene.add(ambientLight);
const dirLight = new THREE.DirectionalLight(0xfff4d6, 0.68);
dirLight.position.set(280, 380, -320);
scene.add(dirLight);
const hemiLight = new THREE.HemisphereLight(0x87cefa, 0x5c7a52, 0.32);
scene.add(hemiLight);

// Dinamik Atmosfer Gökyüzü, Güneş Döngüsü & Sürüklenen FBM Bulut Katmanı
const atmosphere = (() => {
    const state = {
        phase: 0.65,
        sunDir: new THREE.Vector3(0.48, 0.52, -0.70).normalize(),
        skyDome: null,
        skyUniforms: null,
        cloudPlane: null,
        cloudUniforms: null,
        cZenithHigh: new THREE.Color(0x2364b8),
        cZenithLow: new THREE.Color(0x1f3563),
        cHorizonHigh: new THREE.Color(0xc2ddf5),
        cHorizonLow: new THREE.Color(0xf0934e),
        cSunHigh: new THREE.Color(0xfff6d8),
        cSunLow: new THREE.Color(0xff9248),
        cCloudLitHigh: new THREE.Color(0xffffff),
        cCloudLitLow: new THREE.Color(0xffb478),
        cCloudShadeHigh: new THREE.Color(0xa9c3df),
        cCloudShadeLow: new THREE.Color(0x6e5c7a),
        cAmbHigh: new THREE.Color(0xfff9ee),
        cAmbLow: new THREE.Color(0xffdec2),
        cHemiSkyHigh: new THREE.Color(0x87cefa),
        cHemiSkyLow: new THREE.Color(0xf2a76b),
        cHemiGndHigh: new THREE.Color(0x5c7a52),
        cHemiGndLow: new THREE.Color(0x4d4338),
        tmpZenith: new THREE.Color(),
        tmpHorizon: new THREE.Color(),
        tmpSun: new THREE.Color(),
        tmpCloudLit: new THREE.Color(),
        tmpCloudShade: new THREE.Color()
    };

    try {
        state.skyUniforms = {
            uSunDir: { value: state.sunDir.clone() },
            uZenithColor: { value: state.cZenithHigh.clone() },
            uHorizonColor: { value: state.cHorizonHigh.clone() },
            uSunColor: { value: state.cSunHigh.clone() },
            uSunElev: { value: 0.55 }
        };

        const skyMat = new THREE.ShaderMaterial({
            uniforms: state.skyUniforms,
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
            vertexShader: `
                varying vec3 vLocalDir;
                void main() {
                    vLocalDir = normalize(position);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 uSunDir;
                uniform vec3 uZenithColor;
                uniform vec3 uHorizonColor;
                uniform vec3 uSunColor;
                uniform float uSunElev;
                varying vec3 vLocalDir;

                void main() {
                    vec3 dir = normalize(vLocalDir);
                    float up = clamp(dir.y, 0.0, 1.0);
                    float horizonMix = pow(1.0 - up, 2.15);
                    vec3 sky = mix(uZenithColor, uHorizonColor, horizonMix);

                    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
                    float mieScatter = pow(sunDot, 5.0) * mix(0.44, 0.16, uSunElev);
                    float mieHalo = pow(sunDot, 42.0) * 0.48;
                    float sunDisc = smoothstep(0.9982, 0.9994, sunDot);

                    sky += uSunColor * (mieScatter + mieHalo) * smoothstep(-0.08, 0.25, dir.y);
                    sky = mix(sky, vec3(1.0, 0.98, 0.92), sunDisc * 0.95);

                    gl_FragColor = vec4(sky, 1.0);
                }
            `
        });

        state.skyDome = new THREE.Mesh(new THREE.SphereGeometry(1750, 24, 16), skyMat);
        state.skyDome.renderOrder = -100;
        state.skyDome.frustumCulled = false;
        scene.add(state.skyDome);

        state.cloudUniforms = {
            uTime: { value: 0 },
            uCamOffset: { value: new THREE.Vector2(0, 0) },
            uLitColor: { value: state.cCloudLitHigh.clone() },
            uShadeColor: { value: state.cCloudShadeHigh.clone() },
            uSunDir: { value: state.sunDir.clone() },
            uCloudAlpha: { value: 0.78 }
        };

        const cloudMat = new THREE.ShaderMaterial({
            uniforms: state.cloudUniforms,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            fog: false,
            vertexShader: `
                varying vec2 vWorldXZ;
                varying float vDist;
                void main() {
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldXZ = wp.xz;
                    vDist = length(position.xy);
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }
            `,
            fragmentShader: `
                uniform float uTime;
                uniform vec2 uCamOffset;
                uniform vec3 uLitColor;
                uniform vec3 uShadeColor;
                uniform vec3 uSunDir;
                uniform float uCloudAlpha;
                varying vec2 vWorldXZ;
                varying float vDist;

                float hash21(vec2 p) {
                    p = fract(p * vec2(123.34, 456.21));
                    p += dot(p, p + 45.32);
                    return fract(p.x * p.y);
                }

                float vnoise(vec2 p) {
                    vec2 i = floor(p);
                    vec2 f = fract(p);
                    f = f * f * (3.0 - 2.0 * f);
                    float a = hash21(i);
                    float b = hash21(i + vec2(1.0, 0.0));
                    float c = hash21(i + vec2(0.0, 1.0));
                    float d = hash21(i + vec2(1.0, 1.0));
                    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
                }

                float fbm(vec2 p) {
                    float v = 0.0;
                    float amp = 0.5;
                    for (int i = 0; i < 3; i++) {
                        v += amp * vnoise(p);
                        p = p * 2.04 + vec2(17.1, 31.7);
                        amp *= 0.5;
                    }
                    return v;
                }

                void main() {
                    vec2 uv = (vWorldXZ + uCamOffset) * 0.0021;
                    vec2 drift1 = vec2(uTime * 0.011, uTime * 0.0045);
                    vec2 drift2 = vec2(uTime * 0.019, -uTime * 0.003);

                    float n1 = fbm(uv + drift1);
                    float n2 = fbm(uv * 1.85 + drift2);
                    float density = n1 * 0.68 + n2 * 0.32;

                    float alpha = smoothstep(0.49, 0.74, density);
                    float edgeFade = 1.0 - smoothstep(950.0, 1620.0, vDist);
                    alpha *= edgeFade * uCloudAlpha;
                    if (alpha < 0.01) discard;

                    float shadeMix = smoothstep(0.46, 0.76, n1);
                    float sunGlow = clamp(dot(normalize(vec3(vWorldXZ.x, 180.0, vWorldXZ.y)), normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
                    vec3 col = mix(uShadeColor, uLitColor, clamp(shadeMix * 0.8 + sunGlow * 0.25, 0.0, 1.0));

                    gl_FragColor = vec4(col, alpha);
                }
            `
        });

        state.cloudPlane = new THREE.Mesh(new THREE.PlaneGeometry(3400, 3400, 1, 1), cloudMat);
        state.cloudPlane.rotation.x = -Math.PI / 2;
        state.cloudPlane.position.y = 225;
        state.cloudPlane.renderOrder = -90;
        state.cloudPlane.frustumCulled = false;
        scene.add(state.cloudPlane);
    } catch (_) {
        // Fallback: static background and fog remain active
    }

    const WEATHER_PRESETS = {
        sunny: {
            elev: 0.82,
            azim: -0.52,
            sunElev: 0.88,
            zenith: new THREE.Color(0x2364b8),
            horizon: new THREE.Color(0xc2ddf5),
            sun: new THREE.Color(0xfff6dc),
            cloudLit: new THREE.Color(0xffffff),
            cloudShade: new THREE.Color(0xa9c3df),
            cloudAlpha: 0.72,
            dirInt: 0.78,
            ambCol: new THREE.Color(0xfff9ee),
            ambInt: 0.46,
            hemiSky: new THREE.Color(0x87cefa),
            hemiGnd: new THREE.Color(0x5c7a52),
            hemiInt: 0.36,
            fogDensity: 0.00145
        },
        cloudy: {
            elev: 0.62,
            azim: -0.35,
            sunElev: 0.45,
            zenith: new THREE.Color(0x4e6378),
            horizon: new THREE.Color(0x9aaab8),
            sun: new THREE.Color(0xdbe4ee),
            cloudLit: new THREE.Color(0xd8e0e8),
            cloudShade: new THREE.Color(0x7c8a99),
            cloudAlpha: 1.32,
            dirInt: 0.34,
            ambCol: new THREE.Color(0xe6edf5),
            ambInt: 0.56,
            hemiSky: new THREE.Color(0x9fb0c2),
            hemiGnd: new THREE.Color(0x4d5a48),
            hemiInt: 0.42,
            fogDensity: 0.0022
        },
        sunset: {
            elev: 0.14,
            azim: -0.72,
            sunElev: 0.08,
            zenith: new THREE.Color(0x1f3563),
            horizon: new THREE.Color(0xd9824c),
            sun: new THREE.Color(0xffad66),
            cloudLit: new THREE.Color(0xffbe8a),
            cloudShade: new THREE.Color(0x6b5a73),
            cloudAlpha: 0.82,
            dirInt: 0.56,
            ambCol: new THREE.Color(0xffdec2),
            ambInt: 0.42,
            hemiSky: new THREE.Color(0xe09b6b),
            hemiGnd: new THREE.Color(0x4a4036),
            hemiInt: 0.30,
            fogDensity: 0.00205
        }
    };
    state.weatherMode = 'sunny';

    function applyWeatherPreset(mode) {
        const cfg = WEATHER_PRESETS[mode] || WEATHER_PRESETS.sunny;
        state.weatherMode = WEATHER_PRESETS[mode] ? mode : 'sunny';
        const cosE = Math.cos(cfg.elev);
        state.sunDir.set(cosE * Math.sin(cfg.azim), Math.sin(cfg.elev), -cosE * Math.cos(cfg.azim)).normalize();

        if (state.skyDome && state.skyUniforms) {
            state.skyDome.position.copy(camera.position);
            state.skyUniforms.uSunDir.value.copy(state.sunDir);
            state.skyUniforms.uZenithColor.value.copy(cfg.zenith);
            state.skyUniforms.uHorizonColor.value.copy(cfg.horizon);
            state.skyUniforms.uSunColor.value.copy(cfg.sun);
            state.skyUniforms.uSunElev.value = cfg.sunElev;
        }
        if (state.cloudPlane && state.cloudUniforms) {
            state.cloudPlane.position.set(camera.position.x, 225, camera.position.z);
            state.cloudUniforms.uLitColor.value.copy(cfg.cloudLit);
            state.cloudUniforms.uShadeColor.value.copy(cfg.cloudShade);
            state.cloudUniforms.uSunDir.value.copy(state.sunDir);
            state.cloudUniforms.uCloudAlpha.value = cfg.cloudAlpha;
        }
        dirLight.position.copy(state.sunDir).multiplyScalar(420);
        dirLight.color.copy(cfg.sun);
        dirLight.intensity = cfg.dirInt;
        ambientLight.color.copy(cfg.ambCol);
        ambientLight.intensity = cfg.ambInt;
        hemiLight.color.copy(cfg.hemiSky);
        hemiLight.groundColor.copy(cfg.hemiGnd);
        hemiLight.intensity = cfg.hemiInt;
        if (scene.fog) {
            scene.fog.color.copy(cfg.horizon);
            if (typeof scene.fog.density === 'number') scene.fog.density = cfg.fogDensity;
        }
        if (scene.background && scene.background.isColor) scene.background.copy(cfg.horizon);
    }

    function update(dt, elapsed) {
        try {
            if (state.skyDome) state.skyDome.position.copy(camera.position);
            if (state.cloudPlane && state.cloudUniforms) {
                state.cloudPlane.position.set(camera.position.x, 225, camera.position.z);
                state.cloudUniforms.uTime.value = elapsed || 0;
            }
        } catch (_) {}
    }

    applyWeatherPreset('sunny');
    return { update, setWeatherMode: applyWeatherPreset, getWeatherMode: () => state.weatherMode };
})();

const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(5000, 5000),
    new THREE.MeshLambertMaterial({
        color: 0x678556,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2
    })
);
plane.rotation.x = -Math.PI / 2;
plane.position.y = -0.18;
scene.add(plane);

const car = new THREE.Group();
car.rotation.order = 'YXZ';
scene.add(car);

// 2. Sürüş Durumu & HUD
let currentFromId = null, currentToId = null, initialSpawn = null, currentEdge = null;
let edgeLength = 1, edgeDist = 0, currentLimitKmh = 30, currentIsOneway = false;
let speed = 0, targetSpeed = 0, turnIntent = 'straight', laneIndexFromRight = 0, forceLeftPass = false;
let currentLatOffset = 0;
let deadEndConfirmTimer = 0;
let inAccelLane = false;
let onAuxAccelLane = false;
let activeTurnAnim = null, followCamera = true, camYaw = null, hazardLights = false, warningTimer = null;
const freeCamKeys = new Set();
const heldDriveKeys = new Set();
let turnSignal = null; // 'left' | 'right' | null
let shoulderLookHold = 0; // -1: sol, +1: sağ, 0: düz
let shoulderLookMinTimer = 0;
let shoulderLookAngle = 0;
let lastCollisionWarnTime = 0;
let lastLaneArrowWarnTime = 0, lastLaneArrowWarnMsg = '', lastMandatoryViolationEdge = null;
let trafficEnabled = isFreeTrafficEnabled();
let isReverseKeyHeld = false;
let wasInRoundabout = false;
let roundaboutEnteredTime = 0;
let lastRoundaboutEntryHadSignal = false;
let lastRoundaboutExitHadRightSignal = false;

window.turnDebugLog = [];
let prevCarX = null, prevCarZ = null, prevCarYaw = null, lastJumpLogTime = -1;

function logTurnEvent(ev, data = {}) {
    const tVal = (typeof totalTime === 'number') ? +totalTime.toFixed(2) : 0;
    window.turnDebugLog.push({ t: tVal, ev, data });
    if (window.turnDebugLog.length > 120) window.turnDebugLog.shift();
}

window.dumpTurnLog = () => {
    const json = JSON.stringify(window.turnDebugLog);
    console.log('TURN_DEBUG_LOG:', json);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(json).catch(() => {});
    }
    if (typeof showWarning === 'function') {
        showWarning(_t('hud.turnLogCopied', { count: window.turnDebugLog.length }));
    }
    return json;
};

const turnHudEl = document.getElementById('turn-hud');
const streetHudEl = document.getElementById('street-hud');
const onewayBadgeEl = document.getElementById('oneway-badge');
const priorityHudEl = document.getElementById('priority-hud');
const busHudEl = document.getElementById('bus-hud');
const catHudEl = document.getElementById('cat-hud');
const zebraHudEl = document.getElementById('zebra-hud');
const warningHudEl = document.getElementById('warning-hud');
const speedSignEl = document.getElementById('speed-sign');
const zoneTagEl = document.getElementById('zone-tag');
const hudEl = document.getElementById('hud');

function showWarning(msg) {
    warningHudEl.innerText = msg;
    warningHudEl.style.display = 'block';
    clearTimeout(warningTimer);
    warningTimer = setTimeout(() => { warningHudEl.style.display = 'none'; }, 3000);
}

function openGameMenu(fromMenu = false) {
    const lobby = document.getElementById('game-menu-overlay');
    const closeBtn = document.getElementById('lobby-close-btn');
    if (lobby) lobby.style.display = 'flex';
    if (closeBtn) closeBtn.style.display = fromMenu ? 'inline-flex' : 'none';
    if (typeof window.setLobbyStep === 'function') window.setLobbyStep(1);
    document.body.classList.add('menu-open');
}
window.openGameMenu = openGameMenu;
window.openStartLobby = openGameMenu;

function closeGameMenu() {
    const lobby = document.getElementById('game-menu-overlay');
    if (lobby) lobby.style.display = 'none';
    document.body.classList.remove('menu-open');
}
window.closeGameMenu = closeGameMenu;
window.closeStartLobby = closeGameMenu;

function toggleInfoPanel(forceOpen = null) {
    const lobby = document.getElementById('game-menu-overlay');
    if (lobby) {
        if (forceOpen === false) {
            closeGameMenu();
            return;
        }
        const isOpen = lobby.style.display !== 'none';
        const shouldOpen = forceOpen !== null ? forceOpen : !isOpen;
        if (shouldOpen) openGameMenu(true);
        else closeGameMenu();
        return;
    }
    const panel = document.getElementById('info');
    const btn = document.getElementById('info-toggle-btn');
    if (!panel || !btn) return;
    const shouldOpen = forceOpen !== null ? forceOpen : panel.classList.contains('collapsed');
    panel.classList.toggle('collapsed', !shouldOpen);
    btn.innerText = shouldOpen ? '⚙️ Menü ▲' : '⚙️ Menü ▼';
}

function syncTrafficVisibility() {
    if (typeof trafficCars === 'undefined') return;
    const allowFree = isFreeTrafficEnabled();
    trafficCars.forEach(tc => {
        if (!tc.group) return;
        const hasValidNode = !!(tc.edge && tc.fromId && tc.toId && typeof roadGraph !== 'undefined' && roadGraph.has(tc.fromId) && roadGraph.has(tc.toId));
        tc.group.visible = !!(allowFree && trafficEnabled && hasValidNode);
    });
}

function setTrafficEnabled(enabled) {
    trafficEnabled = isFreeTrafficEnabled() ? !!enabled : false;
    const btn = document.getElementById('btn-traffic-toggle');
    if (btn) btn.innerText = trafficEnabled ? '🚦 Trafik: Kapalı (Yalnızca Özel Senaryolarda)' : '🛣️ Boş Yol Modu (Trafiksiz)';
    syncTrafficVisibility();
}

function toggleTrafficMode() {
    setTrafficEnabled(!trafficEnabled);
    showWarning(_t(trafficEnabled ? 'hud.trafficOn' : 'hud.trafficOff'));
}

const SCENARIO_CONFIGS = {
    free_drive: {
        id: 'free_drive',
        title: 'Serbest Sürüş (Trafiksiz — Levha & Kural)',
        enableTraffic: false
    },
    left_turn_oststeinbeker: {
        id: 'left_turn_oststeinbeker',
        title: 'Kavşakta Sola Dönüş (StVO § 9)',
        arenaMode: 'left_turn',
        lat: 53.542649,
        lon: 10.152261,
        radiusKm: 0.35,
        approachStreet: 'Oststeinbeker Weg',
        oncomingStreet: 'Willinghusener Weg',
        targetLeftStreet: 'Glinder Straße'
    },
    right_turn_arena: {
        id: 'right_turn_arena',
        title: 'Kavşakta Sağa Dönüş (StVO § 9)',
        arenaMode: 'right_turn'
    },
    rechts_vor_links_arena: {
        id: 'rechts_vor_links_arena',
        title: 'Rechts vor links (StVO § 8)',
        arenaMode: 'rvl'
    }
};
window.SCENARIO_CONFIGS = SCENARIO_CONFIGS;

function startScenario(scenarioId) {
    try { sessionStorage.setItem('hamburg_sim_scenario', scenarioId || 'free_drive'); } catch (e) {}
    const cfg = SCENARIO_CONFIGS[scenarioId] || SCENARIO_CONFIGS.free_drive;
    if (cfg.comingSoon) {
        const infoEl = document.getElementById('info-text');
        if (infoEl) infoEl.innerText = cfg.message;
        showWarning(cfg.message);
        return;
    }
    if (cfg.id === 'free_drive') {
        if (window.ExamArena && window.ExamArena.active) {
            window.ExamArena.stop();
        }
        if (window.PilotLeftTurnScenario && window.PilotLeftTurnScenario.active) {
            window.PilotLeftTurnScenario.stop();
        }
        if (window.LeftTurnScenario && window.LeftTurnScenario.active) {
            window.LeftTurnScenario.stop();
        }
        try { sessionStorage.removeItem('hamburg_sim_active_scenario'); } catch (e) {}
        try { localStorage.removeItem('hamburgSim_activeScenario'); } catch (e) {}
        setTrafficEnabled(false);
        showWarning(_t('hud.freeDriveToast'));
    }
}

window.loadSelectedScenario = async function loadSelectedScenario() {
    const sel = document.getElementById('scenario-select');
    const scenarioId = sel ? sel.value : 'free_drive';
    const cfg = SCENARIO_CONFIGS[scenarioId] || SCENARIO_CONFIGS.free_drive;
    try { sessionStorage.setItem('hamburg_sim_scenario', cfg.id); } catch (e) {}

    if (cfg.id === 'free_drive') {
        if (window.ExamArena && window.ExamArena.active) {
            window.ExamArena.stop();
        }
        if (window.PilotLeftTurnScenario && window.PilotLeftTurnScenario.active) {
            window.PilotLeftTurnScenario.stop();
        }
        if (window.LeftTurnScenario && window.LeftTurnScenario.active) {
            window.LeftTurnScenario.stop();
        }
        try { sessionStorage.removeItem('hamburg_sim_active_scenario'); } catch (e) {}
        try { localStorage.removeItem('hamburgSim_activeScenario'); } catch (e) {}
        setTrafficEnabled(false);
        if (typeof roadGraph === 'undefined' || roadGraph.size === 0) {
            await loadRegionFromServer();
            return;
        }
        if (typeof resetCar === 'function') resetCar();
        closeGameMenu();
        showWarning(_t('hud.freeDriveToast'));
        return;
    }

    if (cfg.arenaMode) {
        if (window.PilotLeftTurnScenario && window.PilotLeftTurnScenario.active) {
            window.PilotLeftTurnScenario.stop();
        }
        setTrafficEnabled(false);
        try { sessionStorage.setItem('hamburg_sim_active_scenario', cfg.id); } catch (e) {}
        try { localStorage.setItem('hamburgSim_activeScenario', cfg.id); } catch (e) {}
        if (window.ExamArena) {
            window.ExamArena.start({
                mode: cfg.arenaMode,
                onPlayerPlaced: (h) => {
                    speed = 0;
                    targetSpeed = 0;
                    camYaw = h;
                    prevCarX = car.position.x;
                    prevCarZ = car.position.z;
                    prevCarYaw = h;
                    setTurnIntent('straight');
                    if (followCamera) {
                        camera.position.set(car.position.x - Math.sin(h) * 10, car.position.y + 4.5, car.position.z - Math.cos(h) * 10);
                        camera.lookAt(car.position.x, car.position.y + 1.5, car.position.z);
                    }
                }
            });
            showWarning(_t('hud.scenarioStarted', { title: cfg.title }));
            closeGameMenu();
            return;
        }
    }

    if (false && cfg.id === 'left_turn_oststeinbeker') {
        const curLat = typeof centerLat === 'number' ? centerLat : 0;
        const curLon = typeof centerLon === 'number' ? centerLon : 0;
        const distKm = typeof haversineKm === 'function' ? haversineKm(curLat, curLon, cfg.lat, cfg.lon) : 99;
        if (distKm <= 0.2 && typeof roadGraph !== 'undefined' && roadGraph.size > 0) {
            try { sessionStorage.setItem('hamburg_sim_active_scenario', cfg.id); } catch (e) {}
            if (window.PilotLeftTurnScenario) window.PilotLeftTurnScenario.start(cfg);
            return;
        }
        if (isRegionLoading) return;
        isRegionLoading = true;
        const loadBtn = document.getElementById('loadScenarioBtn');
        if (loadBtn) { loadBtn.disabled = true; loadBtn.innerText = _t('hud.loadingGeneric'); }
        const infoEl = document.getElementById('info-text');
        const msg = _t('hud.loadingScenario', { title: cfg.title, r: cfg.radiusKm });
        if (infoEl) infoEl.innerText = msg;
        showLoading(msg);
        try {
            sessionStorage.setItem('hamburg_sim_active_scenario', cfg.id);
            sessionStorage.removeItem('hamburg_sim_custom_address');
            const res = await fetch('/api/load-region', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lat: String(cfg.lat), lon: String(cfg.lon), radiusKm: String(cfg.radiusKm) })
            });
            const data = await res.json();
            if (!res.ok || !data.ok) {
                hideLoading();
                showWarning(_t('hud.scenarioMapFailed', { err: data?.error || res.status }));
            } else {
                showLoading(_t('hud.scenarioReady'));
                setTimeout(() => location.reload(), 250);
                return;
            }
        } catch (err) {
            hideLoading();
            showWarning(_t('hud.scenarioConnError'));
        } finally {
            isRegionLoading = false;
            if (loadBtn) {
                loadBtn.disabled = false;
                if (typeof window.updateLobbyFlowUI === 'function') window.updateLobbyFlowUI();
                else loadBtn.innerText = _t('hud.startBtn');
            }
        }
    }
};

function setReadyInfo(sourceLabel) {
    document.getElementById('info-text').innerHTML =
        `<b>StVO Simülasyonu Hazır!</b> <span style="color:#00ffcc">(${sourceLabel})</span><br>` +
        `<b>W/↑</b>: İleri | <b>S/↓ / Space</b>: Fren / Dur<br>` +
        `<b>A/←</b>: Sol | <b>D/→</b>: Sağ | <b>Q/E</b>: Sola Geç / Şerit<br>` +
        `<b>U</b>: U Dönüşü | <b>R</b>: Sıfırla | <b>C</b>: Kamera`;
}

function getActiveSpeedLimitKmh(edge) {
    if (!edge) return 30;
    let base = edge.maxspeed || 30;
    if (edge.highway === 'motorway_link' || edge.highway === 'trunk_link') {
        base = edge.maxspeed ? Math.min(edge.maxspeed, 80) : 60;
    }
    const mx = car ? car.position.x : 0, mz = car ? car.position.z : 0;
    for (let i = 0; i < baustelleZones.length; i++) {
        if (distToSegment(mx, mz, baustelleZones[i]).dist < 16) return Math.min(base, baustelleZones[i].speedLimit || 30);
    }
    return base;
}

function applySpeedSignHUD(limitKmh, isRicht = false) {
    speedSignEl.innerText = limitKmh;
    speedSignEl.classList.toggle('richt-sign', isRicht);
    speedSignEl.style.fontSize = limitKmh >= 100 ? '20px' : '25px';
}

function shortestAngleDiff(fromAngle, toAngle) {
    let diff = toAngle - fromAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
}

const _t = (key, vars) => (window.I18N && typeof window.I18N.t === 'function') ? window.I18N.t(key, vars) : key;

function updateRoadHUD(edge) {
    const prevHighway = currentEdge ? currentEdge.highway : null;
    currentEdge = edge;
    if (edge.name) streetHudEl.innerText = edge.name;
    else if (edge.highway === 'motorway') streetHudEl.innerText = 'Autobahn';
    else if (edge.highway === 'motorway_link') streetHudEl.innerText = 'Autobahn Bağlantı (Auffahrt / Ausfahrt)';
    else streetHudEl.innerText = edge.highway === 'service' ? _t('hud.serviceRoad') : _t('hud.sideRoad');

    currentLimitKmh = getActiveSpeedLimitKmh(edge);
    applySpeedSignHUD(currentLimitKmh, edge.highway === 'motorway' && currentLimitKmh >= 130);
    zoneTagEl.style.display = edge.isZone ? 'block' : 'none';
    currentIsOneway = !!edge.isOneway;
    onewayBadgeEl.style.display = edge.isTrueEinbahn ? 'block' : 'none';
    if (targetSpeed > 0) {
        const enteringMotorwayFromLink = (prevHighway === 'motorway_link' || prevHighway === 'trunk_link') && edge.highway === 'motorway';
        const gasHeld = heldDriveKeys.has('w') || heldDriveKeys.has('arrowup');
        if (enteringMotorwayFromLink && !gasHeld) {
            targetSpeed = Math.min(targetSpeed, currentLimitKmh / 3.6);
        } else {
            targetSpeed = currentLimitKmh / 3.6;
        }
    }
}

function setTurnIntent(intent, reason = 'manual') {
    const previousIntent = turnIntent;
    if (intent === 'straight' && previousIntent !== 'straight') {
        console.warn(`[INTENT_CANCEL] previous=${previousIntent} reason=${reason} street=${currentEdge?.name ?? ''} highway=${currentEdge?.highway ?? ''} node=${currentToId} distance=${edgeLength - edgeDist}`);
    }
    turnIntent = intent;
    if (intent === 'left') { turnHudEl.innerText = _t('hud.turnLeft'); turnHudEl.style.color = "#00ff88"; }
    else if (intent === 'right') { turnHudEl.innerText = _t('hud.turnRight'); turnHudEl.style.color = "#00ff88"; }
    else { turnHudEl.innerText = _t('hud.turnStraight'); turnHudEl.style.color = "#ffcc00"; }
}

function syncSignalButtonsUI() {
    const qBtn = document.querySelector('#mobile-controls [data-key="q"]');
    const eBtn = document.querySelector('#mobile-controls [data-key="e"]');
    if (qBtn) qBtn.classList.toggle('signal-active', turnSignal === 'left');
    if (eBtn) eBtn.classList.toggle('signal-active', turnSignal === 'right');
}

function cancelTurnSignal() {
    turnSignal = null;
    if (turnIntent !== 'straight') {
        setTurnIntent('straight', 'cancel');
    }
    const sigHud = document.getElementById('signal-hud');
    if (sigHud) sigHud.style.display = 'none';
    syncSignalButtonsUI();
}

function getActiveAutobahnZone(px, pz, carHeading) {
    for (let i = 0; i < autobahnLaneZones.length; i++) {
        const z = autobahnLaneZones[i];
        if (Math.abs(normalizeAngle(z.heading - carHeading)) > 0.7) continue;
        const dx = z.x2 - z.x1, dz = z.z2 - z.z1;
        const lenSq = dx * dx + dz * dz;
        const segLen = Math.sqrt(lenSq) || 1;
        const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - z.x1) * dx + (pz - z.z1) * dz) / lenSq)) : 0;
        const cx = z.x1 + t * dx, cz = z.z1 + t * dz;
        if (Math.hypot(px - cx, pz - cz) < z.baseHalfW + z.extraW + 2.5) {
            return {
                ...z,
                exactDistFromMerge: (z.distFromMerge || 0) + t * segLen,
                exactDistToExit: (z.distToExit || 0) + (1 - t) * segLen
            };
        }
    }
    return null;
}

function getMaxLaneIndex(edge) {
    if (!edge) return 0;
    if (edge.isOneway) {
        const lanes = Math.max(1, edge.totalLanes || (edge.width >= 9.4 ? 3 : (edge.width >= 6.5 ? 2 : 1)));
        return Math.max(0, lanes - 1);
    }
    const own = edge.ownLanes || (edge.resolvedTurnLanes ? edge.resolvedTurnLanes.length : 1);
    return Math.max(0, own - 1);
}

let _lastTouchMultiLane = null;
function updateTouchLaneButtonsVisibility(isSuperman) {
    const targetEdge = (activeTurnAnim && activeTurnAnim.nextEdge) ? activeTurnAnim.nextEdge : currentEdge;
    const isMultiLane = !isSuperman && !!(
        (targetEdge && getMaxLaneIndex(targetEdge) >= 1) ||
        onAuxAccelLane ||
        inAccelLane ||
        forceLeftPass ||
        laneIndexFromRight > 0
    );
    if (isMultiLane === _lastTouchMultiLane) return;
    _lastTouchMultiLane = isMultiLane;
    const laneRow = document.getElementById('touch-lane-row');
    if (laneRow) laneRow.classList.toggle('is-multi-lane', isMultiLane);
}

function getTargetLaneOffset(edge, intent, distLeft) {
    const w = (edge && edge.width) ? edge.width : 7.0;
    const halfW = w * 0.5;
    const isLinkEdge = !!(edge && (edge.highway === 'motorway_link' || edge.highway === 'trunk_link'));
    const maxSafeOff = isLinkEdge ? Math.max(0, halfW - 1.1) : Math.max(0, halfW - 1.15);

    if (forceLeftPass) {
        const passOff = -Math.max(2.1, (w / 2) - 1.25);
        return isLinkEdge ? Math.max(-maxSafeOff, Math.min(maxSafeOff, passOff)) : passOff;
    }

    // Tek şeritli rampalar / tek yönlü dar yollar: tam ortadan git
    if (edge && edge.isOneway && (edge.highway.endsWith('_link') || (edge.totalLanes && edge.totalLanes <= 1))) {
        return 0;
    }

    // Çok şeritli tek yönlü yollar (Autobahn ve çok şeritli ana caddeler): her şeridi tam ortala
    if (edge && edge.isOneway) {
        const lanes = Math.max(1, edge.totalLanes || (w >= 9.4 ? 3 : (w >= 6.5 ? 2 : 1)));
        const laneW = w / lanes;
        const laneCenter = (idxFromRight) => {
            const c = Math.max(0, Math.min(lanes - 1, idxFromRight));
            const idxFromLeft = (lanes - 1) - c;
            return Math.max(-maxSafeOff, Math.min(maxSafeOff, -halfW + laneW * (idxFromLeft + 0.5)));
        };

        if (edge.highway === 'motorway') {
            const az = getActiveAutobahnZone(car.position.x, car.position.z, car.rotation.y);
            if (az && az.type === 'decel' && intent === 'right' && az.exactDistToExit <= az.decelLen) {
                return az.isNativeLane ? laneCenter(0) : (az.baseHalfW + az.extraW * 0.5);
            }
            if (inAccelLane && az && az.type === 'accel' && az.exactDistFromMerge < az.accelLen - 45) {
                return az.isNativeLane ? laneCenter(0) : (az.baseHalfW + az.extraW * 0.5);
            }
            // Ana gövdeye dahil native hızlanma/yavaşlama şeridi varsa ana sağ şeridi 1 içeriden başlat
            const baseIdx = (az && az.isNativeLane && !az.hasAuxRightLane && lanes >= 3)
                ? (laneIndexFromRight + 1)
                : laneIndexFromRight;
            return laneCenter(baseIdx);
        }

        if (lanes >= 2) return laneCenter(laneIndexFromRight);
    }

    if (edge && !edge.isOneway) {
        const own = Math.max(1, edge.ownLanes || (edge.resolvedTurnLanes ? edge.resolvedTurnLanes.length : 1));
        if (laneIndexFromRight >= own) {
            return -Math.max(2.1, (w / 2) - 1.25);
        }
        if (own >= 2) {
            const clampedIdx = Math.max(0, Math.min(own - 1, laneIndexFromRight));
            const laneW = halfW / own;
            const idxFromCenter = (own - 1) - clampedIdx;
            return Math.max(1.15, Math.min(maxSafeOff, laneW * (idxFromCenter + 0.5)));
        }
    }

    const specs = edge && edge.resolvedTurnLanes ? edge.resolvedTurnLanes : null;
    if (specs && specs.length > 1 && distLeft < 26) {
        let idx = -1;
        if (intent === 'left') idx = specs.findIndex(s => s.includes('left'));
        else if (intent === 'right') { for (let i = specs.length - 1; i >= 0; i--) if (specs[i].includes('right')) { idx = i; break; } }
        else idx = specs.findIndex(s => s.includes('through'));
        if (idx >= 0) {
            const { minR, maxR } = getApproachBand(edge);
            const safeMinR = Math.max(-halfW + 0.35, minR), safeMaxR = Math.min(halfW - 0.35, maxR);
            return Math.max(-maxSafeOff, Math.min(maxSafeOff, safeMinR + ((safeMaxR - safeMinR) / specs.length) * (idx + 0.5)));
        }
    }

    if (edge && edge.isTrueEinbahn) {
        let willTurn = false;
        if (intent !== 'straight' && currentFromId && currentToId && distLeft < 12) {
            const prev = pickNextEdge(currentFromId, currentToId, intent, false);
            if (prev && prev.edge) willTurn = (intent === 'right' && prev.angle <= -(12 * Math.PI) / 180) || (intent === 'left' && prev.angle >= (12 * Math.PI) / 180);
        }
        return willTurn ? ((intent === 'right' ? 1 : -1) * Math.min(w * 0.32, maxSafeOff)) : 0;
    }

    return Math.min(Math.max(1.2, w * 0.25), maxSafeOff);
}

function adjustInitialSpawnDistance() {
    if (!initialSpawn || initialSpawn._backedUp || !initialSpawn.edge) return;
    initialSpawn._backedUp = true;
    if (initialSpawn.edge.highway !== 'service' || typeof roadGraph === 'undefined') return;

    const TARGET_BACK_M = 26.0;
    let curFromId = initialSpawn.fromId;
    let curToId = initialSpawn.toId;
    let curEdge = initialSpawn.edge;
    let totalLen = curEdge.len || 0;
    const visited = new Set([curToId, curFromId]);

    let guard = 0;
    while (totalLen < 24.0 && guard++ < 8) {
        const fromNode = roadGraph.get(curFromId);
        const toNode = roadGraph.get(curToId);
        if (!fromNode || !toNode || !fromNode.incoming || fromNode.incoming.length === 0) break;

        const curH = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
        let bestPrev = null;
        let bestScore = Infinity;

        for (let i = 0; i < fromNode.incoming.length; i++) {
            const inc = fromNode.incoming[i];
            if (!inc || visited.has(inc.from) || !roadGraph.has(inc.from)) continue;
            const incNode = roadGraph.get(inc.from);
            const prevEdge = (incNode.neighbors || []).find(e => e.to === curFromId && e.highway === 'service');
            if (!prevEdge) continue;
            const prevH = Math.atan2(fromNode.x - incNode.x, fromNode.z - incNode.z);
            const diff = Math.abs(normalizeAngle(prevH - curH));
            if (diff > 1.15) continue;
            const sc = diff - Math.min(prevEdge.len || 0, 20) * 0.01;
            if (sc < bestScore) {
                bestScore = sc;
                bestPrev = { fromId: inc.from, toId: curFromId, edge: prevEdge };
            }
        }
        if (!bestPrev) break;
        visited.add(bestPrev.fromId);
        curFromId = bestPrev.fromId;
        curToId = bestPrev.toId;
        curEdge = bestPrev.edge;
        totalLen += (curEdge.len || 0);
    }

    initialSpawn.fromId = curFromId;
    initialSpawn.toId = curToId;
    initialSpawn.edge = curEdge;

    const edgeLen = Math.max(0.5, curEdge.len || 1);
    if (totalLen >= 24.0) {
        const excess = totalLen - TARGET_BACK_M;
        initialSpawn.edgeDist = Math.max(0, Math.min(edgeLen - 0.5, excess));
    } else {
        initialSpawn.edgeDist = Math.min(edgeLen - 0.5, edgeLen * 0.15);
    }
}

function resetCar() {
    turnSignal = null;
    if (window.ExamArena && window.ExamArena.active) {
        speed = 0;
        targetSpeed = 0;
        isReverseKeyHeld = false;
        setTurnIntent('straight');
        window.ExamArena.reset({
            onPlayerPlaced: (h) => {
                camYaw = h;
                prevCarX = car.position.x;
                prevCarZ = car.position.z;
                prevCarYaw = h;
                if (followCamera) {
                    camera.position.set(car.position.x - Math.sin(h) * 10, car.position.y + 4.5, car.position.z - Math.cos(h) * 10);
                    camera.lookAt(car.position.x, car.position.y + 1.5, car.position.z);
                }
            }
        });
        return;
    }
    if (!initialSpawn) return;
    adjustInitialSpawnDistance();
    currentFromId = initialSpawn.fromId; currentToId = initialSpawn.toId;
    const edgeDistTarget = (initialSpawn.edgeDist !== undefined) ? initialSpawn.edgeDist : 0;
    edgeLength = initialSpawn.edge.len; edgeDist = Math.max(0, Math.min(edgeLength - 0.5, edgeDistTarget)); speed = 0; targetSpeed = 0;
    laneIndexFromRight = 0; forceLeftPass = false; inAccelLane = false; onAuxAccelLane = false; activeTurnAnim = null; camYaw = null;
    isReverseKeyHeld = false;
    wasInRoundabout = !!(initialSpawn.edge && initialSpawn.edge.isRoundabout); roundaboutEnteredTime = 0;
    lastRoundaboutEntryHadSignal = false; lastRoundaboutExitHadRightSignal = false;
    lastLaneArrowWarnTime = 0; lastLaneArrowWarnMsg = ''; lastMandatoryViolationEdge = null;
    setTurnIntent('straight'); updateRoadHUD(initialSpawn.edge);
    const fn = roadGraph.get(currentFromId), tn = roadGraph.get(currentToId);
    const h = Math.atan2(tn.x - fn.x, tn.z - fn.z);
    currentLatOffset = getTargetLaneOffset(initialSpawn.edge, 'straight', Math.max(0, edgeLength - edgeDist));
    const eY1 = (initialSpawn.edge && initialSpawn.edge.y1 !== undefined) ? initialSpawn.edge.y1 : ((initialSpawn.edge && initialSpawn.edge.yOffset) ? initialSpawn.edge.yOffset : 0.12);
    const eY2 = (initialSpawn.edge && initialSpawn.edge.y2 !== undefined) ? initialSpawn.edge.y2 : eY1;
    const ratio = edgeLength > 0 ? (edgeDist / edgeLength) : 0;
    const startY = eY1 + (eY2 - eY1) * ratio;
    car.position.set(
        fn.x + (tn.x - fn.x) * ratio - Math.cos(h) * currentLatOffset,
        startY,
        fn.z + (tn.z - fn.z) * ratio + Math.sin(h) * currentLatOffset
    );
    car.rotation.set(0, h, 0);
    prevCarX = car.position.x;
    prevCarZ = car.position.z;
    prevCarYaw = car.rotation.y;
    if (followCamera) {
        const camOff = new THREE.Vector3(0, 4.5, -10).applyAxisAngle(new THREE.Vector3(0, 1, 0), car.rotation.y);
        camera.position.copy(car.position).add(camOff);
    }
    if (isFreeTrafficEnabled() && typeof trafficCars !== 'undefined') trafficCars.forEach((tc, idx) => respawnTrafficNearCar(tc, 30 + (idx % 5) * 14, 100));
    if (typeof window.showStartLocationToast === 'function') window.showStartLocationToast();
}

function cleanStartLocationLabel(raw) {
    return String(raw || '')
        .replace(/^[^\w\p{L}]+/u, '')
        .replace(/,\s*(Deutschland|Germany|Hamburg)\b/gi, '')
        .replace(/,\s*\d{5}\b/g, '')
        .replace(/\s*\(Çıkış\)\s*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
}

window.showStartLocationToast = function showStartLocationToast(explicitLabel) {
    const toast = document.getElementById('start-location-toast');
    if (!toast) return;
    if (window.ExamArena && window.ExamArena.active) {
        toast.classList.remove('is-visible');
        return;
    }

    let label = cleanStartLocationLabel(explicitLabel);
    if (!label && window.preferredSpawnCoords && window.preferredSpawnCoords.isCustomAddress && window.preferredSpawnCoords.label) {
        label = cleanStartLocationLabel(window.preferredSpawnCoords.label);
    }
    if (!label) {
        try {
            const rawCustom = sessionStorage.getItem('hamburg_sim_custom_address');
            if (rawCustom) {
                const parsed = JSON.parse(rawCustom);
                if (parsed && parsed.label) label = cleanStartLocationLabel(parsed.label);
            }
        } catch (e) {}
    }
    if (!label) {
        const activeRegionBtn = document.querySelector('#region-btn-grid .region-grid-btn.active');
        const activeCoords = activeRegionBtn ? activeRegionBtn.getAttribute('data-coords') : '';
        if (activeRegionBtn && activeCoords !== 'custom_address') {
            label = cleanStartLocationLabel(activeRegionBtn.textContent);
        }
    }
    if (!label) {
        const presetEl = document.getElementById('region-preset');
        if (presetEl && presetEl.value && presetEl.value !== 'custom_address' && presetEl.value !== 'custom') {
            const opt = presetEl.options[presetEl.selectedIndex];
            if (opt) label = cleanStartLocationLabel(opt.textContent);
        }
    }
    if (!label && typeof centerLat === 'number' && typeof centerLon === 'number') {
        label = `${centerLat.toFixed(4)}, ${centerLon.toFixed(4)}`;
    }
    if (!label) return;

    if (window._startLocationToastTimer) clearTimeout(window._startLocationToastTimer);
    toast.textContent = _t('hud.startToast', { label });
    toast.classList.add('is-visible');
    window._startLocationToastTimer = setTimeout(() => {
        toast.classList.remove('is-visible');
    }, 7000);
};

// 3. Bölge Seçimi, Adres Arama (Nominatim) & Yükleme Kilidi
let isRegionLoading = false;
let activeMapLoadGen = 0;
let activeMapLoadAbort = null;
let selectedAddressCoords = null;

const OVERPASS_MIRRORS = [
    'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass-api.de/api/interpreter'
];

async function safeFetchJson(url, options = {}, timeoutMs = 20000) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    const extSignal = options && options.signal;
    const onExtAbort = () => { if (controller) controller.abort(); };
    if (extSignal) {
        if (extSignal.aborted) {
            if (timer) clearTimeout(timer);
            const abortErr = new Error('İstek iptal edildi');
            abortErr.name = 'AbortError';
            throw abortErr;
        }
        extSignal.addEventListener('abort', onExtAbort, { once: true });
    }
    try {
        const res = await fetch(url, { ...options, signal: controller ? controller.signal : undefined });
        const text = await res.text();
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        const trimmed = String(text || '').trim();
        if (!trimmed || !(trimmed.startsWith('{') || trimmed.startsWith('['))) {
            throw new Error('Sunucu geçerli JSON döndürmedi');
        }
        return JSON.parse(trimmed);
    } finally {
        if (timer) clearTimeout(timer);
        if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
    }
}

function abortableSleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal && signal.aborted) {
            const abortErr = new Error('İstek iptal edildi');
            abortErr.name = 'AbortError';
            reject(abortErr);
            return;
        }
        let t = null;
        const onAbort = () => {
            if (t) clearTimeout(t);
            const abortErr = new Error('İstek iptal edildi');
            abortErr.name = 'AbortError';
            reject(abortErr);
        };
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
        t = setTimeout(() => {
            if (signal) signal.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
    });
}

function validateOverpassData(data) {
    const empty = { valid: false, roads: 0, buildings: 0, signals: 0, prioritySigns: 0, water: 0, busStops: 0 };
    if (!data || !Array.isArray(data.elements)) return empty;
    let roads = 0, buildings = 0, signals = 0, prioritySigns = 0, water = 0, busStops = 0;
    for (let i = 0; i < data.elements.length; i++) {
        const el = data.elements[i];
        if (!el || !el.tags) continue;
        const t = el.tags;
        if (el.type === 'way' && t.highway) roads++;
        if (t.building) buildings++;
        if (t.highway === 'traffic_signals') signals++;
        if (t.highway === 'stop' || t.highway === 'give_way') prioritySigns++;
        if (t.natural === 'water' || t.waterway) water++;
        if (t.highway === 'bus_stop') busStops++;
    }
    return {
        valid: roads > 0,
        roads,
        buildings,
        signals,
        prioritySigns,
        water,
        busStops
    };
}
window.validateOverpassData = validateOverpassData;

async function fetchOverpassWithMirrors(lat, lon, radiusKm, signal) {
    const cappedKm = Math.min(2.0, Math.max(0.25, Number(radiusKm) || 1.0));
    const radiusM = Math.round(cappedKm * 1000);
    const ql = `[out:json][timeout:20];(way["highway"](around:${radiusM},${lat},${lon});node["highway"~"^(traffic_signals|stop|give_way|crossing|bus_stop)$"](around:${radiusM},${lat},${lon});node["traffic_sign"](around:${radiusM},${lat},${lon});way["building"](around:${radiusM},${lat},${lon});way["building:part"](around:${radiusM},${lat},${lon});way["railway"~"^(rail|light_rail|subway|tram)$"](around:${radiusM},${lat},${lon});way["leisure"="playground"](around:${radiusM},${lat},${lon});node["leisure"="playground"](around:${radiusM},${lat},${lon});node["railway"="subway_entrance"](around:${radiusM},${lat},${lon});node["station"="subway"](around:${radiusM},${lat},${lon});way["natural"="water"](around:${radiusM},${lat},${lon});relation["natural"="water"](around:${radiusM},${lat},${lon});way["waterway"~"^(river|canal|stream)$"](around:${radiusM},${lat},${lon});way["landuse"~"^(reservoir|basin)$"](around:${radiusM},${lat},${lon}););out geom;`;
    const errors = [];
    const maxRounds = 5;
    const mirrorCount = Math.max(1, OVERPASS_MIRRORS.length);

    for (let round = 0; round < maxRounds; round++) {
        for (let m = 0; m < mirrorCount; m++) {
            if (signal && signal.aborted) {
                const abortErr = new Error('İstek iptal edildi');
                abortErr.name = 'AbortError';
                throw abortErr;
            }
            const mirror = OVERPASS_MIRRORS[(round + m) % mirrorCount];
            let host = mirror;
            try { host = new URL(mirror).hostname; } catch (e) {}
            try {
                const data = await safeFetchJson(mirror, {
                    method: 'POST',
                    cache: 'no-store',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                    body: `data=${encodeURIComponent(ql)}`,
                    signal
                }, 22000);
                if (data && Array.isArray(data.elements) && data.elements.length > 0) {
                    return {
                        center: { lat: Number(lat), lon: Number(lon), radiusKm: cappedKm },
                        elements: data.elements
                    };
                }
                errors.push(`${host}: Boş veri`);
            } catch (err) {
                if (signal && signal.aborted) {
                    const abortErr = new Error('İstek iptal edildi');
                    abortErr.name = 'AbortError';
                    throw abortErr;
                }
                const reason = err?.name === 'AbortError' ? 'Timeout' : (err?.message || 'Hata');
                errors.push(`${host}: ${reason}`);
            }
        }
        if (round < maxRounds - 1) {
            const delayMs = Math.min(2500, 1200 + round * 325);
            await abortableSleep(delayMs, signal);
        }
    }
    throw new Error('Harita yüklenemedi. Tekrar deneyin.');
}

async function loadLocalHamburgOsmFiltered(lat, lon, radiusKm) {
    const tLat = Number(lat);
    const tLon = Number(lon);
    const rKm = Math.max(0.4, Number(radiusKm) || 1.0);
    try {
        if (!window.__cachedHamburgOsm) {
            window.__cachedHamburgOsm = await safeFetchJson('./hamburg_osm.json', { cache: 'no-store' }, 30000);
        }
    } catch (e) {
        return null;
    }
    const raw = window.__cachedHamburgOsm;
    const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.elements) ? raw.elements : []);
    if (list.length === 0) return null;

    const filtered = [];
    let roadCount = 0;
    let nearestRoadDistKm = Infinity;
    const nonDrivable = new Set(['footway', 'cycleway', 'path', 'pedestrian', 'steps', 'track', 'bridleway', 'corridor', 'proposed', 'construction']);
    for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (!el) continue;
        let inRadius = false;
        if (Array.isArray(el.geometry) && el.geometry.length > 0) {
            const first = el.geometry[0];
            const mid = el.geometry[Math.floor(el.geometry.length / 2)];
            const last = el.geometry[el.geometry.length - 1];
            if (
                haversineKm(tLat, tLon, first.lat, first.lon) <= rKm ||
                haversineKm(tLat, tLon, mid.lat, mid.lon) <= rKm ||
                haversineKm(tLat, tLon, last.lat, last.lon) <= rKm
            ) {
                inRadius = true;
            }
        } else if (el.lat !== undefined && el.lon !== undefined) {
            inRadius = haversineKm(tLat, tLon, el.lat, el.lon) <= rKm;
        }
        if (inRadius) {
            filtered.push(el);
            if (el.tags && el.tags.highway) {
                roadCount++;
                if (!nonDrivable.has(el.tags.highway)) {
                    if (Array.isArray(el.geometry) && el.geometry.length > 0) {
                        for (let g = 0; g < el.geometry.length; g++) {
                            const pt = el.geometry[g];
                            if (!pt) continue;
                            const d = haversineKm(tLat, tLon, pt.lat, pt.lon);
                            if (d < nearestRoadDistKm) nearestRoadDistKm = d;
                        }
                    } else if (el.lat !== undefined && el.lon !== undefined) {
                        const d = haversineKm(tLat, tLon, el.lat, el.lon);
                        if (d < nearestRoadDistKm) nearestRoadDistKm = d;
                    }
                }
            }
        }
    }
    if (roadCount < 3 || nearestRoadDistKm > 0.25) return null;
    return {
        center: { lat: tLat, lon: tLon, radiusKm: rKm },
        elements: filtered
    };
}

function formatNominatimShortLabel(item) {
    if (!item) return '';
    const addr = item.address || {};
    const firstDisplay = String(item.display_name ?? '').split(',')[0].trim();
    const road = addr.road || addr.pedestrian || addr.footway || addr.residential || addr.suburb || firstDisplay || '';
    const num = addr.house_number ? ` ${addr.house_number}` : '';
    const district = addr.suburb || addr.city_district || addr.quarter || '';
    if (road) {
        const showDistrict = district && String(road).toLowerCase() !== String(district).toLowerCase();
        return `${road}${num}${showDistrict ? `, ${district}` : ''}`;
    }
    return String(item.display_name ?? '').split(',').slice(0, 2).join(',').trim();
}

function expandGermanAddressAbbrev(rawQuery) {
    return String(rawQuery ?? '')
        .trim()
        .replace(/str\.(?=\s|$|,)/gi, 'straße')
        .replace(/\bstr\.?\b/gi, 'straße');
}

async function geocodeAddressPhoton(expandedQuery) {
    const q = String(expandedQuery ?? '').toLowerCase().includes('hamburg')
        ? expandedQuery
        : `${expandedQuery} Hamburg`;
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=53.55&lon=10.00&limit=5`;
    const data = await safeFetchJson(url, { headers: { Accept: 'application/json' } }, 25000);
    const features = Array.isArray(data?.features) ? data.features : [];
    const mapped = [];
    for (let i = 0; i < features.length; i++) {
        const f = features[i];
        const coords = f?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const lon = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        if (lat < 53.38 || lat > 53.75 || lon < 9.70 || lon > 10.35) continue;
        const p = f.properties || {};
        const road = p.street || p.name || p.district || '';
        const num = p.housenumber || '';
        const suburb = p.district || p.suburb || p.city || 'Hamburg';
        const displayName = [road ? `${road}${num ? ` ${num}` : ''}` : '', suburb, 'Hamburg'].filter(Boolean).join(', ');
        mapped.push({
            _provider: 'Photon',
            lat: String(lat),
            lon: String(lon),
            display_name: displayName,
            address: {
                road: p.street || p.name || '',
                house_number: num,
                suburb: p.district || p.suburb || '',
                city: p.city || 'Hamburg'
            }
        });
    }
    return mapped.slice(0, 5);
}

async function geocodeAddressNominatim(rawQuery, opts = {}) {
    const expanded = expandGermanAddressAbbrev(rawQuery);
    if (!expanded) return [];

    const queryNominatim = async (text, bounded) => {
        const q = String(text).toLowerCase().includes('hamburg')
            ? text
            : `${text}, Hamburg, Germany`;
        const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&countrycodes=de&viewbox=9.70,53.75,10.35,53.38&bounded=${bounded ? 1 : 0}&q=${encodeURIComponent(q)}`;
        try {
            const fetchOpts = { cache: 'no-store', headers: { Accept: 'application/json' } };
            if (opts && opts.signal) fetchOpts.signal = opts.signal;
            const data = await safeFetchJson(url, fetchOpts, 8000);
            return Array.isArray(data)
                ? data.slice(0, 5).map(item => ({ ...item, _provider: 'Nominatim' }))
                : [];
        } catch (e) {
            return [];
        }
    };

    let results = await queryNominatim(expanded, true);
    if (results.length === 0) {
        results = await queryNominatim(expanded, false);
    }

    const streetOnly = expanded
        .replace(/\b\d+[a-zA-Z]?(?:\s*-\s*\d+[a-zA-Z]?)?\b/g, '')
        .replace(/[,\s]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (results.length === 0 && streetOnly && streetOnly !== expanded) {
        results = await queryNominatim(streetOnly, true);
        if (results.length === 0) {
            results = await queryNominatim(streetOnly, false);
        }
    }
    if (results.length > 0) return results;

    let photonRes = await geocodeAddressPhoton(expanded);
    if ((!photonRes || photonRes.length === 0) && streetOnly && streetOnly !== expanded) {
        photonRes = await geocodeAddressPhoton(streetOnly);
    }
    return photonRes || [];
}

function hideAddressSuggestions() {
    const box = document.getElementById('addressSuggestions');
    if (box) {
        box.style.display = 'none';
        box.innerHTML = '';
    }
}

function applyResolvedAddress(item, queryText) {
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    const label = item.label ? String(item.label) : (formatNominatimShortLabel(item) || queryText);
    selectedAddressCoords = { lat, lon, label, query: label };

    const addrEl = document.getElementById('addressInput');
    if (addrEl) addrEl.value = label;
    const latEl = document.getElementById('coord-lat');
    const lonEl = document.getElementById('coord-lon');
    if (latEl) latEl.value = lat.toFixed(6);
    if (lonEl) lonEl.value = lon.toFixed(6);
    const presetEl = document.getElementById('region-preset');
    if (presetEl) presetEl.value = 'custom_address';
    const rowEl = document.getElementById('addressInputRow');
    if (rowEl) rowEl.style.display = 'flex';
    syncAddressConfirmBtn();
    return selectedAddressCoords;
}

function isPlausibleStreetName(str) {
    const clean = String(str || '').trim();
    if (clean.length < 3) return false;
    const letters = clean.match(/[a-zA-ZäöüßÄÖÜğşıöçĞŞİÖÇ]/g);
    if (!letters || letters.length < 2) return false;
    if (/^(.)\1{2,}$/i.test(clean.replace(/\s+/g, ''))) return false;
    return true;
}

function resolveInAppAddress(rawText) {
    const raw = String(rawText || '').trim();
    if (!isPlausibleStreetName(raw)) return null;
    const rawNorm = normalizeStreetQuery(raw);
    const rawCore = extractStreetCore(raw);
    const rawCoreCompact = rawCore.replace(/\s+/g, '');
    if (selectedAddressCoords) {
        const selNorm = normalizeStreetQuery(selectedAddressCoords.query);
        const selCore = extractStreetCore(selectedAddressCoords.query);
        if (selNorm === rawNorm || (rawCore && selCore === rawCore)) {
            return selectedAddressCoords;
        }
    }
    const matches = findLocalAddressMatches(raw, 5);
    if (!matches.length) return null;
    const exact = matches.find(m => {
        const mCompact = m.norm.replace(/\s+/g, '');
        return m.norm === rawNorm || m.norm === rawCore || mCompact === rawCoreCompact;
    });
    if (exact) return exact;
    if (matches.length === 1) return matches[0];
    if (rawCore.length >= 4) {
        const top = matches[0];
        if (top.norm.startsWith(rawCore) || rawCore.startsWith(top.norm)) return top;
    }
    return null;
}

function syncAddressConfirmBtn() {
    const addrEl = document.getElementById('addressInput');
    const confirmBtn = document.getElementById('addressConfirmBtn');
    if (!confirmBtn) return;
    const valid = !!(addrEl && resolveInAppAddress(addrEl.value));
    confirmBtn.disabled = !valid;
}

window.getConfirmedCustomAddress = function getConfirmedCustomAddress() {
    const addrEl = document.getElementById('addressInput');
    if (!addrEl) return null;
    return resolveInAppAddress(addrEl.value);
};

function normalizeStreetQuery(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/ß/g, 'ss')
        .replace(/[äàáâã]/g, 'a')
        .replace(/[öòóôõ]/g, 'o')
        .replace(/[üùúû]/g, 'u')
        .replace(/ğ/g, 'g')
        .replace(/ş/g, 's')
        .replace(/ı/g, 'i')
        .replace(/ç/g, 'c')
        .replace(/[._/\-]+/g, ' ')
        .replace(/str(?=\s|$|\d)/g, 'strasse')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractStreetCore(str) {
    const beforeComma = String(str || '').split(',')[0];
    return normalizeStreetQuery(beforeComma)
        .replace(/\b\d{5}\b/g, ' ')
        .replace(/\s+\d+[a-z]?(?:\s+\d+[a-z]?)?$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function getLocalAddressCandidates() {
    const seen = new Map();
    const addCandidate = (label, lat, lon, priority = 1) => {
        const clean = String(label || '').trim();
        if (!clean || clean.length < 2) return;
        const nLat = Number(lat), nLon = Number(lon);
        if (!Number.isFinite(nLat) || !Number.isFinite(nLon)) return;
        const norm = normalizeStreetQuery(clean);
        if (!seen.has(norm)) {
            seen.set(norm, { label: clean, norm, lat: nLat, lon: nLon, priority });
        }
    };

    // 1. Mevcut yüklü haritadaki roadGraph caddeleri
    if (typeof roadGraph !== 'undefined' && roadGraph && typeof centerLat === 'number' && typeof centerLon === 'number') {
        roadGraph.forEach((node) => {
            if (!node || !Array.isArray(node.neighbors)) return;
            for (let i = 0; i < node.neighbors.length; i++) {
                const e = node.neighbors[i];
                if (e && e.name) {
                    const lat = centerLat - (node.z / 111320);
                    const lon = centerLon + (node.x / 66140);
                    addCandidate(e.name, lat, lon, 3);
                }
            }
        });
    }

    // 2. Sahnedeki POI / Landmark kayıtları
    if (Array.isArray(window.navLandmarks)) {
        window.navLandmarks.forEach((lm) => {
            if (lm && lm.label && typeof centerLat === 'number' && typeof centerLon === 'number') {
                const lat = centerLat - (lm.z / 111320);
                const lon = centerLon + (lm.x / 66140);
                addCandidate(lm.label, lat, lon, 2);
            }
        });
    }

    // 3. Bilinen Hamburg varış/cadde adayları
    if (typeof NAV_DEST_CANDIDATES !== 'undefined' && NAV_DEST_CANDIDATES) {
        Object.values(NAV_DEST_CANDIDATES).forEach((arr) => {
            if (!Array.isArray(arr)) return;
            arr.forEach((item) => {
                if (item && item.name) addCandidate(item.name, item.lat, item.lon, 2);
            });
        });
    }
    if (typeof PRESET_DESTINATIONS !== 'undefined' && PRESET_DESTINATIONS) {
        Object.values(PRESET_DESTINATIONS).forEach((arr) => {
            if (!Array.isArray(arr)) return;
            arr.forEach((item) => {
                if (item && item.name) addCandidate(item.name, item.lat, item.lon, 2);
            });
        });
    }

    // 4. Hazır bölge düğmeleri
    document.querySelectorAll('#region-btn-grid .region-grid-btn').forEach((btn) => {
        const coords = btn.getAttribute('data-coords') || '';
        if (!coords || coords === 'custom_address' || !coords.includes(',')) return;
        const [lat, lon] = coords.split(',').map(Number);
        const label = btn.textContent.replace(/^[^\w\p{L}]+/u, '').trim();
        addCandidate(label, lat, lon, 1);
    });

    return Array.from(seen.values());
}

function findLocalAddressMatches(queryText, limit = 5) {
    const qNorm = normalizeStreetQuery(queryText);
    const qCore = extractStreetCore(queryText) || qNorm;
    const qCompact = qNorm.replace(/\s+/g, '');
    const qCoreCompact = qCore.replace(/\s+/g, '');
    const qWords = qCore.split(' ').filter(w => w.length >= 4);
    const all = getLocalAddressCandidates();
    if (!qNorm) {
        return all.sort((a, b) => b.priority - a.priority).slice(0, limit);
    }
    const scored = [];
    for (let i = 0; i < all.length; i++) {
        const c = all[i];
        const cCompact = c.norm.replace(/\s+/g, '');
        let score = 0;
        if (c.norm === qNorm || c.norm === qCore || cCompact === qCompact || cCompact === qCoreCompact) {
            score = 100;
        } else if (c.norm.startsWith(qCore) || qCore.startsWith(c.norm) || cCompact.startsWith(qCoreCompact)) {
            score = 75;
        } else if (c.norm.includes(qCore) || cCompact.includes(qCoreCompact)) {
            score = 45;
        } else if (qWords.length > 0 && qWords[0].length >= 5 && c.norm.includes(qWords[0])) {
            score = 35;
        }
        if (score > 0) {
            scored.push({ item: c, score: score + c.priority });
        }
    }
    scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
    return scored.slice(0, limit).map(s => s.item);
}

function renderAddressSuggestions(results, queryText) {
    const box = document.getElementById('addressSuggestions');
    if (!box) return;
    box.innerHTML = '';
    if (!Array.isArray(results) || results.length === 0) {
        box.style.display = 'none';
        return;
    }
    results.slice(0, 5).forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'address-suggestion-btn';
        btn.textContent = item.label || formatNominatimShortLabel(item);
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            applyResolvedAddress(item, queryText);
            const errEl = document.getElementById('addressErrorMsg');
            if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
            hideAddressSuggestions();
            btn.blur();
        });
        box.appendChild(btn);
    });
    box.style.display = 'flex';
}

(function bindAddressInput() {
    const addrEl = document.getElementById('addressInput');
    const confirmBtn = document.getElementById('addressConfirmBtn');
    const errEl = document.getElementById('addressErrorMsg');
    if (!addrEl) return;

    function isSupermanPrepVisible() {
        const supBtn = document.getElementById('step2-superman-start-btn');
        return !!(supBtn && supBtn.style.display !== 'none');
    }

    function showAddressErr(msg) {
        if (isSupermanPrepVisible() && typeof window.setSupermanPrepState === 'function') {
            if (errEl) {
                errEl.style.display = 'none';
                errEl.textContent = '';
            }
            window.setSupermanPrepState('error', msg);
        } else if (errEl) {
            errEl.textContent = msg;
            errEl.style.display = 'block';
        }
        showWarning(msg);
    }

    function clearAddressErr() {
        if (errEl) {
            errEl.style.display = 'none';
            errEl.textContent = '';
        }
    }

    let nominatimTimer = null;
    let nominatimAbort = null;
    let nominatimSeq = 0;

    function cancelPendingNominatim() {
        if (nominatimTimer) {
            clearTimeout(nominatimTimer);
            nominatimTimer = null;
        }
        if (nominatimAbort) {
            try { nominatimAbort.abort(); } catch (_) {}
            nominatimAbort = null;
        }
    }

    function showMatchesForInput(allowRemoteFallback = false) {
        const raw = addrEl.value.trim();
        const matches = findLocalAddressMatches(raw, 5);
        if (matches.length > 0 || !allowRemoteFallback || raw.length < 3) {
            cancelPendingNominatim();
            renderAddressSuggestions(matches, raw);
            return;
        }

        renderAddressSuggestions([], raw);
        cancelPendingNominatim();
        const mySeq = ++nominatimSeq;
        nominatimTimer = setTimeout(async () => {
            nominatimTimer = null;
            if (mySeq !== nominatimSeq) return;
            const currentRaw = addrEl.value.trim();
            if (currentRaw.length < 3) return;
            nominatimAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const sig = nominatimAbort ? nominatimAbort.signal : undefined;
            try {
                const results = await geocodeAddressNominatim(currentRaw, { signal: sig });
                if (mySeq !== nominatimSeq || (sig && sig.aborted)) return;
                const mapped = (Array.isArray(results) ? results : [])
                    .map(r => {
                        const lat = Number(r.lat), lon = Number(r.lon);
                        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
                        const label = formatNominatimShortLabel(r) || r.display_name || currentRaw;
                        return { lat, lon, label, _provider: r._provider || 'Nominatim' };
                    })
                    .filter(Boolean)
                    .slice(0, 5);

                if (mapped.length === 0) {
                    renderAddressSuggestions([], currentRaw);
                    showAddressErr(_t('hud.addressNotFound'));
                    return;
                }
                clearAddressErr();
                if (mapped.length === 1) {
                    selectedAddressCoords = {
                        lat: mapped[0].lat,
                        lon: mapped[0].lon,
                        label: mapped[0].label,
                        query: currentRaw
                    };
                    syncAddressConfirmBtn();
                }
                renderAddressSuggestions(mapped, currentRaw);
            } catch (err) {
                if (mySeq !== nominatimSeq || (err && err.name === 'AbortError')) return;
                renderAddressSuggestions([], currentRaw);
                showAddressErr(_t('hud.addressNotFound'));
            }
        }, 350);
    }

    let approvedCustomAddress = null;
    const loadBtn = document.getElementById('addressLoadBtn');
    const modalStatusEl = document.getElementById('custom-location-status');

    function setModalStatus(kind, msg) {
        if (!modalStatusEl) return;
        if (!msg) {
            modalStatusEl.style.display = 'none';
            modalStatusEl.textContent = '';
            modalStatusEl.className = 'custom-loc-status';
            return;
        }
        modalStatusEl.textContent = msg;
        modalStatusEl.className = 'custom-loc-status' + (kind === 'ready' ? ' is-ready' : (kind === 'error' ? ' is-error' : ''));
        modalStatusEl.style.display = 'block';
    }

    window.resetCustomLocationModalState = function resetCustomLocationModalState() {
        cancelPendingNominatim();
        selectedAddressCoords = null;
        approvedCustomAddress = null;
        addrEl.value = '';
        if (confirmBtn) confirmBtn.disabled = true;
        if (loadBtn) {
            loadBtn.disabled = true;
            loadBtn.textContent = _t('custom.load');
        }
        const supStartBtn = document.getElementById('custom-loc-superman-start-btn');
        if (supStartBtn) supStartBtn.style.display = 'none';
        setModalStatus('', '');
        clearAddressErr();
        hideAddressSuggestions();
    };

    async function confirmAddressOnly() {
        const raw = addrEl.value.trim();
        if (isRegionLoading) return;
        let resolved = resolveInAppAddress(raw);
        if (!resolved && isPlausibleStreetName(raw)) {
            cancelPendingNominatim();
            setModalStatus('', _t('hud.addressVerifying'));
            try {
                const remote = await geocodeAddressNominatim(raw);
                if (Array.isArray(remote) && remote.length > 0) {
                    const first = remote[0];
                    const lat = Number(first.lat), lon = Number(first.lon);
                    if (Number.isFinite(lat) && Number.isFinite(lon)) {
                        resolved = {
                            lat,
                            lon,
                            label: formatNominatimShortLabel(first) || first.display_name || raw
                        };
                    }
                }
            } catch (_) {}
        }
        if (!resolved) {
            approvedCustomAddress = null;
            if (confirmBtn) confirmBtn.disabled = true;
            if (loadBtn) loadBtn.disabled = true;
            showMatchesForInput(false);
            const msg = _t('hud.addressNotFound');
            setModalStatus('error', `⚠️ ${msg}`);
            showAddressErr(msg);
            return;
        }
        const applied = applyResolvedAddress(resolved, resolved.label || raw);
        approvedCustomAddress = { lat: applied.lat, lon: applied.lon, label: applied.label };
        clearAddressErr();
        hideAddressSuggestions();
        if (loadBtn) {
            loadBtn.disabled = false;
            loadBtn.textContent = _t('custom.load');
        }
        setModalStatus('ready', _t('custom.confirmed', { label: applied.label }));
    }

    async function loadConfirmedAddress() {
        if (!approvedCustomAddress || isRegionLoading) return;
        const radModal = document.getElementById('custom-loc-radius');
        const radMain = document.getElementById('region-radius');
        const radVal = (radModal && radModal.value) || (radMain && radMain.value) || '1.0';
        if (radMain) radMain.value = radVal;

        const presetEl = document.getElementById('region-preset');
        if (presetEl) presetEl.value = 'custom_address';

        const displayLabel = approvedCustomAddress.label;
        const targetKey = `custom:${displayLabel}:${approvedCustomAddress.lat.toFixed(5)},${approvedCustomAddress.lon.toFixed(5)}:${radVal}`;
        const lobbyMode = (typeof window.getLobbyMode === 'function')
            ? window.getLobbyMode()
            : (isSupermanPrepVisible() ? 'practice_superman' : 'practice_drive');
        const supMode = lobbyMode === 'practice_superman';
        const modalSupStartBtn = document.getElementById('custom-loc-superman-start-btn');

        const hasLoadedMapAlready = !!(
            window._hasLoadedWorldMap ||
            window._loadedRegionKey ||
            window._loadedRegionMeta
        );
        if (hasLoadedMapAlready) {
            let savedPending = false;
            try {
                sessionStorage.setItem('hamburgSim_pendingCustomLoc', JSON.stringify({
                    lat: Number(approvedCustomAddress.lat),
                    lon: Number(approvedCustomAddress.lon),
                    name: displayLabel,
                    radius: String(radVal),
                    mode: supMode ? 'superman' : 'drive'
                }));
                savedPending = true;
            } catch (e) {}
            if (savedPending) {
                if (typeof showLoading === 'function') {
                    showLoading(_t('hud.loadingNewLocation', { label: displayLabel }));
                }
                window.location.reload();
                return;
            }
        }

        if (modalSupStartBtn) modalSupStartBtn.style.display = 'none';
        if (loadBtn) {
            loadBtn.disabled = true;
            loadBtn.textContent = _t('custom.loading');
        }
        setModalStatus('', _t('custom.loadingRegion', { label: displayLabel, rad: radVal }));
        if (supMode && typeof window.setSupermanPrepState === 'function') {
            window.setSupermanPrepState('loading', '', 'menu.supStatusLoadingAddr', { label: displayLabel, rad: radVal });
        }

        const ok = await loadRegionFromServer({
            keepMenuOpen: true,
            targetRegionKey: targetKey,
            resolvedAddress: approvedCustomAddress
        });

        if (loadBtn) {
            loadBtn.textContent = _t('custom.load');
            loadBtn.disabled = false;
        }
        if (ok) {
            window._loadedCustomLabel = displayLabel;
            setModalStatus('ready', _t('custom.loaded', { label: displayLabel, rad: radVal }));
            if (supMode) {
                if (modalSupStartBtn) {
                    modalSupStartBtn.style.display = 'block';
                    modalSupStartBtn.disabled = false;
                }
                if (typeof window.updateLobbyFlowUI === 'function') window.updateLobbyFlowUI();
            } else {
                if (typeof window.closeCustomLocationModal === 'function') {
                    window.closeCustomLocationModal();
                }
                if (typeof window.closeGameMenu === 'function') {
                    window.closeGameMenu();
                }
                if (typeof window.updateLobbyFlowUI === 'function') window.updateLobbyFlowUI();
            }
        } else {
            if (modalSupStartBtn) modalSupStartBtn.style.display = 'none';
            setModalStatus('error', _t('custom.loadFailed', { label: displayLabel }));
        }
    }

    addrEl.addEventListener('focus', () => {
        syncAddressConfirmBtn();
        showMatchesForInput(false);
    });
    addrEl.addEventListener('input', () => {
        const rawNorm = normalizeStreetQuery(addrEl.value);
        const rawCore = extractStreetCore(addrEl.value);
        if (selectedAddressCoords) {
            const selNorm = normalizeStreetQuery(selectedAddressCoords.query);
            const selCore = extractStreetCore(selectedAddressCoords.query);
            if (selNorm !== rawNorm && (!rawCore || selCore !== rawCore)) {
                selectedAddressCoords = null;
            }
        }
        approvedCustomAddress = null;
        const modalSupStartBtn = document.getElementById('custom-loc-superman-start-btn');
        if (modalSupStartBtn) modalSupStartBtn.style.display = 'none';
        if (loadBtn) {
            loadBtn.disabled = true;
            loadBtn.textContent = _t('custom.load');
        }
        setModalStatus('', '');
        syncAddressConfirmBtn();
        clearAddressErr();
        showMatchesForInput(true);
    });
    addrEl.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            hideAddressSuggestions();
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            confirmAddressOnly();
        }
    });
    if (confirmBtn) {
        confirmBtn.addEventListener('click', () => {
            confirmAddressOnly();
            confirmBtn.blur();
        });
    }
    if (loadBtn) {
        loadBtn.addEventListener('click', () => {
            loadConfirmedAddress();
            loadBtn.blur();
        });
    }
    document.addEventListener('pointerdown', (e) => {
        const row = document.getElementById('addressInputRow');
        const box = document.getElementById('addressSuggestions');
        if (!box || box.style.display === 'none') return;
        if ((row && row.contains(e.target)) || box.contains(e.target)) return;
        hideAddressSuggestions();
    });
})();

const PRESET_REGION_FILES = {
    '53.589691,10.103539': 'tuv_wandsbek',
    '53.569763,10.058344': 'wandsbek_edeka',
    '53.54426680281585,10.14835330432247': 'selgros',
    '53.573205,9.938789': 'altona',
    '53.489086,10.202316': 'bergedorf_tuv',
    '53.53964711896709,10.103325819438158': 'billstedt',
    '53.545507,10.038933': 'hamburg_mitte',
    '53.5413,9.9921': 'hafencity',
    '53.5915,9.9885': 'eppendorf',
    '53.5535,9.9635': 'st_pauli'
};

function findNearestPresetRegion(lat, lon, maxDistKm = 1.4) {
    const nLat = Number(lat), nLon = Number(lon);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLon)) return null;
    let best = null;
    for (const [coords, key] of Object.entries(PRESET_REGION_FILES)) {
        const [pLat, pLon] = coords.split(',').map(Number);
        const distKm = haversineKm(nLat, nLon, pLat, pLon);
        if (distKm <= maxDistKm && (!best || distKm < best.distKm)) {
            best = { key, distKm, lat: pLat, lon: pLon };
        }
    }
    return best;
}
function findPresetRegionKey(presetVal, lat, lon) {
    if (presetVal && PRESET_REGION_FILES[presetVal]) return PRESET_REGION_FILES[presetVal];
    const nLat = Number(lat), nLon = Number(lon);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLon)) return null;
    for (const [coords, key] of Object.entries(PRESET_REGION_FILES)) {
        const [pLat, pLon] = coords.split(',').map(Number);
        if (Math.abs(pLat - nLat) < 0.0004 && Math.abs(pLon - nLon) < 0.0004) return key;
    }
    return null;
}

function filterOsmElementsByRadius(list, lat, lon, radiusKm) {
    const tLat = Number(lat), tLon = Number(lon), rKm = Number(radiusKm) || 1.0;
    const out = [];
    for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (!el) continue;
        let inRadius = false;
        if (Array.isArray(el.geometry) && el.geometry.length > 0) {
            const first = el.geometry[0];
            const mid = el.geometry[Math.floor(el.geometry.length / 2)];
            const last = el.geometry[el.geometry.length - 1];
            if (
                haversineKm(tLat, tLon, first.lat, first.lon) <= rKm ||
                haversineKm(tLat, tLon, mid.lat, mid.lon) <= rKm ||
                haversineKm(tLat, tLon, last.lat, last.lon) <= rKm
            ) {
                inRadius = true;
            }
        } else if (el.lat !== undefined && el.lon !== undefined) {
            inRadius = haversineKm(tLat, tLon, el.lat, el.lon) <= rKm;
        }
        if (inRadius) out.push(el);
    }
    return out;
}

function filterOsmElementsByCorridor(list, startLat, startLon, destLat, destLon, halfWidthKm = 0.28) {
    const sLat = Number(startLat), sLon = Number(startLon);
    const dLat = Number(destLat), dLon = Number(destLon);
    const cosLat = Math.cos(sLat * Math.PI / 180);
    const bx = (dLon - sLon) * 111.32 * cosLat;
    const by = (dLat - sLat) * 111.32;
    const len2 = bx * bx + by * by;
    const hw = Number(halfWidthKm) || 0.28;
    const ptInCorridor = (lat, lon) => {
        if (haversineKm(sLat, sLon, lat, lon) <= 0.45) return true;
        if (haversineKm(dLat, dLon, lat, lon) <= 0.45) return true;
        if (len2 < 1e-9) return false;
        const px = (lon - sLon) * 111.32 * cosLat;
        const py = (lat - sLat) * 111.32;
        const t = Math.max(0, Math.min(1, (px * bx + py * by) / len2));
        return Math.hypot(px - t * bx, py - t * by) <= hw;
    };
    const out = [];
    for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (!el) continue;
        let hit = false;
        if (Array.isArray(el.geometry) && el.geometry.length > 0) {
            const first = el.geometry[0];
            const mid = el.geometry[Math.floor(el.geometry.length / 2)];
            const last = el.geometry[el.geometry.length - 1];
            if (ptInCorridor(first.lat, first.lon) || ptInCorridor(mid.lat, mid.lon) || ptInCorridor(last.lat, last.lon)) {
                hit = true;
            }
        } else if (el.lat !== undefined && el.lon !== undefined) {
            hit = ptInCorridor(el.lat, el.lon);
        }
        if (hit) out.push(el);
    }
    return out;
}

function syncRegionPresetDropdown(lat, lon, radiusKm) {
    const sel = document.getElementById('region-preset');
    const rowEl = document.getElementById('addressInputRow');
    if (sel) {
        let matched = false;
        for (const opt of sel.options) {
            if (opt.value === 'custom_address' || opt.value === 'custom') continue;
            const [oLat, oLon] = opt.value.split(',').map(s => Number(s.trim()));
            if (Math.abs(oLat - lat) < 0.0005 && Math.abs(oLon - lon) < 0.0005) { sel.value = opt.value; matched = true; break; }
        }
        if (!matched) {
            sel.value = 'custom_address';
        } else {
            hideAddressSuggestions();
        }
    }
    const rs = document.getElementById('region-radius');
    if (rs) {
        const validRadii = ['0.5', '1.0', '1.5', '2.0'];
        let savedRad = null;
        try { savedRad = sessionStorage.getItem('hamburgSim_activeRadius'); } catch (e) {}
        if (savedRad && validRadii.includes(savedRad)) {
            rs.value = savedRad;
        } else if (radiusKm && validRadii.includes(Number(radiusKm).toFixed(1))) {
            rs.value = Number(radiusKm).toFixed(1);
        } else if (!validRadii.includes(rs.value)) {
            rs.value = '1.0';
        }
    }
}

const PRESET_DESTINATIONS = {
    tuv_wandsbek: [
        { id: 'tuv_wandsbek_0', name: 'Wandsbeker Marktstraße', lat: 53.57394, lon: 10.07295, distM: 2680 },
        { id: 'tuv_wandsbek_1', name: 'Bramfelder Chaussee', lat: 53.60061, lon: 10.06832, distM: 2630 },
        { id: 'tuv_wandsbek_2', name: 'Straßburger Straße', lat: 53.58249, lon: 10.06861, distM: 2440 },
        { id: 'tuv_wandsbek_3', name: 'Jenfelder Allee', lat: 53.57169, lon: 10.12509, distM: 2460 },
        { id: 'tuv_wandsbek_4', name: 'Bargteheider Straße', lat: 53.59858, lon: 10.14206, distM: 2730 }
    ],
    wandsbek_edeka: [
        { id: 'wandsbek_edeka_0', name: 'Bürgerweide', lat: 53.55662, lon: 10.02854, distM: 2450 },
        { id: 'wandsbek_edeka_1', name: 'Mundsburger Damm', lat: 53.56671, lon: 10.02150, distM: 2460 },
        { id: 'wandsbek_edeka_2', name: 'Bramfelder Chaussee', lat: 53.59335, lon: 10.05878, distM: 2630 },
        { id: 'wandsbek_edeka_3', name: 'Rennbahnstraße', lat: 53.55421, lon: 10.08448, distM: 2450 },
        { id: 'wandsbek_edeka_4', name: 'Ahrensburger Straße', lat: 53.57855, lon: 10.09368, distM: 2530 }
    ],
    selgros: [
        { id: 'selgros_0', name: 'Billstedter Hauptstraße', lat: 53.53340, lon: 10.11523, distM: 2500 },
        { id: 'selgros_1', name: 'Schiffbeker Weg', lat: 53.55472, lon: 10.11346, distM: 2580 },
        { id: 'selgros_2', name: 'Möllner Landstraße', lat: 53.53834, lon: 10.11159, distM: 2520 },
        { id: 'selgros_3', name: 'Glinder Straße', lat: 53.54524, lon: 10.11557, distM: 2170 },
        { id: 'selgros_4', name: 'Bergedorfer Straße', lat: 53.52239, lon: 10.14637, distM: 2440 }
    ],
    altona: [
        { id: 'altona_0', name: 'Hoheluftchaussee', lat: 53.58079, lon: 9.97338, distM: 2440 },
        { id: 'altona_1', name: 'Stresemannstraße', lat: 53.55804, lon: 9.96372, distM: 2360 },
        { id: 'altona_2', name: 'Kieler Straße', lat: 53.59389, lon: 9.92645, distM: 2440 },
        { id: 'altona_3', name: 'Grindelallee', lat: 53.57157, lon: 9.97837, distM: 2620 },
        { id: 'altona_4', name: 'Bahrenfelder Marktplatz', lat: 53.56493, lon: 9.90114, distM: 2650 }
    ],
    bergedorf_tuv: [
        { id: 'bergedorf_tuv_0', name: 'Bergedorfer Straße', lat: 53.50719, lon: 10.18137, distM: 2450 },
        { id: 'bergedorf_tuv_1', name: 'Wentorfer Straße', lat: 53.48851, lon: 10.23530, distM: 2180 },
        { id: 'bergedorf_tuv_2', name: 'Holtenklinker Straße', lat: 53.47842, lon: 10.23652, distM: 2550 },
        { id: 'bergedorf_tuv_3', name: 'Reinbeker Redder', lat: 53.51209, lon: 10.19719, distM: 2580 },
        { id: 'bergedorf_tuv_4', name: 'Nettelnburger Landweg', lat: 53.47322, lon: 10.17639, distM: 2460 }
    ],
    billstedt: [
        { id: 'billstedt_0', name: 'Rennbahnstraße', lat: 53.55959, lon: 10.08101, distM: 2670 },
        { id: 'billstedt_1', name: 'Eiffestraße', lat: 53.55016, lon: 10.06664, distM: 2690 },
        { id: 'billstedt_2', name: 'Horner Landstraße', lat: 53.55186, lon: 10.07357, distM: 2390 },
        { id: 'billstedt_3', name: 'Glinder Straße', lat: 53.54656, lon: 10.14018, distM: 2560 },
        { id: 'billstedt_4', name: 'Bergedorfer Straße', lat: 53.52734, lon: 10.13369, distM: 2430 }
    ],
    hamburg_mitte: [
        { id: 'hamburg_mitte_0', name: 'An der Alster', lat: 53.56228, lon: 10.01504, distM: 2450 },
        { id: 'hamburg_mitte_1', name: 'Willy-Brandt-Straße', lat: 53.54748, lon: 10.00220, distM: 2440 },
        { id: 'hamburg_mitte_2', name: 'Wandsbeker Chaussee', lat: 53.56723, lon: 10.04456, distM: 2450 },
        { id: 'hamburg_mitte_3', name: 'Sievekingsallee', lat: 53.55952, lon: 10.06722, distM: 2440 },
        { id: 'hamburg_mitte_4', name: 'Kennedybrücke', lat: 53.55714, lon: 10.00202, distM: 2760 }
    ]
};

function applyRegionPreset(val) {
    const rowEl = document.getElementById('addressInputRow');
    const addrEl = document.getElementById('addressInput');
    const radEl = document.getElementById('region-radius');
    if (radEl && !['0.5', '1.0', '1.5', '2.0', '2.5', '3.0'].includes(radEl.value)) radEl.value = '1.0';
    if (val === 'custom_address') {
        syncAddressConfirmBtn();
        if (typeof window.populateNavStreets === 'function') window.populateNavStreets();
        return;
    }
    if (val === 'custom') return;
    selectedAddressCoords = null;
    window._loadedCustomLabel = '';
    if (addrEl) addrEl.value = '';
    syncAddressConfirmBtn();
    hideAddressSuggestions();
    const [lat, lon] = val.split(',').map(s => s.trim());
    document.getElementById('coord-lat').value = lat;
    document.getElementById('coord-lon').value = lon;
    if (typeof window.populateNavStreets === 'function') window.populateNavStreets();
}

document.getElementById('coord-lat').addEventListener('paste', (e) => {
    const text = (e.clipboardData || window.clipboardData).getData('text').trim();
    if (text.includes(',')) {
        e.preventDefault();
        const parts = text.split(',').map(s => s.trim());
        if (parts.length >= 2) {
            document.getElementById('coord-lat').value = parts[0];
            document.getElementById('coord-lon').value = parts[1];
            document.getElementById('region-preset').value = 'custom';
        }
    }
});

function snapInitialSpawnToCoords(targetLat, targetLon) {
    if (typeof roadGraph === 'undefined' || !roadGraph || roadGraph.size === 0) return false;
    const tLat = Number(targetLat), tLon = Number(targetLon);
    if (!Number.isFinite(tLat) || !Number.isFinite(tLon)) return false;
    const tx = (tLon - centerLon) * 66140;
    const tz = -(tLat - centerLat) * 111320;
    let best = null;
    let bestScore = Infinity;
    roadGraph.forEach((fn) => {
        if (!fn || !Array.isArray(fn.neighbors)) return;
        for (let i = 0; i < fn.neighbors.length; i++) {
            const edge = fn.neighbors[i];
            if (!edge) continue;
            const tn = roadGraph.get(edge.to);
            if (!tn) continue;
            const dx = tn.x - fn.x;
            const dz = tn.z - fn.z;
            const len2 = dx * dx + dz * dz;
            if (len2 < 1) continue;
            const t = Math.max(0, Math.min(0.85, ((tx - fn.x) * dx + (tz - fn.z) * dz) / len2));
            const px = fn.x + dx * t;
            const pz = fn.z + dz * t;
            const dist = Math.hypot(px - tx, pz - tz);
            const hwPenalty = edge.highway === 'service' ? 35 : 0;
            const score = dist + hwPenalty;
            if (score < bestScore) {
                bestScore = score;
                best = { fromId: fn.id, toId: tn.id, edge, edgeDist: t * (edge.len || Math.sqrt(len2)) };
            }
        }
    });
    if (!best) return false;
    initialSpawn = best;
    return true;
}

async function loadRegionFromServer(opts = {}) {
    const keepMenuOpen = !!(opts && opts.keepMenuOpen);
    try { localStorage.removeItem('hamburgSim_activeScenario'); } catch (e) {}
    if (window.ExamArena && window.ExamArena.active) {
        window.ExamArena.stop();
    }
    const myGen = ++activeMapLoadGen;
    window.__activeMapLoadGen = myGen;
    if (activeMapLoadAbort) {
        try { activeMapLoadAbort.abort(); } catch (e) {}
    }
    activeMapLoadAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const mySignal = activeMapLoadAbort ? activeMapLoadAbort.signal : undefined;
    isRegionLoading = true;
    speed = 0; targetSpeed = 0;
    window._loadedRegionKey = null;
    window._loadedRegionMeta = null;
    window._loadedCustomLabel = '';
    window.preferredSpawnCoords = null;
    initialSpawn = null;
    currentFromId = null;
    currentToId = null;
    currentEdge = null;
    activeTurnAnim = null;
    setTurnIntent('straight');
    if (streetHudEl) streetHudEl.innerText = _t('hud.mapLoading');
    if (window.SupermanMode && window.SupermanMode.active && typeof window.exitSupermanMode === 'function') {
        window.exitSupermanMode();
    }
    const btn = document.getElementById('btn-load-region');
    if (btn) { btn.disabled = true; btn.innerText = '⏳...'; }
    const infoEl = document.getElementById('info-text');

    try {
        const presetEl = document.getElementById('region-preset');
        const presetVal = presetEl ? presetEl.value : '';
        const isCustomAddrMode = presetVal === 'custom_address';
        const addrEl = document.getElementById('addressInput');
        const rawAddress = addrEl ? addrEl.value.trim() : '';
        const addrQuery = (isCustomAddrMode && rawAddress) ? rawAddress : '';
        let radiusKm = document.getElementById('region-radius')?.value || '1.0';
        let customAddressLabel = '';

        if (isCustomAddrMode || (opts && opts.resolvedAddress)) {
            const resolvedCustom = (opts && opts.resolvedAddress) || resolveInAppAddress(addrQuery);
            if (!resolvedCustom || !Number.isFinite(Number(resolvedCustom.lat)) || !Number.isFinite(Number(resolvedCustom.lon))) {
                const errMsg = _t('hud.invalidCustomLocation');
                showWarning(errMsg);
                if (infoEl) infoEl.innerText = errMsg;
                if (keepMenuOpen && typeof window.setSupermanPrepState === 'function') {
                    window.setSupermanPrepState('error', errMsg);
                }
                return;
            }
            const applied = applyResolvedAddress(resolvedCustom, resolvedCustom.label || addrQuery);
            customAddressLabel = applied.label;
            try {
                sessionStorage.setItem('hamburg_sim_custom_address', JSON.stringify({
                    lat: applied.lat,
                    lon: applied.lon,
                    label: customAddressLabel
                }));
            } catch (e) {}
        } else {
            try { sessionStorage.removeItem('hamburg_sim_custom_address'); } catch (e) {}
        }

        const errBanner = document.getElementById('region-error-msg');
        if (errBanner) { errBanner.style.display = 'none'; errBanner.innerText = ''; }

        const lat = String(document.getElementById('coord-lat')?.value ?? '').trim();
        const lon = String(document.getElementById('coord-lon')?.value ?? '').trim();
        if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) {
            const msg = _t('hud.validCoordsMissing');
            if (errBanner) { errBanner.style.display = 'block'; errBanner.innerText = msg; }
            showWarning(msg);
            return;
        }
        const statusText = customAddressLabel
            ? _t('custom.loadingRegion', { label: customAddressLabel, rad: radiusKm })
            : _t('hud.preparingRegion', { lat, lon, r: radiusKm });
        if (infoEl) infoEl.innerText = statusText;
        if (!keepMenuOpen) {
            showLoading(statusText);
        }

        const regionPresetEl = document.getElementById('region-preset');
        const regionPresetVal = regionPresetEl ? regionPresetEl.value : '';
        const isPresetMode = !isCustomAddrMode && !addrQuery && regionPresetVal !== 'custom_address';
        const presetKey = isPresetMode ? findPresetRegionKey(regionPresetVal, lat, lon) : null;

        let mapData = null;
        let dataSourceLabel = '';
        if (presetKey) {
            try { sessionStorage.removeItem('hamburg_sim_custom_address'); } catch (e) {}
            const regionPath = `./data/regions/${presetKey}.json`;
            try {
                mapData = await safeFetchJson(regionPath, { cache: 'no-store', signal: mySignal }, 20000);
            } catch (fileErr) {
                if (myGen !== activeMapLoadGen) return;
                throw new Error(_t('hud.regionFileMissing', { path: regionPath }));
            }
            if (myGen !== activeMapLoadGen) return;
            if (keepMenuOpen) {
                dataSourceLabel = _t('hud.dataSourceLocalRegion', { key: presetKey });
            } else {
                const carSel = document.getElementById('car-model-select');
                try {
                    sessionStorage.setItem('hamburgSim_skipLobby', '1');
                    sessionStorage.setItem('hamburgSim_activeRegionKey', presetKey);
                    sessionStorage.setItem('hamburgSim_activeRadius', String(radiusKm));
                    if (carSel && carSel.value) localStorage.setItem('hamburg_sim_car_model', carSel.value);
                } catch (e) {}
                showLoading(_t('hud.loadingPresetReady', { key: presetKey }));
                setTimeout(() => location.reload(), 120);
                return;
            }
        } else {
            try { sessionStorage.removeItem('hamburgSim_activeRegionKey'); } catch (e) {}
            const nearPreset = (Number(radiusKm) <= 1.0) ? findNearestPresetRegion(lat, lon, 0.6) : null;
            if (nearPreset) {
                const regionPath = `./data/regions/${nearPreset.key}.json`;
                try {
                    const localData = await safeFetchJson(regionPath, { cache: 'no-store', signal: mySignal }, 20000);
                    if (myGen !== activeMapLoadGen) return;
                    if (localData) {
                        mapData = localData;
                        dataSourceLabel = _t('hud.dataSourceLocalRegion', { key: nearPreset.key });
                    }
                } catch (e) {
                    if (myGen !== activeMapLoadGen) return;
                    mapData = null;
                }
            }
            if (!mapData) {
                mapData = await loadLocalHamburgOsmFiltered(lat, lon, radiusKm);
                if (myGen !== activeMapLoadGen) return;
                if (mapData) dataSourceLabel = _t('hud.dataSourceLocalMap');
            }
            if (!mapData) {
                const overRadius = Math.min(2.0, Math.max(0.25, Number(radiusKm) || 1.0));
                radiusKm = String(overRadius);
                const overpassMsg = _t('hud.downloadingOverpass', { r: overRadius });
                if (infoEl) infoEl.innerText = overpassMsg;
                if (!keepMenuOpen) showLoading(overpassMsg);
                if (keepMenuOpen) {
                    const modalStatusEl = document.getElementById('custom-location-status');
                    if (modalStatusEl && modalStatusEl.style.display !== 'none') {
                        modalStatusEl.textContent = overpassMsg;
                    }
                    if (typeof window.setSupermanPrepState === 'function') {
                        window.setSupermanPrepState('loading', overpassMsg);
                    }
                }
                mapData = await fetchOverpassWithMirrors(lat, lon, overRadius, mySignal);
                if (myGen !== activeMapLoadGen) return;
                const ovCheck = validateOverpassData(mapData);
                if (!ovCheck.valid) {
                    hideLoading();
                    const invalidMsg = _t('hud.overpassInvalidData');
                    const errBanner = document.getElementById('region-error-msg');
                    if (errBanner) { errBanner.style.display = 'block'; errBanner.innerText = invalidMsg; }
                    if (keepMenuOpen && typeof window.setSupermanPrepState === 'function') {
                        window.setSupermanPrepState('error', invalidMsg);
                    }
                    if (infoEl) infoEl.innerText = invalidMsg;
                    showWarning(invalidMsg);
                    return false;
                }
                console.log('[Overpass Check]', {
                    roads: ovCheck.roads,
                    buildings: ovCheck.buildings,
                    signals: ovCheck.signals,
                    prioritySigns: ovCheck.prioritySigns,
                    water: ovCheck.water,
                    busStops: ovCheck.busStops
                });
                if (ovCheck.buildings === 0 || ovCheck.signals === 0) {
                    console.warn('[Overpass Check] Eksik katman olabilir:', {
                        buildings: ovCheck.buildings,
                        signals: ovCheck.signals
                    });
                }
                dataSourceLabel = _t('hud.dataSourceOverpass');
            }
        }

        if (myGen !== activeMapLoadGen) return;
        if (window.ExamArena && window.ExamArena.active) {
            window.ExamArena.stop();
        }
        const elementsList = Array.isArray(mapData) ? mapData : (Array.isArray(mapData?.elements) ? mapData.elements : []);
        if (elementsList.length === 0) {
            throw new Error(_t('hud.noRoadData'));
        }
        if (typeof renderMap === 'function') {
            if (mapData && !Array.isArray(mapData) && mapData.center && Number.isFinite(Number(mapData.center.lat)) && Number.isFinite(Number(mapData.center.lon))) {
                centerLat = Number(mapData.center.lat);
                centerLon = Number(mapData.center.lon);
            } else {
                centerLat = Number(lat);
                centerLon = Number(lon);
            }
            if (customAddressLabel) {
                window.preferredSpawnCoords = {
                    lat: Number(lat),
                    lon: Number(lon),
                    isCustomAddress: true,
                    label: customAddressLabel
                };
            } else {
                window.preferredSpawnCoords = null;
            }
            window.__activeRegionPayload = (mapData && !Array.isArray(mapData)) ? mapData : null;
            renderMap(mapData);
            if (myGen !== activeMapLoadGen) return false;
            if (customAddressLabel || !initialSpawn || !initialSpawn.edge) {
                snapInitialSpawnToCoords(Number(lat), Number(lon));
            }
            if (typeof resetCar === 'function') {
                resetCar();
            } else if (typeof initialSpawn !== 'undefined' && initialSpawn && initialSpawn.edge && typeof updateRoadHUD === 'function') {
                updateRoadHUD(initialSpawn.edge);
            }
            if (typeof fetchHamburgSigns === 'function') fetchHamburgSigns().catch(() => {});
            if (typeof fetchHamburgLights === 'function') fetchHamburgLights().catch(() => {});
            if (typeof fetchHamburgTrees === 'function') fetchHamburgTrees().catch(() => {});
            if (typeof fetchHamburgPois === 'function') fetchHamburgPois().catch(() => {});
        }
        hideLoading();
        if (!keepMenuOpen) {
            closeGameMenu();
        }
        window._hasLoadedWorldMap = true;
        window._loadedRegionKey = (opts && opts.targetRegionKey) ? opts.targetRegionKey : `${lat},${lon},${radiusKm}`;
        window._loadedRegionMeta = { lat: Number(lat), lon: Number(lon), radiusKm: String(radiusKm), custom: !!customAddressLabel };
        window._loadedCustomLabel = customAddressLabel || '';
        if (typeof window.updateLobbyFlowUI === 'function') window.updateLobbyFlowUI();
        if (keepMenuOpen && typeof window.setSupermanPrepState === 'function') {
            window.setSupermanPrepState('ready', '', 'menu.supStatusReady', {
                label: customAddressLabel || _t('menu.selectedRegion'),
                rad: radiusKm
            });
        }
        if (window._autoEnterSupermanAfterLoad) {
            window._autoEnterSupermanAfterLoad = false;
            if (typeof window.enterSupermanMode === 'function') {
                window.enterSupermanMode({ startGrounded: true });
            }
        }
        const srcTag = dataSourceLabel ? ` [${dataSourceLabel}]` : '';
        const doneMsg = customAddressLabel
            ? `${_t('hud.mapLoaded', { label: customAddressLabel })}${srcTag}`
            : `${_t('hud.mapLoadedDefault')}${srcTag}`;
        if (infoEl) infoEl.innerText = doneMsg;
        showWarning(doneMsg);
        if (typeof window.showStartLocationToast === 'function') {
            window.showStartLocationToast(customAddressLabel || '');
        }
        return true;
    } catch (err) {
        if (myGen !== activeMapLoadGen) return false;
        hideLoading();
        if (err?.name === 'AbortError' && mySignal && mySignal.aborted) return false;
        const fallbackMsg = _t('hud.mapLoadError');
        const errBanner = document.getElementById('region-error-msg');
        if (errBanner) { errBanner.style.display = 'block'; errBanner.innerText = fallbackMsg; }
        if (keepMenuOpen && typeof window.setSupermanPrepState === 'function') {
            window.setSupermanPrepState('error', fallbackMsg);
        }
        showWarning(fallbackMsg);
        if (infoEl) infoEl.innerText = fallbackMsg;
        return false;
    } finally {
        if (myGen === activeMapLoadGen) {
            isRegionLoading = false;
            if (btn) { btn.disabled = false; btn.innerText = _t('hud.loadMapAndStart'); }
        }
    }
}

// 4. Özel Tabela & Sınav Rotası Editörü
let editorMode = 'drive';
const STORAGE_SIGNS_KEY = 'hamburg_sim_custom_signs_v1';
const STORAGE_ROUTE_KEY = 'hamburg_sim_exam_route_v1';
const customSignMeshes = [], customSignData = [], routePointMeshes = [];
let routeLineMesh = null, examRoutePoints = [];
const raycaster = new THREE.Raycaster(), pointerNDC = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

function setEditorMode(mode) {
    editorMode = mode;
    document.getElementById('btn-drive').classList.toggle('active', mode === 'drive');
    document.getElementById('btn-sign').classList.toggle('active', mode === 'sign');
    document.getElementById('btn-route').classList.toggle('active', mode === 'route');
    document.getElementById('sub-controls').style.display = mode === 'drive' ? 'none' : 'flex';
    document.getElementById('sign-picker').style.display = mode === 'sign' ? 'flex' : 'none';
    document.getElementById('route-picker').style.display = mode === 'route' ? 'flex' : 'none';
    if (mode !== 'drive') { followCamera = false; controls.enabled = true; }
    else controls.enabled = !followCamera;
}

function saveCustomData() {
    try {
        localStorage.setItem(STORAGE_SIGNS_KEY, JSON.stringify(customSignData));
        localStorage.setItem(STORAGE_ROUTE_KEY, JSON.stringify(examRoutePoints));
    } catch (e) {}
}

function placeCustomSign(x, z, type, value, azimutDeg, persist = true) {
    if (type === 'bus_stop_hazard' || type === 'bus_stop_depart') {
        const r = findNearestRoadInfo(x, z);
        if (r) createBusStopAt(r.x, r.z, r.angle, r.width / 2, true, type === 'bus_stop_depart' ? 'departing' : 'hazard', r.y || 0);
    } else if (type === 'zebra') {
        const r = findNearestRoadInfo(x, z);
        if (r) createZebraCrossing(r.x, r.z, r.angle, r.width);
    } else {
        const safePos = typeof window.resolveOffRoadPosition === 'function'
            ? window.resolveOffRoadPosition(x, z, 1.1)
            : { x, z };
        if (safePos) customSignMeshes.push(addSign3DToScene(safePos.x, safePos.z, type, value, azimutDeg));
        if ([
            'stop', 'give_way', 'no_entry', 'priority', 'priority_once', 'rvl', 'baustelle',
            'autobahn', 'autobahn_end', 'kraftfahrstrasse', 'kraftfahrstrasse_end',
            'ausfahrt', 'ausfahrt_300', 'ausfahrt_200', 'ausfahrt_100',
            'richt_130', 'speed_end', 'speed30_kita', 'speed30_schule', 'speed30_krankenhaus', 'speed30_laerm'
        ].includes(type)) {
            hamburgPrioritySigns.push({ x, z, type, nr: 'CUSTOM', azimut: azimutDeg });
        }
    }
    if (persist) { customSignData.push({ x, z, type, value, azimut: azimutDeg }); saveCustomData(); }
}

function rebuildRouteVisuals() {
    routePointMeshes.forEach(m => scene.remove(m)); routePointMeshes.length = 0;
    if (routeLineMesh) { scene.remove(routeLineMesh); routeLineMesh.geometry.dispose(); routeLineMesh = null; }
    const pinGeo = new THREE.CylinderGeometry(0.45, 0.45, 2.2, 8);
    const pinMat = new THREE.MeshBasicMaterial({ color: 0x00e676 });
    const capGeo = new THREE.SphereGeometry(0.8, 8, 8);
    examRoutePoints.forEach((pt, idx) => {
        const g = new THREE.Group(); g.position.set(pt.x, 0, pt.z);
        const st = new THREE.Mesh(pinGeo, pinMat); st.position.y = 1.1;
        const hd = new THREE.Mesh(capGeo, new THREE.MeshBasicMaterial({ color: idx === examRoutePoints.length - 1 ? 0xff3d00 : 0xffd700 })); hd.position.y = 2.4;
        g.add(st, hd); scene.add(g); routePointMeshes.push(g);
    });
    if (examRoutePoints.length >= 2) {
        routeLineMesh = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(examRoutePoints.map(p => new THREE.Vector3(p.x, 0.25, p.z))),
            new THREE.LineBasicMaterial({ color: 0x00ff88 })
        );
        scene.add(routeLineMesh);
    }
    document.getElementById('route-count-label').innerText = `Rota noktası: ${examRoutePoints.length}`;
}

function addRoutePoint(x, z, persist = true) { examRoutePoints.push({ x, z }); rebuildRouteVisuals(); if (persist) saveCustomData(); }
function undoRoutePoint() { if (examRoutePoints.length) { examRoutePoints.pop(); rebuildRouteVisuals(); saveCustomData(); } }
function exportExamRoute() {
    const payload = { city: "Hamburg", createdAt: new Date().toISOString(), signs: customSignData.map(s => ({ ...s, ...xzToLatLon(s.x, s.z) })), route: examRoutePoints.map((p, i) => ({ order: i + 1, ...p, ...xzToLatLon(p.x, p.z) })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const a = document.createElement('a'); a.href = url; a.download = "hamburg_sinav_rotasi.json"; a.click(); URL.revokeObjectURL(url);
}
function clearCustomData() {
    customSignMeshes.forEach(m => scene.remove(m)); customSignMeshes.length = 0; customSignData.length = 0;
    for (let i = hamburgPrioritySigns.length - 1; i >= 0; i--) if (String(hamburgPrioritySigns[i].nr).startsWith('CUSTOM')) hamburgPrioritySigns.splice(i, 1);
    examRoutePoints = []; rebuildRouteVisuals();
    localStorage.removeItem(STORAGE_SIGNS_KEY); localStorage.removeItem(STORAGE_ROUTE_KEY);
    showWarning(_t('hud.customSignsCleared'));
}
function loadSavedCustomData() {
    try {
        const rs = localStorage.getItem(STORAGE_SIGNS_KEY);
        if (rs) JSON.parse(rs).forEach(s => { customSignData.push(s); placeCustomSign(s.x, s.z, s.type, s.value || '', s.azimut ?? null, false); });
        const rr = localStorage.getItem(STORAGE_ROUTE_KEY);
        if (rr) { examRoutePoints = JSON.parse(rr); rebuildRouteVisuals(); }
    } catch (e) {}
}

renderer.domElement.addEventListener('pointerdown', e => { pointerDownPos = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', e => {
    if (isRegionLoading || editorMode === 'drive' || Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointerNDC, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return;
    if (editorMode === 'sign') {
        const [type, val] = document.getElementById('custom-sign-select').value.split('|');
        const az = ((-Math.atan2(camera.position.x - hit.x, camera.position.z - hit.z) * 180) / Math.PI + 360) % 360;
        placeCustomSign(hit.x, hit.z, type, val, az, true);
        showWarning(_t('hud.editorAdded', { type }));
    } else {
        addRoutePoint(hit.x, hit.z, true);
        showWarning(_t('hud.editorRoutePoint', { idx: examRoutePoints.length }));
    }
});

    const CAR_VARIANTS = {
        volvo_silver: { tint: null, accelScale: 1.0 },
        volvo_sport: { tint: 0xdc2626, accelScale: 1.18 },
        volvo_night: { tint: 0x1e3a8a, accelScale: 0.95 }
    };
    window._activeCarVariant = 'volvo_silver';

    window.applyCarVariant = function applyCarVariant(variantId) {
        const v = CAR_VARIANTS[variantId] || CAR_VARIANTS.volvo_silver;
        window._activeCarVariant = variantId || 'volvo_silver';
        window._carAccelScale = v.accelScale || 1.0;
        if (!car || typeof car.traverse !== 'function') return;
        car.traverse((child) => {
            if (!child.isMesh || !child.material) return;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
                if (!m || !m.color) return;
                if (m.userData._origColorHex === undefined) {
                    m.userData._origColorHex = m.color.getHex();
                }
                const orig = m.userData._origColorHex;
                // Cam, lastik ve siyah trim parçalarını koru; gövde boyasını güncelle
                const r = ((orig >> 16) & 255) / 255;
                const g = ((orig >> 8) & 255) / 255;
                const b = (orig & 255) / 255;
                const isDarkOrGlass = m.transparent || m.opacity < 0.9 || (r < 0.14 && g < 0.14 && b < 0.14);
                if (isDarkOrGlass) return;
                if (v.tint === null) {
                    m.color.setHex(orig);
                } else {
                    m.color.setHex(v.tint);
                }
            });
        });
    };

    window.onCarVariantSelectChange = function onCarVariantSelectChange() {
        const sel = document.getElementById('car-model-select');
        const opt = sel && sel.selectedOptions ? sel.selectedOptions[0] : null;
        const variant = opt ? (opt.getAttribute('data-variant') || 'volvo_silver') : 'volvo_silver';
        window.applyCarVariant(variant);
        if (typeof window.renderLobbyCarCards === 'function') window.renderLobbyCarCards();
    };

    window.enterSupermanMode = function (opts) {
        if (!window.SupermanMode || typeof window.SupermanMode.enter !== 'function') return;
        if (typeof closeGameMenu === 'function') closeGameMenu();
        speed = 0;
        targetSpeed = 0;
        isReverseKeyHeld = false;
        heldDriveKeys.clear();
        freeCamKeys.clear();
        window._preSupermanFollowCam = followCamera;
        if (opts && opts.hideCar && car) {
            car.visible = false;
        }
        window.SupermanMode.enter({ scene, car, startGrounded: !!(opts && opts.startGrounded) });
    };

    window.exitSupermanMode = function () {
        if (!window.SupermanMode || typeof window.SupermanMode.exit !== 'function') return;
        window.SupermanMode.exit();
        followCamera = (window._preSupermanFollowCam !== undefined) ? window._preSupermanFollowCam : true;
        controls.enabled = !followCamera;
        if (car) {
            car.visible = true;
            camYaw = car.rotation.y;
            if (followCamera) {
                camera.position.set(
                    car.position.x - Math.sin(camYaw) * 10,
                    car.position.y + 4.5,
                    car.position.z - Math.cos(camYaw) * 10
                );
                camera.lookAt(car.position.x, car.position.y + 1.5, car.position.z);
            }
        }
        camera.fov = 60;
        camera.updateProjectionMatrix();
    };

    window.resetSimulationFromSuperman = function () {
        if (window.SupermanMode && typeof window.SupermanMode.exit === 'function') {
            window.SupermanMode.exit();
        }
        window._autoEnterSupermanAfterLoad = false;
        window._joyCarAction = 'idle';
        speed = 0;
        targetSpeed = 0;
        isReverseKeyHeld = false;
        heldDriveKeys.clear();
        freeCamKeys.clear();
        _supermanStreetTimer = 0;
        if (window.simJoystick && typeof window.simJoystick.reset === 'function') {
            window.simJoystick.reset();
        }
        try { sessionStorage.removeItem('hamburgSim_skipLobby'); } catch (e) {}
        followCamera = true;
        controls.enabled = false;
        if (car) car.visible = true;
        if (typeof resetCar === 'function') resetCar();
        camera.fov = 60;
        camera.updateProjectionMatrix();
        if (typeof closeGameMenu === 'function') closeGameMenu();
        if (window.SupermanMode && typeof window.SupermanMode.enter === 'function' && car) {
            window.SupermanMode.enter({ scene, car, startGrounded: true });
        }
    };

    function toggleCameraView() {
        if (window.SupermanMode && window.SupermanMode.active) return;
        followCamera = !followCamera;
        controls.enabled = !followCamera;
        if (!followCamera) {
            camera.position.set(car.position.x, car.position.y + 80, car.position.z + 80);
            controls.target.copy(car.position);
        }
        const camBtn = document.getElementById('hud-camera-btn');
        if (camBtn) camBtn.setAttribute('aria-pressed', followCamera ? 'false' : 'true');
    }

    const _hudCamBtn = document.getElementById('hud-camera-btn');
    if (_hudCamBtn) {
        _hudCamBtn.addEventListener('click', () => {
            toggleCameraView();
            _hudCamBtn.blur();
        });
    }

    const _hudResetBtn = document.getElementById('hud-reset-btn');
    if (_hudResetBtn) {
        _hudResetBtn.addEventListener('click', () => {
            if (window.SupermanMode && window.SupermanMode.active && typeof window.resetSimulationFromSuperman === 'function') {
                window.resetSimulationFromSuperman();
            } else if (typeof resetCar === 'function') {
                resetCar();
            }
            _hudResetBtn.blur();
        });
    }

let _supermanStreetTimer = 0;
const _supermanNpcProxy = { position: { x: 0, y: 0, z: 0 } };

function updateSupermanStreetHUD(sx, sz, dt = 0) {
    _supermanStreetTimer += dt;
    if (_supermanStreetTimer < 0.4) return;
    _supermanStreetTimer = 0;
    if (typeof roadGraph === 'undefined' || !roadGraph || !streetHudEl) return;
    let bestName = '';
    let bestD2 = 160 * 160;
    for (const node of roadGraph.values()) {
        if (!node || !node.neighbors || !node.neighbors.length) continue;
        const dx = node.x - sx;
        const dz = node.z - sz;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
            const nb = node.neighbors[0];
            if (nb && nb.name) {
                bestD2 = d2;
                bestName = nb.name;
            }
        }
    }
    if (bestName && streetHudEl.innerText !== bestName) {
        streetHudEl.innerText = bestName;
    }
}

window.addEventListener('keydown', (e) => {
    if (typeof window.isSimulationPaused === 'function' && window.isSimulationPaused()) {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (typeof window.resumeAfterError === 'function') window.resumeAfterError();
        }
        return;
    }
    if (isRegionLoading) return;
    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') return;
    if (window.SupermanMode && window.SupermanMode.active) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        toggleMinimap();
        return;
    }
    const k = String(e?.key ?? '').toLowerCase();
    if (!k) return;
    if (['a', 'd'].includes(k) || (!e.shiftKey && (k === 'arrowleft' || k === 'arrowright'))) {
        heldDriveKeys.add(k);
    }
    if (!followCamera && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'q', 'e', 'shift'].includes(k)) {
        freeCamKeys.add(k);
        e.preventDefault();
        return;
    }
    if (e.shiftKey && k === 'l') {
        e.preventDefault();
        toggleLeftTurnScenario();
        return;
    }
    const isSolidMergeSection = onAuxAccelLane &&
        currentEdge && currentEdge.solidMergeLen &&
        edgeDist < currentEdge.solidMergeLen;
    if (isSolidMergeSection && ['a', 'arrowleft', 'q'].includes(k)) {
        e.preventDefault();
        if (!e.repeat) showWarning(_t('hud.z295NoCross'));
        return;
    }
    if (onAuxAccelLane && ['a', 'arrowleft'].includes(k)) {
        onAuxAccelLane = false;
        inAccelLane = false;
        laneIndexFromRight = 0;
        forceLeftPass = false;
    }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (k === 'w' || k === 'arrowup') {
        if (window.ExamArena && window.ExamArena.active && window.ExamArena.examFailed) {
            isReverseKeyHeld = false;
            targetSpeed = 0;
            return;
        }
        isReverseKeyHeld = false;
        if (window.ExamArena && window.ExamArena.active) {
            const maxKmh = window.ExamArena.isExitedWest ? 20 : 12;
            targetSpeed = maxKmh / 3.6;
        } else {
            targetSpeed = currentLimitKmh / 3.6;
        }
        toggleInfoPanel(false);
    }
    else if (k === 's' || k === 'arrowdown') { isReverseKeyHeld = true; targetSpeed = 0; }
    else if (k === ' ') { isReverseKeyHeld = false; targetSpeed = 0; }
    else if ((!e.ctrlKey && !e.metaKey && k === 'z') || (e.shiftKey && k === 'arrowleft')) {
        shoulderLookHold = -1;
        shoulderLookMinTimer = Math.max(shoulderLookMinTimer, 0.7);
        if (window.ExamArena && window.ExamArena.active) {
            window.ExamArena.notifyShoulderLook('left');
        }
    }
    else if (e.shiftKey && k === 'arrowright') {
        shoulderLookHold = 1;
        shoulderLookMinTimer = Math.max(shoulderLookMinTimer, 0.7);
        if (window.ExamArena && window.ExamArena.active) {
            window.ExamArena.notifyShoulderLook('right');
        }
    }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && k === 'x') {
        cancelTurnSignal();
    }
    else if (k === 'a' || k === 'arrowleft') {
        if (!(window.ExamArena && window.ExamArena.active)) {
            setTurnIntent(turnIntent === 'left' ? 'straight' : 'left');
        }
    }
    else if (k === 'd' || k === 'arrowright') {
        if (!(window.ExamArena && window.ExamArena.active)) {
            setTurnIntent(turnIntent === 'right' ? 'straight' : 'right');
        }
    }
function hasBusNearOrAhead(maxDist = 25) {
    if (typeof busStops === 'undefined' || typeof car === 'undefined' || !car) return false;
    const s = Math.sin(car.rotation.y), c = Math.cos(car.rotation.y);
    return busStops.some(st => {
        if (!st.hasBus || !st.busGroup || !st.busGroup.visible) return false;
        const dx = st.busX - car.position.x;
        const dz = st.busZ - car.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < maxDist && activeTurnAnim) return true;
        const fwd = dx * s + dz * c;
        const lat = Math.abs(dx * (-c) + dz * s);
        return fwd > 0.5 && fwd < maxDist && lat < 4.5;
    });
}

function tryShiftLeftLane() {
    if (window.ExamArena && window.ExamArena.active) return;
    if (onAuxAccelLane) {
        onAuxAccelLane = false;
        inAccelLane = false;
        laneIndexFromRight = 0;
        forceLeftPass = false;
        showWarning(_t('hud.mergedFromAccel'));
        return;
    }
    if (inAccelLane) {
        inAccelLane = false;
        laneIndexFromRight = 0;
        forceLeftPass = false;
        showWarning(_t('hud.mergedFromAccel'));
        return;
    }
    const busAheadForPass = hasBusNearOrAhead(30);
    const targetEdge = (activeTurnAnim && activeTurnAnim.nextEdge) ? activeTurnAnim.nextEdge : currentEdge;
    const maxIdx = getMaxLaneIndex(targetEdge);
    if ((!targetEdge || (!targetEdge.isOneway && maxIdx === 0)) && !busAheadForPass) {
        const laneMsg = targetEdge && targetEdge.hasSolidCenterLine
            ? "⛔ Düz çizgi (Zeichen 295) — Karşı şeride geçilemez!"
            : "⛔ Karşıdan gelen trafik şeridine geçilemez!";
        showWarning(laneMsg);
        reportExamViolation('critical', 'ONCOMING_LANE', targetEdge && targetEdge.hasSolidCenterLine ? 'Düz çizgi (Zeichen 295) ihlali' : 'Karşıdan gelen trafik şeridine geçme denemesi');
    } else if (laneIndexFromRight < maxIdx) {
        laneIndexFromRight++;
        const label = (maxIdx >= 2 && laneIndexFromRight === 1) ? "Orta şeride" : "Sol şeride";
        showWarning(_t('hud.laneChangeLeft', { label }));
        if (window.SfxEngine && typeof window.SfxEngine.playBlinkerTick === 'function') window.SfxEngine.playBlinkerTick(true);
    } else if (busAheadForPass || currentLatOffset > -2.0) {
        forceLeftPass = true;
        if (laneIndexFromRight === 0) laneIndexFromRight = 1;
        showWarning(_t(busAheadForPass ? 'hud.lanePassBus' : 'hud.laneApproachLeft'));
        if (window.SfxEngine && typeof window.SfxEngine.playBlinkerTick === 'function') window.SfxEngine.playBlinkerTick(true);
    } else {
        showWarning(_t('hud.laneAlreadyLeft'));
    }
}

function performUTurn() {
    if (window.SupermanMode && window.SupermanMode.active) return;
    if (currentIsOneway) {
        reportExamViolation('critical', 'EINBAHN_UTURN', 'Tek yönlü yolda (Einbahnstraße) U dönüşü denemesi');
        return showWarning(_t('hud.uturnNoOneway'));
    }
    if (currentFromId && currentToId) {
        [currentFromId, currentToId] = [currentToId, currentFromId];
        edgeDist = edgeLength - edgeDist;
        activeTurnAnim = null;
        laneIndexFromRight = 0;
        forceLeftPass = false;
        setTurnIntent('straight');
    }
}

    if (k === 'q') {
        if (turnSignal === 'left') {
            cancelTurnSignal();
        } else {
            turnSignal = 'left';
            syncSignalButtonsUI();
            if (window.ExamArena && window.ExamArena.active) {
                window.ExamArena.notifyLeftSignal();
            } else if (hasBusNearOrAhead(25)) {
                tryShiftLeftLane();
            }
            if (window.PilotLeftTurnScenario && window.PilotLeftTurnScenario.active) {
                window.PilotLeftTurnScenario.notifyLeftSignal();
            }
        }
    } else if (k === 'e') {
        if (turnSignal === 'right') {
            cancelTurnSignal();
        } else {
            turnSignal = 'right';
            syncSignalButtonsUI();
            if (window.ExamArena && window.ExamArena.active) {
                window.ExamArena.notifyRightSignal();
            }
        }
    } else if (k === 'u') {
        performUTurn();
    } else if (k === 'r') resetCar();
    else if (k === 'c') {
        toggleCameraView();
    } else if (k === 'f') {
        tryShiftLeftLane();
    } else if (k === 'g') {
        if (window.ExamArena && window.ExamArena.active) return;
        if (forceLeftPass || laneIndexFromRight > 0) {
            forceLeftPass = false;
            if (laneIndexFromRight > 0) laneIndexFromRight--;
            const maxIdx = getMaxLaneIndex(currentEdge);
            const label = (maxIdx >= 2 && laneIndexFromRight === 1) ? "Orta şeride" : "Sağ şeride";
            showWarning(_t('hud.laneChangeRight', { label }));
            if (window.SfxEngine && typeof window.SfxEngine.playBlinkerTick === 'function') window.SfxEngine.playBlinkerTick(false);
        } else {
            showWarning(_t('hud.laneAlreadyRight'));
        }
    }
});

window.addEventListener('keyup', (e) => {
    const k = String(e?.key ?? '').toLowerCase();
    if (!k) return;
    freeCamKeys.delete(k);
    heldDriveKeys.delete(k);
    if (k === 'z' || (k === 'arrowleft' && shoulderLookHold === -1)) {
        if (shoulderLookHold === -1) shoulderLookHold = 0;
    }
    if (k === 'x' || (k === 'arrowright' && shoulderLookHold === 1)) {
        if (shoulderLookHold === 1) shoulderLookHold = 0;
    }
    if (k === 's' || k === 'arrowdown') {
        isReverseKeyHeld = false;
    }
});

window.addEventListener('blur', () => {
    freeCamKeys.clear();
    heldDriveKeys.clear();
    shoulderLookHold = 0;
    shoulderLookMinTimer = 0;
    isReverseKeyHeld = false;
});

(function initMobileTouchControls() {
    const mobileLayer = document.getElementById('mobile-controls');
    const toggleCb = document.getElementById('toggle-mobile-controls');
    const portraitHint = document.getElementById('mobile-portrait-hint');
    if (!mobileLayer) return;

    const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.innerWidth <= 900);
    if (isTouchDevice || /iPad|iPhone|iPod/i.test(navigator.userAgent)) {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.shadowMap.enabled = false;
    }

    function updateMobileVisibility(enabled) {
        mobileLayer.style.display = 'block';
        document.body.classList.toggle('touch-controls-on', !!enabled);
        if (portraitHint) {
            const isPortrait = window.innerHeight > window.innerWidth;
            portraitHint.style.display = (enabled && isPortrait) ? 'block' : 'none';
        }
    }

    if (toggleCb) {
        toggleCb.checked = isTouchDevice;
        toggleCb.addEventListener('change', () => updateMobileVisibility(toggleCb.checked));
    }
    updateMobileVisibility(isTouchDevice);

    window.addEventListener('resize', () => {
        updateMobileVisibility(toggleCb ? toggleCb.checked : isTouchDevice);
    });
    window.addEventListener('orientationchange', () => {
        setTimeout(() => updateMobileVisibility(toggleCb ? toggleCb.checked : isTouchDevice), 120);
    });

    const activeTouchKeys = new Set();
    const buttonPointers = new Map();

    function fireKey(type, key) {
        window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true }));
    }

    function releaseButton(btn, key) {
        buttonPointers.delete(btn);
        if (btn) btn.classList.remove('active');
        // Başka bir buton aynı tuşu tutmuyorsa keyup gönder
        let stillHeld = false;
        buttonPointers.forEach((_, otherBtn) => {
            if (otherBtn.getAttribute('data-key') === key) stillHeld = true;
        });
        if (!stillHeld && activeTouchKeys.has(key)) {
            activeTouchKeys.delete(key);
            fireKey('keyup', key);
        }
    }

    mobileLayer.querySelectorAll('[data-key]').forEach((btn) => {
        const key = btn.getAttribute('data-key');
        if (!key) return;

        btn.addEventListener('touchstart', (e) => {
            e.preventDefault();
        }, { passive: false });

        btn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });

        btn.addEventListener('pointerdown', (e) => {
            if (buttonPointers.has(btn)) return;
            e.preventDefault();
            e.stopPropagation();
            buttonPointers.set(btn, e.pointerId);
            try { btn.setPointerCapture(e.pointerId); } catch (_) {}
            btn.classList.add('active');
            if (!activeTouchKeys.has(key)) {
                activeTouchKeys.add(key);
                fireKey('keydown', key);
            }
        });

        btn.addEventListener('touchcancel', () => {
            releaseButton(btn, key);
        });

        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => {
            btn.addEventListener(ev, (e) => {
                const pid = buttonPointers.get(btn);
                if (pid !== undefined && e.pointerId !== undefined && e.pointerId !== pid) return;
                e.preventDefault();
                try {
                    if (e.pointerId !== undefined && btn.hasPointerCapture && btn.hasPointerCapture(e.pointerId)) {
                        btn.releasePointerCapture(e.pointerId);
                    }
                } catch (_) {}
                releaseButton(btn, key);
            });
        });
    });

    const uturnBtn = document.getElementById('touch-uturn-btn');
    if (uturnBtn) {
        let uturnPointerId = null;
        uturnBtn.addEventListener('touchstart', (e) => {
            e.preventDefault();
        }, { passive: false });
        uturnBtn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });
        uturnBtn.addEventListener('pointerdown', (e) => {
            if (uturnPointerId !== null) return;
            e.preventDefault();
            e.stopPropagation();
            uturnPointerId = e.pointerId;
            uturnBtn.classList.add('active');
            performUTurn();
            uturnBtn.blur();
        });
        uturnBtn.addEventListener('touchcancel', () => {
            uturnPointerId = null;
            uturnBtn.classList.remove('active');
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => {
            uturnBtn.addEventListener(ev, (e) => {
                if (uturnPointerId !== null && e.pointerId !== undefined && e.pointerId !== uturnPointerId) return;
                uturnPointerId = null;
                uturnBtn.classList.remove('active');
            });
        });
    }

    ['mobile-controls', 'top-right-toolbar', 'superman-mobile-controls', 'sim-joystick-wrap'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('contextmenu', (e) => e.preventDefault());
        }
    });

    // Boş üst/orta sahne alanında yatay kaydır-tut ile omuz bakışı (yalnızca Araba modunda)
    const swipeTarget = (typeof renderer !== 'undefined' && renderer && renderer.domElement) ? renderer.domElement : document;
    const HUD_GUARD_SELECTOR = 'button, a, input, select, textarea, #mobile-controls, #top-right-toolbar, #minimap-canvas, #sim-joystick-wrap, #superman-mobile-controls, #game-menu-overlay, #error-overlay, #exam-result-modal, #custom-location-modal';
    let swipePointerId = null;
    let swipeStartX = 0;
    let swipeActiveDir = 0;
    const SWIPE_THRESHOLD_PX = 28;

    function resetSwipeShoulderLook() {
        swipePointerId = null;
        if (swipeActiveDir !== 0) {
            swipeActiveDir = 0;
            shoulderLookHold = 0;
            shoulderLookMinTimer = 0;
        }
    }

    swipeTarget.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch' || swipePointerId !== null) return;
        if (window.SupermanMode && window.SupermanMode.active) return;
        if (document.body.classList.contains('menu-open')) return;
        if (e.target && typeof e.target.closest === 'function' && e.target.closest(HUD_GUARD_SELECTOR)) return;
        swipePointerId = e.pointerId;
        swipeStartX = e.clientX;
        swipeActiveDir = 0;
    }, { passive: true });

    window.addEventListener('pointermove', (e) => {
        if (e.pointerId !== swipePointerId) return;
        if ((window.SupermanMode && window.SupermanMode.active) || document.body.classList.contains('menu-open')) {
            resetSwipeShoulderLook();
            return;
        }
        const dx = e.clientX - swipeStartX;
        if (dx < -SWIPE_THRESHOLD_PX) {
            swipeActiveDir = -1;
            shoulderLookHold = -1;
            shoulderLookMinTimer = Math.max(shoulderLookMinTimer, 0.15);
        } else if (dx > SWIPE_THRESHOLD_PX) {
            swipeActiveDir = 1;
            shoulderLookHold = 1;
            shoulderLookMinTimer = Math.max(shoulderLookMinTimer, 0.15);
        } else if (swipeActiveDir !== 0 && Math.abs(dx) < 18) {
            swipeActiveDir = 0;
            shoulderLookHold = 0;
            shoulderLookMinTimer = 0;
        }
    }, { passive: true });

    ['pointerup', 'pointercancel'].forEach((ev) => {
        window.addEventListener(ev, (e) => {
            if (e.pointerId === swipePointerId) {
                resetSwipeShoulderLook();
            }
        }, { passive: true });
    });

    window.addEventListener('blur', () => {
        buttonPointers.clear();
        activeTouchKeys.forEach((k) => fireKey('keyup', k));
        activeTouchKeys.clear();
        mobileLayer.querySelectorAll('.touch-btn.active').forEach((b) => b.classList.remove('active'));
        resetSwipeShoulderLook();
    });
})();

// 5. Öncelik, Çarpışma ve Dönüş Mantığı
let _lastPriorityBanner = { type: null, detail: '' };
function showPriorityBanner(type, detail = '') {
    _lastPriorityBanner = { type, detail };
    const styles = {
        priority: [_t('prio.priority'), "#ffd700", "#111"],
        priority_once: [_t('prio.priority_once'), "#fef08a", "#111"],
        stop: [_t('prio.stop'), "#d91e18", "#fff"],
        give_way: [_t('prio.give_way'), "#ff5555", "#fff"],
        no_entry: [_t('prio.no_entry', { detail: detail || 'Einbahnstraße' }), "#d91e18", "#fff"],
        baustelle: [_t('prio.baustelle'), "#fb923c", "#111"],
        autobahn: [_t('prio.autobahn'), "#0055aa", "#fff"],
        autobahn_end: [_t('prio.autobahn_end'), "#0055aa", "#fff"],
        kraftfahrstrasse: [_t('prio.kraftfahrstrasse'), "#0055aa", "#fff"],
        kraftfahrstrasse_end: [_t('prio.kraftfahrstrasse_end'), "#0055aa", "#fff"],
        ausfahrt: [_t('prio.ausfahrt'), "#0055aa", "#fff"],
        ausfahrt_300: [_t('prio.ausfahrt_300'), "#0055aa", "#fff"],
        ausfahrt_200: [_t('prio.ausfahrt_200'), "#0055aa", "#fff"],
        ausfahrt_100: [_t('prio.ausfahrt_100'), "#0055aa", "#fff"],
        accel_lane: [_t('prio.accel_lane'), "#0055aa", "#fff"],
        decel_lane: [_t('prio.decel_lane'), "#0055aa", "#fff"],
        richt_130: [_t('prio.richt_130'), "#0055aa", "#fff"],
        speed_end: [_t('prio.speed_end'), "#e5e7eb", "#111"],
        rvl: [_t('prio.rvl'), "#ffcc00", "#111"],
        gelbblinker: [_t('prio.gelbblinker'), "#ffcc00", "#111"],
        signal: [_t('prio.signal'), "#222", "#fff"],
        speed30_kita: [_t('prio.speed30_kita'), "#ffe066", "#111"],
        speed30_schule: [_t('prio.speed30_schule'), "#ffe066", "#111"],
        speed30_krankenhaus: [_t('prio.speed30_krankenhaus'), "#e3f2fd", "#111"],
        speed30_laerm: [_t('prio.speed30_laerm'), "#e0e7ff", "#111"],
        oncoming_left: [_t('prio.oncoming_left'), "#dc2626", "#fff"],
        sperrflaeche_wait: [_t('prio.sperrflaeche_wait'), "#f59e0b", "#111"],
        left_turn_yield: [_t('prio.left_turn_yield'), "#dc2626", "#fff"],
        zebra_yield: [_t('prio.zebra_yield'), "#dc2626", "#fff"],
        cyclist_right: [_t('prio.cyclist_right'), "#dc2626", "#fff"],
        roundabout: [_t('prio.roundabout'), "#00549f", "#fff"]
    };
    const st = styles[type];
    if (!st) return;
    priorityHudEl.innerText = st[0]; priorityHudEl.style.background = st[1]; priorityHudEl.style.color = st[2];
    priorityHudEl.style.display = 'block';
}

function checkCrossingCats() {
    if (currentEdge && (currentEdge.highway === 'motorway' || currentEdge.highway === 'motorway_link')) { catHudEl.style.display = 'none'; return false; }
    const s = Math.sin(car.rotation.y), c = Math.cos(car.rotation.y);
    let stop = false;
    for (let i = 0; i < crossingCats.length; i++) {
        const cat = crossingCats[i];
        if (!cat.activeOnRoad) continue;
        const dx = cat.group.position.x - car.position.x, dz = cat.group.position.z - car.position.z;
        const fwd = dx * s + dz * c, lat = Math.abs(dx * (-c) + dz * s);
        if (fwd > 1.8 && fwd < 19 && lat < 6.5) { stop = true; break; }
    }
    if (stop) {
        if (speed > 0.6) {
            catHudEl.innerText = _t('hud.catWarnStop');
            catHudEl.style.background = "#dc2626";
        } else {
            catHudEl.innerText = _t('hud.catWarnDone');
            catHudEl.style.background = "#15803d";
        }
        catHudEl.style.display = 'block';
    } else catHudEl.style.display = 'none';
    return stop;
}

function checkZebraAndPedestrians() {
    if (currentEdge && (currentEdge.highway === 'motorway' || currentEdge.highway === 'motorway_link')) { zebraHudEl.style.display = 'none'; return false; }
    const s = Math.sin(car.rotation.y), c = Math.cos(car.rotation.y);
    let near = false, stop = false;
    for (let i = 0; i < zebraLocations.length; i++) {
        const dx = zebraLocations[i].x - car.position.x, dz = zebraLocations[i].z - car.position.z;
        const fwd = dx * s + dz * c, lat = Math.abs(dx * (-c) + dz * s);
        if (fwd > -4 && fwd < 32 && lat < 9.5) { near = true; break; }
    }
    for (let i = 0; i < pedestrians.length; i++) {
        const p = pedestrians[i];
        if (!p.activeOnRoad) continue;
        const dx = p.zx - car.position.x, dz = p.zz - car.position.z;
        const fwd = dx * s + dz * c, lat = Math.abs(dx * (-c) + dz * s);
        if (fwd > 2.5 && fwd < 18 && lat < 7.5) {
            stop = true;
            if (fwd < 8.0 && speed > 2.2) {
                reportExamViolation('critical', 'ZEBRA_VIOLATION', 'Yaya geçidinde yayaya yol verilmedi (StVO § 26)');
            }
            break;
        }
    }
    if (stop) { zebraHudEl.innerText = "🛑 Yaya Geçidinde Yaya Var — Dur ve Yol Ver! (StVO § 26)"; zebraHudEl.style.background = "#d91e18"; zebraHudEl.style.display = 'block'; }
    else if (near) { zebraHudEl.innerText = "🚶 Zebrastreifen (Yaya Geçidi) — Yayalara Dikkat!"; zebraHudEl.style.background = "rgba(15,118,110,0.94)"; zebraHudEl.style.display = 'block'; }
    else zebraHudEl.style.display = 'none';
    return stop;
}

function checkNearbyBuses() {
    const s = Math.sin(car.rotation.y), c = Math.cos(car.rotation.y);
    let speedCap = Infinity, mustStop = false, stopReason = null, activeStop = null;
    for (let i = 0; i < busStops.length; i++) {
        const st = busStops[i];
        if (!st.hasBus || st.departState === 'gone') continue;
        const dx = st.busX - car.position.x, dz = st.busZ - car.position.z;
        const fwd = dx * s + dz * c, rd = dx * (-c) + dz * s;
        const refTurnHeading = (activeTurnAnim && Number.isFinite(activeTurnAnim.endHeading)) ? activeTurnAnim.endHeading : car.rotation.y;
        const sameDir = Math.abs(normalizeAngle(st.heading - car.rotation.y)) < 1.05 ||
            (activeTurnAnim && Math.abs(normalizeAngle(st.heading - refTurnHeading)) < 0.85);
        const busDist = Math.hypot(dx, dz);

        if (st.busMode === 'departing' && sameDir && ((fwd > 2 && fwd < 28 && Math.abs(rd) < 9.5) || (activeTurnAnim && busDist < 22))) {
            if (st.departState === 'waiting') st.departState = 'pulling_out';
            if (st.departProgress < 16) { mustStop = true; stopReason = 'departing'; activeStop = st; speedCap = 0; break; }
        }
        if (sameDir && ((fwd > 4.2 && fwd < 11.4 && Math.abs(rd) < 2.45) || (activeTurnAnim && busDist < 11.4 && Math.abs(dx * (-Math.cos(st.heading)) + dz * Math.sin(st.heading)) < 2.45))) {
            mustStop = true; stopReason = 'blocked'; activeStop = st; speedCap = 0; break;
        }
        if ((fwd > -8 && fwd < 28 && Math.abs(rd) < 10) || (activeTurnAnim && busDist < 22)) {
            activeStop = st;
            const cap = st.busMode === 'hazard' ? 2.1 : 6.1;
            if (cap < speedCap) speedCap = cap;
        }
    }
    if (mustStop && stopReason === 'departing') { busHudEl.innerText = "🚌 Otobüs Sol Sinyal Verdi — Duraktan Çıkışına Yol Ver!"; busHudEl.style.background = "#2563eb"; busHudEl.style.color = "#fff"; busHudEl.style.display = 'block'; }
    else if (mustStop && stopReason === 'blocked') { busHudEl.innerText = "🛑 Önünde Otobüs Var! Sola geçmek için Q tuşuna bas (Normal: E)"; busHudEl.style.background = "#d91e18"; busHudEl.style.color = "#fff"; busHudEl.style.display = 'block'; }
    else if (activeStop) {
        busHudEl.innerText = activeStop.busMode === 'hazard' ? "🚌 Haltestelle (Warnblinker!) — Adım Hızıyla (7 km/h) Geç! (StVO § 20)" : "🚌 Otobüs Durağı (Haltestelle) — Yavaşla ve Dikkat Et!";
        busHudEl.style.background = activeStop.busMode === 'hazard' ? "#f59e0b" : "#15803d";
        busHudEl.style.color = activeStop.busMode === 'hazard' ? "#111" : "#fff";
        busHudEl.style.display = 'block';
    } else busHudEl.style.display = 'none';
    return { speedCap, mustStop };
}

function getForbiddenOnewayMatch(nextNode) {
    if (!nextNode || turnIntent === 'straight') return null;
    const picked = pickNextEdge(currentFromId, currentToId, turnIntent, false);
    if (picked && picked.edge && ((turnIntent === 'right' && picked.angle < -0.15) || (turnIntent === 'left' && picked.angle > 0.15))) return null;
    if (turnIntent === 'left' && picked && picked.edge && Math.abs(picked.angle) < 0.35) return null;
    const th = normalizeAngle(car.rotation.y + (turnIntent === 'right' ? -Math.PI / 2 : Math.PI / 2));
    for (let i = 0; i < onewayEdges.length; i++) {
        const oe = onewayEdges[i];
        if (oe.toId === nextNode.id && oe.fromId !== currentFromId && Math.abs(normalizeAngle(th - oe.forbiddenHeading)) < 0.55) return oe.name;
    }
    return null;
}

function hasIncomingTrafficFromRight(prevId, nextNode) {
    if (!nextNode || !nextNode.incoming || !nextNode.incoming.length) return false;
    const pn = roadGraph.get(prevId); if (!pn) return false;
    const mh = Math.atan2(nextNode.x - pn.x, nextNode.z - pn.z);
    for (let i = 0; i < nextNode.incoming.length; i++) {
        const inc = nextNode.incoming[i];
        if (inc.from === prevId) continue;
        const rel = normalizeAngle(Math.atan2(inc.x - nextNode.x, inc.z - nextNode.z) - mh);
        if (rel < -0.35 && rel > -2.4) return true;
    }
    return false;
}

function updateSequentialBlinkers(list, active, nowMs) {
    if (!Array.isArray(list) || list.length === 0) return;
    const tSeq = (nowMs % 750) / 750;
    const phase = tSeq < 0.22 ? 0 : (tSeq < 0.44 ? 1 : (tSeq < 0.78 ? 2 : 3));
    for (let i = 0; i < list.length; i++) {
        const m = list[i];
        m.visible = !!active;
        if (active && m.userData && m.userData.chevronFrames) {
            const tex = m.userData.chevronFrames[phase];
            if (m.material && m.material.map !== tex) {
                m.material.map = tex;
                m.material.needsUpdate = true;
            }
        }
    }
}

function updateUpcomingPriority() {
    if (!currentToId || !currentEdge) { priorityHudEl.style.display = 'none'; return; }
    const al = getActiveSpeedLimitKmh(currentEdge);
    if (al !== currentLimitKmh) {
        currentLimitKmh = al;
        applySpeedSignHUD(al, currentEdge.highway === 'motorway' && al >= 130);
        if (targetSpeed > 0) targetSpeed = al / 3.6;
    }

    const distLeft = edgeLength - edgeDist, nextNode = roadGraph.get(currentToId);
    const fm = distLeft < 28 ? getForbiddenOnewayMatch(nextNode) : null;
    if (fm) {
        showPriorityBanner('no_entry', fm);
        if (distLeft < 8 && speed > 1.2) {
            reportExamViolation('critical', 'EINBAHN_ENTRY', `Tek yönlü yola (Einbahnstraße) ters giriş: ${fm}`);
        }
        return;
    }

    const sy = Math.sin(car.rotation.y), cy = Math.cos(car.rotation.y);
    let detected = null, bestScore = Infinity;
    for (let i = 0; i < hamburgPrioritySigns.length; i++) {
        const s = hamburgPrioritySigns[i];
        if (s.type === 'no_entry') continue;
        const dx = s.x - car.position.x, dz = s.z - car.position.z;
        if (Math.abs(dx) > 55 || Math.abs(dz) > 55) continue;
        const fwd = dx * sy + dz * cy, rd = dx * (-cy) + dz * sy;
        if (fwd > 1 && fwd < 48 && rd > -2.5 && rd < 15.5) {
            if (s.azimut !== null) {
                const rad = s.azimut * Math.PI / 180;
                if (sy * Math.sin(rad) + cy * (-Math.cos(rad)) < 0.3) continue;
            }
            const sc = fwd + Math.abs(rd) * 1.5;
            if (sc < bestScore) { bestScore = sc; detected = s; }
        }
    }
    if (detected) { showPriorityBanner(detected.type); return; }
    if (distLeft > 35) { priorityHudEl.style.display = 'none'; return; }

    const sign = nodeSigns.get(currentToId);
    if (sign === 'signal') {
        const tl = getNearestTrafficLight(nextNode, 25);
        if (tl && tl.state && tl.state.main === 'blink_yellow') showPriorityBanner('gelbblinker');
        else showPriorityBanner('signal');
    } else if (sign === 'stop' || sign === 'give_way') showPriorityBanner(sign);
    else if (nextNode && hasIncomingTrafficFromRight(currentFromId, nextNode) && !mainRoadTypes.includes(currentEdge.highway)) {
        showPriorityBanner('rvl');
        const pn = roadGraph.get(currentFromId);
        if (typeof spawnRightPriorityTraffic === 'function' && pn) spawnRightPriorityTraffic(nextNode, Math.atan2(nextNode.x - pn.x, nextNode.z - pn.z));
    }
    else priorityHudEl.style.display = 'none';
}

function hasForwardContinuation(fromId, edge, depth = 2) {
    if (!edge || !roadGraph) return 0;
    const n1 = roadGraph.get(edge.to);
    if (!n1) return 0;
    const next1 = (n1.neighbors || []).filter(ne => ne && ne.to !== fromId);
    if (next1.length === 0) return 0;
    if (depth <= 1) return 1;
    for (let i = 0; i < next1.length; i++) {
        const n2 = roadGraph.get(next1[i].to);
        if (!n2) continue;
        const next2 = (n2.neighbors || []).filter(ne2 => ne2 && ne2.to !== edge.to);
        if (next2.length > 0) return 2;
    }
    return 1;
}

function pickNextEdge(prevId, currId, intent, consumeIntent = true) {
    const pn = roadGraph.get(prevId), cn = roadGraph.get(currId);
    if (!pn || !cn) return null;
    const dxIn = cn.x - pn.x, dzIn = cn.z - pn.z;
    const lenIn = Math.hypot(dxIn, dzIn) || 1;
    const curDirX = dxIn / lenIn, curDirZ = dzIn / lenIn;
    const rightX = -curDirZ;
    const rightZ = curDirX;
    const inH = Math.atan2(dxIn, dzIn);

    const cands = (cn.neighbors || []).filter(n => n.to !== prevId);
    if (cands.length === 0) return null;

    const scoreCandidate = (edge) => {
        const nn = roadGraph.get(edge.to);
        const contDepth = hasForwardContinuation(currId, edge, 2);
        if (!nn) return { edge, angle: 0, fwdDot: 1, rightDot: 0, contDepth };
        const dx = nn.x - cn.x, dz = nn.z - cn.z;
        const l = Math.hypot(dx, dz) || 1;
        const cx = dx / l, cz = dz / l;
        const fwdDot = cx * curDirX + cz * curDirZ;
        const rightDot = cx * rightX + cz * rightZ;
        const angle = normalizeAngle(Math.atan2(dx, dz) - inH);
        return { edge, angle, fwdDot, rightDot, contDepth };
    };

    if (cands.length === 1) {
        const single = scoreCandidate(cands[0]);
        return single;
    }

    const scored = cands.map(scoreCandidate);

    const logTurnChoice = (chosenItem) => {
        if (!consumeIntent || (intent !== 'right' && intent !== 'left')) return;
        const candList = scored.map(s => `${s.edge.highway}:r=${s.rightDot.toFixed(2)},f=${s.fwdDot.toFixed(2)}`).join(' | ');
        const chosenStr = chosenItem ? `${chosenItem.edge.highway}:r=${chosenItem.rightDot.toFixed(2)}` : 'none';
        console.log(`[TURN_DEBUG] intent=${intent}, candidates=[${candList}], chosen=${chosenStr}`);
    };
    const logIntentPick = (reason, chosenItem) => {
        if (!consumeIntent) return;
        console.warn(`[INTENT_PICK] reason=${reason} highway=${chosenItem.edge.highway ?? ''} name=${chosenItem.edge.name ?? ''} angleDeg=${chosenItem.angle * 57.3} rightDot=${chosenItem.rightDot}`);
    };

    if (intent === 'right') {
        const rightLinks = scored
            .filter(s => String(s.edge.highway || '').endsWith('_link') && s.rightDot > 0.15 && s.fwdDot > -0.5)
            .sort((a, b) => b.rightDot - a.rightDot);
        if (rightLinks.length) {
            logTurnChoice(rightLinks[0]);
            logIntentPick('pickNextEdge:rightLink', rightLinks[0]);
            if (consumeIntent) setTurnIntent('straight', 'pickNextEdge:rightLink');
            return rightLinks[0];
        }
    }

    if (window.AutoAudit && window.AutoAudit.active && Array.isArray(autoRouteNodes) && autoRouteNodes.length >= 2) {
        const rIdx = autoRouteNodes[autoRouteIndex] === currId ? autoRouteIndex : autoRouteNodes.indexOf(currId);
        if (rIdx >= 0 && rIdx + 1 < autoRouteNodes.length) {
            const targetNextId = autoRouteNodes[rIdx + 1];
            const routeHit = scored.find(s => s.edge.to === targetNextId);
            if (routeHit) {
                logTurnChoice(routeHit);
                logIntentPick('pickNextEdge:autoRoute', routeHit);
                if (consumeIntent) setTurnIntent('straight', 'pickNextEdge:autoRoute');
                return routeHit;
            }
        }
    }

    if (intent === 'right') {
        const ro = scored
            .filter(s => s.rightDot > 0.42 && s.fwdDot > -0.5)
            .sort((a, b) => b.rightDot - a.rightDot);
        if (ro.length) {
            logTurnChoice(ro[0]);
            logIntentPick('pickNextEdge:right', ro[0]);
            if (consumeIntent) setTurnIntent('straight', 'pickNextEdge:right');
            return ro[0];
        }
    }

    if (intent === 'left') {
        const lo = scored
            .filter(s => s.rightDot < -0.42 && s.fwdDot > -0.5)
            .sort((a, b) => a.rightDot - b.rightDot);
        if (lo.length) {
            logTurnChoice(lo[0]);
            logIntentPick('pickNextEdge:left', lo[0]);
            if (consumeIntent) setTurnIntent('straight', 'pickNextEdge:left');
            return lo[0];
        }
    }

    if (intent === 'right') {
        const nonLeft = scored.filter(s => s.rightDot >= -0.15).sort((a, b) => b.fwdDot - a.fwdDot);
        if (nonLeft.length) {
            logTurnChoice(nonLeft[0]);
            return nonLeft[0];
        }
    }
    if (intent === 'left') {
        const nonRight = scored.filter(s => s.rightDot <= 0.15).sort((a, b) => b.fwdDot - a.fwdDot);
        if (nonRight.length) {
            logTurnChoice(nonRight[0]);
            return nonRight[0];
        }
    }

    if (intent === 'straight' || !intent) {
        const curName = (typeof currentEdge !== 'undefined' && currentEdge && currentEdge.name)
            ? String(currentEdge.name).trim().toLowerCase()
            : '';
        const hasFullCont = scored.some(s => s.contDepth >= 2 && s.fwdDot > 0.25);
        const hasAnyCont = scored.some(s => s.contDepth >= 1 && s.fwdDot > 0.25);
        const straightScore = (s) => {
            const sName = s.edge && s.edge.name ? String(s.edge.name).trim().toLowerCase() : '';
            let sc = s.fwdDot;
            if (hasFullCont && s.contDepth < 2) sc -= (s.contDepth === 0 ? 2.0 : 0.85);
            else if (hasAnyCont && s.contDepth === 0) sc -= 2.0;
            if (s.edge && s.edge.isOneway && s.fwdDot > 0.45) sc += 0.08;
            if (curName && sName === curName && s.fwdDot > 0.35) sc += 0.18;
            if (String(s.edge && s.edge.highway || '').endsWith('_link')) sc -= 0.12;
            return sc;
        };
        scored.sort((a, b) => {
            if (a.contDepth === b.contDepth && a.fwdDot > 0.5 && b.fwdDot > 0.5 && Math.abs(a.fwdDot - b.fwdDot) < 0.12) {
                const aOneway = a.edge && a.edge.isOneway ? 1 : 0;
                const bOneway = b.edge && b.edge.isOneway ? 1 : 0;
                if (aOneway !== bOneway) return bOneway - aOneway;
                if (Math.abs(b.rightDot - a.rightDot) > 0.03) return b.rightDot - a.rightDot;
            }
            return straightScore(b) - straightScore(a);
        });
        logTurnChoice(scored[0]);
        return scored[0];
    }

    scored.sort((a, b) => b.fwdDot - a.fwdDot);
    logTurnChoice(scored[0]);
    return scored[0];
}

function checkMandatoryDirectionViolation(prevNode, currNode, approachEdge, maneuver, latOff) {
    if (!prevNode || !currNode || !maneuver) return;
    const outBranches = (currNode.neighbors || []).filter(n => n.to !== prevNode.id).length;
    const totalBranches = (currNode.neighbors ? currNode.neighbors.length : 0) + (currNode.incoming ? currNode.incoming.length : 0);
    if (outBranches < 2 && totalBranches < 3) return;

    let violated = false;
    const approachH = Math.atan2(currNode.x - prevNode.x, currNode.z - prevNode.z);
    const sy = Math.sin(approachH), cy = Math.cos(approachH);

    if (Array.isArray(window.mandatorySigns) && window.mandatorySigns.length > 0) {
        const allowedMap = {
            mandatory_straight: ['straight'],
            mandatory_left: ['left'],
            mandatory_right: ['right'],
            mandatory_straight_left: ['straight', 'left'],
            mandatory_straight_right: ['straight', 'right'],
            mandatory_left_right: ['left', 'right']
        };
        let bestSign = null, bestD = 28;
        for (let i = 0; i < window.mandatorySigns.length; i++) {
            const ms = window.mandatorySigns[i];
            if (!ms || !allowedMap[ms.type]) continue;
            const d = Math.hypot(ms.x - currNode.x, ms.z - currNode.z);
            if (d > bestD) continue;
            if (ms.azimut !== null && ms.azimut !== undefined) {
                const rad = ms.azimut * Math.PI / 180;
                if (sy * Math.sin(rad) + cy * (-Math.cos(rad)) < 0.4) continue;
            }
            bestD = d;
            bestSign = ms;
        }
        if (bestSign && !allowedMap[bestSign.type].includes(maneuver)) {
            violated = true;
        }
    }

    if (!violated && approachEdge && Array.isArray(approachEdge.resolvedTurnLanes) && approachEdge.resolvedTurnLanes.length > 0) {
        const lanes = approachEdge.resolvedTurnLanes;
        const band = typeof getApproachBand === 'function'
            ? getApproachBand(approachEdge)
            : (approachEdge.isOneway
                ? { minR: -(approachEdge.width || 7) * 0.36, maxR: (approachEdge.width || 7) * 0.36 }
                : { minR: (approachEdge.width || 7) * 0.06, maxR: (approachEdge.width || 7) * 0.44 });
        const halfW = (approachEdge.width || 7.0) * 0.5;
        const safeMinR = Math.max(-halfW + 0.35, band.minR);
        const safeMaxR = Math.min(halfW - 0.35, band.maxR);
        const laneSpan = Math.max(0.5, safeMaxR - safeMinR);
        const rawLaneIdx = Math.floor(((latOff - safeMinR) / laneSpan) * lanes.length);
        const laneIdx = Math.max(0, Math.min(lanes.length - 1, rawLaneIdx));
        const tokens = String(lanes[laneIdx] || '').split(';').map(t => t.trim()).filter(Boolean);
        const onlyThrough = tokens.length > 0 && tokens.every(t => t === 'through' || t === 'straight');
        if (onlyThrough && (maneuver === 'left' || maneuver === 'right')) {
            violated = true;
        }
    }

    if (violated) {
        reportExamViolation('critical', 'MANDATORY_DIRECTION_VIOLATION', 'Zorunlu yön levhası veya şerit oku ihlal edildi! (StVO § 41)');
    }
}

function getOncomingThreatForLeftTurn(currNode, playerHeading) {
    if (!currNode || typeof trafficCars === 'undefined' || !trafficCars.length) return null;
    let closest = null;
    for (let i = 0; i < trafficCars.length; i++) {
        const npc = trafficCars[i];
        if (!npc || !npc.group || !npc.group.visible || !npc.edge) continue;
        const npcSpeed = npc.currentSpeed !== undefined ? npc.currentSpeed : (npc.speed || 0);
        if (npcSpeed <= 1.2) continue;

        const dx = currNode.x - npc.group.position.x;
        const dz = currNode.z - npc.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 4 || dist > 32) continue;

        let npcHeading = npc.group.rotation.y;
        if (npc.fromId && npc.toId && roadGraph.has(npc.fromId) && roadGraph.has(npc.toId)) {
            const fnN = roadGraph.get(npc.fromId);
            const tnN = roadGraph.get(npc.toId);
            npcHeading = Math.atan2(tnN.x - fnN.x, tnN.z - fnN.z);
        }

        if (Math.abs(normalizeAngle(npcHeading - (playerHeading + Math.PI))) >= 0.65) continue;

        const dot = Math.sin(npcHeading) * (dx / dist) + Math.cos(npcHeading) * (dz / dist);
        if (dot <= 0.5) continue;

        if (!closest || dist < closest.dist) {
            closest = { npc, dist };
        }
    }
    return closest;
}

function startCornerTurn(prevNode, currNode, nextEdge, angleDiff) {
    const isLinkTurn = String(nextEdge.highway || '').endsWith('_link') && Math.abs(angleDiff) > 0.15;
    const isR = angleDiff < -0.42 || (isLinkTurn && angleDiff < -0.15);
    const isL = angleDiff > 0.42 || (isLinkTurn && angleDiff > 0.15);
    if (!isR && !isL) { activeTurnAnim = null; return; }
    const nn = roadGraph.get(nextEdge.to);
    if (!prevNode || !currNode || !nn) { activeTurnAnim = null; return; }

    const sh = Math.atan2(currNode.x - prevNode.x, currNode.z - prevNode.z);
    let hasProtectedGreenLeft = false;
    let hasOncomingYieldThreat = false;
    if (isR) {
        if (window.AutoAudit && window.AutoAudit.active) window.AutoAudit.recordManeuver('rightTurns');
        if (isFreeTrafficEnabled() && window.Cyclists && typeof window.Cyclists.getThreatForRightTurn === 'function') {
            const cycThreat = window.Cyclists.getThreatForRightTurn(car.position, car.rotation.y);
            if (cycThreat) {
                reportExamViolation('critical', 'CYCLIST_YIELD_VIOLATION', 'Sağa dönerken düz giden bisikletliye yol vermediniz! (StVO § 9 Abs. 3)');
            }
        }
    }
    if (isL) {
        if (window.AutoAudit && window.AutoAudit.active) window.AutoAudit.recordManeuver('leftTurns');
        const threat = getOncomingThreatForLeftTurn(currNode, sh);
        const tlLeft = typeof getNearestTrafficLight === 'function' ? getNearestTrafficLight(currNode, 25) : null;
        hasProtectedGreenLeft = !!(tlLeft && tlLeft.state && tlLeft.state.arrowLeft === 'green');
        if (threat && !hasProtectedGreenLeft) {
            hasOncomingYieldThreat = true;
            if (threat.dist < 22) {
                reportExamViolation('critical', 'ONCOMING_YIELD_VIOLATION', 'Sola dönerken karşıdan gelen araca (Gegenverkehr) yol vermediniz! (StVO § 9(3))');
            }
        }
    }

    laneIndexFromRight = 0;
    forceLeftPass = false;
    const fromX = car.position.x;
    const fromZ = car.position.z;
    const computeEndPt = (eA, eB, eEdge, eDist) => {
        const hE = Math.atan2(eB.x - eA.x, eB.z - eA.z);
        const offE = onAuxAccelLane && eEdge.highway === 'motorway'
            ? ((eEdge.width || 9.6) * 0.5) + 1.6
            : getTargetLaneOffset(eEdge, 'straight', 99);
        return {
            h: hE,
            off: offE,
            x: eA.x + Math.sin(hE) * eDist - Math.cos(hE) * offE,
            z: eA.z + Math.cos(hE) * eDist + Math.sin(hE) * offE
        };
    };

    let endFromId = currNode.id;
    let endToId = nextEdge.to;
    let endEdge = nextEdge;
    let endNodeA = currNode;
    let endNodeB = nn;
    let exitDist = Math.min((endEdge.len || 14) * 0.75, isR ? 8.0 : 10.0);
    let endPt = computeEndPt(endNodeA, endNodeB, endEdge, exitDist);
    let toLatFromStart = (endPt.x - fromX) * (-Math.cos(sh)) + (endPt.z - fromZ) * Math.sin(sh);

    if ((isR && toLatFromStart < 0.35) || (isL && toLatFromStart > -0.35)) {
        let walkedLen = endEdge.len || 0;
        let curH = endPt.h;
        for (let hop = 0; hop < 3 && walkedLen < 26; hop++) {
            const nbs = (endNodeB.neighbors || []).filter(ne => ne && ne.to !== endFromId && roadGraph.has(ne.to));
            if (nbs.length === 0) break;
            let bestNb = null, bestDiff = Infinity;
            for (let i = 0; i < nbs.length; i++) {
                const candNode = roadGraph.get(nbs[i].to);
                const nh = Math.atan2(candNode.x - endNodeB.x, candNode.z - endNodeB.z);
                const d = Math.abs(shortestAngleDiff(curH, nh));
                if (d < bestDiff) { bestDiff = d; bestNb = nbs[i]; }
            }
            if (!bestNb) break;
            const nextNodeB = roadGraph.get(bestNb.to);
            endFromId = endNodeB.id;
            endToId = bestNb.to;
            endEdge = bestNb;
            endNodeA = endNodeB;
            endNodeB = nextNodeB;
            const remBudget = Math.max(4.0, 26 - walkedLen);
            exitDist = Math.min((endEdge.len || 12) * 0.75, remBudget);
            endPt = computeEndPt(endNodeA, endNodeB, endEdge, exitDist);
            toLatFromStart = (endPt.x - fromX) * (-Math.cos(sh)) + (endPt.z - fromZ) * Math.sin(sh);
            walkedLen += endEdge.len || 0;
            curH = endPt.h;
            if ((isR && toLatFromStart >= 0.4) || (isL && toLatFromStart <= -0.4)) break;
        }
    }

    const eh = endPt.h;
    const endOff = endPt.off;
    const toX = endPt.x;
    const toZ = endPt.z;
    const startY = currentEdge?.y2 ?? currentEdge?.yOffset ?? 0.12;
    const endY = endEdge.y1 ?? endEdge.yOffset ?? startY;

    const d1x = Math.sin(sh), d1z = Math.cos(sh);
    const d2x = Math.sin(eh), d2z = Math.cos(eh);
    const dxFT = toX - fromX, dzFT = toZ - fromZ;
    const det = d1x * d2z - d1z * d2x;

    // Kesişim geçersiz/paralel/aşırı uzaksa P0'dan inDir doğrultusunda ilerleyen güvenli nokta seç (asla merkez düğüme çekme)
    const fallbackFwd = Math.min(8.0, Math.max(2.5, Math.hypot(dxFT, dzFT) * 0.45));
    let ctrlX = fromX + d1x * fallbackFwd;
    let ctrlZ = fromZ + d1z * fallbackFwd;
    if (Math.abs(det) > 1e-3) {
        const t1 = (dxFT * d2z - dzFT * d2x) / det;
        const t2 = (d1x * dzFT - d1z * dxFT) / det;
        const ix = fromX + t1 * d1x;
        const iz = fromZ + t1 * d1z;
        if (
            Number.isFinite(ix) && Number.isFinite(iz) &&
            t1 > 0.5 && t2 > 0.5 &&
            Math.hypot(ix - fromX, iz - fromZ) <= 22 &&
            Math.hypot(ix - toX, iz - toZ) <= 22
        ) {
            ctrlX = ix;
            ctrlZ = iz;
        }
    }
    // Ters yöne kırılma koruması: sağa dönüşte sola, sola dönüşte sağa savuracak kontrol noktasını şerit teğetine kilitle
    const ctrlLatFromStart = (ctrlX - fromX) * (-Math.cos(sh)) + (ctrlZ - fromZ) * Math.sin(sh);
    if ((isR && ctrlLatFromStart < 0) || (isL && ctrlLatFromStart > 0)) {
        const projFwd = Math.max(1.5, (ctrlX - fromX) * d1x + (ctrlZ - fromZ) * d1z);
        ctrlX = fromX + d1x * projFwd;
        ctrlZ = fromZ + d1z * projFwd;
    }

    const refSpeed = isR ? 3.4 : 4.2;
    const maxSpeed = isR ? 4.2 : 5.0;
    if (hasOncomingYieldThreat) {
        if (targetSpeed > 1.8) targetSpeed = 1.8;
        if (speed > 2.2) speed = 2.2;
    } else {
        if (targetSpeed > refSpeed) targetSpeed = refSpeed;
        if (speed > maxSpeed) speed = maxSpeed;
    }

    const arcLen = Math.hypot(ctrlX - fromX, ctrlZ - fromZ) + Math.hypot(toX - ctrlX, toZ - ctrlZ);
    const duration = Math.max(0.75, arcLen / refSpeed);

    activeTurnAnim = {
        type: 'bezier',
        turnDir: isR ? 'right' : 'left',
        currNode,
        nextEdge,
        endFromId,
        endToId,
        endEdge,
        endNodeA,
        hasProtectedGreenLeft,
        fromX, fromZ,
        ctrlX, ctrlZ,
        toX, toZ,
        startHeading: sh,
        endHeading: eh,
        exitDist,
        endOff,
        startY,
        endY,
        refSpeed,
        t: 0,
        duration
    };
    if (hasOncomingYieldThreat) {
        showPriorityBanner('left_turn_yield');
    }
    logTurnEvent('TURN_START', {
        type: activeTurnAnim.type || 'bezier',
        isRight: isR,
        angleDeg: +(angleDiff * 57.3).toFixed(1),
        R: null,
        dur: +activeTurnAnim.duration.toFixed(2),
        spd: +speed.toFixed(1),
        startJumpM: +Math.hypot(car.position.x - fromX, car.position.z - fromZ).toFixed(2)
    });
    if (typeof showWarning === 'function') {
        showWarning(isR
            ? _t('hud.turnRightSpeed', { speed: 12 })
            : _t('hud.turnLeftSpeed', { speed: 15 }));
    }
}

// 6. Başlatma & Animasyon Döngüsü
initBirds();
if (isFreeTrafficEnabled() && typeof initTrafficPool === 'function') initTrafficPool();
try {
    const savedScenario = sessionStorage.getItem('hamburg_sim_scenario');
    if (savedScenario) {
        const sEl = document.getElementById('scenario-select');
        if (sEl && [...sEl.options].some(o => o.value === savedScenario)) sEl.value = savedScenario;
        if (savedScenario === 'free_drive') setTrafficEnabled(false);
    }
} catch (e) {}
initCarAndBusModels();
let shouldSkipLobby = false;
let pendingCustomLoc = null;
try {
    const rawPendingCustom = sessionStorage.getItem('hamburgSim_pendingCustomLoc');
    if (rawPendingCustom) {
        sessionStorage.removeItem('hamburgSim_pendingCustomLoc');
        const parsed = JSON.parse(rawPendingCustom);
        if (parsed && Number.isFinite(Number(parsed.lat)) && Number.isFinite(Number(parsed.lon))) {
            pendingCustomLoc = parsed;
        }
    }
} catch (e) {
    pendingCustomLoc = null;
}
try {
    shouldSkipLobby = sessionStorage.getItem('hamburgSim_skipLobby') === '1' || sessionStorage.getItem('hamburg_sim_load_map_now') === '1';
    sessionStorage.removeItem('hamburgSim_skipLobby');
    sessionStorage.removeItem('hamburg_sim_load_map_now');
} catch (e) {}

if (pendingCustomLoc) {
    const pLat = Number(pendingCustomLoc.lat);
    const pLon = Number(pendingCustomLoc.lon);
    const pRad = String(pendingCustomLoc.radius || '1.0');
    const pName = String(pendingCustomLoc.name || '').trim();
    const isSupPending = pendingCustomLoc.mode === 'superman';
    const presetSel = document.getElementById('region-preset');
    if (presetSel) presetSel.value = 'custom_address';
    const latEl = document.getElementById('coord-lat');
    const lonEl = document.getElementById('coord-lon');
    if (latEl) latEl.value = String(pLat);
    if (lonEl) lonEl.value = String(pLon);
    const radMain = document.getElementById('region-radius');
    const radModal = document.getElementById('custom-loc-radius');
    if (radMain) radMain.value = pRad;
    if (radModal) radModal.value = pRad;
    window._autoEnterSupermanAfterLoad = isSupPending;
    closeGameMenu();
    if (typeof window.closeCustomLocationModal === 'function') window.closeCustomLocationModal();
    if (window.updateLobbyFlowUI) window.updateLobbyFlowUI();
    loadRegionFromServer({
        keepMenuOpen: false,
        targetRegionKey: `custom:${pName}:${pLat.toFixed(5)},${pLon.toFixed(5)}:${pRad}`,
        resolvedAddress: {
            lat: pLat,
            lon: pLon,
            label: pName
        }
    });
} else if (shouldSkipLobby) {
    try {
        const savedKey = sessionStorage.getItem('hamburgSim_activeRegionKey');
        const savedRad = sessionStorage.getItem('hamburgSim_activeRadius');
        if (savedKey) {
            const coordsEntry = Object.entries(PRESET_REGION_FILES).find(([, k]) => k === savedKey);
            if (coordsEntry) {
                const coordsStr = coordsEntry[0];
                const presetSel = document.getElementById('region-preset');
                if (presetSel) presetSel.value = coordsStr;
                const [sLat, sLon] = coordsStr.split(',');
                const latEl = document.getElementById('coord-lat');
                const lonEl = document.getElementById('coord-lon');
                if (latEl) latEl.value = sLat;
                if (lonEl) lonEl.value = sLon;
                const grid = document.getElementById('region-btn-grid');
                if (grid) {
                    grid.querySelectorAll('.region-grid-btn').forEach(b => {
                        b.classList.toggle('active', b.getAttribute('data-coords') === coordsStr);
                    });
                }
            }
        }
        const radEl = document.getElementById('region-radius');
        if (radEl) {
            radEl.value = (savedRad && ['0.5', '1.0', '1.5', '2.0', '2.5', '3.0'].includes(savedRad)) ? savedRad : '1.0';
        }
    } catch (e) {}
    closeGameMenu();
    if (window.updateLobbyFlowUI) window.updateLobbyFlowUI();
    fetchOSMData().then(() => {
        window._hasLoadedWorldMap = true;
        return fetchHamburgSigns();
    }).finally(() => {
        hideLoading();
        try { sessionStorage.removeItem('hamburgSim_pendingNavCorridor'); } catch (e) {}
        if (typeof window.populateNavStreets === 'function') window.populateNavStreets();
        try {
            const pendingNav = sessionStorage.getItem('hamburgSim_pendingNavDest');
            if (pendingNav) {
                sessionStorage.removeItem('hamburgSim_pendingNavDest');
                const navSel = document.getElementById('nav-dest-select');
                if (navSel && [...navSel.options].some(o => o.value === pendingNav)) {
                    navSel.value = pendingNav;
                    window.startNavToSelectedStreet();
                }
            }
        } catch (e) {}
    });
} else {
    hideLoading();
    if (window.ExamArena) {
        window.ExamArena.start({
            onPlayerPlaced: (h) => {
                speed = 0;
                targetSpeed = 0;
                camYaw = h;
                prevCarX = car.position.x;
                prevCarZ = car.position.z;
                prevCarYaw = h;
                setTurnIntent('straight');
                if (followCamera) {
                    camera.position.set(car.position.x - Math.sin(h) * 10, car.position.y + 4.5, car.position.z - Math.cos(h) * 10);
                    camera.lookAt(car.position.x, car.position.y + 1.5, car.position.z);
                }
            }
        });
    }
    openGameMenu(false);
}

const clock = new THREE.Clock();
let totalTime = 0;
let mobileFpsFrames = 0;
let mobileFpsElapsed = 0;
let mobilePixelRatioDropped = false;
let stopNodeCheckedId = null;
let stoppedAtStopNode = false;
let stoppedBeforeSignal = false;
let examSpeedingTimer = 0;
let lastSperrflaecheViolationTime = -999;
let lastZebraYieldViolationTime = -999;
let lastZebraOvertakeViolationTime = -999;

function toggleLeftTurnScenario() {
    if (window.PilotLeftTurnScenario && window.PilotLeftTurnScenario.active) {
        window.PilotLeftTurnScenario.stop();
        try { sessionStorage.removeItem('hamburg_sim_active_scenario'); } catch (e) {}
        return;
    }
    const sel = document.getElementById('scenario-select');
    if (sel) sel.value = 'left_turn_oststeinbeker';
    if (typeof window.loadSelectedScenario === 'function') {
        window.loadSelectedScenario();
    }
}

window.PilotLeftTurnScenario = (function () {
    const state = {
        active: false,
        cfg: null,
        timer: 0,
        phase: 'RED',
        centerNode: null,
        waitX: 0,
        waitZ: 0,
        enteredWaitPos: false,
        leftSignalUsed: false,
        redViolationReported: false,
        yieldViolationReported: false,
        missingSignalReported: false,
        completed: false,
        waitCrossGroup: null,
        npcs: [],
        overriddenLights: [],
        guideText: ''
    };

    function setGuide(text, borderCol = '#7c3aed') {
        if (state.guideText === text) return;
        state.guideText = text;
        const el = document.getElementById('scenario-guide-hud');
        if (!el) return;
        if (!text) {
            el.style.display = 'none';
            return;
        }
        el.innerText = text;
        el.style.borderColor = borderCol;
        el.style.display = 'block';
    }

    function setTrafficLightMain(tl, color) {
        if (!tl || !tl.mats) return;
        tl.manualOverride = true;
        if (!tl.state) tl.state = {};
        tl.state.main = color;
        tl.state.arrowLeft = 'off';
        tl.state.arrowRight = 'off';
        const r = color === 'red', y = color === 'yellow', g = color === 'green';
        if (tl.mats.red) tl.mats.red.color.setHex(r ? 0xff2222 : 0x330000);
        if (tl.mats.yellow) tl.mats.yellow.color.setHex(y ? 0xffbb00 : 0x332200);
        if (tl.mats.green) tl.mats.green.color.setHex(g ? 0x00ff55 : 0x003311);
        ['arrowRed', 'arrowYellow', 'arrowGreen'].forEach(k => {
            if (tl.mats[k]) tl.mats[k].color.setHex(0x111111);
        });
    }

    function findArmChain(centerNode, dirTargetX, dirTargetZ, preferName, maxBack = 60) {
        const incList = (centerNode.incoming || []).map(inc => {
            const fn = roadGraph.get(inc.from);
            const edge = fn ? (fn.neighbors || []).find(e => e.to === centerNode.id) : null;
            if (!fn || !edge) return null;
            const dx = centerNode.x - fn.x, dz = centerNode.z - fn.z;
            const len = Math.hypot(dx, dz) || 1;
            const dot = (dx / len) * dirTargetX + (dz / len) * dirTargetZ;
            const nameMatch = preferName && edge.name && String(edge.name).toLowerCase().includes(preferName.toLowerCase()) ? 1 : 0;
            return { fn, edge, dot, nameMatch };
        }).filter(Boolean).sort((a, b) => (b.nameMatch - a.nameMatch) || (b.dot - a.dot));

        if (!incList.length) return [];
        const chain = [{ fromNode: incList[0].fn, toNode: centerNode, edge: incList[0].edge }];
        let total = incList[0].edge.len || 10;
        let cur = incList[0].fn;
        const seen = new Set([centerNode.id, cur.id]);
        while (total < maxBack) {
            const curH = Math.atan2(chain[chain.length - 1].toNode.x - cur.x, chain[chain.length - 1].toNode.z - cur.z);
            let best = null, bestDiff = 0.65;
            for (const inc of (cur.incoming || [])) {
                if (seen.has(inc.from)) continue;
                const pfn = roadGraph.get(inc.from);
                const pe = pfn ? (pfn.neighbors || []).find(e => e.to === cur.id) : null;
                if (!pfn || !pe) continue;
                const ph = Math.atan2(cur.x - pfn.x, cur.z - pfn.z);
                const diff = Math.abs(normalizeAngle(ph - curH));
                if (diff < bestDiff) { bestDiff = diff; best = { fromNode: pfn, toNode: cur, edge: pe }; }
            }
            if (!best) break;
            chain.unshift(best);
            seen.add(best.fromNode.id);
            total += best.edge.len || 10;
            cur = best.fromNode;
        }
        return chain;
    }

    function findOutArm(centerNode, dirTargetX, dirTargetZ, preferName) {
        const outs = (centerNode.neighbors || []).map(edge => {
            const tn = roadGraph.get(edge.to);
            if (!tn) return null;
            const dx = tn.x - centerNode.x, dz = tn.z - centerNode.z;
            const len = Math.hypot(dx, dz) || 1;
            const dot = (dx / len) * dirTargetX + (dz / len) * dirTargetZ;
            const nameMatch = preferName && edge.name && String(edge.name).toLowerCase().includes(preferName.toLowerCase()) ? 1 : 0;
            return { fromNode: centerNode, toNode: tn, edge, dot, nameMatch };
        }).filter(Boolean).sort((a, b) => (b.nameMatch - a.nameMatch) || (b.dot - a.dot));
        return outs.length ? outs[0] : null;
    }

    function samplePointsAlongChain(chain, distFromEnd) {
        let rem = Math.max(0, distFromEnd);
        for (let i = chain.length - 1; i >= 0; i--) {
            const seg = chain[i];
            const len = Math.max(0.1, seg.edge.len || 1);
            if (rem <= len || i === 0) {
                const edgeDistVal = Math.max(0, len - rem);
                return { seg, edgeDist: edgeDistVal };
            }
            rem -= len;
        }
        return null;
    }

    function stop() {
        state.active = false;
        if (state.waitCrossGroup && typeof scene !== 'undefined') {
            scene.remove(state.waitCrossGroup);
            state.waitCrossGroup.traverse(o => {
                if (o.geometry) o.geometry.dispose();
                if (o.material) o.material.dispose();
            });
            state.waitCrossGroup = null;
        }
        state.npcs.forEach(n => {
            if (n.group && typeof scene !== 'undefined') scene.remove(n.group);
        });
        state.npcs = [];
        state.overriddenLights.forEach(tl => { tl.manualOverride = false; });
        state.overriddenLights = [];
        setGuide('');
    }

    function start(cfg) {
        stop();
        if (typeof roadGraph === 'undefined' || roadGraph.size === 0 || !car) return;
        setTrafficEnabled(false);
        state.cfg = cfg || SCENARIO_CONFIGS.left_turn_oststeinbeker;
        const targetXZ = typeof latLonToXZ === 'function'
            ? latLonToXZ(state.cfg.lat, state.cfg.lon)
            : { x: 0, z: 0 };

        let bestNode = null, bestScore = Infinity;
        roadGraph.forEach(nd => {
            const deg = (nd.neighbors ? nd.neighbors.length : 0);
            if (deg < 2) return;
            const d = Math.hypot(nd.x - targetXZ.x, nd.z - targetXZ.z);
            const score = d - (deg >= 3 ? 12 : 0);
            if (score < bestScore) { bestScore = score; bestNode = nd; }
        });
        if (!bestNode) return;
        state.centerNode = bestNode;

        const southApproachChain = findArmChain(bestNode, 0, -1, state.cfg.approachStreet, 30);
        const northIncomingChain = findArmChain(bestNode, 0, 1, state.cfg.oncomingStreet, 65);
        const southExit = findOutArm(bestNode, 0, 1, state.cfg.approachStreet);
        const westExit = findOutArm(bestNode, -1, 0, state.cfg.targetLeftStreet);

        if (!southApproachChain.length) return;
        const playerSpawn = samplePointsAlongChain(southApproachChain, 13.5);
        if (playerSpawn) {
            const { seg, edgeDist: ed } = playerSpawn;
            currentFromId = seg.fromNode.id;
            currentToId = seg.toNode.id;
            currentEdge = seg.edge;
            edgeLength = Math.max(0.1, seg.edge.len || 1);
            edgeDist = ed;
            laneIndexFromRight = getMaxLaneIndex(seg.edge);
            currentLatOffset = getTargetLaneOffset(seg.edge, 'left', edgeLength - edgeDist);
            forceLeftPass = false;
            inAccelLane = false;
            onAuxAccelLane = false;
            activeTurnAnim = null;
            speed = 0;
            targetSpeed = 0;
            const h = Math.atan2(seg.toNode.x - seg.fromNode.x, seg.toNode.z - seg.fromNode.z);
            const ratio = edgeDist / edgeLength;
            const y1 = seg.edge.y1 ?? seg.edge.yOffset ?? 0.015;
            const y2 = seg.edge.y2 ?? y1;
            car.position.set(
                seg.fromNode.x + (seg.toNode.x - seg.fromNode.x) * ratio - Math.cos(h) * currentLatOffset,
                y1 + (y2 - y1) * ratio + 0.08,
                seg.fromNode.z + (seg.toNode.z - seg.fromNode.z) * ratio + Math.sin(h) * currentLatOffset
            );
            car.rotation.set(0, h, 0);
            camYaw = h;
            prevCarX = car.position.x;
            prevCarZ = car.position.z;
            prevCarYaw = h;
            if (followCamera) {
                camera.position.set(car.position.x - Math.sin(h) * 10, car.position.y + 4.5, car.position.z - Math.cos(h) * 10);
                camera.lookAt(car.position.x, car.position.y + 1.5, car.position.z);
            }
            setTurnIntent('straight');
            updateRoadHUD(seg.edge);
        }

        state.waitX = bestNode.x - 2.0;
        state.waitZ = bestNode.z + 2.0;
        const crossGrp = new THREE.Group();
        const crossMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, depthTest: true, depthWrite: false, transparent: true, opacity: 0.95 });
        for (const rotY of [Math.PI / 4, -Math.PI / 4]) {
            const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.30), crossMat);
            bar.rotation.x = -Math.PI / 2;
            bar.rotation.z = rotY;
            bar.position.set(state.waitX, 0.05, state.waitZ);
            bar.renderOrder = 3;
            crossGrp.add(bar);
        }
        scene.add(crossGrp);
        state.waitCrossGroup = crossGrp;

        state.overriddenLights = [];
        if (typeof trafficLights !== 'undefined') {
            trafficLights.forEach(tl => {
                if (tl && tl.x !== undefined && Math.hypot(tl.x - bestNode.x, tl.z - bestNode.z) < 35) {
                    setTrafficLightMain(tl, 'red');
                    state.overriddenLights.push(tl);
                }
            });
        }

        state.npcs = [];
        if (northIncomingChain.length && typeof window.createScenarioNpcMesh === 'function') {
            const northDirX = bestNode.x - northIncomingChain[0].fromNode.x;
            const northDirZ = bestNode.z - northIncomingChain[0].fromNode.z;
            const nLen = Math.hypot(northDirX, northDirZ) || 1;
            const nx = northDirX / nLen, nz = northDirZ / nLen;
            const nRightX = -nz, nRightZ = nx;
            const npcStartX = bestNode.x, npcStartZ = bestNode.z;
            const laneRightOff = 1.65;

            const specs = [
                { distNorth: 16, action: 'straight', modelIdx: 0 },
                { distNorth: 30, action: 'right', modelIdx: 1 },
                { distNorth: 46, action: 'straight', modelIdx: 2 }
            ];
            specs.forEach((sp, i) => {
                const grp = window.createScenarioNpcMesh(sp.modelIdx);
                const sx = npcStartX - nx * sp.distNorth + nRightX * laneRightOff;
                const sz = npcStartZ - nz * sp.distNorth + nRightZ * laneRightOff;
                grp.position.set(sx, 0.02, sz);
                const heading = Math.atan2(nx, nz);
                grp.rotation.y = heading;
                scene.add(grp);

                let outX = nx, outZ = nz;
                if (sp.action === 'right' && westExit) {
                    const wx = westExit.toNode.x - bestNode.x, wz = westExit.toNode.z - bestNode.z;
                    const wl = Math.hypot(wx, wz) || 1;
                    outX = wx / wl; outZ = wz / wl;
                } else if (southExit) {
                    const ex = southExit.toNode.x - bestNode.x, ez = southExit.toNode.z - bestNode.z;
                    const el = Math.hypot(ex, ez) || 1;
                    outX = ex / el; outZ = ez / el;
                }

                state.npcs.push({
                    id: i + 1,
                    group: grp,
                    action: sp.action,
                    progress: -sp.distNorth,
                    speed: 0,
                    nx, nz,
                    outX, outZ,
                    laneRightOff,
                    cleared: false
                });
            });
        }

        state.active = true;
        state.timer = 0;
        state.phase = 'RED';
        state.enteredWaitPos = false;
        state.leftSignalUsed = false;
        state.redViolationReported = false;
        state.yieldViolationReported = false;
        state.missingSignalReported = false;
        state.completed = false;
        state.guideText = '';
        setGuide('Sol şeritte sol sinyal ver (Q) ve kırmızı ışıkta dur çizgisinde bekle.', '#ef4444');
        showWarning(_t('hud.scenarioLeftReady'));
    }

    function notifyLeftSignal() {
        if (state.active) state.leftSignalUsed = true;
    }

    function update(dt) {
        if (!state.active || !state.centerNode || !car) return;
        state.timer += dt;
        if (turnIntent === 'left') state.leftSignalUsed = true;

        if (state.phase === 'RED' && state.timer >= 3.5) {
            state.phase = 'GREEN';
            state.overriddenLights.forEach(tl => setTrafficLightMain(tl, 'green'));
        }

        const cn = state.centerNode;
        const nowMs = performance.now();
        let allCleared = true;
        let oncomingThreat = false;

        for (let i = 0; i < state.npcs.length; i++) {
            const npc = state.npcs[i];
            if (npc.group.userData?.rightBlinkers) {
                const showBlink = npc.action === 'right' && !npc.cleared;
                updateSequentialBlinkers(npc.group.userData.rightBlinkers, showBlink, nowMs);
            }

            if (state.phase === 'RED') {
                npc.speed = 0;
            } else {
                const targetNpcSpd = npc.action === 'right' ? 5.6 : 7.0;
                npc.speed += (targetNpcSpd - npc.speed) * Math.min(1, 3.0 * dt);
                npc.progress += npc.speed * dt;
            }

            if (npc.progress < 0) {
                const rX = -npc.nz, rZ = npc.nx;
                npc.group.position.set(
                    cn.x + npc.nx * npc.progress + rX * npc.laneRightOff,
                    0.02,
                    cn.z + npc.nz * npc.progress + rZ * npc.laneRightOff
                );
                npc.group.rotation.y = Math.atan2(npc.nx, npc.nz);
            } else if (npc.action === 'right') {
                const rX = -npc.nz, rZ = npc.nx;
                const p0x = cn.x + rX * npc.laneRightOff, p0z = cn.z + rZ * npc.laneRightOff;
                const outRX = -npc.outZ, outRZ = npc.outX;
                const p2x = cn.x + npc.outX * 14 + outRX * npc.laneRightOff;
                const p2z = cn.z + npc.outZ * 14 + outRZ * npc.laneRightOff;
                const u = Math.min(1, npc.progress / 16);
                if (u < 1) {
                    const iu = 1 - u;
                    const cx = cn.x + rX * npc.laneRightOff + npc.nx * 5;
                    const cz = cn.z + rZ * npc.laneRightOff + npc.nz * 5;
                    const x = iu * iu * p0x + 2 * iu * u * cx + u * u * p2x;
                    const z = iu * iu * p0z + 2 * iu * u * cz + u * u * p2z;
                    const tx = 2 * iu * (cx - p0x) + 2 * u * (p2x - cx);
                    const tz = 2 * iu * (cz - p0z) + 2 * u * (p2z - cz);
                    npc.group.position.set(x, 0.02, z);
                    npc.group.rotation.y = Math.atan2(tx, tz);
                } else {
                    const extra = npc.progress - 16;
                    npc.group.position.set(p2x + npc.outX * extra, 0.02, p2z + npc.outZ * extra);
                    npc.group.rotation.y = Math.atan2(npc.outX, npc.outZ);
                }
            } else {
                const outRX = -npc.outZ, outRZ = npc.outX;
                npc.group.position.set(
                    cn.x + npc.outX * npc.progress + outRX * npc.laneRightOff,
                    0.02,
                    cn.z + npc.outZ * npc.progress + outRZ * npc.laneRightOff
                );
                npc.group.rotation.y = Math.atan2(npc.outX, npc.outZ);
            }

            if (npc.progress > 18) npc.cleared = true;
            if (npc.progress > 40) npc.group.visible = false;
            if (!npc.cleared) {
                allCleared = false;
                if (npc.progress > -28 && npc.progress < 12) oncomingThreat = true;
            }
        }

        if (state.completed) return;

        if (state.phase === 'RED' && !state.redViolationReported && car.position.z < cn.z + 5.2 && Math.abs(car.position.x - cn.x) < 12) {
            state.redViolationReported = true;
            setGuide('❌ Kırmızı ışık ihlali (Rotlichtverstoß)!', '#ef4444');
            showWarning(_t('hud.redLightViolation'));
            if (typeof reportExamViolation === 'function') {
                reportExamViolation('critical', 'RED_LIGHT', 'Kırmızı ışık ihlali (Rotlichtverstoß)!');
            }
            return;
        }

        const distToWait = Math.hypot(car.position.x - state.waitX, car.position.z - state.waitZ);
        if (state.phase === 'GREEN' && distToWait < 4.2) {
            state.enteredWaitPos = true;
        }

        if (!allCleared && oncomingThreat && !state.yieldViolationReported &&
            car.position.z < cn.z + 1.5 && car.position.x < cn.x + 2.5 && car.position.x > cn.x - 8.5) {
            state.yieldViolationReported = true;
            setGuide('❌ Vorfahrt missachtet (StVO § 9 Abs. 3) — Karşıdan gelen araca yol vermediniz!', '#ef4444');
            showWarning(_t('hud.oncomingViolation'));
            if (typeof reportExamViolation === 'function') {
                reportExamViolation('critical', 'LEFT_TURN_NO_YIELD', 'StVO § 9 Abs. 3: Karşıdan gelen araca yol verilmedi!');
            }
            return;
        }

        if (car.position.x < cn.x - 7.5 && Math.abs(car.position.z - cn.z) < 14) {
            if (!state.leftSignalUsed && !state.missingSignalReported) {
                state.missingSignalReported = true;
                showWarning(_t('hud.noLeftSignal'));
            }
            if (!state.redViolationReported && !state.yieldViolationReported && allCleared) {
                state.completed = true;
                setGuide('✅ Başarılı! StVO § 9 Abs. 3 sola dönüş manevrası hatasız tamamlandı.', '#22c55e');
                showWarning(_t('hud.leftTurnSuccess'));
                return;
            }
        }

        if (!state.redViolationReported && !state.yieldViolationReported) {
            if (state.phase === 'RED') {
                setGuide('Sol şeritte sol sinyal ver (Q) ve kırmızı ışıkta dur çizgisinde bekle.', '#ef4444');
            } else if (!state.enteredWaitPos && !allCleared) {
                setGuide('Yeşil yandı (oksuz)! Kavşak ortasındaki çarpıya (Warteposition) ilerle ve dur.', '#eab308');
            } else if (!allCleared) {
                setGuide('StVO § 9 Abs. 3: Karşıdan gelen düz ve sağa dönen araçlara yol ver!', '#f97316');
            } else {
                setGuide("Karşı yol boşaldı — Glinder Straße'ye sola dönüşü tamamla.", '#22c55e');
            }
        }
    }

    return {
        get active() { return state.active; },
        start,
        stop,
        update,
        notifyLeftSignal
    };
})();

window.stopAutoAuditVehicle = function stopAutoAuditVehicle() {
    isReverseKeyHeld = false;
    targetSpeed = 0;
    speed = 0;
    if (typeof setTurnIntent === 'function') setTurnIntent('straight');
};

let autoAuditPlannedEdge = null;
let autoAuditPlannedIntent = 'straight';
let autoAuditStopHoldTimer = 0;
let autoAuditLastStopNodeId = null;
let autoAuditRedStopNodeId = null;
let autoTargetNode = null;
let autoRouteNodes = [];
let autoRouteEdges = [];
let autoRouteIndex = 0;
let autoStuckTimer = 0;
const autoAuditRecentEdges = [];

function pushAutoRouteHeap(heap, item) {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p].d <= heap[i].d) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
    }
}

function popAutoRouteHeap(heap) {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        const n = heap.length;
        while (true) {
            let s = i;
            const l = 2 * i + 1, r = 2 * i + 2;
            if (l < n && heap[l].d < heap[s].d) s = l;
            if (r < n && heap[r].d < heap[s].d) s = r;
            if (s === i) break;
            [heap[i], heap[s]] = [heap[s], heap[i]];
            i = s;
        }
    }
    return top;
}

function planAutoAuditRoute(startNodeId, avoidPrevId = null) {
    autoTargetNode = null;
    autoRouteNodes = [];
    autoRouteEdges = [];
    autoRouteIndex = 0;

    if (!startNodeId || typeof roadGraph === 'undefined' || !roadGraph.has(startNodeId)) return false;
    const startNode = roadGraph.get(startNodeId);

    const dist = new Map([[startNodeId, 0]]);
    const prev = new Map();
    const prevEdge = new Map();
    const visited = new Set();
    const pq = [{ id: startNodeId, d: 0 }];
    const candidates = [];

    while (pq.length > 0) {
        const cur = popAutoRouteHeap(pq);
        if (visited.has(cur.id)) continue;
        visited.add(cur.id);

        const nd = roadGraph.get(cur.id);
        if (!nd) continue;

        if (cur.id !== startNodeId && (nd.neighbors || []).length > 0) {
            const bird = Math.hypot(nd.x - startNode.x, nd.z - startNode.z);
            const hasMajor = (nd.neighbors || []).some(e => ['primary', 'secondary', 'tertiary'].includes(e.highway));
            candidates.push({ node: nd, bird, cost: cur.d, hasMajor });
        }

        const nbs = nd.neighbors || [];
        for (let i = 0; i < nbs.length; i++) {
            const e = nbs[i];
            if (!e || !roadGraph.has(e.to)) continue;
            if (cur.id === startNodeId && avoidPrevId && e.to === avoidPrevId) continue;

            let w = Math.max(1, e.len || 10);
            if (['primary', 'secondary', 'tertiary'].includes(e.highway)) w *= 0.85;
            else if (e.highway === 'service' || e.highway === 'living_street') w *= 1.85;

            const ndCost = cur.d + w;
            if (ndCost < (dist.get(e.to) ?? Infinity)) {
                dist.set(e.to, ndCost);
                prev.set(e.to, cur.id);
                prevEdge.set(e.to, e);
                pushAutoRouteHeap(pq, { id: e.to, d: ndCost });
            }
        }
    }

    if (candidates.length === 0) return false;

    let pool = candidates.filter(c => c.bird >= 1000 && c.bird <= 1800);
    if (!pool.length) pool = candidates.filter(c => c.bird >= 1000);
    if (!pool.length) {
        candidates.sort((a, b) => b.bird - a.bird);
        pool = candidates.slice(0, 8);
    } else {
        const majorPool = pool.filter(c => c.hasMajor);
        if (majorPool.length >= 3) pool = majorPool;
        pool.sort((a, b) => Math.abs(a.bird - 1350) - Math.abs(b.bird - 1350));
        pool = pool.slice(0, 20);
    }

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    autoTargetNode = chosen.node;

    const nodesRev = [];
    const edgesRev = [];
    let step = autoTargetNode.id;
    while (step !== undefined) {
        nodesRev.push(step);
        const pe = prevEdge.get(step);
        if (pe) edgesRev.push(pe);
        step = prev.get(step);
    }
    autoRouteNodes = nodesRev.reverse();
    autoRouteEdges = edgesRev.reverse();
    autoRouteIndex = 0;

    const distM = Math.round(chosen.bird);
    if (window.AutoAudit && !window.AutoAudit.plannedRouteDistM) {
        window.AutoAudit.plannedRouteDistM = distM;
    }
    if (typeof showWarning === 'function') {
        showWarning(_t('hud.autoRoute', { km: (distM / 1000).toFixed(1) }));
    }
    return autoRouteNodes.length >= 2;
}

window.initAutoAuditRoute = function initAutoAuditRoute() {
    autoAuditPlannedEdge = null;
    autoAuditRecentEdges.length = 0;
    autoAuditRedStopNodeId = null;
    autoStuckTimer = 0;
    const startId = (typeof currentToId !== 'undefined' && currentToId)
        ? currentToId
        : (typeof currentEdge !== 'undefined' && currentEdge ? currentEdge.to : null);
    const prevId = typeof currentFromId !== 'undefined' ? currentFromId : null;
    if (!planAutoAuditRoute(startId, prevId) && typeof showWarning === 'function') {
        showWarning(_t('hud.autoAuditStart'));
    }
};

function updateAutoAuditDriver(dt) {
    if (!window.AutoAudit || !window.AutoAudit.active) {
        autoAuditPlannedEdge = null;
        autoAuditRecentEdges.length = 0;
        autoAuditRedStopNodeId = null;
        autoTargetNode = null;
        autoRouteNodes = [];
        autoRouteEdges = [];
        autoRouteIndex = 0;
        autoStuckTimer = 0;
        return;
    }
    if (!car || !currentFromId || !currentToId || !roadGraph.has(currentFromId) || !roadGraph.has(currentToId)) return;

    const pn = roadGraph.get(currentFromId);
    const cn = roadGraph.get(currentToId);
    const inH = Math.atan2(cn.x - pn.x, cn.z - pn.z);
    const sy = Math.sin(inH), cy = Math.cos(inH);
    const distToNode = Math.max(0, edgeLength - edgeDist);
    const inRoundabout = Boolean(currentEdge && currentEdge.isRoundabout);

    // Rota takibi: Hedefe ulaşıldıysa veya rotadan sapıldıysa >= 1000 m yeni hedef hesapla
    if (!autoTargetNode || autoRouteNodes.length < 2 || currentToId === autoTargetNode.id) {
        planAutoAuditRoute(currentToId, currentFromId);
    }
    let routeIdx = autoRouteNodes.indexOf(currentToId, Math.max(0, autoRouteIndex));
    if (routeIdx < 0) routeIdx = autoRouteNodes.indexOf(currentToId);
    if (routeIdx < 0 || routeIdx >= autoRouteNodes.length - 1) {
        planAutoAuditRoute(currentToId, currentFromId);
        routeIdx = autoRouteNodes.indexOf(currentToId);
    }
    if (routeIdx >= 0) autoRouteIndex = routeIdx;

    // 1. Yeni kenara geçildiyse hesaplanan rotadaki bir sonraki kenara göre turnIntent belirle
    if (autoAuditPlannedEdge !== currentEdge) {
        autoAuditPlannedEdge = currentEdge;
        autoAuditRecentEdges.push(`${currentFromId}->${currentToId}`);
        if (autoAuditRecentEdges.length > 4) autoAuditRecentEdges.shift();

        const nextRouteEdge = (routeIdx >= 0 && routeIdx < autoRouteEdges.length) ? autoRouteEdges[routeIdx] : null;
        const nextRouteNodeId = (routeIdx >= 0 && routeIdx + 1 < autoRouteNodes.length) ? autoRouteNodes[routeIdx + 1] : null;

        let allowed = ['straight', 'left', 'right'];
        if (Array.isArray(window.mandatorySigns) && window.mandatorySigns.length > 0) {
            const allowedMap = {
                mandatory_straight: ['straight'],
                mandatory_left: ['left'],
                mandatory_right: ['right'],
                mandatory_straight_left: ['straight', 'left'],
                mandatory_straight_right: ['straight', 'right'],
                mandatory_left_right: ['left', 'right']
            };
            let bestSign = null, bestD = 28;
            for (let i = 0; i < window.mandatorySigns.length; i++) {
                const ms = window.mandatorySigns[i];
                if (!ms || !allowedMap[ms.type]) continue;
                const d = Math.hypot(ms.x - cn.x, ms.z - cn.z);
                if (d > bestD) continue;
                if (ms.azimut !== null && ms.azimut !== undefined) {
                    const rad = ms.azimut * Math.PI / 180;
                    if (sy * Math.sin(rad) + cy * (-Math.cos(rad)) < 0.4) continue;
                }
                bestD = d;
                bestSign = ms;
            }
            if (bestSign) allowed = [...allowedMap[bestSign.type]];
        }

        if (cn.isRoundabout && !inRoundabout) {
            // Dönel kavşağa girerken sinyal verme
            autoAuditPlannedIntent = 'straight';
        } else if (inRoundabout && nextRouteEdge) {
            // Dönel kavşakta bir sonraki kenar çıkışsa sağ sinyal, devam ediyorsa düz
            autoAuditPlannedIntent = nextRouteEdge.isRoundabout ? 'straight' : 'right';
        } else if (nextRouteNodeId && roadGraph.has(nextRouteNodeId)) {
            const nnRoute = roadGraph.get(nextRouteNodeId);
            const routeAng = normalizeAngle(Math.atan2(nnRoute.x - cn.x, nnRoute.z - cn.z) - inH);
            const routeMv = routeAng > 0.30 ? 'left' : (routeAng < -0.30 ? 'right' : 'straight');
            if (allowed.includes(routeMv)) {
                autoAuditPlannedIntent = routeMv;
            } else {
                autoAuditPlannedIntent = allowed[0] || 'straight';
            }
        } else {
            // Rota yoksa zorluk puanlı yedek seçim
            const cands = (cn.neighbors || []).filter(e => e.to !== currentFromId && roadGraph.has(e.to));
            const scoredChoices = [];
            for (let i = 0; i < cands.length; i++) {
                const cand = cands[i];
                const nn = roadGraph.get(cand.to);
                if (!nn) continue;
                const ang = normalizeAngle(Math.atan2(nn.x - cn.x, nn.z - cn.z) - inH);
                const mv = ang > 0.30 ? 'left' : (ang < -0.30 ? 'right' : 'straight');
                if (!allowed.includes(mv)) continue;
                let score = 0;
                if (getNearestTrafficLight(nn, 25) || (typeof nodeSigns !== 'undefined' && nodeSigns.get(nn.id) === 'signal')) score += 4;
                if (cand.isRoundabout || nn.isRoundabout) score += 5;
                if (mv === 'left') score += 3;
                if (mv === 'right' && ['primary', 'secondary', 'tertiary'].includes(cand.highway)) score += 3;
                if (Array.isArray(window.sperrflaechen) && window.sperrflaechen.some(sf => Math.hypot(sf.x - cn.x, sf.z - cn.z) < 42)) score += 2;
                if (autoAuditRecentEdges.includes(`${cn.id}->${cand.to}`) || autoAuditRecentEdges.includes(`${cand.to}->${cn.id}`)) score -= 5;
                if (!(nn.neighbors || []).some(ne => ne.to !== cn.id)) score -= 12;
                scoredChoices.push({ mv, score: score + Math.random() * 0.2 });
            }
            scoredChoices.sort((a, b) => b.score - a.score);
            autoAuditPlannedIntent = scoredChoices.length ? scoredChoices[0].mv : (allowed[0] || 'straight');
        }

        // Şerit oku uyumu varsa doğru şeride geç
        if (currentEdge && Array.isArray(currentEdge.resolvedTurnLanes) && currentEdge.resolvedTurnLanes.length > 0 && !cn.isRoundabout) {
            const lanes = currentEdge.resolvedTurnLanes;
            const osmidx = Math.max(0, Math.min(lanes.length - 1, lanes.length - 1 - laneIndexFromRight));
            const tokens = String(lanes[osmidx] || '').split(';').map(t => t.trim()).filter(Boolean);
            const laneAllowed = tokens.includes(autoAuditPlannedIntent) || (autoAuditPlannedIntent === 'straight' && tokens.includes('through'));
            if (!laneAllowed) {
                const want = autoAuditPlannedIntent;
                const matchOsmIdx = lanes.findIndex(s => String(s || '').split(';').map(t => t.trim()).some(t => t === want || (want === 'straight' && t === 'through')));
                if (matchOsmIdx >= 0) {
                    const maxLi = typeof getMaxLaneIndex === 'function' ? getMaxLaneIndex(currentEdge) : (lanes.length - 1);
                    laneIndexFromRight = Math.max(0, Math.min(maxLi, lanes.length - 1 - matchOsmIdx));
                }
            }
        }
        if (turnIntent !== autoAuditPlannedIntent) setTurnIntent(autoAuditPlannedIntent);
    } else if (cn.isRoundabout && !inRoundabout) {
        if (turnIntent !== 'straight') setTurnIntent('straight');
    } else if (turnIntent !== autoAuditPlannedIntent && !activeTurnAnim && distToNode < 26) {
        setTurnIntent(autoAuditPlannedIntent);
    }

    // 2. Temel güvenli hız sınırı (%90 limit)
    const activeLim = typeof getActiveSpeedLimitKmh === 'function' ? getActiveSpeedLimitKmh(currentEdge) : (currentLimitKmh || 50);
    let desiredSpeed = Math.min((activeLim / 3.6) * 0.88, 12.5);
    if (inRoundabout) desiredSpeed = Math.min(desiredSpeed, 5.8);
    if (turnIntent !== 'straight' && distToNode < 22) desiredSpeed = Math.min(desiredSpeed, 4.4);
    if (activeTurnAnim) desiredSpeed = Math.min(desiredSpeed, activeTurnAnim.turnDir === 'right' ? 3.2 : 4.0);

    // 3. Öndeki NPC araç için güvenli takip mesafesi
    if (trafficEnabled && typeof trafficCars !== 'undefined') {
        const pFwdX = Math.sin(car.rotation.y), pFwdZ = Math.cos(car.rotation.y);
        for (let i = 0; i < trafficCars.length; i++) {
            const tc = trafficCars[i];
            if (!tc || !tc.group || !tc.group.visible || !tc.edge) continue;
            const dx = tc.group.position.x - car.position.x;
            const dz = tc.group.position.z - car.position.z;
            const fwd = dx * pFwdX + dz * pFwdZ;
            const lat = Math.abs(dx * (-pFwdZ) + dz * pFwdX);
            if (fwd > 0.2 && fwd < 16.0 && lat < 2.2) {
                if (fwd < 8.0) {
                    desiredSpeed = 0;
                } else {
                    desiredSpeed = Math.min(desiredSpeed, Math.max(0, (tc.currentSpeed || 0) * 0.9));
                }
                break;
            }
        }
    }

    // 4. Kırmızı ışık ve Grünpfeil duruşu
    const nodeSignHere = typeof nodeSigns !== 'undefined' ? nodeSigns.get(currentToId) : null;
    if (nodeSignHere === 'signal' && distToNode < 24) {
        const tl = getNearestTrafficLight(cn, 25);
        if (isSignalRedNearNode(cn)) {
            const canRightArrow = turnIntent === 'right' && tl && tl.state && tl.state.arrowRight === 'green';
            const canLeftArrow = turnIntent === 'left' && tl && tl.state && tl.state.arrowLeft === 'green';
            const canGrunpfeil = turnIntent === 'right' && tl && tl.config && tl.config.grunpfeil === true && stoppedBeforeSignal;
            if (!canRightArrow && !canLeftArrow && !canGrunpfeil) {
                if (distToNode < 14) {
                    desiredSpeed = 0;
                    if (speed < 0.25 && autoAuditRedStopNodeId !== currentToId) {
                        autoAuditRedStopNodeId = currentToId;
                        window.AutoAudit.recordManeuver('redLightStops');
                    }
                } else {
                    desiredSpeed = Math.min(desiredSpeed, 3.0);
                }
            }
        } else if ((turnIntent === 'left' || turnIntent === 'right') && tl && tl.state && tl.state.ped === 'green' && distToNode < 14) {
            const pedNow = typeof pedestrians !== 'undefined' && pedestrians.some(p => p.activeOnRoad && Math.hypot(p.zx - cn.x, p.zz - cn.z) < 28);
            if (pedNow) desiredSpeed = 0;
        }
    }

    // 5. STOP tabelası (Zeichen 206) tam duruşu
    const nearStop = nodeSignHere === 'stop' || (typeof hamburgPrioritySigns !== 'undefined' && hamburgPrioritySigns.some(s =>
        s.type === 'stop' && Math.hypot(s.x - car.position.x, s.z - car.position.z) < 20
    ));
    if (nearStop && distToNode < 16 && !stoppedAtStopNode) {
        if (autoAuditLastStopNodeId !== currentToId) {
            autoAuditLastStopNodeId = currentToId;
            autoAuditStopHoldTimer = 0.7;
        }
        desiredSpeed = 0;
    } else if (autoAuditStopHoldTimer > 0) {
        autoAuditStopHoldTimer = Math.max(0, autoAuditStopHoldTimer - dt);
        desiredSpeed = 0;
    }

    // 6. Sağa dönüşte bisikletli beklemesi
    if (turnIntent === 'right' && !inRoundabout && distToNode < 22 && distToNode > 0.3) {
        if (isFreeTrafficEnabled() && window.Cyclists && typeof window.Cyclists.getThreatForRightTurn === 'function') {
            const cycThreat = window.Cyclists.getThreatForRightTurn(car.position, car.rotation.y);
            if (cycThreat && distToNode < 18) {
                desiredSpeed = 0;
            }
        }
    }

    // 7. Sola dönüşte karşıdan gelen trafik (Gegenverkehr) beklemesi
    if ((turnIntent === 'left' && !inRoundabout && distToNode < 16) || (activeTurnAnim && activeTurnAnim.turnDir === 'left' && !activeTurnAnim.hasProtectedGreenLeft)) {
        const checkNode = activeTurnAnim ? activeTurnAnim.currNode : cn;
        const checkH = activeTurnAnim ? activeTurnAnim.startHeading : inH;
        const tlLeft = checkNode ? getNearestTrafficLight(checkNode, 25) : null;
        const protectedLeft = !!(tlLeft && tlLeft.state && tlLeft.state.arrowLeft === 'green');
        if (!protectedLeft && checkNode && getOncomingThreatForLeftTurn(checkNode, checkH)) {
            desiredSpeed = 0;
        }
    }

    // 8. Dönel kavşağa (Kreisverkehr) girişte içerideki araca yol ver
    if (!inRoundabout && cn.isRoundabout && distToNode < 22 && typeof trafficCars !== 'undefined') {
        const rbThreat = trafficCars.some(tc => {
            if (!tc || !tc.group || !tc.group.visible || !tc.edge || !tc.edge.isRoundabout) return false;
            if ((tc.currentSpeed || 0) <= 0.6) return false;
            const dx = cn.x - tc.group.position.x;
            const dz = cn.z - tc.group.position.z;
            const d = Math.hypot(dx, dz);
            if (d >= 22.0 || d < 0.5) return false;
            const dot = Math.sin(tc.group.rotation.y) * (dx / d) + Math.cos(tc.group.rotation.y) * (dz / d);
            return dot > 0.1;
        });
        if (rbThreat && distToNode < 16) desiredSpeed = 0;
    }

    // 9. Rechts vor Links / Yol Ver (Zeichen 205) kontrolü
    if (!inRoundabout && distToNode < 16 && (
        nodeSignHere === 'give_way' ||
        (hasIncomingTrafficFromRight(currentFromId, cn) && !mainRoadTypes.includes(currentEdge.highway) && nodeSignHere !== 'signal' && nodeSignHere !== 'priority' && nodeSignHere !== 'priority_once')
    )) {
        const rvlNpc = typeof trafficCars !== 'undefined' && trafficCars.some(tc => {
            if (!tc || !tc.group || !tc.group.visible || !tc.edge) return false;
            const d = Math.hypot(tc.group.position.x - cn.x, tc.group.position.z - cn.z);
            if (d > 26) return false;
            const rel = normalizeAngle(Math.atan2(tc.group.position.x - cn.x, tc.group.position.z - cn.z) - inH);
            return rel < -0.25 && rel > -2.5;
        });
        if (rvlNpc) desiredSpeed = 0;
    }

    // Çıkmaz sokak sonunda takılırsa sıfırla ki denetim devam etsin
    if (distToNode < 1.0 && speed < 0.1 && !(cn.neighbors || []).some(n => n.to !== currentFromId)) {
        resetCar();
        planAutoAuditRoute(currentToId, currentFromId);
        return;
    }

    // Bekleme kilidi çözümü: Kırmızı ışıkta değilken > 5.0s hareketsiz kalırsa önündeki 14m içindeki tıkayan NPC'yi > 80m uzağa taşı
    const waitingAtRedSignal = !!(nodeSignHere === 'signal' && distToNode < 22 && isSignalRedNearNode(cn));
    if (!waitingAtRedSignal && Math.abs(speed) < 0.3) {
        autoStuckTimer += dt;
        if (autoStuckTimer > 5.0) {
            if (typeof trafficCars !== 'undefined' && typeof respawnTrafficNearCar === 'function') {
                const pFwdX = Math.sin(car.rotation.y), pFwdZ = Math.cos(car.rotation.y);
                let clearedAny = false;
                for (let i = 0; i < trafficCars.length; i++) {
                    const tc = trafficCars[i];
                    if (!tc || !tc.group || !tc.group.visible) continue;
                    const dx = tc.group.position.x - car.position.x;
                    const dz = tc.group.position.z - car.position.z;
                    const fwd = dx * pFwdX + dz * pFwdZ;
                    const lat = Math.abs(dx * (-pFwdZ) + dz * pFwdX);
                    if (fwd > -0.5 && fwd < 14.0 && lat < 4.5) {
                        tc.stuckTimer = 0;
                        tc.centerStuckTimer = 0;
                        respawnTrafficNearCar(tc, 82 + (i % 3) * 12, 130);
                        clearedAny = true;
                    }
                }
                if (clearedAny && window.AutoAudit && window.AutoAudit.active) {
                    window.AutoAudit.recordDeadlock();
                }
            }
            autoStuckTimer = 0;
            autoAuditStopHoldTimer = 0;
        }
    } else {
        autoStuckTimer = 0;
    }

    isReverseKeyHeld = false;
    targetSpeed = desiredSpeed;
}

function reportExamViolation(severity, code, message) {
    if (window.SupermanMode && window.SupermanMode.active) return;
    if (window.AutoAudit && window.AutoAudit.active) {
        window.AutoAudit.recordViolation(code);
    }
    if (window.examSession && window.examSession.active && typeof window.recordExamError === 'function') {
        window.recordExamError(severity, code, message);
    }
}

function getNearestTrafficLight(tn, maxDist = 25) {
    if (!tn || typeof trafficLights === 'undefined' || !trafficLights.length) return null;
    let best = null, bestD = maxDist;
    for (let i = 0; i < trafficLights.length; i++) {
        const tl = trafficLights[i];
        if (tl.x === undefined || tl.z === undefined) continue;
        const d = Math.hypot(tl.x - tn.x, tl.z - tn.z);
        if (d < bestD) { bestD = d; best = tl; }
    }
    return best;
}

function isSignalRedNearNode(tn) {
    const tl = getNearestTrafficLight(tn, 25);
    if (!tl || !tl.state) return false;
    if (tl.state.main === 'blink_yellow') return false;
    return tl.state.main === 'red' || tl.state.main === 'red_yellow' || tl.state.main === 'blink_red';
}

function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (window.isSimulationPaused && window.isSimulationPaused()) {
        if (window.SfxEngine && typeof window.SfxEngine.update === 'function') {
            window.SfxEngine.update({ dt, mode: 'menu' });
        }
        if (typeof window.updateStreetLabels === 'function') window.updateStreetLabels(camera);
    renderer.render(scene, camera);
        return;
    }
    totalTime += dt;

    if (!mobilePixelRatioDropped && dt > 0 && (('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || /iPad|iPhone|iPod/i.test(navigator.userAgent))) {
        mobileFpsFrames += 1;
        mobileFpsElapsed += dt;
        if (mobileFpsElapsed >= 1.5) {
            const avgFps = mobileFpsFrames / mobileFpsElapsed;
            if (avgFps < 28 && renderer.getPixelRatio() > 1.0) {
                renderer.setPixelRatio(1.0);
                mobilePixelRatioDropped = true;
            }
            mobileFpsFrames = 0;
            mobileFpsElapsed = 0;
        }
    }

    atmosphere.update(dt, totalTime);
    roadsideCats.forEach(cat => {
        cat.tailPivot.rotation.z = Math.sin(totalTime * 3.2 + cat.phase) * 0.35;
        if (Math.hypot(car.position.x - cat.x, car.position.z - cat.z) < 32) {
            const ly = Math.atan2(car.position.x - cat.x, car.position.z - cat.z);
            cat.group.rotation.y += normalizeAngle(ly - cat.group.rotation.y) * Math.min(1, 5 * dt);
        }
    });
    crossingCats.forEach(c => {
        c.tailPivot.rotation.z = Math.sin(totalTime * 5 + c.phase) * 0.4;
        if (c.waitTimer > 0) { c.waitTimer -= dt; c.activeOnRoad = false; return; }
        const catFactor = window.NpcAI ? window.NpcAI.getCatFactor(c, car.position, speed) : 1;
        c.t += c.dir * c.speed * catFactor * dt;
        if (c.t >= 1) { c.t = 1; c.dir = -1; c.waitTimer = 2.5; }
        else if (c.t <= 0) { c.t = 0; c.dir = 1; c.waitTimer = 2.5; }
        c.group.position.set(c.startX + (c.endX - c.startX) * c.t, 0.08, c.startZ + (c.endZ - c.startZ) * c.t);
        c.group.rotation.y = Math.atan2((c.endX - c.startX) * c.dir, (c.endZ - c.startZ) * c.dir);
        const sw = Math.sin(totalTime * 11 + c.phase) * 0.45;
        if (c.leftLeg) c.leftLeg.rotation.x = sw;
        if (c.rightLeg) c.rightLeg.rotation.x = -sw;
        c.activeOnRoad = c.t > 0.14 && c.t < 0.86;
    });

    const blinkPhaseOn = Math.floor(totalTime * 2) % 2 === 0;
    trafficLights.forEach(tl => {
        if (tl._scenarioLocked) return;
        const cfg = tl.config || {};
        const mats = tl.mats || { red: tl.redMat, yellow: tl.yellowMat, green: tl.greenMat };
        const state = tl.state || (tl.state = { main: 'red', arrowRight: 'off', arrowLeft: 'off', ped: 'off', blinking: 'off' });

        if (cfg.blinking === 'yellow') {
            state.main = 'blink_yellow';
            state.blinking = 'yellow';
            state.ped = 'off';
            state.arrowRight = 'off';
            state.arrowLeft = 'off';
            if (mats.red) mats.red.color.setHex(0x330000);
            if (mats.yellow) mats.yellow.color.setHex(blinkPhaseOn ? 0xffcc00 : 0x332200);
            if (mats.green) mats.green.color.setHex(0x003300);
        } else if (cfg.blinking === 'red') {
            state.main = 'blink_red';
            state.blinking = 'red';
            state.ped = 'off';
            state.arrowRight = 'off';
            state.arrowLeft = 'off';
            if (mats.red) mats.red.color.setHex(blinkPhaseOn ? 0xff1111 : 0x330000);
            if (mats.yellow) mats.yellow.color.setHex(0x332200);
            if (mats.green) mats.green.color.setHex(0x003300);
        } else {
            state.blinking = 'off';
            const t = (totalTime + (cfg.phaseOffset !== undefined ? cfg.phaseOffset : (tl.offset || 0))) % 16;
            if (t < 7.0) {
                state.main = 'red';
                if (mats.red) mats.red.color.setHex(0xff1111);
                if (mats.yellow) mats.yellow.color.setHex(0x332200);
                if (mats.green) mats.green.color.setHex(0x003300);
            } else if (t < 8.5) {
                state.main = 'red_yellow';
                if (mats.red) mats.red.color.setHex(0xff1111);
                if (mats.yellow) mats.yellow.color.setHex(0xffcc00);
                if (mats.green) mats.green.color.setHex(0x003300);
            } else if (t < 14.0) {
                state.main = 'green';
                if (mats.red) mats.red.color.setHex(0x330000);
                if (mats.yellow) mats.yellow.color.setHex(0x332200);
                if (mats.green) mats.green.color.setHex(0x00ff44);
            } else {
                state.main = 'yellow';
                if (mats.red) mats.red.color.setHex(0x330000);
                if (mats.yellow) mats.yellow.color.setHex(0xffcc00);
                if (mats.green) mats.green.color.setHex(0x003300);
            }

            if (cfg.pedestrian) {
                const pedGreen = t >= 0.5 && t < 5.5;
                state.ped = pedGreen ? 'green' : 'red';
                if (mats.pedRed) mats.pedRed.color.setHex(pedGreen ? 0x330000 : 0xff1111);
                if (mats.pedGreen) mats.pedGreen.color.setHex(pedGreen ? 0x00ff44 : 0x003300);
            } else {
                state.ped = 'off';
            }

            if (cfg.bike) {
                const bikeGreen = state.main === 'green';
                if (mats.bikeRed) mats.bikeRed.color.setHex(bikeGreen ? 0x330000 : 0xff1111);
                if (mats.bikeGreen) mats.bikeGreen.color.setHex(bikeGreen ? 0x00ff44 : 0x003300);
            }

            const arrows = cfg.arrows || [];
            if (arrows.includes('right')) {
                const rState = (t >= 4.0 && t < 14.0) ? 'green' : (t >= 14.0 ? 'yellow' : 'red');
                state.arrowRight = rState;
                if (mats.arrowRed) mats.arrowRed.color.setHex(rState === 'red' ? 0xff1111 : 0x330000);
                if (mats.arrowYellow) mats.arrowYellow.color.setHex(rState === 'yellow' ? 0xffcc00 : 0x332200);
                if (mats.arrowGreen) mats.arrowGreen.color.setHex(rState === 'green' ? 0x00ff44 : 0x003300);
            } else {
                state.arrowRight = 'off';
            }
            if (arrows.includes('left')) {
                const lState = (t >= 10.5 && t < 14.5) ? 'green' : (t >= 14.5 ? 'yellow' : 'red');
                state.arrowLeft = lState;
                if (mats.arrowRed) mats.arrowRed.color.setHex(lState === 'red' ? 0xff1111 : 0x330000);
                if (mats.arrowYellow) mats.arrowYellow.color.setHex(lState === 'yellow' ? 0xffcc00 : 0x332200);
                if (mats.arrowGreen) mats.arrowGreen.color.setHex(lState === 'green' ? 0x00ff44 : 0x003300);
            } else {
                state.arrowLeft = 'off';
            }
        }
    });

    const blinkOn = Math.floor(totalTime * 2.4) % 2 === 0;
    busStops.forEach(st => {
        if (!st.hasBus || st.departState === 'gone') return;
        if (st.busGroup && st.departState !== 'pulling_out') {
            const dx = car.position.x - st.busX;
            const dz = car.position.z - st.busZ;
            const busFwd = dx * Math.sin(st.heading) + dz * Math.cos(st.heading);
            const busLat = Math.abs(dx * (-Math.cos(st.heading)) + dz * Math.sin(st.heading));
            if (busFwd < 0 && busFwd > -22 && busLat < 5.0 && speed < 1.5) {
                st.playerWaitTimer = (st.playerWaitTimer || 0) + dt;
                if (st.playerWaitTimer >= 4.0) {
                    st.busMode = 'departing';
                    st.departState = 'pulling_out';
                    st.autoDepartSpeed = 6.5;
                    st.autoDepartMax = 45;
                }
            }
        }
        const onHex = blinkOn ? 0xff9800 : 0x331800;
        if (st.busMode === 'hazard') {
            st.leftBlinkers.forEach(m => m.color.setHex(onHex));
            st.rightBlinkers.forEach(m => m.color.setHex(onHex));
        } else if (st.busMode === 'departing') {
            st.leftBlinkers.forEach(m => m.color.setHex(onHex));
            st.rightBlinkers.forEach(m => m.color.setHex(0x331800));
            if (st.departState === 'pulling_out' && st.busGroup) {
                st.departProgress += dt * (st.autoDepartSpeed || 4.8);
                const mr = Math.min(1, st.departProgress / 10);
                st.busX = st.baseBusX + Math.sin(st.heading) * st.departProgress + Math.cos(st.heading) * mr * 1.65;
                st.busZ = st.baseBusZ + Math.cos(st.heading) * st.departProgress - Math.sin(st.heading) * mr * 1.65;
                const roadNow = findNearestRoadInfo(st.busX, st.busZ);
                const busY = roadNow ? roadNow.y : (st.y || 0);
                st.busGroup.position.set(st.busX, busY + 0.08, st.busZ);
                st.busGroup.rotation.y = st.heading + Math.sin(mr * Math.PI) * 0.16;
                if (st.departProgress >= (st.autoDepartMax || 36)) { scene.remove(st.busGroup); st.busGroup = null; st.hasBus = false; st.departState = 'gone'; }
            }
        }
    });

    birds.forEach((b, idx) => {
        if (Math.hypot(b.centerX - car.position.x, b.centerZ - car.position.z) > 175) {
            const spreadAng = car.rotation.y + ((idx % 9) - 4) * 0.45;
            const distAhead = 55 + (idx * 17) % 85;
            b.centerX = car.position.x + Math.sin(spreadAng) * distAhead;
            b.centerZ = car.position.z + Math.cos(spreadAng) * distAhead;
        }
        const a = totalTime * b.speed + b.phase;
        b.group.position.set(b.centerX + Math.cos(a) * b.radius, b.height + Math.sin(totalTime * 1.3 + b.phase) * 1.4, b.centerZ + Math.sin(a) * b.radius);
        b.group.rotation.y = -a;
        const fl = Math.sin(totalTime * 7.5 + b.phase) * 0.55;
        b.leftWing.rotation.z = fl; b.rightWing.rotation.z = -fl;
    });

    syncTrafficVisibility();
    if (isFreeTrafficEnabled() && trafficEnabled && typeof trafficCars !== 'undefined' && typeof roadGraph !== 'undefined') {
        const playerHasPriorityAtJunction =
            (typeof currentPriorityState !== 'undefined' && (currentPriorityState === 'priority' || currentPriorityState === 'priority_once')) ||
            (typeof upcomingPriorityState !== 'undefined' && (upcomingPriorityState === 'priority' || upcomingPriorityState === 'priority_once'));

        const playerMustYieldAtJunction =
            (typeof currentPriorityState !== 'undefined' && (currentPriorityState === 'stop' || currentPriorityState === 'give_way')) ||
            (typeof upcomingPriorityState !== 'undefined' && (upcomingPriorityState === 'stop' || upcomingPriorityState === 'give_way'));

        function npcHasStopOrGiveWay(fn, tn, npcPos, fwdX, fwdZ) {
            if (!tn) return false;
            const isYieldType = (t) => t === 'stop' || t === 'give_way' || t === 'yield' || t === '205' || t === '206';
            if (typeof nodeSigns !== 'undefined') {
                if (isYieldType(nodeSigns.get(tn.id)) || (fn && isYieldType(nodeSigns.get(fn.id)))) return true;
            }
            if (typeof hamburgPrioritySigns !== 'undefined') {
                for (let i = 0; i < hamburgPrioritySigns.length; i++) {
                    const s = hamburgPrioritySigns[i];
                    if (!isYieldType(s.type)) continue;
                    if (Math.hypot(s.x - tn.x, s.z - tn.z) > 28) continue;
                    const sdx = s.x - npcPos.x;
                    const sdz = s.z - npcPos.z;
                    const sFwd = sdx * fwdX + sdz * fwdZ;
                    const sLat = Math.abs(sdx * (-fwdZ) + sdz * fwdX);
                    if (sFwd > -6 && sFwd < 28 && sLat < 12) return true;
                }
            }
            return false;
        }

        function npcHasPrioritySign(tn, npcHeading) {
            if (!tn) return false;
            if (typeof nodeSigns !== 'undefined' && (nodeSigns.get(tn.id) === 'priority' || nodeSigns.get(tn.id) === 'priority_once')) return true;
            if (typeof hamburgPrioritySigns !== 'undefined') {
                for (let i = 0; i < hamburgPrioritySigns.length; i++) {
                    const s = hamburgPrioritySigns[i];
                    if (s.type !== 'priority' && s.type !== 'priority_once') continue;
                    if (Math.hypot(s.x - tn.x, s.z - tn.z) > 22) continue;
                    if (s.azimut !== null && s.azimut !== undefined) {
                        const signFaceH = normalizeAngle(((180 - s.azimut) * Math.PI) / 180);
                        if (Math.abs(normalizeAngle(signFaceH - npcHeading)) > 1.1) continue;
                    }
                    return true;
                }
            }
            return false;
        }

        trafficCars.forEach((tc, idx) => {
            if (tc._scenarioFrozen) return;
            if (!tc.edge || !tc.fromId || !tc.toId || !roadGraph.has(tc.fromId) || !roadGraph.has(tc.toId)) {
                if (tc.group) tc.group.visible = false;
                tc.centerStuckTimer = 0;
                respawnTrafficNearCar(tc);
                return;
            }
            const overlapOther = trafficCars.some((other, j) => {
                if (j === idx || !other || !other.group || !other.group.visible) return false;
                if (!other.edge || !other.fromId || !other.toId) return false;
                return Math.hypot(other.group.position.x - tc.group.position.x, other.group.position.z - tc.group.position.z) < 3.5;
            });
            if (overlapOther) {
                tc.stuckTimer = 0;
                tc.centerStuckTimer = 0;
                respawnTrafficNearCar(tc);
                return;
            }
            if (Math.hypot(tc.group.position.x, tc.group.position.z) < 5.0 && (tc.currentSpeed || 0) < 0.1) {
                tc.centerStuckTimer = (tc.centerStuckTimer || 0) + dt;
                if (tc.centerStuckTimer > 4.0) {
                    tc.stuckTimer = 0;
                    tc.centerStuckTimer = 0;
                    respawnTrafficNearCar(tc);
                    return;
                }
            } else {
                tc.centerStuckTimer = 0;
            }

            const dxP = car.position.x - tc.group.position.x;
            const dzP = car.position.z - tc.group.position.z;
            const distToPlayer = Math.hypot(dxP, dzP);

            const carFwdX = Math.sin(car.rotation.y), carFwdZ = Math.cos(car.rotation.y);
            const npcAlongCarFwd = (tc.group.position.x - car.position.x) * carFwdX + (tc.group.position.z - car.position.z) * carFwdZ;
            if (distToPlayer > 130 || npcAlongCarFwd < -45) {
                tc.stuckTimer = 0;
                respawnTrafficNearCar(tc, 40 + (idx % 4) * 14, 105);
                return;
            }

            const fn = roadGraph.get(tc.fromId), tn = roadGraph.get(tc.toId);
            if (!fn || !tn) return;
            const h = Math.atan2(tn.x - fn.x, tn.z - fn.z);
            const fwdNpcX = Math.sin(h), fwdNpcZ = Math.cos(h);

            const distNpcToNode = Math.max(0, tc.edgeLen - tc.edgeDist);
            const distPlayerToNode = Math.hypot(car.position.x - tn.x, car.position.z - tn.z);
            const headingDiffToPlayer = Math.abs(normalizeAngle(h - car.rotation.y));

            // --- KURAL 1: VARSAYILAN DURUM (DRIVE) ---
            tc.state = 'DRIVE';
            let targetSpeed = tc.baseSpeed;

            // --- KURAL 2: ŞERİT TAKİBİ (FOLLOW) ---
            // A) Oyuncu tam kendi şeridinin önünde mi?
            const fwdP = dxP * fwdNpcX + dzP * fwdNpcZ;
            const latP = Math.abs(dxP * (-fwdNpcZ) + dzP * fwdNpcX);
            const playerDirectlyAhead = fwdP > 0.5 && fwdP < 14.0 && latP < 1.85;
            if (playerDirectlyAhead) {
                tc.state = 'FOLLOW';
                targetSpeed = fwdP < 6.5 ? 0 : Math.min(targetSpeed, Math.max(0, speed));
            }

            // B) Başka bir NPC tam kendi şeridinin önünde mi? (Karşı şerit hariç)
            for (let j = 0; j < trafficCars.length; j++) {
                if (j === idx) continue;
                const other = trafficCars[j];
                if (!other || !other.group || !other.group.visible || !other.edge || !other.fromId || !other.toId) continue;
                const odx = other.group.position.x - tc.group.position.x;
                const odz = other.group.position.z - tc.group.position.z;
                const oDist = Math.hypot(odx, odz);
                if (oDist < 4.2 && idx > j) {
                    tc.stuckTimer = 0;
                    respawnTrafficNearCar(tc, 45 + (idx % 4) * 14, 110);
                    return;
                }
                const oHeadingDiff = Math.abs(normalizeAngle(other.group.rotation.y - h));
                if (oHeadingDiff > 2.2) continue; // Karşı şeridi yoksay
                const oFwd = odx * fwdNpcX + odz * fwdNpcZ;
                const oLat = Math.abs(odx * (-fwdNpcZ) + odz * fwdNpcX);
                if (oFwd > 0.5 && oFwd < 11.5 && oLat < 1.85) {
                    tc.state = 'FOLLOW';
                    targetSpeed = oFwd < 6.0 ? 0 : Math.min(targetSpeed, other.currentSpeed);
                    break;
                }
            }

            // --- KURAL 3 & 4: KAVŞAK ÇİZGİSİNDE BEKLE (YIELD_AT_LINE) vs KAVŞAĞI BOŞALT (COMMIT_CROSSING) ---
            const isCrossingPath = headingDiffToPlayer > 0.55 && headingDiffToPlayer < 2.55;
            const relPlayerFromNpc = normalizeAngle(Math.atan2(dxP, dzP) - h);
            const playerIsOnNpcRight = relPlayerFromNpc < -0.25 && relPlayerFromNpc > -2.35;
            const npcHasYieldSign = npcHasStopOrGiveWay(fn, tn, tc.group.position, fwdNpcX, fwdNpcZ);
            const npcOnMinorRoad = tc.edge && (tc.edge.highway === 'residential' || tc.edge.highway === 'living_street' || tc.edge.highway === 'unclassified');
            const playerOnMajorRoad = typeof currentEdge !== 'undefined' && currentEdge && (currentEdge.highway === 'primary' || currentEdge.highway === 'secondary' || currentEdge.highway === 'tertiary');
            const minorToMajorYield = npcOnMinorRoad && playerOnMajorRoad;
            const npcHasPriority = !npcHasYieldSign && !minorToMajorYield && !playerHasPriorityAtJunction && npcHasPrioritySign(tn, h);
            const rvlAppliesToNpc = playerIsOnNpcRight && !npcHasPriority && !playerMustYieldAtJunction;

            if (distNpcToNode <= 4.0) {
                // Kavşağa girdiyse asla ortada durma (sadece tam önüne araç çıkarsa dur)
                if (!playerDirectlyAhead) {
                    tc.state = 'COMMIT_CROSSING';
                    targetSpeed = tc.baseSpeed;
                }
            } else if (
                !npcHasPriority &&
                isCrossingPath &&
                distNpcToNode > 4.0 &&
                distNpcToNode < 16.0 &&
                distPlayerToNode < 32.0 &&
                (npcHasYieldSign || minorToMajorYield || playerHasPriorityAtJunction || rvlAppliesToNpc)
            ) {
                tc.state = 'YIELD_AT_LINE';
                targetSpeed = 0;
            }

            if ((!tc.edge || !tc.edge.isRoundabout) && tn && tn.isRoundabout === true && distNpcToNode > 2.5 && distNpcToNode < 16.0) {
                const playerInsideRb = Boolean(currentEdge && currentEdge.isRoundabout) && distPlayerToNode < 16.0;
                const otherInsideRb = trafficCars.some((other, j) => {
                    if (j === idx || !other || !other.group || !other.group.visible || !other.edge || !other.edge.isRoundabout) return false;
                    return Math.hypot(other.group.position.x - tn.x, other.group.position.z - tn.z) < 16.0;
                });
                if (playerInsideRb || otherInsideRb) {
                    tc.state = 'YIELD_AT_LINE';
                    targetSpeed = 0;
                }
            }

            // --- KURAL 5: KİLİTLENME KURTARICI (DEADLOCK_ESCAPE) ---
            const waitingForRedLight = !!(tn && distNpcToNode > 3.0 && distNpcToNode < 16.0 && tc.state !== 'COMMIT_CROSSING' && isSignalRedNearNode(tn));
            tc.stuckTimer = tc.stuckTimer || 0;
            if (tc.stuckTimer > 4.5 && !waitingForRedLight && targetSpeed < 0.2 && !playerDirectlyAhead && distToPlayer >= 10.0) {
                tc.state = 'DEADLOCK_ESCAPE';
                targetSpeed = tc.baseSpeed * 0.85;
            }

            // Otobüs durağında bekleyen otobüs kontrolü (NPC içinden geçmesin, karşıdan araç yoksa sola açılıp yavaşça geçsin)
            let targetBusPassOff = 0;
            if (typeof busStops !== 'undefined') {
                for (let b = 0; b < busStops.length; b++) {
                    const st = busStops[b];
                    if (!st.hasBus || !st.busGroup || !st.busGroup.visible) continue;
                    const bdx = st.busX - tc.group.position.x;
                    const bdz = st.busZ - tc.group.position.z;
                    const bFwd = bdx * fwdNpcX + bdz * fwdNpcZ;
                    const bLat = Math.abs(bdx * (-fwdNpcZ) + bdz * fwdNpcX);
                    // bLat sınırını 5.5 m tutarak sola kayınca kontrolün iptal olup titremesini engelle
                    if (bFwd > -7.0 && bFwd < 20.0 && bLat < 5.5) {
                        const oncomingPlayerNear = headingDiffToPlayer > 1.8 && distToPlayer < 35 && fwdP > -6.0;
                        if (oncomingPlayerNear) {
                            targetBusPassOff = 0;
                            tc.busPassOff = 0;
                            targetSpeed = 0;
                        } else {
                            targetBusPassOff = -2.4;
                            targetSpeed = Math.min(targetSpeed, 5.0);
                        }
                        break;
                    }
                }
            }
            tc.busPassOff = (tc.busPassOff || 0) + (targetBusPassOff - (tc.busPassOff || 0)) * Math.min(1, 6 * dt);
            const targetNpcPassOff = window.NpcAI ? window.NpcAI.computeNpcPassOffset(tc, trafficCars) : 0;
            tc.npcPassOff = (tc.npcPassOff || 0) + (targetNpcPassOff - (tc.npcPassOff || 0)) * Math.min(1, 5 * dt);

            // Acil yandan çarpma (T-bone) önleyici: Oyuncu tam NPC'nin burnunun önündeyse kavşakta olsa bile dur
            if (fwdP > 0.2 && fwdP < 7.5 && latP < 3.1) {
                tc.state = 'FOLLOW';
                targetSpeed = 0;
            }

            if (window.NpcAI && typeof pedestrians !== 'undefined' && window.NpcAI.shouldNpcStopForPedestrian(tc, pedestrians)) {
                tc.state = 'YIELD_PED';
                targetSpeed = 0;
                tc.currentSpeed = Math.max(0, (tc.currentSpeed || 0) - 12 * dt);
            }

            let emergencyYieldBrake = false;
            if (activeTurnAnim && activeTurnAnim.turnDir === 'left' && headingDiffToPlayer > 1.3 && fwdP > 0.5 && fwdP < 22.0 && latP < 4.5) {
                tc.state = 'FOLLOW';
                targetSpeed = 0;
                tc.currentSpeed = Math.max(0, (tc.currentSpeed || 0) - 16 * dt);
                emergencyYieldBrake = true;
            }

            const lateralCollisionLimit = isCrossingPath ? 2.2 : 1.75;
            if (isFreeTrafficEnabled() && Math.abs(fwdP) < 3.8 && Math.abs(latP) < lateralCollisionLimit && (tc.currentSpeed || 0) > 0.5 && (!tc._lastForensicTime || totalTime - tc._lastForensicTime > 2.0)) {
                tc._lastForensicTime = totalTime;
                if (typeof window.logCollisionForensics === 'function') {
                    window.logCollisionForensics(tc, {
                        distNpcToNode, npcHasYieldSign, npcHasPriority,
                        playerHasPriority: playerHasPriorityAtJunction,
                        playerIsOnNpcRight, isCrossingPath, fwdP, latP
                    });
                }
            }

            // FOLLOW modu arka tampon freni (DRIVE / FOLLOW / DEADLOCK_ESCAPE sonrası ezilemez koruma)
            if (fwdP > 0 && fwdP < 16.0 && Math.abs(latP) < 2.2 && !isCrossingPath) {
                tc.state = 'FOLLOW';
                if (fwdP < 7.0) {
                    targetSpeed = 0;
                    tc.currentSpeed = Math.max(0, (tc.currentSpeed || 0) - 20 * dt);
                    emergencyYieldBrake = true;
                } else {
                    targetSpeed = Math.min(targetSpeed, Math.max(0, speed - 0.5));
                    if ((tc.currentSpeed || 0) > targetSpeed) {
                        tc.currentSpeed = Math.max(targetSpeed, (tc.currentSpeed || 0) - 12 * dt);
                        emergencyYieldBrake = true;
                    }
                }
            }

            // Son güvenlik freni: DEADLOCK_ESCAPE ve COMMIT_CROSSING dahil oyuncuya çarpma koruması
            if ((fwdP > -0.5 && fwdP < 8.0 && Math.abs(latP) < 2.6) || (isCrossingPath && distToPlayer < 6.5 && fwdP > -1.5)) {
                targetSpeed = 0;
                tc.currentSpeed = Math.max(0, (tc.currentSpeed || 0) - 18 * dt);
                emergencyYieldBrake = true;
            }

            // Hızlanma / Frenleme
            if (!emergencyYieldBrake) {
                const accelRate = targetSpeed < tc.currentSpeed ? 20 : 8;
                tc.currentSpeed += (targetSpeed - tc.currentSpeed) * Math.min(1, accelRate * dt);
                if (tc.currentSpeed < 0.05 && targetSpeed === 0) tc.currentSpeed = 0;
            }

            // Kavşak kilitlenmesi takibi: < 14 m kavşak yaklaşımı veya kavşak çıkışı/dönüşünde hareket edemeyen NPC kurtarma
            const nearJunction = distNpcToNode < 14.0 || tc.edgeDist < 8.0;
            if (nearJunction && (tc.currentSpeed || 0) < 0.25 && !waitingForRedLight && !playerDirectlyAhead) {
                tc.stuckTimer = (tc.stuckTimer || 0) + dt;
                if (tc.stuckTimer > 6.5) {
                    tc.stuckTimer = 0;
                    tc.centerStuckTimer = 0;
                    if (window.AutoAudit && window.AutoAudit.active) {
                        window.AutoAudit.recordDeadlock();
                    }
                    respawnTrafficNearCar(tc, 72 + (idx % 3) * 14, 125);
                    return;
                }
            } else if ((tc.currentSpeed || 0) >= 0.25) {
                tc.stuckTimer = 0;
            }

            // İlerleme ve sonraki yol seçimi
            tc.edgeDist += tc.currentSpeed * dt;
            while (tc.edgeDist >= tc.edgeLen && tc.fromId && tc.toId) {
                const ov = tc.edgeDist - tc.edgeLen;
                let nextE = pickTrafficEdgeFrom(tc.toId, tc.fromId);
                if (!nextE || !roadGraph.has(nextE.to)) {
                    respawnTrafficNearCar(tc, 40 + (idx % 4) * 14, 105);
                    return;
                }
                // Karşıdan gelen oyuncunun önüne sola kırmayı engelle
                if (distPlayerToNode < 34 && headingDiffToPlayer > 2.2) {
                    const nTnCand = roadGraph.get(nextE.to);
                    const nextH = Math.atan2(nTnCand.x - tn.x, nTnCand.z - tn.z);
                    if (normalizeAngle(nextH - h) > 0.45) {
                        const straightOpt = (tn.neighbors || []).find(e => {
                            if (e.to === tc.fromId || !roadGraph.has(e.to)) return false;
                            const candNode = roadGraph.get(e.to);
                            const ch = Math.atan2(candNode.x - tn.x, candNode.z - tn.z);
                            return Math.abs(normalizeAngle(ch - h)) <= 0.45;
                        });
                        if (straightOpt) nextE = straightOpt;
                    }
                }
                tc.fromId = tc.toId;
                tc.toId = nextE.to;
                tc.edge = nextE;
                tc.edgeLen = Math.max(1, nextE.len);
                tc.edgeDist = Math.min(nextE.len * 0.9, ov);
                tc.baseSpeed = Math.min((nextE.maxspeed || 50) / 3.6, nextE.highway === 'motorway' ? 26 : 13.8);
            }

            const nFn = roadGraph.get(tc.fromId), nTn = roadGraph.get(tc.toId);
            if (!nFn || !nTn) return;
            const r = tc.edgeLen > 0 ? Math.max(0, Math.min(1, tc.edgeDist / tc.edgeLen)) : 0;
            const nh = Math.atan2(nTn.x - nFn.x, nTn.z - nFn.z);
            const edgeHalfW = ((tc.edge && tc.edge.width) ? tc.edge.width : 7.0) / 2;
            const maxAllowedOff = Math.max(1.2, edgeHalfW - 1.15);
            const rawOff = Math.max(1.35, tc.laneOff || 1.45) + (tc.busPassOff || 0) + (tc.npcPassOff || 0);
            const safeLaneOff = Math.max(-maxAllowedOff, Math.min(maxAllowedOff, rawOff));
            const tx = nFn.x + (nTn.x - nFn.x) * r - Math.cos(nh) * safeLaneOff;
            const tz = nFn.z + (nTn.z - nFn.z) * r + Math.sin(nh) * safeLaneOff;

            const ty = (tc.edge && tc.edge.y1 !== undefined && tc.edge.y2 !== undefined)
                ? (tc.edge.y1 + (tc.edge.y2 - tc.edge.y1) * r)
                : ((tc.edge && tc.edge.yOffset) ? tc.edge.yOffset : 0.12);

            tc.group.position.x += (tx - tc.group.position.x) * Math.min(1, 16 * dt);
            tc.group.position.z += (tz - tc.group.position.z) * Math.min(1, 16 * dt);
            tc.group.position.y += (ty - tc.group.position.y) * Math.min(1, 14 * dt);
            tc.group.rotation.y += normalizeAngle(nh - tc.group.rotation.y) * Math.min(1, 12 * dt);
        });
    }

    if (isFreeTrafficEnabled()) {
        pedestrians.forEach(p => {
            const pedFactor = window.NpcAI ? window.NpcAI.getPedestrianFactor(p, car.position, speed) : 1;
            p.t += p.dir * p.speed * pedFactor * dt;
            if (pedFactor >= 0) {
                if (p.t >= 1) { p.t = 1; p.dir = -1; } else if (p.t <= 0) { p.t = 0; p.dir = 1; }
            } else {
                p.t = Math.max(0, Math.min(1, p.t));
            }
            p.group.position.set(p.startX + (p.endX - p.startX) * p.t, 0.08, p.startZ + (p.endZ - p.startZ) * p.t);
            p.group.rotation.y = Math.atan2((p.endX - p.startX) * p.dir, (p.endZ - p.startZ) * p.dir);
            const sw = Math.sin(totalTime * (p.kind === 'elderly' ? 4.5 : 7.5)) * 0.35;
            p.leftLeg.rotation.x = sw; p.rightLeg.rotation.x = -sw;
            p.activeOnRoad = p.t > 0.16 && p.t < 0.84;
        });
    }

    if (typeof window.updateSBahnTrains === 'function') window.updateSBahnTrains(dt);
    const isSuperman = !!(window.SupermanMode && window.SupermanMode.active);
    if (isSuperman) {
        if (isFreeTrafficEnabled() && window.Cyclists) window.Cyclists.update(dt, typeof trafficLights !== 'undefined' ? trafficLights : []);
        if (window.SupermanMode.position) {
            updateSupermanStreetHUD(window.SupermanMode.position.x, window.SupermanMode.position.z, dt);
        }
    } else {
    const mustStopForPed = isFreeTrafficEnabled() ? checkZebraAndPedestrians() : false;
    const mustStopForCat = checkCrossingCats();

    // Sağ sanal joystick: Araba modunda gizli (yalnızca Superman modunda aktif)
    let joyBrakeActive = false;
    if (window.simJoystick && window.SupermanMode && window.SupermanMode.active) {
        const jx = typeof window.simJoystick.x === 'number' ? window.simJoystick.x : 0;
        const jy = typeof window.simJoystick.y === 'number' ? window.simJoystick.y : 0;
        const absX = Math.abs(jx);
        const absY = Math.abs(jy);
        const TH = 0.45;
        let action = 'idle';
        if (absX > TH && absX >= absY) {
            action = jx > 0 ? 'right' : 'left';
        } else if (absY > TH && absY > absX) {
            // joystick.js: yukarı = +y, aşağı = -y
            action = jy > 0 ? 'up' : 'down';
        }
        if (action === 'down') {
            joyBrakeActive = true;
            targetSpeed = 0;
        }
        if (action !== window._joyCarAction) {
            if (action === 'right' || action === 'left') {
                if (!(window.ExamArena && window.ExamArena.active)) {
                    setTurnIntent(action, 'joystick');
                }
            } else if (action === 'up') {
                if (!(window.ExamArena && window.ExamArena.active)) {
                    setTurnIntent('straight', 'joystick');
                }
            }
            if (action !== 'idle' || (absX < 0.25 && absY < 0.25)) {
                window._joyCarAction = action;
            }
        }
    }
    const busState = checkNearbyBuses();

    if (window.AutoAudit && window.AutoAudit.active) {
        updateAutoAuditDriver(dt);
    }

    let effSpeed = targetSpeed;
    if (effSpeed > 0 && turnIntent !== 'straight' && currentEdge && currentEdge.highway !== 'motorway' && (edgeLength - edgeDist) < 22) effSpeed = Math.min(effSpeed, 6.7);
    if (activeTurnAnim && activeTurnAnim.turnDir === 'left' && !activeTurnAnim.hasProtectedGreenLeft && activeTurnAnim.currNode && getOncomingThreatForLeftTurn(activeTurnAnim.currNode, activeTurnAnim.startHeading)) {
        if (effSpeed > 1.6) effSpeed = 1.6;
    }
    if (effSpeed > 0 && busState.speedCap < effSpeed) effSpeed = busState.speedCap;
    if (mustStopForPed || mustStopForCat || busState.mustStop) effSpeed = 0;

    let activeAutoZone = null;
    if (currentEdge && currentEdge.highway === 'motorway') {
        activeAutoZone = getActiveAutobahnZone(car.position.x, car.position.z, car.rotation.y);
        if (activeAutoZone && activeAutoZone.type === 'decel' && turnIntent === 'right' && activeAutoZone.exactDistToExit <= activeAutoZone.decelLen && effSpeed > 0) {
            effSpeed = Math.min(effSpeed, 75 / 3.6);
        }
    }

    if (isReverseKeyHeld) {
        if (speed > 0.2) {
            speed += (0 - speed) * Math.min(1, 14 * dt);
        } else if (mustStopForPed || mustStopForCat || busState.mustStop) {
            speed = Math.min(0, speed + 14.0 * dt);
        } else {
            targetSpeed = 0;
            speed = Math.max(-3.2, speed - 5.5 * dt);
        }
    } else if (joyBrakeActive) {
        targetSpeed = 0;
        if (speed > 0.05) {
            speed += (0 - speed) * Math.min(1, 14 * dt);
        } else {
            speed = 0;
        }
    } else if (speed < 0 && effSpeed <= 0) {
        speed = Math.min(0, speed + 8.0 * dt);
    } else {
        const brakeRate = mustStopForCat ? 28 : ((speed < 0 && effSpeed > 0) ? 20 : (effSpeed === 0 ? 14 : 6));
        let deltaSpeed = (effSpeed - speed) * Math.min(1, brakeRate * dt);
        if (deltaSpeed > 0 && (onAuxAccelLane || (currentEdge && (currentEdge.highway === 'motorway' || currentEdge.highway === 'motorway_link' || currentEdge.highway === 'trunk_link')))) {
            const maxAccel = onAuxAccelLane ? 3.8 : 5.5;
            deltaSpeed = Math.min(deltaSpeed, maxAccel * dt);
        }
        speed += deltaSpeed;
        if (speed >= 0 && speed < 0.05 && effSpeed === 0) speed = 0;
    }

    if (window.examSession && window.examSession.active) {
        window.examSession.distanceM += Math.abs(speed) * dt;
        const kmhNow = Math.abs(speed * 3.6);
        const activeCapKmh = (busState && busState.speedCap < Infinity)
            ? Math.min(currentLimitKmh, busState.speedCap * 3.6)
            : currentLimitKmh;
        if (kmhNow > activeCapKmh + 5) {
            examSpeedingTimer += dt;
            if (examSpeedingTimer > 1.5) {
                const over = Math.round(kmhNow - activeCapKmh);
                reportExamViolation(over > 15 ? 'critical' : 'minor', 'SPEED_LIMIT', `Hız sınırı aşıldı (${Math.round(kmhNow)} / ${Math.round(activeCapKmh)} km/h)`);
            }
        } else {
            examSpeedingTimer = 0;
        }
        if (typeof window.updateExamHUD === 'function') window.updateExamHUD();
    } else {
        examSpeedingTimer = 0;
    }

    if (isFreeTrafficEnabled() && trafficEnabled && typeof trafficCars !== 'undefined' && speed > 0.1) {
        const pFwdX = Math.sin(car.rotation.y);
        const pFwdZ = Math.cos(car.rotation.y);
        for (let i = 0; i < trafficCars.length; i++) {
            const tc = trafficCars[i];
            if (!tc.group || !tc.group.visible || !tc.edge) continue;
            const dx = tc.group.position.x - car.position.x;
            const dz = tc.group.position.z - car.position.z;
            const fwd = dx * pFwdX + dz * pFwdZ;
            const lat = Math.abs(dx * (-pFwdZ) + dz * pFwdX);
            const tcHeadingDiff = tc.group ? Math.abs(normalizeAngle(tc.group.rotation.y - car.rotation.y)) : 0;
            const tcCrossing = tcHeadingDiff > 0.55 && tcHeadingDiff < 2.55;
            const pLatLimit = tcCrossing ? 2.05 : 1.75;
            if (fwd > 0.2 && fwd < 8.5 && lat < pLatLimit) {
                if (fwd < 5.0) {
                    speed = 0;
                    if (totalTime - lastCollisionWarnTime > 2.5) {
                        lastCollisionWarnTime = totalTime;
                        showWarning(_t('hud.tooCloseAhead'));
                        reportExamViolation('critical', 'NPC_COLLISION', 'Öndeki araca çok yaklaşıldı / çarpışma tehlikesi');
                    }
                } else {
                    // Öndeki araç hareket halindeyse onun hızına yumuşakça düş (tampona vurma yapma)
                    speed = Math.min(speed, Math.max(0, tc.currentSpeed - 0.3));
                }
                break;
            }
        }
    }

    if (typeof busStops !== 'undefined' && speed > 0.1) {
        const pFwdX = Math.sin(car.rotation.y);
        const pFwdZ = Math.cos(car.rotation.y);
        const frontX = car.position.x + pFwdX * 2.1;
        const frontZ = car.position.z + pFwdZ * 2.1;
        for (let i = 0; i < busStops.length; i++) {
            const st = busStops[i];
            if (!st.hasBus || !st.busGroup || !st.busGroup.visible) continue;
            const dx = st.busX - car.position.x;
            const dz = st.busZ - car.position.z;
            const fwd = dx * pFwdX + dz * pFwdZ;
            const lat = Math.abs(dx * (-pFwdZ) + dz * pFwdX);
            // Otobüsün kendi yönelim ekseninde de ön tampon mesafesini kontrol et (dönüş açısında içine girmeyi önle)
            const bs = Math.sin(st.heading), bc = Math.cos(st.heading);
            const bRelX = frontX - st.busX, bRelZ = frontZ - st.busZ;
            const bFwd = bRelX * bs + bRelZ * bc;
            const bLat = Math.abs(bRelX * (-bc) + bRelZ * bs);
            const boxHit = (bFwd > -6.6 && bFwd < 6.4 && bLat < 2.25);
            if ((fwd > 0.3 && fwd < 8.0 && lat < 2.4) || boxHit) {
                speed = 0;
                if (totalTime - lastCollisionWarnTime > 2.5) {
                    lastCollisionWarnTime = totalTime;
                    showWarning(_t('hud.behindBus'));
                }
                break;
            }
        }
    }

    if (window.ExamArena && window.ExamArena.active) {
        if (window.ExamArena.examFailed) {
            speed = 0;
            targetSpeed = 0;
        } else {
            const maxArenaMs = (window.ExamArena.isExitedWest ? 20 : 12) / 3.6;
            if (targetSpeed > maxArenaMs) targetSpeed = maxArenaMs;
            if (speed > maxArenaMs) speed = Math.max(maxArenaMs, speed - 8.0 * dt);
        }
        const steerL = (heldDriveKeys.has('a') || heldDriveKeys.has('arrowleft')) ? 1 : 0;
        const steerR = (heldDriveKeys.has('d') || heldDriveKeys.has('arrowright')) ? 1 : 0;
        window.ExamArena.update(dt, {
            speed,
            turnSignal,
            leftSignal: turnSignal === 'left' || turnIntent === 'left',
            turnIntent,
            steerInput: steerL - steerR,
            rightLaneChoice: heldDriveKeys.has('d') || heldDriveKeys.has('arrowright'),
            leftLaneChoice: heldDriveKeys.has('a') || heldDriveKeys.has('arrowleft'),
            onCancelTurnSignal: () => { turnSignal = null; },
            onStopImmediate: () => { speed = 0; targetSpeed = 0; },
            reportViolation: typeof reportExamViolation === 'function' ? reportExamViolation : null,
            showWarning: typeof showWarning === 'function' ? showWarning : null
        });
    }

    if (!(window.ExamArena && window.ExamArena.active) && currentFromId && currentToId) {
        if (!activeTurnAnim) {
            edgeDist = Math.max(0, edgeDist + speed * dt);
        }
        const distToNode = edgeLength - edgeDist;

        if (currentToId !== stopNodeCheckedId) {
            stopNodeCheckedId = currentToId;
            stoppedAtStopNode = false;
            stoppedBeforeSignal = false;
        }
        const nodeSignHere = typeof nodeSigns !== 'undefined' ? nodeSigns.get(currentToId) : null;
        const nearStopSign = nodeSignHere === 'stop' || (typeof hamburgPrioritySigns !== 'undefined' && hamburgPrioritySigns.some(s =>
            s.type === 'stop' && Math.hypot(s.x - car.position.x, s.z - car.position.z) < 22
        ));
        if (nearStopSign && distToNode < 20 && speed < 0.25) {
            stoppedAtStopNode = true;
        }
        if (nearStopSign && distToNode < 3.5 && speed > 1.2 && !stoppedAtStopNode) {
            reportExamViolation('critical', 'STOP_VIOLATION', 'STOP tabelasında (Zeichen 206) tam durulmadı');
        }
        const tnNode = roadGraph.get(currentToId);
        const signalTl = nodeSignHere === 'signal' ? getNearestTrafficLight(tnNode, 25) : null;
        const isBlinkYellowSignal = !!(signalTl && signalTl.state && signalTl.state.main === 'blink_yellow');
        if (nodeSignHere === 'signal' && distToNode < 20 && Math.abs(speed) < 0.5) {
            stoppedBeforeSignal = true;
        }
        if (nodeSignHere === 'signal' && distToNode < 4.5 && speed > 1.5 && signalTl && signalTl.state) {
            if ((turnIntent === 'right' || turnIntent === 'left') && signalTl.state.ped === 'green') {
                const pedCrossingNow = typeof pedestrians !== 'undefined' && pedestrians.some(p =>
                    p.activeOnRoad && tnNode && Math.hypot(p.zx - tnNode.x, p.zz - tnNode.z) < 28
                );
                if (pedCrossingNow) {
                    reportExamViolation('critical', 'PEDESTRIAN_VIOLATION', 'Yeşil yaya ışığında dönen araç yayaya yol vermelidir!');
                }
            }
            if (isSignalRedNearNode(tnNode)) {
                if (turnIntent === 'right' && signalTl.state.arrowRight === 'green') {
                    // Yeşil sağ ok aktif — ceza yok
                } else if (turnIntent === 'left' && signalTl.state.arrowLeft === 'green') {
                    // Yeşil sol ok aktif — ceza yok
                } else if (turnIntent === 'right' && signalTl.config && signalTl.config.grunpfeil === true) {
                    if (!stoppedBeforeSignal) {
                        reportExamViolation('critical', 'GREEN_ARROW_NO_STOP', 'Grünpfeil (Zeichen 720): Sağa dönmeden önce tam durmalısınız!');
                    }
                } else {
                    reportExamViolation('critical', 'RED_LIGHT', 'Kırmızı ışıkta geçildi (StVO § 37)');
                }
            }
        }
        const rvlCheckActive = isBlinkYellowSignal || (currentEdge && !mainRoadTypes.includes(currentEdge.highway) && nodeSignHere !== 'signal' && nodeSignHere !== 'priority' && nodeSignHere !== 'priority_once');
        if (window.examSession && window.examSession.active && distToNode < 7.0 && speed > 2.0 && rvlCheckActive) {
            const pnNode = roadGraph.get(currentFromId);
            if (tnNode && pnNode && hasIncomingTrafficFromRight(currentFromId, tnNode)) {
                const mainH = Math.atan2(tnNode.x - pnNode.x, tnNode.z - pnNode.z);
                const npcOnRight = typeof trafficCars !== 'undefined' && trafficCars.some(tc => {
                    if (!tc.group || !tc.group.visible || !tc.edge) return false;
                    const dToJunc = Math.hypot(tc.group.position.x - tnNode.x, tc.group.position.z - tnNode.z);
                    if (dToJunc > 26) return false;
                    const rel = normalizeAngle(Math.atan2(tc.group.position.x - tnNode.x, tc.group.position.z - tnNode.z) - mainH);
                    return rel < -0.35 && rel > -2.4;
                });
                if (npcOnRight) {
                    reportExamViolation('critical', 'RVL_VIOLATION', 'Rechts vor Links ihlali — Sağdan gelen araca yol verilmedi (StVO § 8)');
                }
            }
        }
        const turnLanes = currentEdge && currentEdge.resolvedTurnLanes && currentEdge.resolvedTurnLanes.length > 0
            ? currentEdge.resolvedTurnLanes
            : null;
        if (turnLanes && distToNode < 35) {
            const band = typeof getApproachBand === 'function'
                ? getApproachBand(currentEdge)
                : (currentEdge.isOneway
                    ? { minR: -(currentEdge.width || 7) * 0.36, maxR: (currentEdge.width || 7) * 0.36 }
                    : { minR: (currentEdge.width || 7) * 0.06, maxR: (currentEdge.width || 7) * 0.44 });
            const halfW = (currentEdge.width || 7.0) * 0.5;
            const safeMinR = Math.max(-halfW + 0.35, band.minR);
            const safeMaxR = Math.min(halfW - 0.35, band.maxR);
            const laneSpan = Math.max(0.5, safeMaxR - safeMinR);
            const rawLaneIdx = Math.floor(((currentLatOffset - safeMinR) / laneSpan) * turnLanes.length);
            const currentLaneIndex = Math.max(0, Math.min(turnLanes.length - 1, rawLaneIdx));
            const laneArrow = turnLanes[currentLaneIndex] || '';
            const arrowTokens = laneArrow.split(';').map(t => t.trim()).filter(Boolean);
            const hasLeft = arrowTokens.includes('left');
            const hasRight = arrowTokens.includes('right');
            const hasThrough = arrowTokens.includes('through');
            const plannedTurn = turnIntent;

            if (distToNode < 4 && speed > 0.4 && plannedTurn === 'straight' && !hasThrough && arrowTokens.length === 1 && (hasLeft || hasRight)) {
                if (lastMandatoryViolationEdge !== currentEdge) {
                    lastMandatoryViolationEdge = currentEdge;
                    lastLaneArrowWarnTime = totalTime;
                    lastLaneArrowWarnMsg = '❌ Zorunlu dönüş şeridinden düz geçtin! (StVO § 41)';
                    showWarning(lastLaneArrowWarnMsg);
                    reportExamViolation('minor', 'MANDATORY_LANE', 'Zorunlu dönüş şeridinden düz geçildi (StVO § 41)');
                }
            } else if (speed > 0.2 && arrowTokens.length > 0 && (lastMandatoryViolationEdge !== currentEdge || totalTime - lastLaneArrowWarnTime > 3.0)) {
                let laneWarnMsg = '';
                if (plannedTurn === 'straight' && !hasThrough) {
                    if (hasLeft && !hasRight) {
                        laneWarnMsg = '⚠️ Yanlış şerit! Bu şerit sadece Sola Dönüş içindir — Düz için E ile sağa geç!';
                    } else if (hasRight && !hasLeft) {
                        laneWarnMsg = '⚠️ Yanlış şerit! Bu şerit sadece Sağa Dönüş içindir — Düz için Q ile sola geç!';
                    }
                } else if (plannedTurn === 'left' && !hasLeft && turnLanes.some(t => t.includes('left'))) {
                    laneWarnMsg = '⚠️ Sola dönmek için Q ile sol dönüş şeridine geç!';
                } else if (plannedTurn === 'right' && !hasRight && turnLanes.some(t => t.includes('right'))) {
                    laneWarnMsg = '⚠️ Sağa dönmek için E ile sağ dönüş şeridine geç!';
                }
                if (laneWarnMsg && (laneWarnMsg !== lastLaneArrowWarnMsg || totalTime - lastLaneArrowWarnTime > 2.4)) {
                    lastLaneArrowWarnMsg = laneWarnMsg;
                    lastLaneArrowWarnTime = totalTime;
                    showWarning(laneWarnMsg);
                }
            }
        }
        if (!activeTurnAnim && speed > 0.1 && edgeDist > 0.5 && edgeDist < edgeLength && currentFromId && currentToId) {
            const remDist = edgeLength - edgeDist;
            const preTrigger = Math.min(Math.max(6.0, (edgeLength || 0) * 0.4), 10.0);
            if (remDist <= preTrigger) {
                const preview = pickNextEdge(currentFromId, currentToId, turnIntent, false);
                const isLinkPreview = preview && preview.edge && String(preview.edge.highway || '').endsWith('_link');
                if (preview && preview.edge && (Math.abs(preview.angle) > 0.42 || (isLinkPreview && Math.abs(preview.angle) > 0.15))) {
                    edgeDist = edgeLength;
                }
            }
        }
        let atDeadEnd = false;
        while (!activeTurnAnim && speed > 0.1 && edgeDist >= edgeLength) {
            const overflow = edgeDist - edgeLength;
            const pn = roadGraph.get(currentFromId), cn = roadGraph.get(currentToId);
            const intentBeforePick = turnIntent;
            const prevEdgeWasRb = Boolean(currentEdge && currentEdge.isRoundabout);
            const picked = pickNextEdge(currentFromId, currentToId, turnIntent, true);
            if (!picked || !picked.edge) {
                atDeadEnd = true;
                edgeDist = edgeLength;
                deadEndConfirmTimer = (typeof deadEndConfirmTimer === 'number' ? deadEndConfirmTimer : 0) + dt;
                speed = Math.max(0, speed - 14.0 * dt);
                targetSpeed = 0;
                const realDeadEnd = deadEndConfirmTimer >= 0.45 && (edgeLength >= 6.0 || deadEndConfirmTimer >= 0.75);
                if (realDeadEnd) {
                    turnHudEl.innerText = currentIsOneway ? "🛑 Harita Sınırı / Yol Sonu (R)" : "🛑 Çıkmaz Sokak (U Dönüşü: U | Sıfırla: R)";
                    turnHudEl.style.color = "#ff5555";
                }
                break;
            }
            deadEndConfirmTimer = 0;
            if (!prevEdgeWasRb && picked.edge.isRoundabout) {
                lastRoundaboutEntryHadSignal = (intentBeforePick === 'right' || intentBeforePick === 'left');
            }
            if (prevEdgeWasRb && !picked.edge.isRoundabout) {
                lastRoundaboutExitHadRightSignal = (intentBeforePick === 'right');
            }
            const prevHighway = currentEdge ? currentEdge.highway : null;
            const maneuver = picked.angle > 0.15 ? 'left' : (picked.angle < -0.15 ? 'right' : 'straight');
            checkMandatoryDirectionViolation(pn, cn, currentEdge, maneuver, currentLatOffset);
            const nextEdge = picked.edge;
            if (prevHighway === 'motorway_link' && nextEdge.highway === 'motorway') {
                onAuxAccelLane = !!(nextEdge.hasAuxRightLane || nextEdge.hasAccelLane);
                inAccelLane = (laneIndexFromRight === 0);
                if (onAuxAccelLane) {
                    currentLatOffset = Math.max(currentLatOffset, ((nextEdge.width || 9.6) * 0.5) + 1.1);
                }
            } else if (onAuxAccelLane && !nextEdge.hasAuxRightLane && !nextEdge.hasAccelLane) {
                onAuxAccelLane = false;
                inAccelLane = false;
                laneIndexFromRight = 0;
            }
            if (nextEdge.highway !== 'motorway') {
                inAccelLane = false;
                onAuxAccelLane = false;
            }
            startCornerTurn(pn, cn, nextEdge, picked.angle);
            laneIndexFromRight = Math.min(laneIndexFromRight, getMaxLaneIndex(nextEdge));
            currentFromId = currentToId; currentToId = picked.edge.to;
            edgeLength = picked.edge.len; edgeDist = overflow;
            if (!activeTurnAnim && cn) {
                const nextToNode = roadGraph.get(picked.edge.to);
                if (nextToNode) {
                    const prevLat = currentLatOffset;
                    const newH = Math.atan2(nextToNode.x - cn.x, nextToNode.z - cn.z);
                    const projLat = (car.position.x - cn.x) * (-Math.cos(newH)) + (car.position.z - cn.z) * Math.sin(newH);
                    const isLinkEdge = picked.edge.highway === 'motorway_link' || picked.edge.highway === 'trunk_link';
                    const maxLatBound = isLinkEdge
                        ? Math.max(0, ((picked.edge.width || 5.0) * 0.5) - 1.1)
                        : Math.max(0.8, ((picked.edge.width || 7.0) * 0.5) - 0.6);
                    const minLatBound = (turnIntent === 'straight' && prevLat >= -0.15 && !forceLeftPass && laneIndexFromRight === 0)
                        ? 0
                        : -maxLatBound;
                    let clampedLat = Math.max(minLatBound, Math.min(maxLatBound, projLat));
                    const maxJump = 1.5;
                    if (Math.abs(clampedLat - prevLat) > maxJump) {
                        clampedLat = prevLat + Math.sign(clampedLat - prevLat) * maxJump;
                    }
                    currentLatOffset = clampedLat;
                }
            }
            updateRoadHUD(picked.edge);
        }
        if (!atDeadEnd) deadEndConfirmTimer = 0;

        if (isFreeTrafficEnabled() && window.Cyclists) window.Cyclists.update(dt, typeof trafficLights !== 'undefined' ? trafficLights : []);
        updateUpcomingPriority();

        const inRoundabout = Boolean(currentEdge && currentEdge.isRoundabout);
        if (!inRoundabout && currentToId && roadGraph.has(currentToId)) {
            const rbNextNode = roadGraph.get(currentToId);
            if (rbNextNode && rbNextNode.isRoundabout && (edgeLength - edgeDist) < 28.0) {
                showPriorityBanner('roundabout');
            }
        }
        if (!wasInRoundabout && inRoundabout) {
            roundaboutEnteredTime = totalTime;
            if (window.AutoAudit && window.AutoAudit.active) window.AutoAudit.recordManeuver('roundabouts');
            const entryNode = currentFromId ? roadGraph.get(currentFromId) : null;
            if (entryNode && typeof trafficCars !== 'undefined') {
                const conflictRbNpc = trafficCars.some(tc => {
                    if (!tc || !tc.group || !tc.group.visible || !tc.edge || !tc.edge.isRoundabout) return false;
                    const npcSpd = tc.currentSpeed !== undefined ? tc.currentSpeed : (tc.speed || 0);
                    if (npcSpd <= 1.0) return false;
                    const dx = entryNode.x - tc.group.position.x;
                    const dz = entryNode.z - tc.group.position.z;
                    const d = Math.hypot(dx, dz);
                    if (d >= 18.0 || d < 0.5) return false;
                    const dot = Math.sin(tc.group.rotation.y) * (dx / d) + Math.cos(tc.group.rotation.y) * (dz / d);
                    return dot > 0.15;
                });
                if (conflictRbNpc) {
                    reportExamViolation('critical', 'ROUNDABOUT_YIELD_VIOLATION', 'Dönel kavşağa (Kreisverkehr) girerken içerideki araca yol vermediniz! (StVO § 8 Abs. 1a)');
                }
            }
            if (lastRoundaboutEntryHadSignal || turnIntent === 'right' || turnIntent === 'left' || hazardLights) {
                reportExamViolation('warning', 'ROUNDABOUT_ENTRY_SIGNAL_VIOLATION', 'Dönel kavşağa girerken sinyal verilmez! (StVO § 8 Abs. 1a)');
            }
            lastRoundaboutEntryHadSignal = false;
        } else if (wasInRoundabout && !inRoundabout) {
            if (totalTime - roundaboutEnteredTime > 1.2 && !lastRoundaboutExitHadRightSignal && turnIntent !== 'right') {
                reportExamViolation('warning', 'ROUNDABOUT_EXIT_SIGNAL_VIOLATION', 'Dönel kavşaktan çıkarken sağ sinyal (Blinken) vermediniz! (StVO § 9 Abs. 1)');
            }
            lastRoundaboutExitHadRightSignal = false;
        }
        wasInRoundabout = inRoundabout;
        if (isFreeTrafficEnabled() && turnIntent === 'right' && (edgeLength - edgeDist) < 26.0 && typeof car !== 'undefined' && car) {
            const cycThreat = (window.Cyclists && typeof window.Cyclists.getThreatForRightTurn === 'function')
                ? window.Cyclists.getThreatForRightTurn(car.position, car.rotation.y)
                : null;
            if (cycThreat) {
                showPriorityBanner('cyclist_right');
            }
        }
        if (Array.isArray(window.sperrflaechen) && window.sperrflaechen.length > 0 && typeof car !== 'undefined' && car) {
            const pFwdX = Math.sin(car.rotation.y);
            const pFwdZ = Math.cos(car.rotation.y);
            const atRedSignal = currentToId && nodeSigns.get(currentToId) === 'signal' && isSignalRedNearNode(roadGraph.get(currentToId));
            let nearWaitSf = false;

            for (let i = 0; i < window.sperrflaechen.length; i++) {
                const sf = window.sperrflaechen[i];
                const dx = car.position.x - sf.x;
                const dz = car.position.z - sf.z;
                const dCenter = Math.hypot(dx, dz);
                if (dCenter > 22) continue;

                const sfFwdX = Math.sin(sf.heading);
                const sfFwdZ = Math.cos(sf.heading);
                const localFwd = dx * sfFwdX + dz * sfFwdZ;
                const localLat = dx * (-sfFwdZ) + dz * sfFwdX;

                if (Math.abs(localFwd) <= sf.halfL && Math.abs(localLat) <= sf.halfW) {
                    if (totalTime - lastSperrflaecheViolationTime >= 6.0) {
                        lastSperrflaecheViolationTime = totalTime;
                        reportExamViolation('critical', 'SPERRFLAECHE_VIOLATION', 'Sperrfläche (Zeichen 298) üzerinden geçmek veya üzerinde durmak yasaktır!');
                    }
                }

                if (dCenter <= 15) {
                    const fwdFromCar = (sf.x - car.position.x) * pFwdX + (sf.z - car.position.z) * pFwdZ;
                    if (fwdFromCar > -3 && fwdFromCar < 15 && (atRedSignal || turnIntent === 'left' || Math.abs(speed) < 2.0)) {
                        nearWaitSf = true;
                    }
                }
            }
            if (nearWaitSf) {
                showPriorityBanner('sperrflaeche_wait');
            }
        }
        if (activeTurnAnim && activeTurnAnim.turnDir === 'left' && !activeTurnAnim.hasProtectedGreenLeft && activeTurnAnim.currNode && getOncomingThreatForLeftTurn(activeTurnAnim.currNode, activeTurnAnim.startHeading)) {
            showPriorityBanner('left_turn_yield');
        } else if (turnIntent === 'left' && (edgeLength - edgeDist) < 28 && currentFromId && currentToId) {
            const uPn = roadGraph.get(currentFromId), uTn = roadGraph.get(currentToId);
            if (uPn && uTn && !getForbiddenOnewayMatch(uTn)) {
                const uH = Math.atan2(uTn.x - uPn.x, uTn.z - uPn.z);
                if (getOncomingThreatForLeftTurn(uTn, uH)) {
                    showPriorityBanner('oncoming_left');
                }
            }
        }
        if (Array.isArray(window.zebraCrossings) && window.zebraCrossings.length > 0 && typeof car !== 'undefined' && car) {
            const pFwdX = Math.sin(car.rotation.y);
            const pFwdZ = Math.cos(car.rotation.y);
            for (let i = 0; i < window.zebraCrossings.length; i++) {
                const zc = window.zebraCrossings[i];
                const dx = zc.x - car.position.x;
                const dz = zc.z - car.position.z;
                const dist = Math.hypot(dx, dz);
                const fwd = dx * pFwdX + dz * pFwdZ;
                const lat = dx * (-pFwdZ) + dz * pFwdX;
                if (fwd <= 0 || fwd >= 26.0 || Math.abs(lat) >= 3.5) continue;

                const pedAtZebra = typeof pedestrians !== 'undefined' && pedestrians.some(p => {
                    if (!p || p.t <= 0.05 || p.t >= 0.95) return false;
                    const px = p.group ? p.group.position.x : p.zx;
                    const pz = p.group ? p.group.position.z : p.zz;
                    return Math.hypot(px - zc.x, pz - zc.z) <= 10.0;
                });

                if (pedAtZebra) {
                    showPriorityBanner('zebra_yield');
                    if (dist < 4.5 && Math.abs(speed) > 1.8 && totalTime - lastZebraYieldViolationTime >= 5.0) {
                        lastZebraYieldViolationTime = totalTime;
                        reportExamViolation('critical', 'ZEBRA_YIELD_VIOLATION', 'Yaya geçidinde (Zebrastreifen) yayaya yol vermediniz! (StVO § 26 Abs. 1)');
                    }
                }

                if (dist < 10.0 && Math.abs(speed) > 4.5 && totalTime - lastZebraOvertakeViolationTime >= 5.0 && typeof trafficCars !== 'undefined') {
                    const overtakingStoppedNpc = trafficCars.some(tc => {
                        if (!tc || !tc.group || !tc.group.visible) return false;
                        const npcSpd = tc.currentSpeed !== undefined ? tc.currentSpeed : (tc.speed || 0);
                        if (npcSpd >= 1.5) return false;
                        if (Math.hypot(tc.group.position.x - zc.x, tc.group.position.z - zc.z) > 14.0) return false;
                        if (Math.abs(normalizeAngle(tc.group.rotation.y - car.rotation.y)) >= 0.85) return false;
                        const ndx = car.position.x - tc.group.position.x;
                        const ndz = car.position.z - tc.group.position.z;
                        const nDist = Math.hypot(ndx, ndz);
                        const nFwd = ndx * pFwdX + ndz * pFwdZ;
                        const nLat = Math.abs(ndx * (-pFwdZ) + ndz * pFwdX);
                        return nDist < 12.0 && (nLat >= 1.2 || nFwd >= -1.0);
                    });
                    if (overtakingStoppedNpc) {
                        lastZebraOvertakeViolationTime = totalTime;
                        reportExamViolation('critical', 'ZEBRA_OVERTAKE_VIOLATION', 'Yaya geçidinde (Zebrastreifen) sollama yapmak yasaktır! (StVO § 26 Abs. 3)');
                    }
                }
            }
        }
        if (window.PilotLeftTurnScenario && window.PilotLeftTurnScenario.active) {
            window.PilotLeftTurnScenario.update(dt);
        }
        if (window.LeftTurnScenario && window.LeftTurnScenario.active) {
            window.LeftTurnScenario.update(dt, {
                car,
                speed,
                targetSpeed,
                turnIntent,
                activeTurnAnim,
                trafficLights,
                trafficCars,
                scene,
                roadGraph,
                reportViolation: reportExamViolation
            });
            const btnLts = document.getElementById('btn-left-turn-scenario');
            if (btnLts && !window.LeftTurnScenario.active) {
                btnLts.innerText = '🎯 Sola Dönüş Senaryosu (Shift+L)';
            }
        }
        if (inAccelLane && (!activeAutoZone || activeAutoZone.type !== 'accel' || activeAutoZone.exactDistFromMerge >= activeAutoZone.accelLen - 45)) {
            inAccelLane = false;
        }
        if (
            onAuxAccelLane && currentEdge && !currentEdge.hasAuxRightLane &&
            activeAutoZone && activeAutoZone.type === 'accel' &&
            activeAutoZone.exactDistFromMerge >= activeAutoZone.accelLen - 45
        ) {
            onAuxAccelLane = false;
            laneIndexFromRight = 0;
        }
        if (activeAutoZone) {
            if (activeAutoZone.type === 'decel' && turnIntent === 'right' && activeAutoZone.exactDistToExit <= activeAutoZone.decelLen) showPriorityBanner('decel_lane');
            else if (inAccelLane && activeAutoZone.type === 'accel' && activeAutoZone.exactDistFromMerge < activeAutoZone.accelLen - 45) showPriorityBanner('accel_lane');
        }

        const fn = roadGraph.get(currentFromId), tn = roadGraph.get(currentToId);
        const ratio = edgeLength > 0 ? Math.max(0, Math.min(1, edgeDist / edgeLength)) : 0;
        const sh = Math.atan2(tn.x - fn.x, tn.z - fn.z);

        const mergeTargetNode = currentEdge && currentEdge.highway === 'motorway_link' && currentToId
            ? roadGraph.get(currentToId)
            : null;
        const isRampMergeApproach = Boolean(
            mergeTargetNode &&
            edgeLength - edgeDist < 40 &&
            mergeTargetNode.neighbors.some(next => next.highway === 'motorway')
        );
        let targetYaw = sh;
        if (isRampMergeApproach && mergeTargetNode && !onAuxAccelLane) {
            const remaining = Math.max(0, edgeLength - edgeDist);
            const t = Math.max(0, Math.min(1, 1 - remaining / 40));
            const nextMotorway = mergeTargetNode.neighbors.reduce((best, next) => {
                if (next.highway !== 'motorway') return best;
                const nextNode = roadGraph.get(next.to);
                if (!nextNode) return best;
                const heading = Math.atan2(nextNode.x - mergeTargetNode.x, nextNode.z - mergeTargetNode.z);
                const diff = Math.abs(normalizeAngle(heading - sh));
                return !best || diff < best.diff ? { heading, diff } : best;
            }, null);
            if (nextMotorway) {
                targetYaw += normalizeAngle(nextMotorway.heading - sh) * t;
            }
        } else if (!activeTurnAnim && !onAuxAccelLane && turnIntent === 'straight' && tn && (edgeLength - edgeDist) < 8.0) {
            const cont = (tn.neighbors || []).reduce((best, ne) => {
                if (!ne || ne.to === fn.id) return best;
                const nn = roadGraph.get(ne.to);
                if (!nn) return best;
                const nh = Math.atan2(nn.x - tn.x, nn.z - tn.z);
                const diff = Math.abs(normalizeAngle(nh - sh));
                return (!best || diff < best.diff) ? { heading: nh, diff } : best;
            }, null);
            if (cont && cont.diff < 0.45) {
                const u = Math.max(0, Math.min(1, 1 - (edgeLength - edgeDist) / 8.0));
                const s = u * u * (3 - 2 * u);
                targetYaw += normalizeAngle(cont.heading - sh) * (s * 0.5);
            }
        }

        if (activeTurnAnim) {
            const targetTurnEdge = activeTurnAnim.endEdge || activeTurnAnim.nextEdge;
            const targetTurnNodeA = activeTurnAnim.endNodeA || activeTurnAnim.currNode;
            if (targetTurnEdge && targetTurnNodeA && (laneIndexFromRight > 0 || forceLeftPass)) {
                const desiredEndOff = (onAuxAccelLane && targetTurnEdge.highway === 'motorway')
                    ? ((targetTurnEdge.width || 9.6) * 0.5) + 1.6
                    : getTargetLaneOffset(targetTurnEdge, 'straight', 99);
                activeTurnAnim.endOff += (desiredEndOff - activeTurnAnim.endOff) * Math.min(1, 5.0 * dt);
                activeTurnAnim.toX = targetTurnNodeA.x + Math.sin(activeTurnAnim.endHeading) * activeTurnAnim.exitDist - Math.cos(activeTurnAnim.endHeading) * activeTurnAnim.endOff;
                activeTurnAnim.toZ = targetTurnNodeA.z + Math.cos(activeTurnAnim.endHeading) * activeTurnAnim.exitDist + Math.sin(activeTurnAnim.endHeading) * activeTurnAnim.endOff;
            }
            if (speed > 0.1) {
                activeTurnAnim.t += dt * (Math.abs(speed) / (activeTurnAnim.refSpeed || 3.8));
            }
            const u = Math.min(1, activeTurnAnim.t / activeTurnAnim.duration);
            const iu = 1 - u;
            car.position.x = iu * iu * activeTurnAnim.fromX + 2 * iu * u * activeTurnAnim.ctrlX + u * u * activeTurnAnim.toX;
            car.position.z = iu * iu * activeTurnAnim.fromZ + 2 * iu * u * activeTurnAnim.ctrlZ + u * u * activeTurnAnim.toZ;

            const dxT = 2 * iu * (activeTurnAnim.ctrlX - activeTurnAnim.fromX) + 2 * u * (activeTurnAnim.toX - activeTurnAnim.ctrlX);
            const dzT = 2 * iu * (activeTurnAnim.ctrlZ - activeTurnAnim.fromZ) + 2 * u * (activeTurnAnim.toZ - activeTurnAnim.ctrlZ);
            const slerpYaw = activeTurnAnim.startHeading + shortestAngleDiff(activeTurnAnim.startHeading, activeTurnAnim.endHeading) * u;
            let tangent = slerpYaw;
            if (Math.hypot(dxT, dzT) > 1e-4) {
                const rawTangent = Math.atan2(dxT, dzT);
                const wrongSide = (activeTurnAnim.turnDir === 'right' && shortestAngleDiff(activeTurnAnim.startHeading, rawTangent) > 0.03) ||
                    (activeTurnAnim.turnDir === 'left' && shortestAngleDiff(activeTurnAnim.startHeading, rawTangent) < -0.03);
                if (!wrongSide && Math.abs(shortestAngleDiff(slerpYaw, rawTangent)) < 1.85) {
                    tangent = rawTangent;
                }
            }
            const desiredYaw = onAuxAccelLane ? sh : (isRampMergeApproach ? targetYaw : tangent);
            const yawDiff = shortestAngleDiff(car.rotation.y, desiredYaw);
            const maxTurnStep = Math.max(1.2, Math.abs(speed) * 1.1 + 1.5) * dt;
            const turnDelta = yawDiff * Math.min(1, 12 * dt);
            car.rotation.y = shortestAngleDiff(0, car.rotation.y + Math.sign(turnDelta) * Math.min(Math.abs(turnDelta), maxTurnStep));

            if (u >= 1) {
                logTurnEvent('TURN_END', {
                    type: activeTurnAnim.type || 'bezier',
                    spd: +speed.toFixed(1),
                    yawDeg: +(car.rotation.y * 57.3).toFixed(1)
                });
                if (activeTurnAnim.endEdge && activeTurnAnim.endFromId && activeTurnAnim.endToId) {
                    currentFromId = activeTurnAnim.endFromId;
                    currentToId = activeTurnAnim.endToId;
                    edgeLength = activeTurnAnim.endEdge.len;
                    updateRoadHUD(activeTurnAnim.endEdge);
                }
                edgeDist = activeTurnAnim.exitDist;
                currentLatOffset = activeTurnAnim.endOff;
                car.position.x = activeTurnAnim.toX;
                car.position.z = activeTurnAnim.toZ;
                activeTurnAnim = null;
            }
        } else {
            if (speed > 0.1) {
                let targetLat = onAuxAccelLane && currentEdge
                    ? ((currentEdge.width || 9.6) * 0.5) + 1.6
                    : getTargetLaneOffset(currentEdge, turnIntent, edgeLength - edgeDist);
                const isLinkEdge = currentEdge && (currentEdge.highway === 'motorway_link' || currentEdge.highway === 'trunk_link');
                if (!onAuxAccelLane && currentEdge && (!isRampMergeApproach || isLinkEdge)) {
                    const maxSafeLat = isLinkEdge
                        ? Math.max(0, ((currentEdge.width || 5.0) * 0.5) - 1.1)
                        : Math.max(0.5, ((currentEdge.width || 7.0) * 0.5) - 1.0);
                    targetLat = Math.max(-maxSafeLat, Math.min(maxSafeLat, targetLat));
                    if (isLinkEdge) {
                        currentLatOffset = Math.max(-maxSafeLat, Math.min(maxSafeLat, currentLatOffset));
                    }
                }
                const latDiff = targetLat - currentLatOffset;
                const easeRate = isRampMergeApproach
                    ? 5.0
                    : (currentEdge && !onAuxAccelLane && (currentEdge.hasAuxRightLane || currentEdge.hasAccelLane)
                        ? Math.max(3.5, Math.abs(speed) * 0.25)
                        : 2.6);
                const maxLatSpeed = isRampMergeApproach
                    ? 4.0
                    : Math.max(0.7, Math.min(2.4, Math.abs(speed) * 0.30));
                const rawLatStep = latDiff * (1 - Math.exp(-easeRate * dt));
                currentLatOffset += Math.sign(rawLatStep) * Math.min(Math.abs(rawLatStep), maxLatSpeed * dt);
            }

            if (!onAuxAccelLane && currentEdge && (currentEdge.highway === 'motorway_link' || currentEdge.highway === 'trunk_link')) {
                const maxSafeLinkLat = Math.max(0, ((currentEdge.width || 5.0) * 0.5) - 1.1);
                currentLatOffset = Math.max(-maxSafeLinkLat, Math.min(maxSafeLinkLat, currentLatOffset));
            }
            const targetX = fn.x + (tn.x - fn.x) * ratio - Math.cos(sh) * currentLatOffset;
            const targetZ = fn.z + (tn.z - fn.z) * ratio + Math.sin(sh) * currentLatOffset;
            const posBlend = Math.min(1, (edgeLength < 10 ? 5.5 : 8.0) * dt);
            car.position.x += (targetX - car.position.x) * posBlend;
            car.position.z += (targetZ - car.position.z) * posBlend;
            const desiredYaw = onAuxAccelLane ? sh : targetYaw;
            const yawDiff = shortestAngleDiff(car.rotation.y, desiredYaw);
            const yawBlend = Math.min(1, (edgeLength < 10 ? 4.5 : 6.0) * dt);
            const maxYawStep = Math.max(0.8, Math.abs(speed) * 0.95 + 1.2) * dt;
            const yawStep = yawDiff * yawBlend;
            car.rotation.y = shortestAngleDiff(0, car.rotation.y + Math.sign(yawStep) * Math.min(Math.abs(yawStep), maxYawStep));
        }

        const startY = currentEdge?.y1 ?? currentEdge?.yOffset ?? 0.12;
        const endY = currentEdge?.y2 ?? currentEdge?.yOffset ?? startY;
        const surfaceRatio = edgeLength > 0 ? Math.max(0, Math.min(1, edgeDist / edgeLength)) : 0;
        const targetY = activeTurnAnim
            ? (activeTurnAnim.startY + (activeTurnAnim.endY - activeTurnAnim.startY) *
                Math.min(1, activeTurnAnim.t / activeTurnAnim.duration))
            : (startY + (endY - startY) * surfaceRatio);
        const targetPitch = (edgeLength > 0.5 && !activeTurnAnim) ? -Math.atan2(endY - startY, edgeLength) : 0;
        car.position.y = targetY + 0.08;
        car.rotation.x += (targetPitch - car.rotation.x) * Math.min(1, 10 * dt);
        let activeSignal = null;
        if (hazardLights) {
            activeSignal = 'hazard';
        } else if (turnIntent === 'right' || turnIntent === 'left') {
            activeSignal = turnIntent;
        } else if (activeTurnAnim && activeTurnAnim.turnDir) {
            activeSignal = activeTurnAnim.turnDir;
        } else if (!activeTurnAnim) {
            const targetLatNow = onAuxAccelLane && currentEdge
                ? ((currentEdge.width || 9.6) * 0.5) + 1.6
                : getTargetLaneOffset(currentEdge, turnIntent, edgeLength - edgeDist);
            const latChange = targetLatNow - currentLatOffset;
            if (latChange > 0.55) activeSignal = 'right';
            else if (latChange < -0.55) activeSignal = 'left';
        }
        const nowMs = performance.now();
        const effSignal = hazardLights ? 'hazard' : (turnSignal || activeSignal);
        const leftBlink = effSignal === 'hazard' || effSignal === 'left';
        const rightBlink = effSignal === 'hazard' || effSignal === 'right';
        if (typeof carLeftBlinkers !== 'undefined') {
            updateSequentialBlinkers(carLeftBlinkers, leftBlink, nowMs);
            updateSequentialBlinkers(carRightBlinkers, rightBlink, nowMs);
        }

        if (prevCarX !== null && prevCarZ !== null && prevCarYaw !== null) {
            const stepM = Math.hypot(car.position.x - prevCarX, car.position.z - prevCarZ);
            const stepYawDeg = Math.abs(normalizeAngle(car.rotation.y - prevCarYaw)) * 57.3;
            if ((stepM > Math.max(1.2, Math.abs(speed) * dt * 2.5) || stepYawDeg > 18 || dt > 0.07) && (totalTime - lastJumpLogTime >= 0.15)) {
                lastJumpLogTime = totalTime;
                logTurnEvent('JUMP', {
                    dtMs: Math.round(dt * 1000),
                    stepM: +stepM.toFixed(2),
                    stepYawDeg: +stepYawDeg.toFixed(1),
                    spd: +speed.toFixed(1),
                    inTurn: !!activeTurnAnim,
                    turnType: activeTurnAnim ? (activeTurnAnim.type || 'bezier') : null
                });
            }
        }
        prevCarX = car.position.x;
        prevCarZ = car.position.z;
        prevCarYaw = car.rotation.y;
    }

    if (window.ExamArena && window.ExamArena.active) {
        const nowMs = performance.now();
        const effSig = hazardLights ? 'hazard' : turnSignal;
        const leftBlink = effSig === 'hazard' || effSig === 'left';
        const rightBlink = effSig === 'hazard' || effSig === 'right';
        if (typeof carLeftBlinkers !== 'undefined') {
            updateSequentialBlinkers(carLeftBlinkers, leftBlink, nowMs);
            updateSequentialBlinkers(carRightBlinkers, rightBlink, nowMs);
        }
    }

    let sigHud = document.getElementById('signal-hud');
    if (!sigHud) {
        const topHud = document.getElementById('top-hud');
        if (topHud) {
            sigHud = document.createElement('div');
            sigHud.id = 'signal-hud';
            sigHud.style.cssText = 'display:none; padding:4px 12px; border-radius:6px; font-weight:800; font-size:13px; background:rgba(15,23,42,0.9); color:#ffa500; border:1px solid #ffa500; cursor:pointer; pointer-events:auto; user-select:none;';
            sigHud.title = 'Sinyali iptal et (X)';
            sigHud.addEventListener('click', (e) => {
                e.stopPropagation();
                cancelTurnSignal();
            });
            topHud.appendChild(sigHud);
        }
    }
    syncSignalButtonsUI();
    if (sigHud) {
        if (turnSignal === 'left') {
            sigHud.style.display = 'inline-flex';
            sigHud.style.alignItems = 'center';
            sigHud.style.gap = '6px';
            sigHud.style.opacity = '1';
            sigHud.innerHTML = `<svg class="hud-ico signal-arrow" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg><span>${_t('hud.signalLeft')}</span>`;
        } else if (turnSignal === 'right') {
            sigHud.style.display = 'inline-flex';
            sigHud.style.alignItems = 'center';
            sigHud.style.gap = '6px';
            sigHud.style.opacity = '1';
            sigHud.innerHTML = `<span>${_t('hud.signalRight')}</span><svg class="hud-ico signal-arrow" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg><span>✕</span>`;
        } else {
            sigHud.style.display = 'none';
        }
    }

    const kmhDisp = Math.abs(Math.round(speed * 3.6));
    hudEl.innerHTML = speed < -0.1
        ? `R ${kmhDisp}<span>km/h</span>`
        : `${kmhDisp}<span>km/h</span>`;
    const activeSpeedLimit = (typeof currentLimitKmh === 'number' && currentLimitKmh > 0) ? currentLimitKmh : 50;
    const overLimitKmh = kmhDisp - activeSpeedLimit;
    hudEl.classList.toggle('is-over-soft', overLimitKmh > 2 && overLimitKmh <= 5);
    hudEl.classList.toggle('is-over-hard', overLimitKmh > 5);
    if (speedSignEl) {
        speedSignEl.classList.toggle('is-speeding', overLimitKmh > 5);
    }

    const hudAmpelEl = document.getElementById('hud-ampel');
    if (hudAmpelEl && typeof trafficLights !== 'undefined' && car) {
        const pFwdX = Math.sin(car.rotation.y);
        const pFwdZ = Math.cos(car.rotation.y);
        let aheadTl = null, bestFwd = 45;
        for (let i = 0; i < trafficLights.length; i++) {
            const tl = trafficLights[i];
            if (tl.x === undefined || tl.z === undefined || !tl.state) continue;
            const dx = tl.x - car.position.x;
            const dz = tl.z - car.position.z;
            const fwd = dx * pFwdX + dz * pFwdZ;
            const lat = Math.abs(dx * (-pFwdZ) + dz * pFwdX);
            if (fwd > 0 && fwd < bestFwd && lat < 14) {
                bestFwd = fwd;
                aheadTl = tl;
            }
        }
        if (!aheadTl) {
            hudAmpelEl.style.display = 'none';
        } else {
            hudAmpelEl.style.display = 'flex';
            const st = aheadTl.state.main;
            const isR = st === 'red' || st === 'red_yellow' || (st === 'blink_red' && blinkPhaseOn);
            const isY = st === 'yellow' || st === 'red_yellow' || (st === 'blink_yellow' && blinkPhaseOn);
            const isG = st === 'green';
            const rEl = document.getElementById('ampel-r');
            const yEl = document.getElementById('ampel-y');
            const gEl = document.getElementById('ampel-g');
            const lblEl = document.getElementById('ampel-label');
            if (rEl) rEl.className = 'ampel-dot' + (isR ? ' on-r' : '');
            if (yEl) yEl.className = 'ampel-dot' + (isY ? ' on-y' : '');
            if (gEl) gEl.className = 'ampel-dot' + (isG ? ' on-g' : '');
            let txt = st === 'blink_yellow' ? _t('hud.ampelBlinkYellow') :
                (st === 'blink_red' ? _t('hud.ampelBlinkRed') :
                    (st === 'red' ? _t('hud.ampelRed') :
                        (st === 'red_yellow' ? _t('hud.ampelRedYellow') :
                            (st === 'green' ? _t('hud.ampelGreen') : _t('hud.ampelYellow')))));
            if (aheadTl.config && aheadTl.config.grunpfeil) txt += ' • ➡️ Grünpfeil';
            else if (aheadTl.state.arrowRight === 'green') txt += _t('hud.ampelArrowRight');
            if (lblEl) lblEl.innerText = txt;
        }
    }
    }
    updateTouchLaneButtonsVisibility(isSuperman);
    if (isSuperman) {
        window.SupermanMode.update(dt, camera, totalTime);
    } else if (followCamera) {
        if (camYaw === null) camYaw = car.rotation.y;
        camYaw += normalizeAngle(car.rotation.y - camYaw) * (1 - Math.exp(-7 * dt));
        if (shoulderLookMinTimer > 0) shoulderLookMinTimer = Math.max(0, shoulderLookMinTimer - dt);
        const activeLookDir = shoulderLookHold !== 0 ? shoulderLookHold : (shoulderLookMinTimer > 0 ? (shoulderLookAngle >= 0 ? -1 : 1) : 0);
        const targetShoulderAngle = activeLookDir === -1 ? (80 * Math.PI / 180) : (activeLookDir === 1 ? -(80 * Math.PI / 180) : 0);
        shoulderLookAngle += (targetShoulderAngle - shoulderLookAngle) * (1 - Math.exp(-10 * dt));

        const viewYaw = camYaw;
        const sx = (window.ExamArena && window.ExamArena.active) ? (window.ExamArena.shakeX || 0) : 0;
        const sy = (window.ExamArena && window.ExamArena.active) ? (window.ExamArena.shakeY || 0) : 0;
        camera.position.set(
            car.position.x - Math.sin(viewYaw) * 10 + sx,
            car.position.y + 4.5 + sy,
            car.position.z - Math.cos(viewYaw) * 10
        );
        if (Math.abs(shoulderLookAngle) > 0.02) {
            const lookYaw = car.rotation.y + shoulderLookAngle;
            camera.lookAt(
                car.position.x + Math.sin(lookYaw) * 12,
                car.position.y + 1.5,
                car.position.z + Math.cos(lookYaw) * 12
            );
        } else {
            camera.lookAt(car.position.x, car.position.y + 1.5, car.position.z);
        }
    } else {
        const forward = new THREE.Vector3();
        camera.getWorldDirection(forward);
        forward.y = 0;
        if (forward.lengthSq() > 0) forward.normalize();
        const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
        const movement = new THREE.Vector3();
        if (freeCamKeys.has('w') || freeCamKeys.has('arrowup')) movement.add(forward);
        if (freeCamKeys.has('s') || freeCamKeys.has('arrowdown')) movement.sub(forward);
        if (freeCamKeys.has('a') || freeCamKeys.has('arrowleft')) movement.sub(right);
        if (freeCamKeys.has('d') || freeCamKeys.has('arrowright')) movement.add(right);
        if (freeCamKeys.has('e')) movement.y += 1;
        if (freeCamKeys.has('q')) movement.y -= 1;
        if (movement.lengthSq() > 0) {
            movement.normalize().multiplyScalar((freeCamKeys.has('shift') ? 120 : 45) * dt);
            movement.y = Math.max(2, camera.position.y + movement.y) - camera.position.y;
            camera.position.add(movement);
            controls.target.add(movement);
        }
        controls.update();
    }

    if (!isSuperman) {
        const targetFov = Math.abs(speed) > 8.3
            ? 60 + Math.min(8, Math.max(0, Math.abs(speed) - 8.3) * 0.35)
            : 60;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov += (targetFov - camera.fov) * Math.min(1, 3 * dt);
            camera.updateProjectionMatrix();
        }
    }

    const activeFocusPos = isSuperman && window.SupermanMode.position ? window.SupermanMode.position : (car ? car.position : null);
    if (!isSuperman && typeof updateExamDestinationHUD === 'function' && car) updateExamDestinationHUD();
    if (!isSuperman && typeof window.updateNavigationHUD === 'function' && car) window.updateNavigationHUD(car);
    if (typeof window.updateHamburgPoiVisibility === 'function' && activeFocusPos) window.updateHamburgPoiVisibility(activeFocusPos.x, activeFocusPos.z);
    if (window.HumanNPCs && activeFocusPos) {
        if (isSuperman) {
            _supermanNpcProxy.position.x = activeFocusPos.x;
            _supermanNpcProxy.position.y = activeFocusPos.y;
            _supermanNpcProxy.position.z = activeFocusPos.z;
            window.HumanNPCs.update(dt, _supermanNpcProxy);
        } else {
            window.HumanNPCs.update(dt, car);
        }
    }
    if (minimapVisible) renderMinimap();

    if (window.AutoAudit) {
        window.AutoAudit.active = false;
        window.AutoAudit.start = () => {};
        window.AutoAudit.tick = () => {};
    }

    if (window.AstraAudit && window.AstraAudit.active) {
        const streetNameNow = (typeof currentEdge !== 'undefined' && currentEdge && currentEdge.name)
            ? currentEdge.name
            : (streetHudEl ? streetHudEl.innerText : '');
        const cmd = window.AstraAudit.tick(dt, {
            car,
            speed,
            targetSpeed,
            turnIntent,
            laneIndexFromRight,
            limitKmh: typeof getActiveSpeedLimitKmh === 'function' ? getActiveSpeedLimitKmh(currentEdge) : (currentLimitKmh || 50),
            street: streetNameNow,
            trafficCars: typeof trafficCars !== 'undefined' ? trafficCars : []
        });
        if (cmd) {
            if (cmd.targetSpeed !== undefined) targetSpeed = cmd.targetSpeed;
            if (cmd.turnIntent && cmd.turnIntent !== turnIntent) setTurnIntent(cmd.turnIntent);
        }
    }

    if (window.SfxEngine && typeof window.SfxEngine.update === 'function') {
        let nearestNpcDist = Infinity;
        let nearestNpcSpeedKmh = 0;
        const listenerPos = (isSuperman && window.SupermanMode && window.SupermanMode.position)
            ? window.SupermanMode.position
            : (car ? car.position : null);
        if (listenerPos && typeof trafficCars !== 'undefined' && Array.isArray(trafficCars)) {
            for (let i = 0; i < trafficCars.length; i++) {
                const tc = trafficCars[i];
                if (!tc || !tc.group || !tc.group.visible) continue;
                const d = Math.hypot(tc.group.position.x - listenerPos.x, tc.group.position.z - listenerPos.z);
                if (d < nearestNpcDist) {
                    nearestNpcDist = d;
                    nearestNpcSpeedKmh = Math.abs((tc.currentSpeed || 0) * 3.6);
                }
            }
        }
        window.SfxEngine.update({
            dt,
            mode: isSuperman ? 'superman' : 'car',
            isSuperman,
            speedKmh: Math.abs((speed || 0) * 3.6),
            braking: !!(isReverseKeyHeld || heldDriveKeys.has('s') || heldDriveKeys.has('arrowdown')),
            turnSignal,
            weatherMode: (typeof skyAtmosphere !== 'undefined' && skyAtmosphere && typeof skyAtmosphere.getWeatherMode === 'function')
                ? skyAtmosphere.getWeatherMode()
                : 'sunny',
            supermanPhase: window.SupermanMode ? window.SupermanMode.phase : 'idle',
            supermanSpeed: window.SupermanMode ? window.SupermanMode.speed : 0,
            supermanAltitude: (window.SupermanMode && window.SupermanMode.position) ? (window.SupermanMode.position.y || 0) : 0,
            supermanTurbo: window.SupermanMode ? window.SupermanMode.turboActive : false,
            nearestNpcDist,
            nearestNpcSpeedKmh
        });
    }

    if (typeof window.updateStreetLabels === 'function') window.updateStreetLabels(camera);
    renderer.render(scene, camera);
}

// --- SAĞ ÜST KÖŞE 2D MİNİ HARİTA ([N] Tuşu) ---
let minimapVisible = false;
const MINIMAP_SIZE = 260;
const MINIMAP_SCALE = 0.5; // ~260 m yarıçap (ön görüş ~338 m)

const minimapCanvas = (() => {
    const c = document.createElement('canvas');
    c.id = 'minimap-canvas';
    c.width = MINIMAP_SIZE;
    c.height = MINIMAP_SIZE;
    c.style.cssText = [
        'position:fixed',
        'top:102px',
        'left:10px',
        'z-index:1200',
        'width:240px',
        'height:240px',
        'max-width:min(240px, 44vw)',
        'max-height:min(240px, 44vw)',
        'border-radius:50%',
        'background:rgba(10,16,13,0.90)',
        'border:1.5px solid rgba(255,255,255,0.28)',
        'box-shadow:0 10px 28px rgba(0,0,0,0.52)',
        'display:none',
        'opacity:0',
        'transform:scale(0.95)',
        'pointer-events:auto',
        'cursor:pointer'
    ].join(';');
    c.addEventListener('click', (e) => {
        e.stopPropagation();
        if (minimapVisible) toggleMinimap();
    });
    if (document.body) document.body.appendChild(c);
    return c;
})();

const minimapHintEl = (() => {
    const el = document.createElement('div');
    el.id = 'minimap-hint';
    el.setAttribute('aria-label', 'Harita ve Rota');
    el.innerHTML = '<svg class="hud-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg><span class="btn-label" id="minimap-hint-label">Harita</span>';
    el.style.cssText = [
        'padding:6px 10px',
        'border-radius:8px',
        'background:rgba(15,23,42,0.82)',
        'color:#cbd5e1',
        'border:1px solid rgba(255,255,255,0.2)',
        'font:600 12px/1.2 system-ui,-apple-system,sans-serif',
        'cursor:pointer',
        'user-select:none',
        'display:inline-flex',
        'align-items:center',
        'gap:5px'
    ].join(';');
    el.addEventListener('click', () => toggleMinimap());
    const slot = document.getElementById('minimap-hint-slot');
    if (slot) slot.appendChild(el);
    return el;
})();

function syncMinimapUI() {
    if (minimapVisible) {
        minimapCanvas.style.display = 'block';
        requestAnimationFrame(() => {
            minimapCanvas.style.opacity = '1';
            minimapCanvas.style.transform = 'scale(1)';
        });
    } else {
        minimapCanvas.style.opacity = '0';
        minimapCanvas.style.transform = 'scale(0.95)';
        minimapCanvas.style.display = 'none';
    }
    minimapCanvas.classList.toggle('is-open', minimapVisible);
    const topRightMapBtn = document.getElementById('hud-map-btn');
    if (topRightMapBtn) {
        topRightMapBtn.classList.toggle('is-active', minimapVisible);
        topRightMapBtn.setAttribute('aria-pressed', minimapVisible ? 'true' : 'false');
    }
    if (minimapHintEl) {
        minimapHintEl.classList.toggle('is-open', minimapVisible);
        minimapHintEl.style.opacity = minimapVisible ? '0.9' : '0.95';
        const hasRoute = Boolean(
            (Array.isArray(window.activeRouteNodes) && window.activeRouteNodes.length >= 2) ||
            (Array.isArray(window.activeNavPath) && window.activeNavPath.length >= 2)
        );
        minimapHintEl.classList.toggle('is-active', hasRoute);
        const lbl = document.getElementById('minimap-hint-label');
        if (lbl) lbl.textContent = hasRoute ? 'Rota' : 'Harita';
    }
}

function toggleMinimap() {
    minimapVisible = !minimapVisible;
    syncMinimapUI();
    if (minimapVisible) renderMinimap();
}

function renderMinimap() {
    if (!minimapVisible || !minimapCanvas || !car || typeof roadGraph === 'undefined') return;
    const ctx = minimapCanvas.getContext('2d');
    if (!ctx) return;

    const isSupermanTrack = !!(window.SupermanMode && window.SupermanMode.active && window.SupermanMode.position);
    const cx = MINIMAP_SIZE * 0.5;
    const cy = MINIMAP_SIZE * 0.55;
    const radius = MINIMAP_SIZE * 0.5 - 1;
    const px = isSupermanTrack ? window.SupermanMode.position.x : car.position.x;
    const pz = isSupermanTrack ? window.SupermanMode.position.z : car.position.z;
    const trackYaw = isSupermanTrack ? (window.SupermanMode.yaw || 0) : car.rotation.y;
    const arrowHeading = Math.atan2(Math.sin(trackYaw), -Math.cos(trackYaw));
    const mapRot = -arrowHeading;
    const roadRange = 360;

    ctx.clearRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

    ctx.save();
    ctx.beginPath();
    ctx.arc(MINIMAP_SIZE * 0.5, MINIMAP_SIZE * 0.5, radius, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#0b1410';
    ctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

    // Heading-Up dönüşümü: araç önü daima yukarı (12 yönü) bakar
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(mapRot);

    // 1. Yollar (alt katman ara/servis, üst katman ana caddeler)
    const majorSegs = [];
    const minorSegs = [];
    const labelCandidates = [];
    const drawnPairs = new Set();
    const majorSet = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link']);

    roadGraph.forEach((node) => {
        if (Math.abs(node.x - px) > roadRange || Math.abs(node.z - pz) > roadRange) return;
        const nbs = node.neighbors || [];
        for (let i = 0; i < nbs.length; i++) {
            const e = nbs[i];
            const toNode = roadGraph.get(e.to);
            if (!toNode) continue;
            if (Math.hypot(node.x - px, node.z - pz) > roadRange && Math.hypot(toNode.x - px, toNode.z - pz) > roadRange) continue;
            const pairKey = node.id < e.to ? `${node.id}|${e.to}` : `${e.to}|${node.id}`;
            if (drawnPairs.has(pairKey)) continue;
            drawnPairs.add(pairKey);

            const x1 = (node.x - px) * MINIMAP_SCALE;
            const y1 = (node.z - pz) * MINIMAP_SCALE;
            const x2 = (toNode.x - px) * MINIMAP_SCALE;
            const y2 = (toNode.z - pz) * MINIMAP_SCALE;
            const seg = [x1, y1, x2, y2];
            const isMajor = majorSet.has(e.highway);
            if (isMajor) majorSegs.push(seg);
            else minorSegs.push(seg);

            if (e.name && typeof e.name === 'string') {
                const trimmed = e.name.trim();
                if (trimmed.length >= 2) {
                    labelCandidates.push({
                        name: trimmed,
                        mx: (x1 + x2) * 0.5,
                        my: (y1 + y2) * 0.5,
                        isMajor
                    });
                }
            }
        }
    });

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (minorSegs.length > 0) {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < minorSegs.length; i++) {
            const s = minorSegs[i];
            ctx.moveTo(s[0], s[1]);
            ctx.lineTo(s[2], s[3]);
        }
        ctx.stroke();
    }

    if (majorSegs.length > 0) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < majorSegs.length; i++) {
            const s = majorSegs[i];
            ctx.moveTo(s[0], s[1]);
            ctx.lineTo(s[2], s[3]);
        }
        ctx.stroke();
    }

    // Aktif/bulunulan yol vurgusu (sarı ton)
    if (typeof currentFromId !== 'undefined' && typeof currentToId !== 'undefined' && currentFromId && currentToId) {
        const cfn = roadGraph.get(currentFromId);
        const ctn = roadGraph.get(currentToId);
        if (cfn && ctn) {
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 4.0;
            ctx.beginPath();
            ctx.moveTo((cfn.x - px) * MINIMAP_SCALE, (cfn.z - pz) * MINIMAP_SCALE);
            ctx.lineTo((ctn.x - px) * MINIMAP_SCALE, (ctn.z - pz) * MINIMAP_SCALE);
            ctx.stroke();
        }
    }

    // 2. Aktif rota çizgisi
    const activeRoute = (Array.isArray(window.activeRouteNodes) && window.activeRouteNodes.length >= 2)
        ? window.activeRouteNodes
        : ((Array.isArray(window.activeNavPath) && window.activeNavPath.length >= 2)
            ? window.activeNavPath
            : ((window.AutoAudit && window.AutoAudit.active && Array.isArray(autoRouteNodes) && autoRouteNodes.length >= 2) ? autoRouteNodes : null));

    let routeLastNode = null;
    if (activeRoute) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < activeRoute.length; i++) {
            const nd = roadGraph.get(activeRoute[i]);
            if (!nd) continue;
            const lx = (nd.x - px) * MINIMAP_SCALE;
            const ly = (nd.z - pz) * MINIMAP_SCALE;
            if (!started) { ctx.moveTo(lx, ly); started = true; }
            else ctx.lineTo(lx, ly);
            routeLastNode = nd;
        }
        if (started) ctx.stroke();
    }

    ctx.restore();

    // 2b. Görünür cadde isimleri (tekilleştirilmiş, okunaklı ve dik)
    if (labelCandidates.length > 0) {
        const cosR = Math.cos(mapRot), sinR = Math.sin(mapRot);
        const usedNames = new Set();
        const placedLabels = [];
        labelCandidates.sort((a, b) => (b.isMajor ? 1 : 0) - (a.isMajor ? 1 : 0));

        ctx.save();
        ctx.font = '600 9px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (let i = 0; i < labelCandidates.length && placedLabels.length < 10; i++) {
            const c = labelCandidates[i];
            if (usedNames.has(c.name)) continue;
            const sx = cx + c.mx * cosR - c.my * sinR;
            const sy = cy + c.mx * sinR + c.my * cosR;
            if (Math.hypot(sx - MINIMAP_SIZE * 0.5, sy - MINIMAP_SIZE * 0.5) > MINIMAP_SIZE * 0.5 - 24) continue;
            if (Math.hypot(sx - cx, sy - cy) < 22) continue;

            let tooClose = false;
            for (let j = 0; j < placedLabels.length; j++) {
                if (Math.hypot(sx - placedLabels[j].sx, sy - placedLabels[j].sy) < 42) {
                    tooClose = true;
                    break;
                }
            }
            if (tooClose) continue;

            usedNames.add(c.name);
            placedLabels.push({ sx, sy });

            const textW = Math.min(110, ctx.measureText(c.name).width);
            const padX = 4;
            const boxW = textW + padX * 2;
            const boxH = 13;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') ctx.roundRect(sx - boxW * 0.5, sy - boxH * 0.5, boxW, boxH, 3);
            else ctx.rect(sx - boxW * 0.5, sy - boxH * 0.5, boxW, boxH);
            ctx.fill();

            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
            ctx.strokeText(c.name, sx, sy, 110);
            ctx.fillStyle = c.isMajor ? '#f8fafc' : '#cbd5e1';
            ctx.fillText(c.name, sx, sy, 110);
        }
        ctx.restore();
    }

    // Hedef pini (dönüşmüş ekran uzayında kenara güvenli kelepçelenmiş)
    if (routeLastNode) {
        const lx = (routeLastNode.x - px) * MINIMAP_SCALE;
        const ly = (routeLastNode.z - pz) * MINIMAP_SCALE;
        const cosR = Math.cos(mapRot), sinR = Math.sin(mapRot);
        const gx = Math.max(12, Math.min(MINIMAP_SIZE - 12, cx + lx * cosR - ly * sinR));
        const gy = Math.max(12, Math.min(MINIMAP_SIZE - 12, cy + lx * sinR + ly * cosR));
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(gx, gy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }

    // Kuzey (N) göstergesi
    const nAng = mapRot - Math.PI * 0.5;
    const nR = MINIMAP_SIZE * 0.5 - 14;
    const nx = MINIMAP_SIZE * 0.5 + Math.cos(nAng) * nR;
    const ny = MINIMAP_SIZE * 0.5 + Math.sin(nAng) * nR;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.arc(nx, ny, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
    ctx.restore();

    // 3. Oyuncu aracı ikonu (cx, cy noktasında sabit tam yukarı bakar)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7.5, 7.5);
    ctx.lineTo(0, 3.8);
    ctx.lineTo(-7.5, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
}

// --- SELGROS ÖJENDORF SINAV VARIŞ NOKTALARI & ROTA PLANLAYICI ---
const EXAM_DESTINATIONS = [
    {
        id: 'oststeinbeker_glinder',
        start: 'SELGROS Öjendorf',
        title: 'Oststeinbeker Weg → Glinder Straße (Sol Dönüş)',
        desc: 'Çift şeritten sola dönüş, kavşak içi şerit takibi',
        matchStreets: ['Oststeinbeker Weg', 'Glinder Straße'],
        isIntersection: true
    },
    {
        id: 'billstedter_haupt',
        start: 'SELGROS Öjendorf',
        title: 'Billstedter Hauptstraße',
        desc: 'Ana arter, yoğun trafik, çoklu kavşak',
        matchStreets: ['Billstedter Hauptstraße']
    },
    {
        id: 'schiffbeker_weg',
        start: 'SELGROS Öjendorf',
        title: 'Schiffbeker Weg',
        desc: 'Paralel alternatif güzergah',
        matchStreets: ['Schiffbeker Weg']
    },
    {
        id: 'ojendorfer_weg',
        start: 'SELGROS Öjendorf',
        title: 'Öjendorfer Weg',
        desc: "Billstedt'i Öjendorf'a bağlayan ara yol",
        matchStreets: ['Öjendorfer Weg']
    },
    {
        id: 'mollner_land',
        start: 'SELGROS Öjendorf',
        title: 'Möllner Landstraße',
        desc: 'Güneydoğu istikameti, çoklu kavşak',
        matchStreets: ['Möllner Landstraße']
    },
    {
        id: 'steinbeker_haupt',
        start: 'SELGROS Öjendorf',
        title: 'Steinbeker Hauptstraße',
        desc: 'Güney istikameti, kentsel trafik',
        matchStreets: ['Steinbeker Hauptstraße']
    }
];
window.EXAM_DESTINATIONS = EXAM_DESTINATIONS;
window.activeRouteNodes = [];

let activeExamDest = null;

window.dynamicNavDestinations = [];
let selectedDestCoords = null;

function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getStartLatLon() {
    if (typeof centerLat === 'number' && typeof centerLon === 'number' && typeof car !== 'undefined' && car) {
        return {
            lat: centerLat - car.position.z / 111320,
            lon: centerLon + car.position.x / 66140
        };
    }
    const latVal = Number(document.getElementById('coord-lat')?.value);
    const lonVal = Number(document.getElementById('coord-lon')?.value);
    return {
        lat: Number.isFinite(latVal) ? latVal : 53.589691,
        lon: Number.isFinite(lonVal) ? lonVal : 10.103539
    };
}

function hideDestAddressSuggestions() {
    const box = document.getElementById('destAddressSuggestions');
    if (box) {
        box.style.display = 'none';
        box.innerHTML = '';
    }
}

window.populateNavStreets = function populateNavStreets() {
    const sel = document.getElementById('nav-dest-select');
    if (!sel) return;
    sel.innerHTML = '';

    const firstOpt = document.createElement('option');
    firstOpt.value = '';
    firstOpt.textContent = '🏁 Varış Noktası Seç (2–3 km)...';
    sel.appendChild(firstOpt);

    const customOpt = document.createElement('option');
    customOpt.value = 'custom_dest';
    customOpt.textContent = '🔍 Özel Varış Adresi Gir...';
    sel.appendChild(customOpt);

    window.dynamicNavDestinations = [];
    const presetSel = document.getElementById('region-preset');
    const presetVal = presetSel ? presetSel.value : '';
    const latVal = document.getElementById('coord-lat')?.value;
    const lonVal = document.getElementById('coord-lon')?.value;
    const presetKey = (presetVal !== 'custom_address') ? findPresetRegionKey(presetVal, latVal, lonVal) : null;

    if (presetKey && PRESET_DESTINATIONS[presetKey]) {
        PRESET_DESTINATIONS[presetKey].forEach((d) => {
            const distLabel = d.distM >= 1000 ? `${(d.distM / 1000).toFixed(1)} km` : `${d.distM} m`;
            const opt = document.createElement('option');
            opt.value = d.id;
            opt.textContent = `🏁 ${d.name} (~${distLabel})`;
            sel.appendChild(opt);
            window.dynamicNavDestinations.push({
                id: d.id,
                title: d.name,
                desc: `Bölge hedefi (~${distLabel})`,
                lat: d.lat,
                lon: d.lon,
                matchStreets: [d.name]
            });
        });
        return;
    }

    // Özel Konum Gir modunda en yakın en fazla 5 bilindik caddeyi listele
    const originX = (typeof car !== 'undefined' && car) ? car.position.x : 0;
    const originZ = (typeof car !== 'undefined' && car) ? car.position.z : 0;
    const hasGraph = typeof roadGraph !== 'undefined' && roadGraph.size > 0;
    if (!hasGraph) return;

    const streetBest = new Map();
    roadGraph.forEach(fromNode => {
        (fromNode.neighbors || []).forEach(edge => {
            if (!edge || !edge.name) return;
            if (!['primary', 'secondary', 'tertiary', 'unclassified', 'residential'].includes(edge.highway)) return;
            const toNode = roadGraph.get(edge.to);
            if (!toNode) return;
            const mx = (fromNode.x + toNode.x) * 0.5;
            const mz = (fromNode.z + toNode.z) * 0.5;
            const dM = Math.hypot(mx - originX, mz - originZ);
            if (dM < 250 || dM > 1400) return;
            const key = String(edge.name ?? '').trim().toLowerCase();
            if (!key) return;
            const isMajor = ['primary', 'secondary', 'tertiary'].includes(edge.highway);
            const prev = streetBest.get(key);
            if (!prev || (isMajor && !prev.isMajor) || (isMajor === prev.isMajor && dM < prev.distM)) {
                streetBest.set(key, {
                    name: edge.name.trim(),
                    highway: edge.highway,
                    isMajor,
                    distM: dM,
                    x: mx,
                    z: mz
                });
            }
        });
    });

    const topFive = [...streetBest.values()]
        .sort((a, b) => (a.isMajor === b.isMajor ? a.distM - b.distM : (a.isMajor ? -1 : 1)))
        .slice(0, 5);

    topFive.forEach((s, idx) => {
        const id = `dyn_top_${idx}`;
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = `🏁 ${s.name} (~${Math.round(s.distM)} m)`;
        sel.appendChild(opt);
        window.dynamicNavDestinations.push({
            id,
            title: s.name,
            desc: `Yakın hedef (~${Math.round(s.distM)} m)`,
            targetX: s.x,
            targetZ: s.z,
            matchStreets: [s.name]
        });
    });
};
window.populateNavStreets();

function clearExamDestination(keepSelect = false) {
    activeExamDest = null;
    window.activeRouteNodes = [];
    window.activeNavPath = [];
    window.activeNavDestName = '';
    if (typeof navLineMesh !== 'undefined' && navLineMesh && typeof scene !== 'undefined') {
        scene.remove(navLineMesh);
        if (navLineMesh.geometry) navLineMesh.geometry.dispose();
        navLineMesh = null;
    }
    const navHud = document.getElementById('nav-hud');
    if (navHud) navHud.style.display = 'none';
    const destHud = document.getElementById('exam-dest-hud');
    if (destHud) destHud.style.display = 'none';
    if (!keepSelect) {
        const sel = document.getElementById('nav-dest-select');
        if (sel) sel.value = '';
    }
    if (minimapVisible) renderMinimap();
}

window.clearNavigation = function clearNavigation() {
    clearExamDestination(false);
};

function renderExamDestinationCard(remDistM) {
    const box = document.getElementById('exam-dest-hud');
    if (!box) return;
    if (!activeExamDest || !activeExamDest.dest) {
        box.style.display = 'none';
        return;
    }
    const titleEl = document.getElementById('exam-dest-title');
    const descEl = document.getElementById('exam-dest-desc');
    const distEl = document.getElementById('exam-dest-dist');
    if (titleEl) titleEl.innerText = `🏁 ${activeExamDest.dest.title}`;
    if (descEl) descEl.innerText = activeExamDest.dest.desc || '';
    if (distEl) distEl.innerText = `📍 Kalan Mesafe (Kuş Uçuşu): ~${Math.max(0, Math.round(remDistM))} m`;
    box.style.display = 'block';
}

function updateExamDestinationHUD() {
    if (!activeExamDest || !activeExamDest.targetNode || !car) return;
    const remM = Math.hypot(activeExamDest.targetNode.x - car.position.x, activeExamDest.targetNode.z - car.position.z);
    if (remM < 22.0) {
        const doneTitle = activeExamDest.dest ? activeExamDest.dest.title : '';
        clearExamDestination(false);
        if (typeof showWarning === 'function') {
            showWarning(_t('hud.navArrived', { title: doneTitle }));
        }
        return;
    }
    renderExamDestinationCard(remM);
}

window.selectExamDestination = function selectExamDestination(destId, customDest = null) {
    if (!destId) {
        clearExamDestination(false);
        return false;
    }
    const dest = customDest ||
        EXAM_DESTINATIONS.find(d => d.id === destId) ||
        window.dynamicNavDestinations.find(d => d.id === destId);
    if (!dest) return false;
    if (typeof roadGraph === 'undefined' || roadGraph.size === 0) {
        if (typeof showWarning === 'function') showWarning(_t('hud.mapLoadingWait'));
        return false;
    }

    const startNodeId = (typeof currentToId !== 'undefined' && currentToId && roadGraph.has(currentToId))
        ? currentToId
        : (typeof currentEdge !== 'undefined' && currentEdge && roadGraph.has(currentEdge.to) ? currentEdge.to : null);
    if (!startNodeId) {
        if (typeof showWarning === 'function') showWarning(_t('hud.navNoStartNode'));
        return false;
    }
    const startNode = roadGraph.get(startNodeId);

    // Düğüm -> sokak adları haritası
    const nodeStreetNames = new Map();
    const recordStreet = (nid, nm) => {
        if (!nid || !nm) return;
        const low = String(nm).trim().toLowerCase();
        if (!low) return;
        let set = nodeStreetNames.get(nid);
        if (!set) { set = new Set(); nodeStreetNames.set(nid, set); }
        set.add(low);
    };
    roadGraph.forEach(nd => {
        (nd.neighbors || []).forEach(e => {
            recordStreet(nd.id, e.name);
            recordStreet(e.to, e.name);
        });
    });

    // İleri yönlü (tek yön uyumlu) Dijkstra
    const dist = new Map([[startNodeId, 0]]);
    const prev = new Map();
    const visited = new Set();
    const pq = [{ id: startNodeId, d: 0 }];

    while (pq.length > 0) {
        const cur = popAutoRouteHeap(pq);
        if (visited.has(cur.id)) continue;
        visited.add(cur.id);
        const nd = roadGraph.get(cur.id);
        if (!nd) continue;
        const nbs = nd.neighbors || [];
        for (let i = 0; i < nbs.length; i++) {
            const e = nbs[i];
            if (!e || !roadGraph.has(e.to)) continue;
            let w = Math.max(1, e.len || 10);
            if (['primary', 'secondary', 'tertiary'].includes(e.highway)) w *= 0.88;
            else if (e.highway === 'service' || e.highway === 'living_street') w *= 1.6;
            const ndCost = cur.d + w;
            if (ndCost < (dist.get(e.to) ?? Infinity)) {
                dist.set(e.to, ndCost);
                prev.set(e.to, cur.id);
                pushAutoRouteHeap(pq, { id: e.to, d: ndCost });
            }
        }
    }

    const nodeHasStreet = (nid, targetLow) => {
        const s = nodeStreetNames.get(nid);
        if (!s) return false;
        for (const nm of s) {
            if (nm.includes(targetLow)) return true;
        }
        return false;
    };

    let targetNode = null;
    if (dest.isIntersection && dest.matchStreets.length >= 2) {
        const s1 = String(dest.matchStreets[0] ?? '').toLowerCase();
        const s2 = String(dest.matchStreets[1] ?? '').toLowerCase();
        const bothReachable = [];
        const s1Nodes = [];
        const s2Nodes = [];

        roadGraph.forEach(nd => {
            if (!dist.has(nd.id)) return;
            const h1 = nodeHasStreet(nd.id, s1);
            const h2 = nodeHasStreet(nd.id, s2);
            if (h1 && h2) bothReachable.push(nd);
            if (h1) s1Nodes.push(nd);
            if (h2) s2Nodes.push(nd);
        });

        if (bothReachable.length > 0) {
            bothReachable.sort((a, b) => (dist.get(a.id) || 0) - (dist.get(b.id) || 0));
            targetNode = bothReachable[0];
        } else if (s1Nodes.length > 0 && s2Nodes.length > 0) {
            let bestPairDist = Infinity;
            for (let i = 0; i < s1Nodes.length; i++) {
                for (let j = 0; j < s2Nodes.length; j++) {
                    const gd = Math.hypot(s1Nodes[i].x - s2Nodes[j].x, s1Nodes[i].z - s2Nodes[j].z);
                    if (gd < bestPairDist) {
                        bestPairDist = gd;
                        targetNode = s1Nodes[i];
                    }
                }
            }
        }
    } else if (Number.isFinite(dest.targetX) && Number.isFinite(dest.targetZ)) {
        let bestDist = Infinity;
        roadGraph.forEach(nd => {
            if (!dist.has(nd.id) || nd.id === startNodeId) return;
            const gd = Math.hypot(nd.x - dest.targetX, nd.z - dest.targetZ);
            if (gd < bestDist) {
                bestDist = gd;
                targetNode = nd;
            }
        });
    } else if (dest.matchStreets && dest.matchStreets.length >= 1) {
        const s = String(dest.matchStreets[0] ?? '').toLowerCase();
        const matches = [];
        roadGraph.forEach(nd => {
            if (!dist.has(nd.id) || nd.id === startNodeId) return;
            if (!nodeHasStreet(nd.id, s)) return;
            const bird = Math.hypot(nd.x - startNode.x, nd.z - startNode.z);
            matches.push({ node: nd, bird, cost: dist.get(nd.id) || 0 });
        });
        if (matches.length > 0) {
            const inRange = matches.filter(m => m.bird >= 400 && m.bird <= 1200).sort((a, b) => a.bird - b.bird);
            if (inRange.length > 0) {
                targetNode = inRange[Math.floor(inRange.length / 2)].node;
            } else {
                matches.sort((a, b) => a.bird - b.bird);
                const over = matches.filter(m => m.bird > 1200);
                targetNode = over.length > 0 ? over[0].node : matches[matches.length - 1].node;
            }
        }
    }

    if (!targetNode || !prev.has(targetNode.id)) {
        clearExamDestination(true);
        if (typeof showWarning === 'function') {
            showWarning(_t('hud.navOutOfRadius', { title: dest.title }));
        }
        return false;
    }

    const path = [];
    let step = targetNode.id;
    while (step !== undefined) {
        path.unshift(step);
        step = prev.get(step);
    }

    if (path.length < 2) {
        clearExamDestination(true);
        return false;
    }

    activeExamDest = { dest, targetNode };
    window.activeRouteNodes = path;
    window.activeNavPath = path;
    window.activeNavDestName = dest.title;

    if (typeof drawNavLine3D === 'function') {
        drawNavLine3D(path);
    }

    const remM = car ? Math.hypot(targetNode.x - car.position.x, targetNode.z - car.position.z) : Math.hypot(targetNode.x - startNode.x, targetNode.z - startNode.z);
    renderExamDestinationCard(remM);

    if (!minimapVisible) {
        toggleMinimap();
    } else {
        renderMinimap();
    }

    if (typeof showWarning === 'function') {
        showWarning(_t('hud.navReady', { title: dest.title, dist: Math.round(remM) }));
    }
    return true;
};

window.onNavDestSelectChange = function onNavDestSelectChange(val) {
    const rowEl = document.getElementById('destAddressRow');
    const inpEl = document.getElementById('destAddressInput');
    if (val === 'custom_dest') {
        if (rowEl) rowEl.style.display = 'block';
        if (inpEl) setTimeout(() => inpEl.focus(), 0);
        return;
    }
    selectedDestCoords = null;
    if (rowEl) rowEl.style.display = 'none';
    if (inpEl) inpEl.value = '';
    hideDestAddressSuggestions();
    if (!val) {
        clearExamDestination(false);
        return;
    }
    window.selectExamDestination(val);
};

async function resolveAndStartCustomDest(queryText, chosenItem = null) {
    const infoEl = document.getElementById('info-text');
    let item = chosenItem;
    if (!item) {
        if (!queryText) {
            showWarning(_t('hud.navEnterDest'));
            return false;
        }
        if (infoEl) infoEl.innerText = `🔍 Varış adresi aranıyor: ${queryText}...`;
        try {
            const results = await geocodeAddressNominatim(queryText);
            if (!results.length) {
                hideDestAddressSuggestions();
                showWarning(_t('hud.navDestNotFound', { query: queryText }));
                if (infoEl) infoEl.innerText = _t('hud.navDestNotFoundShort');
                return false;
            }
            if (results.length > 1) {
                const box = document.getElementById('destAddressSuggestions');
                if (box) {
                    box.innerHTML = '';
                    results.forEach(r => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.style.cssText = 'text-align:left; background:transparent; color:#e2e8f0; border:none; border-radius:4px; padding:4px 6px; font-size:11px; cursor:pointer;';
                        b.innerText = formatNominatimShortLabel(r) || r.display_name;
                        b.onmouseenter = () => { b.style.background = 'rgba(56,189,248,0.22)'; };
                        b.onmouseleave = () => { b.style.background = 'transparent'; };
                        b.onclick = () => {
                            hideDestAddressSuggestions();
                            resolveAndStartCustomDest(queryText, r);
                        };
                        box.appendChild(b);
                    });
                    box.style.display = 'flex';
                }
            } else {
                hideDestAddressSuggestions();
            }
            item = results[0];
        } catch (err) {
            showWarning(_t('hud.navNominatimError'));
            if (infoEl) infoEl.innerText = 'Varış adresi araması başarısız';
            return false;
        }
    }

    const destLat = Number(item.lat);
    const destLon = Number(item.lon);
    const label = formatNominatimShortLabel(item) || queryText;
    const inpEl = document.getElementById('destAddressInput');
    if (inpEl) inpEl.value = label;
    selectedDestCoords = { lat: destLat, lon: destLon, label, query: label };

    const startLL = getStartLatLon();
    const distKm = haversineKm(startLL.lat, startLL.lon, destLat, destLon);
    if (distKm > 3.2) {
        const msg = `⚠️ Seçilen yer başlangıç noktasına ${distKm.toFixed(1)} km uzakta. Lütfen en fazla 3.2 km çapında daha yakın bir yer seçin.`;
        if (infoEl) infoEl.innerText = msg;
        showWarning(msg);
        return false;
    }

    const xz = typeof latLonToXZ === 'function'
        ? latLonToXZ(destLat, destLon)
        : { x: (destLon - centerLon) * 66140, z: -(destLat - centerLat) * 111320 };
    return window.selectExamDestination('custom_dest', {
        id: 'custom_dest',
        title: `📍 ${label}`,
        desc: `Özel Varış (~${(distKm * 1000).toFixed(0)} m)`,
        targetX: xz.x,
        targetZ: xz.z
    });
}

(function bindDestAddressInput() {
    const inpEl = document.getElementById('destAddressInput');
    if (!inpEl) return;
    inpEl.addEventListener('input', () => {
        selectedDestCoords = null;
        if (!inpEl.value.trim()) hideDestAddressSuggestions();
    });
    inpEl.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        resolveAndStartCustomDest(inpEl.value.trim());
    });
})();

window.startNavToSelectedStreet = async function startNavToSelectedStreet() {
    const sel = document.getElementById('nav-dest-select');
    const val = sel ? sel.value : '';
    if (!val) {
        if (typeof showWarning === 'function') showWarning(_t('hud.navSelectFromList'));
        return;
    }
    if (val === 'custom_dest') {
        const inpEl = document.getElementById('destAddressInput');
        const q = inpEl ? inpEl.value.trim() : '';
        if (selectedDestCoords && selectedDestCoords.query === q) {
            resolveAndStartCustomDest(q, { lat: selectedDestCoords.lat, lon: selectedDestCoords.lon, display_name: selectedDestCoords.label });
        } else {
            resolveAndStartCustomDest(q);
        }
        closeGameMenu();
        return;
    }

    const presetSel = document.getElementById('region-preset');
    const presetVal = presetSel ? presetSel.value : '';
    const latVal = document.getElementById('coord-lat')?.value;
    const lonVal = document.getElementById('coord-lon')?.value;
    const targetPresetKey = (presetVal !== 'custom_address') ? findPresetRegionKey(presetVal, latVal, lonVal) : null;
    let activeKey = null;
    try { activeKey = sessionStorage.getItem('hamburgSim_activeRegionKey'); } catch (e) {}

    if (targetPresetKey && (typeof roadGraph === 'undefined' || roadGraph.size === 0 || activeKey !== targetPresetKey || (window.ExamArena && window.ExamArena.active))) {
        try {
            sessionStorage.setItem('hamburgSim_pendingNavDest', val);
            const destObj = (window.dynamicNavDestinations || []).find(d => d.id === val) || (PRESET_DESTINATIONS[targetPresetKey] || []).find(d => d.id === val);
            if (destObj && Number.isFinite(destObj.lat) && Number.isFinite(destObj.lon)) {
                sessionStorage.setItem('hamburgSim_pendingNavCorridor', JSON.stringify({ lat: destObj.lat, lon: destObj.lon }));
            }
        } catch (e) {}
        await loadRegionFromServer();
        return;
    }

    const found = (window.dynamicNavDestinations || []).find(d => d.id === val);
    if (found && found.lat !== undefined && found.lon !== undefined && typeof latLonToXZ === 'function') {
        const xz = latLonToXZ(found.lat, found.lon);
        found.targetX = xz.x;
        found.targetZ = xz.z;
    }
    if (window.selectExamDestination(val, found || null)) {
        closeGameMenu();
    }
};

animate();

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

(function initTopRightToolbar() {
    const soundBtn = document.getElementById('hud-sound-btn');
    const musicBtn = document.getElementById('hud-music-btn');
    const mapBtn = document.getElementById('hud-map-btn');
    const weatherBtn = document.getElementById('hud-weather-btn');
    const weatherMenu = document.getElementById('hud-weather-menu');

    let simMuted = false;
    let musicMuted = false;
    try {
        musicMuted = localStorage.getItem('hamburgSim_musicMuted') === '1';
    } catch (_) {}

    const speakerOnSvg = '<svg class="hud-ico" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
    const speakerOffSvg = '<svg class="hud-ico" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
    const musicOnSvg = '<svg class="hud-ico" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
    const musicOffSvg = '<svg class="hud-ico" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><line x1="3" y1="3" x2="21" y2="21"/></svg>';

    function applyMusicMute(muted) {
        musicMuted = !!muted;
        try {
            localStorage.setItem('hamburgSim_musicMuted', musicMuted ? '1' : '0');
        } catch (_) {}
        if (window.SfxEngine && typeof window.SfxEngine.setMusicMuted === 'function') {
            window.SfxEngine.setMusicMuted(musicMuted);
        }
        if (window.SupermanMode && typeof window.SupermanMode.setThemeEnabled === 'function') {
            window.SupermanMode.setThemeEnabled(!simMuted && !musicMuted);
        }
        if (musicBtn) {
            const tip = _t(musicMuted ? 'toolbar.musicOn' : 'toolbar.musicOff');
            musicBtn.innerHTML = musicMuted ? musicOffSvg : musicOnSvg;
            musicBtn.classList.toggle('is-muted', musicMuted);
            musicBtn.style.opacity = musicMuted ? '0.62' : '1';
            musicBtn.setAttribute('aria-pressed', musicMuted ? 'true' : 'false');
            musicBtn.setAttribute('title', tip);
            musicBtn.setAttribute('data-tooltip', tip);
            musicBtn.setAttribute('aria-label', tip);
        }
    }

    function applySimMute(muted) {
        simMuted = !!muted;
        window.__simAudioMuted = simMuted;
        if (window.SfxEngine && typeof window.SfxEngine.setMuted === 'function') {
            window.SfxEngine.setMuted(simMuted);
        }
        try {
            document.querySelectorAll('audio, video').forEach(el => { el.muted = simMuted; });
            if (simMuted && window.speechSynthesis) window.speechSynthesis.cancel();
        } catch (_) {}

        if (window.SupermanMode && typeof window.SupermanMode.setThemeEnabled === 'function') {
            window.SupermanMode.setThemeEnabled(!simMuted && !musicMuted);
        }

        if (soundBtn) {
            const tip = _t(simMuted ? 'toolbar.soundOn' : 'toolbar.soundOff');
            soundBtn.innerHTML = simMuted ? speakerOffSvg : speakerOnSvg;
            soundBtn.classList.toggle('is-muted', simMuted);
            soundBtn.setAttribute('aria-pressed', simMuted ? 'true' : 'false');
            soundBtn.setAttribute('title', tip);
            soundBtn.setAttribute('data-tooltip', tip);
            soundBtn.setAttribute('aria-label', tip);
        }
    }

    applyMusicMute(musicMuted);

    window.addEventListener('hamburgSim:langchange', () => {
        applySimMute(simMuted);
        applyMusicMute(musicMuted);
        if (typeof setTurnIntent === 'function') setTurnIntent(turnIntent, 'langchange');
        if (currentEdge && typeof updateRoadHUD === 'function') updateRoadHUD(currentEdge);
        if (priorityHudEl && priorityHudEl.style.display === 'block' && _lastPriorityBanner.type) {
            showPriorityBanner(_lastPriorityBanner.type, _lastPriorityBanner.detail);
        }
    });

    if (soundBtn) {
        soundBtn.addEventListener('click', () => {
            applySimMute(!simMuted);
            soundBtn.blur();
        });
    }

    if (musicBtn) {
        musicBtn.addEventListener('click', () => {
            applyMusicMute(!musicMuted);
            musicBtn.blur();
        });
    }

    if (mapBtn) {
        mapBtn.addEventListener('click', () => {
            toggleMinimap();
            mapBtn.blur();
        });
    }

    if (weatherBtn && weatherMenu) {
        const iconMap = { sunny: '☀️', cloudy: '☁️', sunset: '🌅' };
        weatherBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const open = !weatherMenu.classList.contains('is-open');
            weatherMenu.classList.toggle('is-open', open);
            weatherMenu.setAttribute('aria-hidden', open ? 'false' : 'true');
            weatherBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
            weatherBtn.blur();
        });
        weatherMenu.querySelectorAll('.tr-weather-opt').forEach(opt => {
            opt.addEventListener('click', () => {
                const mode = opt.getAttribute('data-weather') || 'sunny';
                if (typeof atmosphere !== 'undefined' && typeof atmosphere.setWeatherMode === 'function') {
                    atmosphere.setWeatherMode(mode);
                }
                weatherBtn.textContent = iconMap[mode] || '☀️';
                weatherMenu.querySelectorAll('.tr-weather-opt').forEach(b => {
                    b.classList.toggle('is-active', b === opt);
                });
                weatherMenu.classList.remove('is-open');
                weatherMenu.setAttribute('aria-hidden', 'true');
                weatherBtn.setAttribute('aria-expanded', 'false');
                opt.blur();
            });
        });
        document.addEventListener('pointerdown', (e) => {
            if (!weatherMenu.classList.contains('is-open')) return;
            if (weatherMenu.contains(e.target) || weatherBtn.contains(e.target)) return;
            weatherMenu.classList.remove('is-open');
            weatherMenu.setAttribute('aria-hidden', 'true');
            weatherBtn.setAttribute('aria-expanded', 'false');
        });
    }

    // Controls & Icons Guide Modal (? / H / Esc)
    const guideModal = document.getElementById('controls-guide-modal');
    const guideClose = document.getElementById('controls-guide-close');
    const helpBtn = document.getElementById('hud-help-btn');
    const setGuideOpen = (open) => {
        if (!guideModal) return;
        const next = !!open;
        guideModal.classList.toggle('is-open', next);
        guideModal.setAttribute('aria-hidden', next ? 'false' : 'true');
        if (helpBtn) helpBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    };
    window.toggleControlsGuide = (force) => {
        if (!guideModal) return;
        const isOpen = guideModal.classList.contains('is-open');
        setGuideOpen(typeof force === 'boolean' ? force : !isOpen);
    };
    if (helpBtn) {
        helpBtn.addEventListener('click', () => {
            window.toggleControlsGuide();
            helpBtn.blur();
        });
    }
    if (guideClose) {
        guideClose.addEventListener('click', () => {
            setGuideOpen(false);
            guideClose.blur();
        });
    }
    if (guideModal) {
        guideModal.addEventListener('click', (e) => {
            if (e.target === guideModal) setGuideOpen(false);
        });
    }
    window.addEventListener('keydown', (e) => {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
        if (e.key === 'Escape' && guideModal && guideModal.classList.contains('is-open')) {
            e.preventDefault();
            e.stopPropagation();
            setGuideOpen(false);
            return;
        }
        if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === '?' || String(e.key || '').toLowerCase() === 'h') {
            e.preventDefault();
            window.toggleControlsGuide();
        }
    });
})();