const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const ROOT = path.resolve(__dirname, '../..');
const characters = require(path.join(ROOT, 'resources/pom/characters.json'));

function loadModules() {
    const names = [
        'utils/christmasStatuses.js',
        'utils/christmasHat.js',
        'utils/christmasItems.js',
        'utils/christmasGiftGif.js',
    ];
    for (const rel of names) {
        const full = require.resolve(path.join(ROOT, rel));
        delete require.cache[full];
    }
    return {
        ...require(path.join(ROOT, 'utils/christmasItems.js')),
        ...require(path.join(ROOT, 'utils/christmasStatuses.js')),
        ...require(path.join(ROOT, 'utils/christmasGiftGif.js')),
        ...require(path.join(ROOT, 'utils/christmasHat.js')),
    };
}

const PORT = Number(process.env.PORT || 3456);
const HTML_PATH = path.join(__dirname, 'index.html');

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on('data', c => chunks.push(c));
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

function sendJson(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
        if (req.method === 'GET' && url.pathname === '/') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return res.end(fs.readFileSync(HTML_PATH));
        }

        if (req.method === 'GET' && url.pathname === '/api/data') {
            const { loadLoreItems, getAllItems, STATUS_DEFINITIONS } = loadModules();
            return sendJson(res, 200, {
                characters: Object.keys(characters).sort((a, b) => a.localeCompare(b, 'fr')),
                loreItems: loadLoreItems(),
                allItems: getAllItems(),
                statuses: Object.values(STATUS_DEFINITIONS).map(s => ({ id: s.id, label: s.label })),
            });
        }

        if (req.method === 'POST' && url.pathname === '/api/lore') {
            const { saveLoreItems, getAllItems } = loadModules();
            const body = JSON.parse(await readBody(req));
            if (!Array.isArray(body.items)) return sendJson(res, 400, { error: 'items must be an array' });
            const saved = saveLoreItems(body.items);
            return sendJson(res, 200, { loreItems: saved, allItems: getAllItems() });
        }

        if (req.method === 'GET' && url.pathname === '/api/preview-gif') {
            const { getAllItems, renderChristmasGiftGif } = loadModules();
            const giver = url.searchParams.get('giver') || 'Estelle';
            const receiver = url.searchParams.get('receiver') || 'Tita';
            const index = Number(url.searchParams.get('index') || 0);
            const all = getAllItems();
            const gift = all[Math.max(0, Math.min(all.length - 1, index))];
            const buf = await renderChristmasGiftGif({ giverName: giver, receiverName: receiver, gift });
            res.writeHead(200, { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store' });
            return res.end(buf);
        }

        if (req.method === 'GET' && url.pathname === '/api/preview-avatar') {
            const { renderAvatarWithSantaHat } = loadModules();
            const name = url.searchParams.get('name') || 'Tita';
            const status = url.searchParams.get('status') || null;
            const partner = url.searchParams.get('partner') || null;
            const buf = await renderAvatarWithSantaHat(name, 128, status || null, partner || null);
            if (!buf) {
                res.writeHead(404);
                return res.end('Not found');
            }
            res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
            return res.end(buf);
        }

        if (req.method === 'GET' && url.pathname === '/api/preview-text') {
            const { getAllItems, applyStatusToText } = loadModules();
            const giver = url.searchParams.get('giver') || 'Estelle';
            const receiver = url.searchParams.get('receiver') || 'Tita';
            const index = Number(url.searchParams.get('index') || 0);
            const all = getAllItems();
            const gift = all[Math.max(0, Math.min(all.length - 1, index))];
            const desc = gift.description ? `\n${gift.description.replace(/\n+/g, ' ')}` : '';
            const loveLine = gift.status === 'amoureux' ? `\n${receiver} tombe amoureux de ${giver} !` : '';
            const sampleDiction = gift.status
                ? applyStatusToText('Bonjour tout le monde, joyeux Noël !', gift.status, () => 0.15, { partnerName: giver })
                : 'Bonjour tout le monde, joyeux Noël !';
            return sendJson(res, 200, {
                message: `${giver} offre un cadeau à ${receiver} : ${gift.name}${desc}${loveLine}`,
                status: gift.status || null,
                sampleDiction,
            });
        }

        res.writeHead(404);
        res.end('Not found');
    } catch (err) {
        console.error(err);
        sendJson(res, 500, { error: err.message });
    }
});

server.listen(PORT, '127.0.0.1', () => {
    console.log(`Éditeur Noël actif sur http://127.0.0.1:${PORT}`);
});
