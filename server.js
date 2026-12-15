const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORT = 8000;
const ROOT = __dirname;
const CACHE_DIR = path.join(ROOT, 'cache');

if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
}

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml'
};

let isLoadingRegion = false;

function findPythonExec() {
    const candidates = [
        path.join(ROOT, '.venv', 'bin', 'python'),
        path.join(ROOT, 'venv', 'bin', 'python'),
        path.join(ROOT, '.venv', 'Scripts', 'python.exe'),
        path.join(ROOT, 'venv', 'Scripts', 'python.exe')
    ];
    for (const p of candidates) {
        if (fs.existsSync(p)) return p;
    }
    return 'python3';
}

const server = http.createServer((req, res) => {
    const cleanUrl = decodeURIComponent(req.url.split('?')[0]);

    if (req.method === 'POST' && cleanUrl === '/api/load-region') {
        if (isLoadingRegion) {
            res.writeHead(429, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ ok: false, error: 'Başka bir bölge şu an hazırlanıyor, lütfen bekleyin...' }));
        }

        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
            try {
                const { lat, lon, radiusKm, force } = JSON.parse(body || '{}');
                const latNum = parseFloat(lat);
                const lonNum = parseFloat(lon);
                const radNum = Math.min(5.0, Math.max(0.3, parseFloat(radiusKm) || 1.0));

                if (isNaN(latNum) || isNaN(lonNum)) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ ok: false, error: 'Geçersiz lat/lon koordinatı' }));
                }

                const cacheKey = `${latNum.toFixed(5)}_${lonNum.toFixed(5)}_${radNum.toFixed(1)}`;
                const cachedOsm = path.join(CACHE_DIR, `${cacheKey}_osm.json`);
                const cachedSigns = path.join(CACHE_DIR, `${cacheKey}_signs.json`);
                const cachedLights = path.join(CACHE_DIR, `${cacheKey}_lights.json`);
                const cachedTrees = path.join(CACHE_DIR, `${cacheKey}_trees.json`);
                const cachedPois = path.join(CACHE_DIR, `${cacheKey}_pois.json`);
                const liveOsm = path.join(ROOT, 'hamburg_osm.json');
                const liveSigns = path.join(ROOT, 'hamburg_signs.json');
                const liveLights = path.join(ROOT, 'hamburg_lights.json');
                const liveTrees = path.join(ROOT, 'hamburg_trees.json');
                const livePois = path.join(ROOT, 'hamburg_pois.json');

                // Önbellekte varsa Python çalıştırmadan anında kopyala
                if (!force && fs.existsSync(cachedOsm) && fs.existsSync(cachedSigns) && fs.existsSync(cachedLights) && fs.existsSync(cachedTrees) && fs.existsSync(cachedPois)) {
                    fs.copyFileSync(cachedOsm, liveOsm);
                    fs.copyFileSync(cachedSigns, liveSigns);
                    fs.copyFileSync(cachedLights, liveLights);
                    fs.copyFileSync(cachedTrees, liveTrees);
                    fs.copyFileSync(cachedPois, livePois);
                    console.log(`[⚡ Önbellekten Anında Yüklendi] ${cacheKey}`);
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ ok: true, cached: true, lat: latNum, lon: lonNum, radiusKm: radNum }));
                }

                isLoadingRegion = true;
                const pythonCmd = findPythonExec();
                const scriptPath = path.join(ROOT, 'pbf_filtrele.py');
                console.log(`[Bölge Yükleniyor] ${pythonCmd} pbf_filtrele.py --lat ${latNum} --lon ${lonNum} --radius ${radNum}`);

                const proc = spawn(pythonCmd, [
                    scriptPath,
                    '--lat', String(latNum),
                    '--lon', String(lonNum),
                    '--radius', String(radNum)
                ], { cwd: ROOT });

                let stdout = '';
                let stderr = '';
                proc.stdout.on('data', d => { stdout += d.toString(); process.stdout.write(d); });
                proc.stderr.on('data', d => { stderr += d.toString(); process.stderr.write(d); });

                proc.on('error', err => {
                    isLoadingRegion = false;
                    res.writeHead(500, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ ok: false, error: err.message }));
                });

                proc.on('close', code => {
                    isLoadingRegion = false;
                    if (code === 0) {
                        try {
                            if (fs.existsSync(liveOsm)) fs.copyFileSync(liveOsm, cachedOsm);
                            if (fs.existsSync(liveSigns)) fs.copyFileSync(liveSigns, cachedSigns);
                            if (fs.existsSync(liveLights)) fs.copyFileSync(liveLights, cachedLights);
                            if (fs.existsSync(liveTrees)) fs.copyFileSync(liveTrees, cachedTrees);
                            if (fs.existsSync(livePois)) fs.copyFileSync(livePois, cachedPois);
                        } catch (ce) {
                            console.warn('Önbellek yazma uyarısı:', ce.message);
                        }
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: true, cached: false, lat: latNum, lon: lonNum, radiusKm: radNum, log: stdout }));
                    } else {
                        res.writeHead(500, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ ok: false, error: stderr || `Python hata kodu: ${code}` }));
                    }
                });
            } catch (err) {
                isLoadingRegion = false;
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: err.message }));
            }
        });
        return;
    }

    let filePath = path.join(ROOT, cleanUrl === '/' ? 'index.html' : cleanUrl);
    if (!filePath.startsWith(ROOT)) {
        res.writeHead(403);
        return res.end('Erişim reddedildi');
    }

    fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
            res.writeHead(404);
            return res.end('Dosya bulunamadı');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store'
        });
        fs.createReadStream(filePath).pipe(res);
    });
});

server.listen(PORT, () => {
    console.log(`🚗 Hamburg 3D Simülasyon Sunucusu (Önbellekli) çalışıyor: http://localhost:${PORT}`);
});