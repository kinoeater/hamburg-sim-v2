// --- OSM HARİTA, UZAMSAL IZGARA, YOL AĞI, OTOBAN ŞERİTLERİ, EĞİMLİ KÖPRÜLER VE RESMİ TABELALAR ---

const LAYER_Y = {
    GROUND: -0.18,
    LANDUSE: -0.12,
    BIKE_LANE: -0.01,
    JUNCTION_FILL: 0.01,
    ROAD_ASPHALT: 0.025,
    ROAD_MARKINGS: 0.065,
    ROUTE_LINE: 0.10
};
const RENDER_LAYERS = {
    GROUND: LAYER_Y.GROUND,
    GREEN: LAYER_Y.LANDUSE,
    CYCLEWAY: LAYER_Y.BIKE_LANE,
    FILLET: LAYER_Y.JUNCTION_FILL,
    ASPHALT: LAYER_Y.ROAD_ASPHALT,
    MARKINGS: LAYER_Y.ROAD_MARKINGS,
    ROUTE_LINE: LAYER_Y.ROUTE_LINE,
    BRIDGE_HEIGHT: 5.0
};
window.LAYER_Y = LAYER_Y;
window.RENDER_LAYERS = RENDER_LAYERS;

function pushUpwardTri(arr, ax, az, bx, bz, cx, cz, y) {
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (ny < 0) {
        arr.push(ax, y, az, cx, y, cz, bx, y, bz);
    } else {
        arr.push(ax, y, az, bx, y, bz, cx, y, cz);
    }
}

function pushUpwardTriSloped(arr, ax, ay, az, bx, by, bz, cx, cy, cz) {
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (ny < 0) {
        arr.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    } else {
        arr.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    }
}
window.LAYER_Y = window.LAYER_Y || LAYER_Y;

window.navLandmarks = [];
window.sperrflaechen = [];
window.mandatorySigns = [];
window.zebraCrossings = [];
window.roundaboutNodes = [];
window.hamburgPoiSprites = [];
let intersectionCrossMesh = null;
let sperrflaechenGroup = null;
let zebraCrossingsMesh = null;
let radfahrerfurtMesh = null;
let zebraSignMeshes = [];
let roundaboutSignMeshes = [];
let proceduralTreeMeshes = [];
let officialTreeMeshes = [];
let officialSignCoords = [];
let elevatedBridgeFootprints = [];

function isNearElevatedBridgeOrRamp(px, pz, margin = 2.5) {
    for (let i = 0; i < elevatedBridgeFootprints.length; i++) {
        const seg = elevatedBridgeFootprints[i];
        const minX = Math.min(seg.x1, seg.x2) - seg.outerHalfW - margin;
        const maxX = Math.max(seg.x1, seg.x2) + seg.outerHalfW + margin;
        if (px < minX || px > maxX) continue;
        const minZ = Math.min(seg.z1, seg.z2) - seg.outerHalfW - margin;
        const maxZ = Math.max(seg.z1, seg.z2) + seg.outerHalfW + margin;
        if (pz < minZ || pz > maxZ) continue;
        if (distToSegment(px, pz, seg).dist < seg.outerHalfW + margin) return true;
    }
    return false;
}

function clearTreeMeshes(meshList) {
    while (meshList.length > 0) {
        const m = meshList.pop();
        scene.remove(m);
        if (m.geometry) m.geometry.dispose();
        if (m.material) m.material.dispose();
    }
}

function mergeBufferGeometries(geos) {
    if (!geos || geos.length === 0) return null;
    const list = [];
    let totalVerts = 0;
    let hasUV = true;

    for (let i = 0; i < geos.length; i++) {
        const orig = geos[i];
        const g = orig.index ? orig.toNonIndexed() : orig;
        if (orig !== g) orig.dispose();
        const pos = g.attributes.position;
        if (!pos || pos.count === 0) { g.dispose(); continue; }
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) hasUV = false;
        totalVerts += pos.count;
        list.push(g);
    }
    if (totalVerts === 0) return null;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = hasUV ? new Float32Array(totalVerts * 2) : null;
    let offset = 0;

    for (let i = 0; i < list.length; i++) {
        const g = list[i];
        const count = g.attributes.position.count;
        positions.set(g.attributes.position.array, offset * 3);
        normals.set(g.attributes.normal.array, offset * 3);
        if (uvs && g.attributes.uv) uvs.set(g.attributes.uv.array, offset * 2);
        offset += count;
        g.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return merged;
}

function createSlopedQuadGeo(x1, y1, z1, x2, y2, z2, halfW, latOff = 0) {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
    if (len < 0.05) return null;
    const rightX = -dz / len, rightZ = dx / len;
    const lOff = latOff - halfW, rOff = latOff + halfW;

    const l1x = x1 + rightX * lOff, l1z = z1 + rightZ * lOff;
    const r1x = x1 + rightX * rOff, r1z = z1 + rightZ * rOff;
    const l2x = x2 + rightX * lOff, l2z = z2 + rightZ * lOff;
    const r2x = x2 + rightX * rOff, r2z = z2 + rightZ * rOff;

    const dy = y2 - y1, sLen = Math.hypot(len, dy) || 1;
    const nx = -(dx / len) * (dy / sLen), ny = len / sLen, nz = -(dz / len) * (dy / sLen);

    const pos = [];
    pushUpwardTriSloped(pos, l1x, y1, l1z, r1x, y1, r1z, l2x, y2, l2z);
    pushUpwardTriSloped(pos, r1x, y1, r1z, r2x, y2, r2z, l2x, y2, l2z);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([
        nx, ny, nz,  nx, ny, nz,  nx, ny, nz,
        nx, ny, nz,  nx, ny, nz,  nx, ny, nz
    ], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1], 2));
    return g;
}

function createCyclewayRibbonGeo(pts, ys, halfW, latOff = 0) {
    if (!pts || pts.length < 2) return null;
    const cleanPts = [];
    const cleanYs = [];
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const y = ys && ys[i] !== undefined ? ys[i] : RENDER_LAYERS.CYCLEWAY;
        if (cleanPts.length === 0) {
            cleanPts.push(p);
            cleanYs.push(y);
        } else {
            const prev = cleanPts[cleanPts.length - 1];
            if (Math.hypot(p.x - prev.x, p.z - prev.z) >= 0.1) {
                cleanPts.push(p);
                cleanYs.push(y);
            }
        }
    }
    const n = cleanPts.length;
    if (n < 2) return null;

    const leftPts = [];
    const rightPts = [];
    for (let k = 0; k < n; k++) {
        let t0x = 0, t0z = 0, has0 = false;
        let t1x = 0, t1z = 0, has1 = false;
        if (k > 0) {
            const dx = cleanPts[k].x - cleanPts[k - 1].x;
            const dz = cleanPts[k].z - cleanPts[k - 1].z;
            const l = Math.hypot(dx, dz) || 1;
            t0x = dx / l; t0z = dz / l; has0 = true;
        }
        if (k < n - 1) {
            const dx = cleanPts[k + 1].x - cleanPts[k].x;
            const dz = cleanPts[k + 1].z - cleanPts[k].z;
            const l = Math.hypot(dx, dz) || 1;
            t1x = dx / l; t1z = dz / l; has1 = true;
        }

        let mx = 0, mz = 0, scale = 1;
        if (!has0) {
            mx = -t1z; mz = t1x;
        } else if (!has1) {
            mx = -t0z; mz = t0x;
        } else {
            const n0x = -t0z, n0z = t0x;
            const n1x = -t1z, n1z = t1x;
            const bx = n0x + n1x, bz = n0z + n1z;
            const bl = Math.hypot(bx, bz);
            if (bl < 1e-4) {
                mx = n1x; mz = n1z; scale = 1;
            } else {
                mx = bx / bl; mz = bz / bl;
                const cosHalf = mx * n1x + mz * n1z;
                scale = 1 / Math.max(0.45, cosHalf);
            }
        }

        const p = cleanPts[k];
        const y = cleanYs[k];
        const lOff = (latOff - halfW) * scale;
        const rOff = (latOff + halfW) * scale;
        leftPts.push({ x: p.x + mx * lOff, y, z: p.z + mz * lOff });
        rightPts.push({ x: p.x + mx * rOff, y, z: p.z + mz * rOff });
    }

    const positions = [];
    const normals = [];
    const uvs = [];
    for (let k = 0; k < n - 1; k++) {
        const l1 = leftPts[k], r1 = rightPts[k];
        const l2 = leftPts[k + 1], r2 = rightPts[k + 1];
        positions.push(
            l1.x, l1.y, l1.z,  r1.x, r1.y, r1.z,  l2.x, l2.y, l2.z,
            r1.x, r1.y, r1.z,  r2.x, r2.y, r2.z,  l2.x, l2.y, l2.z
        );
        for (let v = 0; v < 6; v++) normals.push(0, 1, 0);
        uvs.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return g;
}

function buildCyclewayCenterline(pts, elevs, latOff = 0) {
    if (!pts || pts.length < 2) return null;
    const cleanPts = [];
    const cleanElevs = [];
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const e = elevs && elevs[i] !== undefined ? elevs[i] : 0;
        if (cleanPts.length === 0) {
            cleanPts.push(p);
            cleanElevs.push(e);
        } else {
            const prev = cleanPts[cleanPts.length - 1];
            if (Math.hypot(p.x - prev.x, p.z - prev.z) >= 0.1) {
                cleanPts.push(p);
                cleanElevs.push(e);
            }
        }
    }
    const n = cleanPts.length;
    if (n < 2) return null;
    if (Math.abs(latOff) < 1e-4) return { pts: cleanPts, elevs: cleanElevs };

    const outPts = [];
    for (let k = 0; k < n; k++) {
        let t0x = 0, t0z = 0, has0 = false;
        let t1x = 0, t1z = 0, has1 = false;
        if (k > 0) {
            const dx = cleanPts[k].x - cleanPts[k - 1].x;
            const dz = cleanPts[k].z - cleanPts[k - 1].z;
            const l = Math.hypot(dx, dz) || 1;
            t0x = dx / l; t0z = dz / l; has0 = true;
        }
        if (k < n - 1) {
            const dx = cleanPts[k + 1].x - cleanPts[k].x;
            const dz = cleanPts[k + 1].z - cleanPts[k].z;
            const l = Math.hypot(dx, dz) || 1;
            t1x = dx / l; t1z = dz / l; has1 = true;
        }

        let mx = 0, mz = 0, scale = 1;
        if (!has0) {
            mx = -t1z; mz = t1x;
        } else if (!has1) {
            mx = -t0z; mz = t0x;
        } else {
            const n0x = -t0z, n0z = t0x;
            const n1x = -t1z, n1z = t1x;
            const bx = n0x + n1x, bz = n0z + n1z;
            const bl = Math.hypot(bx, bz);
            if (bl < 1e-4) {
                mx = n1x; mz = n1z; scale = 1;
            } else {
                mx = bx / bl; mz = bz / bl;
                const cosHalf = mx * n1x + mz * n1z;
                scale = 1 / Math.max(0.45, cosHalf);
            }
        }
        const p = cleanPts[k];
        const off = latOff * scale;
        outPts.push({ x: p.x + mx * off, z: p.z + mz * off });
    }
    return { pts: outPts, elevs: cleanElevs };
}

function createSlopedTaperQuadGeo(x1, y1, z1, x2, y2, z2, hw1, hw2) {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
    if (len < 0.05) return null;
    hw1 = Math.max(0.05, hw1);
    hw2 = Math.max(0.05, hw2);
    const rightX = -dz / len, rightZ = dx / len;

    const l1x = x1 - rightX * hw1, l1z = z1 - rightZ * hw1;
    const r1x = x1 + rightX * hw1, r1z = z1 + rightZ * hw1;
    const l2x = x2 - rightX * hw2, l2z = z2 - rightZ * hw2;
    const r2x = x2 + rightX * hw2, r2z = z2 + rightZ * hw2;

    const dy = y2 - y1, sLen = Math.hypot(len, dy) || 1;
    const nx = -(dx / len) * (dy / sLen), ny = len / sLen, nz = -(dz / len) * (dy / sLen);

    const pos = [];
    pushUpwardTriSloped(pos, l1x, y1, l1z, r1x, y1, r1z, l2x, y2, l2z);
    pushUpwardTriSloped(pos, r1x, y1, r1z, r2x, y2, r2z, l2x, y2, l2z);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([
        nx, ny, nz,  nx, ny, nz,  nx, ny, nz,
        nx, ny, nz,  nx, ny, nz,  nx, ny, nz
    ], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1], 2));
    return g;
}

function createSlopedWallGeo(x1, y1Top, y1Bot, z1, x2, y2Top, y2Bot, z2) {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
    if (len < 0.05) return null;
    const nx = -dz / len, nz = dx / len;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
        x1, y1Bot, z1,  x2, y2Bot, z2,  x1, y1Top, z1,
        x2, y2Bot, z2,  x2, y2Top, z2,  x1, y1Top, z1,
        x1, y1Bot, z1,  x1, y1Top, z1,  x2, y2Bot, z2,
        x2, y2Bot, z2,  x1, y1Top, z1,  x2, y2Top, z2
    ], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([
        nx, 0, nz,  nx, 0, nz,  nx, 0, nz,
        nx, 0, nz,  nx, 0, nz,  nx, 0, nz,
        -nx, 0, -nz,  -nx, 0, -nz,  -nx, 0, -nz,
        -nx, 0, -nz,  -nx, 0, -nz,  -nx, 0, -nz
    ], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(24).fill(0), 2));
    return g;
}

// Koordinat Dönüşümleri
let centerLat = 53.589691;
let centerLon = 10.103539;
function latLonToXZ(lat, lon) {
    return { x: (lon - centerLon) * 66140, z: -(lat - centerLat) * 111320 };
}
function xzToLatLon(x, z) {
    return { lat: centerLat - (z / 111320), lon: centerLon + (x / 66140) };
}
function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

// Hamburg Tuğla / Altbau Cephe Materyalleri
const hamburgPalettes = [
    { wall: '#9e3b2e', brick: true,  tile: 0x6b2c22 },
    { wall: '#7c2f26', brick: true,  tile: 0x3f434a },
    { wall: '#b84a39', brick: true,  tile: 0x7d3727 },
    { wall: '#e8dcc8', brick: false, tile: 0x4a4f57 },
    { wall: '#d9c5a7', brick: false, tile: 0x693429 }
].map(style => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = style.wall; ctx.fillRect(0, 0, 128, 128);
    if (style.brick) {
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        for (let y = 0; y < 128; y += 8) {
            ctx.fillRect(0, y, 128, 1.5);
            const off = (y % 16 === 0) ? 0 : 12;
            for (let x = off; x < 128; x += 24) ctx.fillRect(x, y, 1.5, 8);
        }
    } else {
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, 118, 128, 6);
    }
    ctx.fillStyle = '#f2f2f2'; ctx.fillRect(34, 22, 60, 74);
    ctx.fillStyle = '#243447'; ctx.fillRect(40, 28, 48, 62);
    ctx.fillStyle = 'rgba(180,215,255,0.18)'; ctx.fillRect(40, 28, 22, 62);
    ctx.fillStyle = '#f2f2f2'; ctx.fillRect(62, 28, 4, 62); ctx.fillRect(40, 56, 48, 4);
    ctx.fillStyle = '#d8d8d8'; ctx.fillRect(30, 96, 68, 6);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1 / 3.5, 1 / 3.5);
    return {
        wallMat: new THREE.MeshLambertMaterial({ map: tex }),
        roofMat: new THREE.MeshLambertMaterial({ color: style.tile })
    };
});

// Uzamsal Izgaralar (50x50 m) & Yol Grafiği
const GRID_SIZE = 50;
const segmentGrid = new Map();
const drivableSegments = [];
const buildingGrid = new Map();

const drivableTypes = [
    'motorway', 'motorway_link',
    'primary', 'secondary', 'trunk', 'tertiary',
    'primary_link', 'secondary_link', 'tertiary_link', 'trunk_link',
    'residential', 'unclassified', 'service', 'living_street', 'road'
];
const mainRoadTypes = [
    'motorway', 'motorway_link',
    'primary', 'secondary', 'trunk', 'tertiary',
    'primary_link', 'secondary_link', 'tertiary_link', 'trunk_link'
];

const roadGraph = new Map();
const nodeSigns = new Map();
const hamburgPrioritySigns = [];
const sensitivePOIs = [];
const onewayEdges = [];
const baustelleZones = [];
const autobahnLaneZones = [];

const EXAM_EXIT_OVERRIDES = [
    {
        name: 'Selgros Prüfung Çıkışı',
        lat: 53.543915,
        lon: 10.148861,
        radius: 65,
        matchHeading: (h) => Math.cos(h) > 0.30,
        movements: [['left', 'through'], ['right']]
    }
];

function addSegmentToGrid(seg) {
    drivableSegments.push(seg);
    const pad = seg.halfW + 15;
    const minGX = Math.floor((Math.min(seg.x1, seg.x2) - pad) / GRID_SIZE);
    const maxGX = Math.floor((Math.max(seg.x1, seg.x2) + pad) / GRID_SIZE);
    const minGZ = Math.floor((Math.min(seg.z1, seg.z2) - pad) / GRID_SIZE);
    const maxGZ = Math.floor((Math.max(seg.z1, seg.z2) + pad) / GRID_SIZE);
    for (let gx = minGX; gx <= maxGX; gx++) {
        for (let gz = minGZ; gz <= maxGZ; gz++) {
            const key = `${gx}_${gz}`;
            let cell = segmentGrid.get(key);
            if (!cell) { cell = []; segmentGrid.set(key, cell); }
            cell.push(seg);
        }
    }
}

function getNearbySegments(px, pz) {
    return segmentGrid.get(`${Math.floor(px / GRID_SIZE)}_${Math.floor(pz / GRID_SIZE)}`) || [];
}

function addBuildingPolyToGrid(poly, holes = []) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < poly.length; i++) {
        if (poly[i].x < minX) minX = poly[i].x;
        if (poly[i].x > maxX) maxX = poly[i].x;
        if (poly[i].z < minZ) minZ = poly[i].z;
        if (poly[i].z > maxZ) maxZ = poly[i].z;
    }
    const bObj = { poly, holes, minX, maxX, minZ, maxZ, roofTopY: null };
    const minGX = Math.floor((minX - 4) / GRID_SIZE);
    const maxGX = Math.floor((maxX + 4) / GRID_SIZE);
    const minGZ = Math.floor((minZ - 4) / GRID_SIZE);
    const maxGZ = Math.floor((maxZ + 4) / GRID_SIZE);
    for (let gx = minGX; gx <= maxGX; gx++) {
        for (let gz = minGZ; gz <= maxGZ; gz++) {
            const key = `${gx}_${gz}`;
            let cell = buildingGrid.get(key);
            if (!cell) { cell = []; buildingGrid.set(key, cell); }
            cell.push(bObj);
        }
    }
    return bObj;
}

function isUndergroundBuilding(tags) {
    const layer = Number.parseInt(tags?.layer, 10);
    return (Number.isFinite(layer) && layer < 0) ||
        String(tags?.location || '').toLowerCase() === 'underground' ||
        String(tags?.tunnel || '').toLowerCase() === 'yes';
}

function pointInPoly(px, pz, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, zi = poly[i].z;
        const xj = poly[j].x, zj = poly[j].z;
        if (((zi > pz) !== (zj > pz)) && (px < (xj - xi) * (pz - zi) / (zj - zi + 1e-9) + xi)) {
            inside = !inside;
        }
    }
    return inside;
}

function segmentsIntersect2D(a, b, c, d) {
    const cross = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
    const onSegment = (p, q, r) =>
        r.x >= Math.min(p.x, q.x) - 1e-8 && r.x <= Math.max(p.x, q.x) + 1e-8 &&
        r.z >= Math.min(p.z, q.z) - 1e-8 && r.z <= Math.max(p.z, q.z) + 1e-8;
    const abC = cross(a, b, c), abD = cross(a, b, d);
    const cdA = cross(c, d, a), cdB = cross(c, d, b);
    if (((abC > 1e-8 && abD < -1e-8) || (abC < -1e-8 && abD > 1e-8)) &&
        ((cdA > 1e-8 && cdB < -1e-8) || (cdA < -1e-8 && cdB > 1e-8))) return true;
    return (Math.abs(abC) <= 1e-8 && onSegment(a, b, c)) ||
        (Math.abs(abD) <= 1e-8 && onSegment(a, b, d)) ||
        (Math.abs(cdA) <= 1e-8 && onSegment(c, d, a)) ||
        (Math.abs(cdB) <= 1e-8 && onSegment(c, d, b));
}

function isInsideAnyBuilding(px, pz, pad = 0) {
    const list = buildingGrid.get(`${Math.floor(px / GRID_SIZE)}_${Math.floor(pz / GRID_SIZE)}`);
    if (!list) return false;
    const pts = pad > 0
        ? [[px, pz], [px + pad, pz], [px - pad, pz], [px, pz + pad], [px, pz - pad]]
        : [[px, pz]];
    for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (px + pad < b.minX || px - pad > b.maxX || pz + pad < b.minZ || pz - pad > b.maxZ) continue;
        for (let k = 0; k < pts.length; k++) {
            if (pointInPoly(pts[k][0], pts[k][1], b.poly) &&
                !b.holes.some(hole => pointInPoly(pts[k][0], pts[k][1], hole))) return true;
        }
    }
    return false;
}

function getBuildingRoofTopY(px, pz, pad = 2) {
    const minGX = Math.floor((px - pad) / GRID_SIZE);
    const maxGX = Math.floor((px + pad) / GRID_SIZE);
    const minGZ = Math.floor((pz - pad) / GRID_SIZE);
    const maxGZ = Math.floor((pz + pad) / GRID_SIZE);
    const candidates = new Set();
    for (let gx = minGX; gx <= maxGX; gx++) {
        for (let gz = minGZ; gz <= maxGZ; gz++) {
            for (const building of buildingGrid.get(`${gx}_${gz}`) || []) candidates.add(building);
        }
    }

    let roofTopY = null;
    for (const building of candidates) {
        if (px + pad < building.minX || px - pad > building.maxX ||
            pz + pad < building.minZ || pz - pad > building.maxZ) continue;

        const inOuter = pointInPoly(px, pz, building.poly);
        const inHole = building.holes.some(hole => pointInPoly(px, pz, hole));
        let nearBuilding = inOuter && !inHole;
        if (!nearBuilding) {
            for (const ring of [building.poly, ...building.holes]) {
                for (let i = 0; i < ring.length; i++) {
                    const a = ring[i], b = ring[(i + 1) % ring.length];
                    if (distToSegment(px, pz, { x1: a.x, z1: a.z, x2: b.x, z2: b.z }).dist <= pad) {
                        nearBuilding = true;
                        break;
                    }
                }
                if (nearBuilding) break;
            }
        }
        if (nearBuilding && Number.isFinite(building.roofTopY)) {
            roofTopY = Math.max(roofTopY ?? -Infinity, building.roofTopY);
        }
    }
    return roofTopY;
}
window.getBuildingRoofTopY = getBuildingRoofTopY;

function classifySensitiveTags(tags) {
    if (!tags) return null;
    const am = String(tags.amenity || '').toLowerCase();
    const hc = String(tags.healthcare || '').toLowerCase();
    const bd = String(tags.building || '').toLowerCase();
    const lb = `${tags.name || ''} ${tags.operator || ''} ${tags.description || ''}`.toLowerCase();
    if (am === 'kindergarten' || lb.includes('kindergarten') || lb.includes('kita')) return 'kita';
    if (am === 'school' || lb.includes('schule') || lb.includes('gymnasium') || lb.includes('grundschule')) return 'schule';
    if (am === 'hospital' || am === 'clinic' || hc === 'hospital' || hc === 'clinic' || bd === 'hospital' || lb.includes('krankenhaus') || lb.includes('klinik') || lb.includes('clinic')) return 'krankenhaus';
    if (am === 'place_of_worship' || ['church', 'cathedral', 'mosque', 'synagogue', 'chapel', 'temple'].includes(bd) ||
        String(tags.man_made || '').toLowerCase() === 'tower' ||
        /kirche|church|moschee|mosque|cami|synagoge|synagogue|minaret|turm|tower|cathedral|\bdom\b|\bst\.\s/.test(lb)) return 'kirche';
    return null;
}

function classifyLandmark(tags) {
    if (!tags) return null;
    const name = String(tags.name || tags.brand || tags.operator || '').trim();
    const low = `${name} ${tags.brand || ''} ${tags.operator || ''}`.toLowerCase();
    const shop = String(tags.shop || '').toLowerCase();
    const am = String(tags.amenity || '').toLowerCase();
    const rw = String(tags.railway || '').toLowerCase();
    const st = String(tags.station || '').toLowerCase();

    if (am === 'fuel') {
        let brand = name || 'Tankstelle', color = '#2563eb', accent = '#ffffff';
        if (low.includes('aral')) { brand = 'ARAL'; color = '#0055aa'; accent = '#ffffff'; }
        else if (low.includes('shell')) { brand = 'SHELL'; color = '#facc15'; accent = '#dc2626'; }
        else if (low.includes('jet')) { brand = 'JET'; color = '#facc15'; accent = '#111827'; }
        else if (low.includes('esso')) { brand = 'ESSO'; color = '#dc2626'; accent = '#ffffff'; }
        else if (low.includes('hem')) { brand = 'HEM'; color = '#16a34a'; accent = '#ffffff'; }
        else if (low.includes('star')) { brand = 'STAR'; color = '#dc2626'; accent = '#facc15'; }
        return { kind: 'fuel', label: brand, bg: color, fg: accent };
    }

    if (rw === 'station' || rw === 'subway_entrance' || rw === 'halt' || st === 'subway' || st === 'light_rail') {
        const isS = st === 'light_rail' || low.includes('s-bahn') || /^s\s/.test(low);
        const isU = st === 'subway' || rw === 'subway_entrance' || low.includes('u-bahn') || /^u\s/.test(low);
        const stationTitle = String(tags.name || '').trim();
        if (isU || isS) return { kind: 'transit', transitType: isS ? 'S' : 'U', label: stationTitle };
    }

    if (am === 'vehicle_inspection' || low.includes('tüv') || low.includes('tuev') || low.includes('tuv')) {
        return { kind: 'tuv', label: name || 'TÜV NORD', bg: '#004b93', fg: '#ffffff', border: '#ffffff' };
    }

    if (shop === 'mall' || shop === 'department_store' || low.includes('center') || low.includes('billstedt-center') || low.includes('quarree')) {
        return { kind: 'mall', label: name || 'Einkaufszentrum', bg: '#1e3a8a', fg: '#ffffff', border: '#facc15' };
    }

    if (shop === 'supermarket' || shop === 'wholesale' || shop === 'doityourself' || shop === 'convenience' || shop === 'chemist' || shop === 'drugstore' ||
        /selgros|edeka|rewe|lidl|aldi|penny|kaufland|netto|markant|bauhaus|obi|ikea|budni|rossmann|\bdm\b/.test(low)) {
        let bg = '#0f766e', fg = '#ffffff', border = '#ffffff';
        if (low.includes('selgros')) { bg = '#b91c1c'; fg = '#ffffff'; border = '#facc15'; }
        else if (low.includes('edeka')) { bg = '#facc15'; fg = '#004b93'; border = '#004b93'; }
        else if (low.includes('rewe')) { bg = '#cc071e'; fg = '#ffffff'; border = '#ffffff'; }
        else if (low.includes('lidl')) { bg = '#0050aa'; fg = '#fff000'; border = '#e60a14'; }
        else if (low.includes('aldi')) { bg = '#004b93'; fg = '#ffffff'; border = '#f97316'; }
        else if (low.includes('penny')) { bg = '#cd1719'; fg = '#ffed00'; border = '#ffffff'; }
        else if (low.includes('kaufland')) { bg = '#e10915'; fg = '#ffffff'; border = '#ffffff'; }
        else if (low.includes('netto')) { bg = '#ffdd00'; fg = '#d91e18'; border = '#d91e18'; }
        else if (low.includes('bauhaus') || low.includes('obi')) { bg = '#ea580c'; fg = '#ffffff'; border = '#ffffff'; }
        return { kind: 'market', label: name || 'Supermarkt', bg, fg, border };
    }

    return null;
}

function distToSegment(px, pz, s) {
    const dx = s.x2 - s.x1, dz = s.z2 - s.z1;
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 0 ? ((px - s.x1) * dx + (pz - s.z1) * dz) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = s.x1 + t * dx, cz = s.z1 + t * dz;
    return { dist: Math.hypot(px - cx, pz - cz), cx, cz, t };
}

function isUndergroundFeature(tags) {
    if (!tags) return false;
    const layerNum = Number(tags.layer);
    const levelNum = Number(tags.level);
    if (Number.isFinite(layerNum) && layerNum < 0) return true;
    if (Number.isFinite(levelNum) && levelNum < 0) return true;
    const loc = String(tags.location || '').toLowerCase();
    const tunnel = String(tags.tunnel || '').toLowerCase();
    const indoor = String(tags.indoor || '').toLowerCase();
    if (loc === 'underground' || tunnel === 'yes' || indoor === 'yes') return true;
    const pt = String(tags.public_transport || '').toLowerCase();
    const rw = String(tags.railway || '').toLowerCase();
    const st = String(tags.station || '').toLowerCase();
    const sub = String(tags.subway || '').toLowerCase();
    if (pt === 'stop_position') return true;
    if (rw === 'platform' && (sub === 'yes' || st === 'subway')) return true;
    if (rw === 'station' && st === 'subway') return true;
    return false;
}

function resolveOffRoadPosition(x, z, clearance = 1.4) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    let cx = x, cz = z;
    const nonCarTypes = new Set(['footway', 'cycleway', 'path', 'pedestrian', 'steps']);
    const isSafe = (px, pz, minClear) => {
        const list = getNearbySegments(px, pz);
        for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (!s || nonCarTypes.has(s.highway)) continue;
            if (distToSegment(px, pz, s).dist < s.halfW + minClear) return false;
        }
        return true;
    };

    if (isSafe(cx, cz, clearance)) return { x: cx, z: cz };

    for (let iter = 0; iter < 3; iter++) {
        const list = getNearbySegments(cx, cz);
        let worstSeg = null, worstInfo = null, minMargin = Infinity;
        for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (!s || nonCarTypes.has(s.highway)) continue;
            const info = distToSegment(cx, cz, s);
            const margin = info.dist - (s.halfW + clearance);
            if (margin < minMargin) {
                minMargin = margin;
                worstSeg = s;
                worstInfo = info;
            }
        }
        if (!worstSeg || minMargin >= 0) break;

        const dx = worstSeg.x2 - worstSeg.x1;
        const dz = worstSeg.z2 - worstSeg.z1;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len, nz = dx / len;
        const targetDist = worstSeg.halfW + clearance;

        const candA = { x: worstInfo.cx + nx * targetDist, z: worstInfo.cz + nz * targetDist };
        const candB = { x: worstInfo.cx - nx * targetDist, z: worstInfo.cz - nz * targetDist };
        const safeA = isSafe(candA.x, candA.z, 0.6);
        const safeB = isSafe(candB.x, candB.z, 0.6);

        if (safeA && !safeB) {
            cx = candA.x; cz = candA.z;
        } else if (safeB && !safeA) {
            cx = candB.x; cz = candB.z;
        } else {
            const dA = Math.hypot(candA.x - x, candA.z - z);
            const dB = Math.hypot(candB.x - x, candB.z - z);
            const chosen = dA <= dB ? candA : candB;
            cx = chosen.x; cz = chosen.z;
        }
        if (isSafe(cx, cz, clearance * 0.85)) return { x: cx, z: cz };
    }

    return isSafe(cx, cz, 0.6) ? { x: cx, z: cz } : null;
}
window.resolveOffRoadPosition = resolveOffRoadPosition;

function isPointOnDrivableRoad(x, z, extraMargin = 0.35, ignoreBridges = false) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const nonCarTypes = new Set(['footway', 'cycleway', 'path', 'pedestrian', 'steps']);
    const list = getNearbySegments(x, z);
    for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (!s || nonCarTypes.has(s.highway)) continue;
        if (ignoreBridges && (s.isBridge || (s.y1 > 1.0 && s.y2 > 1.0))) continue;
        if (distToSegment(x, z, s).dist < s.halfW + extraMargin) return true;
    }
    return false;
}

function pushUpwardQuadWithUV(posArr, normArr, uvArr, l0x, l0z, r0x, r0z, l1x, l1z, r1x, r1z, y, v0, v1) {
    const emitTri = (ax, az, au, av, bx, bz, bu, bv, cx, cz, cu, cv) => {
        const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        if (ny < 0) {
            posArr.push(ax, y, az, cx, y, cz, bx, y, bz);
            uvArr.push(au, av, cu, cv, bu, bv);
        } else {
            posArr.push(ax, y, az, bx, y, bz, cx, y, cz);
            uvArr.push(au, av, bu, bv, cu, cv);
        }
        normArr.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    };
    emitTri(l0x, l0z, 0, v0, r0x, r0z, 1, v0, l1x, l1z, 0, v1);
    emitTri(r0x, r0z, 1, v0, r1x, r1z, 1, v1, l1x, l1z, 0, v1);
}

function isOnAnyRoad(px, pz, margin = 0.6, excludeWayId) {
    const list = getNearbySegments(px, pz);
    for (let i = 0; i < list.length; i++) {
        if (excludeWayId !== undefined && list[i].wayId === excludeWayId) continue;
        if (distToSegment(px, pz, list[i]).dist < list[i].halfW + margin) return true;
    }
    return false;
}

function isOnGroundRoad(px, pz, margin = 0.6) {
    const list = getNearbySegments(px, pz);
    for (let i = 0; i < list.length; i++) {
        if (!list[i].isBridge && distToSegment(px, pz, list[i]).dist < list[i].halfW + margin) return true;
    }
    return false;
}

function findNearestRoadInfo(px, pz, preferredStreet = '', preferElevatedHighway = false) {
    let best = null;
    const pref = preferredStreet.trim().toLowerCase();
    const list = pref ? drivableSegments : getNearbySegments(px, pz);
    const elevHwTypes = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link']);

    for (let i = 0; i < list.length; i++) {
        const seg = list[i];
        const d = distToSegment(px, pz, seg);
        const maxSearch = pref ? seg.halfW + 45.0 : seg.halfW + 14.0;
        if (d.dist >= maxSearch) continue;
        const nameMatch = pref && seg.name && seg.name.toLowerCase() === pref;
        const segY = (seg.y1 !== undefined && seg.y2 !== undefined) ? (seg.y1 + (seg.y2 - seg.y1) * d.t) : 0;
        let score = nameMatch ? d.dist * 0.2 : d.dist;
        if (preferElevatedHighway && (elevHwTypes.has(seg.highway) || segY > 1.0)) {
            score = d.dist * 0.25;
        }
        if (!best || score < best.score) {
            best = { x: d.cx, z: d.cz, y: segY, dist: d.dist, score, angle: seg.heading, width: seg.halfW * 2, name: seg.name || '', isOneway: !!seg.isOneway, highway: seg.highway };
        }
    }
    return best;
}

function computeEinbahnAlignment(sx, sz) {
    let best = null;
    for (let i = 0; i < onewayEdges.length; i++) {
        const oe = onewayEdges[i];
        if (Math.abs(oe.x1 - sx) > 60 && Math.abs(oe.x2 - sx) > 60) continue;
        const d = distToSegment(sx, sz, oe);
        if (d.dist < 18 && (!best || d.dist < best.dist)) {
            best = { dist: d.dist, cx: d.cx, cz: d.cz, heading: oe.legalHeading };
        }
    }
    if (!best) return null;
    const h = best.heading;
    const dotRight = (best.cx - sx) * (-Math.cos(h)) + (best.cz - sz) * Math.sin(h);
    return dotRight < 0 ? { signType: 'einbahn_left', rotY: h + Math.PI / 2 } : { signType: 'einbahn_right', rotY: h - Math.PI / 2 };
}

function computeStandardSignRotY(h, dotRight, isOneway, signType, dirTag = '') {
    const dir = String(dirTag || '').trim().toLowerCase();
    if (dir === 'forward') return h + Math.PI;
    if (dir === 'backward') return h;
    if (signType === 'no_entry') {
        if (isOneway) return h;
        return dotRight >= 0 ? (h + Math.PI) : h;
    }
    if (isOneway) return h + Math.PI;
    return dotRight >= 0 ? (h + Math.PI) : h;
}

function computeSignRoadAlignment(sx, sz, props, signType = '') {
    const segs = typeof getNearbySegments === 'function' ? getNearbySegments(sx, sz) : drivableSegments;
    const signStreet = String((props && (props.strasse || props.name)) || '').trim().toLowerCase();
    const isPriorityType = signType === 'priority' || signType === 'priority_once';
    const isMainRoad = (hw) => hw === 'primary' || hw === 'secondary' || hw === 'tertiary' || hw === 'trunk';
    let bestSeg = null, bestInfo = null, bestScore = Infinity, bestDotRight = 0;
    for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        if (!seg) continue;
        const d = distToSegment(sx, sz, seg);
        if (d.dist > 24) continue;
        if (signType === 'no_entry' && (!seg.isOneway || d.dist > seg.halfW + 9.0)) continue;

        const hCand = seg.legalSegAngle !== undefined
            ? seg.legalSegAngle
            : Math.atan2(seg.x2 - seg.x1, seg.z2 - seg.z1);
        const rxCand = -Math.cos(hCand), rzCand = Math.sin(hCand);
        const dotRightCand = (sx - d.cx) * rxCand + (sz - d.cz) * rzCand;

        let score = d.dist;
        if (isPriorityType) {
            if (isMainRoad(seg.highway) && d.dist <= 15) score -= 8.0;
            else if (seg.highway === 'service') score += 10.0;
            else if (seg.highway === 'residential' || seg.highway === 'living_street') score += 5.0;
        } else {
            if (seg.highway === 'service') score += 5.0;
            else if (seg.highway === 'residential' || seg.highway === 'living_street') score += 2.5;
        }
        if (signStreet && seg.name && seg.name.trim().toLowerCase() === signStreet) score -= 6.0;
        if (seg.isOneway && signType !== 'no_entry') {
            score += (dotRightCand >= -0.2) ? -2.0 : 3.5;
        }
        const sLen = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1) || 1;
        const tProj = ((d.cx - seg.x1) * (seg.x2 - seg.x1) + (d.cz - seg.z1) * (seg.z2 - seg.z1)) / (sLen * sLen);
        if (tProj >= 0.12 && tProj <= 0.88) score -= 1.0;
        if (score < bestScore) {
            bestScore = score;
            bestSeg = seg;
            bestInfo = d;
            bestDotRight = dotRightCand;
        }
    }
    if (!bestSeg || !bestInfo) return null;

    const h = bestSeg.legalSegAngle !== undefined
        ? bestSeg.legalSegAngle
        : Math.atan2(bestSeg.x2 - bestSeg.x1, bestSeg.z2 - bestSeg.z1);
    const dirTag = (props && (props['traffic_sign:direction'] || props.direction)) || '';
    return computeStandardSignRotY(h, bestDotRight, !!bestSeg.isOneway, signType, dirTag);
}

function resolvePOIsToFrontingStreets() {
    for (let i = 0; i < sensitivePOIs.length; i++) {
        const p = sensitivePOIs[i];
        if (p.kind === 'kirche') continue;
        const road = findNearestRoadInfo(p.x, p.z, p.addrStreet || '');
        if (road && road.dist < 42) {
            p.streetName = (p.addrStreet || road.name || '').trim().toLowerCase();
            p.roadX = road.x; p.roadZ = road.z; p.roadAngle = road.angle;
        }
    }
}

function detectSensitiveKindNear(signX, signZ) {
    const signRoad = findNearestRoadInfo(signX, signZ);
    const signStreet = signRoad ? (signRoad.name || '').trim().toLowerCase() : '';
    let found = null, bestDist = 300;
    for (let i = 0; i < sensitivePOIs.length; i++) {
        const p = sensitivePOIs[i];
        if (p.kind === 'kirche') continue;
        if (p.kind === 'krankenhaus') {
            const dd = Math.hypot(signX - p.x, signZ - p.z);
            if (dd <= 280 && dd < bestDist) { bestDist = dd; found = 'krankenhaus'; }
            continue;
        }
        if (!signRoad || p.roadX === undefined) continue;
        if (p.streetName && signStreet) { if (p.streetName !== signStreet) continue; }
        else {
            const lat = Math.abs((signRoad.x - p.roadX) * (-Math.cos(p.roadAngle)) + (signRoad.z - p.roadZ) * Math.sin(p.roadAngle));
            if (lat > 14) continue;
        }
        const da = Math.hypot(signRoad.x - p.roadX, signRoad.z - p.roadZ);
        if (da <= 300 && da < bestDist) { bestDist = da; found = p.kind; }
    }
    return found;
}

function markTrueEinbahnStreets() {
    roadGraph.forEach((fromNode) => {
        fromNode.neighbors.forEach((edge) => {
            if (!edge.isOneway) { edge.isTrueEinbahn = false; return; }
            const toNode = roadGraph.get(edge.to);
            if (!toNode) { edge.isTrueEinbahn = false; return; }
            const mx = (fromNode.x + toNode.x) * 0.5, mz = (fromNode.z + toNode.z) * 0.5;
            const edgeH = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
            const edgeName = (edge.name || '').trim().toLowerCase();
            const nearby = getNearbySegments(mx, mz);
            let hasParallel = false;
            for (let i = 0; i < nearby.length; i++) {
                const seg = nearby[i];
                if (!seg.isOneway) continue;
                if (Math.abs(normalizeAngle(edgeH - seg.heading)) < 2.25) continue;
                if (Math.hypot(mx - (seg.x1 + seg.x2) * 0.5, mz - (seg.z1 + seg.z2) * 0.5) > 45) continue;
                const segName = (seg.name || '').trim().toLowerCase();
                if ((edgeName && segName === edgeName) || (mainRoadTypes.includes(edge.highway) && mainRoadTypes.includes(seg.highway))) {
                    hasParallel = true; break;
                }
            }
            edge.isTrueEinbahn = !hasParallel;
        });
    });
}

function getOrCreateNode(id, x, z) {
    if (!roadGraph.has(id)) roadGraph.set(id, { id, x, z, neighbors: [], incoming: [], allWays: new Set() });
    return roadGraph.get(id);
}

function getStrictCurbPos(x, z, heading, roadHalfW, extraOut = 1.4) {
    if (heading !== 0) {
        const rightX = -Math.cos(heading), rightZ = Math.sin(heading);
        const fwdX = Math.sin(heading), fwdZ = Math.cos(heading);
        const cx0 = x + rightX * (roadHalfW + extraOut) + fwdX * 1.5;
        const cz0 = z + rightZ * (roadHalfW + extraOut) + fwdZ * 1.5;
        if (!isOnAnyRoad(cx0, cz0, 0.45) && !isInsideAnyBuilding(cx0, cz0, 0.5)) return { x: cx0, z: cz0 };
    }
    for (const r of [1.4, 2.4, 3.6, 5.0, 7.0, 9.5, 12.5, 16.0]) {
        for (let i = 0; i < 16; i++) {
            const a = (i * Math.PI * 2) / 16;
            const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
            if (!isOnAnyRoad(cx, cz, 0.5) && !isInsideAnyBuilding(cx, cz, 0.5)) return { x: cx, z: cz };
        }
    }
    return { x, z };
}

function pickBestExitEdge(startNode) {
    if (!startNode || !startNode.neighbors || startNode.neighbors.length === 0) return null;
    if (startNode.neighbors.length === 1) return startNode.neighbors[0];

    function evaluateEdge(edge) {
        const isDirectPublic = edge.highway !== 'service';
        const firstNode = roadGraph.get(edge.to);
        const intoBuilding = firstNode ? isInsideAnyBuilding(firstNode.x, firstNode.z, 0.6) : false;

        const distMap = new Map([[startNode.id, 0], [edge.to, edge.len]]);
        const visited = new Set([startNode.id]);
        const queue = [{ id: edge.to, dist: edge.len }];
        let distToPublic = isDirectPublic ? 0 : Infinity;
        let reachedCount = 0;

        while (queue.length > 0 && reachedCount < 60) {
            queue.sort((a, b) => a.dist - b.dist);
            const curr = queue.shift();
            if (visited.has(curr.id)) continue;
            visited.add(curr.id);
            reachedCount++;

            const node = roadGraph.get(curr.id);
            if (!node) continue;
            for (let i = 0; i < node.neighbors.length; i++) {
                const nb = node.neighbors[i];
                if (nb.to === startNode.id) continue;
                if (nb.highway !== 'service' && curr.dist < distToPublic) distToPublic = curr.dist;
                const nd = curr.dist + nb.len;
                if (nd < 320 && (!distMap.has(nb.to) || nd < distMap.get(nb.to))) {
                    distMap.set(nb.to, nd);
                    queue.push({ id: nb.to, dist: nd });
                }
            }
        }

        let score = distToPublic;
        if (intoBuilding) score += 10000;
        if (reachedCount < 5) score += 5000;
        if (isDirectPublic) score -= 50;
        if (edge.name) score -= 10;
        return score;
    }

    let bestEdge = startNode.neighbors[0], bestScore = Infinity;
    for (let i = 0; i < startNode.neighbors.length; i++) {
        const sc = evaluateEdge(startNode.neighbors[i]);
        if (sc < bestScore) { bestScore = sc; bestEdge = startNode.neighbors[i]; }
    }
    return bestEdge;
}

function fallbackExtractLaneData(tags, direction) {
    if (!tags) return { laneCount: null, movements: null, hasTurnData: false };
    const oneway = String(tags.oneway || 'no').trim().toLowerCase();
    const isFwdOnly = oneway === 'yes' || oneway === '1' || oneway === 'true' || tags.junction === 'roundabout' || tags.highway === 'motorway';
    const isRevOnly = oneway === '-1' || oneway === 'reverse';
    let raw = tags[`turn:lanes:${direction}`];
    if (raw === undefined) {
        if (isFwdOnly && direction === 'forward') raw = tags['turn:lanes'];
        else if (isRevOnly && direction === 'backward') raw = tags['turn:lanes'];
    }
    if (!raw) return { laneCount: null, movements: null, hasTurnData: false };
    const movements = String(raw).split('|').map(lane => {
        const cl = lane.trim().toLowerCase();
        return (!cl || cl === 'none') ? [] : cl.split(';').map(m => m.trim()).filter(Boolean);
    });
    return { laneCount: movements.length, movements, hasTurnData: true };
}

function getApproachBand(edge) {
    const w = edge.width || 7.0;
    return edge.isOneway ? { minR: -w * 0.36, maxR: w * 0.36 } : { minR: w * 0.06, maxR: w * 0.44 };
}

function populateIntersectionLaneArrows(crossingNodes = []) {
    const placedArrowSpots = [], placedStopSpots = [], placedServiceSpots = [], lineGeos = [], onewayGeos = [];
    const exitZones = EXAM_EXIT_OVERRIDES.map(ov => ({ ...ov, ...latLonToXZ(ov.lat, ov.lon) }));

    const PUBLIC_CROSS_ROADS = new Set([
        'motorway', 'motorway_link', 'trunk', 'trunk_link',
        'primary', 'primary_link', 'secondary', 'secondary_link',
        'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'road'
    ]);

    function traceApproachChain(startFromNode, startToNode, startEdge, maxDist = 34) {
        const segs = [{
            from: startFromNode,
            to: startToNode,
            edge: startEdge,
            startDist: 0,
            endDist: Math.max(0.1, startEdge.len || 1)
        }];
        let totalLen = segs[0].endDist;
        let curFrom = startFromNode;
        let curTo = startToNode;
        const visited = new Set([curTo.id, curFrom.id]);

        let guard = 0;
        while (totalLen < maxDist && guard++ < 8) {
            if (!curFrom.incoming || curFrom.incoming.length === 0) break;
            const curH = Math.atan2(curTo.x - curFrom.x, curTo.z - curFrom.z);
            let bestPrev = null, bestDiff = 0.7;

            for (let i = 0; i < curFrom.incoming.length; i++) {
                const inc = curFrom.incoming[i];
                if (!inc || visited.has(inc.from) || !roadGraph.has(inc.from)) continue;
                const incNode = roadGraph.get(inc.from);
                const prevEdge = (incNode.neighbors || []).find(e => e.to === curFrom.id);
                if (!prevEdge || prevEdge.highway !== startEdge.highway) continue;
                const prevH = Math.atan2(curFrom.x - incNode.x, curFrom.z - incNode.z);
                const diff = Math.abs(normalizeAngle(prevH - curH));
                if (diff < bestDiff) {
                    bestDiff = diff;
                    bestPrev = { node: incNode, edge: prevEdge };
                }
            }
            if (!bestPrev) break;
            visited.add(bestPrev.node.id);
            const segLen = Math.max(0.1, bestPrev.edge.len || 1);
            segs.push({
                from: bestPrev.node,
                to: curFrom,
                edge: bestPrev.edge,
                startDist: totalLen,
                endDist: totalLen + segLen
            });
            totalLen += segLen;
            curTo = curFrom;
            curFrom = bestPrev.node;
        }
        return { segs, totalLen };
    }

    function sampleApproachAt(chain, distBack) {
        const clamped = Math.max(0, Math.min(chain.totalLen, distBack));
        for (let i = 0; i < chain.segs.length; i++) {
            const s = chain.segs[i];
            if (clamped <= s.endDist + 1e-4 || i === chain.segs.length - 1) {
                const segLen = Math.max(0.1, s.endDist - s.startDist);
                const localFromEnd = Math.max(0, Math.min(segLen, clamped - s.startDist));
                const t = 1 - localFromEnd / segLen;
                const y1 = s.edge.y1 !== undefined ? s.edge.y1 : (s.edge.yOffset || RENDER_LAYERS.ASPHALT);
                const y2 = s.edge.y2 !== undefined ? s.edge.y2 : (s.edge.yOffset || RENDER_LAYERS.ASPHALT);
                const dx = s.to.x - s.from.x, dz = s.to.z - s.from.z;
                const heading = Math.atan2(dx, dz);
                return {
                    x: s.from.x + dx * t,
                    z: s.from.z + dz * t,
                    y: y1 + (y2 - y1) * t,
                    heading,
                    pitch: -Math.atan2(y2 - y1, segLen)
                };
            }
        }
        return null;
    }

    const markingDelta = RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT;

    function addTransverseBar(pt, latMin, latMax, thickness, yOff = markingDelta) {
        if (!pt || latMax <= latMin) return;
        const rightX = -Math.cos(pt.heading), rightZ = Math.sin(pt.heading);
        const fwdX = Math.sin(pt.heading), fwdZ = Math.cos(pt.heading);
        const cx = pt.x + rightX * ((latMin + latMax) * 0.5);
        const cz = pt.z + rightZ * ((latMin + latMax) * 0.5);
        const halfSpan = (latMax - latMin) * 0.5;
        const halfT = thickness * 0.5;
        const x1 = cx - rightX * halfSpan, z1 = cz - rightZ * halfSpan;
        const x2 = cx + rightX * halfSpan, z2 = cz + rightZ * halfSpan;
        // createSlopedQuadGeo(x1,y,z1, x2,y,z2, halfW) uses lateral vector (-dz/len, dx/len) = (fwdX, fwdZ)
        const g = createSlopedQuadGeo(
            x1 - fwdX * 0, pt.y + yOff, z1 - fwdZ * 0,
            x2, pt.y + yOff, z2,
            halfT, 0
        );
        if (g) lineGeos.push(g);
    }

    function addDashedTransverseLine(pt, latMin, latMax, thickness = 0.14, yOff = markingDelta) {
        if (!pt || latMax <= latMin) return;
        const span = latMax - latMin;
        const dashW = 0.55, gapW = 0.55, step = dashW + gapW;
        for (let off = latMin; off + 0.25 <= latMax; off += step) {
            const endOff = Math.min(latMax, off + dashW);
            addTransverseBar(pt, off, endOff, thickness, yOff);
        }
    }

    function getCrossRoadInfo(fromNode, toNode, heading) {
        let maxCrossHalfW = 0;
        let touchesMainRoad = false;
        const curDirX = Math.sin(heading), curDirZ = Math.cos(heading);
        const checkNeighbor = (otherId, edgeObj) => {
            if (!otherId || otherId === fromNode.id || !roadGraph.has(otherId)) return;
            const on = roadGraph.get(otherId);
            const dx = on.x - toNode.x, dz = on.z - toNode.z;
            const l = Math.hypot(dx, dz) || 1;
            const cross = Math.abs((dx / l) * curDirZ - (dz / l) * curDirX);
            const hw = ((edgeObj && edgeObj.width) ? edgeObj.width : 7.0) * 0.5;
            if (cross > 0.38) {
                if (hw > maxCrossHalfW) maxCrossHalfW = hw;
            }
            if (edgeObj && ['primary', 'secondary', 'tertiary'].includes(edgeObj.highway)) {
                touchesMainRoad = true;
            }
        };
        (toNode.neighbors || []).forEach(ne => checkNeighbor(ne.to, ne));
        (toNode.incoming || []).forEach(inc => {
            if (!inc || inc.from === fromNode.id) return;
            const inNd = roadGraph.get(inc.from);
            const inEdge = inNd ? (inNd.neighbors || []).find(e => e.to === toNode.id) : null;
            checkNeighbor(inc.from, inEdge || { width: 7.0, highway: inc.highway });
        });
        return { crossHalfW: Math.min(6.0, maxCrossHalfW), touchesMainRoad };
    }

    roadGraph.forEach((fromNode) => {
        fromNode.neighbors.forEach((edge) => {
            const toNode = roadGraph.get(edge.to);
            if (!toNode) return;
            if (['motorway', 'motorway_link', 'trunk'].includes(edge.highway)) return;
            const heading = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);

            let isExitOverride = false;
            if (!edge.turnMovements || edge.turnMovements.length === 0) {
                for (let z = 0; z < exitZones.length; z++) {
                    const ez = exitZones[z];
                    if (
                        ['service', 'unclassified', 'residential', 'secondary_link', 'primary_link', 'tertiary_link', 'motorway_link'].includes(edge.highway) &&
                        Math.hypot(toNode.x - ez.x, toNode.z - ez.z) < ez.radius &&
                        ez.matchHeading(heading)
                    ) {
                        edge.turnMovements = ez.movements;
                        edge.isWayEnd = true;
                        isExitOverride = true;
                        break;
                    }
                }
            } else {
                for (let z = 0; z < exitZones.length; z++) {
                    const ez = exitZones[z];
                    if (Math.hypot(toNode.x - ez.x, toNode.z - ez.z) < ez.radius && ez.matchHeading(heading)) {
                        isExitOverride = true;
                        break;
                    }
                }
            }

            const totalBranches = (toNode.neighbors ? toNode.neighbors.length : 0) + (toNode.incoming ? toNode.incoming.length : 0);
            const isSignalNode = typeof nodeSigns !== 'undefined' && nodeSigns.get(String(edge.to)) === 'signal';

            if (!edge.turnMovements || edge.turnMovements.length === 0) {
                edge.resolvedTurnLanes = null;
                if (isSignalNode && edge.len >= 6.0 && PUBLIC_CROSS_ROADS.has(edge.highway)) {
                    const crossInfo = getCrossRoadInfo(fromNode, toNode, heading);
                    const chain = traceApproachChain(fromNode, toNode, edge, 20);
                    const stopDist = Math.min(chain.totalLen - 1.0, Math.max(4.5, crossInfo.crossHalfW + 3.0));
                    const stopPt = sampleApproachAt(chain, stopDist);
                    if (stopPt && !placedStopSpots.some(s => Math.hypot(s.x - stopPt.x, s.z - stopPt.z) < 8 && Math.abs(normalizeAngle(s.h - stopPt.heading)) < 0.6)) {
                        placedStopSpots.push({ x: stopPt.x, z: stopPt.z, h: stopPt.heading });
                        const halfW = (edge.width || 6.0) * 0.5;
                        const { minR, maxR } = getApproachBand(edge);
                        const safeMinR = Math.max(-halfW + 0.35, minR);
                        const safeMaxR = Math.min(halfW - 0.35, maxR);
                        addTransverseBar(stopPt, safeMinR, safeMaxR, 0.45, markingDelta);
                        const furt1 = Math.max(1.5, crossInfo.crossHalfW + 0.3);
                        const furt2 = Math.min(stopDist - 1.1, furt1 + 2.3);
                        if (furt2 - furt1 >= 1.2) {
                            addDashedTransverseLine(sampleApproachAt(chain, furt1), safeMinR, safeMaxR, 0.14, markingDelta);
                            addDashedTransverseLine(sampleApproachAt(chain, furt2), safeMinR, safeMaxR, 0.14, markingDelta);
                        }
                    }
                }
                return;
            }
            edge.resolvedTurnLanes = edge.turnMovements.map(m => m.map(normalizeMovementToken).filter(Boolean).join(';'));

            if (!edge.isWayEnd && totalBranches < 3) return;
            if (edge.len < 3.0) return;

            const crossInfo = getCrossRoadInfo(fromNode, toNode, heading);
            const chain = traceApproachChain(fromNode, toNode, edge, 34);

            // Durma çizgisi (Haltlinie): yalnızca gerçek trafik ışığı veya STOP levhası düğümünde
            const isStopSignNode = typeof nodeSigns !== 'undefined' && nodeSigns.get(String(edge.to)) === 'stop';
            const isCrossingNode = Array.isArray(crossingNodes) && crossingNodes.some(cn => Math.hypot(cn.x - toNode.x, cn.z - toNode.z) < 18);
            const hasStopLine = (isSignalNode || isStopSignNode) && chain.totalLen >= 5.5;
            const stopDist = Math.min(Math.max(3.0, chain.totalLen - 1.5), Math.max(4.5, crossInfo.crossHalfW + 3.2));
            // Yön okları: durma çizgisinin 4.0 m gerisinde; durma çizgisi yoksa kavşak ucunun 5.5 m gerisinde
            if (chain.totalLen < 7.0) return;
            let arrowDist = hasStopLine ? (stopDist + 4.0) : 5.5;
            if (arrowDist > chain.totalLen - 2.5) arrowDist = chain.totalLen * 0.5;

            const arrowPt = sampleApproachAt(chain, arrowDist);
            if (!arrowPt) return;
            if (placedArrowSpots.some(s => Math.hypot(s.x - arrowPt.x, s.z - arrowPt.z) < 16 && Math.abs(normalizeAngle(s.h - arrowPt.heading)) < 0.6)) return;
            placedArrowSpots.push({ x: arrowPt.x, z: arrowPt.z, h: arrowPt.heading });

            const count = edge.turnMovements.length;
            const halfW = (edge.width || 5.0) * 0.5;
            const { minR, maxR } = getApproachBand(edge);
            const safeMinR = Math.max(-halfW + 0.35, minR);
            const safeMaxR = Math.min(halfW - 0.35, maxR);
            const laneW = Math.max(0.8, (safeMaxR - safeMinR) / count);
            const arrowScaleX = Math.min(1.0, (laneW * 0.76) / 1.35);
            const arrowScaleZ = Math.min(1.0, Math.max(0.55, arrowScaleX));
            const rightX = -Math.cos(arrowPt.heading), rightZ = Math.sin(arrowPt.heading);
            const yPos = arrowPt.y + markingDelta;

            for (let idx = 0; idx < count; idx++) {
                const rOff = safeMinR + laneW * (idx + 0.5);
                const mat = getLaneArrowMaterial(edge.turnMovements[idx]);
                if (mat) {
                    const m = new THREE.Mesh(laneArrowGeo, mat);
                    m.rotation.order = 'YXZ';
                    m.scale.set(arrowScaleX, 1, arrowScaleZ);
                    m.position.set(arrowPt.x + rightX * rOff, yPos, arrowPt.z + rightZ * rOff);
                    m.rotation.set(arrowPt.pitch, arrowPt.heading, 0);
                    m.renderOrder = 3;
                    getMapSceneGroup().add(m);
                }
            }

            if (hasStopLine) {
                const stopPt = sampleApproachAt(chain, stopDist);
                if (stopPt && !placedStopSpots.some(s => Math.hypot(s.x - stopPt.x, s.z - stopPt.z) < 8 && Math.abs(normalizeAngle(s.h - stopPt.heading)) < 0.6)) {
                    placedStopSpots.push({ x: stopPt.x, z: stopPt.z, h: stopPt.heading });
                    // 1. Durma Çizgisi (Haltlinie — Zeichen 294, 0.45 m kalınlık)
                    addTransverseBar(stopPt, safeMinR, safeMaxR, 0.45, markingDelta);

                    // 2. Yaya / Bisiklet Geçidi Kesikli Çizgileri (Furt — yalnızca gerçek ışıklı kavşak veya OSM crossing)
                    if (isSignalNode || isCrossingNode) {
                        const furt1 = Math.max(1.5, crossInfo.crossHalfW + 0.35);
                        const furt2 = Math.min(stopDist - 1.1, furt1 + 2.3);
                        if (furt2 - furt1 >= 1.1) {
                            addDashedTransverseLine(sampleApproachAt(chain, furt1), safeMinR, safeMaxR, 0.14, markingDelta);
                            addDashedTransverseLine(sampleApproachAt(chain, furt2), safeMinR, safeMaxR, 0.14, markingDelta);
                        }
                    }

                    // 3. Şerit Ayırıcı Düz Çizgi (Fahrstreifenbegrenzung — Zeichen 295, durma çizgisinden geriye 15 m)
                    if (count >= 2) {
                        const divEnd = Math.min(chain.totalLen - 0.5, stopDist + 15.0);
                        for (let idx = 0; idx < count - 1; idx++) {
                            const sOff = safeMinR + laneW * (idx + 1);
                            const stepM = 2.5;
                            for (let d = stopDist; d < divEnd - 0.3; d += stepM) {
                                const dNext = Math.min(divEnd, d + stepM);
                                const pA = sampleApproachAt(chain, dNext);
                                const pB = sampleApproachAt(chain, d);
                                if (pA && pB) {
                                    const lg = createSlopedQuadGeo(pA.x, pA.y + markingDelta, pA.z, pB.x, pB.y + markingDelta, pB.z, 0.075, sOff);
                                    if (lg) lineGeos.push(lg);
                                }
                            }
                        }
                    }
                }
            } else if (count >= 2) {
                const divStart = Math.max(2.0, arrowDist - 6.0);
                const divEnd = Math.min(chain.totalLen - 0.5, arrowDist + 7.5);
                for (let idx = 0; idx < count - 1; idx++) {
                    const sOff = safeMinR + laneW * (idx + 1);
                    const pA = sampleApproachAt(chain, divEnd);
                    const pB = sampleApproachAt(chain, divStart);
                    if (pA && pB) {
                        const lg = createSlopedQuadGeo(pA.x, pA.y + markingDelta, pA.z, pB.x, pB.y + markingDelta, pB.z, 0.065, sOff);
                        if (lg) lineGeos.push(lg);
                    }
                }
            }
        });
    });

    roadGraph.forEach((fromNode) => {
        fromNode.neighbors.forEach((edge) => {
            if (edge.turnMovements) return;
            const toNode = roadGraph.get(edge.to);
            if (!toNode) return;
            const heading = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
            const mx = (fromNode.x + toNode.x) * 0.5, mz = (fromNode.z + toNode.z) * 0.5;
            const yMid = (edge.y1 !== undefined && edge.y2 !== undefined) ? (edge.y1 + edge.y2) * 0.5 : (edge.yOffset || RENDER_LAYERS.ASPHALT);

            if (edge.isTrueEinbahn && edge.highway !== 'service' && edge.highway !== 'motorway' && edge.len >= 12) {
                const g = onewayArrowGeo.clone();
                g.rotateY(heading); g.translate(mx, yMid + markingDelta, mz);
                onewayGeos.push(g);
                return;
            }
            if (edge.highway === 'service' && edge.len >= 5) {
                const rightX = -Math.cos(heading), rightZ = Math.sin(heading);
                const sideOff = edge.isOneway ? 0 : (edge.width || 5) * 0.24;
                const px = mx + rightX * sideOff, pz = mz + rightZ * sideOff;
                if (placedServiceSpots.some(s => Math.hypot(s.x - px, s.z - pz) < 14 && Math.abs(normalizeAngle(s.h - heading)) < 0.6)) return;
                placedServiceSpots.push({ x: px, z: pz, h: heading });

                const g = onewayArrowGeo.clone();
                g.scale(0.55, 1, 0.55); g.rotateY(heading);
                g.translate(px, yMid + markingDelta, pz);
                onewayGeos.push(g);
            }
        });
    });

    const mergedLines = mergeBufferGeometries(lineGeos);
    if (mergedLines) { const lm = new THREE.Mesh(mergedLines, laneLineMat); lm.renderOrder = 3; getMapSceneGroup().add(lm); }
    const mergedOneway = mergeBufferGeometries(onewayGeos);
    if (mergedOneway) { const om = new THREE.Mesh(mergedOneway, onewayArrowMat); om.renderOrder = 3; getMapSceneGroup().add(om); }
}

// Kavisli (S-eğrisi) daralan/genişleyen asfalt ve dış çizgi geometrisi üretici
function createCurvedStripGeometries(p1, p2, heading, innerOffset, widthFn, y1, sideSign = 1, steps = 10, withOuterLine = false, y2 = y1) {
    const dx = p2.x - p1.x, dz = p2.z - p1.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return { asphalt: null, line: null };

    const dirX = dx / len, dirZ = dz / len;
    const rightX = -Math.cos(heading), rightZ = Math.sin(heading);

    const aPos = [], aNorm = [], aUv = [];
    const lPos = [], lNorm = [], lUv = [];

    function pushQuad(posArr, normArr, uvArr, ax, az, bx, bz, cx, cz, dx2, dz2, y0, y1s) {
        pushUpwardTriSloped(posArr, ax, y0, az, bx, y0, bz, cx, y1s, cz);
        pushUpwardTriSloped(posArr, bx, y0, bz, dx2, y1s, dz2, cx, y1s, cz);
        for (let k = 0; k < 6; k++) { normArr.push(0, 1, 0); uvArr.push(0, 0); }
    }

    const flip = sideSign < 0;
    const edgeLineW = 0.14;

    for (let s = 0; s < steps; s++) {
        const d0 = (s / steps) * len;
        const d1 = ((s + 1) / steps) * len;
        const y0 = y1 + (y2 - y1) * (d0 / len);
        const y1s = y1 + (y2 - y1) * (d1 / len);
        const w0 = Math.max(0, widthFn(d0));
        const w1 = Math.max(0, widthFn(d1));
        if (w0 <= 0.02 && w1 <= 0.02) continue;

        const bx0 = p1.x + dirX * d0, bz0 = p1.z + dirZ * d0;
        const bx1 = p1.x + dirX * d1, bz1 = p1.z + dirZ * d1;

        const inOff0 = innerOffset * sideSign;
        const outOff0 = (innerOffset + w0) * sideSign;
        const outOff1 = (innerOffset + w1) * sideSign;

        const in0x = bx0 + rightX * inOff0, in0z = bz0 + rightZ * inOff0;
        const out0x = bx0 + rightX * outOff0, out0z = bz0 + rightZ * outOff0;
        const in1x = bx1 + rightX * inOff0, in1z = bz1 + rightZ * inOff0;
        const out1x = bx1 + rightX * outOff1, out1z = bz1 + rightZ * outOff1;

        pushQuad(aPos, aNorm, aUv, in0x, in0z, out0x, out0z, in1x, in1z, out1x, out1z, y0, y1s, flip);

        if (withOuterLine) {
            const li0x = bx0 + rightX * ((innerOffset + Math.max(0, w0 - edgeLineW)) * sideSign);
            const li0z = bz0 + rightZ * ((innerOffset + Math.max(0, w0 - edgeLineW)) * sideSign);
            const li1x = bx1 + rightX * ((innerOffset + Math.max(0, w1 - edgeLineW)) * sideSign);
            const li1z = bz1 + rightZ * ((innerOffset + Math.max(0, w1 - edgeLineW)) * sideSign);
            const markingOffset = RENDER_LAYERS.MARKINGS - RENDER_LAYERS.FILLET;
            pushQuad(lPos, lNorm, lUv, li0x, li0z, out0x, out0z, li1x, li1z, out1x, out1z, y0 + markingOffset, y1s + markingOffset, flip);
        }
    }

    let asphalt = null, line = null;
    if (aPos.length > 0) {
        asphalt = new THREE.BufferGeometry();
        asphalt.setAttribute('position', new THREE.Float32BufferAttribute(aPos, 3));
        asphalt.setAttribute('normal', new THREE.Float32BufferAttribute(aNorm, 3));
        asphalt.setAttribute('uv', new THREE.Float32BufferAttribute(aUv, 2));
    }
    if (lPos.length > 0) {
        line = new THREE.BufferGeometry();
        line.setAttribute('position', new THREE.Float32BufferAttribute(lPos, 3));
        line.setAttribute('normal', new THREE.Float32BufferAttribute(lNorm, 3));
        line.setAttribute('uv', new THREE.Float32BufferAttribute(lUv, 2));
    }
    return { asphalt, line };
}

// Yollarda şerit sayısı/genişlik değişen düğümlere kavisli asfalt geçişi ekler
function buildWidthTransitionTapers(extraAsphaltGeos, extraMarkingGeos) {
    const smoothS = u => {
        const t = Math.max(0, Math.min(1, u));
        return t * t * (3 - 2 * t);
    };
    const isElevatedEdge = edge => Boolean(edge.isBridge) || Math.max(
        Math.abs(edge.y1 ?? edge.yOffset ?? 0),
        Math.abs(edge.y2 ?? edge.yOffset ?? 0)
    ) > 0.75;

    roadGraph.forEach((node) => {
        if (!node.incoming || node.incoming.length === 0 || node.neighbors.length === 0) return;

        node.incoming.forEach((inc) => {
            if (!drivableTypes.includes(inc.highway) || inc.highway === 'service') return;
            const prevNode = roadGraph.get(inc.from);
            if (!prevNode) return;
            const prevEdge = prevNode.neighbors.find(n => n.to === node.id);
            if (!prevEdge) return;

            const inH = Math.atan2(node.x - prevNode.x, node.z - prevNode.z);

            node.neighbors.forEach((nextEdge) => {
                if (nextEdge.to === inc.from || !drivableTypes.includes(nextEdge.highway) || nextEdge.highway === 'service') return;
                const nextNode = roadGraph.get(nextEdge.to);
                if (!nextNode) return;

                const outH = Math.atan2(nextNode.x - node.x, nextNode.z - node.z);
                if (Math.abs(normalizeAngle(outH - inH)) > 0.45) return;

                const wDiff = prevEdge.width - nextEdge.width;
                if (Math.abs(wDiff) < 0.6) return;
                const halfDiff = Math.abs(wDiff) * 0.5;
                const filletOffset = RENDER_LAYERS.FILLET - RENDER_LAYERS.ASPHALT;
                const getEdgeY = (edge, endpoint) =>
                    (edge[endpoint] ?? edge.yOffset ?? RENDER_LAYERS.ASPHALT) + filletOffset;

                const isAutobahnLaneDrop = wDiff > 0 &&
                    ['motorway', 'trunk'].includes(prevEdge.highway) &&
                    prevEdge.highway === nextEdge.highway &&
                    prevEdge.isOneway && nextEdge.isOneway &&
                    prevEdge.totalLanes > nextEdge.totalLanes;
                const isMotorwayWidthChange = prevEdge.highway === 'motorway' || nextEdge.highway === 'motorway';
                const hasSlope = edge => Math.abs(
                    (edge.y1 ?? edge.yOffset ?? 0) - (edge.y2 ?? edge.yOffset ?? 0)
                ) > 0.15;
                const isBridgeTransition = isElevatedEdge(prevEdge) || isElevatedEdge(nextEdge) ||
                    hasSlope(prevEdge) || hasSlope(nextEdge);
                const taperWidth = isMotorwayWidthChange ? Math.abs(wDiff) : halfDiff;
                if (isAutobahnLaneDrop) {
                    const laneWidth = Math.max(3.0, nextEdge.width / Math.max(1, nextEdge.totalLanes));
                    const taperLen = isBridgeTransition ? 32 : 45;
                    const baseHalf = nextEdge.width * 0.5;
                    const visited = new Set([node.id]);
                    let taperEdge = nextEdge;
                    let taperFrom = node;
                    let taperDistance = 0;

                    while (taperEdge && taperDistance < taperLen) {
                        const taperTo = roadGraph.get(taperEdge.to);
                        if (!taperTo || visited.has(taperTo.id)) break;
                        const segmentLen = Math.min(taperEdge.len, taperLen - taperDistance);
                        const segmentHeading = Math.atan2(taperTo.x - taperFrom.x, taperTo.z - taperFrom.z);
                        const segmentT = segmentLen / Math.max(0.1, taperEdge.len);
                        const segmentEnd = segmentLen < taperEdge.len - 1e-4
                            ? { x: taperFrom.x + (taperTo.x - taperFrom.x) * segmentT, z: taperFrom.z + (taperTo.z - taperFrom.z) * segmentT }
                            : taperTo;
                        const stripWidth = d => laneWidth * (1 - smoothS((taperDistance + d) / taperLen));
                        const segmentY1 = getEdgeY(taperEdge, 'y1');
                        const segmentY2 = segmentY1 + (getEdgeY(taperEdge, 'y2') - segmentY1) * segmentT;
                        const strip = createCurvedStripGeometries(
                            taperFrom, segmentEnd, segmentHeading, baseHalf, stripWidth, segmentY1, 1, 12, false, segmentY2
                        );
                        if (strip.asphalt) extraAsphaltGeos.push(strip.asphalt);

                        const edgeY1 = getEdgeY(taperEdge, 'y1') + RENDER_LAYERS.ASPHALT - RENDER_LAYERS.FILLET;
                        const edgeY2 = getEdgeY(taperEdge, 'y2') + RENDER_LAYERS.ASPHALT - RENDER_LAYERS.FILLET;
                        const dx = taperTo.x - taperFrom.x, dz = taperTo.z - taperFrom.z;
                        for (let d = 0; d + 3 <= segmentLen; d += 4.5) {
                            const dashLen = Math.min(3, segmentLen - d);
                            const t0 = d / taperEdge.len, t1 = (d + dashLen) / taperEdge.len;
                            const dash = createSlopedQuadGeo(
                                taperFrom.x + dx * t0, edgeY1 + (edgeY2 - edgeY1) * t0 + (RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT),
                                taperFrom.z + dz * t0,
                                taperFrom.x + dx * t1, edgeY1 + (edgeY2 - edgeY1) * t1 + (RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT),
                                taperFrom.z + dz * t1,
                                0.11, baseHalf
                            );
                            if (dash) extraMarkingGeos.push(dash);
                        }

                        taperDistance += segmentLen;
                        visited.add(taperTo.id);
                        if (taperDistance >= taperLen || segmentLen < taperEdge.len - 1e-4) break;
                        const nextSegment = taperTo.neighbors.find(candidate =>
                            candidate.highway === nextEdge.highway &&
                            candidate.totalLanes === nextEdge.totalLanes &&
                            candidate.to !== taperFrom.id
                        );
                        if (!nextSegment) break;
                        const followingNode = roadGraph.get(nextSegment.to);
                        if (!followingNode) break;
                        const followingHeading = Math.atan2(followingNode.x - taperTo.x, followingNode.z - taperTo.z);
                        if (Math.abs(normalizeAngle(followingHeading - segmentHeading)) > 0.2) break;
                        taperFrom = taperTo;
                        taperEdge = nextSegment;
                    }
                    return;
                }

                const maxTaper = isBridgeTransition
                    ? 32
                    : ((prevEdge.highway === 'motorway' || nextEdge.highway === 'motorway') ? 45 : 26);
                const taperSides = isBridgeTransition
                    ? [-1, 1]
                    : (isMotorwayWidthChange ? [1] : [-1, 1]);
                if (wDiff > 0 && nextEdge.len >= 4) {
                    const taperLen = Math.min(maxTaper, nextEdge.len);
                    const baseHalf = nextEdge.width * 0.5;
                    const fn = (d) => d >= taperLen ? 0 : taperWidth * smoothS(1 - d / taperLen);
                    taperSides.forEach(side => {
                        const res = createCurvedStripGeometries(
                            node, nextNode, outH, baseHalf, fn, getEdgeY(nextEdge, 'y1'), side, 12, false, getEdgeY(nextEdge, 'y2')
                        );
                        if (res.asphalt) extraAsphaltGeos.push(res.asphalt);
                    });
                } else if (wDiff < 0 && prevEdge.len >= 4) {
                    const taperLen = Math.min(maxTaper, prevEdge.len);
                    const baseHalf = prevEdge.width * 0.5;
                    const startD = prevEdge.len - taperLen;
                    const fn = (d) => d <= startD ? 0 : taperWidth * smoothS((d - startD) / taperLen);
                    taperSides.forEach(side => {
                        const res = createCurvedStripGeometries(
                            prevNode, node, inH, baseHalf, fn, getEdgeY(prevEdge, 'y1'), side, 12, false, getEdgeY(prevEdge, 'y2')
                        );
                        if (res.asphalt) extraAsphaltGeos.push(res.asphalt);
                    });
                }
            });
        });
    });
}

// Otoban Giriş/Çıkış Şeritleri (Kavisli), 300/200/100m Zeichen 450, Ausfahrt ve Leitpfosten
function populateAutobahnSigns() {
    const placedAutoSigns = [], extraAsphaltGeos = [], extraMarkingGeos = [];
    const smoothS = u => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, u)));

    function getAutoRightCurb(x, z, heading, roadHalfW, baseOut = 1.6) {
        const rightX = -Math.cos(heading), rightZ = Math.sin(heading);
        for (let extra = baseOut; extra <= 7.5; extra += 0.9) {
            const cx = x + rightX * (roadHalfW + extra);
            const cz = z + rightZ * (roadHalfW + extra);
            if (!isOnGroundRoad(cx, cz, 0.55) && !isInsideAnyBuilding(cx, cz, 0.5)) return { x: cx, z: cz };
        }
        return getStrictCurbPos(x, z, heading, roadHalfW, baseOut);
    }

    function tryPlaceAutoSign(x, z, heading, roadHalfW, type, val, minDist = 85) {
        const curb = getAutoRightCurb(x, z, heading, roadHalfW, 1.6);
        const tooClose = placedAutoSigns.some(
            s => s.type === type && Math.hypot(s.x - curb.x, s.z - curb.z) < minDist && Math.abs(normalizeAngle(s.h - heading)) < 0.75
        );
        if (tooClose) return;
        placedAutoSigns.push({ x: curb.x, z: curb.z, h: heading, type });

        const preferElev = ['autobahn', 'autobahn_end', 'kraftfahrstrasse', 'kraftfahrstrasse_end', 'ausfahrt', 'ausfahrt_300', 'ausfahrt_200', 'ausfahrt_100', 'richt_130'].includes(type);
        const rInfo = findNearestRoadInfo(x, z, '', preferElev);
        const roadY = rInfo && Number.isFinite(rInfo.y) ? rInfo.y : 0;
        const az = ((180 - (heading * 180) / Math.PI) % 360 + 360) % 360;
        addSign3DToScene(curb.x, curb.z, type, val, az, null, roadY);
        if (['autobahn', 'autobahn_end', 'ausfahrt', 'ausfahrt_300', 'ausfahrt_200', 'ausfahrt_100', 'richt_130', 'speed_end'].includes(type)) {
            hamburgPrioritySigns.push({ x: curb.x, z: curb.z, type, nr: 'AUTO_AB', azimut: az });
        }
    }

    function isInsideAutobahnLaneZone(x, z, zone) {
        const dx = zone.x2 - zone.x1, dz = zone.z2 - zone.z1;
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 0.01) return false;
        const t = ((x - zone.x1) * dx + (z - zone.z1) * dz) / lenSq;
        if (t < 0 || t > 1) return false;
        const len = Math.sqrt(lenSq);
        const rightX = -dz / len, rightZ = dx / len;
        const lateral = (x - (zone.x1 + dx * t)) * rightX + (z - (zone.z1 + dz * t)) * rightZ;
        const rightExtra = Math.max(zone.extraW || 0, zone.hasAuxRightLane ? 3.2 : 0);
        return lateral >= -zone.baseHalfW && lateral <= zone.baseHalfW + rightExtra;
    }

    function addSolidLaneSeparator(p1, p2, y1, y2, latOff, lineLen) {
        const dx = p2.x - p1.x, dz = p2.z - p1.z;
        const len = Math.hypot(dx, dz);
        const drawLen = Math.min(len, Math.max(0, lineLen));
        if (len < 0.1 || drawLen < 0.1) return;
        const t = drawLen / len;
        const markOffset = RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT + 0.001;
        const line = createSlopedQuadGeo(
            p1.x, y1 + markOffset, p1.z,
            p1.x + dx * t, y1 + (y2 - y1) * t + markOffset, p1.z + dz * t,
            0.14, latOff
        );
        if (line) extraMarkingGeos.push(line);
    }

    function buildAuxiliaryStrip(p1, p2, heading, baseHalfW, extraW, yOff, widthFn, isForkEnd = false, solidSeparatorLen = 0, edgeY1 = yOff, edgeY2 = edgeY1) {
        const dx = p2.x - p1.x, dz = p2.z - p1.z;
        const len = Math.hypot(dx, dz);
        if (len < 1.5) return;
        const dirX = dx / len, dirZ = dz / len;
        const rightX = -Math.cos(heading), rightZ = Math.sin(heading);

        const res = createCurvedStripGeometries(p1, p2, heading, baseHalfW, widthFn, edgeY1 - 0.001, 1, Math.max(6, Math.min(16, Math.ceil(len / 4))), true, edgeY2 - 0.001);
        if (res.asphalt) extraAsphaltGeos.push(res.asphalt);
        if (res.line) extraMarkingGeos.push(res.line);

        const solidLen = Math.min(len, Math.max(0, solidSeparatorLen));
        if (solidLen > 0) addSolidLaneSeparator(p1, p2, edgeY1, edgeY2, baseHalfW, solidLen);
        const markOffset = RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT;
        for (let d = solidLen > 0 ? solidLen : 1.0; d + 3.0 <= len; d += 6.0) {
            if (widthFn(d + 1.5) < extraW * 0.45) continue;
            const t0 = d / len, t1 = (d + 3.0) / len;
            const dash = createSlopedQuadGeo(
                p1.x + dirX * d, edgeY1 + (edgeY2 - edgeY1) * t0 + markOffset, p1.z + dirZ * d,
                p1.x + dirX * (d + 3.0), edgeY1 + (edgeY2 - edgeY1) * t1 + markOffset, p1.z + dirZ * (d + 3.0),
                0.14, baseHalfW
            );
            extraMarkingGeos.push(dash);
        }

        if (isForkEnd) {
            const count = Math.min(6, Math.max(3, Math.floor(len / 3.0)));
            for (let k = 0; k < count; k++) {
                const t = 1.0 - (k + 0.5) / (count + 1);
                const bar = new THREE.PlaneGeometry(1.6, 0.32);
                bar.rotateX(-Math.PI / 2); bar.rotateY(heading + 0.55);
                bar.translate(p1.x + dx * t + rightX * (baseHalfW + 0.9), yOff + markOffset, p1.z + dz * t + rightZ * (baseHalfW + 0.9));
                extraMarkingGeos.push(bar);
            }
        }
    }

    roadGraph.forEach((fromNode) => {
        fromNode.neighbors.forEach((edge) => {
            const toNode = roadGraph.get(edge.to);
            if (!toNode || edge.len < 6) return;
            const heading = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
            const fwdX = Math.sin(heading), fwdZ = Math.cos(heading);
            const halfW = (edge.width || 6.0) * 0.5;

            const fromHasMotorway = fromNode.allWays.has('motorway');
            const toHasMotorway = toNode.allWays.has('motorway');
            const fromIsCity = [...fromNode.allWays].some(w => !['motorway', 'motorway_link'].includes(w));
            const toIsCity = [...toNode.allWays].some(w => !['motorway', 'motorway_link'].includes(w));

            if (edge.highway === 'motorway_link' && !fromHasMotorway) {
                edge.maxspeed = Math.min(edge.maxspeed || 80, 80);
                if (fromIsCity) {
                    const sx = fromNode.x + fwdX * Math.min(8, edge.len * 0.35);
                    const sz = fromNode.z + fwdZ * Math.min(8, edge.len * 0.35);
                    tryPlaceAutoSign(sx, sz, heading, halfW, 'autobahn', '', 65);
                    tryPlaceAutoSign(sx + fwdX * 5.5, sz + fwdZ * 5.5, heading, halfW, 'speed', String(edge.maxspeed), 65);
                }
            }

            if (edge.highway === 'motorway_link' && fromHasMotorway) {
                edge.maxspeed = Math.min(edge.maxspeed || 60, 60);
                const dAus = Math.min(26, edge.len * 0.55);
                const dSpd = Math.min(38, edge.len * 0.80);
                tryPlaceAutoSign(fromNode.x + fwdX * dAus, fromNode.z + fwdZ * dAus, heading, halfW, 'ausfahrt', '', 70);
                tryPlaceAutoSign(fromNode.x + fwdX * dSpd, fromNode.z + fwdZ * dSpd, heading, halfW, 'speed', String(edge.maxspeed), 70);
            }
            if (edge.highway === 'motorway_link' && toIsCity && !toHasMotorway) {
                const ex = toNode.x - fwdX * Math.min(10, edge.len * 0.35);
                const ez = toNode.z - fwdZ * Math.min(10, edge.len * 0.35);
                tryPlaceAutoSign(ex, ez, heading, halfW, 'autobahn_end', '', 70);
                tryPlaceAutoSign(ex + fwdX * 4.5, ez + fwdZ * 4.5, heading, halfW, 'speed', '50', 70);
            }

            if (edge.highway === 'motorway') {
                const lim = edge.maxspeed || 130;
                const signType = lim >= 130 ? 'richt_130' : 'speed';
                const mx = (fromNode.x + toNode.x) * 0.5, mz = (fromNode.z + toNode.z) * 0.5;
                const signHalfW = halfW + (edge.hasAuxRightLane ? 3.2 : 0);
                tryPlaceAutoSign(mx, mz, heading, signHalfW, signType, String(lim), fromNode.allWays.has('motorway_link') ? 55 : 210);
            }
        });
    });

    // Çıkış (Ausfahrt): 160m Yavaşlama Şeridi; 100/200/300m Zeichen 450 yavaşlama şeridi başlangıcından (0 m) geriye sayar
    const DECEL_LEN = 160, TAPER_LEN = 40;
    function traceBackExit(exitNode) {
        const targets = [
            { dist: DECEL_LEN + 100, type: 'ausfahrt_100' },
            { dist: DECEL_LEN + 200, type: 'ausfahrt_200' },
            { dist: DECEL_LEN + 300, type: 'ausfahrt_300' }
        ];
        let currNode = exitNode, walked = 0, tIdx = 0;
        const visited = new Set([currNode.id]);

        const outAuto = exitNode.neighbors.find(e => e.highway === 'motorway');

        while (walked < DECEL_LEN + 340) {
            const incList = (currNode.incoming || []).filter(inc => inc.highway === 'motorway' && !visited.has(inc.from));
            if (incList.length === 0) break;
            const prevNode = roadGraph.get(incList[0].from);
            if (!prevNode) break;
            visited.add(prevNode.id);

            const segDx = currNode.x - prevNode.x, segDz = currNode.z - prevNode.z;
            const segLen = Math.hypot(segDx, segDz);
            if (segLen < 0.5) { currNode = prevNode; continue; }
            const heading = Math.atan2(segDx, segDz);
            const edgeObj = prevNode.neighbors.find(n => n.to === currNode.id);
            const baseHalfW = ((edgeObj && edgeObj.width) ? edgeObj.width : 7.5) * 0.5;
            const outLanes = (outAuto && outAuto.totalLanes)
                ? outAuto.totalLanes
                : Math.max(3, (edgeObj && edgeObj.totalLanes) || 0);
            const hasNativeDecel = !!(edgeObj && (edgeObj.hasAuxRightLane || (outAuto && edgeObj.totalLanes > outLanes)));
            const extraW = hasNativeDecel ? 0 : 3.2;

            if (walked < DECEL_LEN) {
                if (!hasNativeDecel) {
                    const walkedAtCurr = walked;
                    const widthFn = (dFromPrev) => {
                        const distToExit = walkedAtCurr + (segLen - dFromPrev);
                        if (distToExit >= DECEL_LEN) return 0;
                        if (distToExit <= DECEL_LEN - TAPER_LEN) return extraW;
                        return extraW * smoothS((DECEL_LEN - distToExit) / TAPER_LEN);
                    };
                    buildAuxiliaryStrip(prevNode, currNode, heading, baseHalfW, extraW, RENDER_LAYERS.ASPHALT, widthFn, walked < 22);
                }
                autobahnLaneZones.push({
                    type: 'decel', isNativeLane: !!hasNativeDecel, decelLen: DECEL_LEN,
                    x1: prevNode.x, z1: prevNode.z, x2: currNode.x, z2: currNode.z,
                    heading, baseHalfW,
                    extraW: edgeObj && edgeObj.hasAuxRightLane ? 3.2 : extraW,
                    hasAuxRightLane: !!(edgeObj && edgeObj.hasAuxRightLane), distToExit: walked
                });
            }

            while (tIdx < targets.length && walked + segLen >= targets[tIdx].dist) {
                const frac = (targets[tIdx].dist - walked) / segLen;
                tryPlaceAutoSign(currNode.x - segDx * frac, currNode.z - segDz * frac, heading, baseHalfW, targets[tIdx].type, '', 55);
                tIdx++;
            }
            walked += segLen;
            currNode = prevNode;
        }
    }

    // Giriş (Auffahrt): 240m Hızlanma Şeridi + Rampa Birleşim Boşluğu Doldurma
    const ACCEL_LEN = 240, ACCEL_TAPER_LEN = 55;
    function traceForwardAccel(mergeNode) {
        let currNode = mergeNode, walked = 0;
        const visited = new Set([currNode.id]);

        const prevAutoInc = (mergeNode.incoming || []).find(inc => inc.highway === 'motorway');
        const prevAutoNode = prevAutoInc ? roadGraph.get(prevAutoInc.from) : null;
        const prevAutoEdge = prevAutoNode ? prevAutoNode.neighbors.find(n => n.to === mergeNode.id) : null;
        const firstNext = mergeNode.neighbors.find(e => e.highway === 'motorway');
        if (firstNext) {
            firstNext.solidMergeLen = 18;
            firstNext.hasAccelLane = true;
        }
        const prevLanes = (prevAutoEdge && prevAutoEdge.totalLanes)
            ? prevAutoEdge.totalLanes
            : (firstNext && firstNext.totalLanes ? firstNext.totalLanes : 3);
        const firstIsNative = !!(firstNext && firstNext.hasAuxRightLane) ||
            !!(prevAutoEdge && firstNext && firstNext.totalLanes > prevLanes);

        let lineEndNode = mergeNode;
        let lineEdge = firstNext ? prevAutoEdge : null;
        let lineStartNode = prevAutoNode;
        let remainingSolidLen = 45;
        const lineVisited = new Set([mergeNode.id]);
        while (lineEdge && lineStartNode && remainingSolidLen > 0) {
            if (lineVisited.has(lineStartNode.id)) break;
            lineVisited.add(lineStartNode.id);
            const edgeLen = lineEdge.len || Math.hypot(lineEndNode.x - lineStartNode.x, lineEndNode.z - lineStartNode.z);
            if (edgeLen < 0.1) break;
            const drawLen = Math.min(remainingSolidLen, edgeLen);
            const startT = (edgeLen - drawLen) / edgeLen;
            const edgeY1 = lineEdge.y1 ?? lineEdge.yOffset ?? RENDER_LAYERS.ASPHALT;
            const edgeY2 = lineEdge.y2 ?? lineEdge.yOffset ?? edgeY1;
            const lineStart = {
                x: lineStartNode.x + (lineEndNode.x - lineStartNode.x) * startT,
                z: lineStartNode.z + (lineEndNode.z - lineStartNode.z) * startT
            };
            const lineStartY = edgeY1 + (edgeY2 - edgeY1) * startT;
            addSolidLaneSeparator(
                lineStart, lineEndNode, lineStartY, edgeY2,
                (lineEdge.width || 9.6) * 0.5, drawLen
            );
            remainingSolidLen -= drawLen;
            if (remainingSolidLen <= 0) break;

            const previousIncoming = (lineStartNode.incoming || []).find(
                inc => inc.highway === 'motorway' && !lineVisited.has(inc.from)
            );
            const previousNode = previousIncoming ? roadGraph.get(previousIncoming.from) : null;
            const previousEdge = previousNode
                ? previousNode.neighbors.find(edge => edge.to === lineStartNode.id)
                : null;
            if (!previousNode || !previousEdge) break;
            lineEndNode = lineStartNode;
            lineStartNode = previousNode;
            lineEdge = previousEdge;
        }

        const firstNextNode = firstNext ? roadGraph.get(firstNext.to) : null;
        if (prevAutoNode && prevAutoEdge && firstNext && firstNextNode) {
            const prevHeading = Math.atan2(mergeNode.x - prevAutoNode.x, mergeNode.z - prevAutoNode.z);
            const nextHeading = Math.atan2(firstNextNode.x - mergeNode.x, firstNextNode.z - mergeNode.z);
            const prevRightX = -Math.cos(prevHeading), prevRightZ = Math.sin(prevHeading);
            const nextRightX = -Math.cos(nextHeading), nextRightZ = Math.sin(nextHeading);
            const prevHalfW = (prevAutoEdge.width || 9.6) * 0.5;
            const nextHalfW = (firstNext.width || 9.6) * 0.5;
            const prevLineEnd = {
                x: mergeNode.x + prevRightX * prevHalfW,
                z: mergeNode.z + prevRightZ * prevHalfW
            };
            const nextLineStart = {
                x: mergeNode.x + nextRightX * nextHalfW,
                z: mergeNode.z + nextRightZ * nextHalfW
            };
            const prevY2 = prevAutoEdge.y2 ?? prevAutoEdge.yOffset ?? RENDER_LAYERS.ASPHALT;
            const nextY1 = firstNext.y1 ?? firstNext.yOffset ?? prevY2;
            addSolidLaneSeparator(
                prevLineEnd, nextLineStart, prevY2, nextY1, 0,
                Math.hypot(nextLineStart.x - prevLineEnd.x, nextLineStart.z - prevLineEnd.z)
            );
        }

        (mergeNode.incoming || []).filter(inc => inc.highway === 'motorway_link').forEach(inc => {
            const rNode = roadGraph.get(inc.from);
            if (!rNode || !firstNext) return;
            const rEdge = rNode.neighbors.find(n => n.to === mergeNode.id);
            if (!rEdge || rEdge.len < 3) return;
            const rHeading = Math.atan2(mergeNode.x - rNode.x, mergeNode.z - rNode.z);
            const rHalfW = (rEdge.width || 5.2) * 0.5;
            const targetOuterW = ((firstNext.width || 9.6) * 0.5) +
                ((firstNext.hasAuxRightLane || !firstIsNative) ? 3.2 : 0);
            const flareW = Math.max(0, targetOuterW - rHalfW);
            if (flareW > 0.4) {
                const flareLen = Math.min(38, rEdge.len);
                const startD = rEdge.len - flareLen;
                const fn = (d) => d <= startD ? 0 : flareW * smoothS((d - startD) / flareLen);
                const res = createCurvedStripGeometries(rNode, mergeNode, rHeading, rHalfW, fn, RENDER_LAYERS.FILLET, 1, 8, false);
                if (res.asphalt) extraAsphaltGeos.push(res.asphalt);
            }
        });

        while (walked < ACCEL_LEN) {
            const nextEdge = currNode.neighbors.find(e => e.highway === 'motorway' && !visited.has(e.to));
            if (!nextEdge) break;
            const nextNode = roadGraph.get(nextEdge.to);
            if (!nextNode) break;
            nextEdge.hasAccelLane = true;
            visited.add(nextNode.id);

            const heading = Math.atan2(nextNode.x - currNode.x, nextNode.z - currNode.z);
            const baseHalfW = (nextEdge.width || 7.5) * 0.5;
            const isNative = !!nextEdge.hasAuxRightLane || !!(prevAutoEdge && nextEdge.totalLanes > prevLanes);
            const extraW = isNative ? 0 : 3.2;
            const walkedAtCurr = walked;
            const edgeY1 = nextEdge.y1 ?? nextEdge.yOffset ?? RENDER_LAYERS.ASPHALT;
            const edgeY2 = nextEdge.y2 ?? nextEdge.yOffset ?? edgeY1;
            const solidSeparatorLen = Math.max(0, 18 - walkedAtCurr);

            if (!isNative) {
                const widthFn = (dFromCurr) => {
                    const distFromMerge = walkedAtCurr + dFromCurr;
                    if (distFromMerge >= ACCEL_LEN) return 0;
                    if (distFromMerge <= ACCEL_LEN - ACCEL_TAPER_LEN) return extraW;
                    return extraW * smoothS((ACCEL_LEN - distFromMerge) / ACCEL_TAPER_LEN);
                };
                buildAuxiliaryStrip(
                    currNode, nextNode, heading, baseHalfW, extraW, RENDER_LAYERS.ASPHALT,
                    widthFn, false, solidSeparatorLen, edgeY1, edgeY2
                );
            } else if (nextEdge.hasAuxRightLane) {
                addSolidLaneSeparator(currNode, nextNode, edgeY1, edgeY2, baseHalfW, solidSeparatorLen);
            }

            autobahnLaneZones.push({
                type: 'accel', isNativeLane: isNative, accelLen: ACCEL_LEN,
                x1: currNode.x, z1: currNode.z, x2: nextNode.x, z2: nextNode.z,
                heading, baseHalfW,
                extraW: nextEdge.hasAuxRightLane ? 3.2 : extraW,
                hasAuxRightLane: !!nextEdge.hasAuxRightLane, distFromMerge: walked
            });
            walked += nextEdge.len;
            currNode = nextNode;
        }
    }

    roadGraph.forEach((node) => {
        if (node.allWays.has('motorway')) {
            if (node.neighbors.some(e => e.highway === 'motorway_link')) traceBackExit(node);
            if ((node.incoming || []).some(inc => inc.highway === 'motorway_link')) traceForwardAccel(node);
        }
    });

    buildWidthTransitionTapers(extraAsphaltGeos, extraMarkingGeos);

    const mExtraAsph = mergeBufferGeometries(extraAsphaltGeos);
    if (mExtraAsph) { const ea = new THREE.Mesh(mExtraAsph, new THREE.MeshLambertMaterial({ color: 0x2f2f2f, depthTest: true, depthWrite: true })); ea.renderOrder = 2; getMapSceneGroup().add(ea); }
    const mExtraMark = mergeBufferGeometries(extraMarkingGeos);
    if (mExtraMark) { const em = new THREE.Mesh(mExtraMark, laneLineMat); em.renderOrder = 3; getMapSceneGroup().add(em); }

    // Leitpfosten (Zeichen 620 — Düzde 50 m, virajlarda 22-35 m)
    const postPositions = [];
    const motorwayLinkNodes = [];
    roadGraph.forEach(node => {
        if (node.allWays?.has('motorway_link') ||
            (node.neighbors || []).some(n => n.highway === 'motorway_link') ||
            (node.incoming || []).some(inc => inc.highway === 'motorway_link')) {
            motorwayLinkNodes.push(node);
        }
    });
    const shouldSkipPost = (x, z) =>
        motorwayLinkNodes.some(node => Math.hypot(node.x - x, node.z - z) < 35) ||
        autobahnLaneZones.some(zone =>
            (zone.type === 'accel' || zone.type === 'decel') &&
            distToSegment(x, z, zone).dist < zone.baseHalfW + (zone.extraW || 0) + 0.6
        );

    roadGraph.forEach((fromNode) => {
        fromNode.neighbors.forEach((edge) => {
            if (edge.highway !== 'motorway' || edge.len < 8) return;
            const toNode = roadGraph.get(edge.to);
            if (!toNode) return;

            const heading = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
            let spacing = 50;
            const nextAuto = toNode.neighbors.find(n => n.highway === 'motorway' && n.to !== fromNode.id);
            if (nextAuto) {
                const nn = roadGraph.get(nextAuto.to);
                if (nn) {
                    const bend = Math.abs(normalizeAngle(Math.atan2(nn.x - toNode.x, nn.z - toNode.z) - heading));
                    if (bend > 0.12) spacing = 22;
                    else if (bend > 0.05) spacing = 35;
                }
            }

            const halfW = (edge.width || 7.5) * 0.5;
            const rightX = -Math.cos(heading), rightZ = Math.sin(heading);
            const fwdX = Math.sin(heading), fwdZ = Math.cos(heading);

            for (let d = spacing * 0.5; d < edge.len; d += spacing) {
                const bx = fromNode.x + fwdX * d, bz = fromNode.z + fwdZ * d;
                let rightExtra = edge.hasAuxRightLane ? 3.2 : 0;
                autobahnLaneZones.forEach(zone => {
                    if ((zone.type === 'accel' || zone.type === 'decel') && isInsideAutobahnLaneZone(bx, bz, zone)) {
                        rightExtra = Math.max(rightExtra, zone.extraW || 0, zone.hasAuxRightLane ? 3.2 : 0);
                    }
                });
                const rx = bx + rightX * (halfW + rightExtra + 0.75), rz = bz + rightZ * (halfW + rightExtra + 0.75);
                const lx = bx - rightX * (halfW + 0.75), lz = bz - rightZ * (halfW + 0.75);
                if (!shouldSkipPost(rx, rz) && !isOnAnyRoad(rx, rz, 0.9)) postPositions.push({ x: rx, z: rz, h: heading });
                if (!shouldSkipPost(lx, lz) && !isOnAnyRoad(lx, lz, 0.9)) postPositions.push({ x: lx, z: lz, h: heading });
            }
        });
    });

    if (postPositions.length > 0) {
        const lpBodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 1.0, 0.08), new THREE.MeshLambertMaterial({ color: 0xf8fafc }), postPositions.length);
        const lpBandInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.22, 0.09), new THREE.MeshLambertMaterial({ color: 0x111827 }), postPositions.length);
        const dummy = new THREE.Object3D();
        postPositions.forEach((p, i) => {
            dummy.position.set(p.x, 0.5, p.z); dummy.rotation.set(0, p.h, 0); dummy.updateMatrix();
            lpBodyInst.setMatrixAt(i, dummy.matrix);
            dummy.position.set(p.x, 0.78, p.z); dummy.updateMatrix();
            lpBandInst.setMatrixAt(i, dummy.matrix);
        });
        getMapSceneGroup().add(lpBodyInst, lpBandInst);
    }
}

// Araç yolu üst geçitlerini yükseltir; diğer köprüleri zemine yakın tutar.
function computeNodeElevations(elements) {
    const elev = new Map();
    if (!Array.isArray(elements) || elements.length === 0) return elev;

    const adj = new Map();
    const bridgeNodes = new Map();
    const flatBridgeNodes = new Map();
    const vehicleRoadGrid = new Map();
    const roadGridSize = 50;
    const bridgeWays = [];
    const bridgeVehicleRoadTypes = new Set([
        'motorway', 'motorway_link', 'trunk', 'trunk_link'
    ]);

    const gridKey = (x, z) => `${x}_${z}`;
    const addRoadSegment = segment => {
        const pad = 1;
        const minGX = Math.floor((Math.min(segment.x1, segment.x2) - pad) / roadGridSize);
        const maxGX = Math.floor((Math.max(segment.x1, segment.x2) + pad) / roadGridSize);
        const minGZ = Math.floor((Math.min(segment.z1, segment.z2) - pad) / roadGridSize);
        const maxGZ = Math.floor((Math.max(segment.z1, segment.z2) + pad) / roadGridSize);
        for (let gx = minGX; gx <= maxGX; gx++) {
            for (let gz = minGZ; gz <= maxGZ; gz++) {
                const key = gridKey(gx, gz);
                let bucket = vehicleRoadGrid.get(key);
                if (!bucket) { bucket = []; vehicleRoadGrid.set(key, bucket); }
                bucket.push(segment);
            }
        }
    };

    const segmentsIntersect = (a, b) => {
        const rx = a.x2 - a.x1, rz = a.z2 - a.z1;
        const sx = b.x2 - b.x1, sz = b.z2 - b.z1;
        const qx = b.x1 - a.x1, qz = b.z1 - a.z1;
        const cross = (x1, z1, x2, z2) => x1 * z2 - z1 * x2;
        const denom = cross(rx, rz, sx, sz);
        if (Math.abs(denom) <= 1e-8) return false;
        const t = cross(qx, qz, sx, sz) / denom;
        const u = cross(qx, qz, rx, rz) / denom;
        return t >= 0 && t <= 1 && u >= 0 && u <= 1;
    };

    const addAdj = (a, b, len) => {
        if (!a || !b || a === b) return;
        let la = adj.get(a);
        if (!la) { la = []; adj.set(a, la); }
        la.push({ to: b, len });
    };

    for (let k = 0; k < elements.length; k++) {
        const el = elements[k];
        if (!el || el.type !== 'way' || !el.tags || !el.tags.highway || !el.geometry || el.geometry.length < 2) continue;
        const type = el.tags.highway;
        const rawLayer = parseInt(el.tags.layer);
        const hasLayer = !isNaN(rawLayer);
        const layer = hasLayer ? rawLayer : 0;
        const isTunnel = (el.tags.tunnel && el.tags.tunnel !== 'no') || layer < 0 || el.tags.indoor === 'yes';
        if (!drivableTypes.includes(type)) continue;
        const accessTags = [el.tags.access, el.tags.motor_vehicle, el.tags.motorcar]
            .map(value => String(value || '').toLowerCase());
        const isClosedToMotorTraffic = accessTags.some(value => value === 'no' || value === 'private');
        const hasBridge = Boolean(el.tags.bridge && el.tags.bridge !== 'no');
        const isElevated = !isTunnel && (hasBridge || layer >= 1);
        const effectiveLayer = isTunnel ? Math.min(layer, -1) : (hasBridge ? Math.max(layer, 1) : layer);

        const pts = el.geometry.map(pt => latLonToXZ(pt.lat, pt.lon));
        const ids = pts.map((p, i) => el.nodes ? String(el.nodes[i]) : `${Math.round(p.x * 2)}_${Math.round(p.z * 2)}`);
        const wayId = String(el.id ?? `way_${k}`);
        const segments = isElevated ? [] : null;

        for (let i = 0; i < pts.length - 1; i++) {
            const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
            if (len < 0.1) continue;
            const id1 = ids[i], id2 = ids[i + 1];
            const p1 = pts[i], p2 = pts[i + 1];
            const segment = {
                x1: p1.x, z1: p1.z, x2: p2.x, z2: p2.z,
                wayId, layer: effectiveLayer,
                node1: el.nodes ? id1 : null,
                node2: el.nodes ? id2 : null
            };
            if (bridgeVehicleRoadTypes.has(type) && !isClosedToMotorTraffic) addRoadSegment(segment);
            if (segments) segments.push(segment);
            if (!isTunnel) {
                addAdj(id1, id2, len);
                addAdj(id2, id1, len);
            }
        }
        if (segments && segments.length > 0) bridgeWays.push({ ids, segments, wayId, layer: effectiveLayer });
    }

    const roadSegmentsInRange = (segment) => {
        const pad = 1;
        const minGX = Math.floor((Math.min(segment.x1, segment.x2) - pad) / roadGridSize);
        const maxGX = Math.floor((Math.max(segment.x1, segment.x2) + pad) / roadGridSize);
        const minGZ = Math.floor((Math.min(segment.z1, segment.z2) - pad) / roadGridSize);
        const maxGZ = Math.floor((Math.max(segment.z1, segment.z2) + pad) / roadGridSize);
        const found = new Set();
        for (let gx = minGX; gx <= maxGX; gx++) {
            for (let gz = minGZ; gz <= maxGZ; gz++) {
                const bucket = vehicleRoadGrid.get(gridKey(gx, gz)) || [];
                for (const candidate of bucket) found.add(candidate);
            }
        }
        return found;
    };

    const hasVehicleRoadBelow = bridgeWay => bridgeWay.segments.some(segment => {
        for (const other of roadSegmentsInRange(segment)) {
            if (other.wayId === bridgeWay.wayId || other.layer >= bridgeWay.layer) continue;
            const sharesNode = segment.node1 !== null && (
                segment.node1 === other.node1 || segment.node1 === other.node2 ||
                segment.node2 === other.node1 || segment.node2 === other.node2
            );
            if (sharesNode) continue;
            if (segmentsIntersect(segment, other)) return true;
        }
        return false;
    });

    for (const bridgeWay of bridgeWays) {
        const elevated = hasVehicleRoadBelow(bridgeWay);
        if (!elevated) continue;
        const wayElev = RENDER_LAYERS.BRIDGE_HEIGHT - RENDER_LAYERS.ASPHALT;
        for (const id of bridgeWay.ids) {
            bridgeNodes.set(id, Math.max(bridgeNodes.get(id) || 0, wayElev));
        }
    }
    if (bridgeNodes.size === 0) return elev;

    const RAMP_LEN = 95.0;
    const sourcesByHeight = new Map();
    bridgeNodes.forEach((height, nodeId) => {
        elev.set(nodeId, Math.max(elev.get(nodeId) || 0, height));
        let sources = sourcesByHeight.get(height);
        if (!sources) { sources = []; sourcesByHeight.set(height, sources); }
        sources.push(nodeId);
    });

    for (const [targetY, sources] of sourcesByHeight) {
        const bestDist = new Map();
        const queue = [];
        for (const nodeId of sources) {
            bestDist.set(nodeId, 0);
            queue.push({ id: nodeId, d: 0 });
        }

        while (queue.length > 0) {
            queue.sort((a, b) => a.d - b.d);
            const cur = queue.shift();
            if (cur.d > bestDist.get(cur.id)) continue;

            for (const nb of adj.get(cur.id) || []) {
                const nd = cur.d + nb.len;
                if (nd >= RAMP_LEN || nd >= (bestDist.get(nb.to) ?? Infinity)) continue;

                bestDist.set(nb.to, nd);
                const t = Math.max(0, 1 - nd / RAMP_LEN);
                const smoothT = t * t * (3 - 2 * t);
                const rampY = targetY * smoothT;
                elev.set(nb.to, Math.max(elev.get(nb.to) || 0, rampY));
                queue.push({ id: nb.to, d: nd });
            }
        }
    }

    return elev;
}

const BRAND_SIGN_KEYWORDS = ['edeka', 'penny', 'lidl', 'rewe', 'aldi', 'selgros', 'netto', 'markant', 'budni', 'rossmann', 'dm', 'decathlon', 'mediamarkt', 'saturn', 'ikea', 'kaufland', 'obi', 'bauhaus', 'hornbach', 'tüv', 'tuev', 'tuv'];
const _brandSpriteMatCache = new Map();

function getBrandLabelMat(text, maxWallLen = 14) {
    const raw = String(text || '').trim();
    const low = raw.toLowerCase();
    const lowCompact = low.replace(/[\s_-]+/g, '');
    const brandHit = BRAND_SIGN_KEYWORDS.find(k => (k === 'dm' ? /\bdm\b/.test(low) : (low.includes(k) || lowCompact.includes(k))));
    const wallWidth = Math.max(0.5, maxWallLen * 0.85);
    const cacheKey = brandHit || `super_${low}_${wallWidth.toFixed(1)}`;
    let mat = _brandSpriteMatCache.get(cacheKey);
    if (!mat) {
        const c = document.createElement('canvas'); c.width = 512; c.height = 512;
        const ctx = c.getContext('2d');
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const display = raw || 'SUPERMARKT';

        if (low.includes('edeka')) {
            ctx.fillStyle = '#FFED00'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#00509E'; ctx.lineWidth = 32; ctx.strokeRect(16, 16, 480, 480);
            ctx.fillStyle = '#00509E'; ctx.font = '900 108px sans-serif';
            ctx.fillText('EDEKA', 256, 264);
        } else if (low.includes('penny')) {
            ctx.fillStyle = '#CD1719'; ctx.fillRect(0, 0, 512, 512);
            ctx.fillStyle = '#FFED00'; ctx.fillRect(0, 392, 512, 120);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 112px sans-serif';
            ctx.fillText('PENNY.', 256, 224);
        } else if (low.includes('lidl')) {
            ctx.fillStyle = '#0050AA'; ctx.fillRect(0, 0, 512, 512);
            ctx.beginPath(); ctx.arc(256, 256, 208, 0, Math.PI * 2);
            ctx.fillStyle = '#FFF000'; ctx.fill();
            ctx.lineWidth = 26; ctx.strokeStyle = '#E60A14'; ctx.stroke();
            ctx.font = '900 118px sans-serif';
            ctx.fillStyle = '#0050AA'; ctx.fillText('L', 152, 262);
            ctx.save(); ctx.translate(220, 256); ctx.rotate(-0.18);
            ctx.fillStyle = '#E60A14'; ctx.fillText('I', 0, 0); ctx.restore();
            ctx.fillStyle = '#0050AA'; ctx.fillText('D', 288, 262);
            ctx.fillText('L', 362, 262);
        } else if (low.includes('rewe')) {
            ctx.fillStyle = '#CC071E'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(18, 18, 476, 476);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 132px sans-serif';
            ctx.fillText('REWE', 256, 262);
        } else if (low.includes('aldi')) {
            ctx.fillStyle = '#001E78'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#F97316'; ctx.lineWidth = 26; ctx.strokeRect(13, 13, 486, 486);
            ctx.strokeStyle = '#38BDF8'; ctx.lineWidth = 14; ctx.strokeRect(34, 34, 444, 444);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 136px sans-serif';
            ctx.fillText('ALDI', 256, 262);
        } else if (low.includes('selgros')) {
            ctx.fillStyle = '#003B73'; ctx.fillRect(0, 0, 512, 512);
            ctx.fillStyle = '#DC2626'; ctx.fillRect(0, 392, 512, 84);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 92px sans-serif';
            ctx.fillText('SELGROS', 256, 224);
        } else if (low.includes('tüv') || low.includes('tuev') || low.includes('tuv')) {
            ctx.fillStyle = '#005CA9'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(16, 16, 480, 480);
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '900 124px sans-serif'; ctx.fillText('TÜV', 256, 202);
            ctx.font = '900 104px sans-serif'; ctx.fillText('NORD', 256, 326);
        } else if (low.includes('netto')) {
            ctx.fillStyle = '#FFDD00'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#D91E18'; ctx.lineWidth = 28; ctx.strokeRect(14, 14, 484, 484);
            ctx.fillStyle = '#D91E18'; ctx.font = '900 116px sans-serif';
            ctx.fillText('NETTO', 256, 262);
        } else if (lowCompact.includes('decathlon')) {
            ctx.fillStyle = '#0082C3'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 22; ctx.strokeRect(12, 12, 488, 488);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 76px sans-serif';
            ctx.fillText('DECATHLON', 256, 262);
        } else if (lowCompact.includes('mediamarkt')) {
            ctx.fillStyle = '#DF0000'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 22; ctx.strokeRect(12, 12, 488, 488);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 74px sans-serif';
            ctx.fillText('MediaMarkt', 256, 262);
        } else if (lowCompact.includes('saturn')) {
            ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#F37021'; ctx.lineWidth = 26; ctx.strokeRect(13, 13, 486, 486);
            ctx.fillStyle = '#F37021'; ctx.font = '900 102px sans-serif';
            ctx.fillText('SATURN', 256, 262);
        } else if (lowCompact.includes('ikea')) {
            ctx.fillStyle = '#0051BA'; ctx.fillRect(0, 0, 512, 512);
            ctx.fillStyle = '#FFDA1A'; ctx.fillRect(28, 28, 456, 456);
            ctx.fillStyle = '#0051BA'; ctx.font = '900 132px sans-serif';
            ctx.fillText('IKEA', 256, 264);
        } else if (lowCompact.includes('kaufland')) {
            ctx.fillStyle = '#E10915'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 22; ctx.strokeRect(12, 12, 488, 488);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 84px sans-serif';
            ctx.fillText('Kaufland', 256, 262);
        } else if (low.includes('budni')) {
            ctx.fillStyle = '#005CA9'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 18; ctx.strokeRect(16, 16, 480, 480);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 116px sans-serif';
            ctx.fillText('BUDNI', 256, 262);
        } else if (low.includes('rossmann')) {
            ctx.fillStyle = '#D50C2F'; ctx.fillRect(0, 0, 512, 512);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 18; ctx.strokeRect(16, 16, 480, 480);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 84px sans-serif';
            ctx.fillText('ROSSMANN', 256, 262);
        } else if (/\bdm\b/.test(low)) {
            ctx.fillStyle = '#002D72'; ctx.fillRect(0, 0, 512, 512);
            ctx.fillStyle = '#FFD500'; ctx.fillRect(0, 380, 512, 56);
            ctx.fillStyle = '#E30613'; ctx.fillRect(0, 436, 512, 56);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 180px sans-serif';
            ctx.fillText('dm', 256, 220);
        } else {
            c.height = 256;
            let fontSize = display.length > 10 ? 58 : 86;
            ctx.font = `900 ${fontSize}px sans-serif`;
            let textWidth = ctx.measureText(display).width;
            const paddingX = 36;
            const maxCanvasWidth = wallWidth / 2.8 * c.height;
            const maxTextWidth = Math.max(1, maxCanvasWidth - paddingX * 2);
            if (textWidth > maxTextWidth) {
                fontSize *= maxTextWidth / textWidth;
                ctx.font = `900 ${fontSize}px sans-serif`;
                textWidth = ctx.measureText(display).width;
            }
            c.width = Math.ceil(textWidth + paddingX * 2);
            ctx.fillStyle = '#0f766e'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 18; ctx.strokeRect(0, 0, c.width, c.height);
            ctx.fillStyle = '#FFFFFF';
            ctx.font = `900 ${fontSize}px sans-serif`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(display, c.width * 0.5, c.height * 0.5);
        }
        mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) });
        _brandSpriteMatCache.set(cacheKey, mat);
    }
    return mat;
}

const _brandTotemSideMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
const _brandTotemPoleGeo = new THREE.BoxGeometry(0.32, 4.0, 0.22);

let mapSceneGroup = null;
function getMapSceneGroup() {
    if (!mapSceneGroup && typeof scene !== 'undefined' && scene) {
        mapSceneGroup = new THREE.Group();
        mapSceneGroup.name = 'mapSceneGroup';
        scene.add(mapSceneGroup);
    }
    return mapSceneGroup || scene;
}
function clearMapSceneGroup() {
    if (!mapSceneGroup) return;
    while (mapSceneGroup.children.length > 0) {
        const ch = mapSceneGroup.children[0];
        mapSceneGroup.remove(ch);
        if (ch && typeof ch.traverse === 'function') {
            ch.traverse(obj => {
                if (obj.geometry && !(obj.geometry.userData && obj.geometry.userData.sharedResource) && typeof obj.geometry.dispose === 'function') {
                    obj.geometry.dispose();
                }
                if (obj.material) {
                    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                    mats.forEach(m => {
                        if (!m || (m.userData && m.userData.sharedResource)) return;
                        if (m.map && !(m.map.userData && m.map.userData.sharedResource) && typeof m.map.dispose === 'function') {
                            m.map.dispose();
                        }
                        if (typeof m.dispose === 'function') m.dispose();
                    });
                }
            });
        }
    }
}
window.getMapSceneGroup = getMapSceneGroup;
window.clearMapSceneGroup = clearMapSceneGroup;

function createBrandLabel(text, x, y, z, rotY = 0, maxWallLen = 14) {
    const faceMat = getBrandLabelMat(text, maxWallLen);
    const maxW = Math.max(5.6, maxWallLen * 0.85);
    const aspect = faceMat.map.image.width / faceMat.map.image.height;
    const boxH = Math.min(4.2, Math.max(3.0, maxW / aspect));
    const boxW = Math.min(maxW, boxH * aspect * 1.2);
    const boxGeo = new THREE.BoxGeometry(boxW, boxH, 0.34);
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = rotY;

    const box = new THREE.Mesh(
        boxGeo,
        [_brandTotemSideMat, _brandTotemSideMat, _brandTotemSideMat, _brandTotemSideMat, faceMat, faceMat]
    );
    box.position.y = y;

    const poleH = Math.max(4.0, y - boxH * 0.45);
    const pole = new THREE.Mesh(_brandTotemPoleGeo, _brandTotemSideMat);
    pole.scale.y = poleH / 4.0;
    pole.position.y = poleH * 0.5;

    grp.add(pole, box);
    getMapSceneGroup().add(grp);
    return grp;
}

function buildWaterPolygonGeo(geomPts, waterY) {
    if (!Array.isArray(geomPts) || geomPts.length < 3) return null;
    const pts = [];
    for (let i = 0; i < geomPts.length; i++) {
        const g = geomPts[i];
        if (!g || !Number.isFinite(g.lat) || !Number.isFinite(g.lon)) continue;
        const p = latLonToXZ(g.lat, g.lon);
        if (pts.length === 0 || Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z) > 0.4) {
            pts.push(p);
        }
    }
    if (pts.length > 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 0.4) {
        pts.pop();
    }
    if (pts.length < 3) return null;
    const shape = new THREE.Shape();
    shape.moveTo(pts[0].x, -pts[0].z);
    for (let i = 1; i < pts.length; i++) {
        shape.lineTo(pts[i].x, -pts[i].z);
    }
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, waterY, 0);
    return geo;
}

function buildWaterRibbonGeo(geomPts, widthM, waterY) {
    if (!Array.isArray(geomPts) || geomPts.length < 2) return null;
    const pts = [];
    for (let i = 0; i < geomPts.length; i++) {
        const g = geomPts[i];
        if (!g || !Number.isFinite(g.lat) || !Number.isFinite(g.lon)) continue;
        const p = latLonToXZ(g.lat, g.lon);
        if (pts.length === 0 || Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z) > 0.4) {
            pts.push(p);
        }
    }
    if (pts.length < 2) return null;

    const halfW = widthM * 0.5;
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        leftPts.push({ x: pts[i].x + nx * halfW, z: pts[i].z + nz * halfW });
        rightPts.push({ x: pts[i].x - nx * halfW, z: pts[i].z - nz * halfW });
    }

    const segs = pts.length - 1;
    const pos = new Float32Array(segs * 6 * 3);
    const norm = new Float32Array(segs * 6 * 3);
    const uvs = new Float32Array(segs * 6 * 2);
    let pIdx = 0;
    let uIdx = 0;
    for (let i = 0; i < segs; i++) {
        const l0 = leftPts[i], r0 = rightPts[i];
        const l1 = leftPts[i + 1], r1 = rightPts[i + 1];
        const verts = [
            l0.x, waterY, l0.z,
            r0.x, waterY, r0.z,
            l1.x, waterY, l1.z,
            r0.x, waterY, r0.z,
            r1.x, waterY, r1.z,
            l1.x, waterY, l1.z
        ];
        const uvArr = [
            l0.x, -l0.z,
            r0.x, -r0.z,
            l1.x, -l1.z,
            r0.x, -r0.z,
            r1.x, -r1.z,
            l1.x, -l1.z
        ];
        for (let j = 0; j < 18; j++) {
            pos[pIdx] = verts[j];
            norm[pIdx] = (j % 3 === 1) ? 1 : 0;
            pIdx++;
        }
        for (let j = 0; j < 12; j++) {
            uvs[uIdx++] = uvArr[j];
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
}

function buildWaterGeometries(elements, waterGeos, lakeY, canalY) {
    if (!Array.isArray(elements) || !Array.isArray(waterGeos)) return;
    const riverWidths = { river: 14, canal: 9, stream: 3.5 };
    for (let i = 0; i < elements.length; i++) {
        const el = elements[i];
        const tags = el && el.tags;
        if (!tags) continue;
        const rawLayer = parseInt(tags.layer, 10);
        const layer = isNaN(rawLayer) ? 0 : rawLayer;
        if ((tags.tunnel && tags.tunnel !== 'no') || layer < 0) continue;

        const isWaterPoly = tags.natural === 'water' || !!tags.water || tags.landuse === 'reservoir' || tags.landuse === 'basin';
        if (isWaterPoly) {
            if (el.type === 'way' && Array.isArray(el.geometry)) {
                const g = buildWaterPolygonGeo(el.geometry, lakeY);
                if (g) waterGeos.push(g);
            } else if (el.type === 'relation') {
                if (Array.isArray(el.geometry) && el.geometry.length >= 3) {
                    const g = buildWaterPolygonGeo(el.geometry, lakeY);
                    if (g) waterGeos.push(g);
                } else if (Array.isArray(el.members)) {
                    for (let m = 0; m < el.members.length; m++) {
                        const mem = el.members[m];
                        if (mem && (mem.role === 'outer' || !mem.role) && Array.isArray(mem.geometry)) {
                            const g = buildWaterPolygonGeo(mem.geometry, lakeY);
                            if (g) waterGeos.push(g);
                        }
                    }
                }
            }
            continue;
        }

        const ww = tags.waterway;
        if (el.type === 'way' && ww && riverWidths[ww] && Array.isArray(el.geometry)) {
            const g = buildWaterRibbonGeo(el.geometry, riverWidths[ww], canalY);
            if (g) waterGeos.push(g);
        }
    }
}

function createWaterSurfaceTexture() {
    if (window.__sharedWaterTex) return window.__sharedWaterTex;
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const TAU = Math.PI * 2;

    for (let y = 0; y < size; y++) {
        const v = (y / size) * TAU;
        for (let x = 0; x < size; x++) {
            const u = (x / size) * TAU;
            const w1 = Math.sin(u * 2 + Math.sin(v * 2) * 0.65);
            const w2 = Math.sin(v * 3 - u * 1 + Math.cos(u * 2) * 0.5);
            const w3 = Math.sin((u + v) * 4) * 0.4;
            const val = (w1 + w2 + w3) / 2.4; // ~[-1, 1]
            const shimmer = Math.max(0, val - 0.55) * 1.4;

            const r = Math.round(33 + val * 8 + shimmer * 22);
            const g = Math.round(122 + val * 14 + shimmer * 28);
            const b = Math.round(154 + val * 16 + shimmer * 24);
            const idx = (y * size + x) * 4;
            data[idx] = Math.max(0, Math.min(255, r));
            data[idx + 1] = Math.max(0, Math.min(255, g));
            data[idx + 2] = Math.max(0, Math.min(255, b));
            data[idx + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.045, 0.045);
    tex.anisotropy = 4;
    tex.userData = { sharedResource: true };
    window.__sharedWaterTex = tex;
    return tex;
}

// Harita Oluşturma
function renderMap(elements) {
    if (elements && !Array.isArray(elements) && elements.center && elements.center.lat && elements.center.lon) {
        centerLat = elements.center.lat;
        centerLon = elements.center.lon;
    }
    elements = Array.isArray(elements) ? elements : (Array.isArray(elements?.elements) ? elements.elements : []);
    clearMapSceneGroup();
    roadGraph.clear();
    if (typeof initialSpawn !== 'undefined') initialSpawn = null;
    if (typeof window.clearSignsAndLabels === 'function') window.clearSignsAndLabels();
    if (typeof busStops !== 'undefined' && Array.isArray(busStops)) {
        while (busStops.length > 0) {
            const bs = busStops.pop();
            if (bs && bs.group && bs.group.parent) bs.group.parent.remove(bs.group);
        }
    }
    window.sbahnTrains = [];
    buildingGrid.clear();
    clearPoiSprites();
    window.mapElementPoiObjects = window.mapElementPoiObjects || [];
    while (window.mapElementPoiObjects.length > 0) {
        const obj = window.mapElementPoiObjects.pop();
        if (obj && obj.group) scene.remove(obj.group);
    }
    window.navLandmarks.length = 0;
    window.sperrflaechen.length = 0;
    window.mandatorySigns.length = 0;
    window.zebraCrossings.length = 0;
    window.roundaboutNodes.length = 0;
    if (intersectionCrossMesh) {
        scene.remove(intersectionCrossMesh);
        if (intersectionCrossMesh.geometry) intersectionCrossMesh.geometry.dispose();
        if (intersectionCrossMesh.material) intersectionCrossMesh.material.dispose();
        intersectionCrossMesh = null;
    }
    if (sperrflaechenGroup) {
        scene.remove(sperrflaechenGroup);
        sperrflaechenGroup.traverse(obj => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) obj.material.dispose();
        });
        sperrflaechenGroup = null;
    }
    if (zebraCrossingsMesh) {
        scene.remove(zebraCrossingsMesh);
        if (zebraCrossingsMesh.geometry) zebraCrossingsMesh.geometry.dispose();
        if (zebraCrossingsMesh.material) zebraCrossingsMesh.material.dispose();
        zebraCrossingsMesh = null;
    }
    if (radfahrerfurtMesh) {
        scene.remove(radfahrerfurtMesh);
        if (radfahrerfurtMesh.geometry) radfahrerfurtMesh.geometry.dispose();
        if (radfahrerfurtMesh.material) radfahrerfurtMesh.material.dispose();
        radfahrerfurtMesh = null;
    }
    while (zebraSignMeshes.length > 0) {
        const sm = zebraSignMeshes.pop();
        scene.remove(sm);
    }
    while (roundaboutSignMeshes.length > 0) {
        const rm = roundaboutSignMeshes.pop();
        scene.remove(rm);
    }
    clearTreeMeshes(proceduralTreeMeshes);
    clearTreeMeshes(officialTreeMeshes);
    if (typeof clearPoiSprites === 'function') clearPoiSprites();
    officialSignCoords.length = 0;
    elevatedBridgeFootprints.length = 0;
    const asphaltMat = (() => {
        if (window.__sharedAsphaltMat) return window.__sharedAsphaltMat;
        const c = document.createElement('canvas');
        c.width = 256; c.height = 256;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#2f3136';
        ctx.fillRect(0, 0, 256, 256);
        let s = 424242;
        const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
        for (let i = 0; i < 4200; i++) {
            const v = rand() > 0.5 ? 58 : 38;
            ctx.fillStyle = `rgba(${v},${v},${v + 2},0.32)`;
            ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(0.35, 0.35);
        tex.anisotropy = 4;
        tex.userData = { sharedResource: true };
        const mat = new THREE.MeshLambertMaterial({
            color: 0xffffff,
            map: tex,
            side: THREE.DoubleSide,
            depthTest: true,
            depthWrite: true,
            polygonOffset: false
        });
        mat.userData = { sharedResource: true };
        window.__sharedAsphaltMat = mat;
        return mat;
    })();
    const walkwayMat = (() => {
        if (window.__sharedWalkwayMat) return window.__sharedWalkwayMat;
        const c = document.createElement('canvas'); c.width = 128; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#9aa0a6'; ctx.fillRect(0, 0, 128, 128);
        ctx.strokeStyle = '#7e848a'; ctx.lineWidth = 2;
        for (let y = 0; y < 128; y += 32) {
            for (let x = 0; x < 128; x += 32) {
                ctx.strokeRect(x, y, 32, 32);
            }
        }
        const t = new THREE.CanvasTexture(c);
        t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.35, 0.35);
        t.userData = { sharedResource: true };
        const mat = new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide, depthTest: true, depthWrite: true });
        mat.userData = { sharedResource: true };
        window.__sharedWalkwayMat = mat;
        return mat;
    })();
    const cyclewayMat = new THREE.MeshLambertMaterial({
        color: 0xa63434,
        depthTest: true,
        depthWrite: true
    });

    const wallBuckets = hamburgPalettes.map(() => []);
    const roofBuckets = hamburgPalettes.map(() => []);
    const useBuildingDetail = typeof window.BuildingDetail !== 'undefined';
    const detailWallBuckets = {
        brick_rotklinker: [], brick_red: [], plaster_cream: [], plaster_grey: [],
        retail_green: [], retail_navy: [], office: []
    };
    const detailRoofBuckets = {
        brick_rotklinker: [], brick_red: [], plaster_cream: [], plaster_grey: [],
        retail_green: [], retail_navy: [], office: []
    };
    const roofEntries = [];
    const roadBuckets = { asphalt: [], walkway: [], cycleway: [] };
    const waterGeos = [];
    const waterY = LAYER_Y.GROUND + 0.03;
    const roadMarkingGeos = [];
    const radfahrerfurtGeos = [];
    const pendingCyclewayPaths = [];
    const bridgeConcreteGeos = [];
    const bridgeBarrierCandidates = [];
    const bridgePillarCandidates = [];

    const specialNodes = [], crossingNodes = [], osmBusStopNodes = [];
    const footwayPts = [], cyclewayPts = [];
    const labeledStreets = new Set(), labeledPOIs = new Set();
    const pendingBaustelles = [], fallbackBusCandidates = [];
    const pendingRoofSigns = [], pendingGasStations = [], pendingTransit = [], pendingBrandFacadeSigns = [], pendingElementPois3D = [];
    const subwayStations = [], subwayEntrances = [], pendingPlaygrounds = [], playgroundGroundGeos = [], playgroundWoodGeos = [];
    const railwayTrackGeos = [], rawTrainSegments = [], pendingRailwayWays = [];
    const pendingStreetPoiLabels = [];
    const mallWallGeos = [], schoolWallGeos = [];
    const nodeElev = computeNodeElevations(elements);

    const ignoredBuildingTypes = new Set(['canopy', 'bridge']);
    const getHighwayRenderProps = (el) => {
        const type = el.tags.highway || ((el.tags.cycleway || el.tags.bicycle === 'designated') ? 'cycleway' : '');
        const rawLayerPre = parseInt(el.tags.layer);
        const layerPre = isNaN(rawLayerPre) ? 0 : rawLayerPre;
        const isTunnelPre = (el.tags.tunnel && el.tags.tunnel !== 'no') || layerPre < 0;
        if (el.tags.indoor === 'yes' || isTunnelPre) return null;
        if (
            type === 'service' ||
            el.tags.service === 'parking_aisle' ||
            el.tags.service === 'driveway' ||
            el.tags.service === 'parking' ||
            el.tags.amenity === 'parking'
        ) {
            const geom = el.geometry;
            if (!geom || geom.length === 0) return null;
            let sumX = 0, sumZ = 0;
            for (let i = 0; i < geom.length; i++) {
                const p = latLonToXZ(geom[i].lat, geom[i].lon);
                sumX += p.x;
                sumZ += p.z;
            }
            const mx = sumX / geom.length;
            const mz = sumZ / geom.length;
            const nearOrigin = Math.hypot(mx, mz) <= 130;
            const nearExamOverride = EXAM_EXIT_OVERRIDES.some(ov => {
                const ovPos = latLonToXZ(ov.lat, ov.lon);
                return Math.hypot(mx - ovPos.x, mz - ovPos.z) <= 130;
            });
            if (!nearOrigin && !nearExamOverride) return null;
        }
        const onewayTag = String(el.tags.oneway || 'no').trim().toLowerCase();
        const isForwardOnly = onewayTag === 'yes' || onewayTag === 'true' || onewayTag === '1' || el.tags.junction === 'roundabout' || type === 'motorway';
        const isReverseOnly = onewayTag === '-1' || onewayTag === 'reverse';
        const isOneway = isForwardOnly || isReverseOnly;

        const parsedLanes = Number.parseInt(el.tags.lanes, 10);
        let width = 6, bucketKey = 'asphalt', baseYOffset = RENDER_LAYERS.ASPHALT;
        if (['motorway', 'primary', 'secondary', 'trunk'].includes(type)) { width = isOneway ? 7.5 : 11; baseYOffset = RENDER_LAYERS.ASPHALT; }
        else if (['motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'].includes(type)) { width = isOneway ? 5.2 : 7.5; baseYOffset = RENDER_LAYERS.ASPHALT; }
        else if (['tertiary', 'residential', 'unclassified', 'road'].includes(type)) { width = isOneway ? 5.5 : 7.5; baseYOffset = RENDER_LAYERS.ASPHALT; }
        else if (['service', 'living_street'].includes(type)) { width = 5; baseYOffset = RENDER_LAYERS.ASPHALT; }
        else if (type === 'cycleway' || (el.tags.bicycle === 'designated' && ['path', 'footway', 'track'].includes(type))) { width = 1.8; bucketKey = 'cycleway'; baseYOffset = RENDER_LAYERS.CYCLEWAY; }
        else if (['footway', 'pedestrian', 'path'].includes(type)) { width = 2.2; bucketKey = 'walkway'; baseYOffset = LAYER_Y.LANDUSE + 0.05; }

        const fwdLaneInfo = (el.laneData && el.laneData.forward) ? el.laneData.forward : fallbackExtractLaneData(el.tags, 'forward');
        const bwdLaneInfo = (el.laneData && el.laneData.backward) ? el.laneData.backward : fallbackExtractLaneData(el.tags, 'backward');
        const taggedFwdCount = Number.parseInt(el.tags['lanes:forward'], 10);
        const taggedBwdCount = Number.parseInt(el.tags['lanes:backward'], 10);
        let fwdCount = (fwdLaneInfo.movements && fwdLaneInfo.movements.length) ||
            fwdLaneInfo.laneCount || (taggedFwdCount > 0 ? taggedFwdCount : 0);
        let bwdCount = (bwdLaneInfo.movements && bwdLaneInfo.movements.length) ||
            bwdLaneInfo.laneCount || (taggedBwdCount > 0 ? taggedBwdCount : 0);
        if (!isOneway && parsedLanes >= 2) {
            if (!fwdCount && !bwdCount && parsedLanes % 2 === 0) {
                fwdCount = parsedLanes / 2;
                bwdCount = parsedLanes / 2;
            } else if (fwdCount && !bwdCount) {
                bwdCount = Math.max(0, parsedLanes - fwdCount);
            } else if (bwdCount && !fwdCount) {
                fwdCount = Math.max(0, parsedLanes - bwdCount);
            }
        } else if (isForwardOnly && !fwdCount && parsedLanes > 0) {
            fwdCount = parsedLanes;
        } else if (isReverseOnly && !bwdCount && parsedLanes > 0) {
            bwdCount = parsedLanes;
        }
        const directionalLanes = fwdCount + bwdCount;
        let totalLanes = parsedLanes > 0
            ? parsedLanes
            : Math.max(directionalLanes, width >= 9.5 ? 2 : 1);
        const hasAuxRightLane = type === 'motorway' && totalLanes === 4;
        if (hasAuxRightLane) {
            totalLanes = 3;
            width = 9.6;
        } else if (!type.endsWith('_link') && totalLanes >= 3 && width < totalLanes * 3.2) {
            width = totalLanes * 3.2;
        }

        return { type, isForwardOnly, isReverseOnly, isOneway, width, bucketKey, baseYOffset, fwdLaneInfo, bwdLaneInfo, fwdCount, bwdCount, totalLanes, hasAuxRightLane };
    };

    const splitMainRoadTypes = new Set(['primary', 'secondary', 'tertiary', 'trunk']);
    const splitRoadIncidences = new Map();
    const splitRoadKey = (type, name) => `${type}\u0000${name}`;
    elements.forEach((el, wayIndex) => {
        const tags = el?.tags;
        const type = tags?.highway;
        const name = String(tags?.name || '').trim();
        if (el?.type !== 'way' || !splitMainRoadTypes.has(type) || !name || !el.geometry || el.geometry.length < 2) return;

        const oneway = String(tags.oneway || 'no').trim().toLowerCase();
        const forwardOnly = ['yes', '1', 'true'].includes(oneway) || tags.junction === 'roundabout';
        const reverseOnly = ['-1', 'reverse'].includes(oneway);
        const nodeIds = Array.isArray(el.nodes) && el.nodes.length === el.geometry.length
            ? el.nodes.map(String)
            : el.geometry.map(pt => {
                const p = latLonToXZ(pt.lat, pt.lon);
                return `${Math.round(p.x * 2)}_${Math.round(p.z * 2)}`;
            });
        const wayKey = String(el.id ?? wayIndex);

        nodeIds.forEach(nodeId => {
            const key = `${splitRoadKey(type, name)}\u0000${nodeId}`;
            let incidence = splitRoadIncidences.get(key);
            if (!incidence) {
                incidence = { type, name, nodeId, hasBidirectional: false, oneWayWays: new Set() };
                splitRoadIncidences.set(key, incidence);
            }
            if (!forwardOnly && !reverseOnly) {
                incidence.hasBidirectional = true;
            } else {
                incidence.oneWayWays.add(wayKey);
            }
        });
    });
    const splitLaneNodesByRoad = new Map();
    splitRoadIncidences.forEach(incidence => {
        if (!incidence.hasBidirectional || incidence.oneWayWays.size < 2) return;
        const key = splitRoadKey(incidence.type, incidence.name);
        let nodes = splitLaneNodesByRoad.get(key);
        if (!nodes) { nodes = new Set(); splitLaneNodesByRoad.set(key, nodes); }
        nodes.add(incidence.nodeId);
    });

    const nodeMaxWidth = new Map();
    const nodeAsphaltMeta = new Map();
    const nodeNeighborIds = new Map();
    const recordNeighborPair = (a, b) => {
        if (!a || !b || a === b) return;
        let sa = nodeNeighborIds.get(a);
        if (!sa) { sa = new Set(); nodeNeighborIds.set(a, sa); }
        sa.add(b);
        let sb = nodeNeighborIds.get(b);
        if (!sb) { sb = new Set(); nodeNeighborIds.set(b, sb); }
        sb.add(a);
    };

    const suppressedBuildingElements = new WeakSet();
    const buildingGridRecordsByElement = new WeakMap();
    const buildingBlockRoadTypes = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
    const mainRoadCenterlineGrid = new Map();
    const addMainRoadCenterline = segment => {
        const minGX = Math.floor(Math.min(segment.x1, segment.x2) / GRID_SIZE);
        const maxGX = Math.floor(Math.max(segment.x1, segment.x2) / GRID_SIZE);
        const minGZ = Math.floor(Math.min(segment.z1, segment.z2) / GRID_SIZE);
        const maxGZ = Math.floor(Math.max(segment.z1, segment.z2) / GRID_SIZE);
        for (let gx = minGX; gx <= maxGX; gx++) {
            for (let gz = minGZ; gz <= maxGZ; gz++) {
                const key = `${gx}_${gz}`;
                let cell = mainRoadCenterlineGrid.get(key);
                if (!cell) { cell = []; mainRoadCenterlineGrid.set(key, cell); }
                cell.push(segment);
            }
        }
    };
    elements.forEach(el => {
        if (el?.type !== 'way' || !el.tags || !buildingBlockRoadTypes.has(el.tags.highway) ||
            !Array.isArray(el.geometry) || el.geometry.length < 2) return;
        const points = el.geometry.map(pt => latLonToXZ(pt.lat, pt.lon));
        for (let i = 0; i < points.length - 1; i++) {
            const a = points[i], b = points[i + 1];
            if (Math.hypot(b.x - a.x, b.z - a.z) > 0.1) {
                addMainRoadCenterline({ x1: a.x, z1: a.z, x2: b.x, z2: b.z });
            }
        }
    });
    const isBuildingOnMainRoadCenterline = poly => {
        if (poly.length < 3) return false;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        let centerX = 0, centerZ = 0;
        poly.forEach(pt => {
            minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
            minZ = Math.min(minZ, pt.z); maxZ = Math.max(maxZ, pt.z);
            centerX += pt.x / poly.length;
            centerZ += pt.z / poly.length;
        });
        const candidates = new Set();
        for (let gx = Math.floor(minX / GRID_SIZE); gx <= Math.floor(maxX / GRID_SIZE); gx++) {
            for (let gz = Math.floor(minZ / GRID_SIZE); gz <= Math.floor(maxZ / GRID_SIZE); gz++) {
                for (const segment of mainRoadCenterlineGrid.get(`${gx}_${gz}`) || []) candidates.add(segment);
            }
        }
        for (const segment of candidates) {
            if (distToSegment(centerX, centerZ, segment).dist <= 0.5 ||
                pointInPoly(segment.x1, segment.z1, poly) ||
                pointInPoly(segment.x2, segment.z2, poly) ||
                pointInPoly((segment.x1 + segment.x2) * 0.5, (segment.z1 + segment.z2) * 0.5, poly)) {
                return true;
            }
            const roadStart = { x: segment.x1, z: segment.z1 };
            const roadEnd = { x: segment.x2, z: segment.z2 };
            for (let i = 0; i < poly.length; i++) {
                if (segmentsIntersect2D(roadStart, roadEnd, poly[i], poly[(i + 1) % poly.length])) return true;
            }
        }
        return false;
    };
    const shouldSuppressBuilding = (el, tags) => {
        const buildingTag = tags['building:part'] || tags.building;
        if (!buildingTag) return false;
        if (isUndergroundBuilding(tags)) return true;
        if (String(tags.building || '').toLowerCase() === 'bridge' ||
            String(tags.covered || '').toLowerCase() === 'yes') return false;
        const poly = el.geometry.map(pt => latLonToXZ(pt.lat, pt.lon));
        if (poly.length > 3 && Math.hypot(
            poly[0].x - poly[poly.length - 1].x,
            poly[0].z - poly[poly.length - 1].z
        ) < 0.1) poly.pop();
        return isBuildingOnMainRoadCenterline(poly);
    };

    elements.forEach(el => {
        // Nehir, kanal ve su yüzeyi çizimleri düzleştirilen köprülerin altından sızmaması için devre dışı bırakıldı
        if (el.type === 'way' && el.tags && (el.tags.building || el.tags['building:part']) && el.geometry && el.geometry.length >= 3) {
            const buildingTag = el.tags['building:part'] || el.tags.building;
            if (shouldSuppressBuilding(el, el.tags)) suppressedBuildingElements.add(el);
            else if (!ignoredBuildingTypes.has(String(buildingTag).toLowerCase())) {
                const poly = el.geometry.map(pt => latLonToXZ(pt.lat, pt.lon));
                if (poly.length > 3 && Math.hypot(
                    poly[0].x - poly[poly.length - 1].x,
                    poly[0].z - poly[poly.length - 1].z
                ) < 0.1) poly.pop();
                const buildingRecord = addBuildingPolyToGrid(
                    poly,
                    (el.holes || []).map(ring => ring.map(pt => latLonToXZ(pt.lat, pt.lon)))
                );
                buildingGridRecordsByElement.set(el, buildingRecord);
            }
        }
        if (el.type === 'way' && el.tags && (el.tags.highway || el.tags.cycleway || el.tags.bicycle === 'designated') && el.geometry && el.geometry.length >= 2) {
            const props = getHighwayRenderProps(el);
            if (!props) return;
            const pts = el.geometry.map(pt => latLonToXZ(pt.lat, pt.lon));
            const ids = pts.map((p, i) => el.nodes ? String(el.nodes[i]) : `${Math.round(p.x * 2)}_${Math.round(p.z * 2)}`);
            for (let i = 0; i < pts.length - 1; i++) {
                const p1 = pts[i], p2 = pts[i + 1];
                if (Math.hypot(p2.x - p1.x, p2.z - p1.z) < 0.1) continue;
                const id1 = ids[i], id2 = ids[i + 1];
                recordNeighborPair(id1, id2);
                if (props.bucketKey !== 'asphalt') continue;
                nodeMaxWidth.set(id1, Math.max(nodeMaxWidth.get(id1) || 0, props.width));
                nodeMaxWidth.set(id2, Math.max(nodeMaxWidth.get(id2) || 0, props.width));

                const y1 = props.baseYOffset + (nodeElev.get(id1) || 0);
                const y2 = props.baseYOffset + (nodeElev.get(id2) || 0);
                const hasSlope = Math.abs(y1 - y2) > 0.15;
                [[id1, p1, y1], [id2, p2, y2]].forEach(([nid, pt, ny]) => {
                    const prev = nodeAsphaltMeta.get(nid);
                    if (prev) {
                        prev.maxW = Math.max(prev.maxW, props.width);
                        prev.count += 1;
                        prev.y = Math.max(prev.y, ny);
                        prev.hasSlope = prev.hasSlope || hasSlope;
                    } else {
                        nodeAsphaltMeta.set(nid, { id: nid, maxW: props.width, count: 1, x: pt.x, y: ny, z: pt.z, hasSlope });
                    }
                });
            }
        }
    });

    const narrowMedianSegments = [];
    const narrowMedianGrid = new Map();
    const pairedMedianWaySideVotes = new Map();
    const pairRoadSegments = [];
    const medianRoadTypes = new Set(['primary', 'secondary', 'tertiary', 'trunk']);
    elements.forEach((el, wayIndex) => {
        if (el?.type !== 'way' || !el.tags || !medianRoadTypes.has(el.tags.highway) ||
            !String(el.tags.name || '').trim() || !Array.isArray(el.geometry) || el.geometry.length < 2) return;
        const props = getHighwayRenderProps(el);
        if (!props || !props.isOneway) return;
        const pts = el.geometry.map(pt => latLonToXZ(pt.lat, pt.lon));
        const ids = Array.isArray(el.nodes) && el.nodes.length === pts.length
            ? el.nodes.map(String)
            : pts.map(p => `${Math.round(p.x * 2)}_${Math.round(p.z * 2)}`);
        const reverse = props.isReverseOnly;
        for (let i = 0; i < pts.length - 1; i++) {
            const rawStart = pts[i], rawEnd = pts[i + 1];
            const len = Math.hypot(rawEnd.x - rawStart.x, rawEnd.z - rawStart.z);
            if (len < 2) continue;
            const start = reverse ? rawEnd : rawStart;
            const end = reverse ? rawStart : rawEnd;
            const startId = reverse ? ids[i + 1] : ids[i];
            const endId = reverse ? ids[i] : ids[i + 1];
            pairRoadSegments.push({
                order: pairRoadSegments.length,
                key: `${String(el.id ?? wayIndex)}:${i}`,
                wayId: String(el.id ?? wayIndex),
                name: String(el.tags.name).trim(),
                highway: el.tags.highway,
                width: props.width,
                x1: start.x, z1: start.z, id1: startId,
                x2: end.x, z2: end.z, id2: endId,
                y1: props.baseYOffset + (nodeElev.get(startId) || 0),
                y2: props.baseYOffset + (nodeElev.get(endId) || 0),
                rawX1: rawStart.x, rawZ1: rawStart.z,
                rawX2: rawEnd.x, rawZ2: rawEnd.z
            });
        }
    });

    const pairGrid = new Map();
    pairRoadSegments.forEach(segment => {
        const pad = 11;
        const minGX = Math.floor((Math.min(segment.x1, segment.x2) - pad) / GRID_SIZE);
        const maxGX = Math.floor((Math.max(segment.x1, segment.x2) + pad) / GRID_SIZE);
        const minGZ = Math.floor((Math.min(segment.z1, segment.z2) - pad) / GRID_SIZE);
        const maxGZ = Math.floor((Math.max(segment.z1, segment.z2) + pad) / GRID_SIZE);
        for (let gx = minGX; gx <= maxGX; gx++) {
            for (let gz = minGZ; gz <= maxGZ; gz++) {
                const key = `${gx}_${gz}`;
                let cell = pairGrid.get(key);
                if (!cell) { cell = []; pairGrid.set(key, cell); }
                cell.push(segment);
            }
        }
    });

    const medianPairKeys = new Set();
    pairRoadSegments.forEach(a => {
        const minGX = Math.floor((Math.min(a.x1, a.x2) - 11) / GRID_SIZE);
        const maxGX = Math.floor((Math.max(a.x1, a.x2) + 11) / GRID_SIZE);
        const minGZ = Math.floor((Math.min(a.z1, a.z2) - 11) / GRID_SIZE);
        const maxGZ = Math.floor((Math.max(a.z1, a.z2) + 11) / GRID_SIZE);
        const nearby = new Set();
        for (let gx = minGX; gx <= maxGX; gx++) {
            for (let gz = minGZ; gz <= maxGZ; gz++) {
                for (const candidate of pairGrid.get(`${gx}_${gz}`) || []) nearby.add(candidate);
            }
        }

        const adx = a.x2 - a.x1, adz = a.z2 - a.z1;
        const aLen = Math.hypot(adx, adz);
        const ux = adx / aLen, uz = adz / aLen;
        const rightX = -uz, rightZ = ux;
        for (const b of nearby) {
            if (b.order <= a.order || b.wayId === a.wayId || b.name !== a.name ||
                !medianRoadTypes.has(b.highway)) continue;
            const pairKey = `${a.key}|${b.key}`;
            if (medianPairKeys.has(pairKey)) continue;

            const bdx = b.x2 - b.x1, bdz = b.z2 - b.z1;
            const bLen = Math.hypot(bdx, bdz);
            const alignment = (ux * bdx + uz * bdz) / bLen;
            if (alignment > -0.85) continue;

            const bStartAlong = (b.x1 - a.x1) * ux + (b.z1 - a.z1) * uz;
            const bEndAlong = (b.x2 - a.x1) * ux + (b.z2 - a.z1) * uz;
            const overlapStart = Math.max(0, Math.min(bStartAlong, bEndAlong));
            const overlapEnd = Math.min(aLen, Math.max(bStartAlong, bEndAlong));
            const overlapLen = overlapEnd - overlapStart;
            if (overlapLen < Math.max(4, Math.min(aLen, bLen) * 0.35)) continue;

            const pointOnA = distance => ({
                x: a.x1 + ux * distance,
                z: a.z1 + uz * distance,
                y: a.y1 + (a.y2 - a.y1) * (distance / aLen)
            });
            const pointOnB = distance => {
                const t = (distance - bStartAlong) / (bEndAlong - bStartAlong);
                return {
                    x: b.x1 + (b.x2 - b.x1) * t,
                    z: b.z1 + (b.z2 - b.z1) * t,
                    y: b.y1 + (b.y2 - b.y1) * t
                };
            };
            const aStart = pointOnA(overlapStart), aEnd = pointOnA(overlapEnd);
            const bStart = pointOnB(overlapStart), bEnd = pointOnB(overlapEnd);
            const separationStart = (bStart.x - aStart.x) * rightX + (bStart.z - aStart.z) * rightZ;
            const separationEnd = (bEnd.x - aEnd.x) * rightX + (bEnd.z - aEnd.z) * rightZ;
            if (separationStart * separationEnd <= 0 ||
                Math.abs(separationStart) >= 11 || Math.abs(separationEnd) >= 11 ||
                Math.abs(aStart.y - bStart.y) > 0.35 || Math.abs(aEnd.y - bEnd.y) > 0.35) continue;

            medianPairKeys.add(pairKey);
            const gapStart = Math.abs(separationStart) - (a.width + b.width) * 0.5;
            const gapEnd = Math.abs(separationEnd) - (a.width + b.width) * 0.5;
            const midStart = {
                x: (aStart.x + bStart.x) * 0.5,
                z: (aStart.z + bStart.z) * 0.5,
                y: (aStart.y + bStart.y) * 0.5
            };
            const midEnd = {
                x: (aEnd.x + bEnd.x) * 0.5,
                z: (aEnd.z + bEnd.z) * 0.5,
                y: (aEnd.y + bEnd.y) * 0.5
            };
            const medianAsphalt = createSlopedTaperQuadGeo(
                midStart.x, midStart.y, midStart.z,
                midEnd.x, midEnd.y, midEnd.z,
                Math.max(0, gapStart) * 0.5, Math.max(0, gapEnd) * 0.5
            );
            if (medianAsphalt && Math.max(gapStart, gapEnd) > 0.05) roadBuckets.asphalt.push(medianAsphalt);

            const medianLine = createSlopedQuadGeo(
                midStart.x, midStart.y + RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT, midStart.z,
                midEnd.x, midEnd.y + RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT, midEnd.z,
                0.09, 0
            );
            if (medianLine) roadMarkingGeos.push(medianLine);

            const corridor = {
                x1: midStart.x, z1: midStart.z,
                x2: midEnd.x, z2: midEnd.z,
                halfW: Math.max(0.75, Math.max(Math.abs(separationStart), Math.abs(separationEnd)) * 0.5 + 0.6)
            };
            narrowMedianSegments.push(corridor);

            const rawAHeadingX = (a.rawX2 - a.rawX1) / aLen;
            const rawAHeadingZ = (a.rawZ2 - a.rawZ1) / aLen;
            const rawBHeadingX = (b.rawX2 - b.rawX1) / bLen;
            const rawBHeadingZ = (b.rawZ2 - b.rawZ1) / bLen;
            const aMidX = (a.x1 + a.x2) * 0.5, aMidZ = (a.z1 + a.z2) * 0.5;
            const bMidX = (b.x1 + b.x2) * 0.5, bMidZ = (b.z1 + b.z2) * 0.5;
            const sideA = Math.sign((bMidX - aMidX) * -rawAHeadingZ + (bMidZ - aMidZ) * rawAHeadingX);
            const sideB = Math.sign((aMidX - bMidX) * -rawBHeadingZ + (aMidZ - bMidZ) * rawBHeadingX);
            [[a.wayId, sideA], [b.wayId, sideB]].forEach(([wayId, side]) => {
                if (!side) return;
                let votes = pairedMedianWaySideVotes.get(wayId);
                if (!votes) { votes = { positive: 0, negative: 0 }; pairedMedianWaySideVotes.set(wayId, votes); }
                if (side > 0) votes.positive++;
                else votes.negative++;
            });
        }
    });

    const pairedMedianInnerSideByWay = new Map();
    pairedMedianWaySideVotes.forEach((votes, wayId) => {
        if (votes.positive !== votes.negative) {
            pairedMedianInnerSideByWay.set(wayId, votes.positive > votes.negative ? 1 : -1);
        }
    });
    narrowMedianSegments.forEach(segment => {
        const minGX = Math.floor((Math.min(segment.x1, segment.x2) - segment.halfW) / GRID_SIZE);
        const maxGX = Math.floor((Math.max(segment.x1, segment.x2) + segment.halfW) / GRID_SIZE);
        const minGZ = Math.floor((Math.min(segment.z1, segment.z2) - segment.halfW) / GRID_SIZE);
        const maxGZ = Math.floor((Math.max(segment.z1, segment.z2) + segment.halfW) / GRID_SIZE);
        for (let gx = minGX; gx <= maxGX; gx++) {
            for (let gz = minGZ; gz <= maxGZ; gz++) {
                const key = `${gx}_${gz}`;
                let cell = narrowMedianGrid.get(key);
                if (!cell) { cell = []; narrowMedianGrid.set(key, cell); }
                cell.push(segment);
            }
        }
    });
    const isInsideNarrowMedian = (x, z, ux, uz) => (narrowMedianGrid.get(`${Math.floor(x / GRID_SIZE)}_${Math.floor(z / GRID_SIZE)}`) || [])
        .some(segment => {
            const dx = segment.x2 - segment.x1, dz = segment.z2 - segment.z1;
            const len = Math.hypot(dx, dz) || 1;
            if (Math.abs(ux * dx / len + uz * dz / len) < 0.85) return false;
            return distToSegment(x, z, segment).dist <= segment.halfW;
        });

    const idealizeRoadPolyline = (rawPts, rawIds) => {
        if (!rawPts || rawPts.length < 3) return { pts: rawPts, ids: rawIds };
        // 1. Mikro düğümleri (< 4 m) birleştir; kavşak düğümlerini (degree >= 3) ve uçları koru
        const step1Pts = [rawPts[0]];
        const step1Ids = [rawIds[0]];
        for (let i = 1; i < rawPts.length; i++) {
            const cur = rawPts[i];
            const id = rawIds[i];
            const prev = step1Pts[step1Pts.length - 1];
            const deg = (nodeNeighborIds.get(id) && nodeNeighborIds.get(id).size) || 2;
            const isLast = i === rawPts.length - 1;
            const dist = Math.hypot(cur.x - prev.x, cur.z - prev.z);
            if (isLast || deg >= 3 || dist >= 4.0) {
                step1Pts.push(cur);
                step1Ids.push(id);
            } else if (i + 1 < rawPts.length) {
                const next = rawPts[i + 1];
                const a1 = Math.atan2(cur.x - prev.x, cur.z - prev.z);
                const a2 = Math.atan2(next.x - cur.x, next.z - cur.z);
                if (Math.abs(normalizeAngle(a2 - a1)) > (25 * Math.PI) / 180 && dist >= 1.5) {
                    step1Pts.push(cur);
                    step1Ids.push(id);
                }
            }
        }
        if (step1Pts.length < 3) return { pts: step1Pts, ids: step1Ids };

        // 2. Küçük zig-zag kırılmalarını (< 8° ve < 0.6 m sapma) sadeleştir
        const step2Pts = [step1Pts[0]];
        const step2Ids = [step1Ids[0]];
        const minZigRad = (8 * Math.PI) / 180;
        for (let i = 1; i < step1Pts.length - 1; i++) {
            const pPrev = step2Pts[step2Pts.length - 1];
            const pCurr = step1Pts[i];
            const pNext = step1Pts[i + 1];
            const id = step1Ids[i];
            const deg = (nodeNeighborIds.get(id) && nodeNeighborIds.get(id).size) || 2;
            if (deg >= 3) {
                step2Pts.push(pCurr);
                step2Ids.push(id);
                continue;
            }
            const dx1 = pCurr.x - pPrev.x, dz1 = pCurr.z - pPrev.z;
            const dx2 = pNext.x - pCurr.x, dz2 = pNext.z - pCurr.z;
            const l1 = Math.hypot(dx1, dz1), l2 = Math.hypot(dx2, dz2);
            if (l1 < 0.5 || l2 < 0.5) continue;
            const dot = Math.max(-1, Math.min(1, (dx1 * dx2 + dz1 * dz2) / (l1 * l2)));
            const turnRad = Math.acos(dot);
            const abx = pNext.x - pPrev.x, abz = pNext.z - pPrev.z;
            const abLen = Math.hypot(abx, abz) || 1;
            const perpDist = Math.abs((pCurr.x - pPrev.x) * abz - (pCurr.z - pPrev.z) * abx) / abLen;
            if (turnRad < minZigRad && perpDist < 0.6) {
                continue;
            }
            step2Pts.push(pCurr);
            step2Ids.push(id);
        }
        step2Pts.push(step1Pts[step1Pts.length - 1]);
        step2Ids.push(step1Ids[step1Ids.length - 1]);
        return { pts: step2Pts, ids: step2Ids };
    };

    const smoothPolylineCorners = (rawPts, rawIds) => {
        if (!rawPts || rawPts.length < 3) return { pts: rawPts, ids: rawIds };
        const cleanPts = [rawPts[0]];
        const cleanIds = [rawIds[0]];
        for (let i = 1; i < rawPts.length; i++) {
            const prev = cleanPts[cleanPts.length - 1];
            const cur = rawPts[i];
            if (i === rawPts.length - 1 || Math.hypot(cur.x - prev.x, cur.z - prev.z) >= 0.25) {
                cleanPts.push(cur);
                cleanIds.push(rawIds[i]);
            }
        }
        if (cleanPts.length < 3) return { pts: cleanPts, ids: cleanIds };

        const outPts = [cleanPts[0]];
        const outIds = [cleanIds[0]];
        const minTurn = (6 * Math.PI) / 180;
        const maxTurn = (165 * Math.PI) / 180;

        for (let i = 1; i < cleanPts.length - 1; i++) {
            const pPrev = cleanPts[i - 1];
            const pCurr = cleanPts[i];
            const pNext = cleanPts[i + 1];
            const idCurr = cleanIds[i];
            const nSet = nodeNeighborIds.get(idCurr);
            const degree = nSet ? nSet.size : 2;

            const d1x = pCurr.x - pPrev.x, d1z = pCurr.z - pPrev.z;
            const d2x = pNext.x - pCurr.x, d2z = pNext.z - pCurr.z;
            const l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z);
            if (degree !== 2 || l1 < 1.2 || l2 < 1.2) {
                outPts.push(pCurr);
                outIds.push(idCurr);
                continue;
            }
            const u1x = d1x / l1, u1z = d1z / l1;
            const u2x = d2x / l2, u2z = d2z / l2;
            const dot = Math.max(-1, Math.min(1, u1x * u2x + u1z * u2z));
            const turnRad = Math.acos(dot);
            if (turnRad <= minTurn || turnRad >= maxTurn) {
                outPts.push(pCurr);
                outIds.push(idCurr);
                continue;
            }

            const cut = Math.min(4.5, Math.min(l1, l2) * 0.45, Math.max(2.0, 4.5 * Math.sin(turnRad * 0.5)));
            if (cut < 0.8) {
                outPts.push(pCurr);
                outIds.push(idCurr);
                continue;
            }

            const sx = pCurr.x - u1x * cut, sz = pCurr.z - u1z * cut;
            const ex = pCurr.x + u2x * cut, ez = pCurr.z + u2z * cut;
            const ePrev = nodeElev.get(cleanIds[i - 1]) || 0;
            const eCurr = nodeElev.get(idCurr) || 0;
            const eNext = nodeElev.get(cleanIds[i + 1]) || 0;
            const eStart = eCurr + (ePrev - eCurr) * Math.min(1, cut / l1);
            const eEnd = eCurr + (eNext - eCurr) * Math.min(1, cut / l2);
            const steps = turnRad > (12 * Math.PI) / 180 ? 8 : 6;
            const midStep = Math.floor(steps / 2);
            for (let k = 0; k <= steps; k++) {
                const t = k / steps, it = 1 - t;
                const bx = it * it * sx + 2 * it * t * pCurr.x + t * t * ex;
                const bz = it * it * sz + 2 * it * t * pCurr.z + t * t * ez;
                const be = it * it * eStart + 2 * it * t * eCurr + t * t * eEnd;
                const bid = k === midStep ? idCurr : `${idCurr}_b${k}`;
                if (be > 0 && !nodeElev.has(bid)) nodeElev.set(bid, be);
                outPts.push({ x: bx, z: bz });
                outIds.push(bid);
            }
        }
        outPts.push(cleanPts[cleanPts.length - 1]);
        outIds.push(cleanIds[cleanIds.length - 1]);
        return { pts: outPts, ids: outIds };
    };

    const junctionBranches = new Map();
    const registerJunctionBranch = (nodeId, toPt, widthVal, yVal) => {
        if (!nodeId || !toPt) return;
        const meta = nodeAsphaltMeta.get(nodeId);
        if (!meta) return;
        const dx = toPt.x - meta.x, dz = toPt.z - meta.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) return;
        let list = junctionBranches.get(nodeId);
        if (!list) { list = []; junctionBranches.set(nodeId, list); }
        const ux = dx / len, uz = dz / len;
        if (list.some(b => (b.ux * ux + b.uz * uz) > 0.992)) return;
        list.push({ ux, uz, len, halfW: widthVal * 0.5, y: yVal, ang: Math.atan2(uz, ux) });
    };
    let shopCount = 0;
    const sampleNames = [];
    const placedChurchTowers = [];
    const tryAddChurchTower = (tx, tz, tagsObj) => {
        if (!tagsObj) return;
        const bd = String(tagsObj.building || '').toLowerCase();
        const am = String(tagsObj.amenity || '').toLowerCase();
        const nm = String(tagsObj.name || '').toLowerCase();
        const isRealChurch = bd === 'church' || bd === 'cathedral' || (am === 'place_of_worship' && /kirche|church|dom|kathedrale/.test(nm));
        if (!isRealChurch) return;
        if (placedChurchTowers.some(t => Math.hypot(t.x - tx, t.z - tz) < 45)) return;
        placedChurchTowers.push({ x: tx, z: tz });
        addChurchTower(tx, tz, 0);
    };

    const inspectBrandPoi = (tags) => {
        if (!tags) return null;
        const rawLabel = String(tags.name || tags.brand || tags.operator || tags.shop || '').trim();
        const probe = `${tags.name || ''} ${tags.brand || ''} ${tags.operator || ''}`.toLowerCase();
        const probeCompact = probe.replace(/[\s_-]+/g, '');
        const brandHit = BRAND_SIGN_KEYWORDS.find(k => (k === 'dm' ? /\bdm\b/.test(probe) : (probe.includes(k) || probeCompact.includes(k))));
        if (brandHit || (tags.shop === 'supermarket') || tags.shop || tags.brand) {
            shopCount++;
            if (rawLabel) sampleNames.push(rawLabel);
        }
        if (brandHit || tags.shop === 'supermarket') {
            const label = String(tags.name || tags.brand || tags.operator || 'Supermarkt').trim();
            return (brandHit && !label.toLowerCase().replace(/[\s_-]+/g, '').includes(brandHit))
                ? `${tags.brand || tags.operator || brandHit.toUpperCase()} ${label}`.trim()
                : label;
        }
        return null;
    };

    const detachedHouseTypes = new Set(['house', 'detached', 'semidetached_house', 'terrace', 'bungalow']);
    const flatRoofTypes = new Set(['garage', 'garages', 'shed', 'carport', 'hut', 'roof', 'retail', 'supermarket', 'warehouse', 'industrial', 'commercial']);
    elements.forEach(el => {
        if (el.type === 'node') {
            const tags = el.tags || {}, pos = latLonToXZ(el.lat, el.lon);
            if ((tags.station === 'subway' || (tags.railway === 'station' && tags.subway === 'yes')) && tags.name) {
                subwayStations.push({ x: pos.x, z: pos.z, name: String(tags.name).trim() });
            }
            if (isUndergroundFeature(tags)) return;
            if (tags.railway === 'subway_entrance') {
                subwayEntrances.push({ x: pos.x, z: pos.z });
            }
            if (tags.leisure === 'playground') {
                pendingPlaygrounds.push({ x: pos.x, z: pos.z, id: el.id || 0 });
            }
            const poiKind = classifySensitiveTags(tags);
            if (poiKind) {
                sensitivePOIs.push({ x: pos.x, z: pos.z, kind: poiKind, addrStreet: tags['addr:street'] || '' });
                const title = tags.name || poiKind, k = `${title}_${Math.round(pos.x)}_${Math.round(pos.z)}`;
                if (!labeledPOIs.has(k)) {
                    pendingStreetPoiLabels.push({
                        text: `${poiKind === 'kita' ? '🧸 ' : poiKind === 'schule' ? '🏫 ' : poiKind === 'krankenhaus' ? '🏥 ' : '⛪ '}${title}`,
                        x: pos.x,
                        z: pos.z,
                        minTowerTopY: poiKind === 'kirche' ? 25.0 : undefined
                    });
                    labeledPOIs.add(k);
                }
                if (poiKind === 'kirche') tryAddChurchTower(pos.x, pos.z, tags);
            }
            const nodePoi3D = extractPoi3DFromTags(tags);
            if (nodePoi3D) {
                pendingElementPois3D.push({ isNode: true, poi: nodePoi3D, x: pos.x, z: pos.z });
            } else {
                const lm = classifyLandmark(tags);
                const brandLabel = inspectBrandPoi(tags);
                if (lm && lm.kind === 'fuel') pendingGasStations.push({ x: pos.x, z: pos.z, label: lm.label, bg: lm.bg, fg: lm.fg });
                else if (lm && lm.kind === 'transit') pendingTransit.push({ x: pos.x, z: pos.z, transitType: lm.transitType, label: lm.label });
                else if (lm && (lm.kind === 'tuv' || lm.kind === 'mall' || lm.kind === 'market') && !brandLabel) pendingRoofSigns.push({ x: pos.x, z: pos.z, isNode: true, label: lm.label, bg: lm.bg, fg: lm.fg, border: lm.border });
                if (brandLabel) {
                    pendingBrandFacadeSigns.push({ isNode: true, label: brandLabel, cx: pos.x, cz: pos.z });
                }
            }
            if (tags.highway === 'bus_stop' || tags.public_transport === 'platform' || tags.public_transport === 'stop_position') osmBusStopNodes.push({ x: pos.x, z: pos.z });
            if (tags.highway === 'crossing') {
                const cv = String(tags.crossing || '').toLowerCase();
                const hasTrafficSig = cv === 'traffic_signals' || String(tags['crossing:signals'] || '').toLowerCase() === 'yes';
                if (!hasTrafficSig && (isRealZebraCrossingNode(tags) || cv === 'zebra' || cv === 'uncontrolled')) {
                    crossingNodes.push({ x: pos.x, z: pos.z, isUncontrolled: cv === 'uncontrolled' });
                }
            }
            if (tags.highway === 'traffic_signals' || tags.highway === 'stop' || tags.highway === 'give_way' || tags.traffic_sign) specialNodes.push(el);
            return;
        }
        if (el.type !== 'way' || !el.geometry) return;
        const tags = el.tags || {};
        const buildingSuppressed = suppressedBuildingElements.has(el);
        const buildingTag = buildingSuppressed ? null : (tags['building:part'] || tags.building);
        if (el.geometry.length < 2) {
            if (buildingTag) console.warn('[BUILDING_POLYGON_INVALID]', el.id, 'insufficient points');
            return;
        }

        const wayPoi = classifySensitiveTags(tags);
        const wayLm = classifyLandmark(tags);
        const wayPts = el.geometry.map(pt => latLonToXZ(pt.lat, pt.lon));
        const midPt = wayPts.reduce((acc, p) => ({ x: acc.x + p.x / wayPts.length, z: acc.z + p.z / wayPts.length }), { x: 0, z: 0 });
        const defaultLevels = (wayLm && (wayLm.kind === 'market' || wayLm.kind === 'tuv')) ? 2 : 4;
        const bType = String(buildingTag || 'yes').toLowerCase();
        const buildingPts = wayPts.slice();
        if (buildingPts.length > 3 && Math.hypot(
            buildingPts[0].x - buildingPts[buildingPts.length - 1].x,
            buildingPts[0].z - buildingPts[buildingPts.length - 1].z
        ) < 0.1) buildingPts.pop();
        let twiceArea = 0;
        if (buildingTag && buildingPts.length >= 3) {
            for (let i = 0; i < buildingPts.length; i++) {
                const a = buildingPts[i], b = buildingPts[(i + 1) % buildingPts.length];
                twiceArea += a.x * b.z - b.x * a.z;
            }
        }
        const areaM2 = Math.abs(twiceArea) * 0.5;
        const hasValidBuildingFootprint = buildingPts.length >= 3 &&
            buildingPts.every(pt => Number.isFinite(pt.x) && Number.isFinite(pt.z)) &&
            areaM2 > 1e-4;
        if (buildingTag && !hasValidBuildingFootprint) {
            console.warn('[BUILDING_POLYGON_INVALID]', el.id, 'degenerate footprint');
        }
        let levels = defaultLevels;
        let wallH = defaultLevels * 3.2;
        if (buildingTag) {
            const taggedHeight = Number.parseFloat(tags.height);
            const taggedLevels = Number.parseFloat(tags['building:levels']);
            if (Number.isFinite(taggedHeight) && taggedHeight >= 2.2) {
                wallH = taggedHeight;
                levels = Math.max(1, Math.round(wallH / 3.2));
            } else if (Number.isFinite(taggedLevels) && taggedLevels > 0) {
                levels = taggedLevels;
                wallH = levels * 3.2;
            } else if (['garage', 'garages', 'shed', 'carport', 'hut', 'roof'].includes(bType)) {
                levels = 1;
                wallH = 2.8;
            } else if (bType === 'bungalow') {
                levels = 1;
                wallH = 3.2;
            } else if (['house', 'detached', 'semidetached_house', 'terrace'].includes(bType)) {
                levels = ['semidetached_house', 'terrace'].includes(bType) ? 2 : 1.5;
                wallH = levels === 2 ? 6.0 : 4.8;
            } else if (['retail', 'supermarket', 'warehouse', 'industrial', 'commercial'].includes(bType)) {
                levels = 2;
                wallH = 5.5;
            } else if (['apartments', 'residential', 'dormitory'].includes(bType)) {
                levels = bType === 'dormitory' ? 4 : 3;
                wallH = levels === 4 ? 13.5 : 10.5;
            } else if (bType === 'yes') {
                if (areaM2 < 45) {
                    levels = 1;
                    wallH = 2.8;
                } else if (areaM2 <= 170) {
                    levels = 1.5;
                    wallH = 5.2;
                } else if (areaM2 <= 500) {
                    levels = 3;
                    wallH = 11.0;
                } else {
                    levels = 3;
                    wallH = 9.5;
                }
            } else if (['church', 'cathedral', 'mosque', 'temple'].includes(bType)) {
                levels = 4;
                wallH = 13;
            } else if (['school', 'university', 'college', 'hospital', 'office', 'hotel', 'civic', 'government'].includes(bType)) {
                levels = 3;
                wallH = 9.5;
            } else {
                levels = 2;
                wallH = 6.4;
            }
        }
        const isDetachedHouse = detachedHouseTypes.has(bType) ||
            (bType === 'yes' && areaM2 >= 45 && areaM2 <= 170);
        const isFlatRoof = flatRoofTypes.has(bType) || (bType === 'yes' && areaM2 > 170) ||
            ['supermarket', 'warehouse', 'industrial', 'commercial'].includes(String(tags.shop || '').toLowerCase()) ||
            Boolean(wayLm && wayLm.kind === 'market');

        const wayPoi3D = extractPoi3DFromTags(tags);
        if ((tags.station === 'subway' || (tags.railway === 'station' && tags.subway === 'yes')) && tags.name) {
            subwayStations.push({ x: midPt.x, z: midPt.z, name: String(tags.name).trim() });
        }
        if (tags.leisure === 'playground' && !isUndergroundFeature(tags) && wayPts.length >= 3) {
            const pgShape = new THREE.Shape();
            wayPts.forEach((pt, idx) => {
                if (idx === 0) pgShape.moveTo(pt.x, -pt.z);
                else pgShape.lineTo(pt.x, -pt.z);
            });
            pgShape.closePath();
            const pgFloor = new THREE.ShapeGeometry(pgShape);
            pgFloor.rotateX(-Math.PI / 2);
            pgFloor.translate(0, -0.02, 0);
            playgroundGroundGeos.push(pgFloor);
            for (let i = 0; i < wayPts.length; i++) {
                const a = wayPts[i], b = wayPts[(i + 1) % wayPts.length];
                const dx = b.x - a.x, dz = b.z - a.z;
                const segLen = Math.hypot(dx, dz);
                if (segLen < 0.4) continue;
                const borderGeo = new THREE.BoxGeometry(0.22, 0.18, segLen);
                borderGeo.rotateY(Math.atan2(dx, dz));
                borderGeo.translate((a.x + b.x) * 0.5, 0.03, (a.z + b.z) * 0.5);
                playgroundWoodGeos.push(borderGeo);
            }
            pendingPlaygrounds.push({ x: midPt.x, z: midPt.z, id: el.id || 0 });
        }
        const isFuelWay = !wayPoi3D && wayLm && wayLm.kind === 'fuel';
        if (isFuelWay) {
            pendingGasStations.push({ x: midPt.x, z: midPt.z, label: wayLm.label, bg: wayLm.bg, fg: wayLm.fg });
        }

        if (wayPoi) {
            sensitivePOIs.push({ x: midPt.x, z: midPt.z, kind: wayPoi, addrStreet: (el.tags && el.tags['addr:street']) || '' });
            const title = (el.tags && el.tags.name) || wayPoi, pk = `${title}_${Math.round(midPt.x)}_${Math.round(midPt.z)}`;
            if (!labeledPOIs.has(pk)) {
                pendingStreetPoiLabels.push({
                    text: `${wayPoi === 'kita' ? '🧸 ' : wayPoi === 'schule' ? '🏫 ' : wayPoi === 'krankenhaus' ? '🏥 ' : '⛪ '}${title}`,
                    x: midPt.x,
                    z: midPt.z,
                    minTowerTopY: wayPoi === 'kirche' ? 25.0 : undefined
                });
                labeledPOIs.add(pk);
            }
            if (wayPoi === 'kirche') tryAddChurchTower(midPt.x, midPt.z, el.tags);
        }

        const wayBrandLabel = inspectBrandPoi(el.tags);
        let bHeight = 8;
        if (!isFuelWay && buildingTag && hasValidBuildingFootprint && !ignoredBuildingTypes.has(String(buildingTag).toLowerCase())) {
            const shape = new THREE.Shape();
            buildingPts.forEach((pos, idx) => {
                if (idx === 0) shape.moveTo(pos.x, -pos.z); else shape.lineTo(pos.x, -pos.z);
            });
            shape.closePath();
            if (Array.isArray(el.holes)) {
                el.holes.forEach(ring => {
                    if (!Array.isArray(ring) || ring.length < 3) return;
                    const holePts = ring.map(pt => latLonToXZ(pt.lat, pt.lon));
                    if (holePts.length > 3 && Math.hypot(
                        holePts[0].x - holePts[holePts.length - 1].x,
                        holePts[0].z - holePts[holePts.length - 1].z
                    ) < 0.1) holePts.pop();
                    if (holePts.length < 3) return;
                    const hole = new THREE.Path();
                    holePts.forEach((pos, idx) => {
                        if (idx === 0) hole.moveTo(pos.x, -pos.z); else hole.lineTo(pos.x, -pos.z);
                    });
                    hole.closePath();
                    shape.holes.push(hole);
                });
            }
            const pIdx = Math.abs(el.id) % hamburgPalettes.length;
            const isPitchedRoof = isDetachedHouse && !isFlatRoof;
            bHeight = wallH || 8;
            const bTag = bType;
            const shopTag = String(el.tags.shop || '').toLowerCase();
            const amTag = String(el.tags.amenity || '').toLowerCase();
            const wid = Number(el.id) || Math.round(midPt.x * 13 + midPt.z * 7);
            const h = Math.abs(((wid ^ (wid >> 13)) * 2654435761) >>> 0) % 100;
            const hasAnyTag = (arr) => arr.some(t => bTag === t || shopTag === t || amTag === t);
            const isRetailB = hasAnyTag(['retail', 'commercial', 'supermarket', 'mall', 'department_store']) || !!(wayLm && (wayLm.kind === 'mall' || wayLm.kind === 'market'));
            const isPublicB = hasAnyTag(['school', 'kindergarten', 'university', 'college', 'hospital', 'clinic', 'public', 'civic', 'government', 'townhall', 'police', 'fire_station']) || !!(wayPoi && (wayPoi === 'schule' || wayPoi === 'kita' || wayPoi === 'krankenhaus'));
            const isOfficeB = hasAnyTag(['office', 'industrial', 'warehouse']) || !!(wayLm && wayLm.kind === 'tuv');

            let bKind;
            if (isRetailB) {
                bKind = h < 45 ? 'retail_green' : (h < 88 ? 'retail_navy' : 'office');
            } else if (isPublicB) {
                bKind = h < 45 ? 'plaster_cream' : (h < 78 ? 'office' : 'brick_rotklinker');
            } else if (isOfficeB) {
                bKind = h < 72 ? 'office' : (h < 90 ? 'plaster_grey' : 'brick_rotklinker');
            } else {
                bKind = h < 35 ? 'brick_rotklinker' : (h < 62 ? 'brick_red' : (h < 82 ? 'plaster_cream' : 'plaster_grey'));
            }

            const wg = new THREE.ExtrudeGeometry(shape, { depth: wallH, bevelEnabled: false });
            wg.rotateX(-Math.PI / 2);
            wg.computeBoundingBox();
            const wgMinY = wg.boundingBox ? wg.boundingBox.min.y : 0;
            if (wgMinY !== RENDER_LAYERS.GROUND) wg.translate(0, RENDER_LAYERS.GROUND - wgMinY, 0);
            if (wg.attributes.uv) {
                const uvArr = wg.attributes.uv.array;
                for (let uvi = 1; uvi < uvArr.length; uvi += 2) {
                    uvArr[uvi] -= 0.55;
                }
                wg.attributes.uv.needsUpdate = true;
            }
            let rg, roofTopY = wallH + 0.25, roofRise = 0;
            if (isPitchedRoof) {
                let longestDx = 1, longestDz = 0, longestEdgeLen = 0;
                for (let i = 0; i < buildingPts.length; i++) {
                    const a = buildingPts[i], b = buildingPts[(i + 1) % buildingPts.length];
                    const dx = b.x - a.x, dz = b.z - a.z;
                    const len = Math.hypot(dx, dz);
                    if (len > longestEdgeLen) {
                        longestDx = dx / len;
                        longestDz = dz / len;
                        longestEdgeLen = len;
                    }
                }
                let angle = Math.atan2(longestDz, longestDx);
                const projectFootprint = () => {
                    const cosA = Math.cos(angle), sinA = Math.sin(angle);
                    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
                    buildingPts.forEach(pt => {
                        const u = pt.x * cosA + pt.z * sinA;
                        const v = -pt.x * sinA + pt.z * cosA;
                        minU = Math.min(minU, u);
                        maxU = Math.max(maxU, u);
                        minV = Math.min(minV, v);
                        maxV = Math.max(maxV, v);
                    });
                    return { minU, maxU, minV, maxV };
                };
                let bounds = projectFootprint();
                if (bounds.maxU - bounds.minU < bounds.maxV - bounds.minV) {
                    angle += Math.PI / 2;
                    bounds = projectFootprint();
                }
                const lenU = bounds.maxU - bounds.minU;
                const lenV = bounds.maxV - bounds.minV;
                const centerU = (bounds.minU + bounds.maxU) * 0.5;
                const centerV = (bounds.minV + bounds.maxV) * 0.5;
                const cosA = Math.cos(angle), sinA = Math.sin(angle);
                const cx = centerU * cosA - centerV * sinA;
                const cz = centerU * sinA + centerV * cosA;
                const eave = 0.125;
                const minU = -lenU * 0.5 - eave, maxU = lenU * 0.5 + eave;
                const minV = -lenV * 0.5 - eave, maxV = lenV * 0.5 + eave;
                roofRise = Math.max(1.8, Math.min(2.8, lenV * 0.35));
                const positions = [];
                const addTriangle = (a, b, c, faceUp = false) => {
                    if (faceUp) {
                        const normalY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
                        if (normalY < 0) [b, c] = [c, b];
                    }
                    positions.push(...a, ...b, ...c);
                };
                const addQuad = (a, b, c, d) => {
                    addTriangle(a, b, c, true);
                    addTriangle(a, c, d, true);
                };
                const ridgeV = 0;
                addQuad(
                    [minU, wallH, minV], [minU, wallH + roofRise, ridgeV],
                    [maxU, wallH + roofRise, ridgeV], [maxU, wallH, minV]
                );
                addQuad(
                    [minU, wallH, maxV], [minU, wallH + roofRise, ridgeV],
                    [maxU, wallH + roofRise, ridgeV], [maxU, wallH, maxV]
                );
                addTriangle([minU, wallH, minV], [minU, wallH, maxV], [minU, wallH + roofRise, ridgeV]);
                addTriangle([maxU, wallH, minV], [maxU, wallH + roofRise, ridgeV], [maxU, wallH, maxV]);
                rg = new THREE.BufferGeometry();
                rg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
                rg.rotateY(-angle);
                rg.translate(cx, 0, cz);
                rg.computeVertexNormals();
                rg.computeBoundingBox();
                roofTopY = wallH + roofRise;
            } else {
                rg = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false });
                rg.rotateX(-Math.PI / 2);
                rg.translate(0, wallH, 0);
                rg.computeBoundingBox();
                roofTopY = rg.boundingBox ? rg.boundingBox.max.y : (wallH + 0.25);
            }
            const buildingRecord = buildingGridRecordsByElement.get(el);
            if (buildingRecord) buildingRecord.roofTopY = roofTopY;

            if (useBuildingDetail) {
                detailWallBuckets[bKind].push(wg);
                detailRoofBuckets[bKind].push(rg);
                roofEntries.push({ x: midPt.x, z: midPt.z, height: bHeight + roofRise, roofTopY, kind: bKind });
            } else {
                if (wayLm && (wayLm.kind === 'mall' || wayLm.kind === 'market' || wayLm.kind === 'tuv')) {
                    mallWallGeos.push(wg);
                } else if (wayPoi && (wayPoi === 'schule' || wayPoi === 'kita' || wayPoi === 'krankenhaus')) {
                    schoolWallGeos.push(wg);
                } else {
                    wallBuckets[pIdx].push(wg);
                }
                roofBuckets[pIdx].push(rg);
            }

            if (!wayPoi3D && wayLm && (wayLm.kind === 'mall' || wayLm.kind === 'market' || wayLm.kind === 'tuv') && !wayBrandLabel) {
                pendingRoofSigns.push({ x: midPt.x, z: midPt.z, wayPts, wallH, label: wayLm.label, bg: wayLm.bg, fg: wayLm.fg, border: wayLm.border });
            } else if (wayPoi && (wayPoi === 'schule' || wayPoi === 'kita' || wayPoi === 'krankenhaus')) {
                pendingRoofSigns.push({ x: midPt.x, z: midPt.z, wayPts, wallH, label: (el.tags.name || wayPoi.toUpperCase()), bg: wayPoi === 'krankenhaus' ? '#dc2626' : '#0369a1', fg: '#ffffff', border: '#ffffff' });
            }
        }
        if (wayPoi3D) {
            pendingElementPois3D.push({
                isNode: false,
                poi: wayPoi3D,
                x: midPt.x,
                z: midPt.z,
                pts: wayPts,
                isBuilding: Boolean(buildingTag),
                bHeight: bHeight || 0
            });
        } else if (wayBrandLabel && !buildingSuppressed) {
            pendingBrandFacadeSigns.push({ isNode: false, label: wayBrandLabel, cx: midPt.x, cz: midPt.z, bHeight, pts: wayPts });
        }

        const rwType = String(tags.railway || '').toLowerCase();
        if (['rail', 'light_rail', 'subway', 'tram', 'narrow_gauge'].includes(rwType) && !isUndergroundFeature(tags)) {
            const isBridgeRw = tags.bridge === 'yes' || tags.bridge === 'viaduct' || Number(tags.layer) > 0;
            const isOvergroundSubway = rwType !== 'subway' || isBridgeRw || String(tags.location || '').toLowerCase() === 'overground' || String(tags.embankment || '').toLowerCase() === 'yes';
            if (isOvergroundSubway && wayPts.length >= 2) {
                const halfW = rwType === 'tram' ? 1.2 : 1.6;
                const isMainTrainLine = !['yard', 'siding'].includes(String(tags.service || '').toLowerCase()) &&
                    (rwType === 'rail' || rwType === 'light_rail' || rwType === 'subway' || rwType === 'tram');
                pendingRailwayWays.push({ pts: wayPts, halfW, isMainTrainLine });
            }
        }

        if (el.tags && (el.tags.highway || el.tags.cycleway || el.tags.bicycle === 'designated')) {
            const props = getHighwayRenderProps(el);
            if (!props) return;
            const { type, isForwardOnly, isReverseOnly, isOneway, width, bucketKey, baseYOffset, fwdLaneInfo, bwdLaneInfo, fwdCount, bwdCount, totalLanes, hasAuxRightLane } = props;
            const streetName = el.tags.name || "";
            const laneTransitionNodes = splitLaneNodesByRoad.get(splitRoadKey(type, streetName));
            const isRoundaboutWay = el.tags.junction === 'roundabout';
            const isBuildingPassage = el.tags.tunnel === 'building_passage' || el.tags.indoor === 'yes';
            const isDrivable = drivableTypes.includes(type) && !isBuildingPassage;

            const cwTag = String(el.tags.cycleway || '').toLowerCase();
            const cwBoth = String(el.tags['cycleway:both'] || '').toLowerCase();
            const cwRight = String(el.tags['cycleway:right'] || '').toLowerCase();
            const cwLeft = String(el.tags['cycleway:left'] || '').toLowerCase();
            const isDrawCw = v => ['lane', 'track', 'opposite_lane', 'opposite_track'].includes(v);
            let drawCycleRight = bucketKey === 'asphalt' && (isDrawCw(cwRight) || isDrawCw(cwBoth) || (isDrawCw(cwTag) && !isReverseOnly));
            let drawCycleLeft = bucketKey === 'asphalt' && (isDrawCw(cwLeft) || isDrawCw(cwBoth) || (isDrawCw(cwTag) && (!isOneway || isReverseOnly)));
            const pairedInnerSide = pairedMedianInnerSideByWay.get(String(el.id));
            if (pairedInnerSide > 0) drawCycleRight = false;
            else if (pairedInnerSide < 0) drawCycleLeft = false;

            const zStr = `${el.tags['zone:maxspeed'] || ''} ${el.tags['maxspeed:type'] || ''} ${el.tags['source:maxspeed'] || ''}`.toLowerCase();
            const isZone = zStr.includes('zone30') || zStr.includes('zone:30') || zStr.includes('de:zone30');
            const rawSpeed = String(el.tags.maxspeed || '').trim().toLowerCase();
            let limit = rawSpeed === 'none' ? 130 : parseInt(rawSpeed);
            if (isNaN(limit)) {
                if (type === 'motorway') limit = 130;
                else if (type === 'motorway_link' || type === 'trunk' || type === 'trunk_link') limit = 80;
                else if (type === 'living_street') limit = 10;
                else if (isZone || ['residential', 'service'].includes(type)) limit = 30;
                else limit = 50;
            }

            const rawLayer = parseInt(el.tags.layer);
            const layer = isNaN(rawLayer) ? 0 : rawLayer;

            const rawPts = el.geometry.map(pt => latLonToXZ(pt.lat, pt.lon));
            const rawIds = rawPts.map((p, i) => el.nodes ? String(el.nodes[i]) : `${Math.round(p.x * 2)}_${Math.round(p.z * 2)}`);
            const idealizedWay = (bucketKey === 'asphalt' || bucketKey === 'cycleway')
                ? idealizeRoadPolyline(rawPts, rawIds)
                : { pts: rawPts, ids: rawIds };
            const smoothedWay = (bucketKey === 'asphalt' || bucketKey === 'cycleway')
                ? smoothPolylineCorners(idealizedWay.pts, idealizedWay.ids)
                : idealizedWay;
            const pts = smoothedWay.pts;
            const ids = smoothedWay.ids;
            if (bucketKey === 'walkway' && pts.length >= 1) {
                const mp = pts[Math.floor(pts.length / 2)];
                footwayPts.push({ x: mp.x, z: mp.z });
            } else if ((bucketKey === 'cycleway' || drawCycleRight || drawCycleLeft || (el.tags && (el.tags.cycleway || el.tags['cycleway:right'] || el.tags['cycleway:left'] || el.tags['cycleway:both']))) && pts.length >= 1) {
                const mp = pts[Math.floor(pts.length / 2)];
                cyclewayPts.push({ x: mp.x, z: mp.z });
            }

            if (streetName && isDrivable && !labeledStreets.has(streetName)) {
                const midIdx = Math.floor(pts.length / 2);
                const mid = pts[midIdx];
                const midY = baseYOffset + (nodeElev.get(ids[midIdx]) || 0);
                createStreetLabel(streetName, mid.x, mid.z, false, midY);
                labeledStreets.add(streetName);
            }

            const isMajorRoad = mainRoadTypes.includes(type);
            if (bucketKey === 'cycleway' && pts.length >= 2) {
                const cycElevs = ids.map(id => nodeElev.get(id) || 0);
                pendingCyclewayPaths.push({ pts, elevs: cycElevs, halfW: width * 0.5, latOff: 0, wayId: el.id, addEndCaps: true, isSeparateCycleway: true });
            } else if (bucketKey === 'asphalt' && (drawCycleRight || drawCycleLeft) && pts.length >= 2) {
                const laneElevs = ids.map(id => nodeElev.get(id) || 0);
                if (drawCycleRight) {
                    const rOff = width * 0.5 + 0.50;
                    pendingCyclewayPaths.push({ pts, elevs: laneElevs, halfW: 0.65, latOff: rOff, wayId: el.id });
                }
                if (drawCycleLeft) {
                    const lOff = -(width * 0.5 + 0.50);
                    pendingCyclewayPaths.push({ pts, elevs: laneElevs, halfW: 0.65, latOff: lOff, wayId: el.id });
                }
            }

            for (let i = 0; i < pts.length - 1; i++) {
                const p1 = pts[i], p2 = pts[i + 1];
                const dx = p2.x - p1.x, dz = p2.z - p1.z, len = Math.hypot(dx, dz);
                if (len < 0.1) continue;

                const id1 = ids[i], id2 = ids[i + 1];
                const e1 = nodeElev.get(id1) || 0, e2 = nodeElev.get(id2) || 0;
                const y1 = baseYOffset + e1, y2 = baseYOffset + e2;
                const yMid = (y1 + y2) * 0.5;
                const isSlopedOrElevated = (e1 > 0.05 || e2 > 0.05);

                const segAngle = Math.atan2(dx, dz);
                const midSegX = (p1.x + p2.x) * 0.5, midSegZ = (p1.z + p2.z) * 0.5;

                if (bucketKey === 'asphalt') {
                    registerJunctionBranch(id1, p2, width, y1);
                    registerJunctionBranch(id2, p1, width, y2);
                    const halfBase = width * 0.5;
                    const deg1 = nodeNeighborIds.get(id1) ? nodeNeighborIds.get(id1).size : 1;
                    const deg2 = nodeNeighborIds.get(id2) ? nodeNeighborIds.get(id2).size : 1;
                    const hw1 = deg1 === 2 ? Math.min(width * 1.45, nodeMaxWidth.get(id1) || width) / 2 : halfBase;
                    const hw2 = deg2 === 2 ? Math.min(width * 1.45, nodeMaxWidth.get(id2) || width) / 2 : halfBase;
                    const pushLinearWidthTransition = (ax, ay, az, bx, by, bz, startHW, endHW, steps = 4) => {
                        for (let s = 0; s < steps; s++) {
                            const u0 = s / steps, u1 = (s + 1) / steps;
                            const seg = createSlopedTaperQuadGeo(
                                ax + (bx - ax) * u0, ay + (by - ay) * u0, az + (bz - az) * u0,
                                ax + (bx - ax) * u1, ay + (by - ay) * u1, az + (bz - az) * u1,
                                startHW + (endHW - startHW) * u0,
                                startHW + (endHW - startHW) * u1
                            );
                            if (seg) roadBuckets.asphalt.push(seg);
                        }
                    };
                    if (Math.abs(hw1 - hw2) > 0.15) {
                        const taperDist = 12;
                        if (len > taperDist) {
                            if (Math.abs(hw1 - halfBase) > 0.15 && Math.abs(hw2 - halfBase) <= 0.15) {
                                const t = taperDist / len;
                                const mx = p1.x + dx * t, mz = p1.z + dz * t, my = y1 + (y2 - y1) * t;
                                pushLinearWidthTransition(p1.x, y1, p1.z, mx, my, mz, hw1, halfBase);
                                const g2 = createSlopedQuadGeo(mx, my, mz, p2.x, y2, p2.z, halfBase, 0);
                                if (g2) roadBuckets.asphalt.push(g2);
                            } else if (Math.abs(hw2 - halfBase) > 0.15 && Math.abs(hw1 - halfBase) <= 0.15) {
                                const t = (len - taperDist) / len;
                                const mx = p1.x + dx * t, mz = p1.z + dz * t, my = y1 + (y2 - y1) * t;
                                const g1 = createSlopedQuadGeo(p1.x, y1, p1.z, mx, my, mz, halfBase, 0);
                                if (g1) roadBuckets.asphalt.push(g1);
                                pushLinearWidthTransition(mx, my, mz, p2.x, y2, p2.z, halfBase, hw2);
                            } else {
                                const t1 = Math.min(taperDist, len * 0.45) / len;
                                const t2 = Math.max(1 - taperDist / len, 0.55);
                                const m1x = p1.x + dx * t1, m1z = p1.z + dz * t1, m1y = y1 + (y2 - y1) * t1;
                                const m2x = p1.x + dx * t2, m2z = p1.z + dz * t2, m2y = y1 + (y2 - y1) * t2;
                                pushLinearWidthTransition(p1.x, y1, p1.z, m1x, m1y, m1z, hw1, halfBase);
                                const g2 = createSlopedQuadGeo(m1x, m1y, m1z, m2x, m2y, m2z, halfBase, 0);
                                if (g2) roadBuckets.asphalt.push(g2);
                                pushLinearWidthTransition(m2x, m2y, m2z, p2.x, y2, p2.z, halfBase, hw2);
                            }
                        } else {
                            pushLinearWidthTransition(p1.x, y1, p1.z, p2.x, y2, p2.z, hw1, hw2);
                        }
                    } else {
                        const rg = createSlopedQuadGeo(p1.x, y1, p1.z, p2.x, y2, p2.z, halfBase, 0);
                        if (rg) roadBuckets.asphalt.push(rg);
                    }
                } else if (bucketKey !== 'cycleway') {
                    const rg = createSlopedQuadGeo(p1.x, y1, p1.z, p2.x, y2, p2.z, width * 0.5, 0);
                    if (rg) roadBuckets[bucketKey].push(rg);
                    if (!isSlopedOrElevated) {
                        const jg = new THREE.CircleGeometry(width / 2, 8);
                        jg.rotateX(-Math.PI / 2); jg.translate(p1.x, y1, p1.z);
                        roadBuckets[bucketKey].push(jg);
                    }
                }

                if (hasAuxRightLane && bucketKey === 'asphalt') {
                    const auxLane = createSlopedQuadGeo(p1.x, y1, p1.z, p2.x, y2, p2.z, 1.6, (width * 0.5) + 1.6);
                    if (auxLane) roadBuckets.asphalt.push(auxLane);

                    const markOffset = RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT;
                    for (let d = 0; d + 3.0 <= len; d += 6.0) {
                        const t0 = d / len, t1 = (d + 3.0) / len;
                        const separator = createSlopedQuadGeo(
                            p1.x + dx * t0, y1 + (y2 - y1) * t0 + markOffset, p1.z + dz * t0,
                            p1.x + dx * t1, y1 + (y2 - y1) * t1 + markOffset, p1.z + dz * t1,
                            0.14, width * 0.5
                        );
                        if (separator) roadMarkingGeos.push(separator);
                    }
                    const outerLine = createSlopedQuadGeo(
                        p1.x, y1 + markOffset, p1.z,
                        p2.x, y2 + markOffset, p2.z,
                        0.07, (width * 0.5) + 3.2
                    );
                    if (outerLine) roadMarkingGeos.push(outerLine);
                }

                const isActualElevatedBridge = Math.max(e1, e2) > 0.15;
                if (isDrivable && isActualElevatedBridge) {
                    const rightX = -dz / len, rightZ = dx / len;
                    const edgeOff = width * 0.5 + 0.25;
                    const slabThick = 0.6;
                    const railH = 0.90;
                    bridgeBarrierCandidates.push({
                        x1: p1.x, z1: p1.z, y1, id1,
                        x2: p2.x, z2: p2.z, y2, id2,
                        edgeOff, slabThick, railH, wayId: el.id, name: streetName,
                        isLowBridge: false,
                        highway: type, width, totalLanes, isOneway,
                        hasCycleRight: drawCycleRight, hasCycleLeft: drawCycleLeft
                    });
                    const deckTop = createSlopedQuadGeo(
                        p1.x, y1 - 0.15, p1.z,
                        p2.x, y2 - 0.15, p2.z,
                        Math.max(0.1, width * 0.5 - 0.2), 0
                    );
                    if (deckTop) bridgeConcreteGeos.push(deckTop);
                    const cycExtra = (drawCycleRight || drawCycleLeft) ? 1.45 : 0;
                    elevatedBridgeFootprints.push({
                        x1: p1.x, z1: p1.z, x2: p2.x, z2: p2.z,
                        outerHalfW: width * 0.5 + cycExtra + 0.55
                    });
                }

                if (isDrivable && isMajorRoad && len >= 4.0) {
                    const dirX = dx / len, dirZ = dz / len;
                    const my1 = RENDER_LAYERS.MARKINGS + e1, my2 = RENDER_LAYERS.MARKINGS + e2;
                    const addDashedLaneDivider = (latOff, dashLength = 2.8, stride = 6.0, halfWidth = 0.07, trimNearSplit = true) => {
                        const trimStart = trimNearSplit && laneTransitionNodes?.has(id1) ? 12 : 0;
                        const trimEnd = trimNearSplit && laneTransitionNodes?.has(id2) ? 12 : 0;
                        const startDist = Math.max(1.5, trimStart);
                        const endDist = len - trimEnd;
                        for (let d = startDist; d + dashLength <= endDist; d += stride) {
                            const t0 = d / len, t1 = (d + dashLength) / len;
                            const dash = createSlopedQuadGeo(
                                p1.x + dirX * d, my1 + (my2 - my1) * t0, p1.z + dirZ * d,
                                p1.x + dirX * (d + dashLength), my1 + (my2 - my1) * t1, p1.z + dirZ * (d + dashLength),
                                halfWidth, latOff
                            );
                            if (dash) roadMarkingGeos.push(dash);
                        }
                    };
                    if (!isOneway && width >= 7.0) {
                        if (width >= 10.5) {
                            const cl = createSlopedQuadGeo(p1.x, my1, p1.z, p2.x, my2, p2.z, 0.09, 0);
                            if (cl) roadMarkingGeos.push(cl);
                        } else {
                            addDashedLaneDivider(0, 2.8, 6.0, 0.07, false);
                        }
                        if (totalLanes >= 4) {
                            const laneW = width / totalLanes;
                            const fwdOwnLanes = fwdCount || Math.ceil(totalLanes / 2);
                            const bwdOwnLanes = bwdCount || (totalLanes - fwdOwnLanes);
                            for (let lane = 1; lane < fwdOwnLanes; lane++) {
                                addDashedLaneDivider(laneW * lane);
                            }
                            for (let lane = 1; lane < bwdOwnLanes; lane++) {
                                addDashedLaneDivider(-laneW * lane);
                            }
                        }
                    } else if (isOneway && totalLanes >= 2 && width >= 6.5) {
                        const laneW = width / totalLanes;
                        for (let l = 1; l < totalLanes; l++) {
                            const latOff = -width * 0.5 + laneW * l;
                            addDashedLaneDivider(latOff, 3.0, 7.0, 0.065);
                        }
                    }
                }

                if (isDrivable) {
                    if (type === 'service' && isInsideAnyBuilding(midSegX, midSegZ, 0.8)) continue;

                    const legalSegAngle = isReverseOnly ? segAngle + Math.PI : segAngle;
                    addSegmentToGrid({ x1: p1.x, z1: p1.z, x2: p2.x, z2: p2.z, y1, y2, halfW: width / 2, name: streetName, highway: type, isOneway, heading: legalSegAngle, isBridge: isActualElevatedBridge, wayId: el.id });

                    if (!isSlopedOrElevated && limit >= 50 && limit <= 60 && len > 36 && pendingBaustelles.length < 3 && (el.id % 7 === 0)) {
                        pendingBaustelles.push({ x1: p1.x, z1: p1.z, x2: p2.x, z2: p2.z, midX: midSegX, midZ: midSegZ, legalSegAngle, halfW: width / 2 });
                    }
                    if (!isSlopedOrElevated && ['primary', 'secondary', 'tertiary'].includes(type) && len > 42 && fallbackBusCandidates.length < 6 && (el.id % 5 === 0)) {
                        fallbackBusCandidates.push({ x: midSegX, z: midSegZ, heading: legalSegAngle, halfW: width / 2 });
                    }

                    const n1 = getOrCreateNode(id1, p1.x, p1.z), n2 = getOrCreateNode(id2, p2.x, p2.z);
                    n1.allWays.add(type); n2.allWays.add(type);
                    if (isRoundaboutWay) {
                        if (!n1.isRoundabout) { n1.isRoundabout = true; window.roundaboutNodes.push(n1); }
                        if (!n2.isRoundabout) { n2.isRoundabout = true; window.roundaboutNodes.push(n2); }
                    }
                    const hasSolidCenterLine = !isOneway && width >= 10.5;
                    const fwdOwnLanes = isOneway ? Math.max(1, totalLanes) : Math.max(1, fwdCount || (totalLanes >= 4 ? Math.floor(totalLanes / 2) : 1));
                    const bwdOwnLanes = isOneway ? Math.max(1, totalLanes) : Math.max(1, bwdCount || (totalLanes >= 4 ? Math.floor(totalLanes / 2) : 1));
                    const baseEdge = { len, name: streetName, highway: type, maxspeed: limit, isZone, isOneway, isTrueEinbahn: false, isRoundabout: isRoundaboutWay, isBridge: isActualElevatedBridge, width, yOffset: yMid, totalLanes, hasSolidCenterLine, hasAuxRightLane };

                    if (!isReverseOnly) {
                        n1.neighbors.push({ to: id2, ...baseEdge, y1, y2, ownLanes: fwdOwnLanes, turnMovements: fwdLaneInfo.hasTurnData ? fwdLaneInfo.movements : null, isWayEnd: i === pts.length - 2 });
                        n2.incoming.push({ from: id1, x: p1.x, z: p1.z, highway: type });
                    }
                    if (!isForwardOnly) {
                        n2.neighbors.push({ to: id1, ...baseEdge, y1: y2, y2: y1, ownLanes: bwdOwnLanes, turnMovements: bwdLaneInfo.hasTurnData ? bwdLaneInfo.movements : null, isWayEnd: i === 0 });
                        n1.incoming.push({ from: id2, x: p2.x, z: p2.z, highway: type });
                    }
                    if (isOneway) {
                        const a = isReverseOnly ? p2 : p1, b = isReverseOnly ? p1 : p2;
                        const lh = Math.atan2(b.x - a.x, b.z - a.z);
                        onewayEdges.push({ name: streetName || `Way#${el.id}`, fromId: isReverseOnly ? id2 : id1, toId: isReverseOnly ? id1 : id2, x1: a.x, z1: a.z, x2: b.x, z2: b.z, legalHeading: lh, forbiddenHeading: normalizeAngle(lh + Math.PI) });
                    }
                }
            }
        }
    });
    const placedChurchLabels = [];
    pendingStreetPoiLabels.forEach(label => {
        if (label.minTowerTopY !== undefined) {
            if (placedChurchLabels.some(c => Math.hypot(c.x - label.x, c.z - label.z) < 45)) return;
            placedChurchLabels.push({ x: label.x, z: label.z });
        }
        const roofTopY = getBuildingRoofTopY(label.x, label.z, 2);
        const effectiveTopY = label.minTowerTopY !== undefined
            ? Math.max(roofTopY || 0, label.minTowerTopY)
            : roofTopY;
        const worldY = effectiveTopY === null ? null : effectiveTopY + 4.4 * 0.5 + 0.6;
        createStreetLabel(label.text, label.x, label.z, true, 0, worldY);
    });
    // Paralel ayrı highway=cycleway yollarını köprü/rampa kotuna yükselt
    (function elevateParallelCycleways() {
        const elevatedSegs = drivableSegments.filter(seg =>
            seg.isBridge ||
            ((seg.y1 ?? RENDER_LAYERS.ASPHALT) - RENDER_LAYERS.ASPHALT) > 0.05 ||
            ((seg.y2 ?? RENDER_LAYERS.ASPHALT) - RENDER_LAYERS.ASPHALT) > 0.05
        );
        if (elevatedSegs.length === 0) return;

        for (let pIdx = 0; pIdx < pendingCyclewayPaths.length; pIdx++) {
            const cw = pendingCyclewayPaths[pIdx];
            if (!cw.isSeparateCycleway || !cw.pts || cw.pts.length < 2) continue;

            for (let i = 0; i < cw.pts.length; i++) {
                const p = cw.pts[i];
                const prev = cw.pts[Math.max(0, i - 1)];
                const next = cw.pts[Math.min(cw.pts.length - 1, i + 1)];
                const tx = next.x - prev.x, tz = next.z - prev.z;
                const tLen = Math.hypot(tx, tz);
                if (tLen < 0.05) continue;
                const ux = tx / tLen, uz = tz / tLen;

                let bestElev = cw.elevs[i] || 0;
                for (let sIdx = 0; sIdx < elevatedSegs.length; sIdx++) {
                    const seg = elevatedSegs[sIdx];
                    const sx = seg.x2 - seg.x1, sz = seg.z2 - seg.z1;
                    const sLen = Math.hypot(sx, sz);
                    if (sLen < 0.1) continue;
                    const dot = Math.abs(ux * (sx / sLen) + uz * (sz / sLen));
                    if (dot <= 0.7) continue;

                    const dInfo = distToSegment(p.x, p.z, seg);
                    if (dInfo.dist >= 12.0) continue;

                    const e1 = (seg.y1 ?? RENDER_LAYERS.ASPHALT) - RENDER_LAYERS.ASPHALT;
                    const e2 = (seg.y2 ?? RENDER_LAYERS.ASPHALT) - RENDER_LAYERS.ASPHALT;
                    const segElev = e1 + (e2 - e1) * dInfo.t;
                    if (segElev > 0.05 && segElev > bestElev) {
                        bestElev = segElev;
                    }
                }
                cw.elevs[i] = bestElev;
            }

            if (cw.elevs.some(e => e > 0.12)) {
                for (let i = 0; i < cw.pts.length - 1; i++) {
                    if ((cw.elevs[i] || 0) <= 0.12 && (cw.elevs[i + 1] || 0) <= 0.12) continue;
                    elevatedBridgeFootprints.push({
                        x1: cw.pts[i].x, z1: cw.pts[i].z,
                        x2: cw.pts[i + 1].x, z2: cw.pts[i + 1].z,
                        outerHalfW: cw.halfW + 0.55
                    });
                }
            }
        }
    })();

    const bridgeTaperSmoothS = u => {
        const t = Math.max(0, Math.min(1, u));
        return t * t * (3 - 2 * t);
    };
    const findWiderTaperNeighbor = (candidate, nodeId) => {
        const dx = candidate.x2 - candidate.x1, dz = candidate.z2 - candidate.z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.1) return null;
        const node = roadGraph.get(nodeId);
        if (!node) return null;
        const oppositeId = nodeId === candidate.id1 ? candidate.id2 : candidate.id1;
        let widest = null;
        const inspect = (edge, otherNode) => {
            if (!edge || !otherNode || otherNode.id === oppositeId || edge.width < candidate.width + 0.6) return;
            const ox = otherNode.x - node.x, oz = otherNode.z - node.z;
            const otherLen = Math.hypot(ox, oz);
            if (otherLen < 0.1) return;
            const alignment = (dx * ox + dz * oz) / (len * otherLen);
            if (Math.abs(alignment) < 0.9) return;
            if (!widest || edge.width > widest.width) {
                widest = {
                    width: edge.width,
                    highway: edge.highway,
                    totalLanes: edge.totalLanes,
                    isOneway: edge.isOneway
                };
            }
        };
        (node.neighbors || []).forEach(edge => inspect(edge, roadGraph.get(edge.to)));
        (node.incoming || []).forEach(inc => {
            const otherNode = roadGraph.get(inc.from);
            const edge = otherNode && otherNode.neighbors.find(candidateEdge => candidateEdge.to === nodeId);
            inspect(edge, otherNode);
        });
        return widest;
    };

    const createContinuousBarrierGeo = (pts, halfThick = 0.175, railH = 0.90, slabThick = 0.60) => {
        if (!pts || pts.length < 2) return null;
        const clean = [];
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (clean.length === 0 || Math.hypot(p.x - clean[clean.length - 1].x, p.z - clean[clean.length - 1].z) >= 0.25) {
                clean.push({ ...p });
            }
        }
        const n = clean.length;
        if (n < 2) return null;

        // Köşe yumuşatma (sivri kırılmaları düzelt)
        const smoothed = clean.map(p => ({ ...p }));
        for (let i = 1; i < n - 1; i++) {
            const p0 = clean[i - 1], p1 = clean[i], p2 = clean[i + 1];
            const v1x = p1.x - p0.x, v1z = p1.z - p0.z;
            const v2x = p2.x - p1.x, v2z = p2.z - p1.z;
            const l1 = Math.hypot(v1x, v1z), l2 = Math.hypot(v2x, v2z);
            if (l1 > 0.5 && l2 > 0.5) {
                const dot = (v1x * v2x + v1z * v2z) / (l1 * l2);
                if (dot > 0.45 && dot < 0.992) {
                    smoothed[i].x = p1.x * 0.5 + (p0.x + p2.x) * 0.25;
                    smoothed[i].z = p1.z * 0.5 + (p0.z + p2.z) * 0.25;
                }
            }
        }

        const inPts = [], outPts = [];
        for (let k = 0; k < n; k++) {
            let t0x = 0, t0z = 0, has0 = false;
            let t1x = 0, t1z = 0, has1 = false;
            if (k > 0) {
                const dx = smoothed[k].x - smoothed[k - 1].x;
                const dz = smoothed[k].z - smoothed[k - 1].z;
                const l = Math.hypot(dx, dz) || 1;
                t0x = dx / l; t0z = dz / l; has0 = true;
            }
            if (k < n - 1) {
                const dx = smoothed[k + 1].x - smoothed[k].x;
                const dz = smoothed[k + 1].z - smoothed[k].z;
                const l = Math.hypot(dx, dz) || 1;
                t1x = dx / l; t1z = dz / l; has1 = true;
            }
            let mx = 0, mz = 0, scale = 1;
            if (!has0) { mx = -t1z; mz = t1x; }
            else if (!has1) { mx = -t0z; mz = t0x; }
            else {
                const n0x = -t0z, n0z = t0x;
                const n1x = -t1z, n1z = t1x;
                const bx = n0x + n1x, bz = n0z + n1z;
                const bl = Math.hypot(bx, bz);
                if (bl < 1e-4) { mx = n1x; mz = n1z; scale = 1; }
                else {
                    mx = bx / bl; mz = bz / bl;
                    scale = 1 / Math.max(0.45, mx * n1x + mz * n1z);
                }
            }
            const p = smoothed[k];
            const off = halfThick * scale;
            inPts.push({ x: p.x - mx * off, z: p.z - mz * off, yTop: p.y + railH, yBot: p.y - slabThick });
            outPts.push({ x: p.x + mx * off, z: p.z + mz * off, yTop: p.y + railH, yBot: p.y - slabThick });
        }

        const pos = [];
        const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz) => pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
        const pushQuad = (a, ay, b, by, c, cy, d, dy) => {
            pushTri(a.x, ay, a.z, b.x, by, b.z, c.x, cy, c.z);
            pushTri(b.x, by, b.z, d.x, dy, d.z, c.x, cy, c.z);
        };
        for (let k = 0; k < n - 1; k++) {
            const i0 = inPts[k], i1 = inPts[k + 1];
            const o0 = outPts[k], o1 = outPts[k + 1];
            // Dış yan yüz
            pushQuad(o0, o0.yBot, o1, o1.yBot, o0, o0.yTop, o1, o1.yTop);
            // İç yan yüz
            pushQuad(i1, i1.yBot, i0, i0.yBot, i1, i1.yTop, i0, i0.yTop);
            // Üst kapak
            pushQuad(i0, i0.yTop, o0, o0.yTop, i1, i1.yTop, o1, o1.yTop);
        }

        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        return g;
    };

    const barrierRunsBySide = { '-1': [], '1': [] };
    bridgeBarrierCandidates.forEach(candidate => {
        const dx = candidate.x2 - candidate.x1, dz = candidate.z2 - candidate.z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.1) return;
        const startDegree = nodeNeighborIds.get(candidate.id1)?.size || 0;
        const endDegree = nodeNeighborIds.get(candidate.id2)?.size || 0;
        const widerAtStart = findWiderTaperNeighbor(candidate, candidate.id1);
        const widerAtEnd = findWiderTaperNeighbor(candidate, candidate.id2);
        const startTaperIsLaneDrop = Boolean(
            widerAtStart &&
            ['motorway', 'trunk'].includes(candidate.highway) &&
            candidate.highway === widerAtStart.highway &&
            candidate.isOneway && widerAtStart.isOneway &&
            widerAtStart.totalLanes > candidate.totalLanes
        );
        const startTaperIsOneSided = startTaperIsLaneDrop ||
            candidate.highway === 'motorway' || widerAtStart?.highway === 'motorway';
        const endTaperIsOneSided = candidate.highway === 'motorway' || widerAtEnd?.highway === 'motorway';
        const startTaperWidth = widerAtStart
            ? (startTaperIsLaneDrop
                ? Math.max(3.0, candidate.width / Math.max(1, candidate.totalLanes))
                : (startTaperIsOneSided ? widerAtStart.width - candidate.width : (widerAtStart.width - candidate.width) * 0.5))
            : 0;
        const endTaperWidth = widerAtEnd
            ? (endTaperIsOneSided ? widerAtEnd.width - candidate.width : (widerAtEnd.width - candidate.width) * 0.5)
            : 0;
        const taperLen = Math.min(32, len);

        const rightX = -dz / len, rightZ = dx / len;
        const roadHalfW = candidate.edgeOff - 0.25;
        const pairedInnerSide = pairedMedianInnerSideByWay.get(String(candidate.wayId));

        for (const side of [-1, 1]) {
            if (pairedInnerSide === side) continue;
            const startTaperApplies = widerAtStart && (!startTaperIsOneSided || side === 1);
            const endTaperApplies = widerAtEnd && (!endTaperIsOneSided || side === 1);
            const startDist = Math.max(startDegree >= 3 ? 6 : 0, startTaperApplies ? 6 : 0);
            const endDist = endDegree >= 3 ? 6 : 0;
            if (len - startDist - endDist < 0.5) continue;

            const stepLen = 2.0;
            let activeRun = null;
            const flushRun = () => {
                if (activeRun && activeRun.pts.length >= 2) {
                    barrierRunsBySide[String(side)].push(activeRun);
                }
                activeRun = null;
            };

            for (let d = startDist; d <= len - endDist + 1e-4; d += stepLen) {
                const curD = Math.min(len - endDist, d);
                const t = curD / len;
                const rx = candidate.x1 + dx * t;
                const rz = candidate.z1 + dz * t;
                const ry = candidate.y1 + (candidate.y2 - candidate.y1) * t;
                if (ry <= RENDER_LAYERS.GROUND + 0.15) {
                    flushRun();
                    continue;
                }

                // Bölünmüş yollarda dış normale doğru 2-8 m mesafede paralel yükseltilmiş yol veya aynı cadde şeridi varsa iç refüjdür
                const outX = rightX * side, outZ = rightZ * side;
                const isInnerMedianSide = [2.0, 5.0, 8.0].some(probeDist => {
                    const px = rx + outX * (roadHalfW + probeDist);
                    const pz = rz + outZ * (roadHalfW + probeDist);
                    return getNearbySegments(px, pz).some(seg => {
                        if (seg.wayId === candidate.wayId) return false;
                        const sdx = seg.x2 - seg.x1, sdz = seg.z2 - seg.z1;
                        const sLen = Math.hypot(sdx, sdz);
                        if (sLen < 0.1) return false;
                        const pDot = Math.abs((dx * sdx + dz * sdz) / (len * sLen));
                        if (pDot < 0.75) return false;
                        const nearest = distToSegment(px, pz, seg);
                        if (nearest.dist > seg.halfW + 1.5) return false;
                        const segY = seg.y1 + (seg.y2 - seg.y1) * nearest.t;
                        const sameElevatedDeck = segY > RENDER_LAYERS.GROUND + 0.15 && Math.abs(segY - ry) < 2.0;
                        const sameNamedParallel = Boolean(candidate.name && seg.name && candidate.name === seg.name);
                        return sameElevatedDeck || sameNamedParallel;
                    });
                });
                if (isInnerMedianSide) {
                    flushRun();
                    continue;
                }

                const endTaperStart = len - taperLen;
                let sideEdgeOff = candidate.edgeOff;
                if (startTaperApplies && curD < taperLen) {
                    sideEdgeOff += startTaperWidth * (1 - bridgeTaperSmoothS(curD / taperLen));
                }
                if (endTaperApplies && curD > endTaperStart) {
                    sideEdgeOff += endTaperWidth * bridgeTaperSmoothS((curD - endTaperStart) / taperLen);
                }
                if ((side === 1 && candidate.hasCycleRight) || (side === -1 && candidate.hasCycleLeft)) {
                    sideEdgeOff += 1.25;
                }

                for (const cyc of pendingCyclewayPaths) {
                    if (cyc.wayId === candidate.wayId || !cyc.pts || cyc.pts.length < 2) continue;
                    for (let i = 0; i < cyc.pts.length - 1; i++) {
                        const cycStart = cyc.pts[i], cycEnd = cyc.pts[i + 1];
                        const cycDx = cycEnd.x - cycStart.x, cycDz = cycEnd.z - cycStart.z;
                        const cycLen = Math.hypot(cycDx, cycDz);
                        if (cycLen < 0.1) continue;
                        const parallelDot = Math.abs((dx * cycDx + dz * cycDz) / (len * cycLen));
                        if (parallelDot <= 0.7) continue;

                        const nearest = distToSegment(rx, rz, {
                            x1: cycStart.x, z1: cycStart.z, x2: cycEnd.x, z2: cycEnd.z
                        });
                        const cycRightX = -cycDz / cycLen, cycRightZ = cycDx / cycLen;
                        const cycX = nearest.cx + cycRightX * (cyc.latOff || 0);
                        const cycZ = nearest.cz + cycRightZ * (cyc.latOff || 0);
                        const relX = cycX - rx, relZ = cycZ - rz;
                        const signedSideDist = (relX * rightX + relZ * rightZ) * side;
                        const distFromRoadEdge = signedSideDist - roadHalfW;
                        const alongDist = relX * (dx / len) + relZ * (dz / len);
                        if (distFromRoadEdge < 0 || distFromRoadEdge > 4.5 ||
                            Math.abs(alongDist) > cyc.halfW + 4.5) continue;

                        const cycY1 = cyc.elevs[i] ?? 0;
                        const cycY2 = cyc.elevs[i + 1] ?? cycY1;
                        const cycY = RENDER_LAYERS.ASPHALT + cycY1 + (cycY2 - cycY1) * nearest.t;
                        if (Math.abs(cycY - ry) >= 2.2) continue;
                        sideEdgeOff = Math.max(sideEdgeOff, signedSideDist + cyc.halfW + 0.35);
                    }
                }

                const bx = rx + rightX * sideEdgeOff * side;
                const bz = rz + rightZ * sideEdgeOff * side;
                const overlapsSameLevelRoad = getNearbySegments(bx, bz).some(seg => {
                    if (seg.wayId === candidate.wayId) return false;
                    const nearest = distToSegment(bx, bz, seg);
                    if (nearest.dist >= seg.halfW + 0.4) return false;
                    const segY = seg.y1 + (seg.y2 - seg.y1) * nearest.t;
                    return Math.abs(segY - ry) < 2.2;
                });
                if (overlapsSameLevelRoad) {
                    flushRun();
                    continue;
                }

                if (!activeRun) {
                    activeRun = { pts: [], deckInfos: [], wayId: candidate.wayId, dirX: dx / len, dirZ: dz / len };
                }
                activeRun.pts.push({ x: bx, y: ry, z: bz });
                if (sideEdgeOff > candidate.edgeOff) {
                    activeRun.deckInfos.push({ rx, ry, rz, deckHalfW: (sideEdgeOff - roadHalfW) * 0.5, deckLatOff: side * (roadHalfW + (sideEdgeOff - roadHalfW) * 0.5) });
                }
                if (curD >= len - endDist - 1e-4) break;
            }
            flushRun();
        }
    });

    for (const sideKey of ['-1', '1']) {
        const runs = barrierRunsBySide[sideKey];
        if (!runs.length) continue;
        // Birleşen uçları tek sürekli poligon zincirine ekle
        const mergedRuns = [];
        for (let r = 0; r < runs.length; r++) {
            const run = runs[r];
            for (let k = 0; k < run.deckInfos.length - 1; k++) {
                const a = run.deckInfos[k], b = run.deckInfos[k + 1];
                const deckTop = createSlopedQuadGeo(
                    a.rx, a.ry - 0.12, a.rz,
                    b.rx, b.ry - 0.12, b.rz,
                    (a.deckHalfW + b.deckHalfW) * 0.5,
                    (a.deckLatOff + b.deckLatOff) * 0.5
                );
                if (deckTop) bridgeConcreteGeos.push(deckTop);
            }
            const first = run.pts[0];
            let attached = false;
            for (let m = mergedRuns.length - 1; m >= 0; m--) {
                const prev = mergedRuns[m];
                const prevLast = prev.pts[prev.pts.length - 1];
                const gap = Math.hypot(first.x - prevLast.x, first.z - prevLast.z);
                const dy = Math.abs(first.y - prevLast.y);
                const dot = run.dirX * prev.dirX + run.dirZ * prev.dirZ;
                if (gap < 1.2 && dy < 0.6 && dot > 0.7) {
                    for (let p = 1; p < run.pts.length; p++) prev.pts.push(run.pts[p]);
                    prev.dirX = run.dirX; prev.dirZ = run.dirZ;
                    attached = true;
                    break;
                }
            }
            if (!attached) {
                mergedRuns.push({ pts: [...run.pts], dirX: run.dirX, dirZ: run.dirZ });
            }
        }
        for (let m = 0; m < mergedRuns.length; m++) {
            const barrierGeo = createContinuousBarrierGeo(mergedRuns[m].pts, 0.175, 0.90, 0.60);
            if (barrierGeo) bridgeConcreteGeos.push(barrierGeo);
        }
    }
    console.log('🏪 Haritadaki toplam shop/brand sayısı:', shopCount, 'Örnekler:', sampleNames.slice(0, 10));

    (function buildRadfahrerfurtMarkings() {
        if (pendingCyclewayPaths.length === 0) return;
        const DASH_LEN = 0.5;
        const DASH_GAP = 0.5;
        const STRIDE = DASH_LEN + DASH_GAP;
        const DASH_HALF_W = 0.125; // 0.25 m genişlik
        const placedFurtCells = new Set();

        const isCrossingRoadAsphalt = (mx, mz, me, ux, uz, excludeWayId) => {
            const list = getNearbySegments(mx, mz);
            for (let k = 0; k < list.length; k++) {
                const seg = list[k];
                if (excludeWayId !== undefined && seg.wayId === excludeWayId) continue;
                if (['motorway', 'motorway_link', 'trunk'].includes(seg.highway)) continue;
                const dInfo = distToSegment(mx, mz, seg);
                if (dInfo.dist >= seg.halfW) continue;
                const segY = (seg.y1 !== undefined && seg.y2 !== undefined)
                    ? (seg.y1 + (seg.y2 - seg.y1) * dInfo.t)
                    : RENDER_LAYERS.ASPHALT;
                const segElev = segY - RENDER_LAYERS.ASPHALT;
                if (Math.abs(segElev - me) > 1.2) continue;
                const sx = seg.x2 - seg.x1, sz = seg.z2 - seg.z1;
                const sl = Math.hypot(sx, sz) || 1;
                const dot = Math.abs(ux * (sx / sl) + uz * (sz / sl));
                if (dot <= 0.65) return true;
            }
            return false;
        };

        const isParallelCyclewaySpill = (mx, mz, me, ux, uz, halfW) => {
            const list = getNearbySegments(mx, mz);
            for (let k = 0; k < list.length; k++) {
                const seg = list[k];
                const nearest = distToSegment(mx, mz, seg);
                if (nearest.dist >= seg.halfW + halfW) continue;
                const segY = (seg.y1 !== undefined && seg.y2 !== undefined)
                    ? (seg.y1 + (seg.y2 - seg.y1) * nearest.t)
                    : RENDER_LAYERS.ASPHALT;
                if (Math.abs((segY - RENDER_LAYERS.ASPHALT) - me) > 1.2) continue;
                const sx = seg.x2 - seg.x1, sz = seg.z2 - seg.z1;
                const sl = Math.hypot(sx, sz) || 1;
                const dot = Math.abs(ux * (sx / sl) + uz * (sz / sl));
                if (dot > 0.65) return true;
            }
            return false;
        };

        const overlapsSameLevelRoad = (mx, mz, me, halfW) => getNearbySegments(mx, mz).some(seg => {
            const nearest = distToSegment(mx, mz, seg);
            if (nearest.dist >= seg.halfW + halfW) return false;
            const segY = (seg.y1 !== undefined && seg.y2 !== undefined)
                ? (seg.y1 + (seg.y2 - seg.y1) * nearest.t)
                : RENDER_LAYERS.ASPHALT;
            return Math.abs((segY - RENDER_LAYERS.ASPHALT) - me) <= 1.2;
        });

        const sampleAtCumDist = (pts, elevs, cumDist, targetS) => {
            for (let i = 0; i < cumDist.length - 1; i++) {
                if (targetS <= cumDist[i + 1] + 1e-6 || i === cumDist.length - 2) {
                    const segLen = Math.max(1e-4, cumDist[i + 1] - cumDist[i]);
                    const t = Math.max(0, Math.min(1, (targetS - cumDist[i]) / segLen));
                    const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z;
                    const l = Math.hypot(dx, dz) || 1;
                    return {
                        x: pts[i].x + dx * t,
                        z: pts[i].z + dz * t,
                        elev: (elevs[i] || 0) + ((elevs[i + 1] || 0) - (elevs[i] || 0)) * t,
                        ux: dx / l,
                        uz: dz / l
                    };
                }
            }
            return null;
        };

        for (let pIdx = 0; pIdx < pendingCyclewayPaths.length; pIdx++) {
            const cw = pendingCyclewayPaths[pIdx];
            const cl = buildCyclewayCenterline(cw.pts, cw.elevs, cw.latOff);
            if (!cl || cl.pts.length < 2) continue;

            const cumDist = [0];
            for (let i = 0; i < cl.pts.length - 1; i++) {
                const segLen = Math.hypot(cl.pts[i + 1].x - cl.pts[i].x, cl.pts[i + 1].z - cl.pts[i].z);
                cumDist.push(cumDist[i] + segLen);
            }
            const totalLen = cumDist[cumDist.length - 1];
            if (totalLen < 0.3) continue;

            const ribbonSampleStep = 0.75;
            const ribbonSamples = [];
            for (let d = 0; d < totalLen; d += ribbonSampleStep) {
                const pt = sampleAtCumDist(cl.pts, cl.elevs, cumDist, d);
                if (pt) ribbonSamples.push(pt);
            }
            const lastRibbonSample = sampleAtCumDist(cl.pts, cl.elevs, cumDist, totalLen);
            if (lastRibbonSample) ribbonSamples.push(lastRibbonSample);
            const parallelSpills = [];
            for (let i = 0; i < ribbonSamples.length - 1; i++) {
                const start = ribbonSamples[i], end = ribbonSamples[i + 1];
                const dx = end.x - start.x, dz = end.z - start.z;
                const len = Math.hypot(dx, dz) || 1;
                const midX = (start.x + end.x) * 0.5, midZ = (start.z + end.z) * 0.5;
                const midElev = (start.elev + end.elev) * 0.5;
                parallelSpills.push(
                    isInsideNarrowMedian(midX, midZ, dx / len, dz / len) ||
                    isParallelCyclewaySpill(midX, midZ, midElev, dx / len, dz / len, cw.halfW)
                );
            }

            const addCyclewayRibbon = points => {
                if (points.length < 2) return;
                const ys = points.map(pt => pt.elev > 0.05
                    ? (RENDER_LAYERS.ASPHALT + pt.elev + 0.005)
                    : (RENDER_LAYERS.CYCLEWAY + pt.elev));
                const ribbon = createCyclewayRibbonGeo(points, ys, cw.halfW, 0);
                if (ribbon) roadBuckets.cycleway.push(ribbon);
            };
            const addEndCap = pt => {
                if (!cw.addEndCaps || overlapsSameLevelRoad(pt.x, pt.z, pt.elev, cw.halfW)) return;
                const cap = new THREE.CircleGeometry(cw.halfW, 8);
                cap.rotateX(-Math.PI / 2);
                const capY = pt.elev > 0.05
                    ? (RENDER_LAYERS.ASPHALT + pt.elev + 0.005)
                    : (RENDER_LAYERS.CYCLEWAY + pt.elev);
                cap.translate(pt.x, capY, pt.z);
                roadBuckets.cycleway.push(cap);
            };

            if (!parallelSpills.some(Boolean)) {
                addCyclewayRibbon(cl.pts.map((pt, i) => ({ ...pt, elev: cl.elevs[i] || 0 })));
            } else {
                let chunk = [];
                const flushChunk = () => {
                    addCyclewayRibbon(chunk);
                    chunk = [];
                };
                for (let i = 0; i < parallelSpills.length; i++) {
                    if (parallelSpills[i]) {
                        flushChunk();
                        continue;
                    }
                    if (chunk.length === 0) chunk.push(ribbonSamples[i]);
                    chunk.push(ribbonSamples[i + 1]);
                }
                flushChunk();
            }
            if (ribbonSamples.length > 1) {
                if (!parallelSpills[0]) addEndCap(ribbonSamples[0]);
                if (!parallelSpills[parallelSpills.length - 1]) addEndCap(ribbonSamples[ribbonSamples.length - 1]);
            }

            const markSampleStep = 0.5;
            const markSamples = [];
            for (let d = 0; d < totalLen; d += markSampleStep) {
                const pt = sampleAtCumDist(cl.pts, cl.elevs, cumDist, d);
                if (pt) markSamples.push({ ...pt, s: d });
            }
            const finalMarkSample = sampleAtCumDist(cl.pts, cl.elevs, cumDist, totalLen);
            if (finalMarkSample) markSamples.push({ ...finalMarkSample, s: totalLen });
            const crossingFlags = markSamples.map(pt =>
                isCrossingRoadAsphalt(pt.x, pt.z, pt.elev, pt.ux, pt.uz, cw.wayId)
            );
            const crossingIntervals = [];
            let runStart = -1;
            for (let i = 0; i <= crossingFlags.length; i++) {
                if (i < crossingFlags.length && crossingFlags[i]) {
                    if (runStart < 0) runStart = i;
                    continue;
                }
                if (runStart >= 0) {
                    const runEnd = i - 1;
                    const boundedByRoadEdges = runStart > 0 && runEnd < crossingFlags.length - 1 &&
                        !overlapsSameLevelRoad(
                            markSamples[runStart - 1].x, markSamples[runStart - 1].z, markSamples[runStart - 1].elev, 0
                        ) &&
                        !overlapsSameLevelRoad(
                            markSamples[runEnd + 1].x, markSamples[runEnd + 1].z, markSamples[runEnd + 1].elev, 0
                        );
                    const runLength = markSamples[runEnd].s - markSamples[runStart].s + markSampleStep;
                    if (boundedByRoadEdges && runLength >= 2.5) {
                        crossingIntervals.push([markSamples[runStart].s, markSamples[runEnd].s]);
                    }
                    runStart = -1;
                }
            }

            for (let s = 0; s + 0.25 <= totalLen; s += STRIDE) {
                const sEnd = Math.min(totalLen, s + DASH_LEN);
                if (sEnd - s < 0.22) continue;
                const sMid = (s + sEnd) * 0.5;

                const ptMid = sampleAtCumDist(cl.pts, cl.elevs, cumDist, sMid);
                if (!ptMid || !crossingIntervals.some(([start, end]) => sMid >= start && sMid <= end)) continue;

                const cellKey = `${Math.round(ptMid.x * 2)}_${Math.round(ptMid.z * 2)}`;
                if (placedFurtCells.has(cellKey)) continue;
                placedFurtCells.add(cellKey);

                const ptStart = sampleAtCumDist(cl.pts, cl.elevs, cumDist, s);
                const ptEnd = sampleAtCumDist(cl.pts, cl.elevs, cumDist, sEnd);
                if (!ptStart || !ptEnd) continue;

                const yStart = RENDER_LAYERS.MARKINGS + ptStart.elev;
                const yEnd = RENDER_LAYERS.MARKINGS + ptEnd.elev;
                const leftDash = createSlopedQuadGeo(ptStart.x, yStart, ptStart.z, ptEnd.x, yEnd, ptEnd.z, DASH_HALF_W, -cw.halfW);
                const rightDash = createSlopedQuadGeo(ptStart.x, yStart, ptStart.z, ptEnd.x, yEnd, ptEnd.z, DASH_HALF_W, cw.halfW);
                if (leftDash) radfahrerfurtGeos.push(leftDash);
                if (rightDash) radfahrerfurtGeos.push(rightDash);
            }
        }
    })();

    // Düz devam düğümlerinde dışa taşan dairesel yamaları kaldır; hafif kıvrımlarda miter join kullan, kavşaklarda merkez yamayı dar kolla sınırla
    nodeAsphaltMeta.forEach((meta) => {
        const nSet = nodeNeighborIds.get(meta.id);
        const degree = nSet ? nSet.size : meta.count;
        if (degree < 2 && meta.count < 2) return;
        if (meta.hasSlope || meta.y > 0.25) return;

        const branches = junctionBranches.get(meta.id);
        if (degree === 2 && branches && branches.length === 2) {
            const bA = branches[0], bB = branches[1];
            const dot = Math.max(-1, Math.min(1, bA.ux * bB.ux + bA.uz * bB.uz));
            const alpha = Math.acos(dot);
            const deflection = Math.PI - alpha;
            if (deflection < (25 * Math.PI) / 180) {
                if (deflection > (2 * Math.PI) / 180) {
                    const outerSumX = bA.ux + bB.ux, outerSumZ = bA.uz + bB.uz;
                    const oLen = Math.hypot(outerSumX, outerSumZ);
                    if (oLen > 1e-4) {
                        const outX = outerSumX / oLen, outZ = outerSumZ / oLen;
                        const hw = Math.min(bA.halfW, bB.halfW);
                        const rawMiterScale = 1 / Math.max(0.25, Math.sin(alpha * 0.5));
                        const nAx = -bA.uz, nAz = bA.ux;
                        const sA = (nAx * outX + nAz * outZ >= 0) ? 1 : -1;
                        const nBx = -bB.uz, nBz = bB.ux;
                        const sB = (nBx * outX + nBz * outZ >= 0) ? 1 : -1;
                        const ax = meta.x + nAx * sA * hw, az = meta.z + nAz * sA * hw;
                        const bx = meta.x + nBx * sB * hw, bz = meta.z + nBz * sB * hw;
                        const yM = RENDER_LAYERS.FILLET;
                        const pos = [];
                        const norm = [];
                        const uv = [];
                        if (rawMiterScale > 1.35) {
                            // Keskin köşede sivri iğne ucu miter yerine düz bevel (pah) kullan
                            pushUpwardTri(pos, meta.x, meta.z, ax, az, bx, bz, yM);
                            norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
                            uv.push(0.5, 0.5, 0, 0, 1, 1);
                        } else {
                            const mx = meta.x + outX * hw * rawMiterScale, mz = meta.z + outZ * hw * rawMiterScale;
                            pushUpwardTri(pos, meta.x, meta.z, ax, az, mx, mz, yM);
                            pushUpwardTri(pos, meta.x, meta.z, mx, mz, bx, bz, yM);
                            norm.push(0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0);
                            uv.push(0.5,0.5, 0,0, 1,0, 0.5,0.5, 1,0, 1,1);
                        }
                        const mg = new THREE.BufferGeometry();
                        mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                        mg.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
                        mg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
                        roadBuckets.asphalt.push(mg);
                    }
                }
                return;
            }
        }

        // Kavşak merkezindeki kollar arası yeşil üçgen/boşlukları kapatmak için kapalı kavşak asfalt tabanı (apron polygon) ör
        if (branches && branches.length >= 2) {
            const sorted = [...branches].sort((a, b) => a.ang - b.ang);
            const ring = [];
            sorted.forEach(b => {
                const rx = -b.uz, rz = b.ux;
                ring.push({ x: meta.x - rx * b.halfW, z: meta.z - rz * b.halfW });
                ring.push({ x: meta.x + rx * b.halfW, z: meta.z + rz * b.halfW });
            });
            if (ring.length >= 3) {
                const yApron = RENDER_LAYERS.FILLET;
                const pos = [], norm = [], uv = [];
                for (let k = 0; k < ring.length; k++) {
                    const pA = ring[k];
                    const pB = ring[(k + 1) % ring.length];
                    pushUpwardTri(pos, meta.x, meta.z, pA.x, pA.z, pB.x, pB.z, yApron);
                    norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
                    uv.push(0.5, 0.5, 0, 0, 1, 1);
                }
                const ap = new THREE.BufferGeometry();
                ap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                ap.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
                ap.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
                roadBuckets.asphalt.push(ap);
            }
            return;
        }

        const minBranchHalfW = meta.maxW * 0.5;
        const radius = Math.min(meta.maxW * 0.48, minBranchHalfW * 0.96);
        const segs = degree >= 3 ? 16 : 12;
        const yHub = meta.y - (RENDER_LAYERS.ASPHALT - RENDER_LAYERS.FILLET);
        const jg = new THREE.CircleGeometry(radius, segs);
        jg.rotateX(-Math.PI / 2);
        jg.translate(meta.x, yHub, meta.z);
        roadBuckets.asphalt.push(jg);
    });

    function buildJunctionCornerFillets() {
        const minRad = (20 * Math.PI) / 180;
        const maxRad = (160 * Math.PI) / 180;
        const steps = 11;

        junctionBranches.forEach((branches, nodeId) => {
            if (!branches || branches.length < 2) return;
            const meta = nodeAsphaltMeta.get(nodeId);
            if (!meta || meta.y > 0.25 || meta.hasSlope) return;
            const sorted = [...branches].sort((a, b) => a.ang - b.ang);
            const pairCount = sorted.length === 2 ? 1 : sorted.length;

            for (let i = 0; i < pairCount; i++) {
                const bA = sorted[i];
                const bB = sorted[(i + 1) % sorted.length];
                const dot = Math.max(-1, Math.min(1, bA.ux * bB.ux + bA.uz * bB.uz));
                const alpha = Math.acos(dot);
                if (alpha <= minRad || alpha >= maxRad) continue;

                const midLen = Math.hypot(bA.ux + bB.ux, bA.uz + bB.uz);
                if (midLen < 1e-4) continue;
                const midX = (bA.ux + bB.ux) / midLen;
                const midZ = (bA.uz + bB.uz) / midLen;

                let nAx = -bA.uz, nAz = bA.ux;
                if (nAx * midX + nAz * midZ < 0) { nAx = -nAx; nAz = -nAz; }
                let nBx = -bB.uz, nBz = bB.ux;
                if (nBx * midX + nBz * midZ < 0) { nBx = -nBx; nBz = -nBz; }

                const det = bA.uz * bB.ux - bA.ux * bB.uz;
                if (Math.abs(det) < 0.25) continue;

                const rhsX = nBx * bB.halfW - nAx * bA.halfW;
                const rhsZ = nBz * bB.halfW - nAz * bA.halfW;
                const tA = (rhsX * (-bB.uz) - rhsZ * (-bB.ux)) / det;
                const cx = meta.x + nAx * bA.halfW + tA * bA.ux;
                const cz = meta.z + nAz * bA.halfW + tA * bA.uz;
                if (Math.hypot(cx - meta.x, cz - meta.z) > Math.max(bA.halfW, bB.halfW) * 2.6 + 4.0) continue;

                const maxEdgeFillet = Math.min(bA.len, bB.len) * 0.48;
                if (maxEdgeFillet < 1.2) continue;
                const R = Math.min(15.0, maxEdgeFillet, Math.max(8.0, 8.0 + ((Math.PI - alpha) / Math.PI) * 5.0));
                const sx = cx + bA.ux * R, sz = cz + bA.uz * R;
                const ex = cx + bB.ux * R, ez = cz + bB.uz * R;
                const yFillet = RENDER_LAYERS.FILLET;

                const positions = [];
                const normals = [];
                const uvs = [];
                const pushTri = (ax, az, bx, bz, cxp, czp) => {
                    pushUpwardTri(positions, ax, az, bx, bz, cxp, czp, yFillet);
                    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
                    uvs.push(0.5, 0.5, 0, 0, 1, 1);
                };
                pushTri(meta.x, meta.z, cx, cz, sx, sz);
                pushTri(meta.x, meta.z, ex, ez, cx, cz);

                let prevX = sx, prevZ = sz;
                for (let k = 1; k <= steps; k++) {
                    const t = k / steps, it = 1 - t;
                    const bx = it * it * sx + 2 * it * t * cx + t * t * ex;
                    const bz = it * it * sz + 2 * it * t * cz + t * t * ez;
                    pushTri(cx, cz, prevX, prevZ, bx, bz);
                    prevX = bx; prevZ = bz;
                }
                const fg = new THREE.BufferGeometry();
                fg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
                fg.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
                fg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
                roadBuckets.asphalt.push(fg);
            }
        });
    }
    buildJunctionCornerFillets();

    if (useBuildingDetail) {
        const mapTarget = getMapSceneGroup();
        Object.keys(detailWallBuckets).forEach(kind => {
            const mw = mergeBufferGeometries(detailWallBuckets[kind]);
            if (mw) mapTarget.add(new THREE.Mesh(mw, window.BuildingDetail.getFacadeMaterial(kind)));
            const mr = mergeBufferGeometries(detailRoofBuckets[kind]);
            if (mr) mapTarget.add(new THREE.Mesh(mr, window.BuildingDetail.getRoofMaterial(kind)));
        });
        window.BuildingDetail.buildRoofDetails(mapTarget, roofEntries);
    } else {
        const mapTarget = getMapSceneGroup();
        for (let p = 0; p < hamburgPalettes.length; p++) {
            const mw = mergeBufferGeometries(wallBuckets[p]); if (mw) mapTarget.add(new THREE.Mesh(mw, hamburgPalettes[p].wallMat));
            const mr = mergeBufferGeometries(roofBuckets[p]); if (mr) mapTarget.add(new THREE.Mesh(mr, hamburgPalettes[p].roofMat));
        }
        const mMall = mergeBufferGeometries(mallWallGeos); if (mMall) mapTarget.add(new THREE.Mesh(mMall, new THREE.MeshLambertMaterial({ color: 0xcbd5e1 })));
        const mSchool = mergeBufferGeometries(schoolWallGeos); if (mSchool) mapTarget.add(new THREE.Mesh(mSchool, new THREE.MeshLambertMaterial({ color: 0xfef3c7 })));
    }
    const mapTarget = getMapSceneGroup();
    const canalWaterY = LAYER_Y.GROUND + 0.025;
    const lakeWaterY = LAYER_Y.GROUND + 0.04;
    buildWaterGeometries(elements, waterGeos, lakeWaterY, canalWaterY);
    const mWater = mergeBufferGeometries(waterGeos);
    if (mWater) {
        if (!window.__sharedWaterMat) {
            const waterTex = createWaterSurfaceTexture();
            window.__sharedWaterMat = new THREE.MeshStandardMaterial({
                color: 0xffffff,
                map: waterTex,
                roughness: 0.28,
                metalness: 0.06,
                transparent: false,
                side: THREE.DoubleSide,
                depthTest: true,
                depthWrite: true,
                polygonOffset: true,
                polygonOffsetFactor: 1,
                polygonOffsetUnits: 1
            });
            window.__sharedWaterMat.userData = { sharedResource: true };
        }
        const waterMesh = new THREE.Mesh(mWater, window.__sharedWaterMat);
        waterMesh.renderOrder = 1;
        mapTarget.add(waterMesh);
    }
    const mAsph = mergeBufferGeometries(roadBuckets.asphalt);
    if (mAsph) {
        const asphMesh = new THREE.Mesh(mAsph, asphaltMat);
        asphMesh.renderOrder = 2;
        mapTarget.add(asphMesh);
    }
    // Sürülebilir zemin yollarının kenarına tek birleştirilmiş kaldırım + bordür bandı ekle
    const walkSkipTypes = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'service']);
    const yWalkway = RENDER_LAYERS.CYCLEWAY - 0.025; // -0.035 (bisiklet yolu ve asfaltın altında, çimenin üstünde)
    for (let i = 0; i < drivableSegments.length; i++) {
        const seg = drivableSegments[i];
        if (!seg || seg.isBridge || walkSkipTypes.has(seg.highway)) continue;
        const dx = seg.x2 - seg.x1, dz = seg.z2 - seg.z1;
        const len = Math.hypot(dx, dz);
        if (len < 1.0) continue;
        const nx = -dz / len, nz = dx / len;
        const hw = seg.halfW + 2.2;
        const p1x = seg.x1 + nx * hw, p1z = seg.z1 + nz * hw;
        const p2x = seg.x1 - nx * hw, p2z = seg.z1 - nz * hw;
        const p3x = seg.x2 + nx * hw, p3z = seg.z2 + nz * hw;
        const p4x = seg.x2 - nx * hw, p4z = seg.z2 - nz * hw;
        const wPos = [];
        pushUpwardTri(wPos, p1x, p1z, p2x, p2z, p3x, p3z, yWalkway);
        pushUpwardTri(wPos, p2x, p2z, p4x, p4z, p3x, p3z, yWalkway);
        const wg = new THREE.BufferGeometry();
        wg.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
        wg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
        wg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, hw * 2, 0, 0, len, hw * 2, 0, hw * 2, len, 0, len], 2));
        roadBuckets.walkway.push(wg);
    }
    const pgRedGeos = [], pgBlueGeos = [], pgMetalGeos = [];
    const placedPlaygrounds = [];
    const pushBoxTo = (arr, w, h, d, lx, ly, lz, ox, oz, rotY) => {
        const g = new THREE.BoxGeometry(w, h, d);
        g.translate(lx, ly, lz);
        if (rotY) g.rotateY(rotY);
        g.translate(ox, 0, oz);
        arr.push(g);
    };
    const pushAFrameLeg = (arr, lx, lz, tiltZ, ox, oz, rotY) => {
        const g = new THREE.BoxGeometry(0.11, 2.35, 0.11);
        g.rotateZ(tiltZ);
        g.translate(lx, 1.12, lz);
        if (rotY) g.rotateY(rotY);
        g.translate(ox, 0, oz);
        arr.push(g);
    };

    pendingPlaygrounds.forEach(pg => {
        if (placedPlaygrounds.some(p => Math.hypot(p.x - pg.x, p.z - pg.z) < 24)) return;
        const safePg = resolveOffRoadPosition(pg.x, pg.z, 1.8);
        if (!safePg || isInsideAnyBuilding(safePg.x, safePg.z, 0.2) || isNearElevatedBridgeOrRamp(safePg.x, safePg.z, 2.0)) return;
        placedPlaygrounds.push(safePg);
        const ox = safePg.x, oz = safePg.z;
        const hash = Math.abs(((Number(pg.id) || Math.round(ox * 7 + oz * 13)) * 2654435761) >>> 0);
        const rotY = (hash % 360) * Math.PI / 180;
        const slideColorArr = (hash % 2 === 0) ? pgRedGeos : pgBlueGeos;

        // Node parklar için de görünür kum zemini + ahşap bordür ekle (way parklar zaten poligon zemine sahip)
        const basePad = new THREE.BoxGeometry(6.8, 0.06, 6.8);
        if (rotY) basePad.rotateY(rotY);
        basePad.translate(ox, -0.02, oz);
        playgroundGroundGeos.push(basePad);
        pushBoxTo(playgroundWoodGeos, 7.0, 0.16, 0.20, 0, 0.04, -3.4, ox, oz, rotY);
        pushBoxTo(playgroundWoodGeos, 7.0, 0.16, 0.20, 0, 0.04, 3.4, ox, oz, rotY);
        pushBoxTo(playgroundWoodGeos, 0.20, 0.16, 6.8, -3.4, 0.04, 0, ox, oz, rotY);
        pushBoxTo(playgroundWoodGeos, 0.20, 0.16, 6.8, 3.4, 0.04, 0, ox, oz, rotY);

        // 1. Ahşap A-çerçeve salıncak
        pushAFrameLeg(playgroundWoodGeos, -0.38, -1.45, -0.26, ox - 1.6, oz - 1.2, rotY);
        pushAFrameLeg(playgroundWoodGeos, 0.38, -1.45, 0.26, ox - 1.6, oz - 1.2, rotY);
        pushAFrameLeg(playgroundWoodGeos, -0.38, 1.45, -0.26, ox - 1.6, oz - 1.2, rotY);
        pushAFrameLeg(playgroundWoodGeos, 0.38, 1.45, 0.26, ox - 1.6, oz - 1.2, rotY);
        pushBoxTo(playgroundWoodGeos, 0.16, 0.16, 3.1, 0, 2.35, 0, ox - 1.6, oz - 1.2, rotY);
        pushBoxTo(pgMetalGeos, 0.05, 1.65, 0.05, 0, 1.50, -0.48, ox - 1.6, oz - 1.2, rotY);
        pushBoxTo(pgMetalGeos, 0.05, 1.65, 0.05, 0, 1.50, 0.48, ox - 1.6, oz - 1.2, rotY);
        pushBoxTo(pgRedGeos, 0.40, 0.09, 1.15, 0, 0.68, 0, ox - 1.6, oz - 1.2, rotY);

        // 2. Kaydırak (platform + merdiven + eğimli oluk)
        pushBoxTo(playgroundWoodGeos, 1.05, 1.55, 1.05, 0, 0.78, 0, ox + 1.5, oz - 0.8, rotY);
        const chute = new THREE.BoxGeometry(0.68, 0.11, 2.45);
        chute.rotateX(0.56);
        chute.translate(0, 0.82, 1.38);
        if (rotY) chute.rotateY(rotY);
        chute.translate(ox + 1.5, 0, oz - 0.8);
        slideColorArr.push(chute);

        // 3. Alçak ahşap kum havuzu
        pushBoxTo(playgroundWoodGeos, 2.4, 0.24, 0.18, 0, 0.12, -1.1, ox, oz + 1.8, rotY);
        pushBoxTo(playgroundWoodGeos, 2.4, 0.24, 0.18, 0, 0.12, 1.1, ox, oz + 1.8, rotY);
        pushBoxTo(playgroundWoodGeos, 0.18, 0.24, 2.2, -1.11, 0.12, 0, ox, oz + 1.8, rotY);
        pushBoxTo(playgroundWoodGeos, 0.18, 0.24, 2.2, 1.11, 0.12, 0, ox, oz + 1.8, rotY);
        const sandFill = new THREE.BoxGeometry(2.05, 0.08, 2.05);
        if (rotY) sandFill.rotateY(rotY);
        sandFill.translate(ox, 0.04, oz + 1.8);
        playgroundGroundGeos.push(sandFill);

        // 4. Park bankı
        pushBoxTo(playgroundWoodGeos, 1.65, 0.08, 0.48, 0, 0.46, 0, ox - 1.4, oz + 1.8, rotY);
        pushBoxTo(playgroundWoodGeos, 1.65, 0.38, 0.08, 0, 0.72, -0.20, ox - 1.4, oz + 1.8, rotY);
        pushBoxTo(pgMetalGeos, 0.08, 0.46, 0.44, -0.68, 0.23, 0, ox - 1.4, oz + 1.8, rotY);
        pushBoxTo(pgMetalGeos, 0.08, 0.46, 0.44, 0.68, 0.23, 0, ox - 1.4, oz + 1.8, rotY);
    });

    const getSharedPgMat = (key, color, doubleSide = false) => {
        window.__sharedPgMats = window.__sharedPgMats || {};
        if (!window.__sharedPgMats[key]) {
            const m = new THREE.MeshLambertMaterial({ color, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide });
            m.userData = { sharedResource: true };
            window.__sharedPgMats[key] = m;
        }
        return window.__sharedPgMats[key];
    };
    const mPgGround = mergeBufferGeometries(playgroundGroundGeos);
    if (mPgGround) { const pgm = new THREE.Mesh(mPgGround, getSharedPgMat('sand', 0xd8c29d, true)); pgm.renderOrder = 0; mapTarget.add(pgm); }
    const mPgWood = mergeBufferGeometries(playgroundWoodGeos);
    if (mPgWood) mapTarget.add(new THREE.Mesh(mPgWood, getSharedPgMat('wood', 0x7c5333)));
    const mPgRed = mergeBufferGeometries(pgRedGeos);
    if (mPgRed) mapTarget.add(new THREE.Mesh(mPgRed, getSharedPgMat('red', 0xdc2626)));
    const mPgBlue = mergeBufferGeometries(pgBlueGeos);
    if (mPgBlue) mapTarget.add(new THREE.Mesh(mPgBlue, getSharedPgMat('blue', 0x0284c7)));
    const mPgMetal = mergeBufferGeometries(pgMetalGeos);
    if (mPgMetal) mapTarget.add(new THREE.Mesh(mPgMetal, getSharedPgMat('metal', 0x334155)));

    const mWalk = mergeBufferGeometries(roadBuckets.walkway);
    if (mWalk) {
        const walkMesh = new THREE.Mesh(mWalk, walkwayMat);
        walkMesh.renderOrder = 0;
        mapTarget.add(walkMesh);
    }

    const yGroundRail = 0.045;
    pendingRailwayWays.forEach(rw => {
        const { pts, halfW, isMainTrainLine } = rw;
        let cumDist = 0;
        const tPos = [], tNorm = [], tUv = [];
        for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i], b = pts[i + 1];
            const dx = b.x - a.x, dz = b.z - a.z;
            const segLen = Math.hypot(dx, dz);
            if (segLen < 0.25) continue;
            const ux = dx / segLen, uz = dz / segLen;
            const nx = -uz, nz = ux;

            if (isMainTrainLine) {
                rawTrainSegments.push({ x1: a.x, z1: a.z, x2: b.x, z2: b.z, y: yGroundRail, len: segLen, ux, uz });
            }

            const steps = Math.max(1, Math.ceil(segLen / 2.5));
            const subLen = segLen / steps;
            for (let s = 0; s < steps; s++) {
                const t0 = s / steps, t1 = (s + 1) / steps;
                const p0x = a.x + dx * t0, p0z = a.z + dz * t0;
                const p1x = a.x + dx * t1, p1z = a.z + dz * t1;
                const mx = (p0x + p1x) * 0.5, mz = (p0z + p1z) * 0.5;
                const v0 = cumDist / 2.0;
                const v1 = (cumDist + subLen) / 2.0;
                cumDist += subLen;

                if (
                    isPointOnDrivableRoad(p0x, p0z, 0.4) ||
                    isPointOnDrivableRoad(mx, mz, 0.4) ||
                    isPointOnDrivableRoad(p1x, p1z, 0.4)
                ) {
                    continue;
                }

                pushUpwardQuadWithUV(
                    tPos, tNorm, tUv,
                    p0x + nx * halfW, p0z + nz * halfW,
                    p0x - nx * halfW, p0z - nz * halfW,
                    p1x + nx * halfW, p1z + nz * halfW,
                    p1x - nx * halfW, p1z - nz * halfW,
                    yGroundRail, v0, v1
                );
            }
        }
        if (tPos.length > 0) {
            const tg = new THREE.BufferGeometry();
            tg.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
            tg.setAttribute('normal', new THREE.Float32BufferAttribute(tNorm, 3));
            tg.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
            railwayTrackGeos.push(tg);
        }
    });

    const mRail = mergeBufferGeometries(railwayTrackGeos);
    if (mRail) {
        if (!window.__sharedRailwayMat) {
            const rc = document.createElement('canvas');
            rc.width = 256; rc.height = 256;
            const rctx = rc.getContext('2d');
            rctx.fillStyle = '#57534e';
            rctx.fillRect(0, 0, 256, 256);
            let rs = 9191;
            const rrand = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
            for (let i = 0; i < 2400; i++) {
                rctx.fillStyle = rrand() > 0.5 ? 'rgba(168,162,158,0.35)' : 'rgba(41,37,36,0.4)';
                rctx.fillRect(rrand() * 256, rrand() * 256, 3, 3);
            }
            for (let y = 0; y < 256; y += 32) {
                rctx.fillStyle = '#3f2e21';
                rctx.fillRect(28, y + 6, 200, 14);
            }
            [68, 178].forEach(rx => {
                rctx.fillStyle = '#475569';
                rctx.fillRect(rx - 2, 0, 14, 256);
                rctx.fillStyle = '#cbd5e1';
                rctx.fillRect(rx + 2, 0, 6, 256);
            });
            const rtex = new THREE.CanvasTexture(rc);
            rtex.wrapS = THREE.RepeatWrapping;
            rtex.wrapT = THREE.RepeatWrapping;
            rtex.anisotropy = 4;
            rtex.userData = { sharedResource: true };
            const rmat = new THREE.MeshLambertMaterial({ map: rtex, side: THREE.DoubleSide, depthTest: true, depthWrite: true });
            rmat.userData = { sharedResource: true };
            window.__sharedRailwayMat = rmat;
        }
        const railMesh = new THREE.Mesh(mRail, window.__sharedRailwayMat);
        railMesh.renderOrder = 2;
        mapTarget.add(railMesh);
    }

    if (rawTrainSegments.length > 0) {
        const usedSeg = new Uint8Array(rawTrainSegments.length);
        const routes = [];
        for (let i = 0; i < rawTrainSegments.length; i++) {
            if (usedSeg[i]) continue;
            usedSeg[i] = 1;
            const s0 = rawTrainSegments[i];
            const pts = [{ x: s0.x1, y: s0.y, z: s0.z1 }, { x: s0.x2, y: s0.y, z: s0.z2 }];
            let headDir = { ux: s0.ux, uz: s0.uz };
            let tailDir = { ux: s0.ux, uz: s0.uz };

            let extended = true;
            while (extended) {
                extended = false;
                const endPt = pts[pts.length - 1];
                let bestIdx = -1, bestRev = false, bestDist = 4.5;
                for (let j = 0; j < rawTrainSegments.length; j++) {
                    if (usedSeg[j]) continue;
                    const sj = rawTrainSegments[j];
                    if (Math.abs(sj.y - endPt.y) > 0.6) continue;
                    const d1 = Math.hypot(sj.x1 - endPt.x, sj.z1 - endPt.z);
                    if (d1 < bestDist && (headDir.ux * sj.ux + headDir.uz * sj.uz) > 0.45) {
                        bestDist = d1; bestIdx = j; bestRev = false;
                    }
                    const d2 = Math.hypot(sj.x2 - endPt.x, sj.z2 - endPt.z);
                    if (d2 < bestDist && (headDir.ux * (-sj.ux) + headDir.uz * (-sj.uz)) > 0.45) {
                        bestDist = d2; bestIdx = j; bestRev = true;
                    }
                }
                if (bestIdx !== -1) {
                    usedSeg[bestIdx] = 1;
                    const sb = rawTrainSegments[bestIdx];
                    pts.push(bestRev ? { x: sb.x1, y: sb.y, z: sb.z1 } : { x: sb.x2, y: sb.y, z: sb.z2 });
                    headDir = bestRev ? { ux: -sb.ux, uz: -sb.uz } : { ux: sb.ux, uz: sb.uz };
                    extended = true;
                }
            }

            extended = true;
            while (extended) {
                extended = false;
                const startPt = pts[0];
                let bestIdx = -1, bestRev = false, bestDist = 4.5;
                for (let j = 0; j < rawTrainSegments.length; j++) {
                    if (usedSeg[j]) continue;
                    const sj = rawTrainSegments[j];
                    if (Math.abs(sj.y - startPt.y) > 0.6) continue;
                    const d2 = Math.hypot(sj.x2 - startPt.x, sj.z2 - startPt.z);
                    if (d2 < bestDist && (tailDir.ux * sj.ux + tailDir.uz * sj.uz) > 0.45) {
                        bestDist = d2; bestIdx = j; bestRev = false;
                    }
                    const d1 = Math.hypot(sj.x1 - startPt.x, sj.z1 - startPt.z);
                    if (d1 < bestDist && (tailDir.ux * (-sj.ux) + tailDir.uz * (-sj.uz)) > 0.45) {
                        bestDist = d1; bestIdx = j; bestRev = true;
                    }
                }
                if (bestIdx !== -1) {
                    usedSeg[bestIdx] = 1;
                    const sb = rawTrainSegments[bestIdx];
                    pts.unshift(bestRev ? { x: sb.x2, y: sb.y, z: sb.z2 } : { x: sb.x1, y: sb.y, z: sb.z1 });
                    tailDir = bestRev ? { ux: -sb.ux, uz: -sb.uz } : { ux: sb.ux, uz: sb.uz };
                    extended = true;
                }
            }

            const dists = [0];
            let totalLen = 0;
            for (let k = 1; k < pts.length; k++) {
                totalLen += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
                dists.push(totalLen);
            }
            if (totalLen >= 65) {
                const midPt = pts[Math.floor(pts.length / 2)];
                routes.push({ pts, dists, totalLen, midX: midPt.x, midZ: midPt.z });
            }
        }

        routes.sort((a, b) => b.totalLen - a.totalLen);
        const chosenRoutes = [];
        for (let i = 0; i < routes.length && chosenRoutes.length < 2; i++) {
            const r = routes[i];
            if (chosenRoutes.some(cr => Math.hypot(cr.midX - r.midX, cr.midZ - r.midZ) < 35)) continue;
            chosenRoutes.push(r);
        }

        if (chosenRoutes.length > 0) {
            window.__sharedSBahnMats = window.__sharedSBahnMats || (() => {
                const mk = (c) => { const m = new THREE.MeshLambertMaterial({ color: c }); m.userData = { sharedResource: true }; return m; };
                const mLed = new THREE.MeshBasicMaterial({ color: 0xfef08a }); mLed.userData = { sharedResource: true };
                return {
                    red: mk(0xd91e18),
                    white: mk(0xf8fafc),
                    dark: mk(0x1e293b),
                    glass: mk(0x0f172a),
                    led: mLed
                };
            })();
            const sm = window.__sharedSBahnMats;
            const carLen = 10.5;
            const carStep = 10.95;

            chosenRoutes.forEach((route, rIdx) => {
                const cars = [];
                for (let cIdx = 0; cIdx < 3; cIdx++) {
                    const cg = new THREE.Group();
                    const body = new THREE.Mesh(new THREE.BoxGeometry(2.65, 2.2, carLen), sm.red);
                    body.position.y = 1.45;
                    const band = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.92, carLen - 0.1), sm.white);
                    band.position.y = 2.02;
                    const win = new THREE.Mesh(new THREE.BoxGeometry(2.71, 0.72, carLen - 1.2), sm.glass);
                    win.position.y = 2.04;
                    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.42, carLen - 0.3), sm.dark);
                    roof.position.y = 2.75;
                    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, carLen - 1.6), sm.dark);
                    bogie.position.y = 0.28;
                    cg.add(body, band, win, roof, bogie);
                    if (cIdx === 0 || cIdx === 2) {
                        const zSign = cIdx === 0 ? 1 : -1;
                        const frontWin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 0.1), sm.glass);
                        frontWin.position.set(0, 2.05, zSign * (carLen * 0.5));
                        const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), sm.led);
                        hlL.position.set(-0.82, 0.95, zSign * (carLen * 0.5 + 0.02));
                        const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), sm.led);
                        hlR.position.set(0.82, 0.95, zSign * (carLen * 0.5 + 0.02));
                        cg.add(frontWin, hlL, hlR);
                    }
                    cg.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
                    mapTarget.add(cg);
                    cars.push(cg);
                }
                window.sbahnTrains.push({
                    route,
                    cars,
                    s: Math.min(route.totalLen - 2, Math.max(carStep * 2 + 2, 36 + rIdx * 24)),
                    dir: rIdx % 2 === 0 ? 1 : -1,
                    speed: 11.5 + rIdx * 1.2,
                    carStep
                });
            });
            if (typeof window.updateSBahnTrains === 'function') window.updateSBahnTrains(0);
        }
    }
    const mCyc = mergeBufferGeometries(roadBuckets.cycleway);
    if (mCyc) {
        const cycMesh = new THREE.Mesh(mCyc, cyclewayMat);
        cycMesh.renderOrder = 1;
        mapTarget.add(cycMesh);
    }
    const mMark = mergeBufferGeometries(roadMarkingGeos);
    if (mMark) {
        const markMesh = new THREE.Mesh(mMark, laneLineMat);
        markMesh.renderOrder = 3;
        mapTarget.add(markMesh);
    }
    const mFurt = mergeBufferGeometries(radfahrerfurtGeos);
    if (mFurt) {
        const furtMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            depthTest: true,
            depthWrite: true,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1
        });
        radfahrerfurtMesh = new THREE.Mesh(mFurt, furtMat);
        radfahrerfurtMesh.renderOrder = 3;
        mapTarget.add(radfahrerfurtMesh);
    }

    const mBridge = mergeBufferGeometries(bridgeConcreteGeos);
    if (mBridge) mapTarget.add(new THREE.Mesh(mBridge, new THREE.MeshLambertMaterial({ color: 0x64748b, side: THREE.DoubleSide })));

    resolvePOIsToFrontingStreets();
    markTrueEinbahnStreets();
    populateIntersectionLaneArrows(crossingNodes);
    populateAutobahnSigns();

    (function buildSperrflaechen() {
        const sperrTex = typeof getSperrflaecheTexture === 'function' ? getSperrflaecheTexture() : null;
        if (!sperrTex) return;
        const sperrMat = new THREE.MeshBasicMaterial({
            map: sperrTex,
            transparent: true,
            depthWrite: false
        });
        const grp = new THREE.Group();
        const placedSpots = [];

        roadGraph.forEach((fromNode) => {
            fromNode.neighbors.forEach((edge) => {
                if (!edge || edge.highway === 'service' || (edge.width || 0) < 7 || edge.len < 13) return;
                const specs = edge.resolvedTurnLanes;
                if (!specs || specs.length === 0) return;
                const leftIdx = specs.findIndex(s => s.split(';').includes('left'));
                if (leftIdx < 0) return;

                const toNode = roadGraph.get(edge.to);
                if (!toNode) return;
                const totalBranches = (toNode.neighbors ? toNode.neighbors.length : 0) + (toNode.incoming ? toNode.incoming.length : 0);
                if (!edge.isWayEnd && totalBranches < 3) return;

                const heading = Math.atan2(toNode.x - fromNode.x, toNode.z - fromNode.z);
                const backDist = Math.min(16.5, Math.max(11.0, edge.len * 0.55));
                const tSperr = Math.max(0, Math.min(1, 1 - backDist / edge.len));

                const halfW = (edge.width || 7.0) * 0.5;
                const { minR, maxR } = getApproachBand(edge);
                const safeMinR = Math.max(-halfW + 0.35, minR);
                const safeMaxR = Math.min(halfW - 0.35, maxR);
                const count = specs.length;
                const laneW = Math.max(0.8, (safeMaxR - safeMinR) / count);

                let sOff;
                if (count >= 2 && leftIdx < count - 1) sOff = safeMinR + laneW * (leftIdx + 1);
                else if (count >= 2 && leftIdx > 0) sOff = safeMinR + laneW * leftIdx;
                else sOff = safeMinR - 0.35;

                const rightX = -Math.cos(heading), rightZ = Math.sin(heading);
                const cx = fromNode.x + (toNode.x - fromNode.x) * tSperr + rightX * sOff;
                const cz = fromNode.z + (toNode.z - fromNode.z) * tSperr + rightZ * sOff;

                if (placedSpots.some(s => Math.hypot(s.x - cx, s.z - cz) < 12 && Math.abs(normalizeAngle(s.h - heading)) < 0.6)) return;
                placedSpots.push({ x: cx, z: cz, h: heading });

                const y1 = edge.y1 !== undefined ? edge.y1 : (edge.yOffset || RENDER_LAYERS.ASPHALT);
                const y2 = edge.y2 !== undefined ? edge.y2 : (edge.yOffset || RENDER_LAYERS.ASPHALT);
                const yPos = y1 + (y2 - y1) * tSperr + (RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT);
                const pitch = -Math.atan2(y2 - y1, edge.len);

                const boxW = Math.max(0.9, Math.min(1.4, laneW * 0.42));
                const boxL = Math.min(6.0, Math.max(3.6, edge.len * 0.25));
                const geo = new THREE.PlaneGeometry(boxW, boxL);
                geo.rotateX(-Math.PI / 2);

                const mesh = new THREE.Mesh(geo, sperrMat);
                mesh.rotation.order = 'YXZ';
                mesh.position.set(cx, yPos, cz);
                mesh.rotation.set(pitch, heading, 0);
                mesh.renderOrder = 3;
                grp.add(mesh);

                window.sperrflaechen.push({
                    x: cx,
                    z: cz,
                    heading,
                    halfW: boxW * 0.5,
                    halfL: boxL * 0.5,
                    width: boxW,
                    length: boxL,
                    toNodeId: edge.to
                });
            });
        });

        if (grp.children.length > 0) {
            sperrflaechenGroup = grp;
            getMapSceneGroup().add(sperrflaechenGroup);
        } else {
            sperrMat.dispose();
        }
    })();

    const placedLandmarks = [];
    const isDupLandmark = (x, z, key, minDist = 40) =>
        placedLandmarks.some(l => l.key === key && Math.hypot(l.x - x, l.z - z) < minDist);

    pendingRoofSigns.forEach(s => {
        const key = `sign_${s.label.toLowerCase()}`;
        if (isDupLandmark(s.x, s.z, key, 55)) return;

        // Bina poligonu varsa yola en yakın 2 farklı dış duvara cephe tabelası koy
        if (s.wayPts && s.wayPts.length >= 3) {
            const walls = [];
            for (let i = 0; i < s.wayPts.length - 1; i++) {
                const a = s.wayPts[i], b = s.wayPts[i + 1];
                const dx = b.x - a.x, dz = b.z - a.z;
                const len = Math.hypot(dx, dz);
                if (len < 7.0) continue;

                const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
                let nx = -dz / len, nz = dx / len;
                if ((mx - s.x) * nx + (mz - s.z) * nz < 0) { nx = -nx; nz = -nz; }

                const road = findNearestRoadInfo(mx + nx * 2.5, mz + nz * 2.5);
                const roadDist = road ? road.dist : 999;
                walls.push({ mx, mz, nx, nz, len, roadDist });
            }

            if (walls.length > 0) {
                // Yola en yakın ve uzun duvarları öne çıkar
                walls.sort((a, b) => (a.roadDist - Math.min(a.len, 40) * 0.15) - (b.roadDist - Math.min(b.len, 40) * 0.15));
                const picked = [];
                for (let i = 0; i < walls.length && picked.length < 2; i++) {
                    const w = walls[i];
                    if (picked.some(p => (p.nx * w.nx + p.nz * w.nz) > 0.65)) continue;
                    picked.push(w);
                }

                const wallH = s.wallH || 7.0;
                const roofTopCenter = getBuildingRoofTopY(s.x, s.z, 3.0) || wallH;
                const signY = Math.max(wallH + 2.4, roofTopCenter + 2.6);
                picked.forEach(w => {
                    const normalAngle = Math.atan2(w.nx, w.nz);
                    createLandmarkWallSign(s.label, w.mx + w.nx * 0.45, signY, w.mz + w.nz * 0.45, normalAngle, Math.max(14, w.len), s.bg, s.fg, s.border);
                });
                placedLandmarks.push({ x: s.x, z: s.z, key });
                return;
            }
        }

        const roofTopY = getBuildingRoofTopY(s.x, s.z, 2);
        const labelWorldHeight = 2.8;
        const signY = roofTopY === null ? 4.4 : roofTopY + labelWorldHeight * 0.5 + 1.2;
        const r = findNearestRoadInfo(s.x, s.z);
        const heading = r ? (r.angle + Math.PI / 2) : 0;
        createLandmarkWallSign(s.label, s.x, signY, s.z, heading, 10, s.bg, s.fg, s.border);
        placedLandmarks.push({ x: s.x, z: s.z, key });
    });

    const placedBrandSigns = [];
    const seenBrandKeys = [];
    const findBrandRoad = (px, pz) => {
        const r = findNearestRoadInfo(px, pz);
        if (r && Number.isFinite(r.x) && Number.isFinite(r.z)) return r;
        let best = null, bestD = Infinity;
        for (let i = 0; i < drivableSegments.length; i++) {
            const seg = drivableSegments[i];
            const d = distToSegment(px, pz, seg);
            if (Number.isFinite(d.cx) && Number.isFinite(d.cz) && d.dist < bestD) {
                bestD = d.dist;
                best = { x: d.cx, z: d.cz, width: Number.isFinite(seg.halfW) ? seg.halfW * 2 : 7.0, angle: seg.heading || 0 };
            }
        }
        return best;
    };

    pendingBrandFacadeSigns.sort((a, b) => (a.isNode === b.isNode ? 0 : (a.isNode ? 1 : -1)));
    pendingBrandFacadeSigns.forEach(bs => {
        if (!Number.isFinite(bs.cx) || !Number.isFinite(bs.cz)) return;
        const bLow = bs.label.toLowerCase();
        const bCompact = bLow.replace(/[\s_-]+/g, '');
        const bKey = BRAND_SIGN_KEYWORDS.find(k => (k === 'dm' ? /\bdm\b/.test(bLow) : (bLow.includes(k) || bCompact.includes(k)))) || bLow;
        if (seenBrandKeys.some(p => p.key === bKey && Math.hypot(p.x - bs.cx, p.z - bs.cz) < 35)) return;

        const nearestRoad = findBrandRoad(bs.cx, bs.cz);
        const hasRoad = !!(nearestRoad && Number.isFinite(nearestRoad.x) && Number.isFinite(nearestRoad.z));
        const rx = hasRoad ? nearestRoad.x : bs.cx;
        const rz = hasRoad ? nearestRoad.z : bs.cz;

        let signX = bs.cx, signZ = bs.cz, rotY = 0;
        let maxWallLen = 14;
        if (bs.pts && bs.pts.length >= 3) {
            let bestWall = null;
            for (let i = 0; i < bs.pts.length - 1; i++) {
                const a = bs.pts[i], b = bs.pts[i + 1];
                const dx = b.x - a.x, dz = b.z - a.z;
                const len = Math.hypot(dx, dz);
                if (len < 7) continue;
                const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
                let nx = -dz / len, nz = dx / len;
                if ((mx - bs.cx) * nx + (mz - bs.cz) * nz < 0) { nx = -nx; nz = -nz; }
                const road = findNearestRoadInfo(mx + nx * 2.5, mz + nz * 2.5);
                const roadDist = road ? road.dist : 999;
                const score = roadDist - Math.min(len, 40) * 0.15;
                // Yola bakan cephenin üst köşesi/kenarı (caddeye daha yakın köşeye hafif kaydır)
                const dA = hasRoad ? Math.hypot(a.x - rx, a.z - rz) : 0;
                const dB = hasRoad ? Math.hypot(b.x - rx, b.z - rz) : 1;
                const cornerX = a.x * 0.72 + b.x * 0.28;
                const cornerZ = a.z * 0.72 + b.z * 0.28;
                const altCornerX = b.x * 0.72 + a.x * 0.28;
                const altCornerZ = b.z * 0.72 + a.z * 0.28;
                const cxPick = dA <= dB ? cornerX : altCornerX;
                const czPick = dA <= dB ? cornerZ : altCornerZ;
                if (!bestWall || score < bestWall.score) bestWall = { mx: cxPick, mz: czPick, nx, nz, len, score };
            }
            if (bestWall) {
                signX = bestWall.mx + bestWall.nx * 0.55;
                signZ = bestWall.mz + bestWall.nz * 0.55;
                rotY = Math.atan2(bestWall.nx, bestWall.nz);
                maxWallLen = bestWall.len;
            }
        } else if (hasRoad) {
            const dx = bs.cx - rx, dz = bs.cz - rz;
            const dist = Math.hypot(dx, dz);
            const roadW = Number.isFinite(nearestRoad.width) ? nearestRoad.width : 7.0;
            const edgeDist = (roadW / 2) + 1.8;
            if (dist > 0.1) {
                const candX = rx + (dx / dist) * edgeDist;
                const candZ = rz + (dz / dist) * edgeDist;
                const candRot = Math.atan2(-dx, -dz) + Math.PI / 2;
                if (Number.isFinite(candX) && Number.isFinite(candZ) && Number.isFinite(candRot)) {
                    signX = candX; signZ = candZ; rotY = candRot;
                }
            } else if (Number.isFinite(nearestRoad.angle)) {
                rotY = nearestRoad.angle;
            }
        }
        const roofTopCenter = getBuildingRoofTopY(bs.cx, bs.cz, 3.0) || 0;
        const roofTopEdge = getBuildingRoofTopY(signX, signZ, 3.0) || 0;
        const topBase = Math.max(roofTopCenter, roofTopEdge, bs.bHeight || 5.5);
        const signY = Math.max(6.2, topBase + 2.6);
        createBrandLabel(bs.label, signX, signY, signZ, rotY, maxWallLen);
        seenBrandKeys.push({ key: bKey, x: bs.cx, z: bs.cz });
        placedBrandSigns.push({ name: bs.label, x: +signX.toFixed(2), y: +signY.toFixed(2), z: +signZ.toFixed(2) });
    });
    console.log('🏪 Çizilen marka tabelası:', placedBrandSigns.length, placedBrandSigns.slice(0, 5));
    console.log('🏪 Bulunan tüm market/markalar:', placedBrandSigns.map(s => s.name));

    pendingGasStations.forEach(g => {
        const key = `fuel_${g.label.toLowerCase()}`;
        const onMainRoad = getNearbySegments(g.x, g.z).some(
            seg => !seg.isBridge && seg.highway !== 'service' && distToSegment(g.x, g.z, seg).dist < seg.halfW + 1.5
        );
        if (isDupLandmark(g.x, g.z, key, 45) || onMainRoad) return;
        placedLandmarks.push({ x: g.x, z: g.z, key });
        const r = findNearestRoadInfo(g.x, g.z);
        createGasStationProp(g.x, g.z, r ? r.angle : 0, g.label, g.bg, g.fg);
    });

    pendingTransit.forEach(t => {
        const key = `tr_${t.transitType}_${(t.label || '').toLowerCase()}`;
        if (isDupLandmark(t.x, t.z, key, 55)) return;
        const pos = resolveOffRoadPosition(t.x, t.z, 1.5);
        if (!pos) return;
        placedLandmarks.push({ x: pos.x, z: pos.z, key });
        createTransitStationSign(pos.x, pos.z, t.transitType, t.label);
    });

    // Genel isimli subway_entrance noktalarını en yakın U-Bahn istasyonu adıyla eşleştir
    const isGenericTransitName = (nm) => {
        const s = String(nm || '').trim();
        return !s || /^(u[\s-]*bahn|u[\s-]*bahnhof|station|eingang|ausgang|zugang|entrance|exit|u)$/i.test(s);
    };
    pendingElementPois3D.forEach(item => {
        if (item.poi && item.poi.railway === 'subway_entrance' && isGenericTransitName(item.poi.name) && subwayStations.length > 0) {
            let bestSt = null, bestD = 140;
            for (let i = 0; i < subwayStations.length; i++) {
                const d = Math.hypot(subwayStations[i].x - item.x, subwayStations[i].z - item.z);
                if (d <= bestD) { bestD = d; bestSt = subwayStations[i]; }
            }
            if (bestSt) item.poi.name = bestSt.name;
        }
    });
    subwayStations.forEach(st => {
        const hasEntrance = subwayEntrances.some(e => Math.hypot(e.x - st.x, e.z - st.z) <= 120);
        if (hasEntrance) return;
        const safeSt = resolveOffRoadPosition(st.x, st.z, 1.6);
        if (!safeSt) return;
        pendingElementPois3D.push({
            isNode: true,
            poi: { name: st.name, railway: 'subway_entrance', station: 'subway', category: 'station' },
            x: safeSt.x,
            z: safeSt.z
        });
    });

    pendingElementPois3D.sort((a, b) => (a.isNode === b.isNode ? 0 : (a.isNode ? 1 : -1)));
    pendingElementPois3D.forEach(item => {
        if (!item.isNode && Array.isArray(item.pts) && item.pts.length >= 2) {
            const edgePos = findRoadFacingEdgePos(item.pts, item.x, item.z);
            if (item.poi.category === 'fuel') {
                const allowCanopy = !item.isBuilding || (item.bHeight <= 5.5);
                tryPlaceHamburgPoi3D(item.poi, { x: item.x, z: item.z }, {
                    targetList: window.mapElementPoiObjects,
                    allowCanopy,
                    totemPos: edgePos
                });
            } else {
                tryPlaceHamburgPoi3D(item.poi, edgePos, { targetList: window.mapElementPoiObjects });
            }
        } else {
            tryPlaceHamburgPoi3D(item.poi, { x: item.x, z: item.z }, { targetList: window.mapElementPoiObjects });
        }
    });

    const genericNavNames = new Set([
        'supermarkt', 'tankstelle', 'einkaufszentrum', 'schule', 'kita',
        'krankenhaus', 'kirche', 'market', 'shop', 'station', 'u', 's'
    ]);
    const addNavLandmark = (rawName, icon, x, z) => {
        const name = String(rawName || '').trim();
        if (!name || name.length < 2) return;
        const low = name.toLowerCase();
        if (genericNavNames.has(low)) return;
        if (!Number.isFinite(x) || !Number.isFinite(z)) return;
        const dist = Math.hypot(x, z);
        if (dist < 120 || dist > 2200) return;
        if (window.navLandmarks.some(l => l.name.toLowerCase() === low && Math.hypot(l.x - x, l.z - z) < 100)) return;
        window.navLandmarks.push({ name, icon, x, z, dist });
    };
    const pickRoofIcon = (label) => {
        const low = String(label || '').toLowerCase();
        if (/krankenhaus|klinik|hospital/.test(low)) return '🏥';
        if (/schule|gymnasium|grundschule|gesamtschule/.test(low)) return '🏫';
        if (/kita|kindergarten/.test(low)) return '🧸';
        if (/tüv|tuev|tuv/.test(low)) return '🔧';
        if (/center|mall|quarree|galerie|einkauf/.test(low)) return '🏬';
        return '🏪';
    };
    pendingRoofSigns.forEach(s => addNavLandmark(s.label, pickRoofIcon(s.label), s.x, s.z));
    placedBrandSigns.forEach(bs => addNavLandmark(bs.name, '🏪', bs.x, bs.z));
    pendingGasStations.forEach(g => addNavLandmark(g.label, '⛽', g.x, g.z));
    pendingTransit.forEach(t => {
        const raw = String(t.label || '').trim();
        if (!raw) return;
        const prefix = t.transitType === 'S' ? 'S ' : 'U ';
        const full = /^[US]\s+/i.test(raw) ? raw : `${prefix}${raw}`;
        addNavLandmark(full, t.transitType === 'S' ? '🚆' : '🚇', t.x, t.z);
    });

    pendingBaustelles.forEach(bz => {
        baustelleZones.push({ x1: bz.x1, z1: bz.z1, x2: bz.x2, z2: bz.z2, speedLimit: 30 });
        const rightX = -Math.cos(bz.legalSegAngle), rightZ = Math.sin(bz.legalSegAngle);
        const fwdX = Math.sin(bz.legalSegAngle), fwdZ = Math.cos(bz.legalSegAngle);
        const curb = getStrictCurbPos(bz.midX - fwdX * 5, bz.midZ - fwdZ * 5, bz.legalSegAngle, bz.halfW, 1.5);
        const safeCurb = resolveOffRoadPosition(curb.x, curb.z, 1.1);
        const az = ((180 - (bz.legalSegAngle * 180) / Math.PI) % 360 + 360) % 360;
        if (safeCurb) {
            addSign3DToScene(safeCurb.x, safeCurb.z, 'baustelle', '', az);
            const safeSpeedPos = resolveOffRoadPosition(safeCurb.x + fwdX * 2.2, safeCurb.z + fwdZ * 2.2, 1.1);
            if (safeSpeedPos) addSign3DToScene(safeSpeedPos.x, safeSpeedPos.z, 'speed', '30', az);
            hamburgPrioritySigns.push({ x: safeCurb.x, z: safeCurb.z, type: 'baustelle', nr: 'BAUSTELLE', azimut: az });
        }
        const safePropPos = resolveOffRoadPosition(bz.midX + rightX * (bz.halfW + 1.8), bz.midZ + rightZ * (bz.halfW + 1.8), 1.1);
        if (safePropPos) createPhysicalBaustelleProp(safePropPos.x, safePropPos.z, bz.legalSegAngle);
        createStreetLabel('🚧 Baustelle (30 km/h)', bz.midX, bz.midZ, true);
    });

    const busModes = ['hazard', 'departing', 'normal'];
    if (osmBusStopNodes.length > 0) {
        osmBusStopNodes.forEach((bn, idx) => { const r = findNearestRoadInfo(bn.x, bn.z); if (r) createBusStopAt(r.x, r.z, r.angle, r.width / 2, idx % 2 === 0, busModes[Math.floor(idx / 2) % 3], r.y || 0); });
    } else {
        fallbackBusCandidates.slice(0, 4).forEach((c, idx) => createBusStopAt(c.x, c.z, c.heading, c.halfW, idx % 2 === 0, busModes[Math.floor(idx / 2) % 3]));
    }

    const crossCandidates = drivableSegments.filter(seg =>
        !seg.isBridge &&
        (seg.highway === 'residential' || seg.highway === 'tertiary' || seg.highway === 'service') &&
        Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1) >= 12
    );
    for (let i = crossCandidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [crossCandidates[i], crossCandidates[j]] = [crossCandidates[j], crossCandidates[i]];
    }
    let crossCatCount = 0;
    for (let i = 0; i < crossCandidates.length && crossCatCount < 6; i++) {
        const seg = crossCandidates[i];
        const mx = (seg.x1 + seg.x2) * 0.5, mz = (seg.z1 + seg.z2) * 0.5;
        const prevLen = crossingCats.length;
        spawnCrossingCat(mx, mz, seg.heading, seg.halfW * 2, crossCatCount);
        if (crossingCats.length > prevLen) crossCatCount++;
    }

    const treePositions = [];
    let tIdx = 0;
    for (let gx = -320; gx <= 320; gx += 28) {
        for (let gz = -320; gz <= 320; gz += 28) {
            const jx = gx + (((tIdx * 13) % 9) - 4), jz = gz + (((tIdx * 29) % 9) - 4);
            if (tIdx % 3 === 0 && !isNearElevatedBridgeOrRamp(jx, jz, 2.5) && !isInsideAnyBuilding(jx, jz, 2.0)) {
                const safeTree = resolveOffRoadPosition(jx, jz, 1.2);
                if (safeTree && !isInsideAnyBuilding(safeTree.x, safeTree.z, 1.5)) {
                    treePositions.push({ x: safeTree.x, z: safeTree.z, s: 0.82 + ((tIdx * 17) % 35) / 100 });
                }
            }
            tIdx++;
        }
    }
    if (treePositions.length > 0) {
        const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.34, 2.4, 5), new THREE.MeshLambertMaterial({ color: 0x5c3a21 }), treePositions.length);
        const crownInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.85, 0), new THREE.MeshLambertMaterial({ color: 0x3b7d3b }), treePositions.length);
        const dummy = new THREE.Object3D();
        treePositions.forEach((tp, i) => {
            dummy.position.set(tp.x, 1.2 * tp.s, tp.z); dummy.scale.setScalar(tp.s); dummy.updateMatrix(); trunkInst.setMatrixAt(i, dummy.matrix);
            dummy.position.set(tp.x, 3.5 * tp.s, tp.z); dummy.updateMatrix(); crownInst.setMatrixAt(i, dummy.matrix);
        });
        getMapSceneGroup().add(trunkInst, crownInst);
        proceduralTreeMeshes.push(trunkInst, crownInst);
    }

    specialNodes.forEach((node, idx) => {
        const tags = node.tags || {}, pos = latLonToXZ(node.lat, node.lon);
        const nid = String(node.id);
        if (tags.highway === 'traffic_signals') {
            const rInfo = findNearestRoadInfo(pos.x, pos.z);
            const curbRaw = getStrictCurbPos(pos.x, pos.z, rInfo ? rInfo.angle : 0, rInfo ? rInfo.width * 0.5 : 3.5, 1.4);
            const curb = resolveOffRoadPosition(curbRaw.x, curbRaw.z, 1.0);
            if (!curb) return;
            const isEW = rInfo ? (Math.abs(Math.sin(rInfo.angle)) > Math.abs(Math.cos(rInfo.angle))) : (idx % 2 === 1);
            const phaseGroup = isEW ? 'EW' : 'NS';
            const phaseOffset = isEW ? 8 : 0;
            const hasPed = tags.crossing === 'traffic_signals' || tags['crossing:signals'] === 'yes' ||
                crossingNodes.some(cn => Math.hypot(cn.x - pos.x, cn.z - pos.z) < 28) ||
                footwayPts.some(fp => Math.hypot(fp.x - pos.x, fp.z - pos.z) < 28);
            const hasBike = tags.bicycle === 'yes' || tags.cycleway !== undefined ||
                cyclewayPts.some(cp => Math.hypot(cp.x - pos.x, cp.z - pos.z) < 28);
            const isBlinking = idx % 13 === 0;
            const arrows = (!isBlinking && idx % 7 === 0) ? [idx % 14 === 0 ? 'left' : 'right'] : [];
            const grunpfeil = !isBlinking && (idx % 5 === 0) && !arrows.includes('right');
            const rgNode = typeof roadGraph !== 'undefined' ? roadGraph.get(nid) : null;
            let nodeY = 0;
            if (rgNode) {
                if (rgNode.neighbors && rgNode.neighbors.length > 0 && Number.isFinite(rgNode.neighbors[0].y1)) {
                    nodeY = rgNode.neighbors[0].y1;
                } else if (rgNode.incoming && rgNode.incoming.length > 0 && rgNode.incoming[0].edge && Number.isFinite(rgNode.incoming[0].edge.y2)) {
                    nodeY = rgNode.incoming[0].edge.y2;
                }
            }
            if (nodeY === 0 && rInfo && Number.isFinite(rInfo.y)) nodeY = rInfo.y;
            createTrafficLight(curb.x, curb.z, {
                heading: rInfo ? rInfo.angle : 0,
                phaseOffset,
                phaseGroup,
                arrows,
                grunpfeil,
                pedestrian: hasPed,
                bike: hasBike,
                blinking: isBlinking ? 'yellow' : 'off',
                baseY: nodeY
            });
            nodeSigns.set(nid, 'signal');
        }
        else if (tags.highway === 'stop' || (tags.traffic_sign && tags.traffic_sign.includes('206'))) nodeSigns.set(nid, 'stop');
        else if (tags.highway === 'give_way' || (tags.traffic_sign && tags.traffic_sign.includes('205'))) nodeSigns.set(nid, 'give_way');
    });

    (function buildIntersectionTurnCrosses() {
        const crossGeos = [];
        const candidates = [];

        roadGraph.forEach(node => {
            const connected = [];
            if (node.neighbors) {
                for (let i = 0; i < node.neighbors.length; i++) {
                    const e = node.neighbors[i];
                    const other = roadGraph.get(e.to);
                    if (other) connected.push({ edge: e, other, isInc: false });
                }
            }
            if (node.incoming) {
                for (let i = 0; i < node.incoming.length; i++) {
                    const inc = node.incoming[i];
                    const other = roadGraph.get(inc.from);
                    if (other) connected.push({ edge: inc.edge, other, isInc: true });
                }
            }
            if (connected.length < 3) return;

            let hasWideRoad = false;
            const dirAngles = [];
            let maxY = -Infinity;

            for (let i = 0; i < connected.length; i++) {
                const { edge, other, isInc } = connected[i];
                if (!edge) continue;
                if (edge.highway !== 'service' && (edge.width || 0) >= 7) {
                    hasWideRoad = true;
                }
                const ey = isInc
                    ? (edge.y2 !== undefined ? edge.y2 : (edge.yOffset !== undefined ? edge.yOffset : 0.1))
                    : (edge.y1 !== undefined ? edge.y1 : (edge.yOffset !== undefined ? edge.yOffset : 0.1));
                if (ey > maxY) maxY = ey;

                const dx = other.x - node.x;
                const dz = other.z - node.z;
                if (Math.hypot(dx, dz) < 0.5) continue;
                const ang = Math.atan2(dx, dz);
                const exists = dirAngles.some(a => Math.abs(normalizeAngle(a - ang)) < 0.45);
                if (!exists) dirAngles.push(ang);
            }

            if (!hasWideRoad) return;
            const distinctDirs = dirAngles.length;
            const nearSignal = typeof trafficLights !== 'undefined' && trafficLights.some(
                tl => tl.x !== undefined && tl.z !== undefined && Math.hypot(tl.x - node.x, tl.z - node.z) <= 25
            );
            if (!(distinctDirs >= 4 || (distinctDirs >= 3 && nearSignal))) return;

            const elevY = Number.isFinite(maxY) && maxY > -Infinity ? maxY : (0.1 + (nodeElev.get(node.id) || 0));
            candidates.push({ x: node.x, z: node.z, y: elevY });
        });

        const visited = new Array(candidates.length).fill(false);
        const placedCrossCoords = [];

        for (let i = 0; i < candidates.length; i++) {
            if (visited[i]) continue;
            visited[i] = true;
            const cluster = [candidates[i]];
            for (let q = 0; q < cluster.length; q++) {
                const cur = cluster[q];
                for (let j = 0; j < candidates.length; j++) {
                    if (!visited[j] && Math.hypot(candidates[j].x - cur.x, candidates[j].z - cur.z) <= 28) {
                        visited[j] = true;
                        cluster.push(candidates[j]);
                    }
                }
            }

            let sumX = 0, sumZ = 0, sumY = 0;
            for (let k = 0; k < cluster.length; k++) {
                sumX += cluster[k].x;
                sumZ += cluster[k].z;
                sumY += cluster[k].y;
            }
            const avgX = sumX / cluster.length;
            const avgZ = sumZ / cluster.length;
            const avgY = sumY / cluster.length;

            if (placedCrossCoords.some(p => Math.hypot(p.x - avgX, p.z - avgZ) < 14)) continue;
            placedCrossCoords.push({ x: avgX, z: avgZ });

            const y = avgY + (RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT);
            for (const rotY of [Math.PI / 4, -Math.PI / 4]) {
                const strip = new THREE.PlaneGeometry(2.2, 0.24);
                strip.rotateX(-Math.PI / 2);
                strip.rotateY(rotY);
                strip.translate(avgX, y, avgZ);
                crossGeos.push(strip);
            }
        }

        const mergedCross = mergeBufferGeometries(crossGeos);
        if (mergedCross) {
            const crossMat = new THREE.MeshBasicMaterial({
                color: 0xf1f5f9,
                transparent: true,
                opacity: 0.85,
                depthWrite: false
            });
            intersectionCrossMesh = new THREE.Mesh(mergedCross, crossMat);
            intersectionCrossMesh.renderOrder = 3;
            getMapSceneGroup().add(intersectionCrossMesh);
        }
    })();

    function canReachMainNetwork(startId, minNodes = 10) {
        const visited = new Set([startId]), q = [startId];
        while (q.length > 0 && visited.size < minNodes) {
            const curr = roadGraph.get(q.shift());
            if (!curr) continue;
            for (let i = 0; i < curr.neighbors.length; i++) {
                const nxt = curr.neighbors[i].to;
                if (!visited.has(nxt)) { visited.add(nxt); q.push(nxt); }
            }
        }
        return visited.size >= minNodes;
    }

    let targetX = 0, targetZ = 0;
    if (window.preferredSpawnCoords && Number.isFinite(window.preferredSpawnCoords.lat) && Number.isFinite(window.preferredSpawnCoords.lon)) {
        const prefXZ = latLonToXZ(window.preferredSpawnCoords.lat, window.preferredSpawnCoords.lon);
        targetX = prefXZ.x;
        targetZ = prefXZ.z;
    }

    const PUBLIC_GATE_ROADS = new Set([
        'motorway', 'motorway_link', 'trunk', 'trunk_link',
        'primary', 'primary_link', 'secondary', 'secondary_link',
        'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'road'
    ]);

    const CUSTOM_ADDRESS_ROADS = new Set(['residential', 'tertiary', 'secondary', 'primary', 'unclassified']);
    let bestCustomAddressSpawn = null;
    let bestCustomAddressDist = Infinity;
    if (window.preferredSpawnCoords && window.preferredSpawnCoords.isCustomAddress) {
        roadGraph.forEach(fromNode => {
            if (!fromNode.neighbors || fromNode.neighbors.length === 0) return;
            for (let i = 0; i < fromNode.neighbors.length; i++) {
                const edge = fromNode.neighbors[i];
                const toNode = roadGraph.get(edge.to);
                if (!toNode || edge.len < 1.5) continue;
                if (!CUSTOM_ADDRESS_ROADS.has(edge.highway) && !PUBLIC_GATE_ROADS.has(edge.highway)) continue;
                if (!canReachMainNetwork(toNode.id, 10)) continue;
                const dx = toNode.x - fromNode.x, dz = toNode.z - fromNode.z;
                const lenSq = dx * dx + dz * dz;
                if (lenSq < 0.01) continue;
                const t = Math.max(0, Math.min(1, ((targetX - fromNode.x) * dx + (targetZ - fromNode.z) * dz) / lenSq));
                const px = fromNode.x + t * dx, pz = fromNode.z + t * dz;
                const dist = Math.hypot(targetX - px, targetZ - pz);
                const priorityPenalty = CUSTOM_ADDRESS_ROADS.has(edge.highway) ? 0 : 12;
                const score = dist + priorityPenalty;
                if (score < bestCustomAddressDist) {
                    bestCustomAddressDist = score;
                    bestCustomAddressSpawn = {
                        fromId: fromNode.id,
                        toId: toNode.id,
                        edge,
                        edgeDist: t * edge.len
                    };
                }
            }
        });
    }

    let bestGateSpawn = null;
    let bestGateScore = Infinity;
    let bestPublicSpawn = null;
    let bestPublicDist = Infinity;

    if (!bestCustomAddressSpawn) roadGraph.forEach(fromNode => {
        if (!fromNode.neighbors || fromNode.neighbors.length === 0) return;
        for (let i = 0; i < fromNode.neighbors.length; i++) {
            const edge = fromNode.neighbors[i];
            const toNode = roadGraph.get(edge.to);
            if (!toNode || edge.len < 2.5) continue;

            if (edge.highway === 'service') {
                const publicExits = (toNode.neighbors || []).filter(ne =>
                    ne.to !== fromNode.id &&
                    PUBLIC_GATE_ROADS.has(ne.highway) &&
                    canReachMainNetwork(ne.to, 10)
                );
                if (publicExits.length > 0 && !isInsideAnyBuilding(fromNode.x, fromNode.z, 0.4)) {
                    const distToTarget = Math.hypot(toNode.x - targetX, toNode.z - targetZ);
                    if (distToTarget <= 260) {
                        const hasNamedMain = publicExits.some(pe => pe.name && ['primary', 'secondary', 'tertiary', 'residential'].includes(pe.highway));
                        const score = distToTarget - (hasNamedMain ? 45 : 0) - (edge.len >= 6 ? 12 : 0);
                        if (score < bestGateScore) {
                            bestGateScore = score;
                            bestGateSpawn = {
                                fromId: fromNode.id,
                                toId: toNode.id,
                                edge,
                                edgeDist: Math.max(0, edge.len - 10.0)
                            };
                        }
                    }
                }
            } else if (PUBLIC_GATE_ROADS.has(edge.highway) && canReachMainNetwork(toNode.id, 10)) {
                const d = Math.hypot(fromNode.x - targetX, fromNode.z - targetZ);
                if (d < bestPublicDist) {
                    bestPublicDist = d;
                    bestPublicSpawn = {
                        fromId: fromNode.id,
                        toId: toNode.id,
                        edge,
                        edgeDist: 0
                    };
                }
            }
        }
    });

    if (bestCustomAddressSpawn) {
        initialSpawn = bestCustomAddressSpawn;
        resetCar();
    } else if (bestGateSpawn) {
        initialSpawn = bestGateSpawn;
        resetCar();
    } else if (bestPublicSpawn) {
        initialSpawn = bestPublicSpawn;
        resetCar();
    } else {
        let bestNode = null, bestDist = Infinity;
        roadGraph.forEach(node => {
            if (node.neighbors.length > 0) {
                const d = Math.hypot(node.x - targetX, node.z - targetZ);
                if (d < bestDist && canReachMainNetwork(node.id, 10)) { bestDist = d; bestNode = node; }
            }
        });
        if (!bestNode) roadGraph.forEach(node => {
            if (node.neighbors.length > 0) {
                const d = Math.hypot(node.x - targetX, node.z - targetZ);
                if (d < bestDist) { bestDist = d; bestNode = node; }
            }
        });
        if (bestNode) {
            const exitEdge = pickBestExitEdge(bestNode);
            initialSpawn = { fromId: bestNode.id, toId: exitEdge.to, edge: exitEdge, edgeDist: 0 };
            resetCar();
        }
    }

    // 14 kedi: ilk 3'ü başlangıca 18-55 m yol kenarlarına, kalan 11'i 60-320 m arası roadGraph düğümlerine (>=20 m aralıklı)
    (function spawnRandomCats() {
        const originX = (typeof car !== 'undefined' && car) ? car.position.x : 0;
        const originZ = (typeof car !== 'undefined' && car) ? car.position.z : 0;
        const placedCats = [];

        const shuffleArr = (arr) => {
            for (let i = arr.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            return arr;
        };

        const spawnCatAt = (cx, cz, idx) => {
            const yaw = Math.random() * Math.PI * 2;
            if (idx % 3 === 1) placeTrashBinWithCat(cx, cz, yaw, idx);
            else placeSittingCat(cx, 0.04, cz, yaw, idx);
            placedCats.push({ x: cx, z: cz });
        };

        // İlk 3 kedi: 18 m - 55 m mesafedeki rastgele yol kenarları (kaldırım hizası)
        const nearSegPool = shuffleArr(drivableSegments.filter(seg => {
            if (seg.isBridge || seg.highway === 'motorway' || seg.highway === 'motorway_link') return false;
            const d = Math.hypot((seg.x1 + seg.x2) * 0.5 - originX, (seg.z1 + seg.z2) * 0.5 - originZ);
            return d >= 18 && d <= 55;
        }));
        for (let i = 0; i < nearSegPool.length && placedCats.length < 3; i++) {
            const seg = nearSegPool[i];
            const t = 0.2 + Math.random() * 0.6;
            const px = seg.x1 + (seg.x2 - seg.x1) * t;
            const pz = seg.z1 + (seg.z2 - seg.z1) * t;
            const side = Math.random() < 0.5 ? 1 : -1;
            const cx = px - Math.cos(seg.heading) * side * (seg.halfW + 1.35);
            const cz = pz + Math.sin(seg.heading) * side * (seg.halfW + 1.35);
            if (!isOnAnyRoad(cx, cz, 0.4) && !isInsideAnyBuilding(cx, cz, 0.9) &&
                placedCats.every(p => Math.hypot(p.x - cx, p.z - cz) >= 12)) {
                spawnCatAt(cx, cz, placedCats.length);
            }
        }

        // Kalan 11 kedi (toplam 14): roadGraph düğümlerinden 60 m - 320 m mesafede, birbirine >= 20 m uzaklıkta
        const nodePool = shuffleArr([...roadGraph.values()].filter(nd => {
            if (!nd.neighbors || nd.neighbors.length === 0) return false;
            if (nd.neighbors.every(e => e.highway === 'motorway' || e.highway === 'motorway_link')) return false;
            const d = Math.hypot(nd.x - originX, nd.z - originZ);
            return d >= 60 && d <= 320;
        }));

        // Eğer ilk 3'te eksik kaldıysa 18-55 m arası roadGraph düğümleriyle tamamla
        if (placedCats.length < 3) {
            const nearNodes = shuffleArr([...roadGraph.values()].filter(nd => {
                if (!nd.neighbors || nd.neighbors.length === 0) return false;
                const d = Math.hypot(nd.x - originX, nd.z - originZ);
                return d >= 18 && d <= 55;
            }));
            for (let i = 0; i < nearNodes.length && placedCats.length < 3; i++) {
                const nd = nearNodes[i];
                const e = nd.neighbors[0];
                const tn = roadGraph.get(e.to);
                const h = tn ? Math.atan2(tn.x - nd.x, tn.z - nd.z) : 0;
                const curb = getStrictCurbPos(nd.x, nd.z, h, (e.width || 7) * 0.5, 1.35);
                if (!isOnAnyRoad(curb.x, curb.z, 0.4) && !isInsideAnyBuilding(curb.x, curb.z, 0.9) &&
                    placedCats.every(p => Math.hypot(p.x - curb.x, p.z - curb.z) >= 12)) {
                    spawnCatAt(curb.x, curb.z, placedCats.length);
                }
            }
        }

        for (let i = 0; i < nodePool.length && placedCats.length < 14; i++) {
            const nd = nodePool[i];
            const e = nd.neighbors[Math.floor(Math.random() * nd.neighbors.length)];
            const tn = roadGraph.get(e.to);
            const h = tn ? Math.atan2(tn.x - nd.x, tn.z - nd.z) : 0;
            const halfW = (e.width || 7) * 0.5;
            const side = Math.random() < 0.5 ? 1 : -1;
            let cx = nd.x - Math.cos(h) * side * (halfW + 1.35);
            let cz = nd.z + Math.sin(h) * side * (halfW + 1.35);
            if (isOnAnyRoad(cx, cz, 0.4) || isInsideAnyBuilding(cx, cz, 0.9)) {
                const curb = getStrictCurbPos(nd.x, nd.z, h, halfW, 1.35);
                cx = curb.x; cz = curb.z;
            }
            if (!isOnAnyRoad(cx, cz, 0.4) && !isInsideAnyBuilding(cx, cz, 0.9) &&
                placedCats.every(p => Math.hypot(p.x - cx, p.z - cz) >= 20)) {
                spawnCatAt(cx, cz, placedCats.length);
            }
        }
    })();

    loadSavedCustomData();
    if (window.HumanNPCs) window.HumanNPCs.spawnOnMap(scene, roadGraph);
    if (window.Cyclists && (!window.SIM_CONFIG || window.SIM_CONFIG.enableFreeTraffic !== false)) {
        window.Cyclists.spawnOnMap(scene, roadGraph);
    }
    if (typeof window.populateNavStreets === 'function') window.populateNavStreets();
}

async function safeParseJsonResponse(res) {
    if (!res || !res.ok) return null;
    const text = await res.text();
    const trimmed = String(text || '').trim();
    if (!trimmed || !(trimmed.startsWith('{') || trimmed.startsWith('['))) return null;
    try {
        return JSON.parse(trimmed);
    } catch (e) {
        return null;
    }
}

async function fetchOSMData() {
    const regionId = (typeof getActiveRegionId === 'function') ? getActiveRegionId() : null;
    let activeRegionKey = null;
    let activeRadius = 1.0;
    try {
        activeRegionKey = sessionStorage.getItem('hamburgSim_activeRegionKey');
        const rSaved = Number(sessionStorage.getItem('hamburgSim_activeRadius'));
        if (Number.isFinite(rSaved) && rSaved > 0) activeRadius = rSaved;
    } catch (e) {}
    try {
        let res = activeRegionKey
            ? await fetch(`./data/regions/${activeRegionKey}.json`, { cache: 'no-store' })
            : (regionId ? await fetch(`./regions/${regionId}_osm.json`, { cache: 'no-store' }) : null);
        if (!activeRegionKey && (!res || !res.ok)) res = await fetch('./hamburg_osm.json', { cache: 'no-store' });
        const data = await safeParseJsonResponse(res);
        if (data) {
            if (activeRegionKey) {
                window.__activeRegionPayload = data;
            } else {
                window.__activeRegionPayload = null;
            }
            window.preferredSpawnCoords = null;
            let customAddrInfo = null;
            try {
                const rawCustom = sessionStorage.getItem('hamburg_sim_custom_address');
                if (rawCustom) customAddrInfo = JSON.parse(rawCustom);
            } catch (e) {}

            if (data.center && data.center.lat && data.center.lon) {
                centerLat = data.center.lat; centerLon = data.center.lon;
                const latEl = document.getElementById('coord-lat');
                const lonEl = document.getElementById('coord-lon');
                if (latEl) latEl.value = centerLat.toFixed(6);
                if (lonEl) lonEl.value = centerLon.toFixed(6);
                const presetEl = document.getElementById('region-preset');
                const prevPresetVal = presetEl ? presetEl.value : '';
                syncRegionPresetDropdown(centerLat, centerLon, data.center.radiusKm);
                if (customAddrInfo && Number.isFinite(customAddrInfo.lat) && Number.isFinite(customAddrInfo.lon)) {
                    const cOff = latLonToXZ(customAddrInfo.lat, customAddrInfo.lon);
                    if (Math.hypot(cOff.x, cOff.z) < 250) {
                        window.preferredSpawnCoords = {
                            lat: customAddrInfo.lat,
                            lon: customAddrInfo.lon,
                            isCustomAddress: true,
                            label: customAddrInfo.label || ''
                        };
                        const addrEl = document.getElementById('addressInput');
                        if (addrEl && customAddrInfo.label) addrEl.value = customAddrInfo.label;
                        const rowEl = document.getElementById('addressInputRow');
                        if (rowEl) rowEl.style.display = 'flex';
                        if (presetEl) presetEl.value = 'custom_address';
                    }
                }
                const curPresetVal = presetEl ? presetEl.value : '';
                const candidateVal = (curPresetVal && curPresetVal !== 'custom_address' && curPresetVal !== 'custom') ? curPresetVal : prevPresetVal;
                if (!window.preferredSpawnCoords && candidateVal && candidateVal !== 'custom_address' && candidateVal !== 'custom' && candidateVal.includes(',')) {
                    const [pLat, pLon] = candidateVal.split(',').map(s => Number(s.trim()));
                    if (Number.isFinite(pLat) && Number.isFinite(pLon)) {
                        const off = latLonToXZ(pLat, pLon);
                        if (Math.hypot(off.x, off.z) < 400) {
                            window.preferredSpawnCoords = { lat: pLat, lon: pLon };
                        }
                    }
                }
            }
            let elems = Array.isArray(data) ? data : (data.elements || []);
            let pendingDestCoords = null;
            try {
                const rawCorridor = sessionStorage.getItem('hamburgSim_pendingNavCorridor');
                if (rawCorridor) pendingDestCoords = JSON.parse(rawCorridor);
            } catch (e) {}
            if (activeRegionKey && pendingDestCoords && Number.isFinite(pendingDestCoords.lat) && Number.isFinite(pendingDestCoords.lon) && typeof filterOsmElementsByCorridor === 'function') {
                elems = filterOsmElementsByCorridor(elems, centerLat, centerLon, pendingDestCoords.lat, pendingDestCoords.lon, 0.28);
            } else if (activeRegionKey && activeRadius <= 2.05 && typeof filterOsmElementsByRadius === 'function') {
                elems = filterOsmElementsByRadius(elems, centerLat, centerLon, activeRadius);
            }
            if (elems.length > 0) {
                renderMap(elems);
                if (window.preferredSpawnCoords && window.preferredSpawnCoords.isCustomAddress && window.preferredSpawnCoords.label) {
                    setReadyInfo(`📍 ${window.preferredSpawnCoords.label}`);
                    if (typeof window.showStartLocationToast === 'function') window.showStartLocationToast(window.preferredSpawnCoords.label);
                } else {
                    setReadyInfo(activeRegionKey ? `Bölge: ${activeRegionKey}` : (regionId ? `Bölge: ${regionId}` : "Lokal: hamburg_osm.json"));
                    if (typeof window.showStartLocationToast === 'function') window.showStartLocationToast();
                }
                return;
            }
        }
    } catch (e) { console.error(e); }
    document.getElementById('info-text').innerText = "Harita verisi bulunamadı!";
}

async function fetchHamburgSigns() {
    const loadGen = window.__activeMapLoadGen;
    const regionId = (typeof getActiveRegionId === 'function') ? getActiveRegionId() : null;
    const official350Coords = [];
    const official215Coords = [];
    try {
        let data = null;
        if (window.__activeRegionPayload && Array.isArray(window.__activeRegionPayload.signs)) {
            data = { features: window.__activeRegionPayload.signs };
        } else {
            let res = regionId ? await fetch(`./regions/${regionId}_signs.json`, { cache: 'no-store' }) : null;
            if (!res || !res.ok) res = await fetch('./hamburg_signs.json', { cache: 'no-store' });
            if (loadGen !== window.__activeMapLoadGen) return;
            data = await safeParseJsonResponse(res);
        }
        if (loadGen !== window.__activeMapLoadGen) return;
        if (data) {
            let count = 0;
            const poleUsedCount = new Map(), seenSignOnPole = new Set(), poleMatrices = [];
            const placedNoEntryCoords = [];
            const busModes = ['hazard', 'departing', 'normal'];

            const placedOfficialSigns = [];
            const isConflictingSignPair = (a, b) => {
                const prioSet = new Set(['priority', 'priority_once']);
                const yieldSet = new Set(['give_way', 'stop', 'rvl']);
                if (a === 'no_entry' && (prioSet.has(b) || yieldSet.has(b))) return true;
                if (b === 'no_entry' && (prioSet.has(a) || yieldSet.has(a))) return true;
                if (prioSet.has(a) && yieldSet.has(b)) return true;
                if (prioSet.has(b) && yieldSet.has(a)) return true;
                return false;
            };

            (data.features || []).forEach(feat => {
                if (!feat.geometry || feat.geometry.type !== 'Point') return;
                const p = feat.properties || {};
                const nr = String(p.vz_nr || '').trim();
                const varText = String(p.variabler_text || '').trim();
                const combined = `${nr} ${varText} ${String(p.vz || '')}`.toLowerCase();
                const [lon, lat] = feat.geometry.coordinates;
                const rawPos = latLonToXZ(lat, lon);

                if (nr.startsWith('224')) {
                    const r = findNearestRoadInfo(rawPos.x, rawPos.z);
                    if (r) createBusStopAt(r.x, r.z, r.angle, r.width / 2, busStops.length % 2 === 0, busModes[Math.floor(busStops.length / 2) % 3], r.y || 0);
                    return;
                }

                let signType = null, signVal = '';
                const explicitSignType = String(p.sign_type || '').trim();
                if ([
                    'mandatory_left', 'mandatory_right', 'mandatory_straight',
                    'mandatory_straight_left', 'mandatory_straight_right', 'mandatory_left_right',
                    'zebra_crossing', 'roundabout'
                ].includes(explicitSignType)) {
                    signType = explicitSignType;
                }
                else if (nr.startsWith('209-10') || nr.startsWith('211-10')) signType = 'mandatory_left';
                else if (nr.startsWith('209-20') || nr.startsWith('211-20')) signType = 'mandatory_right';
                else if (nr.startsWith('209-30')) signType = 'mandatory_straight';
                else if (nr.startsWith('214-10') || nr.startsWith('214-11')) signType = 'mandatory_straight_left';
                else if (nr.startsWith('214-20') || nr.startsWith('214-21')) signType = 'mandatory_straight_right';
                else if (nr.startsWith('214-30')) signType = 'mandatory_left_right';
                else if (nr === '209' || nr === '211') signType = 'mandatory_right';
                else if (nr === '214') signType = 'mandatory_straight_right';
                else if (nr.startsWith('215')) signType = 'roundabout';
                else if (nr === '350' || nr.startsWith('350-10') || nr.startsWith('350-20')) signType = 'zebra_crossing';
                else if (nr.startsWith('206')) signType = 'stop';
                else if (nr.startsWith('205')) signType = 'give_way';
                else if (nr.startsWith('267')) signType = 'no_entry';
                else if (nr.startsWith('306')) signType = 'priority';
                else if (nr.startsWith('301')) signType = 'priority_once';
                else if (nr.startsWith('102')) signType = 'rvl';
                else if (nr.startsWith('220-20')) signType = 'einbahn_right';
                else if (nr.startsWith('220')) signType = 'einbahn_left';
                else if (nr.startsWith('123')) signType = 'baustelle';
                else if (nr.startsWith('330.2')) signType = 'autobahn_end';
                else if (nr.startsWith('330')) signType = 'autobahn';
                else if (nr.startsWith('331.2')) signType = 'kraftfahrstrasse_end';
                else if (nr.startsWith('331')) signType = 'kraftfahrstrasse';
                else if (nr.startsWith('332') || nr.startsWith('333')) signType = 'ausfahrt';
                else if (nr.startsWith('450')) {
                    if (nr.includes('50') || combined.includes('100')) signType = 'ausfahrt_100';
                    else if (nr.includes('51') || combined.includes('200')) signType = 'ausfahrt_200';
                    else signType = 'ausfahrt_300';
                }
                else if (nr.startsWith('282')) signType = 'speed_end';
                else if (nr.startsWith('274.1')) { signType = 'zone'; signVal = varText.includes('20') ? '20' : '30'; }
                else if (nr.startsWith('274') && !nr.startsWith('274.2')) {
                    const m = nr.match(/274-(\d+)/) || varText.match(/(\d+)/);
                    signVal = m ? m[1] : '30';
                    const nk = signVal === '30' ? detectSensitiveKindNear(rawPos.x, rawPos.z) : null;
                    if (combined.includes('kindergarten') || combined.includes('kita') || nk === 'kita') signType = 'speed30_kita';
                    else if (combined.includes('schule') || combined.includes('school') || nk === 'schule') signType = 'speed30_schule';
                    else if (combined.includes('krankenhaus') || combined.includes('hospital') || combined.includes('klinik') || nk === 'krankenhaus') signType = 'speed30_krankenhaus';
                    else if (combined.includes('lärm') || combined.includes('22-6') || combined.includes('22 - 6')) signType = 'speed30_laerm';
                    else signType = 'speed';
                }
                if (!signType) return;

                if (signType === 'zebra_crossing') {
                    official350Coords.push({ x: rawPos.x, z: rawPos.z });
                    registerZebraCrossingAt(rawPos.x, rawPos.z);
                }
                if (signType === 'roundabout') {
                    official215Coords.push({ x: rawPos.x, z: rawPos.z });
                    if (typeof roadGraph !== 'undefined') {
                        roadGraph.forEach(nd => {
                            if (Math.hypot(nd.x - rawPos.x, nd.z - rawPos.z) <= 18.0 && !nd.isRoundabout) {
                                nd.isRoundabout = true;
                                window.roundaboutNodes.push(nd);
                            }
                        });
                    }
                }

                const preferElevatedHw = [
                    'kraftfahrstrasse', 'kraftfahrstrasse_end',
                    'autobahn', 'autobahn_end',
                    'ausfahrt', 'ausfahrt_300', 'ausfahrt_200', 'ausfahrt_100',
                    'richt_130'
                ].includes(signType);
                const nearestR = findNearestRoadInfo(rawPos.x, rawPos.z, '', preferElevatedHw);
                const roadY = nearestR && Number.isFinite(nearestR.y) ? nearestR.y : 0;
                const pos = { x: rawPos.x, z: rawPos.z };
                if (nearestR) {
                    const cycleExtra = nearestR.width >= 6.8 ? 2.1 : 0;
                    const minOutDist = (nearestR.width * 0.5) + cycleExtra + 0.7;
                    if (isOnAnyRoad(pos.x, pos.z, 0.45) || (nearestR.dist < minOutDist && nearestR.dist < 16) || (nearestR.dist > (nearestR.width * 0.5) + 2.8 && nearestR.dist < 16)) {
                        let dxR = pos.x - nearestR.x;
                        let dzR = pos.z - nearestR.z;
                        let dR = Math.hypot(dxR, dzR);
                        if (dR < 0.25) {
                            dxR = -Math.cos(nearestR.angle);
                            dzR = Math.sin(nearestR.angle);
                            dR = 1;
                        }
                        const candX = nearestR.x + (dxR / dR) * minOutDist;
                        const candZ = nearestR.z + (dzR / dR) * minOutDist;
                        if (!isOnAnyRoad(candX, candZ, 0.5) && !isInsideAnyBuilding(candX, candZ, 0.4)) {
                            pos.x = candX;
                            pos.z = candZ;
                        }
                    }
                } else if (isOnAnyRoad(pos.x, pos.z, 0.35)) {
                    const fallbackPos = getStrictCurbPos(rawPos.x, rawPos.z, 0, 3.5, 1.4);
                    pos.x = fallbackPos.x;
                    pos.z = fallbackPos.z;
                }
                if (isOnAnyRoad(pos.x, pos.z, 0.35)) return;
                const rawAz = p.azimut !== undefined && p.azimut !== null ? Number(p.azimut) : Number(p.style_azimut);
                const azimut = isNaN(rawAz) ? null : rawAz;
                let overrideRotY = null;
                if (isEinbahnType(signType)) {
                    const align = computeEinbahnAlignment(pos.x, pos.z);
                    if (align) { signType = align.signType; overrideRotY = align.rotY; }
                } else if (signType === 'no_entry') {
                    const roadRotY = computeSignRoadAlignment(pos.x, pos.z, p, signType);
                    if (roadRotY === null) return;
                    overrideRotY = roadRotY;
                } else if (azimut === null || signType === 'priority' || signType === 'priority_once' || p['traffic_sign:direction'] || p.direction) {
                    const roadRotY = computeSignRoadAlignment(pos.x, pos.z, p, signType);
                    if (roadRotY !== null) overrideRotY = roadRotY;
                }
                const finalRotY = overrideRotY !== null ? overrideRotY : (azimut !== null ? -(azimut * Math.PI / 180) : 0);
                const hasSameDirConflict = placedOfficialSigns.some(ps =>
                    Math.hypot(ps.x - pos.x, ps.z - pos.z) < 5.0 &&
                    Math.cos(ps.rotY - finalRotY) > 0.7 &&
                    isConflictingSignPair(ps.type, signType)
                );
                if (hasSameDirConflict) return;
                placedOfficialSigns.push({ x: pos.x, z: pos.z, type: signType, rotY: finalRotY });
                if (signType === 'no_entry') {
                    if (placedNoEntryCoords.some(ne => Math.hypot(ne.x - pos.x, ne.z - pos.z) < 12)) return;
                    placedNoEntryCoords.push({ x: pos.x, z: pos.z });
                }
                if ([
                    'stop', 'give_way', 'priority', 'priority_once', 'rvl', 'baustelle',
                    'autobahn', 'autobahn_end', 'kraftfahrstrasse', 'kraftfahrstrasse_end',
                    'ausfahrt', 'ausfahrt_300', 'ausfahrt_200', 'ausfahrt_100',
                    'richt_130', 'speed_end', 'speed30_kita', 'speed30_schule', 'speed30_krankenhaus', 'speed30_laerm'
                ].includes(signType)) {
                    hamburgPrioritySigns.push({ x: pos.x, z: pos.z, type: signType, nr, azimut });
                }

                const poleId = p.aufstell_id || `${Math.round(pos.x)}_${Math.round(pos.z)}`;
                const dedupKey = `${poleId}_${signType}_${signVal}`;
                if (seenSignOnPole.has(dedupKey)) return;
                seenSignOnPole.add(dedupKey);
                if (signType.startsWith('mandatory_')) {
                    window.mandatorySigns.push({
                        x: pos.x,
                        z: pos.z,
                        type: signType,
                        azimut,
                        heading: azimut !== null ? (azimut * Math.PI / 180) : null
                    });
                }
                const safePos = resolveOffRoadPosition(pos.x, pos.z, 1.1);
                if (!safePos) return;

                const stackIdx = poleUsedCount.get(poleId) || 0;
                poleUsedCount.set(poleId, stackIdx + 1);

                if (stackIdx === 0) {
                    poleMatrices.push({ x: safePos.x, y: roadY + 1.225, z: safePos.z });
                    officialSignCoords.push({ x: safePos.x, z: safePos.z });
                }
                const plate = createOrientedSignPlate(signType, signVal, azimut, overrideRotY);
                plate.position.set(safePos.x, roadY + 3.18 + stackIdx * 1.62, safePos.z);
                getMapSceneGroup().add(plate);

                if (stackIdx === 0 && (signType === 'zone' || isEinbahnType(signType)) && count % 12 === 2) {
                    placeSittingCat(safePos.x, roadY + (isEinbahnType(signType) ? 3.72 : 3.96), safePos.z, azimut !== null ? -(azimut * Math.PI / 180) : 0, count);
                }
                count++;
            });

            if (poleMatrices.length > 0) {
                const poleInst = new THREE.InstancedMesh(signPoleGeo, signPoleMat, poleMatrices.length);
                const dummy = new THREE.Object3D();
                poleMatrices.forEach((pm, i) => { dummy.position.set(pm.x, pm.y, pm.z); dummy.updateMatrix(); poleInst.setMatrixAt(i, dummy.matrix); });
                getMapSceneGroup().add(poleInst);
            }
            if (count > 0) showWarning((window.I18N && typeof window.I18N.t === 'function')
                ? window.I18N.t('hud.signsLoaded', { count })
                : `✅ ${count} resmi Hamburg tabelası yüklendi`);
            console.log('[SIGNS]', { count, attachedToScene: !!(getMapSceneGroup() && getMapSceneGroup().parent === scene) });
        }
    } catch (err) { console.error(err); }

    rebuildZebraCrossingsMesh();

    if (typeof roadGraph !== 'undefined' && typeof addSign3DToScene === 'function') {
        const auto215Placed = [];
        roadGraph.forEach(node => {
            if (!node.isRoundabout || !node.incoming) return;
            for (let i = 0; i < node.incoming.length; i++) {
                const inc = node.incoming[i];
                const edge = inc.edge;
                if (!edge || edge.isRoundabout || edge.highway === 'service') continue;
                const fn = roadGraph.get(inc.from);
                if (!fn) continue;

                const inH = Math.atan2(node.x - fn.x, node.z - fn.z);
                const nearOfficial = official215Coords.some(p => Math.hypot(p.x - node.x, p.z - node.z) <= 18.0);
                const nearAuto = auto215Placed.some(p => Math.hypot(p.x - node.x, p.z - node.z) <= 14.0);
                if (nearOfficial || nearAuto) continue;

                const curb = getStrictCurbPos(node.x, node.z, inH, (edge.width || 7.0) * 0.5, 1.35);
                const rbY = Number.isFinite(edge.y2) ? edge.y2 : (Number.isFinite(edge.yOffset) ? edge.yOffset : 0);
                const mesh = addSign3DToScene(curb.x, curb.z, 'roundabout', '', null, inH + Math.PI, rbY);
                roundaboutSignMeshes.push(mesh);
                officialSignCoords.push({ x: curb.x, z: curb.z });
                auto215Placed.push({ x: node.x, z: node.z });
            }
        });
    }

    await fetchHamburgLights();
    await fetchHamburgTrees();
    await fetchHamburgPois();
}

function registerZebraCrossingAt(rawX, rawZ) {
    const r = findNearestRoadInfo(rawX, rawZ);
    if (!r) return false;
    if (window.zebraCrossings.some(zc => Math.hypot(zc.x - r.x, zc.z - r.z) < 15)) return false;

    const roadW = Math.max(4.5, r.width || 7.0);
    const dirX = Math.sin(r.angle);
    const dirZ = Math.cos(r.angle);
    window.zebraCrossings.push({
        x: r.x,
        z: r.z,
        dirX,
        dirZ,
        width: roadW,
        angle: r.angle,
        y: r.y || 0.1
    });

    if (typeof zebraLocations !== 'undefined' && !zebraLocations.some(z => Math.hypot(z.x - r.x, z.z - r.z) < 15)) {
        zebraLocations.push({ x: r.x, z: r.z });
    }
    if (typeof spawnPedestrianForZebra === 'function' && (!window.SIM_CONFIG || window.SIM_CONFIG.enableFreeTraffic !== false)) {
        spawnPedestrianForZebra(r.x, r.z, r.angle, roadW, window.zebraCrossings.length - 1);
    }
    return true;
}

function rebuildZebraCrossingsMesh() {
    if (zebraCrossingsMesh) {
        scene.remove(zebraCrossingsMesh);
        if (zebraCrossingsMesh.geometry) zebraCrossingsMesh.geometry.dispose();
        if (zebraCrossingsMesh.material) zebraCrossingsMesh.material.dispose();
        zebraCrossingsMesh = null;
    }
    if (!window.zebraCrossings.length) return;

    const geos = [];
    for (let k = 0; k < window.zebraCrossings.length; k++) {
        const zc = window.zebraCrossings[k];
        const span = Math.max(4.5, zc.width - 0.5);
        const step = 1.0;
        const count = Math.max(4, Math.floor(span / step));
        const startOff = -((count - 1) * step) * 0.5;
        const rightX = -zc.dirZ;
        const rightZ = zc.dirX;
        const yPos = (zc.y !== undefined ? zc.y : RENDER_LAYERS.ASPHALT) + (RENDER_LAYERS.MARKINGS - RENDER_LAYERS.ASPHALT);

        for (let i = 0; i < count; i++) {
            const off = startOff + i * step;
            const sg = new THREE.PlaneGeometry(0.5, 3.0);
            sg.rotateX(-Math.PI / 2);
            sg.rotateY(zc.angle);
            sg.translate(zc.x + rightX * off, yPos, zc.z + rightZ * off);
            geos.push(sg);
        }
    }

    const merged = mergeBufferGeometries(geos);
    if (merged) {
        const mat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.94,
            depthWrite: false
        });
        zebraCrossingsMesh = new THREE.Mesh(merged, mat);
        zebraCrossingsMesh.renderOrder = 3;
        getMapSceneGroup().add(zebraCrossingsMesh);
    }
}

async function fetchHamburgLights() {
    const regionId = (typeof getActiveRegionId === 'function') ? getActiveRegionId() : null;
    try {
        let data = null;
        if (window.__activeRegionPayload && Array.isArray(window.__activeRegionPayload.lights)) {
            data = { features: window.__activeRegionPayload.lights };
        } else {
            let res = regionId ? await fetch(`./regions/${regionId}_lights.json`, { cache: 'no-store' }) : null;
            if (!res || !res.ok) res = await fetch('./hamburg_lights.json', { cache: 'no-store' });
            data = await safeParseJsonResponse(res);
        }
        if (!data) return;
        let added = 0;

        (data.features || []).forEach((feat, idx) => {
            const geom = feat && feat.geometry;
            if (!geom || !geom.coordinates) return;
            let pt = null;
            if (geom.type === 'Point' && geom.coordinates.length >= 2) pt = geom.coordinates;
            else if (geom.type === 'MultiPoint' && geom.coordinates.length > 0 && geom.coordinates[0].length >= 2) pt = geom.coordinates[0];
            if (!pt) return;

            const [lon, lat] = pt;
            const pos = latLonToXZ(lat, lon);
            if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return;

            if (typeof trafficLights !== 'undefined' && trafficLights.some(tl => tl.x !== undefined && tl.z !== undefined && Math.hypot(tl.x - pos.x, tl.z - pos.z) < 18)) {
                return;
            }

            const rInfo = findNearestRoadInfo(pos.x, pos.z);
            const curbRaw = getStrictCurbPos(pos.x, pos.z, rInfo ? rInfo.angle : 0, rInfo ? rInfo.width * 0.5 : 3.5, 1.4);
            const curb = resolveOffRoadPosition(curbRaw.x, curbRaw.z, 1.0);
            if (!curb) return;
            const isEW = rInfo ? (Math.abs(Math.sin(rInfo.angle)) > Math.abs(Math.cos(rInfo.angle))) : (idx % 2 === 1);
            const phaseGroup = isEW ? 'EW' : 'NS';
            const phaseOffset = isEW ? 8 : 0;

            let bestNode = null, bestD = 16, lightY = (rInfo && Number.isFinite(rInfo.y)) ? rInfo.y : 0;
            if (typeof roadGraph !== 'undefined') {
                roadGraph.forEach(nd => {
                    if (!nd.neighbors || nd.neighbors.length < 2) return;
                    const d = Math.hypot(nd.x - pos.x, nd.z - pos.z);
                    if (d < bestD) { bestD = d; bestNode = nd; }
                });
                if (bestNode && bestNode.neighbors[0] && Number.isFinite(bestNode.neighbors[0].y1) && bestNode.neighbors[0].y1 > lightY) {
                    lightY = bestNode.neighbors[0].y1;
                }
            }

            createTrafficLight(curb.x, curb.z, {
                heading: rInfo ? rInfo.angle : 0,
                phaseOffset,
                phaseGroup,
                arrows: [],
                grunpfeil: false,
                pedestrian: true,
                bike: false,
                blinking: 'off',
                baseY: lightY
            });

            if (bestNode && typeof nodeSigns !== 'undefined' && !nodeSigns.has(String(bestNode.id))) {
                nodeSigns.set(String(bestNode.id), 'signal');
            }
            added++;
        });
        if (added > 0) console.log(`🚦 ${added} resmi Hamburg trafik ışığı eklendi`);
    } catch (err) { console.error(err); }
}

async function fetchHamburgTrees() {
    const regionId = (typeof getActiveRegionId === 'function') ? getActiveRegionId() : null;
    try {
        let res = regionId ? await fetch(`./regions/${regionId}_trees.json`, { cache: 'no-store' }) : null;
        if (!res || !res.ok) res = await fetch('./hamburg_trees.json', { cache: 'no-store' });
        const data = await safeParseJsonResponse(res);
        if (!data) return;
        const validTrees = [];

        const junctionNodes = [];
        if (typeof roadGraph !== 'undefined' && roadGraph.size > 0) {
            roadGraph.forEach(nd => {
                const connectedIds = new Set();
                if (nd.neighbors) nd.neighbors.forEach(e => connectedIds.add(e.to));
                if (nd.incoming) nd.incoming.forEach(inc => connectedIds.add(inc.from));
                if (connectedIds.size >= 3) {
                    junctionNodes.push({ x: nd.x, z: nd.z });
                }
            });
        }

        const allSignPoints = [];
        for (let i = 0; i < officialSignCoords.length; i++) allSignPoints.push(officialSignCoords[i]);
        if (typeof hamburgPrioritySigns !== 'undefined') {
            for (let i = 0; i < hamburgPrioritySigns.length; i++) {
                allSignPoints.push({ x: hamburgPrioritySigns[i].x, z: hamburgPrioritySigns[i].z });
            }
        }
        if (Array.isArray(window.mandatorySigns)) {
            for (let i = 0; i < window.mandatorySigns.length; i++) {
                allSignPoints.push({ x: window.mandatorySigns[i].x, z: window.mandatorySigns[i].z });
            }
        }

        (data.features || []).forEach(feat => {
            const geom = feat && feat.geometry;
            if (!geom || !geom.coordinates) return;
            let pt = null;
            if (geom.type === 'Point' && geom.coordinates.length >= 2) pt = geom.coordinates;
            else if (geom.type === 'MultiPoint' && geom.coordinates.length > 0 && geom.coordinates[0].length >= 2) pt = geom.coordinates[0];
            if (!pt) return;

            const [lon, lat] = pt;
            const pos = latLonToXZ(lat, lon);
            if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return;

            const rInfo = findNearestRoadInfo(pos.x, pos.z);
            if (rInfo && rInfo.dist < 4.0) return;
            if (isNearElevatedBridgeOrRamp(pos.x, pos.z, 2.5) || isInsideAnyBuilding(pos.x, pos.z, 0.3)) return;
            const safeTree = resolveOffRoadPosition(pos.x, pos.z, 1.0);
            if (!safeTree || isInsideAnyBuilding(safeTree.x, safeTree.z, 0.3)) return;
            pos.x = safeTree.x;
            pos.z = safeTree.z;

            if (junctionNodes.some(jn => Math.hypot(jn.x - pos.x, jn.z - pos.z) < 12.0)) return;
            if (typeof trafficLights !== 'undefined' && trafficLights.some(tl => tl && tl.x !== undefined && Math.hypot(tl.x - pos.x, tl.z - pos.z) < 5.0)) return;
            if (allSignPoints.some(sp => Math.hypot(sp.x - pos.x, sp.z - pos.z) < 5.0)) return;

            const p = feat.properties || {};
            const kd = Number(p.kronendurchmesser);
            let s = 0.9;
            if (Number.isFinite(kd) && kd > 0) {
                s = Math.max(0.65, Math.min(1.15, 0.58 + (kd / 16) * 0.55));
            }
            validTrees.push({ x: pos.x, z: pos.z, s });
        });

        if (validTrees.length === 0) return;

        clearTreeMeshes(proceduralTreeMeshes);
        clearTreeMeshes(officialTreeMeshes);

        const trunkInst = new THREE.InstancedMesh(
            new THREE.CylinderGeometry(0.18, 0.24, 4.5, 6),
            new THREE.MeshLambertMaterial({ color: 0x5c3a21 }),
            validTrees.length
        );
        const crownInst = new THREE.InstancedMesh(
            new THREE.DodecahedronGeometry(1.2, 0),
            new THREE.MeshLambertMaterial({ color: 0x3b7d3b }),
            validTrees.length
        );
        const dummy = new THREE.Object3D();
        validTrees.forEach((tp, i) => {
            dummy.position.set(tp.x, 2.25, tp.z);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            trunkInst.setMatrixAt(i, dummy.matrix);

            dummy.position.set(tp.x, 5.2, tp.z);
            dummy.scale.setScalar(tp.s);
            dummy.updateMatrix();
            crownInst.setMatrixAt(i, dummy.matrix);
        });
        trunkInst.instanceMatrix.needsUpdate = true;
        crownInst.instanceMatrix.needsUpdate = true;
        getMapSceneGroup().add(trunkInst, crownInst);
        officialTreeMeshes.push(trunkInst, crownInst);
        console.log(`🌳 ${validTrees.length} resmi Hamburg sokak ağacı yüklendi`);
    } catch (err) { console.error(err); }
}

window.hamburgPoiObjects = window.hamburgPoiObjects || [];
const _poiBrandTexCache = new Map();
const _poiPoleMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
const _poiPylonPoleGeo = new THREE.CylinderGeometry(0.11, 0.13, 6.0, 8);
const _poiTransitPoleGeo = new THREE.CylinderGeometry(0.10, 0.12, 5.5, 8);
const _poiHvvPoleGeo = new THREE.CylinderGeometry(0.09, 0.11, 4.08, 8);
const _poiPylonBoxGeo = new THREE.BoxGeometry(2.4, 1.4, 0.22);
const _poiTransitBoxGeo = new THREE.BoxGeometry(1.5, 2.0, 0.20);
const _poiHvvSignBoxGeo = new THREE.BoxGeometry(2.8, 1.55, 0.20);
const _poiCanopyPillarGeo = new THREE.CylinderGeometry(0.14, 0.14, 4.5, 8);
const _poiCanopyRoofGeo = new THREE.BoxGeometry(10.0, 0.65, 6.0);
const _poiFuelTotemGeo = new THREE.BoxGeometry(1.4, 5.6, 0.28);

function getCachedPoiBrandTexture(cacheKey, drawFn, width = 512, height = 320) {
    if (_poiBrandTexCache.has(cacheKey)) return _poiBrandTexCache.get(cacheKey);
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    if (ctx) drawFn(ctx, width, height);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    tex.userData = { sharedResource: true };
    _poiBrandTexCache.set(cacheKey, tex);
    return tex;
}

function getPoiGroundY(x, z) {
    if (typeof getNearbySegments !== 'function') return 0;
    const segs = getNearbySegments(x, z);
    let bestD = 12, bestY = 0;
    for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const d = distToSegment(x, z, s).dist;
        if (d < bestD) {
            bestD = d;
            bestY = Math.max(0, ((s.y1 || 0) + (s.y2 || 0)) * 0.5);
        }
    }
    return bestY;
}

function createSupermarketTotemTex(brandKey) {
    return getCachedPoiBrandTexture(`market_${brandKey}`, (ctx, W, H) => {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (brandKey === 'edeka') {
            ctx.fillStyle = '#FFD500'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#004B93'; ctx.lineWidth = 18; ctx.strokeRect(9, 9, W - 18, H - 18);
            ctx.fillStyle = '#004B93'; ctx.font = '900 108px sans-serif';
            ctx.fillText('EDEKA', W * 0.5, H * 0.52);
        } else if (brandKey === 'rewe') {
            ctx.fillStyle = '#CC071E'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 118px sans-serif';
            ctx.fillText('REWE', W * 0.5, H * 0.52);
        } else if (brandKey === 'lidl') {
            ctx.fillStyle = '#0050AA'; ctx.fillRect(0, 0, W, H);
            ctx.beginPath(); ctx.arc(W * 0.5, H * 0.5, H * 0.41, 0, Math.PI * 2);
            ctx.fillStyle = '#FFF000'; ctx.fill();
            ctx.lineWidth = 14; ctx.strokeStyle = '#E60A14'; ctx.stroke();
            ctx.fillStyle = '#0050AA'; ctx.font = '900 84px sans-serif';
            ctx.fillText('LIDL', W * 0.5, H * 0.52);
        } else if (brandKey === 'aldi') {
            ctx.fillStyle = '#00205B'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#F97316'; ctx.fillRect(0, H - 54, W, 27);
            ctx.fillStyle = '#38BDF8'; ctx.fillRect(0, H - 27, W, 27);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 112px sans-serif';
            ctx.fillText('ALDI', W * 0.5, H * 0.44);
        } else if (brandKey === 'penny') {
            ctx.fillStyle = '#CD1414'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#FFED00'; ctx.lineWidth = 16; ctx.strokeRect(8, 8, W - 16, H - 16);
            ctx.fillStyle = '#FFED00'; ctx.font = '900 104px sans-serif';
            ctx.fillText('PENNY', W * 0.5, H * 0.52);
        } else if (brandKey === 'netto') {
            ctx.fillStyle = '#FFE600'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#D6001C'; ctx.lineWidth = 16; ctx.strokeRect(8, 8, W - 16, H - 16);
            ctx.fillStyle = '#D6001C'; ctx.font = '900 104px sans-serif';
            ctx.fillText('Netto', W * 0.5, H * 0.52);
        } else if (brandKey === 'decathlon') {
            ctx.fillStyle = '#0082C3'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 72px sans-serif';
            ctx.fillText('DECATHLON', W * 0.5, H * 0.52);
        } else if (brandKey === 'mediamarkt') {
            ctx.fillStyle = '#DF0000'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 70px sans-serif';
            ctx.fillText('MediaMarkt', W * 0.5, H * 0.52);
        } else if (brandKey === 'saturn') {
            ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#F37021'; ctx.lineWidth = 16; ctx.strokeRect(8, 8, W - 16, H - 16);
            ctx.fillStyle = '#F37021'; ctx.font = '900 96px sans-serif';
            ctx.fillText('SATURN', W * 0.5, H * 0.52);
        } else if (brandKey === 'ikea') {
            ctx.fillStyle = '#0051BA'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#FFDA1A'; ctx.fillRect(14, 14, W - 28, H - 28);
            ctx.fillStyle = '#0051BA'; ctx.font = '900 120px sans-serif';
            ctx.fillText('IKEA', W * 0.5, H * 0.52);
        } else if (brandKey === 'kaufland') {
            ctx.fillStyle = '#E10915'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 78px sans-serif';
            ctx.fillText('Kaufland', W * 0.5, H * 0.52);
        } else if (brandKey === 'budni') {
            ctx.fillStyle = '#0066B3'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 100px sans-serif';
            ctx.fillText('BUDNI', W * 0.5, H * 0.52);
        } else if (brandKey === 'rossmann') {
            ctx.fillStyle = '#D50C2F'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 76px sans-serif';
            ctx.fillText('ROSSMANN', W * 0.5, H * 0.52);
        } else if (brandKey === 'dm') {
            ctx.fillStyle = '#002D72'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#FFD500'; ctx.fillRect(0, H - 54, W, 27);
            ctx.fillStyle = '#E30613'; ctx.fillRect(0, H - 27, W, 27);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 132px sans-serif';
            ctx.fillText('dm', W * 0.5, H * 0.44);
        } else if (brandKey === 'markant') {
            ctx.fillStyle = '#0055A5'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#E30613'; ctx.fillRect(0, H - 36, W, 36);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 12; ctx.strokeRect(6, 6, W - 12, H - 12);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 84px sans-serif';
            ctx.fillText('MARKANT', W * 0.5, H * 0.46);
        } else {
            ctx.fillStyle = '#15803D'; ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14);
            ctx.fillStyle = '#FFFFFF'; ctx.font = '900 96px sans-serif';
            ctx.fillText('MARKT', W * 0.5, H * 0.52);
        }
    });
}

function splitStationNameLines(name) {
    const rawTokens = String(name || '').trim().split(/\s+/).filter(Boolean);
    const tokens = [];
    rawTokens.forEach(tok => {
        if (tok.length > 13 && tok.includes('-')) {
            const parts = tok.split('-').filter(Boolean);
            parts.forEach((p, idx) => tokens.push(idx < parts.length - 1 ? `${p}-` : p));
        } else {
            tokens.push(tok);
        }
    });
    if (tokens.length <= 1) return tokens.length ? tokens : ['U-Bahn'];
    if (tokens.length === 2) return tokens;

    // 2 veya 3 dengeli satıra böl
    let best2 = null, bestMax2 = Infinity;
    for (let i = 1; i < tokens.length; i++) {
        const l1 = tokens.slice(0, i).join(' ');
        const l2 = tokens.slice(i).join(' ');
        const m = Math.max(l1.length, l2.length);
        if (m < bestMax2) { bestMax2 = m; best2 = [l1, l2]; }
    }
    if (bestMax2 <= 14 || tokens.length < 3) return best2;

    let best3 = null, bestMax3 = Infinity;
    for (let i = 1; i < tokens.length - 1; i++) {
        for (let j = i + 1; j < tokens.length; j++) {
            const l1 = tokens.slice(0, i).join(' ');
            const l2 = tokens.slice(i, j).join(' ');
            const l3 = tokens.slice(j).join(' ');
            const m = Math.max(l1.length, l2.length, l3.length);
            if (m < bestMax3) { bestMax3 = m; best3 = [l1, l2, l3]; }
        }
    }
    return best3 || best2;
}

function createTransitTotemTex(transitType, stationName) {
    const cleaned = String(stationName || (transitType === 'S' ? 'S-Bahn' : 'U-Bahn'))
        .replace(/^(U\s*\/\s*S|U\s+S|S\s+U|U-Bahnhof|U-Bahn|U|S)\s+/i, '')
        .trim() || (transitType === 'S' ? 'S-Bahn' : 'U-Bahn');
    if (transitType === 'U') {
        return getCachedPoiBrandTexture(`transit_U_v2_${cleaned.toLowerCase()}`, (ctx, W, H) => {
            ctx.fillStyle = '#004f9f';
            ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 10;
            ctx.strokeRect(8, 8, W - 16, H - 16);

            // Sol tarafta koyu mavi HVV U amblemi
            ctx.fillStyle = '#003377';
            ctx.fillRect(22, 28, 124, 224);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 6;
            ctx.strokeRect(22, 28, 124, 224);
            ctx.fillStyle = '#ffffff';
            ctx.font = '900 142px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('U', 84, 144);

            // Sağ tarafta çok satırlı, büyük puntolu kalın beyaz istasyon adı
            const lines = splitStationNameLines(cleaned);
            const boxX = 160;
            const boxW = W - boxX - 20;
            const boxH = H - 36;
            const maxLineW = boxW * 0.90;
            const maxGroupH = boxH * 0.82;

            let fs = Math.min(78, Math.floor(maxGroupH / (lines.length * 1.12)));
            ctx.font = `900 ${fs}px sans-serif`;
            while (fs > 24) {
                ctx.font = `900 ${fs}px sans-serif`;
                const widest = Math.max(...lines.map(l => ctx.measureText(l).width));
                if (widest <= maxLineW) break;
                fs -= 2;
            }
            const lineH = fs * 1.12;
            const totalH = lines.length * lineH;
            const startY = (H - totalH) * 0.5 + lineH * 0.5;
            const centerX = boxX + boxW * 0.5;

            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            lines.forEach((line, idx) => {
                ctx.fillText(line, centerX, startY + idx * lineH, maxLineW);
            });
        }, 512, 280);
    }
    const cleanName = cleaned;
    return getCachedPoiBrandTexture(`transit_${transitType}_${cleanName.toLowerCase()}`, (ctx, W, H) => {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, W - 8, H - 8);

        if (transitType === 'S') {
            ctx.beginPath();
            ctx.arc(W * 0.5, H * 0.40, W * 0.32, 0, Math.PI * 2);
            ctx.fillStyle = '#008D4F';
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '900 140px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('S', W * 0.5, H * 0.41);
        } else {
            const sq = W * 0.62;
            ctx.fillStyle = '#003D82';
            ctx.fillRect((W - sq) * 0.5, H * 0.14, sq, sq);
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '900 142px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('U', W * 0.5, H * 0.14 + sq * 0.52);
        }

        ctx.fillStyle = '#1E293B';
        ctx.fillRect(10, H * 0.77, W - 20, H * 0.19);
        ctx.fillStyle = '#F8FAFC';
        let fs = 34;
        ctx.font = `700 ${fs}px sans-serif`;
        const maxW = W - 36;
        const tw = ctx.measureText(cleanName).width;
        if (tw > maxW) {
            fs = Math.max(18, fs * (maxW / tw));
            ctx.font = `700 ${fs}px sans-serif`;
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cleanName, W * 0.5, H * 0.865);
    }, 320, 420);
}

function createFuelTotemTex(brandKey, bg, accent, label) {
    return getCachedPoiBrandTexture(`fuel_${brandKey}`, (ctx, W, H) => {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H * 0.36);
        ctx.fillStyle = accent;
        ctx.font = '900 68px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, W * 0.5, H * 0.18);

        ctx.fillStyle = '#1E293B';
        ctx.fillRect(18, H * 0.42, W - 36, H * 0.52);
        ctx.fillStyle = '#4ADE80';
        ctx.font = '800 44px monospace';
        ctx.fillText('E10  1.74', W * 0.5, H * 0.55);
        ctx.fillStyle = '#FACC15';
        ctx.fillText('DSL  1.66', W * 0.5, H * 0.77);
    }, 256, 512);
}

function extractPoi3DFromTags(tags) {
    if (!tags || isUndergroundFeature(tags)) return null;
    const rawName = String(tags.name || tags.brand || tags.operator || '').trim();
    const low = `${rawName} ${tags.brand || ''} ${tags.operator || ''}`.toLowerCase();
    const shop = String(tags.shop || '').toLowerCase();
    const am = String(tags.amenity || '').toLowerCase();
    const rw = String(tags.railway || '').toLowerCase();
    const st = String(tags.station || '').toLowerCase();

    const lowCompact = low.replace(/[\s_-]+/g, '');
    const isFuel = am === 'fuel' || /\b(shell|aral|jet|hem|esso)\b/.test(low);
    const isTransit = st === 'subway' || st === 'light_rail' || rw === 'station' || rw === 'subway_entrance' || rw === 'halt' ||
        /u-bahnhof|u-bahn|s-bahn|\bsubway\b|^u\s+|^s\s+/.test(low);
    const isMarket = ['supermarket', 'convenience', 'chemist', 'drugstore', 'department_store', 'electronics', 'sports', 'furniture', 'doityourself', 'mall'].includes(shop) ||
        /edeka|rewe|lidl|aldi|penny|netto|markant|budni|rossmann|decathlon|mediamarkt|saturn|ikea|kaufland|obi|bauhaus|hornbach|\bdm\b/.test(lowCompact);

    if (!isFuel && !isTransit && !isMarket) return null;
    return {
        name: rawName || (isFuel ? 'Tankstelle' : (isTransit ? 'Station' : 'Markt')),
        brand: String(tags.brand || tags.operator || ''),
        shop,
        amenity: am,
        railway: rw,
        station: st,
        category: isFuel ? 'fuel' : (isTransit ? 'station' : 'market')
    };
}

function resolveSafeTotemPos(x, z, centerX, centerZ) {
    if (typeof isOnAnyRoad !== 'function' || !isOnAnyRoad(x, z, 0.8)) {
        return { x, z };
    }
    let rx = centerX, rz = centerZ;
    if ((rx === x && rz === z) && typeof findNearestRoadInfo === 'function') {
        const nr = findNearestRoadInfo(x, z);
        if (nr) {
            const dx = x - nr.x, dz = z - nr.z;
            const d = Math.hypot(dx, dz) || 1;
            return { x: x + (dx / d) * 1.5, z: z + (dz / d) * 1.5 };
        }
    }
    const dx = rx - x, dz = rz - z;
    const d = Math.hypot(dx, dz);
    if (d > 0.1) {
        return { x: x + (dx / d) * 1.5, z: z + (dz / d) * 1.5 };
    }
    return { x, z };
}

function findRoadFacingEdgePos(pts, fallbackX, fallbackZ) {
    if (!Array.isArray(pts) || pts.length < 2 || typeof findNearestRoadInfo !== 'function') {
        return { x: fallbackX, z: fallbackZ };
    }
    let bestPt = null, bestRoad = null, bestDist = Infinity;
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const r = findNearestRoadInfo(p.x, p.z);
        if (r && r.dist < bestDist) {
            bestDist = r.dist;
            bestPt = p;
            bestRoad = r;
        }
        if (i < pts.length - 1) {
            const n = pts[i + 1];
            const mx = (p.x + n.x) * 0.5, mz = (p.z + n.z) * 0.5;
            const rm = findNearestRoadInfo(mx, mz);
            if (rm && rm.dist < bestDist) {
                bestDist = rm.dist;
                bestPt = { x: mx, z: mz };
                bestRoad = rm;
            }
        }
    }
    if (!bestPt || !bestRoad) return { x: fallbackX, z: fallbackZ };
    const dx = bestRoad.x - bestPt.x;
    const dz = bestRoad.z - bestPt.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.25) {
        const step = Math.min(2.0, Math.max(0.5, d - 1.0));
        const cx = bestPt.x + (dx / d) * step;
        const cz = bestPt.z + (dz / d) * step;
        return resolveSafeTotemPos(cx, cz, fallbackX, fallbackZ);
    }
    return resolveSafeTotemPos(bestPt.x, bestPt.z, fallbackX, fallbackZ);
}

function tryPlaceHamburgPoi3D(poi, pos, opts = {}) {
    const t = poi.tags || {};
    if (isUndergroundFeature(t) || isUndergroundFeature(poi)) return true;
    const rawName = String(poi.name || t.name || poi.brand || t.brand || t.operator || '').trim();
    const normName = rawName.toLowerCase();
    const low = `${rawName} ${poi.brand || t.brand || ''} ${t.operator || ''} ${poi.category || ''}`.toLowerCase();
    const shop = String(poi.shop || t.shop || '').toLowerCase();
    const cat = String(poi.category || '').toLowerCase();
    const rw = String(poi.railway || t.railway || '').toLowerCase();
    const st = String(poi.station || t.station || '').toLowerCase();
    const am = String(poi.amenity || t.amenity || '').toLowerCase();
    const targetList = Array.isArray(opts.targetList) ? opts.targetList : window.hamburgPoiObjects;
    const rawCheckPos = opts.totemPos || pos;
    const checkPos = resolveSafeTotemPos(rawCheckPos.x, rawCheckPos.z, pos.x, pos.z);

    const baseY = getPoiGroundY(checkPos.x, checkPos.z);
    const isDuplicate = (key) => {
        const allPlaced = [...(window.mapElementPoiObjects || []), ...(window.hamburgPoiObjects || [])];
        return allPlaced.some(o =>
            (o.key === key || (normName.length >= 2 && o.name === normName)) &&
            Math.hypot(o.x - checkPos.x, o.z - checkPos.z) < 20
        );
    };

    // 1. Benzin İstasyonu (Tankstelle)
    if (cat === 'fuel' || am === 'fuel' || /\b(shell|aral|jet|hem|esso)\b/.test(low)) {
        let brandKey = 'tankstelle', bg = '#334155', accent = '#38BDF8', label = 'TANKSTELLE';
        if (low.includes('aral')) { brandKey = 'aral'; bg = '#0066CC'; accent = '#FFFFFF'; label = 'ARAL'; }
        else if (low.includes('shell')) { brandKey = 'shell'; bg = '#FFCC00'; accent = '#DD1D21'; label = 'SHELL'; }
        else if (low.includes('jet')) { brandKey = 'jet'; bg = '#FFD200'; accent = '#0055A5'; label = 'JET'; }
        else if (low.includes('hem')) { brandKey = 'hem'; bg = '#008000'; accent = '#FFFFFF'; label = 'HEM'; }
        else if (low.includes('esso')) { brandKey = 'esso'; bg = '#D71920'; accent = '#FFFFFF'; label = 'ESSO'; }
        if (isDuplicate(`fuel_${brandKey}`)) return true;

        const grp = new THREE.Group();
        const allowCanopy = opts.allowCanopy !== false && !(typeof isOnAnyRoad === 'function' && isOnAnyRoad(pos.x, pos.z, 1.5));
        if (allowCanopy) {
            const canopyY = getPoiGroundY(pos.x, pos.z);
            const canopyGrp = new THREE.Group();
            canopyGrp.position.set(pos.x, canopyY, pos.z);
            const roofMat = new THREE.MeshLambertMaterial({ color: bg });
            const roof = new THREE.Mesh(_poiCanopyRoofGeo, roofMat);
            roof.position.y = 4.5;
            canopyGrp.add(roof);
            [[-4.2, -2.3], [4.2, -2.3], [-4.2, 2.3], [4.2, 2.3]].forEach(([px, pz]) => {
                const pil = new THREE.Mesh(_poiCanopyPillarGeo, _poiPoleMat);
                pil.position.set(px, 2.25, pz);
                canopyGrp.add(pil);
            });
            grp.add(canopyGrp);
        }

        const tPosRaw = opts.totemPos ? checkPos : resolveSafeTotemPos(pos.x + 6.2, pos.z, pos.x, pos.z);
        const tPos = resolveOffRoadPosition(tPosRaw.x, tPosRaw.z, 1.5);
        if (tPos) {
            const fuelTex = createFuelTotemTex(brandKey, bg, accent, label);
            const fuelMat = new THREE.MeshBasicMaterial({ map: fuelTex });
            const totem = new THREE.Mesh(_poiFuelTotemGeo, [_poiPoleMat, _poiPoleMat, _poiPoleMat, _poiPoleMat, fuelMat, fuelMat]);
            totem.position.set(tPos.x, getPoiGroundY(tPos.x, tPos.z) + 2.8, tPos.z);
            grp.add(totem);
        } else if (!allowCanopy) {
            return true;
        }

        getMapSceneGroup().add(grp);
        targetList.push({ group: grp, x: checkPos.x, z: checkPos.z, key: `fuel_${brandKey}`, name: normName });
        return true;
    }

    // 2. U-Bahn & S-Bahn Giriş Totemleri
    const isU = st === 'subway' || rw === 'subway_entrance' || /u-bahnhof|\bu-bahn\b|\bsubway\b|^u\s+/i.test(rawName);
    const isS = st === 'light_rail' || rw === 'station' || /\bs-bahn\b|^s\s+/i.test(rawName);
    if (cat === 'station' || isU || isS) {
        const tType = isU ? 'U' : 'S';
        const key = `transit_${tType}_${normName}`;
        if (isDuplicate(key)) return true;
        const safePos = resolveOffRoadPosition(checkPos.x, checkPos.z, 1.5);
        if (!safePos) return true;
        const grp = new THREE.Group();
        grp.position.set(safePos.x, getPoiGroundY(safePos.x, safePos.z), safePos.z);
        const pole = new THREE.Mesh(tType === 'U' ? _poiHvvPoleGeo : _poiTransitPoleGeo, _poiPoleMat);
        pole.position.y = tType === 'U' ? 2.04 : 2.75;
        const tex = createTransitTotemTex(tType, rawName);
        const faceMat = new THREE.MeshBasicMaterial({ map: tex });
        const boxGeo = tType === 'U' ? _poiHvvSignBoxGeo : _poiTransitBoxGeo;
        const box = new THREE.Mesh(boxGeo, [_poiPoleMat, _poiPoleMat, _poiPoleMat, _poiPoleMat, faceMat, faceMat]);
        box.position.y = tType === 'U' ? 4.85 : 5.1;
        grp.add(pole, box);
        getMapSceneGroup().add(grp);
        targetList.push({ group: grp, x: safePos.x, z: safePos.z, key, name: normName });
        return true;
    }

    // 3. Süpermarket, Elektronik, Spor & Büyük Mağaza Totemleri
    const marketBrands = ['edeka', 'rewe', 'lidl', 'aldi', 'penny', 'netto', 'markant', 'budni', 'rossmann', 'dm', 'decathlon', 'mediamarkt', 'saturn', 'ikea', 'kaufland'];
    const lowCompact3D = low.replace(/[\s_-]+/g, '');
    const matchedBrand = marketBrands.find(b => (b === 'dm' ? /\bdm\b/.test(low) : (low.includes(b) || lowCompact3D.includes(b))));
    const isMarket = cat === 'market' || ['supermarket', 'convenience', 'chemist', 'drugstore', 'department_store', 'electronics', 'sports', 'furniture', 'doityourself', 'mall'].includes(shop) || Boolean(matchedBrand);
    if (isMarket) {
        const bKey = matchedBrand || 'markt';
        if (isDuplicate(`market_${bKey}`)) return true;
        const safePos = resolveOffRoadPosition(checkPos.x, checkPos.z, 1.5);
        if (!safePos) return true;
        const grp = new THREE.Group();
        grp.position.set(safePos.x, getPoiGroundY(safePos.x, safePos.z), safePos.z);
        const pole = new THREE.Mesh(_poiPylonPoleGeo, _poiPoleMat);
        pole.position.y = 3.0;
        const tex = createSupermarketTotemTex(bKey);
        const faceMat = new THREE.MeshBasicMaterial({ map: tex });
        const box = new THREE.Mesh(_poiPylonBoxGeo, [_poiPoleMat, _poiPoleMat, _poiPoleMat, _poiPoleMat, faceMat, faceMat]);
        box.position.y = 5.65;
        grp.add(pole, box);
        getMapSceneGroup().add(grp);
        targetList.push({ group: grp, x: safePos.x, z: safePos.z, key: `market_${bKey}`, name: normName });
        return true;
    }

    return false;
}

function clearPoiSprites() {
    while (window.hamburgPoiSprites.length > 0) {
        const item = window.hamburgPoiSprites.pop();
        if (item && item.sprite) {
            if (item.sprite.parent) item.sprite.parent.remove(item.sprite);
            else scene.remove(item.sprite);
            if (item.sprite.material) {
                if (item.sprite.material.map) item.sprite.material.map.dispose();
                item.sprite.material.dispose();
            }
        }
    }
    while (window.hamburgPoiObjects.length > 0) {
        const obj = window.hamburgPoiObjects.pop();
        if (obj && obj.group) {
            if (obj.group.parent) obj.group.parent.remove(obj.group);
            else scene.remove(obj.group);
        }
    }
}

function createPoiSpriteTexture(category, name, religion = '') {
    const rawName = String(name || '').trim();
    let icon = '📍';
    let bg = '#334155';
    let border = '#94a3b8';
    let fg = '#ffffff';
    let label = rawName;

    if (category === 'market') {
        icon = '🛒';
        bg = '#1b7a3d';
        border = '#86efac';
    } else if (category === 'doner') {
        icon = '🥙';
        bg = '#d95f02';
        border = '#fed7aa';
        label = /^döner\s*:/i.test(rawName) ? rawName : `Döner: ${rawName}`;
    } else if (category === 'bakery') {
        icon = '🥐';
        bg = '#b45309';
        border = '#fde68a';
    } else if (category === 'school') {
        icon = '🏫';
        bg = '#eab308';
        border = '#1e3a8a';
        fg = '#0f172a';
    } else if (category === 'worship') {
        const isMosque = religion === 'muslim' || religion === 'islam' || /cami|moschee|mosque|islam|eyüp|fatih|merkez/i.test(rawName);
        icon = isMosque ? '🕌' : '⛪';
        bg = '#6b21a8';
        border = '#e9d5ff';
    } else if (category === 'pharmacy') {
        icon = '💊';
        bg = '#dc2626';
        border = '#fecaca';
    } else if (category === 'station') {
        icon = '🚇';
        bg = '#1d4ed8';
        border = '#93c5fd';
    }

    const c = document.createElement('canvas');
    c.height = 192;
    const ctx = c.getContext('2d');
    const fullText = `${icon} ${label}`.replace(/\s+/g, ' ').trim();
    const paddingX = 32;
    let fontSize = 36;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
    let textWidth = ctx.measureText(fullText).width;
    const maxCanvasWidth = c.height * 22 / 3.6;
    const maxTextWidth = maxCanvasWidth - paddingX * 2;
    if (textWidth > maxTextWidth) {
        fontSize *= maxTextWidth / textWidth;
        ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
        textWidth = ctx.measureText(fullText).width;
    }
    c.width = Math.ceil(textWidth + paddingX * 2);
    const W = c.width, H = c.height;
    const cardX = 10, cardY = 12, cardW = W - 20, cardH = H - 24, r = 24;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cardX + r, cardY);
    ctx.lineTo(cardX + cardW - r, cardY);
    ctx.quadraticCurveTo(cardX + cardW, cardY, cardX + cardW, cardY + r);
    ctx.lineTo(cardX + cardW, cardY + cardH - r);
    ctx.quadraticCurveTo(cardX + cardW, cardY + cardH, cardX + cardW - r, cardY + cardH);
    ctx.lineTo(cardX + r, cardY + cardH);
    ctx.quadraticCurveTo(cardX, cardY + cardH, cardX, cardY + cardH - r);
    ctx.lineTo(cardX, cardY + r);
    ctx.quadraticCurveTo(cardX, cardY, cardX + r, cardY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = fg;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fullText, W * 0.5, H * 0.5);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
}

async function fetchHamburgPois() {
    const loadGen = window.__activeMapLoadGen;
    const regionId = (typeof getActiveRegionId === 'function') ? getActiveRegionId() : null;
    try {
        let res = regionId ? await fetch(`./regions/${regionId}_pois.json`, { cache: 'no-store' }) : null;
        if (!res || !res.ok) res = await fetch('./hamburg_pois.json', { cache: 'no-store' });
        if (loadGen !== window.__activeMapLoadGen) return;
        const data = await safeParseJsonResponse(res);
        if (!data || loadGen !== window.__activeMapLoadGen) return;
        const pois = Array.isArray(data) ? data : (data.pois || []);
        clearPoiSprites();
        const radiusKmVal = (window._loadedRegionMeta && Number(window._loadedRegionMeta.radiusKm))
            ? Number(window._loadedRegionMeta.radiusKm)
            : 1.2;
        const maxPoiRadiusM = Math.max(400, radiusKmVal * 1000);

        pois.forEach(poi => {
            if (!poi || !poi.name || poi.lat === undefined || poi.lon === undefined) return;
            const pos = latLonToXZ(poi.lat, poi.lon);
            if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return;
            if (Math.hypot(pos.x, pos.z) > maxPoiRadiusM) return;

            if (tryPlaceHamburgPoi3D(poi, pos)) return;

            const tex = createPoiSpriteTexture(poi.category, poi.name, poi.religion || '');
            const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
            const sprite = new THREE.Sprite(mat);
            const labelWorldHeight = 3.6;
            const roofTopY = getBuildingRoofTopY(pos.x, pos.z, 2);
            const labelY = roofTopY === null ? 6.5 : roofTopY + labelWorldHeight * 0.5 + 1.2;
            sprite.position.set(pos.x, labelY, pos.z);
            sprite.scale.set(labelWorldHeight * (tex.image.width / tex.image.height), labelWorldHeight, 1);
            sprite.visible = Math.hypot(pos.x, pos.z) < 180;
            getMapSceneGroup().add(sprite);
            window.hamburgPoiSprites.push({ sprite, x: pos.x, z: pos.z, category: poi.category, name: poi.name });
        });
        if (window.hamburgPoiSprites.length > 0) {
            console.log(`🏷️ ${window.hamburgPoiSprites.length} Hamburg POI 3D tabelası yerleştirildi`);
        }
    } catch (err) { console.error(err); }
}

window.updateHamburgPoiVisibility = function updateHamburgPoiVisibility(refX, refZ) {
    if (!window.hamburgPoiSprites.length) return;
    const maxDist = (window.SupermanMode && window.SupermanMode.active) ? 420 : 240;
    for (let i = 0; i < window.hamburgPoiSprites.length; i++) {
        const item = window.hamburgPoiSprites[i];
        if (!item || !item.sprite) continue;
        item.sprite.visible = Math.hypot(item.x - refX, item.z - refZ) < maxDist;
    }
};

function sampleTrainPolyline(route, s) {
    const { pts, dists, totalLen } = route;
    const clamped = Math.max(0, Math.min(totalLen, s));
    let lo = 0, hi = dists.length - 2;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (dists[mid + 1] < clamped) lo = mid + 1;
        else hi = mid;
    }
    const pA = pts[lo];
    const pB = pts[lo + 1] || pA;
    const segLen = (dists[lo + 1] - dists[lo]) || 1;
    const t = Math.max(0, Math.min(1, (clamped - dists[lo]) / segLen));
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const dz = pB.z - pA.z;
    const horiz = Math.hypot(dx, dz) || 1;
    return {
        x: pA.x + dx * t,
        y: pA.y + dy * t,
        z: pA.z + dz * t,
        yaw: Math.atan2(dx, dz),
        pitch: -Math.atan2(dy, horiz)
    };
}

window.updateSBahnTrains = function updateSBahnTrains(dt) {
    if (!Array.isArray(window.sbahnTrains) || window.sbahnTrains.length === 0) return;
    if (window.ExamArena && window.ExamArena.active) {
        for (let i = 0; i < window.sbahnTrains.length; i++) {
            window.sbahnTrains[i].cars.forEach(c => { c.visible = false; });
        }
        return;
    }
    const safeDt = Math.min(0.08, Math.max(0, dt || 0));
    for (let i = 0; i < window.sbahnTrains.length; i++) {
        const tr = window.sbahnTrains[i];
        const minS = tr.carStep * (tr.cars.length - 1) + 2;
        const maxS = Math.max(minS + 1, tr.route.totalLen - 2);
        tr.s += tr.dir * tr.speed * safeDt;
        if (tr.s >= maxS) {
            tr.s = maxS;
            tr.dir = -1;
        } else if (tr.s <= minS) {
            tr.s = minS;
            tr.dir = 1;
        }
        for (let c = 0; c < tr.cars.length; c++) {
            const carGrp = tr.cars[c];
            const pos = sampleTrainPolyline(tr.route, tr.s - c * tr.carStep);
            const fx = Math.sin(pos.yaw), fz = Math.cos(pos.yaw);
            const onRoad =
                isPointOnDrivableRoad(pos.x, pos.z, 0.0, true) ||
                isPointOnDrivableRoad(pos.x + fx * 2.8, pos.z + fz * 2.8, 0.0, true) ||
                isPointOnDrivableRoad(pos.x - fx * 2.8, pos.z - fz * 2.8, 0.0, true);
            carGrp.visible = !onRoad;
            carGrp.position.set(pos.x, 0.045 + 0.03, pos.z);
            carGrp.rotation.set(0, pos.yaw, 0);
        }
    }
};