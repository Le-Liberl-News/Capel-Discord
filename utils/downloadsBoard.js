// The picture of the patches' downloads in the installers' message, in the ranking's look. The platform counts them
// (its api/downloads.php), once installed, the PSP version of a game apart ("sky-fc-psp"), and puts the picture in the message, its own webhook's (plateforme/api/downloads-message.php).
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { encodeLoop } = require('./loopingGif.js');
const { loadPieces, thousands, FONT } = require('./rankingsImage.js');
const { request } = require('./platformTexts.js');
const { createStateStore } = require('./stateStore.js');

const GAMES = [
    { id: 'sky-fc', name: 'Trails in the Sky FC', colour: '#e8a14a' },
    { id: 'sky-sc', name: 'Trails in the Sky SC', colour: '#a98be0' },
];
const CHECK_MS = 60_000;
// To change with the drawing: the picture in place is then replaced.
const LOOK = '4';

const W = 1024, TOP = 62, ROW = 124, HEIGHT = TOP + GAMES.length * ROW + 62;
const FACE = 84, NAME = 148, NUMBERS = 984;
// The light running through the green, a wave every WAVE pixels, one wave further at the end of the loop.
const FRAMES = 16, DELAY = 90, WAVE = 360;
const DEEP = [38, 190, 84], BRIGHT = [226, 255, 214];

// The PSP version's line, under the game's name.
const PSP_LINE = 28, PSP_WIDTH = 58, PSP_COUNT = NAME + PSP_WIDTH + 14;

/** The console: its wide body with round ends, the screen, the cross on the left, the four buttons on the right. */
function drawPsp(c, x, y, s, colour) {
    const h = s / 2, high = s * .46, arm = s * .055;
    c.save(); c.translate(x, y); c.strokeStyle = colour; c.fillStyle = colour;
    c.lineWidth = s * .05; c.beginPath(); c.roundRect(-h, -high / 2, s, high, high / 2); c.stroke();
    c.fillRect(-s * .25, -s * .15, s * .5, s * .3);
    c.lineWidth = s * .04; c.beginPath();
    c.moveTo(-h * .74 - arm, 0); c.lineTo(-h * .74 + arm, 0); c.moveTo(-h * .74, -arm); c.lineTo(-h * .74, arm); c.stroke();
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        c.beginPath(); c.arc(h * .74 + dx * arm, dy * arm, s * .024, 0, Math.PI * 2); c.fill();
    }
    c.restore();
}

function drawBoard(c, rows, faces, { circle, frieze }) {
    const back = c.createRadialGradient(W / 2, HEIGHT * .46, 40, W / 2, HEIGHT * .46, W * .75);
    back.addColorStop(0, '#2a1606'); back.addColorStop(.55, '#120904'); back.addColorStop(1, '#040201');
    c.fillStyle = back; c.fillRect(0, 0, W, HEIGHT);
    c.globalAlpha = .28; c.drawImage(circle, W / 2 - 330, HEIGHT / 2 - 320, 660, 640); c.globalAlpha = 1;
    for (let x = 0; x < W; x += 256) {
        c.drawImage(frieze, x, 0);
        c.save(); c.translate(x, HEIGHT); c.scale(1, -1); c.drawImage(frieze, 0, 0); c.restore();
    }

    c.textBaseline = 'middle';
    const rule = y => {
        const g = c.createLinearGradient(20, 0, W - 20, 0);
        g.addColorStop(0, 'rgba(243,196,90,0)'); g.addColorStop(.5, 'rgba(243,196,90,.8)'); g.addColorStop(1, 'rgba(243,196,90,0)');
        c.fillStyle = g; c.fillRect(20, y, W - 40, 1.5);
    };
    rule(TOP - 10); rule(TOP + rows.length * ROW + 8);

    rows.forEach((row, i) => {
        const y = TOP + i * ROW, mid = y + ROW / 2;
        const panel = c.createLinearGradient(14, 0, W - 14, 0);
        panel.addColorStop(0, 'rgba(60,32,10,0)'); panel.addColorStop(.08, 'rgba(84,46,14,.5)');
        panel.addColorStop(.92, 'rgba(84,46,14,.5)'); panel.addColorStop(1, 'rgba(60,32,10,0)');
        c.fillStyle = panel; c.fillRect(14, y + 5, W - 28, ROW - 10);
        c.fillStyle = row.colour; c.fillRect(24, y + 16, 4, ROW - 32);

        c.save(); c.beginPath(); c.arc(FACE, mid, 42, 0, Math.PI * 2); c.closePath(); c.fillStyle = '#1c120a'; c.fill(); c.clip();
        c.drawImage(faces[i], FACE - 42, mid - 42, 84, 84); c.restore();
        c.strokeStyle = row.colour; c.lineWidth = 3; c.shadowColor = row.colour; c.shadowBlur = 10;
        c.beginPath(); c.arc(FACE, mid, 43, 0, Math.PI * 2); c.stroke(); c.shadowBlur = 0;

        c.textAlign = 'left'; c.font = FONT(36, 'bold'); c.fillStyle = '#fff3dc';
        c.shadowColor = 'rgba(255,140,40,.55)'; c.shadowBlur = 6; c.fillText(row.name, NAME, row.psp ? mid - 20 : mid + 1); c.shadowBlur = 0;
        if (row.psp) {
            drawPsp(c, NAME + PSP_WIDTH / 2, mid + PSP_LINE, PSP_WIDTH, '#e9c98d');
            c.font = FONT(30, 'bold'); c.fillStyle = '#ffe2a3'; c.fillText(thousands(row.psp.total), PSP_COUNT, mid + PSP_LINE + 1);
        }
        c.textAlign = 'right'; c.font = FONT(54, 'bold'); c.fillStyle = '#ffe2a3';
        c.fillText(thousands(row.total), NUMBERS, row.today ? mid - 18 : mid + 2);
    });
}

/** What the day brought, in a green whose light moves. */
function drawGains(c, rows, frame) {
    const from = NUMBERS - 3 * WAVE, light = c.createLinearGradient(from, 0, NUMBERS, 0);
    for (let i = 0; i <= 72; i++) {
        const wave = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (i / 24 - frame / FRAMES)), 2);
        light.addColorStop(i / 72, `rgb(${DEEP.map((deep, n) => Math.round(deep + (BRIGHT[n] - deep) * wave)).join(',')})`);
    }
    c.textBaseline = 'middle';
    c.fillStyle = light; c.shadowColor = '#1fae3c'; c.shadowBlur = 10;
    rows.forEach((row, i) => {
        const mid = TOP + i * ROW + ROW / 2;
        c.textAlign = 'right'; c.font = FONT(32, 'bold');
        if (row.today) c.fillText(`+${thousands(row.today)} aujourd’hui`, NUMBERS, mid + 30);
        if (!row.psp?.today) return;
        c.textAlign = 'left'; c.font = FONT(30, 'bold');
        const at = PSP_COUNT + c.measureText(thousands(row.psp.total)).width + 16;
        c.font = FONT(22, 'bold'); c.fillText(`+${thousands(row.psp.today)} aujourd’hui`, at, mid + PSP_LINE + 1);
    });
    c.shadowBlur = 0;
}

/** rows: {id, name, colour, total, today, psp: {total, today} or null} */
async function renderDownloads(rows) {
    const pieces = await loadPieces();
    const faces = await Promise.all(rows.map(row => loadImage(path.join(__dirname, '../resources/downloads', row.id + '.png'))));
    const board = createCanvas(W, HEIGHT); drawBoard(board.getContext('2d'), rows, faces, pieces);
    if (!rows.some(row => row.today || row.psp?.today)) return board.toBuffer('image/png');
    const first = createCanvas(W, HEIGHT), c = first.getContext('2d'); c.drawImage(board, 0, 0); drawGains(c, rows, 0);
    return encodeLoop(first, {
        frames: FRAMES, delay: DELAY, limits: { maxGrowth: 128 * 1048576 },
        draw: (frame, f) => { frame.drawImage(board, 0, 0); drawGains(frame, rows, f); },
    });
}

const rowsOf = ({ downloads = {}, today = {} }) => GAMES.map(game => ({ ...game, total: downloads[game.id] ?? 0, today: today[game.id] ?? 0,
    // The PSP version is there as soon as it is served, even at 0.
    psp: `${game.id}-psp` in downloads ? { total: downloads[`${game.id}-psp`], today: today[`${game.id}-psp`] ?? 0 } : null }));

/** Draws and sends the picture when a count has changed since the last one sent; at midnight the day's do. */
async function refresh(store) {
    const rows = rowsOf(await request('/api/downloads.php'));
    const shown = LOOK + rows.map(row => ` ${row.id}:${row.total}+${row.today}` + (row.psp ? `/psp:${row.psp.total}+${row.psp.today}` : '')).join('');
    if (store.load()?.shown === shown) return false;
    const picture = await renderDownloads(rows);
    await request('/plateforme/api/downloads-message.php', { method: 'POST', body: picture, type: 'application/octet-stream' });
    store.save({ shown });
    return true;
}

function start(store = createStateStore(path.join(__dirname, '../.runtime/downloads-board.json'))) {
    const check = async () => {
        try { await refresh(store); } catch (error) { console.error('[TELECHARGEMENTS] Image non mise à jour :', error.message); }
        setTimeout(check, CHECK_MS).unref();
    };
    void check();
}

module.exports = { renderDownloads, rowsOf, refresh, start };
