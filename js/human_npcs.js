// --- NADİR YAYA NPC ("ANDREW") & KONUŞMA BALONU ---
(function () {
    const MODEL_PATH = 'models/humanNPC/low_poly_man_andrew.glb';
    const TARGET_HEIGHT_M = 1.78;
    const SIDEWALK_EXTRA_M = 2.2;

    let templateGroup = null;
    let isLoadingModel = false;
    let modelLoadFailed = false;
    let activeScene = null;
    let pendingSpots = [];
    let instances = [];
    let bubbleSprite = null;
    let bubbleTimer = 0;

    function normalizeAngle(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    function createSpeechBubbleSprite() {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 192;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, c.width, c.height);

        const x = 24, y = 16, w = 464, h = 122, r = 28;
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(282, y + h);
        ctx.lineTo(256, y + h + 32);
        ctx.lineTo(230, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(282, y + h);
        ctx.lineTo(256, y + h + 32);
        ctx.lineTo(230, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 46px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Hello Andrew! 👋', 256, y + h * 0.5 + 2);

        const tex = new THREE.CanvasTexture(c);
        tex.anisotropy = 4;
        const mat = new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthTest: false,
            depthWrite: false
        });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.set(3.4, 1.28, 1);
        sprite.renderOrder = 999;
        sprite.visible = false;
        return sprite;
    }

    function ensureBubbleInScene(scene) {
        if (!scene || typeof THREE === 'undefined') return;
        if (!bubbleSprite) bubbleSprite = createSpeechBubbleSprite();
        if (bubbleSprite.parent !== scene) scene.add(bubbleSprite);
    }

    function materializeInstances(scene) {
        if (!scene || !templateGroup || pendingSpots.length === 0) return;
        for (let i = 0; i < pendingSpots.length; i++) {
            const spot = pendingSpots[i];
            if (spot._spawned) continue;
            spot._spawned = true;
            const clone = templateGroup.clone(true);
            clone.position.set(spot.x, spot.y, spot.z);
            clone.rotation.y = spot.yaw || 0;
            scene.add(clone);
            instances.push({
                x: spot.x,
                y: spot.y,
                z: spot.z,
                group: clone,
                greetCooldown: 0
            });
        }
    }

    function loadTemplateModel() {
        if (templateGroup || isLoadingModel || modelLoadFailed) return;
        if (typeof THREE === 'undefined' || typeof THREE.GLTFLoader !== 'function') return;
        isLoadingModel = true;
        const loader = new THREE.GLTFLoader();
        loader.load(
            MODEL_PATH,
            (gltf) => {
                isLoadingModel = false;
                const raw = gltf && gltf.scene ? gltf.scene : null;
                if (!raw) return;

                const box = new THREE.Box3().setFromObject(raw);
                const size = box.getSize(new THREE.Vector3());
                const h = size.y > 0.01 ? size.y : 1.0;
                const scale = TARGET_HEIGHT_M / h;
                raw.scale.multiplyScalar(scale);

                const scaledBox = new THREE.Box3().setFromObject(raw);
                const center = scaledBox.getCenter(new THREE.Vector3());
                raw.position.x -= center.x;
                raw.position.z -= center.z;
                raw.position.y -= scaledBox.min.y;

                const pivot = new THREE.Group();
                pivot.add(raw);
                templateGroup = pivot;

                if (activeScene) materializeInstances(activeScene);
            },
            undefined,
            (err) => {
                isLoadingModel = false;
                modelLoadFailed = true;
                console.warn('HumanNPCs model yüklenemedi:', err);
            }
        );
    }

    function collectSidewalkCandidates(roadGraph) {
        const candidates = [];
        if (!roadGraph || typeof roadGraph.forEach !== 'function') return candidates;

        const seen = [];
        roadGraph.forEach((fromNode) => {
            const neighbors = fromNode.neighbors || [];
            for (let i = 0; i < neighbors.length; i++) {
                const edge = neighbors[i];
                if (!edge || edge.len < 12) continue;
                if (edge.highway === 'motorway' || edge.highway === 'motorway_link' || edge.highway === 'service') continue;
                const toNode = roadGraph.get(edge.to);
                if (!toNode) continue;

                const yMid = (edge.y1 !== undefined && edge.y2 !== undefined)
                    ? (edge.y1 + edge.y2) * 0.5
                    : (edge.yOffset !== undefined ? edge.yOffset : 0.1);
                if (yMid > 0.6) continue;

                const mx = (fromNode.x + toNode.x) * 0.5;
                const mz = (fromNode.z + toNode.z) * 0.5;
                const h = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
                const rightX = -Math.cos(h);
                const rightZ = Math.sin(h);
                const halfW = (edge.width || 7.0) * 0.5;
                const side = (seen.length % 2 === 0) ? 1 : -1;

                for (const s of [side, -side]) {
                    const cx = mx + rightX * s * (halfW + SIDEWALK_EXTRA_M);
                    const cz = mz + rightZ * s * (halfW + SIDEWALK_EXTRA_M);
                    if (typeof isOnAnyRoad === 'function' && isOnAnyRoad(cx, cz, 0.8)) continue;
                    if (typeof isInsideAnyBuilding === 'function' && isInsideAnyBuilding(cx, cz, 0.7)) continue;
                    if (seen.some(p => Math.hypot(p.x - cx, p.z - cz) < 35)) continue;

                    const yaw = Math.atan2(mx - cx, mz - cz);
                    seen.push({ x: cx, y: yMid, z: cz, yaw });
                    candidates.push({ x: cx, y: yMid, z: cz, yaw });
                    break;
                }
            }
        });
        return candidates;
    }

    function clear(scene) {
        const sc = scene || activeScene;
        for (let i = 0; i < instances.length; i++) {
            const inst = instances[i];
            if (inst.group && inst.group.parent) {
                inst.group.parent.remove(inst.group);
            }
        }
        instances = [];
        pendingSpots = [];
        bubbleTimer = 0;
        if (bubbleSprite) {
            bubbleSprite.visible = false;
            if (sc && bubbleSprite.parent === sc) sc.remove(bubbleSprite);
        }
    }

    function spawnOnMap(scene, roadGraph) {
        if (!scene || !roadGraph) return;
        clear(scene);
        activeScene = scene;
        ensureBubbleInScene(scene);

        const originX = (typeof car !== 'undefined' && car && car.position) ? car.position.x : 0;
        const originZ = (typeof car !== 'undefined' && car && car.position) ? car.position.z : 0;
        const candidates = collectSidewalkCandidates(roadGraph);
        if (candidates.length === 0) return;

        // 1. Andrew: başlangıç noktasına 80 m – 220 m arası (tercihen ~140 m civarı)
        let first = null;
        let firstScore = Infinity;
        for (let i = 0; i < candidates.length; i++) {
            const c = candidates[i];
            const d = Math.hypot(c.x - originX, c.z - originZ);
            if (d >= 80 && d <= 220) {
                const score = Math.abs(d - 140);
                if (score < firstScore) {
                    firstScore = score;
                    first = c;
                }
            }
        }
        if (!first) {
            candidates.sort((a, b) => Math.abs(Math.hypot(a.x - originX, a.z - originZ) - 140) - Math.abs(Math.hypot(b.x - originX, b.z - originZ) - 140));
            first = candidates[0];
        }

        // 2. Andrew: ilk noktadan en az 250 m uzakta
        let second = null;
        let secondBestDist = -1;
        for (let i = 0; i < candidates.length; i++) {
            const c = candidates[i];
            if (c === first) continue;
            const dFromFirst = Math.hypot(c.x - first.x, c.z - first.z);
            if (dFromFirst >= 250) {
                second = c;
                break;
            }
            if (dFromFirst > secondBestDist) {
                secondBestDist = dFromFirst;
                second = c;
            }
        }

        pendingSpots = second ? [first, second] : [first];
        loadTemplateModel();
        if (templateGroup) materializeInstances(scene);
    }

    function update(dt, playerCar) {
        if (!playerCar || !playerCar.position) return;

        if (bubbleSprite) {
            if (bubbleTimer > 0) {
                bubbleTimer = Math.max(0, bubbleTimer - dt);
                bubbleSprite.position.set(
                    playerCar.position.x,
                    playerCar.position.y + 2.6,
                    playerCar.position.z
                );
                bubbleSprite.visible = bubbleTimer > 0;
            } else if (bubbleSprite.visible) {
                bubbleSprite.visible = false;
            }
        }

        const followStep = Math.min(1, 6 * dt);
        for (let i = 0; i < instances.length; i++) {
            const inst = instances[i];
            if (inst.greetCooldown > 0) {
                inst.greetCooldown = Math.max(0, inst.greetCooldown - dt);
            }

            const dx = playerCar.position.x - inst.x;
            const dz = playerCar.position.z - inst.z;
            const dist = Math.hypot(dx, dz);

            if (inst.group && dist < 28.0 && dist > 0.05) {
                const targetYaw = Math.atan2(dx, dz);
                inst.group.rotation.y += normalizeAngle(targetYaw - inst.group.rotation.y) * followStep;
            }

            if (dist < 15.0 && inst.greetCooldown <= 0) {
                inst.greetCooldown = 25;
                bubbleTimer = 3.5;
                if (bubbleSprite) {
                    bubbleSprite.position.set(
                        playerCar.position.x,
                        playerCar.position.y + 2.6,
                        playerCar.position.z
                    );
                    bubbleSprite.visible = true;
                }
            }
        }
    }

    window.HumanNPCs = {
        spawnOnMap,
        update,
        clear
    };
})();
