// --- OTONOM SÜRÜŞ & SÜREKLİ DENETİM (ASTRA AUDIT) ---
(function () {
    let durationLimitSec = 60;
    let elapsedSec = 0;
    let distanceM = 0;
    let nextTurnSwitchAt = 10;
    let stuckTimer = 0;
    let prevX = null;
    let prevZ = null;
    let cooldowns = {};
    let report = null;

    function createEmptyReport() {
        return {
            startedAt: new Date().toISOString(),
            durationSec: 0,
            distanceM: 0,
            totalEvents: 0,
            countsByType: {
                STUCK: 0,
                SPEED_EXCEEDED: 0,
                POSITION_JUMP: 0,
                NPC_PROXIMITY: 0
            },
            events: []
        };
    }

    function recordEvent(event, state, x, z, extra = null) {
        if (!report) return;
        report.countsByType[event] = (report.countsByType[event] || 0) + 1;
        const entry = {
            t: +elapsedSec.toFixed(2),
            event,
            pos: [+x.toFixed(2), +z.toFixed(2)],
            speedKmh: +(Math.abs(state.speed || 0) * 3.6).toFixed(1),
            street: state.street || '',
            turnIntent: state.turnIntent || 'straight',
            laneIndexFromRight: state.laneIndexFromRight || 0
        };
        if (extra) Object.assign(entry, extra);
        report.events.push(entry);
    }

    function downloadReport(data) {
        try {
            const json = JSON.stringify(data, null, 2);
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'audit_report.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (err) {
            console.warn('audit_report.json indirilemedi:', err);
        }
    }

    function isBlockedLegally() {
        const zebraEl = document.getElementById('zebra-hud');
        const catEl = document.getElementById('cat-hud');
        const busEl = document.getElementById('bus-hud');
        if (zebraEl && zebraEl.style.display === 'block' && zebraEl.innerText.includes('Dur')) return true;
        if (catEl && catEl.style.display === 'block') return true;
        if (busEl && busEl.style.display === 'block' && busEl.innerText.includes('Yol Ver')) return true;
        if (
            typeof currentToId !== 'undefined' && currentToId &&
            typeof nodeSigns !== 'undefined' && nodeSigns.get(currentToId) === 'signal' &&
            typeof isSignalRedNearNode === 'function' && typeof roadGraph !== 'undefined'
        ) {
            if (isSignalRedNearNode(roadGraph.get(currentToId))) return true;
        }
        return false;
    }

    function start(durationSec = 60) {
        durationLimitSec = Math.max(5, Number(durationSec) || 60);
        elapsedSec = 0;
        distanceM = 0;
        nextTurnSwitchAt = 8 + Math.random() * 6;
        stuckTimer = 0;
        prevX = null;
        prevZ = null;
        cooldowns = {
            STUCK: -999,
            SPEED_EXCEEDED: -999,
            POSITION_JUMP: -999,
            NPC_PROXIMITY: -999
        };
        report = createEmptyReport();
        window.AstraAudit.active = true;
        if (typeof showWarning === 'function') {
            showWarning(`🤖 Otonom Astra Audit başladı (${durationLimitSec} sn) — Durdurmak için Shift+A`);
        }
        return report;
    }

    function stop() {
        if (!window.AstraAudit.active) return report;
        window.AstraAudit.active = false;
        if (report) {
            report.durationSec = +elapsedSec.toFixed(2);
            report.distanceM = +distanceM.toFixed(1);
            report.totalEvents = report.events.length;
            console.log('🤖 ASTRA AUDIT ÖZETİ:', {
                durationSec: report.durationSec,
                distanceM: report.distanceM,
                totalEvents: report.totalEvents,
                countsByType: report.countsByType
            });
            downloadReport(report);
        }
        if (typeof showWarning === 'function') {
            showWarning('🤖 Otonom Test Bitti — audit_report.json indirildi');
        }
        return report;
    }

    function tick(dt, state = {}) {
        if (!window.AstraAudit.active) return null;
        elapsedSec += dt;
        const spd = state.speed || 0;
        distanceM += Math.abs(spd) * dt;

        const carObj = state.car;
        const x = carObj ? carObj.position.x : 0;
        const z = carObj ? carObj.position.z : 0;
        const limitKmh = state.limitKmh || 50;

        // 1. STUCK
        if (Math.abs(spd) < 0.3 && !isBlockedLegally()) {
            stuckTimer += dt;
            if (stuckTimer > 5.0 && (elapsedSec - cooldowns.STUCK >= 5.0)) {
                cooldowns.STUCK = elapsedSec;
                recordEvent('STUCK', state, x, z);
            }
        } else {
            stuckTimer = 0;
        }

        // 2. SPEED_EXCEEDED
        if (Math.abs(spd) * 3.6 > limitKmh + 6 && (elapsedSec - cooldowns.SPEED_EXCEEDED >= 4.0)) {
            cooldowns.SPEED_EXCEEDED = elapsedSec;
            recordEvent('SPEED_EXCEEDED', state, x, z, { limitKmh });
        }

        // 3. POSITION_JUMP
        if (prevX !== null && prevZ !== null) {
            const stepM = Math.hypot(x - prevX, z - prevZ);
            if (stepM > Math.max(1.5, Math.abs(spd) * dt * 3) && (elapsedSec - cooldowns.POSITION_JUMP >= 0.5)) {
                cooldowns.POSITION_JUMP = elapsedSec;
                recordEvent('POSITION_JUMP', state, x, z, { stepM: +stepM.toFixed(2) });
            }
        }
        prevX = x;
        prevZ = z;

        // 4. NPC_PROXIMITY
        if (Array.isArray(state.trafficCars) && (elapsedSec - cooldowns.NPC_PROXIMITY >= 3.0)) {
            for (let i = 0; i < state.trafficCars.length; i++) {
                const tc = state.trafficCars[i];
                if (!tc || !tc.group || !tc.group.visible || !tc.edge) continue;
                const d = Math.hypot(tc.group.position.x - x, tc.group.position.z - z);
                if (d < 3.2) {
                    cooldowns.NPC_PROXIMITY = elapsedSec;
                    recordEvent('NPC_PROXIMITY', state, x, z, { distM: +d.toFixed(2) });
                    break;
                }
            }
        }

        if (elapsedSec >= durationLimitSec) {
            stop();
            return null;
        }

        const paused = typeof window.isSimulationPaused === 'function' && window.isSimulationPaused();
        if (paused) return null;

        const cmd = {
            targetSpeed: Math.min((limitKmh / 3.6) * 0.9, 12)
        };
        if (elapsedSec >= nextTurnSwitchAt) {
            nextTurnSwitchAt = elapsedSec + 8 + Math.random() * 6;
            let choices = ['left', 'right', 'straight'];
            if (
                typeof pickNextEdge === 'function' &&
                typeof currentFromId !== 'undefined' && typeof currentToId !== 'undefined' &&
                currentFromId && currentToId
            ) {
                const valid = choices.filter(c => c === 'straight' || pickNextEdge(currentFromId, currentToId, c, false));
                if (valid.length > 0) choices = valid;
            }
            cmd.turnIntent = choices[Math.floor(Math.random() * choices.length)];
        }
        return cmd;
    }

    window.AstraAudit = {
        active: false,
        start,
        stop,
        tick,
        getReport: () => report
    };
    window.runPersistentAudit = (durationSec = 60) => window.AstraAudit.start(durationSec);
    window.stopPersistentAudit = () => window.AstraAudit.stop();
})();
