// --- AKILLI YAYA, KEDİ VE NPC ARAÇ DAVRANIŞLARI ---
(function () {
    let lastPedWarnTime = 0;

    function getPedestrianFactor(ped, carPos, carSpeed) {
        if (!ped) return 1.0;
        const px = ped.group ? ped.group.position.x : (ped.zx || 0);
        const pz = ped.group ? ped.group.position.z : (ped.zz || 0);
        const dist = carPos ? Math.hypot(px - carPos.x, pz - carPos.z) : 999;
        const absSpd = Math.abs(carSpeed || 0);

        if (ped.t < 0.18 || ped.t > 0.82) {
            if (dist < 12 && absSpd > 10) {
                const now = Date.now();
                if (now - lastPedWarnTime >= 4000) {
                    lastPedWarnTime = now;
                    if (typeof showWarning === 'function') {
                        showWarning('⚠️ Yaya geçidinde çok hızlısınız! Yaya geri çekildi.');
                    }
                }
                return -0.6;
            }
            if (dist < 10 && absSpd >= 1.0) {
                return 0;
            }
            if (dist < 10 && absSpd < 1.0) {
                return 1.25;
            }
            return 1.0;
        }

        if (dist < 10) {
            return 1.5;
        }
        return 1.0;
    }

    function getCatFactor(cat, carPos, carSpeed) {
        if (!cat) return 1.0;
        const cx = cat.group ? cat.group.position.x : 0;
        const cz = cat.group ? cat.group.position.z : 0;
        const dist = carPos ? Math.hypot(cx - carPos.x, cz - carPos.z) : 999;
        if (dist < 5) return 3.2;
        if (dist < 15) return 2.0;
        return 1.0;
    }

    function computeNpcPassOffset(npc, trafficCars) {
        if (!npc || !npc.edge || !Array.isArray(trafficCars)) return 0;
        if ((npc.edge.width || 6) < 7.5) return 0;

        for (let i = 0; i < trafficCars.length; i++) {
            const other = trafficCars[i];
            if (!other || other === npc || !other.group || !other.group.visible || !other.edge) continue;
            if (npc.fromId !== other.fromId || npc.toId !== other.toId) continue;

            const ahead = (other.edgeDist || 0) - (npc.edgeDist || 0);
            if (ahead >= 4 && ahead <= 16) {
                const otherSpd = other.currentSpeed || 0;
                const npcRefSpd = Math.max(npc.currentSpeed || 0, (npc.baseSpeed || 9) * 0.85);
                if (otherSpd < npcRefSpd) {
                    return -1.8;
                }
            }
        }
        return 0;
    }

    function shouldNpcStopForPedestrian(npc, pedestrians) {
        if (!npc || !npc.group || !Array.isArray(pedestrians)) return false;
        const h = npc.group.rotation ? npc.group.rotation.y : 0;
        const fwdX = Math.sin(h);
        const fwdZ = Math.cos(h);
        const nx = npc.group.position.x;
        const nz = npc.group.position.z;

        for (let i = 0; i < pedestrians.length; i++) {
            const p = pedestrians[i];
            if (!p || !(p.t > 0.12 && p.t < 0.88)) continue;
            const px = p.group ? p.group.position.x : (p.zx || 0);
            const pz = p.group ? p.group.position.z : (p.zz || 0);
            const dx = px - nx;
            const dz = pz - nz;
            const fwd = dx * fwdX + dz * fwdZ;
            const lat = Math.abs(dx * (-fwdZ) + dz * fwdX);
            if (fwd > 1.0 && fwd < 11.0 && lat < 2.6) {
                return true;
            }
        }
        return false;
    }

    window.NpcAI = {
        getPedestrianFactor,
        getCatFactor,
        computeNpcPassOffset,
        shouldNpcStopForPedestrian
    };
})();
