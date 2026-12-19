// --- TRAFİK LEVHALARI, ŞERİT OKLARI, SOKAK ETİKETLERİ VE TRAFİK IŞIKLARI ---

const onewayArrowMat = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(50, 20, 28, 130);
    ctx.beginPath(); ctx.moveTo(20, 145); ctx.lineTo(108, 145); ctx.lineTo(64, 235); ctx.closePath(); ctx.fill();
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    mat.userData = { sharedResource: true };
    if (mat.map) mat.map.userData = { sharedResource: true };
    return mat;
})();
const onewayArrowGeo = new THREE.PlaneGeometry(2.2, 4.4);
onewayArrowGeo.rotateX(-Math.PI / 2);
onewayArrowGeo.userData = { sharedResource: true };

const laneArrowMatCache = new Map();
const laneArrowGeo = new THREE.PlaneGeometry(1.35, 3.4);
laneArrowGeo.rotateX(-Math.PI / 2);
laneArrowGeo.userData = { sharedResource: true };
const laneLineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
});
laneLineMat.userData = { sharedResource: true };
const zebraStripeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
});
zebraStripeMat.userData = { sharedResource: true };

function normalizeMovementToken(m) {
    const s = String(m || '').trim().toLowerCase();
    if (s === 'left' || s === 'slight_left' || s === 'sharp_left') return 'left';
    if (s === 'right' || s === 'slight_right' || s === 'sharp_right') return 'right';
    if (s === 'through' || s === 'straight') return 'through';
    if (s === 'merge_to_left' || s === 'merge_left') return 'merge_left';
    if (s === 'merge_to_right' || s === 'merge_right') return 'merge_right';
    return null;
}

function getLaneArrowMaterial(movements) {
    if (!Array.isArray(movements) || movements.length === 0) return null;
    const norm = [...new Set(movements.map(normalizeMovementToken).filter(Boolean))];
    if (norm.length === 0) return null;
    const key = norm.slice().sort().join(';');
    if (laneArrowMatCache.has(key)) return laneArrowMatCache.get(key);

    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    if (norm.includes('merge_left')) {
        ctx.lineWidth = 15;
        ctx.beginPath(); ctx.moveTo(34, 38); ctx.quadraticCurveTo(34, 130, 92, 192); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(68, 198); ctx.lineTo(106, 166); ctx.lineTo(108, 218); ctx.closePath(); ctx.fill();
    } else if (norm.includes('merge_right')) {
        ctx.lineWidth = 15;
        ctx.beginPath(); ctx.moveTo(94, 38); ctx.quadraticCurveTo(94, 130, 36, 192); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(60, 198); ctx.lineTo(22, 166); ctx.lineTo(20, 218); ctx.closePath(); ctx.fill();
    } else {
        const hasLeft = norm.includes('left'), hasThrough = norm.includes('through'), hasRight = norm.includes('right');
        if (hasThrough) {
            ctx.fillRect(56, 34, 16, 152);
            ctx.beginPath(); ctx.moveTo(34, 182); ctx.lineTo(94, 182); ctx.lineTo(64, 234); ctx.closePath(); ctx.fill();
        }
        if (hasLeft) {
            const sx = hasThrough ? 64 : 46;
            ctx.lineWidth = 14;
            ctx.beginPath(); ctx.moveTo(sx, hasThrough ? 96 : 36); ctx.lineTo(sx, 126); ctx.quadraticCurveTo(sx, 160, sx + 30, 160); ctx.lineTo(96, 160); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(90, 136); ctx.lineTo(90, 184); ctx.lineTo(118, 160); ctx.closePath(); ctx.fill();
        }
        if (hasRight) {
            const sx = hasThrough ? 64 : 82;
            ctx.lineWidth = 14;
            ctx.beginPath(); ctx.moveTo(sx, hasThrough ? 96 : 36); ctx.lineTo(sx, 126); ctx.quadraticCurveTo(sx, 160, sx - 30, 160); ctx.lineTo(32, 160); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(38, 136); ctx.lineTo(38, 184); ctx.lineTo(10, 160); ctx.closePath(); ctx.fill();
        }
    }
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    laneArrowMatCache.set(key, mat);
    return mat;
}

function isRealZebraCrossingNode(tags) {
    if (!tags) return false;
    const cv = String(tags.crossing || '').toLowerCase();
    const mv = String(tags['crossing:markings'] || '').toLowerCase();
    return cv === 'zebra' || cv === 'marked' || mv === 'zebra' || mv === 'yes';
}

// 3D Trafik Levhaları
const signTextureCache = new Map();
const signBackCache = new Map();
const signMatCache = new Map();
const signPoleGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.45, 5);
signPoleGeo.userData = { sharedResource: true };
const signPoleMat = new THREE.MeshLambertMaterial({ color: 0x666666 });
signPoleMat.userData = { sharedResource: true };
const signPlateGeo = new THREE.PlaneGeometry(1.55, 1.55);
signPlateGeo.userData = { sharedResource: true };
const roundPlateGeo = new THREE.CircleGeometry(0.775, 24);
roundPlateGeo.userData = { sharedResource: true };
const einbahnPlateGeo = new THREE.PlaneGeometry(2.05, 1.05);
einbahnPlateGeo.userData = { sharedResource: true };
const isWideSignType = t => t === 'einbahn' || t === 'einbahn_left' || t === 'einbahn_right' || t === 'ausfahrt';
const isRoundSignType = t => String(t || '').startsWith('mandatory_') || t === 'roundabout';
const isEinbahnType = t => t === 'einbahn' || t === 'einbahn_left' || t === 'einbahn_right';

function drawStvoArrowHead(ctx, tipX, tipY, dirAngleRad, len = 42, halfW = 28) {
    const bx = tipX - Math.sin(dirAngleRad) * len;
    const by = tipY - Math.cos(dirAngleRad) * len;
    const rx = Math.cos(dirAngleRad) * halfW;
    const ry = -Math.sin(dirAngleRad) * halfW;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(bx + rx, by + ry);
    ctx.lineTo(bx - rx, by - ry);
    ctx.closePath();
    ctx.fill();
}

function drawSupplementalPlate(ctx, lines, yStart = 152, h = 96) {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(14, yStart, 228, h);
    ctx.lineWidth = 6; ctx.strokeStyle = '#111111'; ctx.strokeRect(14, yStart, 228, h);
    ctx.fillStyle = '#111111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (lines.length === 1) {
        ctx.font = '900 32px sans-serif'; ctx.fillText(lines[0], 128, yStart + h / 2 + 2);
    } else {
        ctx.font = '900 28px sans-serif'; ctx.fillText(lines[0], 128, yStart + h * 0.34);
        ctx.font = 'bold 23px sans-serif'; ctx.fillText(lines[1], 128, yStart + h * 0.74);
    }
}

function getSignTexture(type, value = '') {
    const key = `${type}_${value}`;
    if (signTextureCache.has(key)) return signTextureCache.get(key);
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');

    if (type === 'speed') {
        const txt = String(value || '30');
        ctx.beginPath(); ctx.arc(128, 128, 112, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 26; ctx.strokeStyle = '#d91e18'; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.font = txt.length >= 3 ? 'bold 82px sans-serif' : 'bold 105px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(txt, 128, 134);
    } else if (type === 'richt_130') {
        ctx.fillStyle = '#0055aa'; ctx.fillRect(14, 14, 228, 228);
        ctx.lineWidth = 10; ctx.strokeStyle = '#fff'; ctx.strokeRect(20, 20, 216, 216);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 92px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(value || '130'), 128, 132);
    } else if (type === 'speed_end') {
        ctx.beginPath(); ctx.arc(128, 128, 112, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 10; ctx.strokeStyle = '#111'; ctx.stroke();
        ctx.save();
        ctx.beginPath(); ctx.arc(128, 128, 106, 0, Math.PI * 2); ctx.clip();
        ctx.strokeStyle = '#111'; ctx.lineWidth = 11;
        for (let k = -2; k <= 2; k++) {
            ctx.beginPath(); ctx.moveTo(30 + k * 20, 226 + k * 20); ctx.lineTo(226 + k * 20, 30 + k * 20); ctx.stroke();
        }
        ctx.restore();
    } else if (type === 'autobahn' || type === 'autobahn_end') {
        ctx.fillStyle = '#0055aa'; ctx.fillRect(14, 14, 228, 228);
        ctx.lineWidth = 10; ctx.strokeStyle = '#fff'; ctx.strokeRect(20, 20, 216, 216);
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(54, 218); ctx.lineTo(96, 62); ctx.lineTo(118, 62); ctx.lineTo(106, 218); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(202, 218); ctx.lineTo(160, 62); ctx.lineTo(138, 62); ctx.lineTo(150, 218); ctx.closePath(); ctx.fill();
        ctx.fillRect(42, 108, 172, 20);
        ctx.fillRect(42, 128, 18, 26); ctx.fillRect(196, 128, 18, 26);
        if (type === 'autobahn_end') {
            ctx.strokeStyle = '#d91e18'; ctx.lineWidth = 22;
            ctx.beginPath(); ctx.moveTo(30, 226); ctx.lineTo(226, 30); ctx.stroke();
        }
    } else if (type === 'kraftfahrstrasse' || type === 'kraftfahrstrasse_end') {
        ctx.fillStyle = '#0055aa'; ctx.fillRect(14, 14, 228, 228);
        ctx.lineWidth = 10; ctx.strokeStyle = '#fff'; ctx.strokeRect(20, 20, 216, 216);
        ctx.fillStyle = '#fff';
        ctx.fillRect(62, 118, 132, 48);
        ctx.beginPath(); ctx.moveTo(80, 118); ctx.lineTo(96, 82); ctx.lineTo(160, 82); ctx.lineTo(176, 118); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#0055aa'; ctx.fillRect(96, 90, 64, 24);
        ctx.fillStyle = '#fff'; ctx.fillRect(72, 166, 26, 20); ctx.fillRect(158, 166, 26, 20);
        if (type === 'kraftfahrstrasse_end') {
            ctx.strokeStyle = '#d91e18'; ctx.lineWidth = 22;
            ctx.beginPath(); ctx.moveTo(30, 226); ctx.lineTo(226, 30); ctx.stroke();
        }
    } else if (type === 'ausfahrt') {
        ctx.beginPath();
        ctx.moveTo(10, 62); ctx.lineTo(192, 62); ctx.lineTo(246, 128); ctx.lineTo(192, 194); ctx.lineTo(10, 194);
        ctx.closePath();
        ctx.fillStyle = '#0055aa'; ctx.fill();
        ctx.lineWidth = 10; ctx.strokeStyle = '#ffffff'; ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 44px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('Ausfahrt', 108, 130);
    } else if (type === 'ausfahrt_300' || type === 'ausfahrt_200' || type === 'ausfahrt_100') {
        const stripes = type === 'ausfahrt_300' ? 3 : (type === 'ausfahrt_200' ? 2 : 1);
        const distNum = type === 'ausfahrt_300' ? '300' : (type === 'ausfahrt_200' ? '200' : '100');

        ctx.fillStyle = '#ffffff'; ctx.fillRect(62, 6, 132, 244);
        ctx.lineWidth = 4; ctx.strokeStyle = '#111111'; ctx.strokeRect(62, 6, 132, 244);
        ctx.fillStyle = '#0055aa'; ctx.fillRect(72, 16, 112, 224);

        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 42px sans-serif'; ctx.fillText(distNum, 128, 46);
        ctx.font = 'bold 30px sans-serif'; ctx.fillText('m', 128, 82);

        ctx.save();
        ctx.beginPath(); ctx.rect(72, 96, 112, 144); ctx.clip();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 22;
        const startY = stripes === 3 ? 132 : (stripes === 2 ? 156 : 182);
        for (let s = 0; s < stripes; s++) {
            const yBase = startY + s * 42;
            ctx.beginPath(); ctx.moveTo(64, yBase + 34); ctx.lineTo(192, yBase - 26); ctx.stroke();
        }
        ctx.restore();
    } else if (type.startsWith('speed30_')) {
        ctx.fillStyle = '#fff'; ctx.fillRect(10, 4, 236, 248);
        ctx.lineWidth = 6; ctx.strokeStyle = '#111'; ctx.strokeRect(10, 4, 236, 248);
        ctx.beginPath(); ctx.arc(128, 76, 62, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 18; ctx.strokeStyle = '#d91e18'; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.font = '900 62px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(value || '30'), 128, 79);
        if (type === 'speed30_kita') drawSupplementalPlate(ctx, ['Kindergarten', '6 - 22h'], 148, 98);
        else if (type === 'speed30_schule') drawSupplementalPlate(ctx, ['Schule', '6 - 22h'], 148, 98);
        else if (type === 'speed30_krankenhaus') drawSupplementalPlate(ctx, ['Krankenhaus', '↑ 300 m ↑'], 148, 98);
        else drawSupplementalPlate(ctx, ['22 - 6 h', 'Lärmschutz'], 148, 98);
    } else if (type === 'zone') {
        ctx.fillStyle = '#fff'; ctx.fillRect(16, 16, 224, 224);
        ctx.lineWidth = 8; ctx.strokeStyle = '#111'; ctx.strokeRect(16, 16, 224, 224);
        ctx.beginPath(); ctx.arc(128, 102, 62, 0, Math.PI * 2);
        ctx.lineWidth = 14; ctx.strokeStyle = '#d91e18'; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.font = 'bold 58px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(value || '30'), 128, 106);
        ctx.font = 'bold 42px sans-serif'; ctx.fillText('ZONE', 128, 206);
    } else if (type === 'stop') {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
            const a = (Math.PI / 8) + i * (Math.PI / 4);
            const x = 128 + 112 * Math.cos(a), y = 128 + 112 * Math.sin(a);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath(); ctx.fillStyle = '#d91e18'; ctx.fill(); ctx.lineWidth = 10; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 68px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('STOP', 128, 132);
    } else if (type === 'give_way') {
        ctx.beginPath(); ctx.moveTo(22, 36); ctx.lineTo(234, 36); ctx.lineTo(128, 228); ctx.closePath();
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 26; ctx.strokeStyle = '#d91e18'; ctx.stroke();
    } else if (type === 'priority') {
        ctx.save(); ctx.translate(128, 128); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#fff'; ctx.fillRect(-84, -84, 168, 168);
        ctx.lineWidth = 8; ctx.strokeStyle = '#111'; ctx.strokeRect(-84, -84, 168, 168);
        ctx.fillStyle = '#ffcc00'; ctx.fillRect(-60, -60, 120, 120); ctx.restore();
    } else if (type === 'priority_once') {
        // Zeichen 301 (Vorfahrt — sadece bu kavşakta öncelik): kırmızı çerçeveli beyaz üçgen içinde siyah roket-haç sembolü
        ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(128, 26); ctx.lineTo(234, 218); ctx.lineTo(22, 218); ctx.closePath();
        ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.lineWidth = 22; ctx.strokeStyle = '#d91e18'; ctx.stroke();
        ctx.fillStyle = '#111111';
        // Üst ok başı
        ctx.beginPath();
        ctx.moveTo(128, 92);
        ctx.lineTo(148, 128);
        ctx.lineTo(136, 128);
        ctx.lineTo(136, 198);
        ctx.lineTo(120, 198);
        ctx.lineTo(120, 128);
        ctx.lineTo(108, 128);
        ctx.closePath();
        ctx.fill();
        // Yatay kesen ince kısa siyah çizgi
        ctx.fillRect(92, 148, 72, 12);
    } else if (type === 'rvl') {
        ctx.beginPath(); ctx.moveTo(128, 26); ctx.lineTo(234, 218); ctx.lineTo(22, 218); ctx.closePath();
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 22; ctx.strokeStyle = '#d91e18'; ctx.stroke();
        ctx.strokeStyle = '#111'; ctx.lineWidth = 18;
        ctx.beginPath(); ctx.moveTo(96, 124); ctx.lineTo(160, 188); ctx.moveTo(160, 124); ctx.lineTo(96, 188); ctx.stroke();
    } else if (type === 'einbahn' || type === 'einbahn_left') {
        ctx.fillStyle = '#0055aa'; ctx.fillRect(4, 62, 248, 132);
        ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.strokeRect(10, 68, 236, 120);
        ctx.fillStyle = '#fff'; ctx.fillRect(68, 108, 162, 40);
        ctx.beginPath(); ctx.moveTo(68, 86); ctx.lineTo(22, 128); ctx.lineTo(68, 170); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#111'; ctx.font = 'bold 21px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText('Einbahnstraße', 72, 129);
    } else if (type === 'einbahn_right') {
        ctx.fillStyle = '#0055aa'; ctx.fillRect(4, 62, 248, 132);
        ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.strokeRect(10, 68, 236, 120);
        ctx.fillStyle = '#fff'; ctx.fillRect(26, 108, 162, 40);
        ctx.beginPath(); ctx.moveTo(188, 86); ctx.lineTo(234, 128); ctx.lineTo(188, 170); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#111'; ctx.font = 'bold 21px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText('Einbahnstraße', 184, 129);
    } else if (type === 'no_entry') {
        ctx.beginPath(); ctx.arc(128, 128, 112, 0, Math.PI * 2);
        ctx.fillStyle = '#d91e18'; ctx.fill(); ctx.lineWidth = 10; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillRect(38, 108, 180, 40);
    } else if (type === 'haltestelle') {
        ctx.beginPath(); ctx.arc(128, 128, 114, 0, Math.PI * 2);
        ctx.fillStyle = '#facc15'; ctx.fill(); ctx.lineWidth = 22; ctx.strokeStyle = '#15803d'; ctx.stroke();
        ctx.fillStyle = '#15803d'; ctx.font = '900 132px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('H', 128, 136);
    } else if (type === 'baustelle') {
        ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(128, 26); ctx.lineTo(233, 217); ctx.lineTo(23, 217); ctx.closePath();
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 18; ctx.strokeStyle = '#d91e18'; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(138, 118, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(106, 130, 22, 34);
        ctx.beginPath(); ctx.moveTo(132, 200); ctx.lineTo(165, 168); ctx.lineTo(196, 200); ctx.closePath(); ctx.fill();
    } else if (type.startsWith('mandatory_')) {
        ctx.beginPath(); ctx.arc(128, 128, 124, 0, Math.PI * 2);
        ctx.fillStyle = '#00549f'; ctx.fill();
        ctx.beginPath(); ctx.arc(128, 128, 115, 0, Math.PI * 2);
        ctx.lineWidth = 8; ctx.strokeStyle = '#ffffff'; ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'round';

        if (type === 'mandatory_straight') {
            ctx.lineWidth = 24;
            ctx.beginPath(); ctx.moveTo(128, 206); ctx.lineTo(128, 72); ctx.stroke();
            drawStvoArrowHead(ctx, 128, 42, Math.PI, 44, 30);
        } else if (type === 'mandatory_left') {
            ctx.lineWidth = 24;
            ctx.beginPath();
            ctx.moveTo(156, 202);
            ctx.lineTo(156, 128);
            ctx.quadraticCurveTo(156, 98, 126, 98);
            ctx.lineTo(74, 98);
            ctx.stroke();
            drawStvoArrowHead(ctx, 44, 98, -Math.PI / 2, 42, 28);
        } else if (type === 'mandatory_right') {
            ctx.lineWidth = 24;
            ctx.beginPath();
            ctx.moveTo(100, 202);
            ctx.lineTo(100, 128);
            ctx.quadraticCurveTo(100, 98, 130, 98);
            ctx.lineTo(182, 98);
            ctx.stroke();
            drawStvoArrowHead(ctx, 212, 98, Math.PI / 2, 42, 28);
        } else if (type === 'mandatory_straight_left') {
            ctx.lineWidth = 20;
            ctx.beginPath(); ctx.moveTo(154, 208); ctx.lineTo(154, 68); ctx.stroke();
            drawStvoArrowHead(ctx, 154, 42, Math.PI, 36, 24);
            ctx.beginPath();
            ctx.moveTo(154, 156);
            ctx.quadraticCurveTo(152, 114, 118, 114);
            ctx.lineTo(72, 114);
            ctx.stroke();
            drawStvoArrowHead(ctx, 46, 114, -Math.PI / 2, 34, 22);
        } else if (type === 'mandatory_straight_right') {
            ctx.lineWidth = 20;
            ctx.beginPath(); ctx.moveTo(102, 208); ctx.lineTo(102, 68); ctx.stroke();
            drawStvoArrowHead(ctx, 102, 42, Math.PI, 36, 24);
            ctx.beginPath();
            ctx.moveTo(102, 156);
            ctx.quadraticCurveTo(104, 114, 138, 114);
            ctx.lineTo(184, 114);
            ctx.stroke();
            drawStvoArrowHead(ctx, 210, 114, Math.PI / 2, 34, 22);
        } else if (type === 'mandatory_left_right') {
            ctx.lineWidth = 20;
            ctx.beginPath();
            ctx.moveTo(128, 206);
            ctx.lineTo(128, 124);
            ctx.quadraticCurveTo(128, 102, 106, 102);
            ctx.lineTo(68, 102);
            ctx.stroke();
            drawStvoArrowHead(ctx, 42, 102, -Math.PI / 2, 34, 22);
            ctx.beginPath();
            ctx.moveTo(128, 124);
            ctx.quadraticCurveTo(128, 102, 150, 102);
            ctx.lineTo(188, 102);
            ctx.stroke();
            drawStvoArrowHead(ctx, 214, 102, Math.PI / 2, 34, 22);
        }
    } else if (type === 'zebra_crossing') {
        ctx.fillStyle = '#00549f';
        ctx.fillRect(10, 10, 236, 236);
        ctx.lineWidth = 10;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeRect(16, 16, 224, 224);

        ctx.beginPath();
        ctx.moveTo(128, 36);
        ctx.lineTo(220, 206);
        ctx.lineTo(36, 206);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(128, 36);
        ctx.lineTo(220, 206);
        ctx.lineTo(36, 206);
        ctx.closePath();
        ctx.clip();

        ctx.fillStyle = '#111111';
        for (let i = -2; i <= 2; i++) {
            const xTop = 128 + i * 26 - 6;
            const xBot = 128 + i * 32 - 8;
            ctx.beginPath();
            ctx.moveTo(xTop, 174);
            ctx.lineTo(xTop + 12, 174);
            ctx.lineTo(xBot + 16, 204);
            ctx.lineTo(xBot, 204);
            ctx.closePath();
            ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(128, 92, 11, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#111111';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 13;
        ctx.beginPath();
        ctx.moveTo(127, 106);
        ctx.lineTo(125, 140);
        ctx.stroke();

        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(126, 113);
        ctx.lineTo(106, 132);
        ctx.moveTo(126, 113);
        ctx.lineTo(148, 129);
        ctx.stroke();

        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(125, 138);
        ctx.lineTo(110, 172);
        ctx.moveTo(126, 138);
        ctx.lineTo(145, 171);
        ctx.stroke();
        ctx.restore();
    } else if (type === 'roundabout') {
        ctx.beginPath(); ctx.arc(128, 128, 124, 0, Math.PI * 2);
        ctx.fillStyle = '#00549f'; ctx.fill();
        ctx.beginPath(); ctx.arc(128, 128, 115, 0, Math.PI * 2);
        ctx.lineWidth = 8; ctx.strokeStyle = '#ffffff'; ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineCap = 'butt';
        const r = 64;
        const starts = [-0.25, -0.25 - (Math.PI * 2) / 3, -0.25 - (Math.PI * 4) / 3];
        for (let i = 0; i < 3; i++) {
            const aStart = starts[i];
            const aEnd = aStart - 1.18;
            ctx.lineWidth = 18;
            ctx.beginPath();
            ctx.arc(128, 128, r, aStart, aEnd, true);
            ctx.stroke();

            const tipA = aEnd - 0.14;
            const tipX = 128 + Math.cos(tipA) * r;
            const tipY = 128 + Math.sin(tipA) * r;
            drawStvoArrowHead(ctx, tipX, tipY, Math.PI - tipA, 32, 22);
        }
    }
    const tex = new THREE.CanvasTexture(c);
    signTextureCache.set(key, tex);
    return tex;
}

let sperrflaecheTexCache = null;
function getSperrflaecheTexture() {
    if (sperrflaecheTexCache) return sperrflaecheTexCache;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 240, 496);

    ctx.save();
    ctx.beginPath();
    ctx.rect(12, 12, 232, 488);
    ctx.clip();
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.lineWidth = 14;
    for (let y = -260; y < 780; y += 38) {
        ctx.beginPath();
        ctx.moveTo(-20, y);
        ctx.lineTo(276, y + 296);
        ctx.stroke();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    sperrflaecheTexCache = tex;
    return tex;
}

function getSignBackTexture(type) {
    const backKey = type === 'ausfahrt' ? 'ausfahrt_arrow' : (isWideSignType(type) ? 'wide' : (type.startsWith('ausfahrt_') ? 'beacon' : type));
    if (signBackCache.has(backKey)) return signBackCache.get(backKey);
    const c = document.createElement('canvas');
    c.width = backKey === 'zone' ? 256 : 128;
    c.height = backKey === 'zone' ? 256 : 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8e9399'; ctx.strokeStyle = '#5c6066'; ctx.lineWidth = 6;
    if (backKey === 'zone') {
        ctx.fillStyle = '#cfd4da'; ctx.fillRect(16, 16, 224, 224);
        ctx.lineWidth = 8; ctx.strokeStyle = '#111'; ctx.strokeRect(16, 16, 224, 224);
        ctx.beginPath(); ctx.arc(128, 102, 62, 0, Math.PI * 2);
        ctx.lineWidth = 14; ctx.strokeStyle = '#6c7278'; ctx.stroke();
        ctx.fillStyle = '#222'; ctx.font = 'bold 58px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('30', 128, 106);
        ctx.font = 'bold 42px sans-serif'; ctx.fillText('ZONE', 128, 206);
        ctx.save();
        ctx.beginPath(); ctx.rect(20, 20, 216, 216); ctx.clip();
        ctx.strokeStyle = '#111'; ctx.lineWidth = 10;
        for (let k = -2; k <= 2; k++) {
            ctx.beginPath(); ctx.moveTo(24 + k * 18, 232 + k * 18); ctx.lineTo(232 + k * 18, 24 + k * 18); ctx.stroke();
        }
        ctx.restore();
    } else if (backKey === 'speed' || backKey === 'speed_end' || backKey === 'no_entry' || backKey === 'haltestelle' || isRoundSignType(backKey)) {
        ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (backKey === 'ausfahrt_arrow') {
        ctx.beginPath();
        ctx.moveTo(5, 31); ctx.lineTo(96, 31); ctx.lineTo(123, 64); ctx.lineTo(96, 97); ctx.lineTo(5, 97);
        ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (backKey === 'wide') {
        ctx.fillRect(2, 31, 124, 66); ctx.strokeRect(2, 31, 124, 66);
    } else if (backKey === 'priority_once') {
        ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(64, 13); ctx.lineTo(117, 109); ctx.lineTo(11, 109); ctx.closePath();
        ctx.fill(); ctx.stroke();
    } else if (backKey === 'beacon') {
        ctx.fillRect(31, 3, 66, 122); ctx.strokeRect(31, 3, 66, 122);
    } else {
        ctx.fillRect(8, 8, 112, 112); ctx.strokeRect(8, 8, 112, 112);
    }
    const tex = new THREE.CanvasTexture(c);
    signBackCache.set(backKey, tex);
    return tex;
}

function getSignMaterials(type, value) {
    const key = `${type}_${value}`;
    if (signMatCache.has(key)) return signMatCache.get(key);
    const frontTex = getSignTexture(type, value);
    if (frontTex) frontTex.userData = { sharedResource: true };
    const backTex = getSignBackTexture(type);
    if (backTex) backTex.userData = { sharedResource: true };
    const pair = {
        front: new THREE.MeshBasicMaterial({ map: frontTex, transparent: true, alphaTest: 0.2, side: THREE.FrontSide }),
        back: new THREE.MeshBasicMaterial({ map: backTex, transparent: true, alphaTest: 0.2, side: THREE.FrontSide })
    };
    pair.front.userData = { sharedResource: true };
    pair.back.userData = { sharedResource: true };
    signMatCache.set(key, pair);
    return pair;
}

function createOrientedSignPlate(type, value, azimutDeg, overrideRotY = null) {
    const holder = new THREE.Group();
    const mats = getSignMaterials(type, value);
    const plateGeo = isWideSignType(type) ? einbahnPlateGeo : (isRoundSignType(type) ? roundPlateGeo : signPlateGeo);
    const frontMesh = new THREE.Mesh(plateGeo, mats.front);
    const backMesh = new THREE.Mesh(plateGeo, mats.back);
    frontMesh.position.z = 0.078; backMesh.position.z = 0.058; backMesh.rotation.y = Math.PI;
    holder.add(frontMesh, backMesh);
    if (typeof overrideRotY === 'number' && !isNaN(overrideRotY)) holder.rotation.y = overrideRotY;
    else if (typeof azimutDeg === 'number' && !isNaN(azimutDeg)) holder.rotation.y = -(azimutDeg * Math.PI / 180);
    return holder;
}

function addSign3DToScene(x, z, type, value = '', azimut = null, overrideRotY = null, baseY = 0) {
    const yOff = Number.isFinite(baseY) ? baseY : 0;
    const group = new THREE.Group(); group.position.set(x, yOff, z);
    const pole = new THREE.Mesh(signPoleGeo, signPoleMat); pole.position.y = 1.225; group.add(pole);
    const plate = createOrientedSignPlate(type, value, azimut, overrideRotY); plate.position.y = 3.18; group.add(plate);
    const mapParent = (typeof window.getMapSceneGroup === 'function') ? window.getMapSceneGroup() : scene;
    mapParent.add(group);
    return group;
}

// Sokak Etiketleri & Trafik Işıkları
const _streetLabelEntries = [];
const _labelProjVec = new THREE.Vector3();
const _labelAcceptedRects = [];

function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
}

function createStreetLabel(text, x, z, isPOI = false, baseY = 0, worldY = null) {
    const c = document.createElement('canvas');
    c.height = 112;
    const ctx = c.getContext('2d');
    const label = String(text || '');
    const spriteH = isPOI ? 4.4 : 2.95;
    const maxWorldW = isPOI ? 34 : 32;
    const paddingX = 32;
    let fontSize = isPOI ? 44 : 48;
    const fontFamily = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.font = fontFamily;
    let textWidth = ctx.measureText(label).width;
    const maxCanvasW = c.height * maxWorldW / spriteH;
    if (textWidth + paddingX * 2 > maxCanvasW) {
        fontSize *= (maxCanvasW - paddingX * 2) / textWidth;
        ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        textWidth = ctx.measureText(label).width;
    }
    c.width = Math.max(128, Math.ceil(textWidth + paddingX * 2));

    drawRoundedRectPath(ctx, 5, 5, c.width - 10, c.height - 10, 18);
    ctx.fillStyle = isPOI ? 'rgba(255, 251, 235, 0.97)' : 'rgba(11, 37, 69, 0.95)';
    ctx.fill();

    ctx.lineWidth = isPOI ? 7 : 6;
    ctx.strokeStyle = isPOI ? '#5b21b6' : '#ffffff';
    ctx.stroke();

    if (!isPOI) {
        drawRoundedRectPath(ctx, 2, 2, c.width - 4, c.height - 4, 20);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.75)';
        ctx.stroke();
    }

    ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!isPOI) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillText(label, c.width * 0.5 + 2, c.height * 0.5 + 2);
    }
    ctx.fillStyle = isPOI ? '#2e1065' : '#ffffff';
    ctx.fillText(label, c.width * 0.5, c.height * 0.5);

    const mat = new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(c),
        transparent: true,
        depthWrite: false
    });
    const sp = new THREE.Sprite(mat);
    const yPos = Number.isFinite(worldY) ? worldY : baseY + (isPOI ? 13 : 11.5);
    const baseW = spriteH * c.width / c.height;
    sp.position.set(x, yPos, z);
    sp.scale.set(baseW, spriteH, 1);
    const mapParent = (typeof window.getMapSceneGroup === 'function') ? window.getMapSceneGroup() : scene;
    mapParent.add(sp);

    _streetLabelEntries.push({
        sprite: sp,
        x,
        z,
        baseWorldY: yPos,
        baseW,
        baseH: spriteH,
        isPOI: !!isPOI,
        dist2: 0
    });
}

window.updateStreetLabels = function updateStreetLabels(cam) {
    try {
        if (!cam || !_streetLabelEntries.length) return;
        const cx = cam.position.x;
        const cy = cam.position.y;
        const cz = cam.position.z;
        const altFactor = Math.max(0, Math.min(1, (cy - 12) / 55));
        const maxDist = cy > 30 ? 520 : 280;
        const maxDist2 = maxDist * maxDist;
        const maxVisible = cy > 30 ? 18 : 14;

        let writeIdx = 0;
        const streetCands = [];
        for (let i = 0; i < _streetLabelEntries.length; i++) {
            const entry = _streetLabelEntries[i];
            if (!entry || !entry.sprite || !entry.sprite.parent) continue;
            _streetLabelEntries[writeIdx++] = entry;

            const dx = entry.x - cx;
            const dz = entry.z - cz;
            const d2 = dx * dx + dz * dz;
            entry.dist2 = d2;

            if (entry.isPOI) {
                const poiMax2 = 340 * 340;
                entry.sprite.visible = d2 <= poiMax2;
                if (entry.sprite.visible) {
                    const dist = Math.sqrt(d2);
                    const s = Math.max(0.9, Math.min(2.1, 0.85 + dist * 0.0045 + altFactor * 0.45));
                    entry.sprite.scale.set(entry.baseW * s, entry.baseH * s, 1);
                    entry.sprite.position.y = entry.baseWorldY + altFactor * 8;
                }
                continue;
            }

            if (d2 > maxDist2) {
                entry.sprite.visible = false;
            } else {
                streetCands.push(entry);
            }
        }
        _streetLabelEntries.length = writeIdx;

        streetCands.sort((a, b) => a.dist2 - b.dist2);
        _labelAcceptedRects.length = 0;
        let visibleCount = 0;

        for (let i = 0; i < streetCands.length; i++) {
            const entry = streetCands[i];
            const sp = entry.sprite;
            if (visibleCount >= maxVisible) {
                sp.visible = false;
                continue;
            }

            const targetY = entry.baseWorldY + altFactor * 16;
            sp.position.y = targetY;

            _labelProjVec.set(entry.x, targetY, entry.z).project(cam);
            if (_labelProjVec.z > 1 || Math.abs(_labelProjVec.x) > 1.08 || Math.abs(_labelProjVec.y) > 1.08) {
                sp.visible = false;
                continue;
            }

            const halfW = 0.14;
            const halfH = 0.065;
            let overlaps = false;
            for (let r = 0; r < _labelAcceptedRects.length; r++) {
                const rect = _labelAcceptedRects[r];
                if (Math.abs(_labelProjVec.x - rect.x) < (halfW + rect.w) * 0.85 &&
                    Math.abs(_labelProjVec.y - rect.y) < (halfH + rect.h) * 0.85) {
                    overlaps = true;
                    break;
                }
            }
            if (overlaps) {
                sp.visible = false;
                continue;
            }

            _labelAcceptedRects.push({ x: _labelProjVec.x, y: _labelProjVec.y, w: halfW, h: halfH });
            const dist = Math.sqrt(entry.dist2);
            const distScale = Math.max(0.85, Math.min(2.75, 0.78 + dist * 0.006 + altFactor * 0.7));
            sp.scale.set(entry.baseW * distScale, entry.baseH * distScale, 1);
            if (sp.material) {
                const fadeStart = maxDist * 0.78;
                sp.material.opacity = dist > fadeStart
                    ? Math.max(0.25, 1 - (dist - fadeStart) / (maxDist - fadeStart))
                    : 1;
            }
            sp.visible = true;
            visibleCount++;
        }
    } catch (_) {}
};

const trafficLights = [];
const tlPoleGeo = new THREE.CylinderGeometry(0.12, 0.14, 4.2, 6);
tlPoleGeo.userData = { sharedResource: true };
const tlPoleMat = new THREE.MeshLambertMaterial({ color: 0x444444 });
tlPoleMat.userData = { sharedResource: true };
const tlBoxGeo = new THREE.BoxGeometry(0.45, 1.3, 0.45);
tlBoxGeo.userData = { sharedResource: true };
const tlBoxMat = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
tlBoxMat.userData = { sharedResource: true };
const tlBulbGeo = new THREE.SphereGeometry(0.18, 6, 6);
tlBulbGeo.userData = { sharedResource: true };
const tlSmallBoxGeo = new THREE.BoxGeometry(0.32, 0.72, 0.32);
tlSmallBoxGeo.userData = { sharedResource: true };
const tlSmallBulbGeo = new THREE.SphereGeometry(0.11, 6, 6);
tlSmallBulbGeo.userData = { sharedResource: true };
let _grunpfeilMat = null;

function getGrunpfeilMat() {
    if (_grunpfeilMat) return _grunpfeilMat;
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#111111'; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 120, 120);
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(20, 50, 56, 28);
    ctx.beginPath(); ctx.moveTo(72, 26); ctx.lineTo(114, 64); ctx.lineTo(72, 102); ctx.closePath(); ctx.fill();
    _grunpfeilMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.DoubleSide });
    _grunpfeilMat.userData = { sharedResource: true };
    if (_grunpfeilMat.map) _grunpfeilMat.map.userData = { sharedResource: true };
    return _grunpfeilMat;
}

function createTrafficLight(x, z, configOrOffset = {}) {
    const baseCfg = (typeof configOrOffset === 'number')
        ? { phaseOffset: configOrOffset }
        : (configOrOffset || {});
    const config = {
        phaseOffset: Number.isFinite(baseCfg.phaseOffset) ? baseCfg.phaseOffset : 0,
        phaseGroup: baseCfg.phaseGroup || 'NS',
        arrows: Array.isArray(baseCfg.arrows) ? baseCfg.arrows.slice() : [],
        grunpfeil: !!baseCfg.grunpfeil,
        pedestrian: !!baseCfg.pedestrian,
        bike: !!baseCfg.bike,
        heading: Number.isFinite(baseCfg.heading) ? baseCfg.heading : 0,
        blinking: baseCfg.blinking || 'off',
        baseY: Number.isFinite(baseCfg.baseY) ? baseCfg.baseY : 0
    };

    const g = new THREE.Group(); g.position.set(x, config.baseY, z); g.rotation.y = config.heading || 0;
    const p = new THREE.Mesh(tlPoleGeo, tlPoleMat); p.position.y = 2.1;
    const b = new THREE.Mesh(tlBoxGeo, tlBoxMat); b.position.y = 4.2;
    const rm = new THREE.MeshBasicMaterial({ color: 0x330000 });
    const ym = new THREE.MeshBasicMaterial({ color: 0x332200 });
    const gm = new THREE.MeshBasicMaterial({ color: 0x003300 });
    const makeLensPair = (material, y) => [0.23, -0.23].map(z => {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), material);
        lens.position.set(0, y, z);
        return lens;
    });
    const [redFront, redBack] = makeLensPair(rm, 4.55);
    const [yellowFront, yellowBack] = makeLensPair(ym, 4.2);
    const [greenFront, greenBack] = makeLensPair(gm, 3.85);
    g.add(p, b, redFront, redBack, yellowFront, yellowBack, greenFront, greenBack);

    const mats = {
        red: rm, yellow: ym, green: gm,
        arrowRed: null, arrowYellow: null, arrowGreen: null,
        pedRed: null, pedGreen: null,
        bikeRed: null, bikeGreen: null
    };

    if (config.grunpfeil) {
        const gpFront = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), getGrunpfeilMat());
        gpFront.position.set(0.45, 3.92, 0.23);
        const gpBack = gpFront.clone();
        gpBack.position.z = -0.23;
        gpBack.rotation.y = Math.PI;
        g.add(gpFront, gpBack);
    }

    if (config.arrows.includes('right') || config.arrows.includes('left')) {
        const dirSide = config.arrows.includes('right') ? 0.50 : -0.50;
        const ab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.05, 0.34), tlBoxMat);
        ab.position.set(dirSide, 4.15, 0);
        mats.arrowRed = new THREE.MeshBasicMaterial({ color: 0x330000 });
        mats.arrowYellow = new THREE.MeshBasicMaterial({ color: 0x332200 });
        mats.arrowGreen = new THREE.MeshBasicMaterial({ color: 0x003300 });
        const arb = new THREE.Mesh(tlSmallBulbGeo, mats.arrowRed); arb.position.set(dirSide, 4.45, 0); arb.scale.set(1.5, 1, 1.5);
        const ayb = new THREE.Mesh(tlSmallBulbGeo, mats.arrowYellow); ayb.position.set(dirSide, 4.15, 0); ayb.scale.set(1.5, 1, 1.5);
        const agb = new THREE.Mesh(tlSmallBulbGeo, mats.arrowGreen); agb.position.set(dirSide, 3.85, 0); agb.scale.set(1.5, 1, 1.5);
        g.add(ab, arb, ayb, agb);
    }

    if (config.pedestrian) {
        const pedGroup = new THREE.Group();
        pedGroup.position.set(0.28, 0, 0);
        pedGroup.rotation.y = Math.PI / 2;
        const pb = new THREE.Mesh(tlSmallBoxGeo, tlBoxMat); pb.position.set(0, 2.75, 0);
        mats.pedRed = new THREE.MeshBasicMaterial({ color: 0xff1111 });
        mats.pedGreen = new THREE.MeshBasicMaterial({ color: 0x003300 });
        const makePedLensPair = (material, y) => [0.14, -0.14].map(z => {
            const lens = new THREE.Mesh(tlSmallBulbGeo, material);
            lens.position.set(0, y, z);
            lens.scale.set(1.3, 1, 1.3);
            return lens;
        });
        const [pedRedFront, pedRedBack] = makePedLensPair(mats.pedRed, 2.92);
        const [pedGreenFront, pedGreenBack] = makePedLensPair(mats.pedGreen, 2.58);
        pedGroup.add(pb, pedRedFront, pedRedBack, pedGreenFront, pedGreenBack);
        g.add(pedGroup);
    }

    if (config.bike) {
        const kb = new THREE.Mesh(tlSmallBoxGeo, tlBoxMat); kb.position.set(-0.36, 3.2, 0);
        mats.bikeRed = new THREE.MeshBasicMaterial({ color: 0xff1111 });
        mats.bikeGreen = new THREE.MeshBasicMaterial({ color: 0x003300 });
        const krb = new THREE.Mesh(tlSmallBulbGeo, mats.bikeRed); krb.position.set(-0.36, 3.37, 0); krb.scale.set(1.35, 1, 1.35);
        const kgb = new THREE.Mesh(tlSmallBulbGeo, mats.bikeGreen); kgb.position.set(-0.36, 3.03, 0); kgb.scale.set(1.35, 1, 1.35);
        g.add(kb, krb, kgb);
    }

    const mapParent = (typeof window.getMapSceneGroup === 'function') ? window.getMapSceneGroup() : scene;
    mapParent.add(g);
    trafficLights.push({
        x, z,
        group: g,
        config,
        offset: config.phaseOffset,
        redMat: rm,
        yellowMat: ym,
        greenMat: gm,
        mats,
        state: {
            main: 'red',
            arrowRight: 'off',
            arrowLeft: 'off',
            ped: config.pedestrian ? 'red' : 'off',
            blinking: config.blinking
        }
    });
}

window.clearSignsAndLabels = function clearSignsAndLabels() {
    while (_streetLabelEntries.length > 0) {
        const entry = _streetLabelEntries.pop();
        if (entry && entry.sprite) {
            if (entry.sprite.parent) entry.sprite.parent.remove(entry.sprite);
            if (entry.sprite.material) {
                if (entry.sprite.material.map) entry.sprite.material.map.dispose();
                entry.sprite.material.dispose();
            }
        }
    }
    if (typeof trafficLights !== 'undefined' && Array.isArray(trafficLights)) {
        while (trafficLights.length > 0) {
            const tl = trafficLights.pop();
            if (tl && tl.group && tl.group.parent) tl.group.parent.remove(tl.group);
            else if (tl && tl.mesh && tl.mesh.parent) tl.mesh.parent.remove(tl.mesh);
        }
    }
    if (typeof signs !== 'undefined' && Array.isArray(signs)) {
        while (signs.length > 0) {
            const sg = signs.pop();
            if (sg && sg.group && sg.group.parent) sg.group.parent.remove(sg.group);
            else if (sg && sg.mesh && sg.mesh.parent) sg.mesh.parent.remove(sg.mesh);
        }
    }
};