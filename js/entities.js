// --- CANLI VARLIKLAR & 3D MODELLER (MARTILAR, KEDİLER, YAYALAR, OTOBÜSLER, ARAÇLAR) ---

// Martılar
const birds = [];
const birdMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
const wingGeo = new THREE.BufferGeometry();
wingGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1.1, 0.15, -0.35, 0.35, 0, 0.45]), 3));

function initBirds() {
    for (let i = 0; i < 28; i++) {
        const bird = new THREE.Group();
        const lw = new THREE.Mesh(wingGeo, birdMat);
        const rw = new THREE.Mesh(wingGeo, birdMat); rw.scale.x = -1;
        bird.add(lw, rw);
        bird.scale.setScalar(1.35);
        scene.add(bird);
        const ang = (i / 28) * Math.PI * 2;
        const dist = 25 + (i * 19) % 110;
        birds.push({
            group: bird, leftWing: lw, rightWing: rw,
            centerX: Math.cos(ang) * dist, centerZ: Math.sin(ang) * dist,
            radius: 26 + (i * 13) % 52, height: 14 + (i * 5) % 18,
            speed: 0.24 + (i % 5) * 0.06, phase: i * 1.15
        });
    }
}

// Kediler
const roadsideCats = [];
const crossingCats = [];
const catPupilMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
const catNoseMat = new THREE.MeshBasicMaterial({ color: 0xec4899 });

function createTabbyTexture(baseHex, stripeHex) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = stripeHex;
    for (let y = 4; y < 64; y += 11) ctx.fillRect(0, y, 64, 4);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshLambertMaterial({ map: tex });
}

const catVariants = [
    { fur: new THREE.MeshLambertMaterial({ color: 0x16161a }), belly: new THREE.MeshLambertMaterial({ color: 0x202026 }), eye: 0x4ade80 },
    { fur: createTabbyTexture('#6b5344', '#261b14'), belly: new THREE.MeshLambertMaterial({ color: 0x8d725d }), eye: 0xfacc15 },
    { fur: createTabbyTexture('#d96b11', '#8a3706'), belly: new THREE.MeshLambertMaterial({ color: 0xf59e0b }), eye: 0xfef08a },
    { fur: createTabbyTexture('#18181b', '#09090b'), belly: new THREE.MeshLambertMaterial({ color: 0xd4d4d8 }), eye: 0xfde047 },
    { fur: createTabbyTexture('#3f4654', '#1e2430'), belly: new THREE.MeshLambertMaterial({ color: 0x525b6c }), eye: 0x86efac }
];

function buildCatMesh(idx = 0, isWalking = false) {
    const v = catVariants[idx % catVariants.length];
    const eyeMat = new THREE.MeshBasicMaterial({ color: v.eye });
    const cat = new THREE.Group();
    cat.scale.setScalar(1.3);

    let leftLeg = null, rightLeg = null;
    if (isWalking) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.56), v.fur);
        body.position.set(0, 0.28, 0); cat.add(body);
        const legGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.24, 6);
        leftLeg = new THREE.Group();
        const fl = new THREE.Mesh(legGeo, v.fur); fl.position.set(-0.09, 0.12, 0.19);
        const br = new THREE.Mesh(legGeo, v.fur); br.position.set(0.09, 0.12, -0.19);
        leftLeg.add(fl, br);
        rightLeg = new THREE.Group();
        const fr = new THREE.Mesh(legGeo, v.fur); fr.position.set(0.09, 0.12, 0.19);
        const bl = new THREE.Mesh(legGeo, v.fur); bl.position.set(-0.09, 0.12, -0.19);
        rightLeg.add(fr, bl);
        cat.add(leftLeg, rightLeg);
    } else {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.48, 8), v.fur);
        body.position.y = 0.24; cat.add(body);
        const chest = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), v.belly);
        chest.position.set(0, 0.21, 0.14); cat.add(chest);
        const pawGeo = new THREE.SphereGeometry(0.065, 6, 6);
        const pawL = new THREE.Mesh(pawGeo, v.belly); pawL.position.set(-0.09, 0.06, 0.2);
        const pawR = new THREE.Mesh(pawGeo, v.belly); pawR.position.set(0.09, 0.06, 0.2);
        cat.add(pawL, pawR);
    }

    const headGrp = new THREE.Group();
    headGrp.position.set(0, isWalking ? 0.44 : 0.56, isWalking ? 0.30 : 0.05);
    headGrp.add(new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), v.fur));
    const earGeo = new THREE.ConeGeometry(0.07, 0.17, 4);
    const earL = new THREE.Mesh(earGeo, v.fur); earL.position.set(-0.11, 0.18, 0); earL.rotation.z = 0.22;
    const earR = new THREE.Mesh(earGeo, v.fur); earR.position.set(0.11, 0.18, 0); earR.rotation.z = -0.22;
    const eyeGeo = new THREE.SphereGeometry(0.044, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.075, 0.03, 0.16);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat); eyeR.position.set(0.075, 0.03, 0.16);
    const pupGeo = new THREE.SphereGeometry(0.023, 5, 5);
    const pupL = new THREE.Mesh(pupGeo, catPupilMat); pupL.position.set(-0.075, 0.03, 0.195);
    const pupR = new THREE.Mesh(pupGeo, catPupilMat); pupR.position.set(0.075, 0.03, 0.195);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 5, 5), catNoseMat); nose.position.set(0, -0.02, 0.19);
    headGrp.add(earL, earR, eyeL, eyeR, pupL, pupR, nose);
    cat.add(headGrp);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, isWalking ? 0.34 : 0.14, isWalking ? -0.28 : -0.2);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.45, 5), v.fur);
    tail.position.set(0, 0.2, -0.08); tail.rotation.x = -0.45;
    tailPivot.add(tail); cat.add(tailPivot);
    return { group: cat, headGrp, tailPivot, leftLeg, rightLeg };
}

function placeSittingCat(x, y, z, initialYaw, idx = 0) {
    const obj = buildCatMesh(idx, false);
    obj.group.position.set(x, y, z); obj.group.rotation.y = initialYaw;
    scene.add(obj.group);
    roadsideCats.push({ ...obj, x, z, baseYaw: initialYaw, phase: idx * 1.7 });
}

const binBodyMat = new THREE.MeshLambertMaterial({ color: 0x1e3a2f });
const binLidMat = new THREE.MeshLambertMaterial({ color: 0xea580c });
function placeTrashBinWithCat(x, z, yaw, idx = 0) {
    const bin = new THREE.Group(); bin.position.set(x, 0, z);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.92, 8), binBodyMat); can.position.y = 0.46;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.12, 8), binLidMat); lid.position.y = 0.95;
    bin.add(can, lid); scene.add(bin);
    placeSittingCat(x, 1.01, z, yaw, idx);
}

function spawnCrossingCat(mx, mz, roadAngle, roadWidth, idx = 0) {
    const acrossX = -Math.cos(roadAngle), acrossZ = Math.sin(roadAngle);
    const halfSpan = Math.max(3.8, roadWidth * 0.5 + 1.8);
    const startX = mx - acrossX * halfSpan, startZ = mz - acrossZ * halfSpan;
    const endX = mx + acrossX * halfSpan, endZ = mz + acrossZ * halfSpan;
    if (isInsideAnyBuilding(startX, startZ, 1.0) || isInsideAnyBuilding(endX, endZ, 1.0)) return;

    const obj = buildCatMesh(idx, true);
    obj.group.position.set(startX, 0.08, startZ); scene.add(obj.group);
    crossingCats.push({
        ...obj, mx, mz, startX, startZ, endX, endZ,
        t: (idx * 0.29) % 1, dir: 1, waitTimer: 0,
        speed: 0.22 + (idx % 3) * 0.04, activeOnRoad: false, phase: idx * 2.1
    });
}

// Kilise Kulesi & Baustelle
const towerWallMat = new THREE.MeshLambertMaterial({ color: 0x8d4638 });
const spireMat = new THREE.MeshLambertMaterial({ color: 0x2c4c47 });
function addChurchTower(x, z, baseHeight) {
    const grp = new THREE.Group(); grp.position.set(x, baseHeight, z);
    const tm = new THREE.Mesh(new THREE.BoxGeometry(5.5, 14, 5.5), towerWallMat); tm.position.y = 7;
    const sm = new THREE.Mesh(new THREE.ConeGeometry(4.3, 11, 4), spireMat); sm.position.y = 19.5; sm.rotation.y = Math.PI / 4;
    grp.add(tm, sm);
    if (typeof getMapSceneGroup === 'function') getMapSceneGroup().add(grp);
    else scene.add(grp);
}

const dirtMat = new THREE.MeshLambertMaterial({ color: 0x6e472b });
const barrierRedMat = new THREE.MeshLambertMaterial({ color: 0xd91e18 });
const barrierWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf5f5f5 });
const coneOrangeMat = new THREE.MeshLambertMaterial({ color: 0xff6b00 });
function createPhysicalBaustelleProp(x, z, roadAngle) {
    const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = roadAngle;
    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 0), dirtMat);
    mound.scale.set(1.4, 0.45, 1.1); mound.position.set(0, 0.25, 0); grp.add(mound);
    const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.1, 6);
    const pL = new THREE.Mesh(postGeo, signPoleMat); pL.position.set(-1.3, 0.55, 0.9);
    const pR = new THREE.Mesh(postGeo, signPoleMat); pR.position.set(1.3, 0.55, 0.9);
    const rRed = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 0.08), barrierRedMat); rRed.position.set(0, 0.85, 0.9);
    const rWht = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.08), barrierWhiteMat); rWht.position.set(0, 0.62, 0.9);
    const coneGeo = new THREE.ConeGeometry(0.24, 0.65, 6);
    const c1 = new THREE.Mesh(coneGeo, coneOrangeMat); c1.position.set(-1.5, 0.32, -0.8);
    const c2 = new THREE.Mesh(coneGeo, coneOrangeMat); c2.position.set(1.5, 0.32, -0.8);
    grp.add(pL, pR, rRed, rWht, c1, c2); scene.add(grp);
}

// Otobüs Durakları & Otobüsler
const busStops = [];
let loadedBusTemplate = null;
const shelterFrameMat = new THREE.MeshLambertMaterial({ color: 0x263238 });
const shelterGlassMat = new THREE.MeshLambertMaterial({ color: 0x90caf9, transparent: true, opacity: 0.45 });
const busBodyWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
const busHvvRedMat = new THREE.MeshLambertMaterial({ color: 0xe53935 });
const busWindowMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
const busWheelMat = new THREE.MeshLambertMaterial({ color: 0x18181b });

function createProceduralHvvBus() {
    const bus = new THREE.Group();
    const lb = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.15, 10.8), busHvvRedMat); lb.position.y = 1.05;
    const ub = new THREE.Mesh(new THREE.BoxGeometry(2.52, 1.65, 10.75), busBodyWhiteMat); ub.position.y = 2.45;
    const sw = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.95, 9.4), busWindowMat); sw.position.y = 2.38;
    const fw = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.25, 0.1), busWindowMat); fw.position.set(0, 2.25, 5.38);
    const ds = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.28, 0.08), new THREE.MeshBasicMaterial({ color: 0xffb300 })); ds.position.set(0, 3.02, 5.4);
    const wg = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 10); wg.rotateZ(Math.PI / 2);
    [[-1.22, 0.48, 3.2], [1.22, 0.48, 3.2], [-1.22, 0.48, -3.1], [1.22, 0.48, -3.1]].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wg, busWheelMat); w.position.set(wx, wy, wz); bus.add(w);
    });
    bus.add(lb, ub, sw, fw, ds);
    return bus;
}

function attachBusToStop(stopEntry) {
    if (!stopEntry.hasBus) return;
    if (stopEntry.busGroup) scene.remove(stopEntry.busGroup);
    const busHolder = new THREE.Group();
    const busVisual = loadedBusTemplate ? loadedBusTemplate.clone(true) : createProceduralHvvBus();
    busHolder.add(busVisual);

    const bBox = new THREE.Box3().setFromObject(busVisual);
    const bSize = bBox.getSize(new THREE.Vector3());
    const leftX = bBox.max.x - 0.36;
    const rightX = bBox.min.x + 0.36;
    const by = bBox.min.y + Math.max(0.45, bSize.y * 0.28);
    const bzFront = bBox.max.z - 0.06;
    const bzRear = bBox.min.z + 0.06;

    const leftBlinkers = [], rightBlinkers = [];
    const blinkGeo = new THREE.SphereGeometry(0.11, 8, 8);
    [[leftX, by, bzFront], [leftX, by, bzRear]].forEach(([px, py, pz]) => {
        const m = new THREE.MeshBasicMaterial({ color: 0x331800 });
        const b = new THREE.Mesh(blinkGeo, m); b.position.set(px, py, pz);
        busHolder.add(b); leftBlinkers.push(m);
    });
    [[rightX, by, bzFront], [rightX, by, bzRear]].forEach(([px, py, pz]) => {
        const m = new THREE.MeshBasicMaterial({ color: 0x331800 });
        const b = new THREE.Mesh(blinkGeo, m); b.position.set(px, py, pz);
        busHolder.add(b); rightBlinkers.push(m);
    });

    busHolder.position.set(stopEntry.busX, (stopEntry.y || 0) + 0.08, stopEntry.busZ);
    busHolder.rotation.y = stopEntry.heading;
    scene.add(busHolder);
    stopEntry.busGroup = busHolder;
    stopEntry.leftBlinkers = leftBlinkers;
    stopEntry.rightBlinkers = rightBlinkers;
}

function isNearJunctionOrSideRoad(x, z, minDist = 18) {
    if (typeof roadGraph === 'undefined' || !roadGraph || roadGraph.size === 0) return false;
    const sideTypes = new Set(['service', 'residential', 'living_street', 'unclassified']);
    let blocked = false;
    roadGraph.forEach(n => {
        if (blocked) return;
        const d = Math.hypot(n.x - x, n.z - z);
        if (d >= minDist) return;
        const nbs = n.neighbors || [];
        const inc = n.incoming || [];
        const isJunction = (nbs.length + inc.length) >= 3;
        const hasSideRoad = nbs.some(e => sideTypes.has(e.highway)) || inc.some(e => sideTypes.has(e.highway));
        if (isJunction || hasSideRoad) blocked = true;
    });
    return blocked;
}

function createBusStopAt(x, z, heading, roadHalfW, hasBus = false, busMode = 'normal', baseY = 0) {
    for (let i = 0; i < busStops.length; i++) {
        if (Math.hypot(busStops[i].x - x, busStops[i].z - z) < 28) return;
    }
    if (isNearJunctionOrSideRoad(x, z, 16)) {
        return;
    }
    if (hasBus && isNearJunctionOrSideRoad(x, z, 20)) {
        hasBus = false;
    }
    const rightX = -Math.cos(heading), rightZ = Math.sin(heading);
    const curbX = x + rightX * (roadHalfW + 1.9), curbZ = z + rightZ * (roadHalfW + 1.9);

    const shelter = new THREE.Group();
    shelter.position.set(curbX, baseY, curbZ); shelter.rotation.y = heading;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 4.4), shelterFrameMat); roof.position.set(0.4, 2.55, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 4.2), shelterGlassMat); back.position.set(1.1, 1.25, 0);
    const pA = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 0.1), shelterFrameMat); pA.position.set(1.1, 1.25, -2.0);
    const pB = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 0.1), shelterFrameMat); pB.position.set(1.1, 1.25, 2.0);
    shelter.add(roof, back, pA, pB); scene.add(shelter);

    const signAzimut = ((180 - (heading * 180) / Math.PI) % 360 + 360) % 360;
    const fwdX = Math.sin(heading), fwdZ = Math.cos(heading);
    const hSign = addSign3DToScene(curbX - fwdX * 2.6, curbZ - fwdZ * 2.6, 'haltestelle', '', signAzimut);
    if (hSign) hSign.position.y = baseY;

    const p1 = createPedestrianMesh('adult');
    p1.group.position.set(curbX + rightX * 0.35 + fwdX * 0.7, baseY + 0.05, curbZ + rightZ * 0.35 + fwdZ * 0.7);
    p1.group.rotation.y = heading - Math.PI / 2; scene.add(p1.group);

    const baseBusX = x + rightX * Math.max(1.1, roadHalfW - 1.35);
    const baseBusZ = z + rightZ * Math.max(1.1, roadHalfW - 1.35);
    const stopEntry = {
        x, z, y: baseY, baseBusX, baseBusZ, busX: baseBusX, busZ: baseBusZ,
        heading, hasBus, busMode, departState: 'waiting', departProgress: 0,
        leftBlinkers: [], rightBlinkers: [], busGroup: null
    };
    busStops.push(stopEntry);
    if (hasBus) attachBusToStop(stopEntry);
}

// Yayalar & Yaya Geçitleri (Zebrastreifen)
const pedestrians = [];
const placedZebraKeys = new Set();
const zebraLocations = [];
const skinMat = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
const pantsDarkMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
const caneMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
const pedCoatMats = {
    adult: new THREE.MeshLambertMaterial({ color: 0x2563eb }),
    child: new THREE.MeshLambertMaterial({ color: 0xf97316 }),
    elderly: new THREE.MeshLambertMaterial({ color: 0x4b5563 })
};

function createPedestrianMesh(kind = 'adult') {
    const grp = new THREE.Group();
    grp.scale.setScalar(kind === 'child' ? 0.68 : (kind === 'elderly' ? 0.94 : 1.0));
    const legGeo = new THREE.BoxGeometry(0.16, 0.72, 0.16);
    const leftLeg = new THREE.Mesh(legGeo, pantsDarkMat); leftLeg.position.set(-0.11, 0.36, 0);
    const rightLeg = new THREE.Mesh(legGeo, pantsDarkMat); rightLeg.position.set(0.11, 0.36, 0);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.65, 0.24), pedCoatMats[kind] || pedCoatMats.adult); torso.position.y = 1.04;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), skinMat); head.position.y = 1.54;
    grp.add(leftLeg, rightLeg, torso, head);
    if (kind === 'elderly') {
        const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 5), caneMat);
        cane.position.set(0.28, 0.46, 0.14); cane.rotation.x = 0.12; grp.add(cane);
    }
    return { group: grp, leftLeg, rightLeg };
}

function spawnPedestrianForZebra(zx, zz, roadAngle, roadWidth, idx = 0) {
    const kind = ['elderly', 'child', 'adult'][idx % 3];
    const meshObj = createPedestrianMesh(kind);
    const acrossX = -Math.cos(roadAngle), acrossZ = Math.sin(roadAngle);
    const halfSpan = Math.max(3.6, roadWidth * 0.5 + 1.6);
    const startX = zx - acrossX * halfSpan, startZ = zz - acrossZ * halfSpan;
    const endX = zx + acrossX * halfSpan, endZ = zz + acrossZ * halfSpan;
    meshObj.group.position.set(startX, 0.08, startZ); scene.add(meshObj.group);
    pedestrians.push({
        ...meshObj, zx, zz, startX, startZ, endX, endZ,
        t: (idx * 0.37) % 1, dir: 1,
        speed: kind === 'elderly' ? 0.095 : (kind === 'child' ? 0.17 : 0.135),
        kind, activeOnRoad: false
    });
}

function createZebraCrossing(x, z, angleRad, roadWidth) {
    const key = `${Math.round(x * 2)}_${Math.round(z * 2)}`;
    if (placedZebraKeys.has(key)) return;
    placedZebraKeys.add(key);
    zebraLocations.push({ x, z });

    const grp = new THREE.Group(); grp.position.set(x, 0.15, z); grp.rotation.y = angleRad;
    const span = Math.max(4.8, Math.min(12.5, roadWidth - 0.5));
    const count = Math.max(5, Math.floor(span / 1.05));
    const spacing = span / count;
    const sg = new THREE.PlaneGeometry(0.56, 4.0); sg.rotateX(-Math.PI / 2);
    for (let i = 0; i < count; i++) {
        const s = new THREE.Mesh(sg, zebraStripeMat);
        s.position.set(-span / 2 + spacing * (i + 0.5), 0, 0);
        grp.add(s);
    }
    scene.add(grp);
    spawnPedestrianForZebra(x, z, angleRad, roadWidth, zebraLocations.length - 1);
}

// Araç & Otobüs GLTF Yükleyici
const gltfLoader = new THREE.GLTFLoader();

let _contactShadowMat = null;
function createContactShadowMesh(w = 2.4, l = 4.8) {
    if (!_contactShadowMat) {
        const c = document.createElement('canvas'); c.width = 128; c.height = 128;
        const ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
        g.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
        g.addColorStop(0.55, 'rgba(0, 0, 0, 0.26)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
        _contactShadowMat = new THREE.MeshBasicMaterial({
            map: new THREE.CanvasTexture(c),
            transparent: true,
            depthWrite: false
        });
    }
    const geo = new THREE.PlaneGeometry(w, l);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, _contactShadowMat);
    mesh.position.y = 0.045;
    return mesh;
}

const carLeftBlinkers = [];
const carRightBlinkers = [];

const chevronTextureCache = { left: null, right: null };

function getSequentialChevronTextures(dir) {
    if (chevronTextureCache[dir]) return chevronTextureCache[dir];
    const frames = [];
    for (let phase = 0; phase < 4; phase++) {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.clearRect(0, 0, 256, 128);
            ctx.save();
            if (dir === 'left') {
                ctx.translate(256, 0);
                ctx.scale(-1, 1);
            }
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            const centers = [68, 128, 188];
            const litCount = phase === 3 ? 0 : phase + 1;
            for (let i = 0; i < 3; i++) {
                const cx = centers[i];
                const isLit = i < litCount;
                const drawChevron = () => {
                    ctx.beginPath();
                    ctx.moveTo(cx - 20, 26);
                    ctx.lineTo(cx + 16, 64);
                    ctx.lineTo(cx - 20, 102);
                };

                if (isLit) {
                    ctx.shadowColor = 'rgba(255, 149, 0, 0.85)';
                    ctx.shadowBlur = 14;
                    ctx.lineWidth = 15;
                    ctx.strokeStyle = '#FF9500';
                    drawChevron();
                    ctx.stroke();

                    ctx.shadowBlur = 0;
                    ctx.lineWidth = 7;
                    ctx.strokeStyle = '#FFC400';
                    drawChevron();
                    ctx.stroke();
                } else {
                    ctx.shadowBlur = 0;
                    ctx.lineWidth = 11;
                    ctx.strokeStyle = 'rgba(255, 149, 0, 0.16)';
                    drawChevron();
                    ctx.stroke();
                }
            }
            ctx.restore();
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        frames.push(tex);
    }
    chevronTextureCache[dir] = frames;
    return frames;
}

function createSignalArrowSprite(dir) {
    const frames = getSequentialChevronTextures(dir);
    const mat = new THREE.SpriteMaterial({
        map: frames[0],
        transparent: true,
        depthTest: false,
        depthWrite: false
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.15, 0.575, 1);
    sprite.renderOrder = 50;
    sprite.visible = false;
    sprite.userData.chevronFrames = frames;
    return sprite;
}

function optimizeMobileGlbTextures(root) {
    const isMobile = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.innerWidth <= 950) || /iPad|iPhone|iPod/i.test(navigator.userAgent);
    if (!isMobile || !root) return;
    root.traverse((ch) => {
        if (!ch.isMesh || !ch.material) return;
        const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        mats.forEach((m) => {
            ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'].forEach((k) => {
                if (m[k]) {
                    m[k].generateMipmaps = false;
                    m[k].minFilter = THREE.LinearFilter;
                    m[k].needsUpdate = true;
                }
            });
        });
    });
}

function loadCarModel(modelPath) {
    gltfLoader.load(modelPath, (gltf) => {
        while (car.children.length > 0) car.remove(car.children[0]);
        const model = gltf.scene;
        const modelOption = [...(document.getElementById('car-model-select')?.options || [])]
            .find(option => option.value === modelPath);
        const rotY = Number.parseFloat(modelOption?.dataset.rotY || '0');
        model.rotation.y += Number.isFinite(rotY) ? rotY : 0;
        const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
        model.scale.setScalar(4.4 / (Math.max(size.x, size.y, size.z) || 1));
        const sb = new THREE.Box3().setFromObject(model);
        const center = sb.getCenter(new THREE.Vector3());
        model.position.set(-center.x, -sb.min.y, -center.z);
        model.traverse(ch => {
            if (ch.isMesh && ch.material) {
                (Array.isArray(ch.material) ? ch.material : [ch.material]).forEach(m => {
                    if (m.metalness !== undefined && m.metalness > 0.2) m.metalness = 0.2;
                    if (m.roughness !== undefined && m.roughness < 0.3) m.roughness = 0.35;
                });
            }
        });
        optimizeMobileGlbTextures(model);
        car.add(model);
        car.add(createContactShadowMesh(2.4, 4.8));
        carLeftBlinkers.length = 0;
        carRightBlinkers.length = 0;
        const cBox = new THREE.Box3().setFromObject(model);
        const cSize = cBox.getSize(new THREE.Vector3());
        const arrowY = cBox.max.y + 0.50;
        const sideX = Math.max(0.55, cSize.x * 0.34);
        const rearZ = cBox.min.z * 0.55;
        const leftArrow = createSignalArrowSprite('left');
        leftArrow.position.set(sideX, arrowY, rearZ);
        const rightArrow = createSignalArrowSprite('right');
        rightArrow.position.set(-sideX, arrowY, rearZ);
        car.add(leftArrow, rightArrow);
        carLeftBlinkers.push(leftArrow);
        carRightBlinkers.push(rightArrow);
        try { localStorage.setItem('hamburg_sim_car_model', modelPath); } catch (e) {}
    }, undefined, () => {
        showWarning(`⚠️ ${modelPath} bulunamadı!`);
        if (modelPath !== './models/2019_volvo_s60.glb' && car.children.length === 0) {
            const sel = document.getElementById('car-model-select');
            if (sel) sel.value = './models/2019_volvo_s60.glb';
            loadCarModel('./models/2019_volvo_s60.glb');
        }
    });
}

function initCarAndBusModels() {
    let saved = './models/2019_volvo_s60.glb';
    try { const s = localStorage.getItem('hamburg_sim_car_model'); if (s) saved = s; } catch (e) {}
    const sel = document.getElementById('car-model-select');
    if (sel) {
        const hasSaved = [...sel.options].some(o => o.value === saved);
        sel.value = hasSaved ? saved : (sel.options[0]?.value || './models/2019_volvo_s60.glb');
    }
    loadCarModel(sel ? sel.value : './models/2019_volvo_s60.glb');

    gltfLoader.load('./models/traffic/japanese_bus_toei_bus_tokyo.glb', (gltf) => {
        const b = gltf.scene;
        const sz = new THREE.Box3().setFromObject(b).getSize(new THREE.Vector3());
        b.scale.setScalar(11.2 / (Math.max(sz.x, sz.y, sz.z) || 1));
        const sb = new THREE.Box3().setFromObject(b);
        const c = sb.getCenter(new THREE.Vector3());
        b.position.set(-c.x, -sb.min.y, -c.z);
        const ssz = sb.getSize(new THREE.Vector3());
        if (ssz.x > ssz.z) b.rotation.y = Math.PI / 2;
        b.traverse(ch => {
            if (ch.isMesh && ch.material) {
                (Array.isArray(ch.material) ? ch.material : [ch.material]).forEach(m => {
                    if (m.color) { m.color.multiplyScalar(2.25); m.color.r = Math.min(1, m.color.r); m.color.g = Math.min(1, m.color.g); m.color.b = Math.min(1, m.color.b); }
                    if (m.emissive && m.color) m.emissive.copy(m.color).multiplyScalar(0.32);
                    if (m.metalness !== undefined) m.metalness = Math.min(m.metalness, 0.08);
                    if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.5);
                });
            }
        });
        loadedBusTemplate = b;
        busStops.forEach(s => { if (s.hasBus) attachBusToStop(s); });
    }, undefined, () => {});
}

// --- KERTERİZLER (ÇATI TABELASI, BENZİN İSTASYONU, U/S-BAHN DURAĞI) ---
const landmarkMatCache = new Map();

function createLandmarkWallSign(text, x, y, z, normalAngle = 0, maxWallLen = 14, bgHex = '#1e3a8a', fgHex = '#ffffff', borderHex = '#facc15') {
    const label = String(text || '').trim();
    if (!label) return;
    const low = label.toLowerCase();
    const isBrand = ['edeka', 'penny', 'lidl', 'rewe', 'aldi', 'selgros', 'tüv', 'tuev', 'tuv'].some(name => low.includes(name));
    const wallWidth = Math.max(0.5, maxWallLen * 0.85);
    const key = `wall_${label}_${bgHex}_${fgHex}_${borderHex}_${isBrand ? 'brand' : wallWidth.toFixed(1)}`;
    let mat = landmarkMatCache.get(key);
    if (!mat) {
        const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
        const ctx = c.getContext('2d');
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

        if (low.includes('edeka')) {
            ctx.fillStyle = '#FFED00'; ctx.fillRect(0, 0, 1024, 256);
            ctx.strokeStyle = '#00509E'; ctx.lineWidth = 24; ctx.strokeRect(12, 12, 1000, 232);
            ctx.fillStyle = '#00509E'; ctx.font = '900 132px sans-serif';
            ctx.fillText('EDEKA', 512, 134);
        } else if (low.includes('penny')) {
            ctx.fillStyle = '#CD1719'; ctx.fillRect(0, 0, 1024, 256);
            ctx.fillStyle = '#FFED00'; ctx.fillRect(0, 212, 1024, 44);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 136px sans-serif';
            ctx.fillText('PENNY.', 512, 114);
        } else if (low.includes('lidl')) {
            ctx.fillStyle = '#0050AA'; ctx.fillRect(0, 0, 1024, 256);
            ctx.beginPath(); ctx.arc(512, 128, 108, 0, Math.PI * 2);
            ctx.fillStyle = '#FFF000'; ctx.fill();
            ctx.lineWidth = 14; ctx.strokeStyle = '#E60A14'; ctx.stroke();
            ctx.font = '900 76px sans-serif';
            ctx.fillStyle = '#0050AA'; ctx.fillText('L', 436, 132);
            ctx.save(); ctx.translate(486, 130); ctx.rotate(-0.18);
            ctx.fillStyle = '#E60A14'; ctx.fillText('I', 0, 0); ctx.restore();
            ctx.fillStyle = '#0050AA'; ctx.fillText('D', 536, 132);
            ctx.fillText('L', 590, 132);
        } else if (low.includes('rewe')) {
            ctx.fillStyle = '#CC071E'; ctx.fillRect(0, 0, 1024, 256);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 8; ctx.strokeRect(14, 14, 996, 228);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 144px sans-serif';
            ctx.fillText('REWE', 512, 134);
        } else if (low.includes('aldi')) {
            ctx.fillStyle = '#001E78'; ctx.fillRect(0, 0, 1024, 256);
            ctx.strokeStyle = '#F97316'; ctx.lineWidth = 18; ctx.strokeRect(9, 9, 1006, 238);
            ctx.strokeStyle = '#38BDF8'; ctx.lineWidth = 10; ctx.strokeRect(24, 24, 976, 208);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 132px sans-serif';
            ctx.fillText('ALDI', 512, 134);
        } else if (low.includes('selgros')) {
            ctx.fillStyle = '#003B73'; ctx.fillRect(0, 0, 1024, 256);
            ctx.fillStyle = '#DC2626'; ctx.fillRect(0, 204, 1024, 34);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 120px sans-serif';
            ctx.fillText('SELGROS', 512, 112);
        } else if (low.includes('tüv') || low.includes('tuev') || low.includes('tuv')) {
            ctx.fillStyle = '#005CA9'; ctx.fillRect(0, 0, 1024, 256);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 8; ctx.strokeRect(12, 12, 1000, 232);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 116px sans-serif';
            ctx.fillText('TÜV NORD', 512, 134);
        } else {
            let fontSize = 112;
            ctx.font = `900 ${fontSize}px sans-serif`;
            let textWidth = ctx.measureText(label).width;
            const paddingX = 48;
            const maxCanvasWidth = wallWidth / 2.8 * c.height;
            const maxTextWidth = Math.max(1, maxCanvasWidth - paddingX * 2);
            if (textWidth > maxTextWidth) {
                fontSize *= maxTextWidth / textWidth;
                ctx.font = `900 ${fontSize}px sans-serif`;
                textWidth = ctx.measureText(label).width;
            }
            c.width = Math.ceil(textWidth + paddingX * 2);
            ctx.fillStyle = bgHex; ctx.fillRect(0, 0, c.width, c.height);
            ctx.strokeStyle = borderHex; ctx.lineWidth = 16; ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
            ctx.fillStyle = fgHex;
            ctx.font = `900 ${fontSize}px sans-serif`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(label, c.width * 0.5, c.height * 0.52);
        }
        mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) });
        landmarkMatCache.set(key, mat);
    }

    const texture = mat.map.image;
    const aspect = texture.width / texture.height;
    const h = isBrand ? Math.min(2.8, wallWidth / aspect) : 2.8;
    const w = Math.min(wallWidth, h * aspect);
    const sideMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

    const board = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, 0.24),
        [sideMat, sideMat, sideMat, sideMat, mat, mat]
    );
    board.position.set(x, y, z);
    board.rotation.y = normalAngle;
    scene.add(board);
}

function createGasStationProp(x, z, heading = 0, brandName = 'Tankstelle', colorHex = '#0055aa', accentHex = '#ffffff') {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = heading;

    const roofMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(colorHex) });
    const pillarMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    const pumpMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.7, 7.0), roofMat);
    canopy.position.y = 4.6;
    grp.add(canopy);

    const pGeo = new THREE.BoxGeometry(0.45, 4.5, 0.45);
    [[-4.4, -2.6], [4.4, -2.6], [-4.4, 2.6], [4.4, 2.6]].forEach(([px, pz]) => {
        const p = new THREE.Mesh(pGeo, pillarMat);
        p.position.set(px, 2.25, pz);
        grp.add(p);
    });

    const pumpGeo = new THREE.BoxGeometry(1.1, 1.5, 0.65);
    [-2.1, 2.1].forEach(px => {
        const pump = new THREE.Mesh(pumpGeo, pumpMat);
        pump.position.set(px, 0.75, 0);
        grp.add(pump);
    });

    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = colorHex; ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = accentHex; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 120, 248);
    ctx.fillStyle = accentHex; ctx.font = '900 30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(brandName.slice(0, 8).toUpperCase(), 64, 52);
    ctx.fillStyle = '#111827'; ctx.fillRect(14, 96, 100, 138);
    ctx.fillStyle = '#4ade80'; ctx.font = 'bold 24px monospace';
    ctx.fillText('1.79', 64, 136);
    ctx.fillText('1.69', 64, 174);
    ctx.fillText('1.64', 64, 212);
    const totemMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) });
    const totemSide = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const totem = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 5.2, 0.32),
        [totemSide, totemSide, totemSide, totemSide, totemMat, totemMat]
    );
    totem.position.set(6.4, 2.6, 0);
    grp.add(totem);

    scene.add(grp);
    createStreetLabel(`⛽ ${brandName.toUpperCase()}`, x, z, true);
}

function createTransitStationSign(x, z, kind = 'U', stationName = '') {
    const isS = kind === 'S';
    const bg = isS ? '#008744' : '#0055aa';
    const letter = isS ? 'S' : 'U';
    const key = `transit_${letter}`;
    let cubeMat = landmarkMatCache.get(key);
    if (!cubeMat) {
        const c = document.createElement('canvas'); c.width = 128; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, 128, 128);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, 116, 116);
        ctx.fillStyle = '#ffffff'; ctx.font = '900 84px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(letter, 64, 68);
        cubeMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) });
        landmarkMatCache.set(key, cubeMat);
    }

    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 4.2, 6), signPoleMat);
    pole.position.y = 2.1;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 1.15), cubeMat);
    cube.position.y = 4.65;
    grp.add(pole, cube);
    scene.add(grp);

    if (stationName) {
        const clean = stationName.replace(/^[US]\s+/i, '');
        createStreetLabel(`${letter} ${clean}`, x, z, true);
    }
}

// --- ÇEVRESEL NPC TRAFİK HAVUZU (T1/T3/T4/T6.glb + RECHTS VOR LINKS) ---
const trafficCars = [];
const loadedTrafficTemplates = [];
const TRAFFIC_POOL_COUNT = 12;
const TRAFFIC_MODELS = [
    './models/traffic/T1.glb',
    './models/traffic/T3.glb',
    './models/traffic/T4.glb',
    './models/traffic/T6.glb'
];
const TRAFFIC_YAW_OFFSETS = [0, 0, Math.PI, 0];

function createFallbackTrafficMesh(colorHex = 0x64748b) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.85, 0.85, 4.1),
        new THREE.MeshLambertMaterial({ color: colorHex })
    );
    body.position.y = 0.62;
    const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 0.62, 2.0),
        new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    cabin.position.set(0, 1.28, -0.2);
    g.add(body, cabin);
    return g;
}

function applyTrafficVisual(npc) {
    while (npc.group.children.length > 0) npc.group.remove(npc.group.children[0]);
    const fallbackColors = [0x3b82f6, 0xe2e8f0, 0xef4444, 0x10b981, 0xf59e0b, 0x94a3b8];
    const idx = npc.modelIdx % TRAFFIC_MODELS.length;
    const tpl = loadedTrafficTemplates[idx];
    if (tpl) {
        npc.group.add(tpl.clone(true));
    } else {
        npc.group.add(createFallbackTrafficMesh(fallbackColors[npc.modelIdx % fallbackColors.length]));
    }
    npc.group.add(createContactShadowMesh(2.3, 4.6));
    if (!npc.edge || !npc.fromId || !npc.toId) npc.group.visible = false;
}

const TRAFFIC_ALLOWED_HIGHWAYS = new Set([
    'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'motorway'
]);

function pickTrafficEdgeFrom(fromId, forbidToId = null) {
    if (typeof roadGraph === 'undefined' || !roadGraph.has(fromId)) return null;
    const node = roadGraph.get(fromId);
    const cands = (node.neighbors || []).filter(e => e.to !== forbidToId && TRAFFIC_ALLOWED_HIGHWAYS.has(e.highway));
    if (!cands.length) return null;
    return cands[Math.floor(Math.random() * cands.length)];
}

function placeTrafficCarAtNode(npc, startNodeId, distOffset = 0) {
    if (typeof roadGraph === 'undefined' || !roadGraph.has(startNodeId)) return false;
    const edge = pickTrafficEdgeFrom(startNodeId, null);
    if (!edge || !roadGraph.has(edge.to)) return false;
    const fn = roadGraph.get(startNodeId);
    const tn = roadGraph.get(edge.to);
    const heading = Math.atan2(tn.x - fn.x, tn.z - fn.z);
    const laneOff = (edge.isOneway && edge.width >= 9.4) ? (edge.width * 0.16) : Math.min(1.6, (edge.width || 6) * 0.22);
    const y0 = edge.y1 !== undefined ? edge.y1 : (edge.yOffset || 0.1);
    const sx = fn.x - Math.cos(heading) * laneOff;
    const sz = fn.z + Math.sin(heading) * laneOff;

    const tooCloseCar = typeof car !== 'undefined' && car && Math.hypot(car.position.x - sx, car.position.z - sz) < 25;
    const tooCloseNpc = trafficCars.some(
        other => other !== npc && other.edge && other.fromId && other.toId && Math.hypot(other.group.position.x - sx, other.group.position.z - sz) < 12
    );
    const tooCloseBus = typeof busStops !== 'undefined' && busStops.some(
        st => Math.hypot(st.x - sx, st.z - sz) < 15 || (st.hasBus && Math.hypot(st.busX - sx, st.busZ - sz) < 15)
    );
    if (tooCloseCar || tooCloseNpc || tooCloseBus) return false;

    npc.fromId = startNodeId;
    npc.toId = edge.to;
    npc.edge = edge;
    npc.edgeLen = Math.max(1, edge.len);
    npc.edgeDist = Math.min(npc.edgeLen * 0.5, Math.max(0, distOffset));
    npc.laneOff = laneOff;
    npc.baseSpeed = Math.min((edge.maxspeed || 50) / 3.6, edge.highway === 'motorway' ? 26 : 13.8);
    npc.currentSpeed = 0;
    npc.centerStuckTimer = 0;
    npc.group.position.set(sx, y0 + 0.06, sz);
    npc.group.rotation.set(0, heading, 0);
    npc.group.visible = !!(npc.edge && npc.fromId && npc.toId) && (typeof trafficEnabled !== 'undefined' ? !!trafficEnabled : true);
    return true;
}

function respawnTrafficNearCar(npc, minDist = 35, maxDist = 105) {
    const hideUnplaced = () => {
        if (!npc) return false;
        npc.fromId = null;
        npc.toId = null;
        npc.edge = null;
        npc.currentSpeed = 0;
        npc.centerStuckTimer = 0;
        if (npc.group) npc.group.visible = false;
        return false;
    };
    if (typeof roadGraph === 'undefined' || roadGraph.size === 0 || typeof car === 'undefined') return hideUnplaced();
    const ids = [...roadGraph.keys()];
    if (!ids.length) return hideUnplaced();

    const fwdX = Math.sin(car.rotation.y);
    const fwdZ = Math.cos(car.rotation.y);
    const minAllowed = Math.max(25, Math.min(minDist, 115));
    const maxAllowed = Math.max(135, maxDist + 15);
    const targetD = minAllowed + Math.random() * Math.max(10, maxDist - minAllowed);

    const candidates = [];
    const sampleCount = Math.min(ids.length, 180);

    for (let k = 0; k < sampleCount; k++) {
        const candId = ids[Math.floor(Math.random() * ids.length)];
        const nd = roadGraph.get(candId);
        if (!nd || !nd.neighbors || !nd.neighbors.some(e => TRAFFIC_ALLOWED_HIGHWAYS.has(e.highway))) continue;

        const dx = nd.x - car.position.x;
        const dz = nd.z - car.position.z;
        const d = Math.hypot(dx, dz);
        if (d < minAllowed || d > maxAllowed) continue;

        const tooCloseToOtherNpc = trafficCars.some(
            other => other !== npc && other.edge && other.fromId && other.toId && Math.hypot(other.group.position.x - nd.x, other.group.position.z - nd.z) < 12
        );
        if (tooCloseToOtherNpc) continue;

        const tooCloseToBus = typeof busStops !== 'undefined' && busStops.some(
            st => Math.hypot(st.x - nd.x, st.z - nd.z) < 15 || (st.hasBus && Math.hypot(st.busX - nd.x, st.busZ - nd.z) < 15)
        );
        if (tooCloseToBus) continue;

        const fwdDot = (dx * fwdX + dz * fwdZ) / d;
        const dirPenalty = fwdDot > 0.15 ? 0 : (fwdDot > -0.2 ? 35 : 90);
        const score = Math.abs(d - targetD) + dirPenalty;
        candidates.push({ id: candId, score });
    }
    candidates.sort((a, b) => a.score - b.score);
    for (let i = 0; i < candidates.length; i++) {
        if (placeTrafficCarAtNode(npc, candidates[i].id, 0)) return true;
    }
    return hideUnplaced();
}

let trafficTemplatesLoadingStarted = false;
const scenarioNpcPendingUpgrades = [];

function ensureTrafficTemplatesLoaded() {
    if (trafficTemplatesLoadingStarted) return;
    trafficTemplatesLoadingStarted = true;
    TRAFFIC_MODELS.forEach((path, idx) => {
        gltfLoader.load(path, (gltf) => {
            const m = gltf.scene;
            const sz = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
            m.scale.setScalar(4.3 / (Math.max(sz.x, sz.y, sz.z) || 1));
            const preSb = new THREE.Box3().setFromObject(m);
            const ssz = preSb.getSize(new THREE.Vector3());
            if (ssz.x > ssz.z) m.rotation.y += Math.PI / 2;
            m.rotation.y += TRAFFIC_YAW_OFFSETS[idx] || 0;
            m.position.set(0, 0, 0);

            const pivot = new THREE.Group();
            pivot.add(m);
            const sb = new THREE.Box3().setFromObject(pivot);
            const c = sb.getCenter(new THREE.Vector3());
            m.position.set(-c.x, -sb.min.y, -c.z);

            loadedTrafficTemplates[idx] = pivot;
            trafficCars.forEach(tc => {
                if (tc.modelIdx % TRAFFIC_MODELS.length === idx) applyTrafficVisual(tc);
            });
            scenarioNpcPendingUpgrades.forEach(entry => {
                if (entry.idx === idx && entry.visualSlot) {
                    while (entry.visualSlot.children.length > 0) entry.visualSlot.remove(entry.visualSlot.children[0]);
                    entry.visualSlot.add(pivot.clone(true));
                }
            });
        }, undefined, () => {});
    });
}

window.createScenarioNpcMesh = function createScenarioNpcMesh(modelIdx = 0) {
    ensureTrafficTemplatesLoaded();
    const grp = new THREE.Group();
    grp.rotation.order = 'YXZ';
    const visualSlot = new THREE.Group();
    const idx = Math.abs(modelIdx) % TRAFFIC_MODELS.length;
    const tpl = loadedTrafficTemplates[idx];
    if (tpl) {
        visualSlot.add(tpl.clone(true));
    } else {
        const fallbackColors = [0x3b82f6, 0xe2e8f0, 0xef4444, 0x10b981, 0xf59e0b, 0x94a3b8];
        visualSlot.add(createFallbackTrafficMesh(fallbackColors[idx]));
        scenarioNpcPendingUpgrades.push({ idx, visualSlot });
    }
    grp.add(visualSlot);
    grp.add(createContactShadowMesh(2.3, 4.6));

    const rightArrow = createSignalArrowSprite('right');
    rightArrow.position.set(-0.68, 1.95, -1.1);
    grp.add(rightArrow);
    grp.userData.rightBlinkers = [rightArrow];

    return grp;
};

const examVehicleCache = new Map();
window.createExamVehicleMesh = function createExamVehicleMesh(modelPath, targetLen = 4.4) {
    const grp = new THREE.Group();
    grp.rotation.order = 'YXZ';
    const visualSlot = new THREE.Group();
    const isBus = /bus/i.test(modelPath || '');
    const desiredLen = isBus ? 9.6 : targetLen;

    const attachFromTemplate = (tpl) => {
        while (visualSlot.children.length > 0) visualSlot.remove(visualSlot.children[0]);
        visualSlot.add(tpl.clone(true));
    };

    if (examVehicleCache.has(modelPath)) {
        attachFromTemplate(examVehicleCache.get(modelPath));
    } else {
        visualSlot.add(createFallbackTrafficMesh(isBus ? 0xef4444 : 0x3b82f6));
        gltfLoader.load(modelPath, (gltf) => {
            const m = gltf.scene;
            const s1 = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
            m.scale.setScalar(desiredLen / (Math.max(s1.x, s1.y, s1.z) || 1));
            const s2 = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
            if (s2.x > s2.z) m.rotation.y += Math.PI / 2;
            const pivot = new THREE.Group();
            pivot.add(m);
            const sb = new THREE.Box3().setFromObject(pivot);
            const c = sb.getCenter(new THREE.Vector3());
            m.position.set(-c.x, -sb.min.y, -c.z);
            examVehicleCache.set(modelPath, pivot);
            attachFromTemplate(pivot);
        });
    }

    grp.add(visualSlot);
    grp.add(createContactShadowMesh(isBus ? 2.6 : 2.3, desiredLen + 0.4));

    const bMat = new THREE.MeshStandardMaterial({ color: 0xffaa00, emissive: 0xff8800, emissiveIntensity: 3.0 });
    const bz = desiredLen * 0.45;
    const bx = isBus ? 1.15 : 0.88;
    const lf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), bMat); lf.position.set(bx, 0.65, bz); lf.visible = false;
    const lr = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), bMat); lr.position.set(bx, 0.65, -bz); lr.visible = false;
    const rf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), bMat); rf.position.set(-bx, 0.65, bz); rf.visible = false;
    const rr = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), bMat); rr.position.set(-bx, 0.65, -bz); rr.visible = false;
    grp.add(lf, lr, rf, rr);
    grp.userData.leftBlinkers = [lf, lr];
    grp.userData.rightBlinkers = [rf, rr];
    return grp;
};

function initTrafficPool() {
    if (trafficCars.length > 0) return;
    for (let i = 0; i < TRAFFIC_POOL_COUNT; i++) {
        const grp = new THREE.Group();
        grp.rotation.order = 'YXZ';
        grp.visible = false;
        scene.add(grp);
        const npc = {
            group: grp,
            modelIdx: i,
            modelYawOffset: 0,
            fromId: null,
            toId: null,
            edge: null,
            edgeLen: 1,
            edgeDist: 0,
            laneOff: 1.4,
            baseSpeed: 9,
            currentSpeed: 0,
            yieldTimeLeft: 0,
            isYielding: false,
            centerStuckTimer: 0
        };
        applyTrafficVisual(npc);
        trafficCars.push(npc);
    }

    ensureTrafficTemplatesLoaded();

    if (typeof roadGraph !== 'undefined' && roadGraph.size > 0 && typeof car !== 'undefined') {
        trafficCars.forEach((tc, idx) => respawnTrafficNearCar(tc, 35 + (idx % 5) * 14, 105));
    }
}

function spawnRightPriorityTraffic(nextNode, mainHeading) {
    if (!nextNode || !nextNode.incoming || !nextNode.incoming.length) return null;
    for (let i = 0; i < nextNode.incoming.length; i++) {
        const inc = nextNode.incoming[i];
        if (inc.from === currentFromId) continue;
        const rel = normalizeAngle(Math.atan2(inc.x - nextNode.x, inc.z - nextNode.z) - mainHeading);
        if (rel < -0.35 && rel > -2.4 && roadGraph.has(inc.from)) {
            const existing = trafficCars.find(tc => tc.fromId === inc.from && tc.toId === nextNode.id);
            if (existing) return existing;
            const pn = roadGraph.get(inc.from);
            const edge = (pn.neighbors || []).find(e => e.to === nextNode.id);
            if (!edge) continue;
            const edgeLen = Math.max(1, edge.len);
            const edgeDist = Math.max(0, edgeLen - 26);
            const laneOff = 1.3;
            const h = Math.atan2(nextNode.x - pn.x, nextNode.z - pn.z);
            const r = edgeLen > 0 ? Math.max(0, Math.min(1, edgeDist / edgeLen)) : 0;
            const targetX = pn.x + (nextNode.x - pn.x) * r - Math.cos(h) * laneOff;
            const targetZ = pn.z + (nextNode.z - pn.z) * r + Math.sin(h) * laneOff;
            if (typeof car !== 'undefined' && Math.hypot(targetX - car.position.x, targetZ - car.position.z) < 18) continue;

            const npc = trafficCars.find(tc => {
                if (tc.isYielding) return false;
                if (typeof car === 'undefined') return true;
                return Math.hypot(tc.group.position.x - car.position.x, tc.group.position.z - car.position.z) > 14;
            });
            if (!npc) return null;
            npc.fromId = inc.from;
            npc.toId = nextNode.id;
            npc.edge = edge;
            npc.edgeLen = edgeLen;
            npc.edgeDist = edgeDist;
            npc.laneOff = laneOff;
            npc.baseSpeed = 8.5;
            npc.currentSpeed = 0;
            npc.yieldTimeLeft = 0;
            npc.isYielding = false;
            const y1 = edge.y1 !== undefined ? edge.y1 : (edge.yOffset || 0.1);
            const y2 = edge.y2 !== undefined ? edge.y2 : y1;
            npc.group.position.set(targetX, y1 + (y2 - y1) * r + 0.06, targetZ);
            npc.group.rotation.set(0, h, 0);
            npc.centerStuckTimer = 0;
            npc.group.visible = !!(npc.edge && npc.fromId && npc.toId) && (typeof trafficEnabled !== 'undefined' ? !!trafficEnabled : true);
            return npc;
        }
    }
    return null;
}