// --- BİSİKLETLİ NPC'LER (FAHRRADFAHRER) & SAĞA DÖNÜŞ KÖR NOKTA DENETİMİ ---
(function () {
    const TARGET_CYCLIST_COUNT = 15;
    const JACKET_COLORS = [0xef4444, 0x3b82f6, 0xeab308, 0x10b981, 0xf97316, 0xec4899];

    let cyclists = [];
    let activeGraph = null;

    function normalizeAngle(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    function createCyclistMesh(idx) {
        const grp = new THREE.Group();
        const wheelGeo = new THREE.TorusGeometry(0.32, 0.055, 6, 14);
        wheelGeo.rotateY(Math.PI / 2);
        const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
        const frontWheel = new THREE.Mesh(wheelGeo, wheelMat);
        frontWheel.position.set(0, 0.34, 0.56);
        const rearWheel = new THREE.Mesh(wheelGeo, wheelMat);
        rearWheel.position.set(0, 0.34, -0.56);
        grp.add(frontWheel, rearWheel);

        const frameMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.96), frameMat);
        topBar.position.set(0, 0.72, 0);
        const fork = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.06), frameMat);
        fork.position.set(0, 0.62, 0.48);
        fork.rotation.x = -0.25;
        const seatPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.06), frameMat);
        seatPost.position.set(0, 0.64, -0.24);
        const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.05), wheelMat);
        handleBar.position.set(0, 0.96, 0.42);
        grp.add(topBar, fork, seatPost, handleBar);

        const pantsMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
        const legGeo = new THREE.BoxGeometry(0.14, 0.58, 0.14);
        const leftLeg = new THREE.Mesh(legGeo, pantsMat);
        leftLeg.position.set(-0.12, 0.66, -0.08);
        leftLeg.rotation.x = 0.25;
        const rightLeg = new THREE.Mesh(legGeo, pantsMat);
        rightLeg.position.set(0.12, 0.66, -0.02);
        rightLeg.rotation.x = -0.25;
        grp.add(leftLeg, rightLeg);

        const jacketColor = JACKET_COLORS[idx % JACKET_COLORS.length];
        const torso = new THREE.Mesh(
            new THREE.BoxGeometry(0.38, 0.56, 0.24),
            new THREE.MeshLambertMaterial({ color: jacketColor })
        );
        torso.position.set(0, 1.15, -0.08);
        torso.rotation.x = 0.28;
        grp.add(torso);

        const head = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 8, 8),
            new THREE.MeshLambertMaterial({ color: 0xf1c27d })
        );
        head.position.set(0, 1.54, 0.04);
        const helmet = new THREE.Mesh(
            new THREE.SphereGeometry(0.185, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58),
            new THREE.MeshLambertMaterial({ color: jacketColor })
        );
        helmet.position.set(0, 1.56, 0.04);
        grp.add(head, helmet);

        return grp;
    }

    function clear(scene) {
        for (let i = 0; i < cyclists.length; i++) {
            const c = cyclists[i];
            if (c.group) {
                if (scene && c.group.parent === scene) scene.remove(c.group);
                else if (c.group.parent) c.group.parent.remove(c.group);
            }
        }
        cyclists = [];
    }

    function spawnOnMap(scene, roadGraph) {
        if (!scene || !roadGraph || typeof roadGraph.forEach !== 'function') return;
        clear(scene);
        activeGraph = roadGraph;

        const preferred = [];
        const fallback = [];
        roadGraph.forEach((fromNode) => {
            const nbs = fromNode.neighbors || [];
            for (let i = 0; i < nbs.length; i++) {
                const edge = nbs[i];
                if (!edge || edge.len < 12) continue;
                if (edge.highway === 'motorway' || edge.highway === 'motorway_link' || edge.highway === 'service') continue;
                const toNode = roadGraph.get(edge.to);
                if (!toNode) continue;

                const w = edge.width || 7.0;
                const isMain = ['primary', 'secondary', 'tertiary'].includes(edge.highway);
                if (w < 7.0 && !isMain) continue;

                const mx = (fromNode.x + toNode.x) * 0.5;
                const mz = (fromNode.z + toNode.z) * 0.5;
                const entry = { fromNode, toNode, edge, mx, mz };
                if (isMain) preferred.push(entry);
                else fallback.push(entry);
            }
        });

        const pool = preferred.concat(fallback);
        if (pool.length === 0) return;

        // Oyuncuya yakın ve orta uzaklıktaki adayları öne çıkar
        const originX = (typeof car !== 'undefined' && car && car.position) ? car.position.x : 0;
        const originZ = (typeof car !== 'undefined' && car && car.position) ? car.position.z : 0;
        pool.sort((a, b) => {
            const da = Math.hypot(a.mx - originX, a.mz - originZ);
            const db = Math.hypot(b.mx - originX, b.mz - originZ);
            return Math.abs(da - 95) - Math.abs(db - 95);
        });

        const chosen = [];
        for (let i = 0; i < pool.length && chosen.length < TARGET_CYCLIST_COUNT; i++) {
            const cand = pool[i];
            if (chosen.some(c => Math.hypot(c.mx - cand.mx, c.mz - cand.mz) < 28)) continue;
            chosen.push(cand);
        }

        chosen.forEach((c, idx) => {
            const h = Math.atan2(c.toNode.x - c.fromNode.x, c.toNode.z - c.fromNode.z);
            const latOff = (c.edge.width || 7.0) * 0.5 + 0.35;
            const r = 0.25 + ((idx * 19) % 50) / 100;
            const px = c.fromNode.x + (c.toNode.x - c.fromNode.x) * r - Math.cos(h) * latOff;
            const pz = c.fromNode.z + (c.toNode.z - c.fromNode.z) * r + Math.sin(h) * latOff;
            const py = c.edge.yOffset !== undefined ? c.edge.yOffset : 0.1;

            const grp = createCyclistMesh(idx);
            grp.position.set(px, py, pz);
            grp.rotation.y = h;
            scene.add(grp);

            cyclists.push({
                group: grp,
                fromId: c.fromNode.id,
                toId: c.toNode.id,
                edge: c.edge,
                edgeLen: Math.max(1, c.edge.len),
                edgeDist: c.edge.len * r,
                latOff,
                speed: 4.0 + Math.random() * 1.5,
                x: px,
                y: py,
                z: pz,
                heading: h
            });
        });
    }

    function pickNextCyclistEdge(currId, prevId, curHeading) {
        if (!activeGraph) return null;
        const curr = activeGraph.get(currId);
        if (!curr) return null;

        const cands = (curr.neighbors || []).filter(e =>
            e && e.to !== prevId &&
            e.highway !== 'motorway' && e.highway !== 'motorway_link' && e.highway !== 'service'
        );
        if (cands.length > 0) {
            let best = cands[0], bestScore = Infinity;
            for (let i = 0; i < cands.length; i++) {
                const e = cands[i];
                const tn = activeGraph.get(e.to);
                if (!tn) continue;
                const nh = Math.atan2(tn.x - curr.x, tn.z - curr.z);
                const angDiff = Math.abs(normalizeAngle(nh - curHeading));
                const wideBonus = (e.width || 0) >= 7.0 ? 0 : 0.4;
                const sc = angDiff + wideBonus;
                if (sc < bestScore) { bestScore = sc; best = e; }
            }
            return { fromId: currId, toId: best.to, edge: best };
        }

        // Çıkmazda ters yöne dön
        const revEdge = (curr.neighbors || []).find(e => e && e.to === prevId);
        if (revEdge) return { fromId: currId, toId: prevId, edge: revEdge };

        const prev = activeGraph.get(prevId);
        if (prev) {
            const backEdge = (prev.neighbors || []).find(e => e && e.to === currId);
            if (backEdge) {
                return { fromId: currId, toId: prevId, edge: { ...backEdge, to: prevId } };
            }
        }
        return null;
    }

    function update(dt, trafficLights) {
        if (!activeGraph || cyclists.length === 0) return;

        for (let i = 0; i < cyclists.length; i++) {
            const cyc = cyclists[i];
            const fn = activeGraph.get(cyc.fromId);
            const tn = activeGraph.get(cyc.toId);
            if (!fn || !tn) continue;

            const h = Math.atan2(tn.x - fn.x, tn.z - fn.z);
            const fwdX = Math.sin(h), fwdZ = Math.cos(h);

            let stoppedAtRed = false;
            if (Array.isArray(trafficLights) && trafficLights.length > 0) {
                for (let t = 0; t < trafficLights.length; t++) {
                    const tl = trafficLights[t];
                    if (!tl || !tl.state || tl.x === undefined || tl.z === undefined) continue;
                    if (tl.state.main !== 'red' && tl.state.main !== 'red_yellow') continue;
                    const dx = tl.x - cyc.x;
                    const dz = tl.z - cyc.z;
                    const d = Math.hypot(dx, dz);
                    if (d <= 8.0) {
                        const dotAhead = (dx * fwdX + dz * fwdZ) / (d || 1);
                        if (dotAhead > 0.2) {
                            stoppedAtRed = true;
                            break;
                        }
                    }
                }
            }

            if (!stoppedAtRed) {
                cyc.edgeDist += cyc.speed * dt;
                let guard = 0;
                while (cyc.edgeDist >= cyc.edgeLen && guard < 3) {
                    guard++;
                    const overflow = cyc.edgeDist - cyc.edgeLen;
                    const next = pickNextCyclistEdge(cyc.toId, cyc.fromId, h);
                    if (!next || !next.edge) {
                        cyc.edgeDist = 0;
                        break;
                    }
                    cyc.fromId = next.fromId;
                    cyc.toId = next.toId;
                    cyc.edge = next.edge;
                    cyc.edgeLen = Math.max(1, next.edge.len || 10);
                    cyc.edgeDist = Math.min(cyc.edgeLen * 0.85, overflow);
                    cyc.latOff = (next.edge.width || 7.0) * 0.5 + 0.35;
                }
            }

            const nFn = activeGraph.get(cyc.fromId);
            const nTn = activeGraph.get(cyc.toId);
            if (!nFn || !nTn) continue;

            const nh = Math.atan2(nTn.x - nFn.x, nTn.z - nFn.z);
            const r = cyc.edgeLen > 0 ? Math.max(0, Math.min(1, cyc.edgeDist / cyc.edgeLen)) : 0;
            const px = nFn.x + (nTn.x - nFn.x) * r - Math.cos(nh) * cyc.latOff;
            const pz = nFn.z + (nTn.z - nFn.z) * r + Math.sin(nh) * cyc.latOff;
            const py = cyc.edge && cyc.edge.yOffset !== undefined ? cyc.edge.yOffset : 0.1;

            cyc.x = px;
            cyc.y = py;
            cyc.z = pz;
            cyc.heading = nh;

            cyc.group.position.set(px, py, pz);
            cyc.group.rotation.y += normalizeAngle(nh - cyc.group.rotation.y) * Math.min(1, 10 * dt);
        }
    }

    function getThreatForRightTurn(carPos, carHeading) {
        if (!carPos || cyclists.length === 0) return null;
        const fwdX = Math.sin(carHeading), fwdZ = Math.cos(carHeading);
        const rightX = -Math.cos(carHeading), rightZ = Math.sin(carHeading);

        let best = null;
        for (let i = 0; i < cyclists.length; i++) {
            const cyc = cyclists[i];
            const dx = cyc.x - carPos.x;
            const dz = cyc.z - carPos.z;
            const fwd = dx * fwdX + dz * fwdZ;
            if (fwd <= -14.0 || fwd >= 10.0) continue;

            const lat = dx * rightX + dz * rightZ;
            if (lat <= 0.8 || lat >= 7.5) continue;

            const dot = Math.sin(cyc.heading) * fwdX + Math.cos(cyc.heading) * fwdZ;
            if (dot <= 0.5) continue;

            const dist = Math.hypot(dx, dz);
            if (!best || dist < best.dist) {
                best = { cyclist: cyc, dist };
            }
        }
        return best;
    }

    window.Cyclists = {
        spawnOnMap,
        update,
        getThreatForRightTurn,
        clear
    };
})();
