// js/examArena.js — Simetrik 4 Kollu Bölünmüş Alman Sınav Eğitim Kavşağı (StVO § 9 Abs. 3)
window.ExamArena = (function () {
    const state = {
        active: false,
        mode: 'left_turn', // 'left_turn' | 'right_turn' | 'rvl'
        arenaGroup: null,
        hiddenObjects: [],
        phase: 'RED', // RED | GREEN
        timer: 0,
        npcs: [],
        pedestrians: [],
        cyclists: [],
        lights: { south: null, north: null, west: null, east: null },
        pedLights: [],
        leftSignalUsed: false,
        rightSignalUsed: false,
        leftShoulderLookDone: false,
        rightShoulderLookDone: false,
        enteredWaitPos: false,
        redViolationReported: false,
        yieldViolationReported: false,
        pedViolationReported: false,
        missingSignalReported: false,
        turnSpeedWarned: false,
        completed: false,
        examFailed: false,
        graceTimer: 1.0,
        shakeTimer: 0,
        shakeX: 0,
        shakeY: 0,
        speechBubbles: [],
        steerAngle: 0,
        turnAssistActive: false,
        turnAssistT: 0,
        turnFromX: 1.25,
        turnFromZ: 3.0,
        turnCtrlX: 1.25,
        turnCtrlZ: -2.2,
        targetWestLaneZ: -4.85,
        onWestArm: false,
        onEastArm: false,
        signalAutoCanceled: false,
        guideText: '',
        guideColor: '#facc15'
    };

    const WAIT_X = 1.25;
    const WAIT_Z = 3.0;
    const ARM_LEN = 180;
    const ASPHALT_Y = 0.015;
    const SIDEWALK_Y = 0.022;
    const MEDIAN_Y = 0.06;
    const MARK_Y = 0.035;

    function isCompactMobile() {
        return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.innerWidth <= 950);
    }

    function getGuideBox() {
        let el = document.getElementById('exam-arena-guide');
        if (!el) {
            el = document.createElement('div');
            el.id = 'exam-arena-guide';
            el.style.cssText = [
                'position:fixed',
                'top:74px',
                'left:50%',
                'transform:translateX(-50%)',
                'z-index:1300',
                'background:rgba(15,23,42,0.92)',
                'color:#facc15',
                'border:2px solid rgba(250,204,21,0.75)',
                'border-radius:10px',
                'padding:10px 18px',
                'font-size:14px',
                'font-weight:700',
                'max-width:600px',
                'text-align:center',
                'box-shadow:0 8px 24px rgba(0,0,0,0.45)',
                'pointer-events:none',
                'display:none'
            ].join(';');
            document.body.appendChild(el);
        }
        return el;
    }

    function setGuide(text, color = '#facc15') {
        if (state.guideText === text && state.guideColor === color) return;
        state.guideText = text;
        state.guideColor = color;
        const box = getGuideBox();
        if (!text) {
            box.style.display = 'none';
            return;
        }
        box.style.display = 'block';
        box.style.color = color;
        box.style.borderColor = color;
        box.innerText = text;
    }

    function createGrassTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#4c7c3b';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 1400; i++) {
            const x = (i * 73) % 256;
            const y = (i * 137) % 256;
            ctx.fillStyle = (i % 3 === 0) ? '#5c9147' : ((i % 3 === 1) ? '#3f6a30' : '#6ca355');
            ctx.fillRect(x, y, 2, 5);
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(3, 18);
        return tex;
    }

    function makeFacadeMaterial(kind) {
        if (typeof window.BuildingDetail !== 'undefined' && typeof window.BuildingDetail.getFacadeMaterial === 'function') {
            return window.BuildingDetail.getFacadeMaterial(kind);
        }
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = kind === 'brick_res' ? '#8c3b2b' : '#e5dec9';
        ctx.fillRect(0, 0, 256, 256);
        for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 4; col++) {
                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(16 + col * 60, 14 + row * 62, 34, 40);
                ctx.fillStyle = ((row + col) % 3 === 0) ? '#fef08a' : '#1e293b';
                ctx.fillRect(20 + col * 60, 18 + row * 62, 26, 32);
            }
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2, 2);
        return new THREE.MeshLambertMaterial({ map: tex });
    }

    function makeMarkMat(color = 0xf8fafc, opacity = 0.95, map = null) {
        return new THREE.MeshBasicMaterial({
            color,
            map,
            transparent: true,
            opacity,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2
        });
    }

    function addStrip(grp, x1, z1, x2, z2, halfW, y = MARK_Y, mat = makeMarkMat()) {
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) return;
        const geo = new THREE.PlaneGeometry(halfW * 2, len);
        geo.rotateX(-Math.PI / 2);
        geo.rotateY(Math.atan2(dx, dz));
        geo.translate((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 3;
        grp.add(mesh);
    }

    function addDashed(grp, x1, z1, x2, z2, halfW = 0.075, dashLen = 2.6, gapLen = 3.2, mat = makeMarkMat()) {
        const dx = x2 - x1;
        const dz = z2 - z1;
        const total = Math.hypot(dx, dz);
        if (total < 0.2) return;
        const ux = dx / total;
        const uz = dz / total;
        for (let s = 0; s < total; s += dashLen + gapLen) {
            const e = Math.min(total, s + dashLen);
            if (e - s < 0.2) continue;
            addStrip(grp, x1 + ux * s, z1 + uz * s, x1 + ux * e, z1 + uz * e, halfW, MARK_Y, mat);
        }
    }

    function addSegmentedCurb(grp, points, colA = 0xf8fafc, colB = 0x1e293b, segLen = 1.1, curbW = 0.22, curbH = 0.14) {
        const matA = new THREE.MeshLambertMaterial({ color: colA });
        const matB = new THREE.MeshLambertMaterial({ color: colB });
        let toggle = 0;
        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i], p2 = points[i + 1];
            const dx = p2.x - p1.x, dz = p2.z - p1.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.05) continue;
            const ang = Math.atan2(dx, dz);
            const ux = dx / dist, uz = dz / dist;
            for (let s = 0; s < dist; s += segLen) {
                const e = Math.min(dist, s + segLen);
                const len = e - s;
                if (len < 0.1) continue;
                const box = new THREE.Mesh(
                    new THREE.BoxGeometry(curbW, curbH, len),
                    (toggle++ % 2 === 0) ? matA : matB
                );
                box.position.set(p1.x + ux * (s + len * 0.5), curbH * 0.5 + ASPHALT_Y, p1.z + uz * (s + len * 0.5));
                box.rotation.y = ang;
                grp.add(box);
            }
        }
    }

    function addArrow(grp, x, z, rotY, movements) {
        if (typeof getLaneArrowMaterial !== 'function') return;
        const base = getLaneArrowMaterial(movements);
        if (!base) return;
        const mat = base.clone();
        mat.depthWrite = false;
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -2;
        mat.polygonOffsetUnits = -2;
        const geo = new THREE.PlaneGeometry(1.4, 2.9);
        geo.rotateX(-Math.PI / 2);
        geo.rotateY(rotY);
        geo.translate(x, MARK_Y + 0.001, z);
        const m = new THREE.Mesh(geo, mat);
        m.renderOrder = 3;
        grp.add(m);
    }

    function buildLTrafLight(x, z, rotY) {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = rotY;

        const poleMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
        // Alman standart yüksekliği: lamba kutusu y = 5.6 m, yatay kol y = 6.0 m
        const vPole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 6.2, 10), poleMat);
        vPole.position.y = 3.1;
        g.add(vPole);

        const armLen = 4.6;
        const hArm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, armLen, 10), poleMat);
        hArm.rotation.z = Math.PI / 2;
        hArm.position.set(armLen * 0.5, 6.0, 0);
        g.add(hArm);

        const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.48, 0.42), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
        box.position.set(3.2, 5.6, 0);
        g.add(box);

        const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
        const yellowMat = new THREE.MeshBasicMaterial({ color: 0x332b00 });
        const greenMat = new THREE.MeshBasicMaterial({ color: 0x052e16 });

        const lensGeo = new THREE.CircleGeometry(0.17, 16);
        const redLens = new THREE.Mesh(lensGeo, redMat);
        redLens.position.set(3.2, 6.04, 0.22);
        const yellowLens = new THREE.Mesh(lensGeo, yellowMat);
        yellowLens.position.set(3.2, 5.60, 0.22);
        const greenLens = new THREE.Mesh(lensGeo, greenMat);
        greenLens.position.set(3.2, 5.16, 0.22);

        g.add(redLens, yellowLens, greenLens);
        return {
            group: g,
            setColor(col) {
                redMat.color.setHex(col === 'RED' ? 0xef4444 : 0x3f0a0a);
                yellowMat.color.setHex(col === 'YELLOW' ? 0xfacc15 : 0x332b00);
                greenMat.color.setHex(col === 'GREEN' ? 0x22c55e : 0x052e16);
            }
        };
    }

    function buildPedestrianLight(x, z, rotY) {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = rotY;
        const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.07, 0.08, 2.8, 8),
            new THREE.MeshLambertMaterial({ color: 0x334155 })
        );
        pole.position.y = 1.4;
        const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.32, 0.68, 0.26),
            new THREE.MeshLambertMaterial({ color: 0x1e293b })
        );
        box.position.y = 2.6;
        const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
        const greenMat = new THREE.MeshBasicMaterial({ color: 0x052e16 });
        const rLens = new THREE.Mesh(new THREE.CircleGeometry(0.10, 12), redMat);
        rLens.position.set(0, 2.75, 0.14);
        const gLens = new THREE.Mesh(new THREE.CircleGeometry(0.10, 12), greenMat);
        gLens.position.set(0, 2.45, 0.14);
        g.add(pole, box, rLens, gLens);
        return {
            group: g,
            setColor(col) {
                redMat.color.setHex(col === 'RED' ? 0xef4444 : 0x3f0a0a);
                greenMat.color.setHex(col === 'GREEN' ? 0x22c55e : 0x052e16);
            }
        };
    }

    function createCyclistMesh() {
        const g = new THREE.Group();
        const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
        const frameMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
        const jacketMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
        const helmetMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
        const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12);
        wGeo.rotateZ(Math.PI / 2);
        const wF = new THREE.Mesh(wGeo, wheelMat); wF.position.set(0, 0.32, 0.55);
        const wR = new THREE.Mesh(wGeo, wheelMat); wR.position.set(0, 0.32, -0.55);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 1.1), frameMat); frame.position.set(0, 0.58, 0);
        const rider = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.65, 0.28), jacketMat); rider.position.set(0, 1.05, -0.05);
        const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), helmetMat); helmet.position.set(0, 1.52, -0.02);
        g.add(wF, wR, frame, rider, helmet);
        return g;
    }

    function createPedestrianMesh(coatColor = 0x2563eb) {
        const g = new THREE.Group();
        const legMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
        const torsoMat = new THREE.MeshLambertMaterial({ color: coatColor });
        const headMat = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
        const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.78, 0.18), legMat);
        leftLeg.position.set(-0.11, 0.39, 0);
        const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.78, 0.18), legMat);
        rightLeg.position.set(0.11, 0.39, 0);
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.26), torsoMat);
        torso.position.y = 1.12;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), headMat);
        head.position.y = 1.64;

        // Sağ kol + kavisli saplı 3D baston (cane)
        const rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.30, 1.38, 0);
        const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.56, 0.13), torsoMat);
        armMesh.position.set(0, -0.26, 0);
        rightArmPivot.add(armMesh);

        const caneMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
        const caneGroup = new THREE.Group();
        caneGroup.position.set(0, -0.52, 0.08);
        const caneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.92, 8), caneMat);
        caneShaft.position.set(0, -0.36, 0);
        const caneHandle = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 6, 12, Math.PI), caneMat);
        caneHandle.position.set(0, 0.10, -0.085);
        caneHandle.rotation.y = Math.PI / 2;
        caneGroup.add(caneShaft, caneHandle);
        rightArmPivot.add(caneGroup);

        g.add(leftLeg, rightLeg, torso, head, rightArmPivot);
        g.userData.leftLeg = leftLeg;
        g.userData.rightLeg = rightLeg;
        g.userData.rightArmPivot = rightArmPivot;
        return g;
    }

    function drawComicBubbleCanvas(canvas, text) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Beyaz çizgi roman konuşma balonu + siyah çerçeve + kuyruk
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.roundRect(14, 10, canvas.width - 28, canvas.height - 46, 26);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(canvas.width * 0.44, canvas.height - 38);
        ctx.lineTo(canvas.width * 0.50, canvas.height - 6);
        ctx.lineTo(canvas.width * 0.58, canvas.height - 38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#dc2626';
        ctx.font = '900 54px Arial Black, Impact, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, canvas.width * 0.5, (canvas.height - 34) * 0.5 + 4);
    }

    function attachComicSpeechBubble(pedMesh) {
        const canvas = document.createElement('canvas');
        canvas.width = 384;
        canvas.height = 172;
        drawComicBubbleCanvas(canvas, '!@#$%&?!');
        const tex = new THREE.CanvasTexture(canvas);
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
        const sprite = new THREE.Sprite(mat);
        // Başının 1.2 m üzerinde (head y=1.64+0.16=1.80 -> 3.0 m)
        sprite.position.set(0, 3.0, 0);
        sprite.scale.set(2.4, 1.08, 1);
        sprite.renderOrder = 20;
        pedMesh.add(sprite);
        state.speechBubbles.push({ sprite, canvas, tex, mat, parent: pedMesh });
        return { sprite, canvas, tex, mat };
    }

    function checkNpcCarCollision(playerCar, npc) {
        if (!playerCar || !npc || !npc.mesh) return null;
        const pYaw = playerCar.rotation.y;
        const nYaw = npc.mesh.rotation.y;
        const isBus = npc.mesh.children.some(c => c.geometry && c.geometry.parameters && c.geometry.parameters.depth > 6);
        const npcHalfL = isBus ? 4.6 : 2.15;
        const npcHalfW = isBus ? 1.2 : 0.95;
        const nFx = Math.sin(nYaw), nFz = Math.cos(nYaw);
        const nRx = -Math.cos(nYaw), nRz = Math.sin(nYaw);
        const pFx = Math.sin(pYaw), pFz = Math.cos(pYaw);

        for (const off of [-1.15, 0, 1.15]) {
            const cx = playerCar.position.x + pFx * off;
            const cz = playerCar.position.z + pFz * off;
            const dx = cx - npc.mesh.position.x;
            const dz = cz - npc.mesh.position.z;
            const localFwd = dx * nFx + dz * nFz;
            const localLat = dx * nRx + dz * nRz;
            if (Math.abs(localFwd) < (npcHalfL - 0.22) + 0.63 && Math.abs(localLat) < (npcHalfW - 0.22) + 0.63) {
                const dist = Math.hypot(playerCar.position.x - npc.mesh.position.x, playerCar.position.z - npc.mesh.position.z) || 1;
                return {
                    nx: (playerCar.position.x - npc.mesh.position.x) / dist,
                    nz: (playerCar.position.z - npc.mesh.position.z) / dist
                };
            }
        }
        return null;
    }

    function buildSingleArmGroup(grassTex) {
        const arm = new THREE.Group();

        const asphaltMat = new THREE.MeshLambertMaterial({ color: 0x262930 });
        const sidewalkMat = new THREE.MeshLambertMaterial({ color: 0xb88b7a });
        const medianMat = new THREE.MeshLambertMaterial({
            color: 0x4e8f3d,
            map: grassTex,
            side: THREE.DoubleSide,
            depthWrite: true,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1
        });
        const whiteMat = makeMarkMat(0xf8fafc, 0.95);

        const roadGeo = new THREE.PlaneGeometry(20, ARM_LEN - 16);
        roadGeo.rotateX(-Math.PI / 2);
        roadGeo.translate(0, ASPHALT_Y, 16 + (ARM_LEN - 16) * 0.5);
        const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
        roadMesh.renderOrder = 2;
        arm.add(roadMesh);

        for (const sx of [11.5, -11.5]) {
            const swGeo = new THREE.PlaneGeometry(3.0, ARM_LEN - 16);
            swGeo.rotateX(-Math.PI / 2);
            swGeo.translate(sx, SIDEWALK_Y, 16 + (ARM_LEN - 16) * 0.5);
            const swMesh = new THREE.Mesh(swGeo, sidewalkMat);
            swMesh.renderOrder = 2;
            arm.add(swMesh);
        }

        const arcRing = new THREE.RingGeometry(4, 7, 16, 1, Math.PI, Math.PI * 0.5);
        arcRing.rotateX(-Math.PI / 2);
        arcRing.translate(14, SIDEWALK_Y, 14);
        const arcMesh = new THREE.Mesh(arcRing, sidewalkMat);
        arcMesh.renderOrder = 2;
        arm.add(arcMesh);

        const cornerCurbPts = [];
        for (let i = 0; i <= 10; i++) {
            const a = Math.PI + (i / 10) * (Math.PI * 0.5);
            cornerCurbPts.push({ x: 14 + Math.cos(a) * 4, z: 14 - Math.sin(a) * 4 });
        }
        addSegmentedCurb(arm, cornerCurbPts, 0xfacc15, 0x111827, 0.75, 0.24, 0.15);

        const mShape = new THREE.Shape();
        mShape.moveTo(-3.0, 180);
        mShape.lineTo(3.0, 180);
        mShape.lineTo(3.0, 52);
        mShape.lineTo(-0.5, 38);
        mShape.lineTo(-0.5, 16);
        mShape.absarc(-1.75, 16, 1.25, 0, Math.PI, true);
        mShape.lineTo(-3.0, 16);
        mShape.closePath();

        const mGeo = new THREE.ShapeGeometry(mShape, 16);
        mGeo.rotateX(Math.PI / 2);
        mGeo.translate(0, MEDIAN_Y, 0);
        const mMesh = new THREE.Mesh(mGeo, medianMat);
        mMesh.renderOrder = 2;
        arm.add(mMesh);

        addSegmentedCurb(arm, [{ x: 10, z: 16 }, { x: 10, z: ARM_LEN }], 0xf8fafc, 0x1e293b);
        addSegmentedCurb(arm, [{ x: -10, z: 16 }, { x: -10, z: ARM_LEN }], 0xf8fafc, 0x1e293b);
        addSegmentedCurb(arm, [{ x: -3.0, z: 16 }, { x: -3.0, z: ARM_LEN }], 0xf8fafc, 0x1e293b);
        addSegmentedCurb(arm, [
            { x: -0.5, z: 16 },
            { x: -0.5, z: 38 },
            { x: 3.0, z: 52 },
            { x: 3.0, z: ARM_LEN }
        ], 0xf8fafc, 0x1e293b);

        const tipPts = [];
        for (let i = 0; i <= 8; i++) {
            const a = (i / 8) * Math.PI;
            tipPts.push({ x: -1.75 + Math.cos(a) * 1.25, z: 16 - Math.sin(a) * 1.25 });
        }
        addSegmentedCurb(arm, tipPts, 0xfacc15, 0x111827, 0.55, 0.22, 0.15);

        addDashed(arm, -6.5, 16.5, -6.5, ARM_LEN, 0.07, 2.6, 3.2, whiteMat);
        addDashed(arm, 6.5, 36.2, 6.5, ARM_LEN, 0.07, 2.6, 3.2, whiteMat);
        addStrip(arm, 6.5, 16.0, 6.5, 36.0, 0.075, MARK_Y, whiteMat);
        addStrip(arm, 3.0, 16.0, 3.0, 38.0, 0.075, MARK_Y, whiteMat);
        addStrip(arm, -0.5, 16.0, 10.0, 16.0, 0.24, MARK_Y, whiteMat);

        addDashed(arm, -10.0, 12.2, 10.0, 12.2, 0.08, 0.55, 0.55, whiteMat);
        addDashed(arm, -10.0, 14.8, 10.0, 14.8, 0.08, 0.55, 0.55, whiteMat);

        for (const az of [22.0, 31.5]) {
            addArrow(arm, 1.25, az, Math.PI, ['left']);
            addArrow(arm, 4.75, az, Math.PI, ['through']);
            addArrow(arm, 8.25, az, Math.PI, ['through', 'right']);
        }

        // Refüj boyunca çalı kümeleri ve ağaçlar (kavşak girişinden 24 m geriden: z >= 40 m)
        const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4033 });
        const crownMat = new THREE.MeshLambertMaterial({ color: 0x3b6e35 });
        const bushMat = new THREE.MeshLambertMaterial({ color: 0x4d7c3f });

        [40, 48, 56, 66, 78, 92, 106, 120, 134, 148].forEach((bz) => {
            const mx = bz >= 54 ? 0.0 : -1.75;
            const b1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), bushMat);
            b1.position.set(mx, 0.45, bz);
            const b2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), bushMat);
            b2.position.set(mx + 0.55, 0.35, bz + 0.4);
            arm.add(b1, b2);
        });

        [44, 70, 96, 122, 148].forEach((tz) => {
            const medianX = tz >= 54 ? 0.0 : -1.75;
            [[medianX, tz], [14.2, tz], [-14.2, tz]].forEach(([tx, zPos]) => {
                const t = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.8, 6), trunkMat);
                t.position.set(tx, 1.9, zPos);
                const c = new THREE.Mesh(new THREE.DodecahedronGeometry(1.65, 0), crownMat);
                c.position.set(tx, 4.9, zPos);
                arm.add(t, c);
            });
        });

        // Sokak lambaları (dış kaldırım kenarlarında)
        const lampPoleMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
        const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
        [24, 52, 80, 108, 136].forEach((lz) => {
            [-11.8, 11.8].forEach((lx) => {
                const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 5.2, 6), lampPoleMat);
                lp.position.set(lx, 2.6, lz);
                const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.26), lampGlowMat);
                head.position.set(lx + (lx > 0 ? -0.4 : 0.4), 5.2, lz);
                arm.add(lp, head);
            });
        });

        return arm;
    }

    function buildHamburgBuildings(grp) {
        const brickMat = makeFacadeMaterial('brick_res');
        const plasterMat = makeFacadeMaterial('plaster_res');
        const roofDarkMat = new THREE.MeshLambertMaterial({ color: 0x7c2d12 });
        const roofSlateMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

        const cornerBlocks = [
            // Kuzeybatı (-X, -Z)
            [-28, -28, 16, 13, 14, true], [-52, -28, 22, 16, 14, false], [-28, -54, 14, 11, 22, false], [-58, -56, 20, 14, 18, true],
            // Kuzeydoğu (+X, -Z)
            [28, -28, 16, 15, 14, false], [52, -28, 22, 12, 14, true], [28, -54, 14, 14, 22, true], [58, -56, 20, 16, 18, false],
            // Güneybatı (-X, +Z)
            [-28, 28, 16, 12, 14, false], [-52, 28, 22, 15, 14, true], [-28, 54, 14, 14, 22, true], [-58, 56, 20, 11, 18, false],
            // Güneydoğu (+X, +Z)
            [28, 28, 16, 14, 14, true], [52, 28, 22, 11, 14, false], [28, 54, 14, 16, 22, false], [58, 56, 20, 13, 18, true]
        ];
        cornerBlocks.forEach(([bx, bz, w, h, d, isBrick]) => {
            const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), isBrick ? brickMat : plasterMat);
            b.position.set(bx, h * 0.5, bz);
            const r = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.7, d + 0.4), isBrick ? roofDarkMat : roofSlateMat);
            r.position.set(bx, h + 0.35, bz);
            grp.add(b, r);
        });
    }

    function buildArenaScene() {
        const grp = new THREE.Group();
        grp.name = 'ExamArenaGroup';

        const grassTex = createGrassTexture();

        const groundGeo = new THREE.PlaneGeometry(540, 540);
        groundGeo.rotateX(-Math.PI / 2);
        const ground = new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ color: 0x678556 }));
        ground.position.y = 0;
        grp.add(ground);

        const centerAsphalt = new THREE.Mesh(
            new THREE.PlaneGeometry(32, 32),
            new THREE.MeshLambertMaterial({ color: 0x262930 })
        );
        centerAsphalt.rotation.x = -Math.PI / 2;
        centerAsphalt.position.y = ASPHALT_Y;
        centerAsphalt.renderOrder = 2;
        grp.add(centerAsphalt);

        const armTemplate = buildSingleArmGroup(grassTex);
        [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((rot) => {
            const armClone = armTemplate.clone(true);
            armClone.rotation.y = rot;
            grp.add(armClone);
        });

        const yellowMat = makeMarkMat(0xfacc15, 0.96);
        for (const rotY of [Math.PI / 4, -Math.PI / 4]) {
            const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.30), yellowMat);
            bar.rotation.x = -Math.PI / 2;
            bar.rotation.z = rotY;
            bar.position.set(WAIT_X, MARK_Y + 0.005, WAIT_Z);
            bar.renderOrder = 4;
            grp.add(bar);
        }

        state.lights.south = buildLTrafLight(-1.75, 16.5, 0);
        state.lights.north = buildLTrafLight(1.75, -16.5, Math.PI);
        state.lights.east = buildLTrafLight(16.5, 1.75, Math.PI / 2);
        state.lights.west = buildLTrafLight(-16.5, -1.75, -Math.PI / 2);
        Object.values(state.lights).forEach((l) => {
            l.setColor('RED');
            grp.add(l.group);
        });

        state.pedLights = [];
        const pLight1 = buildPedestrianLight(-13.5, -11.2, 0);
        const pLight2 = buildPedestrianLight(-13.5, 11.2, Math.PI);
        const pLight3 = buildPedestrianLight(13.5, -11.2, 0);
        const pLight4 = buildPedestrianLight(13.5, 11.2, Math.PI);
        [pLight1, pLight2, pLight3, pLight4].forEach((pl) => {
            pl.setColor('RED');
            grp.add(pl.group);
            state.pedLights.push(pl);
        });

        buildHamburgBuildings(grp);
        return grp;
    }

    function clampToArenaAsphalt(x, z, margin = 0.95) {
        let nx = Math.max(-ARM_LEN + 4, Math.min(ARM_LEN - 4, x));
        let nz = Math.max(-ARM_LEN + 4, Math.min(ARM_LEN - 4, z));

        // 1. Dış yol sınırları
        if (Math.abs(nx) > 16 && Math.abs(nz) > 10 - margin) {
            nz = Math.sign(nz) * (10 - margin);
        }
        if (Math.abs(nz) > 16 && Math.abs(nx) > 10 - margin) {
            nx = Math.sign(nx) * (10 - margin);
        }

        // 2. 4 köşedeki R = 4 m kaldırım/çimen kavis koruması
        if (Math.abs(nx) > 10 - margin && Math.abs(nz) > 10 - margin) {
            const sx = Math.sign(nx) || 1;
            const sz = Math.sign(nz) || 1;
            const cx = 14 * sx;
            const cz = 14 * sz;
            const dx = nx - cx;
            const dz = nz - cz;
            const dist = Math.hypot(dx, dz);
            const minR = 4.0 + margin;
            if (dist < minR) {
                if (dist > 1e-4) {
                    nx = cx + (dx / dist) * minR;
                    nz = cz + (dz / dist) * minR;
                } else {
                    nx = 10 * sx;
                    nz = 10 * sz;
                }
            }
        }

        // 3. Orta refüj (Grünstreifen) sınır koruması (4 kol ve yarım daire uç dahil simetrik)
        const clampMedianOnArm = (u, v) => {
            if (v < 14.75 - margin) return u;
            const maxU = v >= 52 ? 3.0 : (v >= 38 ? -0.5 + ((v - 38) / 14) * 3.5 : -0.5);
            const minU = -3.0;
            if (u > minU - margin && u < maxU + margin) {
                return (u - (minU - margin) < (maxU + margin) - u) ? (minU - margin) : (maxU + margin);
            }
            return u;
        };

        if (nz > 14.75 - margin) nx = clampMedianOnArm(nx, nz);
        else if (nz < -(14.75 - margin)) nx = -clampMedianOnArm(-nx, -nz);
        else if (nx > 14.75 - margin) nz = -clampMedianOnArm(-nz, nx);
        else if (nx < -(14.75 - margin)) nz = clampMedianOnArm(nz, -nx);

        return { x: nx, z: nz };
    }

    const MODEL_ROT_Y = {
        './models/traffic/T1.glb': 0,
        './models/traffic/T3.glb': 0,
        './models/traffic/T4.glb': Math.PI,
        './models/traffic/T6.glb': 0,
        './models/traffic/japanese_bus_toei_bus_tokyo.glb': 0
    };

    function spawnArenaNpcsAndPeds(grp) {
        const rawMakeVeh = typeof window.createExamVehicleMesh === 'function'
            ? window.createExamVehicleMesh
            : () => (typeof window.createScenarioNpcMesh === 'function' ? window.createScenarioNpcMesh(0) : new THREE.Group());
        const makeVeh = (modelPath, targetLen) => {
            const grpVeh = rawMakeVeh(modelPath, targetLen);
            const rotOffset = MODEL_ROT_Y[modelPath] || 0;
            if (rotOffset !== 0 && grpVeh && grpVeh.children && grpVeh.children[0]) {
                grpVeh.children[0].rotation.y = rotOffset;
            }
            return grpVeh;
        };

        state.npcs = [];
        state.pedestrians = [];
        state.cyclists = [];

        if (state.mode === 'right_turn') {
            const cycMesh = createCyclistMesh();
            cycMesh.position.set(11.4, ASPHALT_Y + 0.02, 22.0);
            cycMesh.rotation.y = Math.PI;
            grp.add(cycMesh);
            state.cyclists.push({ mesh: cycMesh, speed: 5.2, cleared: false });

            [
                { x: 13.2, z: -10.0, dir: 1, speed: 1.45, color: 0x2563eb },
                { x: 13.8, z: 9.6, dir: -1, speed: 1.38, color: 0xd97706 }
            ].forEach((ps, idx) => {
                const pm = createPedestrianMesh(ps.color);
                pm.position.set(ps.x, ASPHALT_Y, ps.z);
                pm.rotation.y = ps.dir > 0 ? 0 : Math.PI;
                grp.add(pm);
                state.pedestrians.push({ mesh: pm, dir: ps.dir, speed: ps.speed, phase: idx * 1.4, cleared: false });
            });
            return;
        }

        if (state.mode === 'rvl') {
            const rvlCar = makeVeh('./models/traffic/T1.glb');
            rvlCar.position.set(28.0, ASPHALT_Y + 0.05, -4.75);
            rvlCar.rotation.y = -Math.PI / 2;
            grp.add(rvlCar);
            state.npcs.push({ mesh: rvlCar, arm: 'east', type: 'rvl_westbound', speed: 7.5, cleared: false });
            return;
        }

        const northSpecs = [
            { path: './models/traffic/T3.glb', x: -4.75, z: -28, type: 'straight', speed: 8.8 },
            { path: './models/traffic/T4.glb', x: -8.25, z: -46, type: 'right', speed: 7.4 },
            { path: './models/traffic/japanese_bus_toei_bus_tokyo.glb', x: -4.75, z: -66, type: 'straight', speed: 7.2 },
            { path: './models/traffic/T6.glb', x: -1.25, z: -84, type: 'left_east', speed: 7.0 },
            { path: './models/traffic/T1.glb', x: -4.75, z: -102, type: 'straight', speed: 8.6 }
        ];
        northSpecs.forEach((sp) => {
            const m = makeVeh(sp.path);
            m.position.set(sp.x, ASPHALT_Y + 0.05, sp.z);
            m.rotation.y = 0;
            grp.add(m);
            state.npcs.push({
                mesh: m,
                arm: 'north',
                type: sp.type,
                speed: sp.speed,
                cleared: false,
                turnT: 0,
                turning: false,
                doneTurn: false
            });
        });

        [
            { path: './models/traffic/T4.glb', x: 4.75, z: 26, speed: 8.5 },
            { path: './models/traffic/T6.glb', x: 8.25, z: 42, speed: 9.0 }
        ].forEach((sp) => {
            const m = makeVeh(sp.path);
            m.position.set(sp.x, ASPHALT_Y + 0.05, sp.z);
            m.rotation.y = Math.PI;
            grp.add(m);
            state.npcs.push({
                mesh: m,
                arm: 'south',
                type: 'south_straight',
                speed: sp.speed,
                cleared: true
            });
        });

        [
            { path: './models/traffic/T1.glb', x: 21, z: -4.75 },
            { path: './models/traffic/T3.glb', x: 30, z: -8.25 },
            { path: './models/traffic/japanese_bus_toei_bus_tokyo.glb', x: 39, z: -4.75 }
        ].forEach((sp) => {
            const m = makeVeh(sp.path);
            m.position.set(sp.x, ASPHALT_Y + 0.05, sp.z);
            m.rotation.y = -Math.PI / 2;
            grp.add(m);
            state.npcs.push({ mesh: m, arm: 'east', type: 'parked_red', speed: 0, cleared: true });
        });

        [
            { path: './models/traffic/T6.glb', x: -21, z: 4.75 },
            { path: './models/traffic/T4.glb', x: -30, z: 8.25 },
            { path: './models/traffic/T1.glb', x: -39, z: 4.75 }
        ].forEach((sp) => {
            const m = makeVeh(sp.path);
            m.position.set(sp.x, ASPHALT_Y + 0.05, sp.z);
            m.rotation.y = Math.PI / 2;
            grp.add(m);
            state.npcs.push({ mesh: m, arm: 'west', type: 'parked_red', speed: 0, cleared: true });
        });

        state.pedestrians = [];
        [
            { x: -13.1, z: -10.2, dir: 1, speed: 1.45, color: 0x2563eb },
            { x: -13.9, z: 9.8, dir: -1, speed: 1.35, color: 0xd97706 },
            { x: -13.5, z: -12.4, dir: 1, speed: 1.50, color: 0x059669 }
        ].forEach((ps, idx) => {
            const pm = createPedestrianMesh(ps.color);
            pm.position.set(ps.x, ASPHALT_Y, ps.z);
            pm.rotation.y = ps.dir > 0 ? 0 : Math.PI;
            grp.add(pm);
            state.pedestrians.push({
                mesh: pm,
                dir: ps.dir,
                speed: ps.speed,
                phase: idx * 1.4,
                cleared: false
            });
        });
    }

    function clearSpeechBubbles() {
        state.speechBubbles.forEach((b) => {
            if (b.parent && b.sprite) b.parent.remove(b.sprite);
            if (b.tex) b.tex.dispose();
            if (b.mat) b.mat.dispose();
        });
        state.speechBubbles = [];
    }

    function clearArenaEntities() {
        clearSpeechBubbles();
        if (state.arenaGroup && typeof scene !== 'undefined') {
            scene.remove(state.arenaGroup);
            state.arenaGroup.traverse((o) => {
                if (o.geometry) o.geometry.dispose();
                if (o.material) {
                    if (o.material.map) o.material.map.dispose();
                    o.material.dispose();
                }
            });
        }
        state.arenaGroup = null;
        state.npcs = [];
        state.pedestrians = [];
        state.cyclists = [];
        state.pedLights = [];
    }

    function hideCityScene() {
        if (typeof scene === 'undefined') return;
        state.hiddenObjects = [];
        scene.children.forEach((obj) => {
            if (!obj || obj === state.arenaGroup) return;
            if (typeof car !== 'undefined' && obj === car) return;
            if (obj.isLight) return;
            if (obj.visible) {
                obj.visible = false;
                state.hiddenObjects.push(obj);
            }
        });
    }

    function restoreCityScene() {
        state.hiddenObjects.forEach((obj) => {
            if (obj) obj.visible = true;
        });
        state.hiddenObjects = [];
    }

    function resetStateFlags() {
        state.phase = 'RED';
        state.timer = 0;
        state.leftSignalUsed = false;
        state.rightSignalUsed = false;
        state.leftShoulderLookDone = false;
        state.rightShoulderLookDone = false;
        state.enteredWaitPos = false;
        state.redViolationReported = false;
        state.yieldViolationReported = false;
        state.pedViolationReported = false;
        state.missingSignalReported = false;
        state.turnSpeedWarned = false;
        state.completed = false;
        state.examFailed = false;
        state.graceTimer = 1.0;
        state.shakeTimer = 0;
        state.shakeX = 0;
        state.shakeY = 0;
        clearSpeechBubbles();
        state.steerAngle = 0;
        state.turnAssistActive = false;
        state.turnAssistT = 0;
        state.targetWestLaneZ = -4.85;
        state.onWestArm = false;
        state.onEastArm = false;
        state.signalAutoCanceled = false;
    }

    function placePlayerForMode(ctx) {
        if (state.mode === 'right_turn') {
            car.position.set(8.25, ASPHALT_Y + 0.08, 28.0);
        } else if (state.mode === 'rvl') {
            car.position.set(4.75, ASPHALT_Y + 0.08, 28.0);
        } else {
            car.position.set(1.25, ASPHALT_Y + 0.08, 28.0);
        }
        car.rotation.set(0, Math.PI, 0);
        if (typeof ctx.onPlayerPlaced === 'function') {
            ctx.onPlayerPlaced(Math.PI);
        }
    }

    const _tr = (key, fallback) => (window.I18N && typeof window.I18N.t === 'function') ? window.I18N.t(key) : fallback;

    function applyInitialModeLightsAndGuide() {
        if (state.mode === 'rvl') {
            state.phase = 'GREEN';
            Object.values(state.lights).forEach((l) => { if (l) l.group.visible = false; });
            state.pedLights.forEach((pl) => { pl.group.visible = false; });
            setGuide(_tr('exam.rvl.step1', 'Rechts vor Links: Kavşakta sağdan (+X) gelen araca yol ver!'), '#facc15');
        } else if (state.mode === 'right_turn') {
            setGuide(
                isCompactMobile()
                    ? _tr('exam.rt.step1Mob', '1/4: Sağ sinyal ver ve kırmızı ışıkta bekle.')
                    : _tr('exam.rt.step1Pc', '1/4: Sağ şeritte sağ sinyal ver (E) ve kırmızı ışıkta dur çizgisinde bekle.'),
                '#facc15'
            );
        } else {
            setGuide(
                isCompactMobile()
                    ? '1/4: Sol sinyal ver ve kırmızı ışıkta bekle.'
                    : '1/4: Sol şeritte sol sinyal ver (Q) ve kırmızı ışıkta dur çizgisinde bekle.',
                '#facc15'
            );
        }
    }

    function start(ctx = {}) {
        stop();
        if (typeof scene === 'undefined' || typeof car === 'undefined') return;

        state.active = true;
        state.mode = (ctx.mode === 'rechts_vor_links') ? 'rvl' : (ctx.mode || 'left_turn');
        if (document.body) document.body.classList.add('exam-arena-active');
        resetStateFlags();

        const grp = buildArenaScene();
        state.arenaGroup = grp;
        hideCityScene();
        scene.add(grp);
        spawnArenaNpcsAndPeds(grp);

        placePlayerForMode(ctx);
        applyInitialModeLightsAndGuide();
    }

    function reset(ctx = {}) {
        if (!state.active) return;
        resetStateFlags();

        if (state.arenaGroup) {
            state.npcs.forEach((n) => state.arenaGroup.remove(n.mesh));
            state.pedestrians.forEach((p) => state.arenaGroup.remove(p.mesh));
            state.cyclists.forEach((c) => state.arenaGroup.remove(c.mesh));
            spawnArenaNpcsAndPeds(state.arenaGroup);
        }

        Object.values(state.lights).forEach((l) => { if (l) { l.group.visible = true; l.setColor('RED'); } });
        state.pedLights.forEach((pl) => { pl.group.visible = true; pl.setColor('RED'); });

        if (typeof car !== 'undefined') {
            placePlayerForMode(ctx);
        }
        applyInitialModeLightsAndGuide();
    }

    function stop() {
        state.active = false;
        if (document.body) document.body.classList.remove('exam-arena-active');
        clearArenaEntities();
        restoreCityScene();
        setGuide('');
    }

    function notifyLeftSignal() {
        if (state.active) state.leftSignalUsed = true;
    }

    function notifyRightSignal() {
        if (state.active) state.rightSignalUsed = true;
    }

    function notifyShoulderLook(side) {
        if (state.active && side === 'left' && state.phase === 'GREEN' && typeof car !== 'undefined' && car.position.z < 16.5) {
            state.leftShoulderLookDone = true;
        }
        if (state.active && side === 'right' && state.phase === 'GREEN' && typeof car !== 'undefined' && car.position.z < 20.0) {
            state.rightShoulderLookDone = true;
        }
    }

    function lerpAngleCapped(current, target, rate, maxStep) {
        let diff = target - current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const step = diff * Math.min(1, rate);
        if (Math.abs(step) > maxStep) return current + Math.sign(step) * maxStep;
        return current + step;
    }

    function update(dt, ctx) {
        if (!state.active || typeof car === 'undefined') return;

        const {
            speed, leftSignal, turnSignal = null, turnIntent, steerInput = 0,
            rightLaneChoice = false, leftLaneChoice = false,
            onCancelTurnSignal, onStopImmediate, reportViolation, showWarning
        } = ctx;
        if (turnSignal === 'left' || leftSignal || turnIntent === 'left') state.leftSignalUsed = true;
        if (turnSignal === 'right' || turnIntent === 'right') state.rightSignalUsed = true;

        if (state.shakeTimer > 0) {
            state.shakeTimer = Math.max(0, state.shakeTimer - dt);
            const amp = (state.shakeTimer / 0.45) * 0.28;
            state.shakeX = (Math.random() - 0.5) * 2 * amp;
            state.shakeY = (Math.random() - 0.5) * 2 * amp;
        } else {
            state.shakeX = 0;
            state.shakeY = 0;
        }

        // Yayalar çarpma sonrası baston sallama ve konuşma balonu güncellemesi (examFailed iken de devam eder)
        state.pedestrians.forEach((ped) => {
            if (!ped.hitReact) return;
            ped.hitTimer += dt;
            if (ped.hitTimer < 0.45) {
                ped.mesh.position.x += ped.pushX * 2.2 * dt;
                ped.mesh.position.z += ped.pushZ * 2.2 * dt;
                ped.mesh.rotation.x = -0.35 * Math.sin((ped.hitTimer / 0.45) * Math.PI);
            } else {
                ped.mesh.rotation.x = 0;
                ped.mesh.rotation.y = Math.atan2(car.position.x - ped.mesh.position.x, car.position.z - ped.mesh.position.z);
                if (ped.mesh.userData.rightArmPivot) {
                    ped.mesh.userData.rightArmPivot.rotation.x = -2.0 + Math.sin(ped.hitTimer * 18.0) * 0.55;
                }
                if (ped.bubble) {
                    const phaseIdx = Math.floor(ped.hitTimer / 0.35) % 2;
                    if (ped.bubblePhase !== phaseIdx) {
                        ped.bubblePhase = phaseIdx;
                        drawComicBubbleCanvas(ped.bubble.canvas, phaseIdx === 0 ? '!@#$%&?!' : '#?!@*%!');
                        ped.bubble.tex.needsUpdate = true;
                    }
                }
            }
        });

        if (state.examFailed) {
            if (typeof onStopImmediate === 'function') onStopImmediate();
            return;
        }

        state.timer += dt;
        if (state.graceTimer > 0) state.graceTimer = Math.max(0, state.graceTimer - dt);

        if (state.phase === 'RED' && state.timer >= 3.5) {
            state.phase = 'GREEN';
            if (state.lights.south) state.lights.south.setColor('GREEN');
            if (state.lights.north) state.lights.north.setColor('GREEN');
            state.pedLights.forEach((pl) => pl.setColor('GREEN'));
            if (state.mode === 'right_turn') {
                setGuide(
                    isCompactMobile()
                        ? _tr('exam.rt.step2Mob', '2/4: Bisikletliye ve yayalara yol ver!')
                        : _tr('exam.rt.step2Pc', '2/4: StVO § 9 Abs. 3: Sağdaki bisikletliye ve doğu geçidindeki yayalara yol ver!'),
                    '#22c55e'
                );
            } else {
                setGuide(
                    isCompactMobile()
                        ? '2/4: Yeşil yandı — Kavşak ortasına (X) ilerle.'
                        : '2/4: Yeşil yandı (oksuz)! Kavşak ortasındaki sarı çarpıya (Warteposition) ilerle ve dur.',
                    '#22c55e'
                );
            }
        }

        const nearWaitZone = Math.hypot(car.position.x - WAIT_X, car.position.z - WAIT_Z) < 6.5 ||
            (Math.abs(car.position.x) < 12 && Math.abs(car.position.z) < 12);

        let desiredYaw = car.rotation.y;

        // Dururken yerinde burun açısı (hız < 2 km/h iken A / Sol Ok ile burnu ~20° sola çevir, D / Sağ Ok ile düzelt)
        if (Math.abs(speed) < 0.56 && nearWaitZone && !state.turnAssistActive && !state.onWestArm) {
            if (steerInput > 0) {
                desiredYaw = Math.PI + 0.35; // ~20° sola
                state.steerAngle += (0.36 - state.steerAngle) * Math.min(1, 8 * dt);
            } else if (steerInput < 0) {
                desiredYaw = Math.PI;
                state.steerAngle += (0 - state.steerAngle) * Math.min(1, 8 * dt);
            }
        } else {
            const targetSteer = steerInput * 0.36;
            if (steerInput !== 0) {
                state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, 10 * dt);
            } else if (Math.abs(speed) > 0.35 && !state.turnAssistActive) {
                state.steerAngle += (0 - state.steerAngle) * Math.min(1, 6 * dt);
            }
        }

        // Dönüş sırasında hedef şerit seçimi (varsayılan iç sol gidiş şeridi z=-4.85, D/Sağ Ok ile dış sağ gidiş şeridi z=-8.35)
        if (rightLaneChoice) state.targetWestLaneZ = -8.35;
        else if (leftLaneChoice) state.targetWestLaneZ = -4.85;

        // Oyuncu hareketi ve yarı-otonom kübik Bezier dönüş yayı asistanı
        if (Math.abs(speed) > 0.02) {
            if (state.mode === 'right_turn' && !state.turnAssistActive && !state.onEastArm &&
                (state.rightSignalUsed || car.rotation.y < Math.PI - 0.10) &&
                car.position.z <= 14.5 && speed > 0.4) {
                state.turnAssistActive = true;
                state.turnAssistT = 0;
                state.turnFromX = car.position.x;
                state.turnFromZ = car.position.z;
                const startYaw = car.rotation.y;
                state.turnCtrlX = car.position.x + Math.sin(startYaw) * 4.5;
                state.turnCtrlZ = 8.25;
            } else if (state.mode === 'left_turn' && !state.turnAssistActive && !state.onWestArm && state.enteredWaitPos &&
                (state.leftSignalUsed || car.rotation.y > Math.PI + 0.10) &&
                car.position.z <= WAIT_Z + 1.5 && speed > 0.4) {
                state.turnAssistActive = true;
                state.turnAssistT = 0;
                state.turnFromX = car.position.x;
                state.turnFromZ = car.position.z;
                // P1 refüj burnunun önünden geniş ve temiz dönmek için daha kuzeye (z = -3.2 m) uzanır
                const startYaw = car.rotation.y;
                state.turnCtrlX = car.position.x + Math.sin(startYaw) * 4.5;
                state.turnCtrlZ = -3.2;
            }

            if (state.turnAssistActive && state.mode === 'right_turn') {
                const arcLen = 18.0;
                state.turnAssistT = Math.min(1, state.turnAssistT + (Math.max(0, speed) * dt) / arcLen);
                const t = state.turnAssistT;
                const it = 1 - t;
                const p0x = state.turnFromX, p0z = state.turnFromZ;
                const p1x = state.turnCtrlX, p1z = state.turnCtrlZ;
                const p2x = 14.0, p2z = 8.25;
                const p3x = 24.0, p3z = 8.25;
                const nx = it * it * it * p0x + 3 * it * it * t * p1x + 3 * it * t * t * p2x + t * t * t * p3x;
                const nz = it * it * it * p0z + 3 * it * it * t * p1z + 3 * it * t * t * p2z + t * t * t * p3z;
                const dx = 3 * it * it * (p1x - p0x) + 6 * it * t * (p2x - p1x) + 3 * t * t * (p3x - p2x);
                const dz = 3 * it * it * (p1z - p0z) + 6 * it * t * (p2z - p1z) + 3 * t * t * (p3z - p2z);
                const clamped = clampToArenaAsphalt(nx, nz);
                car.position.x = clamped.x;
                car.position.z = clamped.z;
                if (Math.hypot(dx, dz) > 0.01) desiredYaw = Math.atan2(dx, dz);
                if (t >= 1) {
                    state.turnAssistActive = false;
                    state.onEastArm = true;
                    desiredYaw = Math.PI / 2;
                    if (!state.signalAutoCanceled) {
                        state.signalAutoCanceled = true;
                        if (typeof onCancelTurnSignal === 'function') onCancelTurnSignal();
                    }
                }
            } else if (state.turnAssistActive) {
                const arcLen = 29.0;
                state.turnAssistT = Math.min(1, state.turnAssistT + (Math.max(0, speed) * dt) / arcLen);
                const t = state.turnAssistT;
                const it = 1 - t;
                const p0x = state.turnFromX, p0z = state.turnFromZ;
                const p1x = state.turnCtrlX, p1z = state.turnCtrlZ;
                const p2x = -14.0, p2z = state.targetWestLaneZ;
                const p3x = -26.0, p3z = state.targetWestLaneZ;

                const nx = it * it * it * p0x + 3 * it * it * t * p1x + 3 * it * t * t * p2x + t * t * t * p3x;
                const nz = it * it * it * p0z + 3 * it * it * t * p1z + 3 * it * t * t * p2z + t * t * t * p3z;
                const dx = 3 * it * it * (p1x - p0x) + 6 * it * t * (p2x - p1x) + 3 * t * t * (p3x - p2x);
                const dz = 3 * it * it * (p1z - p0z) + 6 * it * t * (p2z - p1z) + 3 * t * t * (p3z - p2z);
                const clamped = clampToArenaAsphalt(nx, nz);
                car.position.x = clamped.x;
                car.position.z = clamped.z;
                if (Math.hypot(dx, dz) > 0.01) {
                    desiredYaw = Math.atan2(dx, dz);
                }
                if (t >= 1) {
                    state.turnAssistActive = false;
                    state.onWestArm = true;
                    desiredYaw = -Math.PI / 2;
                    if (!state.signalAutoCanceled) {
                        state.signalAutoCanceled = true;
                        if (typeof onCancelTurnSignal === 'function') onCancelTurnSignal();
                    }
                }
            } else if (state.onWestArm) {
                const nx = car.position.x + Math.sin(car.rotation.y) * speed * dt;
                const nz = car.position.z + Math.cos(car.rotation.y) * speed * dt + (state.targetWestLaneZ - car.position.z) * Math.min(1, 4 * dt);
                const clamped = clampToArenaAsphalt(nx, nz);
                car.position.x = clamped.x;
                car.position.z = clamped.z;
                desiredYaw = -Math.PI / 2;
                if (car.position.x < -22.0 && !state.signalAutoCanceled) {
                    state.signalAutoCanceled = true;
                    if (typeof onCancelTurnSignal === 'function') onCancelTurnSignal();
                }
            } else {
                const absSpd = Math.abs(speed);
                if (steerInput !== 0) {
                    const steerGain = absSpd < 3.9
                        ? 0.85 * (0.45 + 0.55 * Math.min(1, absSpd / 2.5))
                        : 0.68;
                    desiredYaw = car.rotation.y + (speed >= 0 ? 1 : -1) * steerInput * steerGain * dt;
                }
                const nx = car.position.x + Math.sin(car.rotation.y) * speed * dt;
                const nz = car.position.z + Math.cos(car.rotation.y) * speed * dt;
                const clamped = clampToArenaAsphalt(nx, nz);
                car.position.x = clamped.x;
                car.position.z = clamped.z;
            }
        }

        // Tek noktadan yumuşak açı güncellemesi (lerpAngle + maksimum açısal hız sınırı)
        car.rotation.y = lerpAngleCapped(car.rotation.y, desiredYaw, 9.0 * dt, 2.4 * dt);

        // NPC araçları güncelle
        let allOncomingCleared = true;
        const blinkOn = Math.floor(state.timer * 3.0) % 2 === 0;
        state.npcs.forEach((npc) => {
            if (npc.mesh.userData) {
                if (npc.mesh.userData.rightBlinkers) {
                    const showR = npc.type === 'right' && !npc.doneTurn && blinkOn;
                    npc.mesh.userData.rightBlinkers.forEach((b) => { b.visible = showR; });
                }
                if (npc.mesh.userData.leftBlinkers) {
                    const showL = npc.type === 'left_east' && !npc.doneTurn && blinkOn;
                    npc.mesh.userData.leftBlinkers.forEach((b) => { b.visible = showL; });
                }
            }
            if (npc.type === 'parked_red' || npc.halted) return;
            if (state.phase === 'RED') {
                if (npc.arm === 'north') allOncomingCleared = false;
                return;
            }
            if (npc.type === 'rvl_westbound') {
                npc.mesh.position.x -= npc.speed * dt;
                if (npc.mesh.position.x < -14.0) npc.cleared = true;
                if (!npc.cleared) allOncomingCleared = false;
                return;
            }
            if (npc.type === 'south_straight') {
                npc.mesh.position.z -= npc.speed * dt;
                return;
            }
            if (npc.type === 'straight') {
                npc.mesh.position.z += npc.speed * dt;
                if (npc.mesh.position.z > 13.0) npc.cleared = true;
            } else if (npc.type === 'right') {
                if (!npc.turning && !npc.doneTurn) {
                    npc.mesh.position.z += npc.speed * dt;
                    if (npc.mesh.position.z >= -15.0) {
                        npc.turning = true;
                        npc.turnT = 0;
                    }
                } else if (npc.turning) {
                    npc.turnT = Math.min(1, npc.turnT + (npc.speed * dt) / 14.0);
                    const u = npc.turnT;
                    const iu = 1 - u;
                    const px = iu * iu * (-8.25) + 2 * iu * u * (-8.25) + u * u * (-17.5);
                    const pz = iu * iu * (-15.0) + 2 * iu * u * (-6.5) + u * u * (-6.5);
                    const dx = 2 * u * (-17.5 - (-8.25));
                    const dz = 2 * iu * (-6.5 - (-15.0));
                    npc.mesh.position.x = px;
                    npc.mesh.position.z = pz;
                    if (Math.hypot(dx, dz) > 0.01) npc.mesh.rotation.y = Math.atan2(dx, dz);
                    if (u >= 1) {
                        npc.turning = false;
                        npc.doneTurn = true;
                        npc.cleared = true;
                    }
                } else {
                    npc.mesh.position.x -= npc.speed * dt;
                    npc.cleared = true;
                }
            } else if (npc.type === 'left_east') {
                if (!npc.turning && !npc.doneTurn) {
                    npc.mesh.position.z += npc.speed * dt;
                    if (npc.mesh.position.z >= -6.0) {
                        npc.turning = true;
                        npc.turnT = 0;
                    }
                } else if (npc.turning) {
                    npc.turnT = Math.min(1, npc.turnT + (npc.speed * dt) / 20.0);
                    const u = npc.turnT;
                    const iu = 1 - u;
                    const px = iu * iu * (-1.25) + 2 * iu * u * (-1.25) + u * u * 17.5;
                    const pz = iu * iu * (-6.0) + 2 * iu * u * 4.75 + u * u * 4.75;
                    const dx = 2 * u * (17.5 - (-1.25));
                    const dz = 2 * iu * (4.75 - (-6.0));
                    npc.mesh.position.x = px;
                    npc.mesh.position.z = pz;
                    if (Math.hypot(dx, dz) > 0.01) npc.mesh.rotation.y = Math.atan2(dx, dz);
                    if (u >= 1) {
                        npc.turning = false;
                        npc.doneTurn = true;
                        npc.cleared = true;
                    }
                } else {
                    npc.mesh.position.x += npc.speed * dt;
                    npc.cleared = true;
                }
            }
            if (npc.arm === 'north' && !npc.cleared) allOncomingCleared = false;
        });

        let cyclistsCleared = true;
        state.cyclists.forEach((cyc) => {
            if (state.phase === 'RED') { cyclistsCleared = false; return; }
            if (!cyc.cleared) {
                cyc.mesh.position.z -= cyc.speed * dt;
                if (cyc.mesh.position.z < -12.0) cyc.cleared = true;
                else cyclistsCleared = false;
            }
        });

        let pedsCleared = true;
        state.pedestrians.forEach((ped) => {
            if (ped.hitReact) {
                pedsCleared = false;
                return;
            }
            if (state.phase === 'RED') {
                pedsCleared = false;
                return;
            }
            if (!ped.cleared) {
                ped.mesh.position.z += ped.dir * ped.speed * dt;
                ped.phase += dt * 7.0;
                const swing = Math.sin(ped.phase) * 0.45;
                if (ped.mesh.userData.leftLeg) ped.mesh.userData.leftLeg.rotation.x = swing;
                if (ped.mesh.userData.rightLeg) ped.mesh.userData.rightLeg.rotation.x = -swing;
                if ((ped.dir > 0 && ped.mesh.position.z > 11.0) || (ped.dir < 0 && ped.mesh.position.z < -11.0)) {
                    ped.cleared = true;
                    if (ped.mesh.userData.leftLeg) ped.mesh.userData.leftLeg.rotation.x = 0;
                    if (ped.mesh.userData.rightLeg) ped.mesh.userData.rightLeg.rotation.x = 0;
                } else {
                    pedsCleared = false;
                }
            }
        });

        // Fiziksel NPC Araç Çarpışma Kontrolü (1.0 sn başlangıç koruma süresi sonrası)
        if (state.graceTimer <= 0) {
            for (let i = 0; i < state.npcs.length; i++) {
                const npc = state.npcs[i];
                const hit = checkNpcCarCollision(car, npc);
                if (hit) {
                    state.examFailed = true;
                    state.shakeTimer = 0.45;
                    npc.halted = true;
                    npc.speed = 0;
                    car.position.x += hit.nx * 0.65;
                    car.position.z += hit.nz * 0.65;
                    if (typeof onStopImmediate === 'function') onStopImmediate();
                    const msg = '❌ Kaza! Bekleme noktasını (X) aştınız veya karşı araca yol vermediniz — Sınav Başarısız! (R ile yeniden başlat)';
                    setGuide(msg, '#ef4444');
                    if (showWarning) showWarning(msg);
                    if (reportViolation) reportViolation('critical', 'COLLISION', msg);
                    return;
                }
            }

            // Fiziksel Yaya Çarpışma Kontrolü (mesafe < 1.98 m)
            for (let i = 0; i < state.pedestrians.length; i++) {
                const ped = state.pedestrians[i];
                const distP = Math.hypot(car.position.x - ped.mesh.position.x, car.position.z - ped.mesh.position.z);
                if (distP < 1.98) {
                    state.examFailed = true;
                    state.shakeTimer = 0.35;
                    if (typeof onStopImmediate === 'function') onStopImmediate();
                    ped.hitReact = true;
                    ped.hitTimer = 0;
                    const d = distP || 1;
                    ped.pushX = (ped.mesh.position.x - car.position.x) / d;
                    ped.pushZ = (ped.mesh.position.z - car.position.z) / d;
                    ped.bubble = attachComicSpeechBubble(ped.mesh);
                    ped.bubblePhase = 0;
                    const msg = '❌ Yayaya çarptınız (StVO § 9 Abs. 3) — Sınav Başarısız! (R ile yeniden başlat)';
                    setGuide(msg, '#ef4444');
                    if (showWarning) showWarning(msg);
                    if (reportViolation) reportViolation('critical', 'PEDESTRIAN_COLLISION', msg);
                    return;
                }
            }
        }

        if (state.completed) return;

        if (state.phase === 'RED' && !state.redViolationReported && car.position.z <= 15.8) {
            state.redViolationReported = true;
            state.examFailed = true;
            if (typeof onStopImmediate === 'function') onStopImmediate();
            const msg = '❌ Kırmızı ışık ihlali (Rotlichtverstoß)! Dur çizgisinde beklemediniz — Sınav Başarısız! (R ile yeniden başlat)';
            setGuide(msg, '#ef4444');
            if (showWarning) showWarning(msg);
            if (reportViolation) reportViolation('critical', 'RED_LIGHT', msg);
            return;
        }

        if (state.mode === 'right_turn') {
            if (state.turnAssistActive && !state.turnSpeedWarned && speed * 3.6 > 22) {
                state.turnSpeedWarned = true;
                const spdMsg = _tr('exam.rt.tooFast', '⚠️ Dönüş hızı yüksek! Sağa dönüşte yavaşlayın (max 22 km/h).');
                if (showWarning) showWarning(spdMsg);
                if (reportViolation) reportViolation('minor', 'TURN_SPEED', spdMsg);
            }
            if (state.phase === 'GREEN') {
                if (!cyclistsCleared || !pedsCleared) {
                    setGuide(
                        isCompactMobile()
                            ? _tr('exam.rt.step2Mob', '2/4: Bisikletliye ve yayalara yol ver!')
                            : _tr('exam.rt.step2Pc', '2/4: StVO § 9 Abs. 3: Sağdaki bisikletliye ve doğu geçidindeki yayalara yol ver!'),
                        '#f59e0b'
                    );
                } else {
                    setGuide(
                        isCompactMobile()
                            ? _tr('exam.rt.step3Mob', '3/4: Yol boş — Sağ omuz bakışı yap ve sağa dön.')
                            : _tr('exam.rt.step3Pc', '3/4: Yol boşaldı — Sağ omuz bakışı yap (X) ve sağa dönüşü tamamla.'),
                        '#22c55e'
                    );
                }
            }
            if (!cyclistsCleared && !state.yieldViolationReported && car.position.x > 10.2 && car.position.z < 16.0) {
                state.yieldViolationReported = true;
                state.examFailed = true;
                if (typeof onStopImmediate === 'function') onStopImmediate();
                const msg = _tr('exam.rt.noCyclistYield', '❌ Sağdaki bisikletliye yol verilmedi (StVO § 9 Abs. 3) — Sınav Başarısız! (R ile yeniden başlat)');
                setGuide(msg, '#ef4444');
                if (showWarning) showWarning(msg);
                if (reportViolation) reportViolation('critical', 'CYCLIST_NO_YIELD', msg);
                return;
            }
            if (!pedsCleared && !state.pedViolationReported && car.position.x > 11.2 && car.position.x < 16.5 && Math.abs(car.position.z) < 9.5) {
                state.pedViolationReported = true;
                state.examFailed = true;
                if (typeof onStopImmediate === 'function') onStopImmediate();
                const msg = _tr('exam.rt.noPedYield', '❌ Yayaya yol verilmedi (StVO § 9 Abs. 3) — Sınav Başarısız! (R ile yeniden başlat)');
                setGuide(msg, '#ef4444');
                if (showWarning) showWarning(msg);
                if (reportViolation) reportViolation('critical', 'PEDESTRIAN_NO_YIELD', msg);
                return;
            }
            if (car.position.x >= 17.5 && Math.abs(car.position.z) < 11.0) {
                if (!state.rightShoulderLookDone) {
                    state.examFailed = true;
                    if (typeof onStopImmediate === 'function') onStopImmediate();
                    const msg = _tr('exam.rt.noShoulder', '❌ Sağ omuz bakışı (Schulterblick rechts — X) yapılmadı (StVO § 9 Abs. 1) — Sınav Başarısız! (R ile yeniden başlat)');
                    setGuide(msg, '#ef4444');
                    if (showWarning) showWarning(msg);
                    if (reportViolation) reportViolation('critical', 'MISSING_SHOULDER_CHECK', msg);
                    return;
                }
                if (!state.rightSignalUsed && !state.missingSignalReported) {
                    state.missingSignalReported = true;
                    const sigMsg = _tr('exam.rt.noSignal', '⚠️ Sağa dönüş sinyali (E) verilmedi!');
                    if (showWarning) showWarning(sigMsg);
                    if (reportViolation) reportViolation('minor', 'MISSING_SIGNAL', sigMsg);
                }
                if (!state.redViolationReported && !state.yieldViolationReported && !state.pedViolationReported && cyclistsCleared && pedsCleared) {
                    state.completed = true;
                    const okMsg = _tr('exam.rt.success', '✅ Tebrikler! StVO § 9 Abs. 1 & 3 sağa dönüş manevrası hatasız tamamlandı.');
                    setGuide(okMsg, '#22c55e');
                    if (showWarning) showWarning(okMsg);
                }
            }
            return;
        }

        if (state.mode === 'rvl') {
            if (!allOncomingCleared && !state.yieldViolationReported && car.position.z < 12.0 && car.position.z > -10.0) {
                state.yieldViolationReported = true;
                state.examFailed = true;
                if (typeof onStopImmediate === 'function') onStopImmediate();
                const msg = _tr('exam.rvl.noYield', '❌ Rechts vor Links ihlali! Sağdan gelen araca yol vermediniz — Sınav Başarısız! (R ile yeniden başlat)');
                setGuide(msg, '#ef4444');
                if (showWarning) showWarning(msg);
                if (reportViolation) reportViolation('critical', 'RVL_NO_YIELD', msg);
                return;
            }
            if (allOncomingCleared && car.position.z <= -16.0) {
                state.completed = true;
                const okMsg = _tr('exam.rvl.success', '✅ Tebrikler! Rechts vor Links önceliği hatasız uygulandı.');
                setGuide(okMsg, '#22c55e');
                if (showWarning) showWarning(okMsg);
            } else if (allOncomingCleared) {
                setGuide(_tr('exam.rvl.cleared', '✅ Sağdan gelen araç geçti — kavşağı güvenle geçin.'), '#22c55e');
            }
            return;
        }

        if (state.phase === 'GREEN' && Math.hypot(car.position.x - WAIT_X, car.position.z - WAIT_Z) < 4.2) {
            state.enteredWaitPos = true;
        }

        if (state.phase === 'GREEN' && !allOncomingCleared && state.enteredWaitPos) {
            setGuide(
                isCompactMobile()
                    ? '3/4: Karşı araçları ve yayaları bekle.'
                    : '3/4: StVO § 9 Abs. 3: Karşıdan gelen düz ve sağa dönen araçlara yol ver!',
                '#f59e0b'
            );
        } else if (state.phase === 'GREEN' && allOncomingCleared && !pedsCleared) {
            setGuide(
                isCompactMobile()
                    ? '3/4: Karşı araçları ve yayaları bekle.'
                    : '⚠️ StVO § 9 Abs. 3: Sol taraftaki yaya geçidinden geçen yayalara yol ver!',
                '#f59e0b'
            );
        } else if (state.phase === 'GREEN' && allOncomingCleared && pedsCleared) {
            setGuide(
                isCompactMobile()
                    ? '4/4: Yol boş — Sol omuz bakışı yap ve sola dön.'
                    : '4/4: Yol boşaldı — Sol omuz bakışı yap (Z) ve sola dönüşü tamamla.',
                '#22c55e'
            );
        }

        if (!allOncomingCleared && !state.yieldViolationReported && car.position.x < -1.5 && car.position.z < 6.0) {
            state.yieldViolationReported = true;
            setGuide('❌ Vorfahrt missachtet (StVO § 9 Abs. 3) — Karşıdan gelen araca yol vermediniz!', '#ef4444');
            if (showWarning) showWarning('❌ Vorfahrt missachtet (StVO § 9 Abs. 3) — Karşıdan gelen araca yol vermediniz!');
            if (reportViolation) reportViolation('critical', 'LEFT_TURN_NO_YIELD', 'StVO § 9 Abs. 3: Karşıdan gelen araca yol verilmedi!');
            return;
        }

        if (!pedsCleared && !state.pedViolationReported && car.position.x < -10.5 && car.position.x > -16.5 && Math.abs(car.position.z) < 9.5) {
            state.pedViolationReported = true;
            setGuide('❌ Yayaya yol verilmedi (StVO § 9 Abs. 3)!', '#ef4444');
            if (showWarning) showWarning('❌ Yayaya yol verilmedi (StVO § 9 Abs. 3)!');
            if (reportViolation) reportViolation('critical', 'PEDESTRIAN_NO_YIELD', 'StVO § 9 Abs. 3: Sol koldaki yaya geçidinde yayaya yol verilmedi!');
            return;
        }

        if (car.position.x <= -17.5 && Math.abs(car.position.z) < 10.5) {
            if (!state.leftShoulderLookDone) {
                state.examFailed = true;
                if (typeof onStopImmediate === 'function') onStopImmediate();
                const msg = '❌ Sol omuz bakışı (Schulterblick links — Z) yapılmadı (StVO § 9 Abs. 1) — Sınav Başarısız! (R ile yeniden başlat)';
                setGuide(msg, '#ef4444');
                if (showWarning) showWarning(msg);
                if (reportViolation) reportViolation('critical', 'MISSING_SHOULDER_CHECK', msg);
                return;
            }
            if (!state.leftSignalUsed && !state.missingSignalReported) {
                state.missingSignalReported = true;
                if (showWarning) showWarning('⚠️ Sola dönüş sinyali (Q) verilmedi!');
            }
            if (!state.redViolationReported && !state.yieldViolationReported && !state.pedViolationReported && allOncomingCleared && pedsCleared) {
                state.completed = true;
                const okMsg = '✅ Tebrikler! StVO § 9 Abs. 1 & 3 sola dönüş manevrası hatasız tamamlandı.';
                setGuide(okMsg, '#22c55e');
                if (showWarning) showWarning(okMsg);
            }
        }
    }

    return {
        get active() { return state.active; },
        get examFailed() { return state.examFailed; },
        get isExitedWest() { return state.onWestArm || state.onEastArm || (typeof car !== 'undefined' && (car.position.x < -16.0 || car.position.x > 16.0)); },
        get shakeX() { return state.shakeX; },
        get shakeY() { return state.shakeY; },
        start,
        reset,
        stop,
        update,
        notifyLeftSignal,
        notifyRightSignal,
        notifyShoulderLook
    };
})();
