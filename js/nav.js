// --- FAZ 2: A -> B 3D NAVİGASYON (DIJKSTRA + 3D ROTA ÇİZGİSİ) ---
window.activeNavPath = []; // Düğüm ID listesi
window.activeNavDestName = '';
let navLineMesh = null;

const NAV_MAIN_HIGHWAYS = new Set(['primary', 'secondary', 'tertiary', 'unclassified']);

window.populateNavStreets = function populateNavStreets() {
    const sel = document.getElementById('nav-dest-select');
    if (!sel || typeof roadGraph === 'undefined') return;
    sel.innerHTML = '<option value="">-- Hedef Seç (Önemli Nokta / Cadde) --</option>';

    if (Array.isArray(window.navLandmarks) && window.navLandmarks.length > 0) {
        window.navLandmarks.sort((a, b) => a.dist - b.dist);
        const poiGroup = document.createElement('optgroup');
        poiGroup.label = '⭐ Önemli Noktalar (Sınav Çevresi)';
        window.navLandmarks.forEach((lm, idx) => {
            const opt = document.createElement('option');
            opt.value = `poi:${idx}`;
            opt.textContent = `${lm.icon} ${lm.name} (~${Math.round(lm.dist)} m)`;
            poiGroup.appendChild(opt);
        });
        sel.appendChild(poiGroup);
    }

    const streetStats = new Map();
    roadGraph.forEach(node => {
        (node.neighbors || []).forEach(e => {
            const name = e.name ? e.name.trim() : '';
            if (name.length <= 2 || e.highway === 'service') return;
            let info = streetStats.get(name);
            if (!info) {
                info = { name, totalLen: 0, isMain: false, isResidential: false, sumX: 0, sumZ: 0, count: 0 };
                streetStats.set(name, info);
            }
            info.totalLen += (e.len || 10);
            if (NAV_MAIN_HIGHWAYS.has(e.highway)) info.isMain = true;
            if (e.highway === 'residential') info.isResidential = true;
            info.sumX += node.x;
            info.sumZ += node.z;
            info.count += 1;
        });
    });

    const mainList = [];
    const resList = [];
    streetStats.forEach(info => {
        const mx = info.sumX / Math.max(1, info.count);
        const mz = info.sumZ / Math.max(1, info.count);
        const midDist = Math.hypot(mx, mz);
        if (midDist < 150 || midDist > 2000) return;
        if (info.isMain) mainList.push(info);
        else if (info.isResidential) resList.push(info);
    });

    const chosenStreets = [...mainList];
    if (chosenStreets.length < 15 && resList.length > 0) {
        resList.sort((a, b) => b.totalLen - a.totalLen);
        chosenStreets.push(...resList.slice(0, 15));
    }
    chosenStreets.sort((a, b) => a.name.localeCompare(b.name, 'de'));

    if (chosenStreets.length > 0) {
        const streetGroup = document.createElement('optgroup');
        streetGroup.label = '🛣️ Bölgedeki Ana Caddeler';
        chosenStreets.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.name;
            opt.textContent = s.name;
            streetGroup.appendChild(opt);
        });
        sel.appendChild(streetGroup);
    }
};

function pushNavHeap(heap, item) {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p].d <= heap[i].d) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
    }
}

function popNavHeap(heap) {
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

function findShortestPath(startId, targetStreetName) {
    if (!roadGraph.has(startId)) return [];
    const dist = new Map();
    const prev = new Map();
    const visited = new Set();
    const pq = [{ id: startId, d: 0 }];
    dist.set(startId, 0);

    let goalId = null;

    while (pq.length > 0) {
        const cur = popNavHeap(pq);
        if (visited.has(cur.id)) continue;
        visited.add(cur.id);

        const node = roadGraph.get(cur.id);
        if (!node) continue;

        for (const e of (node.neighbors || [])) {
            if (e.name && e.name.trim() === targetStreetName && cur.d > 25) {
                goalId = e.to;
                prev.set(e.to, cur.id);
                break;
            }
            if (!roadGraph.has(e.to)) continue;
            const nd = cur.d + (e.len || 10);
            if (nd < (dist.get(e.to) ?? Infinity)) {
                dist.set(e.to, nd);
                prev.set(e.to, cur.id);
                pushNavHeap(pq, { id: e.to, d: nd });
            }
        }
        if (goalId) break;
    }

    if (!goalId) return [];
    const path = [];
    let step = goalId;
    while (step !== undefined) {
        path.unshift(step);
        step = prev.get(step);
    }
    return path;
}

function findShortestPathToCoords(startId, targetX, targetZ) {
    if (!roadGraph.has(startId)) return [];
    const dist = new Map();
    const prev = new Map();
    const visited = new Set();
    const pq = [{ id: startId, d: 0 }];
    dist.set(startId, 0);

    let bestId = null;
    let bestTargetDist = Infinity;

    while (pq.length > 0) {
        const cur = popNavHeap(pq);
        if (visited.has(cur.id)) continue;
        visited.add(cur.id);

        const node = roadGraph.get(cur.id);
        if (!node) continue;

        const dToTarget = Math.hypot(node.x - targetX, node.z - targetZ);
        if (cur.d > 15 && dToTarget < bestTargetDist) {
            bestTargetDist = dToTarget;
            bestId = cur.id;
        }

        for (const e of (node.neighbors || [])) {
            if (!roadGraph.has(e.to)) continue;
            const nd = cur.d + (e.len || 10);
            if (nd < (dist.get(e.to) ?? Infinity)) {
                dist.set(e.to, nd);
                prev.set(e.to, cur.id);
                pushNavHeap(pq, { id: e.to, d: nd });
            }
        }
    }

    if (!bestId) return [];
    const path = [];
    let step = bestId;
    while (step !== undefined) {
        path.unshift(step);
        step = prev.get(step);
    }
    return path;
}

function drawNavLine3D(path) {
    if (navLineMesh && typeof scene !== 'undefined') {
        scene.remove(navLineMesh);
        navLineMesh.geometry.dispose();
        navLineMesh = null;
    }
    if (!path || path.length < 2 || typeof THREE === 'undefined' || typeof scene === 'undefined') return;

    const rawPts = [];
    const routeBaseY = (typeof LAYER_Y !== 'undefined' && LAYER_Y.ROUTE_LINE !== undefined) ? LAYER_Y.ROUTE_LINE : 0.10;
    for (let i = 0; i < path.length; i++) {
        const n = roadGraph.get(path[i]);
        if (n) rawPts.push(new THREE.Vector3(n.x, (n.y || 0) + routeBaseY, n.z));
    }
    if (rawPts.length < 2) return;

    // 40°'den büyük keskin dönüş köşelerini yumuşak kavisle (fillet) yuvarlat
    const pts = [rawPts[0]];
    for (let i = 1; i < rawPts.length - 1; i++) {
        const prev = rawPts[i - 1];
        const curr = rawPts[i];
        const next = rawPts[i + 1];
        const vIn = new THREE.Vector3().subVectors(curr, prev);
        const vOut = new THREE.Vector3().subVectors(next, curr);
        const lenIn = vIn.length();
        const lenOut = vOut.length();
        if (lenIn > 1.5 && lenOut > 1.5) {
            const dirIn = vIn.clone().divideScalar(lenIn);
            const dirOut = vOut.clone().divideScalar(lenOut);
            const dot = Math.max(-1, Math.min(1, dirIn.dot(dirOut)));
            const angleDeg = Math.acos(dot) * (180 / Math.PI);
            if (angleDeg > 40) {
                const filletDist = Math.min(5.5, lenIn * 0.4, lenOut * 0.4);
                const pIn = curr.clone().addScaledVector(dirIn, -filletDist);
                const pOut = curr.clone().addScaledVector(dirOut, filletDist);
                for (let s = 0; s <= 4; s++) {
                    const t = s / 4;
                    const it = 1 - t;
                    pts.push(new THREE.Vector3(
                        it * it * pIn.x + 2 * it * t * curr.x + t * t * pOut.x,
                        it * it * pIn.y + 2 * it * t * curr.y + t * t * pOut.y,
                        it * it * pIn.z + 2 * it * t * curr.z + t * t * pOut.z
                    ));
                }
                continue;
            }
        }
        pts.push(curr);
    }
    pts.push(rawPts[rawPts.length - 1]);

    const curve = new THREE.CatmullRomCurve3(pts);
    const geom = new THREE.TubeGeometry(curve, Math.min(300, pts.length * 6), 0.32, 6, false);
    const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 });
    navLineMesh = new THREE.Mesh(geom, mat);
    scene.add(navLineMesh);
}

window.startNavToSelectedStreet = function startNavToSelectedStreet() {
    const sel = document.getElementById('nav-dest-select');
    const target = sel ? sel.value : '';
    if (!target) {
        if (typeof showWarning === 'function') showWarning('🧭 Lütfen önce bir hedef seç.');
        return;
    }
    const startNodeId = (typeof currentToId !== 'undefined' && currentToId) ? currentToId :
        (typeof currentEdge !== 'undefined' && currentEdge ? currentEdge.to : null);
    if (!startNodeId) return;

    let path = [];
    let destLabel = target;

    if (target.startsWith('poi:')) {
        const idx = parseInt(target.slice(4), 10);
        const lm = Array.isArray(window.navLandmarks) ? window.navLandmarks[idx] : null;
        if (!lm) {
            if (typeof showWarning === 'function') showWarning('🧭 Seçilen önemli nokta bulunamadı.');
            return;
        }
        path = findShortestPathToCoords(startNodeId, lm.x, lm.z);
        destLabel = `${lm.icon} ${lm.name}`;
    } else {
        path = findShortestPath(startNodeId, target);
    }

    if (path.length < 2) {
        if (typeof showWarning === 'function') showWarning('🧭 Bu hedefe uygun sürüş rotası bulunamadı.');
        return;
    }
    window.activeNavPath = path;
    window.activeNavDestName = destLabel;
    drawNavLine3D(path);
    const hud = document.getElementById('nav-hud');
    if (hud) {
        hud.style.display = 'block';
        hud.innerText = `🧭 Hedef: ${destLabel} — Mavi 3D hattı takip et`;
    }
};

window.clearNavigation = function clearNavigation() {
    window.activeNavPath = [];
    window.activeNavDestName = '';
    if (navLineMesh && typeof scene !== 'undefined') {
        scene.remove(navLineMesh);
        navLineMesh.geometry.dispose();
        navLineMesh = null;
    }
    const hud = document.getElementById('nav-hud');
    if (hud) hud.style.display = 'none';
};

window.updateNavigationHUD = function updateNavigationHUD(carObj) {
    if (!window.activeNavPath || window.activeNavPath.length < 2 || !carObj) return;
    const hud = document.getElementById('nav-hud');
    if (!hud) return;

    // Aracın rota üzerindeki en yakın düğümünü bul
    let closestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < window.activeNavPath.length; i++) {
        const n = roadGraph.get(window.activeNavPath[i]);
        if (!n) continue;
        const d = Math.hypot(n.x - carObj.position.x, n.z - carObj.position.z);
        if (d < bestD) { bestD = d; closestIdx = i; }
    }

    // Hedefe ulaşıldı mı?
    const lastNode = roadGraph.get(window.activeNavPath[window.activeNavPath.length - 1]);
    if (lastNode && Math.hypot(lastNode.x - carObj.position.x, lastNode.z - carObj.position.z) < 18) {
        if (typeof showWarning === 'function') showWarning(`🏁 Hedefe ulaştın: ${window.activeNavDestName}!`);
        clearNavigation();
        return;
    }

    // Bir sonraki belirgin dönüşü (açı > 35 derece) hesapla
    let distAcc = 0;
    let turnText = '⬆️ Düz devam et';
    for (let i = closestIdx; i < window.activeNavPath.length - 2; i++) {
        const n1 = roadGraph.get(window.activeNavPath[i]);
        const n2 = roadGraph.get(window.activeNavPath[i + 1]);
        const n3 = roadGraph.get(window.activeNavPath[i + 2]);
        if (!n1 || !n2 || !n3) continue;
        distAcc += Math.hypot(n2.x - n1.x, n2.z - n1.z);
        const h1 = Math.atan2(n2.x - n1.x, n2.z - n1.z);
        const h2 = Math.atan2(n3.x - n2.x, n3.z - n2.z);
        let diff = h2 - h1;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > 0.6) {
            const dir = diff > 0 ? '⬅️ Sola dön' : '➡️ Sağa dön';
            turnText = `${Math.round(distAcc)} m sonra ${dir}`;
            break;
        }
    }

    hud.style.display = 'block';
    hud.innerText = `🧭 ${turnText}  •  Hedef: ${window.activeNavDestName}`;
};
