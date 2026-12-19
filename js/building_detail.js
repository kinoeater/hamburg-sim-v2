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

    function drawWindowCell(ctx, x, y, w, h, interiorMode, frameColor = '#f1f5f9') {
        const padX = Math.round(w * 0.2);
        const padTop = Math.round(h * 0.16);
        const padBot = Math.round(h * 0.18);
        const wx = x + padX;
        const wy = y + padTop;
        const ww = w - padX * 2;
        const wh = h - padTop - padBot;

        // Alt denizlik gölgesi + pencere çerçevesi ve denizlik
        ctx.fillStyle = 'rgba(10, 14, 20, 0.35)';
        ctx.fillRect(wx - 4, wy + wh + 6, ww + 8, 4);
        ctx.fillStyle = frameColor;
        ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(wx - 5, wy + wh + 2, ww + 10, 5);

        // ~%85 gündüz gökyüzü yansımalı koyu mavi-gri cam, ~%15 hafif perde/yumuşak iç mekan
        if (interiorMode === 'curtain') {
            const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
            g.addColorStop(0, '#475569');
            g.addColorStop(1, '#263242');
            ctx.fillStyle = g;
            ctx.fillRect(wx, wy, ww, wh);
            ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
            ctx.fillRect(wx + 2, wy + 2, Math.round(ww * 0.42), wh - 4);
        } else if (interiorMode === 'warm_soft') {
            const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
            g.addColorStop(0, '#645946');
            g.addColorStop(1, '#3d3428');
            ctx.fillStyle = g;
            ctx.fillRect(wx, wy, ww, wh);
        } else {
            const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
            g.addColorStop(0, '#1a2736');
            g.addColorStop(0.55, '#334e68');
            g.addColorStop(1, '#111923');
            ctx.fillStyle = g;
            ctx.fillRect(wx, wy, ww, wh);
        }

        // Gündüz cam yansıması
        ctx.fillStyle = 'rgba(186, 230, 253, 0.14)';
        ctx.fillRect(wx + 2, wy + 2, Math.round(ww * 0.32), wh - 4);

        // İnce orta kayıt (doğrama)
        ctx.fillStyle = frameColor;
        ctx.fillRect(wx + Math.round(ww * 0.5) - 1.5, wy, 3, wh);
        ctx.fillRect(wx, wy + Math.round(wh * 0.45) - 1.5, ww, 3);
    }

    function drawFacadeAO(ctx, w, h) {
        // Üst saçak altı ince gölge şeridi
        const topGrad = ctx.createLinearGradient(0, 0, 0, 14);
        topGrad.addColorStop(0, 'rgba(8, 12, 18, 0.32)');
        topGrad.addColorStop(1, 'rgba(8, 12, 18, 0)');
        ctx.fillStyle = topGrad;
        ctx.fillRect(0, 0, w, 14);

        // Alt zemin temas gölgesi (Fake AO)
        const botGrad = ctx.createLinearGradient(0, h - 22, 0, h);
        botGrad.addColorStop(0, 'rgba(8, 12, 18, 0)');
        botGrad.addColorStop(1, 'rgba(8, 12, 18, 0.42)');
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, h - 22, w, 22);
    }

    function drawResidentialGroundBand(ctx, w, h, doorColor = '#27303f') {
        // Zemin kat koyu taş subasman + gerçek ölçekli giriş kapısı
        const plinthH = 26;
        ctx.fillStyle = '#3f454e';
        ctx.fillRect(0, h - plinthH, w, plinthH);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fillRect(0, h - plinthH, w, 2);

        const dw = 32, dh = 66;
        const dx = Math.round(w * 0.5 - dw * 0.5);
        const dy = h - dh;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(dx - 3, dy - 3, dw + 6, dh + 3);
        ctx.fillStyle = doorColor;
        ctx.fillRect(dx, dy, dw, dh);
        // Kapı üstü camlı transom
        ctx.fillStyle = '#334e68';
        ctx.fillRect(dx + 4, dy + 4, dw - 8, 14);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(dx + dw - 7, dy + 36, 3, 7);
    }

    function createBrickVariantTexture(opts) {
        const size = 384; // 3x3 pencere (~9.6m x 9.6m)
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const rand = makeSeededRand(opts.seed);

        ctx.fillStyle = opts.baseHex;
        ctx.fillRect(0, 0, size, size);

        const rowH = 8;
        const brickW = 24;
        for (let y = 0; y < size; y += rowH) {
            const offset = ((y / rowH) % 2) * (brickW / 2);
            for (let x = -brickW; x < size; x += brickW) {
                const shade = (rand() - 0.5) * 24;
                const r = Math.min(255, Math.max(0, opts.rgb[0] + shade));
                const g = Math.min(255, Math.max(0, opts.rgb[1] + shade * 0.5));
                const b = Math.min(255, Math.max(0, opts.rgb[2] + shade * 0.45));
                ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
                ctx.fillRect(x + offset + 1, y + 1, brickW - 2, rowH - 2);
            }
            ctx.fillStyle = opts.mortar;
            ctx.fillRect(0, y, size, 1.5);
        }

        const cell = size / 3;
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 3; col++) {
                if (row === 2 && col === 1) continue; // Giriş kapısı boşluğu
                const mode = (row === 1 && col === 0) ? 'curtain' : ((row === 0 && col === 2) ? 'warm_soft' : 'day');
                drawWindowCell(ctx, col * cell, row * cell, cell, cell, mode, opts.frameColor);
            }
        }

        drawResidentialGroundBand(ctx, size, size, opts.doorColor);
        drawFacadeAO(ctx, size, size);

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.repeat.set(1 / 9.6, 1 / 9.6);
        tex.userData = { sharedResource: true };
        return tex;
    }

    function createPlasterVariantTexture(opts) {
        const size = 384; // 3x3 pencere (~9.6m x 9.6m)
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const rand = makeSeededRand(opts.seed);

        ctx.fillStyle = opts.baseHex;
        ctx.fillRect(0, 0, size, size);

        for (let i = 0; i < 1400; i++) {
            ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(90,95,105,0.09)';
            ctx.fillRect(rand() * size, rand() * size, 3, 3);
        }

        const cell = size / 3;
        for (let row = 0; row < 3; row++) {
            ctx.fillStyle = 'rgba(100, 110, 120, 0.26)';
            ctx.fillRect(0, row * cell, size, 3);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
            ctx.fillRect(0, row * cell + 3, size, 2);
        }

        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 3; col++) {
                if (row === 2 && col === 1) continue;
                const mode = (row === 0 && col === 1) ? 'curtain' : 'day';
                drawWindowCell(ctx, col * cell, row * cell, cell, cell, mode, '#f8fafc');
            }
        }

        drawResidentialGroundBand(ctx, size, size, opts.doorColor);
        drawFacadeAO(ctx, size, size);

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.repeat.set(1 / 9.6, 1 / 9.6);
        tex.userData = { sharedResource: true };
        return tex;
    }

    function createRetailVariantTexture(opts) {
        const w = 256, h = 384;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');

        ctx.fillStyle = opts.upperWall;
        ctx.fillRect(0, 0, w, 256);

        const cellW = w / 2, cellH = 128;
        for (let row = 0; row < 2; row++) {
            ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
            ctx.fillRect(0, row * cellH, w, 3);
            for (let col = 0; col < 2; col++) {
                const mode = (row === 0 && col === 1) ? 'curtain' : 'day';
                drawWindowCell(ctx, col * cellW, row * cellH, cellW, cellH, mode, '#f8fafc');
            }
        }

        // Zemin kat ticari cephe
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 256, w, 128);

        // Renkli tente / tabela şeridi
        ctx.fillStyle = opts.awningMain;
        ctx.fillRect(0, 256, w, 22);
        for (let sx = 0; sx < w; sx += 16) {
            ctx.fillStyle = (sx / 16) % 2 === 0 ? opts.awningStripe : '#f8fafc';
            ctx.fillRect(sx, 278, 16, 12);
        }

        // Geniş koyu cam vitrinler
        [12, 136].forEach(vx => {
            const g = ctx.createLinearGradient(vx, 294, vx + 108, 378);
            g.addColorStop(0, '#0f172a');
            g.addColorStop(0.5, '#1e3a5f');
            g.addColorStop(1, '#090d16');
            ctx.fillStyle = g;
            ctx.fillRect(vx, 294, 108, 84);
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 3;
            ctx.strokeRect(vx, 294, 108, 84);
            ctx.fillStyle = 'rgba(186, 230, 253, 0.14)';
            ctx.fillRect(vx + 6, 298, 26, 76);
        });

        drawFacadeAO(ctx, w, h);

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.repeat.set(1 / 6.4, 1 / 9.6);
        tex.userData = { sharedResource: true };
        return tex;
    }

    function createOfficeTexture() {
        const size = 256;
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');

        ctx.fillStyle = '#334155';
        ctx.fillRect(0, 0, size, size);

        const cols = 4, rows = 2;
        const cw = size / cols, ch = size / rows;
        for (let r = 0; r < rows; r++) {
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(0, r * ch + ch - 18, size, 18);
            for (let col = 0; col < cols; col++) {
                const gx = col * cw + 4;
                const gy = r * ch + 4;
                const gw = cw - 8;
                const gh = ch - 24;
                const grad = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
                grad.addColorStop(0, '#2a4158');
                grad.addColorStop(0.5, '#476b8e');
                grad.addColorStop(1, '#1c2b3b');
                ctx.fillStyle = grad;
                ctx.fillRect(gx, gy, gw, gh);

                ctx.fillStyle = 'rgba(186, 230, 253, 0.15)';
                ctx.fillRect(gx + 2, gy + 2, Math.round(gw * 0.32), gh - 4);
            }
        }

        drawFacadeAO(ctx, size, size);

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        tex.repeat.set(1 / 6.4, 1 / 6.4);
        tex.userData = { sharedResource: true };
        return tex;
    }

    const ALL_KINDS = ['brick_rotklinker', 'brick_red', 'plaster_cream', 'plaster_grey', 'retail_green', 'retail_navy', 'office'];
    const KIND_ALIAS = { brick_res: 'brick_red', plaster_res: 'plaster_cream', retail: 'retail_navy' };

    function normalizeKind(kind) {
        const mapped = KIND_ALIAS[kind] || kind;
        return ALL_KINDS.includes(mapped) ? mapped : 'brick_rotklinker';
    }

    function getFacadeMaterial(kind) {
        const k = normalizeKind(kind);
        if (facadeMatCache.has(k)) return facadeMatCache.get(k);

        let tex;
        if (k === 'brick_rotklinker') {
            tex = createBrickVariantTexture({ seed: 101, baseHex: '#6d2720', rgb: [109, 39, 32], mortar: 'rgba(65, 55, 50, 0.45)', frameColor: '#e2e8f0', doorColor: '#1e293b' });
        } else if (k === 'brick_red') {
            tex = createBrickVariantTexture({ seed: 105, baseHex: '#963c2d', rgb: [150, 60, 45], mortar: 'rgba(215, 205, 190, 0.28)', frameColor: '#f1f5f9', doorColor: '#27303f' });
        } else if (k === 'plaster_cream') {
            tex = createPlasterVariantTexture({ seed: 202, baseHex: '#e6decb', doorColor: '#334155' });
        } else if (k === 'plaster_grey') {
            tex = createPlasterVariantTexture({ seed: 209, baseHex: '#cdd4dc', doorColor: '#1e293b' });
        } else if (k === 'retail_green') {
            tex = createRetailVariantTexture({ upperWall: '#d6d3cb', awningMain: '#14532d', awningStripe: '#15803d' });
        } else if (k === 'retail_navy') {
            tex = createRetailVariantTexture({ upperWall: '#d9cfc1', awningMain: '#1e3a8a', awningStripe: '#7f1d1d' });
        } else {
            tex = createOfficeTexture();
        }

        const mat = new THREE.MeshLambertMaterial({ map: tex });
        mat.userData = { sharedResource: true };
        facadeMatCache.set(k, mat);
        return mat;
    }

    function getRoofMaterial(kind) {
        const k = normalizeKind(kind);
        if (roofMatCache.has(k)) return roofMatCache.get(k);

        const colors = {
            brick_rotklinker: 0x6b2a22,
            brick_red: 0x7f3526,
            plaster_cream: 0x3f4650,
            plaster_grey: 0x333a44,
            retail_green: 0x4b535e,
            retail_navy: 0x5a5552,
            office: 0x56616e
        };
        const mat = new THREE.MeshLambertMaterial({ color: colors[k] });
        mat.userData = { sharedResource: true };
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
            const mapParent = (typeof window.getMapSceneGroup === 'function') ? window.getMapSceneGroup() : scene;
            mapParent.add(chimInst);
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
            const mapParent = (typeof window.getMapSceneGroup === 'function') ? window.getMapSceneGroup() : scene;
            mapParent.add(acInst);
            activeRoofMeshes.push(acInst);
        }
    }

    window.BuildingDetail = {
        getFacadeMaterial,
        getRoofMaterial,
        buildRoofDetails
    };
})();
