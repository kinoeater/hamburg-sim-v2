// --- PROSEDÜREL HAMBURG BİNA CEPHE DOKULARI VE ÇATI DETAYLARI ---
(function () {
    const facadeMatCache = new Map();
    const roofMatCache = new Map();
    let activeRoofMeshes = [];

    function makeSeededRand(seed) {
        let s = seed >>> 0;
        return () => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }

    function drawWindowCell(ctx, x, y, w, h, lit, frameColor = '#f1f5f9') {
        const padX = Math.round(w * 0.2);
        const padTop = Math.round(h * 0.16);
        const padBot = Math.round(h * 0.18);
        const wx = x + padX;
        const wy = y + padTop;
        const ww = w - padX * 2;
        const wh = h - padTop - padBot;

        // Pencere çerçevesi ve denizlik
        ctx.fillStyle = frameColor;
        ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(wx - 5, wy + wh + 2, ww + 10, 5);

        // Cam (bazıları sıcak ışıklı, bazıları koyu)
        if (lit) {
            const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
            g.addColorStop(0, '#fde68a');
            g.addColorStop(1, '#d97706');
            ctx.fillStyle = g;
        } else {
            const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
            g.addColorStop(0, '#1e293b');
            g.addColorStop(0.55, '#2b4059');
            g.addColorStop(1, '#111827');
            ctx.fillStyle = g;
        }
        ctx.fillRect(wx, wy, ww, wh);

        // Cam yansıması
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(wx + 2, wy + 2, Math.round(ww * 0.35), wh - 4);

        // Orta kayıt (haç)
        ctx.fillStyle = frameColor;
        ctx.fillRect(wx + Math.round(ww * 0.5) - 2, wy, 4, wh);
        ctx.fillRect(wx, wy + Math.round(wh * 0.45) - 2, ww, 4);
    }

    function createBrickResTexture() {
        const size = 384; // 3x3 pencere (~9.6m x 9.6m)
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const rand = makeSeededRand(101);

        ctx.fillStyle = '#8e382b';
        ctx.fillRect(0, 0, size, size);

        // Tuğla örgü ve ton farkları
        const rowH = 8;
        const brickW = 24;
        for (let y = 0; y < size; y += rowH) {
            const offset = ((y / rowH) % 2) * (brickW / 2);
            for (let x = -brickW; x < size; x += brickW) {
                const shade = (rand() - 0.5) * 26;
                const r = Math.min(255, Math.max(0, 142 + shade));
                const g = Math.min(255, Math.max(0, 56 + shade * 0.45));
                const b = Math.min(255, Math.max(0, 43 + shade * 0.4));
                ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
                ctx.fillRect(x + offset + 1, y + 1, brickW - 2, rowH - 2);
            }
            ctx.fillStyle = 'rgba(215, 205, 190, 0.25)';
            ctx.fillRect(0, y, size, 1.5);
        }

        // 3x3 düzenli beyaz çerçeveli pencereler
        const cell = size / 3;
        const litSet = new Set(['0_1', '1_2', '2_0', '2_2']);
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 3; col++) {
                drawWindowCell(ctx, col * cell, row * cell, cell, cell, litSet.has(`${row}_${col}`), '#f1f5f9');
            }
        }

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.repeat.set(1 / 9.6, 1 / 9.6);
        return tex;
    }

    function createPlasterResTexture() {
        const size = 384; // 3x3 pencere (~9.6m x 9.6m)
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const rand = makeSeededRand(202);

        ctx.fillStyle = '#e3dccb';
        ctx.fillRect(0, 0, size, size);

        // Hafif sıva dokusu
        for (let i = 0; i < 1400; i++) {
            ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(110,100,85,0.09)';
            ctx.fillRect(rand() * size, rand() * size, 3, 3);
        }

        const cell = size / 3;
        // İnce kat silme çizgileri
        for (let row = 0; row < 3; row++) {
            ctx.fillStyle = 'rgba(120, 113, 102, 0.28)';
            ctx.fillRect(0, row * cell, size, 3);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
            ctx.fillRect(0, row * cell + 3, size, 2);
        }

        const litSet = new Set(['0_0', '1_1', '2_1']);
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 3; col++) {
                drawWindowCell(ctx, col * cell, row * cell, cell, cell, litSet.has(`${row}_${col}`), '#f8fafc');
            }
        }

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.repeat.set(1 / 9.6, 1 / 9.6);
        return tex;
    }

    function createRetailTexture() {
        // 256x384 -> 6.4m genislik x 9.6m yukseklik (Alt kat vitrin + ust 2 kat pencere)
        const w = 256, h = 384;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');

        // Üst katlar duvar rengi
        ctx.fillStyle = '#d6d3cb';
        ctx.fillRect(0, 0, w, 256);

        // Üst 2 kat pencereleri (y: 0..256)
        const cellW = w / 2, cellH = 128;
        const litSet = new Set(['0_1', '1_0']);
        for (let row = 0; row < 2; row++) {
            ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
            ctx.fillRect(0, row * cellH, w, 3);
            for (let col = 0; col < 2; col++) {
                drawWindowCell(ctx, col * cellW, row * cellH, cellW, cellH, litSet.has(`${row}_${col}`), '#f8fafc');
            }
        }

        // Alt kat ticari cephe (y: 256..384 -> UV v=0 zemine denk gelir)
        ctx.fillStyle = '#334155';
        ctx.fillRect(0, 256, w, 128);

        // Tabela / tente şeridi
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(0, 256, w, 24);
        for (let sx = 0; sx < w; sx += 16) {
            ctx.fillStyle = (sx / 16) % 2 === 0 ? '#dc2626' : '#f8fafc';
            ctx.fillRect(sx, 280, 16, 12);
        }

        // Geniş koyu cam vitrinler
        [12, 136].forEach(vx => {
            const g = ctx.createLinearGradient(vx, 296, vx + 108, 378);
            g.addColorStop(0, '#0f172a');
            g.addColorStop(0.5, '#1e3a5f');
            g.addColorStop(1, '#090d16');
            ctx.fillStyle = g;
            ctx.fillRect(vx, 296, 108, 82);
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 3;
            ctx.strokeRect(vx, 296, 108, 82);
            // Vitrin ışık yansıması
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.fillRect(vx + 6, 300, 26, 74);
        });

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.repeat.set(1 / 6.4, 1 / 9.6);
        return tex;
    }

    function createOfficeTexture() {
        const size = 256; // 2x2 modern cam ızgara (~6.4m x 6.4m)
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');

        ctx.fillStyle = '#475569';
        ctx.fillRect(0, 0, size, size);

        const cols = 4, rows = 2;
        const cw = size / cols, ch = size / rows;
        for (let r = 0; r < rows; r++) {
            // Kat arası koyu spandrel bant
            ctx.fillStyle = '#334155';
            ctx.fillRect(0, r * ch + ch - 18, size, 18);
            for (let col = 0; col < cols; col++) {
                const gx = col * cw + 4;
                const gy = r * ch + 4;
                const gw = cw - 8;
                const gh = ch - 24;
                const grad = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
                grad.addColorStop(0, '#3b5978');
                grad.addColorStop(0.5, '#52789e');
                grad.addColorStop(1, '#2a4158');
                ctx.fillStyle = grad;
                ctx.fillRect(gx, gy, gw, gh);

                ctx.fillStyle = 'rgba(224, 242, 254, 0.16)';
                ctx.fillRect(gx + 2, gy + 2, Math.round(gw * 0.35), gh - 4);
            }
        }

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.repeat.set(1 / 6.4, 1 / 6.4);
        return tex;
    }

    function getFacadeMaterial(kind) {
        const k = facadeMatCache.has(kind) ? kind : (['brick_res', 'plaster_res', 'retail', 'office'].includes(kind) ? kind : 'brick_res');
        if (facadeMatCache.has(k)) return facadeMatCache.get(k);

        let tex;
        if (k === 'plaster_res') tex = createPlasterResTexture();
        else if (k === 'retail') tex = createRetailTexture();
        else if (k === 'office') tex = createOfficeTexture();
        else tex = createBrickResTexture();

        const mat = new THREE.MeshLambertMaterial({ map: tex });
        facadeMatCache.set(k, mat);
        return mat;
    }

    function getRoofMaterial(kind) {
        const k = ['brick_res', 'plaster_res', 'retail', 'office'].includes(kind) ? kind : 'brick_res';
        if (roofMatCache.has(k)) return roofMatCache.get(k);

        const colors = {
            brick_res: 0x6b2f24,
            plaster_res: 0x4b515a,
            retail: 0x525860,
            office: 0x64748b
        };
        const mat = new THREE.MeshLambertMaterial({ color: colors[k] });
        roofMatCache.set(k, mat);
        return mat;
    }

    function buildRoofDetails(scene, buildingFootprints) {
        if (!scene) return;
        for (let i = 0; i < activeRoofMeshes.length; i++) {
            const m = activeRoofMeshes[i];
            scene.remove(m);
            if (m.geometry) m.geometry.dispose();
        }
        activeRoofMeshes = [];

        if (!Array.isArray(buildingFootprints) || buildingFootprints.length === 0) return;

        const chimneys = [];
        const acUnits = [];

        for (let i = 0; i < buildingFootprints.length; i++) {
            const b = buildingFootprints[i];
            const h = Number(b.height || b.wallH || 0);
            if (!(h > 5) || !Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
            const roofY = Number.isFinite(b.roofTopY) ? b.roofTopY : h;

            if (b.kind === 'retail' || b.kind === 'office') {
                acUnits.push({ x: b.x, y: roofY + 0.45, z: b.z, rotY: ((i * 37) % 4) * (Math.PI / 2) });
            } else if (b.kind === 'brick_res' || i % 2 === 0) {
                const offX = ((i % 3) - 1) * 1.1;
                const offZ = (((i >> 1) % 3) - 1) * 1.1;
                chimneys.push({ x: b.x + offX, y: roofY + 0.65, z: b.z + offZ });
            }
        }

        const dummy = new THREE.Object3D();

        if (chimneys.length > 0) {
            const chimGeo = new THREE.BoxGeometry(0.65, 1.35, 0.65);
            const chimMat = new THREE.MeshLambertMaterial({ color: 0x7c3428 });
            const chimInst = new THREE.InstancedMesh(chimGeo, chimMat, chimneys.length);
            for (let i = 0; i < chimneys.length; i++) {
                dummy.position.set(chimneys[i].x, chimneys[i].y, chimneys[i].z);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                chimInst.setMatrixAt(i, dummy.matrix);
            }
            scene.add(chimInst);
            activeRoofMeshes.push(chimInst);
        }

        if (acUnits.length > 0) {
            const acGeo = new THREE.BoxGeometry(1.75, 0.9, 1.35);
            const acMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
            const acInst = new THREE.InstancedMesh(acGeo, acMat, acUnits.length);
            for (let i = 0; i < acUnits.length; i++) {
                dummy.position.set(acUnits[i].x, acUnits[i].y, acUnits[i].z);
                dummy.rotation.set(0, acUnits[i].rotY, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                acInst.setMatrixAt(i, dummy.matrix);
            }
            scene.add(acInst);
            activeRoofMeshes.push(acInst);
        }
    }

    window.BuildingDetail = {
        getFacadeMaterial,
        getRoofMaterial,
        buildRoofDetails
    };
})();
