// --- DETERMİNİSTİK SOLA DÖNÜŞ SENARYOSU (4 AŞAMALI EĞİTİM & SINAV AKIŞI) ---
(function () {
    const CURATED_INTERSECTIONS = [
        { name: 'Straßburger Straße / Dehnhaide', lat: 53.580018, lon: 10.057244, streets: ['straßburger', 'dehnhaide'] },
        { name: 'Krausestraße / Straßburger Straße', lat: 53.580160, lon: 10.057166, streets: ['krausestraße', 'straßburger'] },
        { name: 'Wandsbeker Marktstraße / Brauhausstraße', lat: 53.570588, lon: 10.060729, streets: ['wandsbeker marktstraße', 'brauhausstraße'] },
        { name: 'Alter Teichweg / Krausestraße', lat: 53.582609, lon: 10.055511, streets: ['alter teichweg', 'krausestraße'] },
        { name: 'Straßburger Straße / Friedrich-Ebert-Damm', lat: 53.583031, lon: 10.071384, streets: ['straßburger', 'friedrich-ebert-damm'] },
        { name: 'Friedrich-Ebert-Damm / Lesserstraße', lat: 53.584178, lon: 10.076332, streets: ['friedrich-ebert-damm', 'lesserstraße'] }
    ];

    let currentSpotIndex = 0;

    const scenario = {
        active: false,
        phase: 'IDLE',
        timer: 0,
        phaseTimer: 0,
        waitPoint: null,
        waitCrossMesh: null,
        lockedLights: [],
        oncomingCars: [],
        targetPeds: [],
        frozenNpcCars: [],
        junction: null,
        violationFired: false,
        ctxRef: null,

        start(ctx) {
            if (!ctx || !ctx.roadGraph || ctx.roadGraph.size === 0 || !ctx.scene) {
                if (typeof showWarning === 'function') showWarning('⚠️ Harita henüz yüklenmedi!');
                return false;
            }

            this.stop(true);
            this.ctxRef = ctx;

            const junc = pickCuratedOrTopSignalJunction(ctx);
            if (!junc) {
                if (typeof showWarning === 'function') showWarning('⚠️ Haritada uygun kavşak bulunamadı!');
                return false;
            }
            this.junction = junc;
            const { cn, leftEdge, leftH, oppH, label } = junc;

            // Kavşak çevresindeki (45 m) rastgele NPC araçlarını geçici olarak uzaklaştır/durdur
            if (Array.isArray(ctx.trafficCars)) {
                for (let i = 0; i < ctx.trafficCars.length; i++) {
                    const tc = ctx.trafficCars[i];
                    if (!tc || !tc.group) continue;
                    const d = Math.hypot(tc.group.position.x - cn.x, tc.group.position.z - cn.z);
                    if (d <= 45.0) {
                        this.frozenNpcCars.push({ tc, prevVisible: tc.group.visible });
                        tc.group.visible = false;
                        tc.currentSpeed = 0;
                        tc._scenarioFrozen = true;
                    }
                }
            }

            // Oyuncu aracını kavşak girişinden ~15 m geriye, en sol şeride ışınla
            this.teleportToSpot(junc, ctx);

            // Kavşak merkezine belirgin beyaz X bekleme noktası yerleştir
            const wy = (junc.approachEdge.yOffset !== undefined ? junc.approachEdge.yOffset : 0.1) + 0.055;
            this.waitPoint = { x: cn.x, y: wy, z: cn.z };
            this.waitCrossMesh = createWaitCrossMesh(cn.x, wy, cn.z);
            ctx.scene.add(this.waitCrossMesh);

            // Kavşaktaki ışıkları kilitle
            if (Array.isArray(ctx.trafficLights)) {
                for (let i = 0; i < ctx.trafficLights.length; i++) {
                    const tl = ctx.trafficLights[i];
                    if (tl && tl.x !== undefined && Math.hypot(tl.x - cn.x, tl.z - cn.z) <= 32.0) {
                        tl._scenarioLocked = true;
                        this.lockedLights.push(tl);
                    }
                }
            }

            // 3 adet kontrollü karşıdan gelen NPC aracı (18 m, 34 m, 50 m)
            const oppFwdX = Math.sin(oppH), oppFwdZ = Math.cos(oppH);
            const oppRightX = -Math.cos(oppH), oppRightZ = Math.sin(oppH);
            const distances = [18, 34, 50];
            for (let i = 0; i < distances.length; i++) {
                const d = distances[i];
                const carMesh = createScenarioCarMesh(i);
                const cx = cn.x - oppFwdX * d + oppRightX * 1.65;
                const cz = cn.z - oppFwdZ * d + oppRightZ * 1.65;
                carMesh.position.set(cx, 0.12, cz);
                carMesh.rotation.set(0, oppH, 0);
                ctx.scene.add(carMesh);
                this.oncomingCars.push({
                    group: carMesh,
                    distFromJunc: d,
                    speed: 7.0,
                    latOff: 1.65
                });
            }

            // Sola dönülecek hedef yolun girişindeki yaya geçidine 2 yaya yerleştir
            const leftFwdX = Math.sin(leftH), leftFwdZ = Math.cos(leftH);
            const leftRightX = -Math.cos(leftH), leftRightZ = Math.sin(leftH);
            const pedHalfSpan = Math.max(3.4, ((leftEdge && leftEdge.width) ? leftEdge.width : 7.0) * 0.5 + 1.2);
            const pedForwardOffsets = [6.5, 8.2];
            const pedStartTs = [0.08, 0.22];
            for (let i = 0; i < 2; i++) {
                const pDist = pedForwardOffsets[i];
                const cx = cn.x + leftFwdX * pDist;
                const cz = cn.z + leftFwdZ * pDist;
                const sx = cx - leftRightX * pedHalfSpan;
                const sz = cz - leftRightZ * pedHalfSpan;
                const ex = cx + leftRightX * pedHalfSpan;
                const ez = cz + leftRightZ * pedHalfSpan;
                const pedObj = createScenarioPedestrian(i);
                const t0 = pedStartTs[i];
                pedObj.group.position.set(sx + (ex - sx) * t0, 0.08, sz + (ez - sz) * t0);
                pedObj.group.rotation.y = Math.atan2(ex - sx, ez - sz);
                ctx.scene.add(pedObj.group);
                this.targetPeds.push({
                    ...pedObj,
                    startX: sx, startZ: sz,
                    endX: ex, endZ: ez,
                    t: t0
                });
            }

            this.active = true;
            this.phase = 'RED_WAIT';
            this.timer = 0;
            this.phaseTimer = 0;
            this.violationFired = false;
            setScenarioSignals(this.lockedLights, 'red', 'red');

            if (typeof showWarning === 'function') {
                showWarning(`📍 Sola Dönüş Senaryosu: ${label}`);
            }
            return true;
        },

        teleportToSpot(junc, ctx) {
            const { roadGraph } = ctx;
            let fromNode = junc.pn;
            let toNode = junc.cn;
            let edge = junc.approachEdge;
            let edgeDist = Math.max(0.5, edge.len - 15.0);

            // Kısa yaklaşım parçası (< 15 m) varsa bir gerideki düz kenara çekil
            if (edge.len < 15.0 && fromNode && Array.isArray(fromNode.incoming) && fromNode.incoming.length > 0) {
                const curH = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
                for (let i = 0; i < fromNode.incoming.length; i++) {
                    const inc = fromNode.incoming[i];
                    const prevN = roadGraph.get(inc.from);
                    if (!prevN || !inc.edge || inc.edge.to !== fromNode.id) continue;
                    const prevH = Math.atan2(fromNode.x - prevN.x, fromNode.z - prevN.z);
                    if (Math.abs(normalizeAngle(prevH - curH)) < 0.45) {
                        const needMore = 15.0 - edge.len;
                        toNode = fromNode;
                        fromNode = prevN;
                        edge = inc.edge;
                        edgeDist = Math.max(0.5, edge.len - Math.min(edge.len - 0.5, needMore));
                        break;
                    }
                }
            }

            const sh = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
            const band = (typeof getApproachBand === 'function')
                ? getApproachBand(edge)
                : (edge.isOneway
                    ? { minR: -(edge.width || 7) * 0.36, maxR: (edge.width || 7) * 0.36 }
                    : { minR: (edge.width || 7) * 0.06, maxR: (edge.width || 7) * 0.44 });
            const halfW = (edge.width || 7.0) * 0.5;
            const safeMinR = Math.max(-halfW + 0.35, band.minR);
            const safeMaxR = Math.min(halfW - 0.35, band.maxR);
            const leftLatOff = Math.min(safeMaxR, safeMinR + 1.15);

            const ratio = edge.len > 0 ? Math.max(0, Math.min(1, edgeDist / edge.len)) : 0;
            const startX = fromNode.x + (toNode.x - fromNode.x) * ratio - Math.cos(sh) * leftLatOff;
            const startZ = fromNode.z + (toNode.z - fromNode.z) * ratio + Math.sin(sh) * leftLatOff;
            const startY = edge.yOffset !== undefined ? edge.yOffset : 0.12;

            if (typeof ctx.applyDriveState === 'function') {
                ctx.applyDriveState({
                    fromId: fromNode.id,
                    toId: toNode.id,
                    edge,
                    edgeLength: edge.len,
                    edgeDist,
                    latOffset: leftLatOff,
                    laneIndexFromRight: Math.max(0, (edge.ownLanes || 1) - 1),
                    x: startX,
                    y: startY,
                    z: startZ,
                    yaw: sh,
                    speed: 0,
                    targetSpeed: 0,
                    turnIntent: 'left'
                });
            }
        },

        update(dt, ctx) {
            if (!this.active || !this.junction) return;
            this.timer += dt;
            this.phaseTimer += dt;

            const { cn, sh, leftH, oppH, label } = this.junction;
            const oppFwdX = Math.sin(oppH), oppFwdZ = Math.cos(oppH);
            const oppRightX = -Math.cos(oppH), oppRightZ = Math.sin(oppH);

            if (this.phase === 'RED_WAIT') {
                setScenarioSignals(this.lockedLights, 'red', 'red');
                showScenarioBanner(`📍 ${label} | 🔴 Kırmızı Işık — Durma çizgisinde bekle (Sol sinyal açık)`, '#d91e18', '#fff');
                if (this.timer >= 3.5) {
                    this.phase = 'APPROACH_CROSS';
                    this.phaseTimer = 0;
                }
            } else if (this.phase === 'APPROACH_CROSS') {
                setScenarioSignals(this.lockedLights, 'green', 'green');
                showScenarioBanner('🟢 Yeşil Yandı — Ortadaki ✕ bekleme noktasına ilerle, karşıdan gelene yol ver!', '#15803d', '#fff');

                let anyThreat = false;
                for (let i = 0; i < this.oncomingCars.length; i++) {
                    const oc = this.oncomingCars[i];
                    oc.distFromJunc -= oc.speed * dt;
                    oc.group.position.x = cn.x - oppFwdX * oc.distFromJunc + oppRightX * oc.latOff;
                    oc.group.position.z = cn.z - oppFwdZ * oc.distFromJunc + oppRightZ * oc.latOff;
                    oc.group.rotation.y = oppH;
                    if (oc.distFromJunc > -3.5 && oc.distFromJunc < 32.0) anyThreat = true;
                }

                for (let i = 0; i < this.targetPeds.length; i++) {
                    const tp = this.targetPeds[i];
                    tp.t = Math.min(0.65, tp.t + 0.14 * dt);
                    updateScenarioPedPose(tp, this.timer);
                }

                if (!this.violationFired && anyThreat && ctx && ctx.car && this.waitPoint) {
                    const dWait = Math.hypot(ctx.car.position.x - this.waitPoint.x, ctx.car.position.z - this.waitPoint.z);
                    const turnedLeft = Math.abs(normalizeAngle(ctx.car.rotation.y - sh)) > 0.42 || !!(ctx.activeTurnAnim && ctx.activeTurnAnim.turnDir === 'left');
                    if (dWait < 7.5 && turnedLeft && Math.abs(ctx.speed || 0) > 1.0) {
                        this.violationFired = true;
                        if (typeof ctx.reportViolation === 'function') {
                            ctx.reportViolation('critical', 'ONCOMING_YIELD_VIOLATION', 'Karşıdan gelen araçlar bitmeden sola döndünüz!');
                        }
                    }
                }

                const allCleared = this.oncomingCars.every(oc => oc.distFromJunc < -6.0);
                if (allCleared || this.phaseTimer > 11.0) {
                    this.phase = 'WAIT_PEDESTRIANS';
                    this.phaseTimer = 0;
                }
            } else if (this.phase === 'WAIT_PEDESTRIANS') {
                setScenarioSignals(this.lockedLights, 'red', 'red');
                showScenarioBanner('🚶 Karşı trafik bitti — Dönüşteki yayaların geçmesini bekle!', '#f59e0b', '#111');

                let allDone = true;
                for (let i = 0; i < this.targetPeds.length; i++) {
                    const tp = this.targetPeds[i];
                    tp.t = Math.min(1.0, tp.t + 0.32 * dt);
                    updateScenarioPedPose(tp, this.timer);
                    if (tp.t < 0.96) allDone = false;
                }

                if (allDone || this.phaseTimer > 6.0) {
                    this.phase = 'CLEAR_TO_TURN';
                    this.phaseTimer = 0;
                }
            } else if (this.phase === 'CLEAR_TO_TURN') {
                setScenarioSignals(this.lockedLights, 'green', 'red');
                showScenarioBanner('✅ Yol temiz! Şimdi güvenle sola dönüşü tamamla.', '#0284c7', '#fff');

                if (ctx && ctx.car && this.waitPoint) {
                    const dx = ctx.car.position.x - this.waitPoint.x;
                    const dz = ctx.car.position.z - this.waitPoint.z;
                    const alongTarget = dx * Math.sin(leftH) + dz * Math.cos(leftH);
                    const alignedTarget = Math.abs(normalizeAngle(ctx.car.rotation.y - leftH)) < 0.65;
                    if (alongTarget > 12.0 && alignedTarget) {
                        if (typeof showWarning === 'function') {
                            showWarning('🏆 Sola Dönüş Senaryosu Başarıyla Tamamlandı!');
                        }
                        this.stop();
                    }
                }
            }
        },

        stop(silent = false) {
            const sc = (this.ctxRef && this.ctxRef.scene) || (typeof scene !== 'undefined' ? scene : null);

            if (this.waitCrossMesh && sc) {
                sc.remove(this.waitCrossMesh);
                this.waitCrossMesh.traverse(obj => {
                    if (obj.geometry) obj.geometry.dispose();
                    if (obj.material) obj.material.dispose();
                });
            }
            this.waitCrossMesh = null;
            this.waitPoint = null;

            for (let i = 0; i < this.oncomingCars.length; i++) {
                const oc = this.oncomingCars[i];
                if (oc.group && sc) sc.remove(oc.group);
            }
            this.oncomingCars = [];

            for (let i = 0; i < this.targetPeds.length; i++) {
                const tp = this.targetPeds[i];
                if (tp.group && sc) sc.remove(tp.group);
            }
            this.targetPeds = [];

            for (let i = 0; i < this.lockedLights.length; i++) {
                delete this.lockedLights[i]._scenarioLocked;
            }
            this.lockedLights = [];

            for (let i = 0; i < this.frozenNpcCars.length; i++) {
                const item = this.frozenNpcCars[i];
                if (item.tc && item.tc.group) {
                    item.tc.group.visible = item.prevVisible;
                    delete item.tc._scenarioFrozen;
                }
            }
            this.frozenNpcCars = [];

            const wasActive = this.active;
            this.active = false;
            this.phase = 'IDLE';
            this.junction = null;
            if (!silent && wasActive) {
                if (typeof priorityHudEl !== 'undefined' && priorityHudEl) priorityHudEl.style.display = 'none';
                if (typeof showWarning === 'function') showWarning('🚗 Serbest sürüş moduna dönüldü.');
            }
        }
    };

    function normalizeAngle(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    function collectJunctionCandidates(ctx) {
        const { roadGraph, trafficLights } = ctx;
        const cands = [];
        const lights = Array.isArray(trafficLights) ? trafficLights : [];

        roadGraph.forEach(cn => {
            if (!cn.incoming || !cn.neighbors || cn.neighbors.length < 2) return;
            const hasSignal = lights.some(tl => tl && tl.x !== undefined && Math.hypot(tl.x - cn.x, tl.z - cn.z) <= 28.0);

            for (let i = 0; i < cn.incoming.length; i++) {
                const inc = cn.incoming[i];
                const pn = roadGraph.get(inc.from);
                const approachEdge = inc.edge;
                if (!pn || !approachEdge || approachEdge.highway === 'service' || approachEdge.highway === 'motorway') continue;

                const sh = Math.atan2(cn.x - pn.x, cn.z - pn.z);
                let leftOpt = null;
                let hasStraight = false;
                for (let k = 0; k < cn.neighbors.length; k++) {
                    const outE = cn.neighbors[k];
                    if (!outE || outE.to === pn.id || outE.highway === 'service') continue;
                    const tn = roadGraph.get(outE.to);
                    if (!tn) continue;
                    const oh = Math.atan2(tn.x - cn.x, tn.z - cn.z);
                    const ang = normalizeAngle(oh - sh);
                    if (ang > 0.55 && ang < 2.4 && !leftOpt) {
                        leftOpt = { edge: outE, h: oh };
                    }
                    if (Math.abs(ang) < 0.5) hasStraight = true;
                }
                if (!leftOpt) continue;

                const oppH = normalizeAngle(sh + Math.PI);
                const s1 = String(approachEdge.name || '').trim();
                const s2 = String(leftOpt.edge.name || '').trim();
                const autoLabel = (s1 && s2 && s1 !== s2) ? `${s1} / ${s2}` : (s1 || s2 || 'Ana Kavşak');
                const widthScore = (approachEdge.width || 6) + (leftOpt.edge.width || 6) + (hasStraight ? 6 : 0) + (hasSignal ? 20 : 0);

                cands.push({
                    pn, cn, approachEdge, leftEdge: leftOpt.edge,
                    sh, leftH: leftOpt.h, oppH,
                    hasSignal, hasStraight,
                    widthScore,
                    label: autoLabel
                });
            }
        });
        return cands;
    }

    function pickCuratedOrTopSignalJunction(ctx) {
        const candidates = collectJunctionCandidates(ctx);
        if (candidates.length === 0) return null;

        // 1) Aktif haritada eşleşen özel Hamburg kavşaklarını bul
        const curatedMatches = [];
        for (let s = 0; s < CURATED_INTERSECTIONS.length; s++) {
            const spot = CURATED_INTERSECTIONS[s];
            const xz = (typeof latLonToXZ === 'function') ? latLonToXZ(spot.lat, spot.lon) : null;
            let bestCand = null;
            let bestScore = Infinity;

            for (let c = 0; c < candidates.length; c++) {
                const cand = candidates[c];
                const d = xz ? Math.hypot(cand.cn.x - xz.x, cand.cn.z - xz.z) : Infinity;
                const aName = String(cand.approachEdge.name || '').toLowerCase();
                const lName = String(cand.leftEdge.name || '').toLowerCase();
                const streetHit = spot.streets.every(st => aName.includes(st) || lName.includes(st));

                if (d <= 95.0 || streetHit) {
                    const sc = (d <= 95.0 ? d : 45.0) - (cand.hasSignal ? 40 : 0) - (cand.hasStraight ? 15 : 0) - (cand.approachEdge.width || 6);
                    if (sc < bestScore) {
                        bestScore = sc;
                        bestCand = cand;
                    }
                }
            }
            if (bestCand) {
                curatedMatches.push({ ...bestCand, label: spot.name });
            }
        }

        if (curatedMatches.length > 0) {
            const chosen = curatedMatches[currentSpotIndex % curatedMatches.length];
            currentSpotIndex = (currentSpotIndex + 1) % curatedMatches.length;
            return chosen;
        }

        // 2) Başka bölge yüklüyse trafik ışığına sahip en geniş 3 kavşağı seç
        const signalPool = candidates.filter(c => c.hasSignal);
        const fallbackPool = signalPool.length > 0 ? signalPool : candidates;
        fallbackPool.sort((a, b) => b.widthScore - a.widthScore);

        const top3 = [];
        for (let i = 0; i < fallbackPool.length && top3.length < 3; i++) {
            const cand = fallbackPool[i];
            if (top3.some(t => Math.hypot(t.cn.x - cand.cn.x, t.cn.z - cand.cn.z) < 45.0)) continue;
            top3.push(cand);
        }

        const pool = top3.length > 0 ? top3 : [fallbackPool[0]];
        const chosen = pool[currentSpotIndex % pool.length];
        currentSpotIndex = (currentSpotIndex + 1) % pool.length;
        return chosen;
    }

    function createWaitCrossMesh(x, y, z) {
        const grp = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.92,
            depthWrite: false
        });
        for (const rotY of [Math.PI / 4, -Math.PI / 4]) {
            const g = new THREE.PlaneGeometry(2.4, 0.28);
            g.rotateX(-Math.PI / 2);
            g.rotateY(rotY);
            const m = new THREE.Mesh(g, mat);
            m.position.set(x, y, z);
            grp.add(m);
        }
        return grp;
    }

    function createScenarioCarMesh(idx) {
        if (typeof loadedTrafficTemplates !== 'undefined' && Array.isArray(loadedTrafficTemplates)) {
            const avail = loadedTrafficTemplates.filter(Boolean);
            if (avail.length > 0) {
                return avail[idx % avail.length].clone(true);
            }
        }
        const grp = new THREE.Group();
        const colors = [0x3b82f6, 0xeab308, 0x10b981];
        const body = new THREE.Mesh(
            new THREE.BoxGeometry(1.85, 0.72, 4.2),
            new THREE.MeshLambertMaterial({ color: colors[idx % colors.length] })
        );
        body.position.y = 0.56;
        const cabin = new THREE.Mesh(
            new THREE.BoxGeometry(1.55, 0.52, 2.1),
            new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })
        );
        cabin.position.set(0, 1.12, -0.2);
        grp.add(body, cabin);
        return grp;
    }

    function createScenarioPedestrian(idx) {
        if (typeof createPedestrianMesh === 'function') {
            return createPedestrianMesh(idx === 0 ? 'adult' : 'elderly');
        }
        const grp = new THREE.Group();
        const torso = new THREE.Mesh(
            new THREE.BoxGeometry(0.42, 0.7, 0.24),
            new THREE.MeshLambertMaterial({ color: idx === 0 ? 0x2563eb : 0xf97316 })
        );
        torso.position.y = 0.95;
        const head = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 8, 8),
            new THREE.MeshLambertMaterial({ color: 0xf1c27d })
        );
        head.position.y = 1.5;
        grp.add(torso, head);
        return { group: grp, leftLeg: null, rightLeg: null };
    }

    function updateScenarioPedPose(tp, animTime) {
        tp.group.position.set(
            tp.startX + (tp.endX - tp.startX) * tp.t,
            0.08,
            tp.startZ + (tp.endZ - tp.startZ) * tp.t
        );
        tp.group.rotation.y = Math.atan2(tp.endX - tp.startX, tp.endZ - tp.startZ);
        if (tp.leftLeg && tp.rightLeg) {
            const sw = tp.t < 0.98 ? Math.sin(animTime * 7.5) * 0.35 : 0;
            tp.leftLeg.rotation.x = sw;
            tp.rightLeg.rotation.x = -sw;
        }
    }

    function setScenarioSignals(lights, mainState, pedState) {
        for (let i = 0; i < lights.length; i++) {
            const tl = lights[i];
            if (!tl) continue;
            const mats = tl.mats || { red: tl.redMat, yellow: tl.yellowMat, green: tl.greenMat };
            const state = tl.state || (tl.state = { main: 'red', arrowRight: 'off', arrowLeft: 'off', ped: 'off', blinking: 'off' });
            state.main = mainState;
            state.blinking = 'off';
            state.ped = pedState;

            if (mats.red) mats.red.color.setHex(mainState === 'red' ? 0xff1111 : 0x330000);
            if (mats.yellow) mats.yellow.color.setHex(mainState === 'yellow' ? 0xffcc00 : 0x332200);
            if (mats.green) mats.green.color.setHex(mainState === 'green' ? 0x00ff44 : 0x003300);
            if (mats.pedRed) mats.pedRed.color.setHex(pedState === 'red' ? 0xff1111 : 0x330000);
            if (mats.pedGreen) mats.pedGreen.color.setHex(pedState === 'green' ? 0x00ff44 : 0x003300);
        }
    }

    function showScenarioBanner(text, bg, color) {
        if (typeof priorityHudEl !== 'undefined' && priorityHudEl) {
            priorityHudEl.innerText = text;
            priorityHudEl.style.background = bg;
            priorityHudEl.style.color = color;
            priorityHudEl.style.display = 'block';
        }
    }

    window.LeftTurnScenario = scenario;
})();
