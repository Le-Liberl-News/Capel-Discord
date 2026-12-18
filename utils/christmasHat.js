const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const PORTRAITS_DIR = path.join(__dirname, '../resources/arena-portraits');
const SKY_ASSETS_DIR = fs.existsSync(path.join(__dirname, '../resources/pom/characters.json'))
    ? path.join(__dirname, '../resources/pom')
    : path.join(__dirname, '../activity/assets/sky');

const faces = fs.existsSync(path.join(PORTRAITS_DIR, 'catalogue.json'))
    ? require(path.join(PORTRAITS_DIR, 'catalogue.json'))
    : {};
const catalogue = require(path.join(SKY_ASSETS_DIR, 'characters.json'));
const avatarCache = new Map();

function drawSantaHat(ctx, { cx, topY, width = 24, tilt = 1 } = {}) {
    const w = Math.max(14, width);
    const h = w * 0.85;
    const brimH = Math.max(4, w * 0.24);
    const baseY = topY + brimH * 0.35;

    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(tilt < 0 ? -1 : 1, 1);

    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, 0);
    ctx.quadraticCurveTo(-w * 0.15, -h * 0.95, w * 0.22, -h * 0.98);
    ctx.quadraticCurveTo(w * 0.56, -h * 0.96, w * 0.62, -h * 0.32);
    ctx.quadraticCurveTo(w * 0.46, -h * 0.48, w * 0.42, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(110, 12, 18, 0.26)';
    ctx.beginPath();
    ctx.moveTo(w * 0.08, -h * 0.86);
    ctx.quadraticCurveTo(w * 0.52, -h * 0.86, w * 0.62, -h * 0.32);
    ctx.quadraticCurveTo(w * 0.46, -h * 0.48, w * 0.42, 0);
    ctx.lineTo(w * 0.14, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fbff';
    ctx.beginPath();
    ctx.roundRect(-w * 0.54, -brimH * 0.55, w * 1.08, brimH, brimH * 0.5);
    ctx.fill();

    ctx.strokeStyle = 'rgba(180, 200, 224, 0.65)';
    ctx.lineWidth = Math.max(0.8, w * 0.03);
    ctx.stroke();

    const pomR = Math.max(2.6, w * 0.16);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(w * 0.62, -h * 0.3, pomR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
}

function resolvePortraitFile(name) {
    if (faces[name]) {
        const file = path.join(PORTRAITS_DIR, faces[name]);
        if (fs.existsSync(file)) return file;
    }
    if (catalogue[name]?.portrait) {
        const file = path.join(SKY_ASSETS_DIR, catalogue[name].portrait);
        if (fs.existsSync(file)) return file;
    }
    return null;
}

async function loadPortraitImage(name) {
    const localFile = resolvePortraitFile(name);
    if (localFile) {
        if (!avatarCache.has(localFile)) {
            avatarCache.set(localFile, loadImage(localFile).catch(() => null));
        }
        const img = await avatarCache.get(localFile);
        if (img) return { img, isSpriteFallback: false };
    }

    const baseUrl = process.env.BASE_URL;
    if (baseUrl) {
        const url = `${baseUrl}/pp/${encodeURIComponent(name)}.webp`;
        if (!avatarCache.has(url)) {
            avatarCache.set(
                url,
                fetch(url)
                    .then(res => (res.ok ? res.arrayBuffer() : null))
                    .then(buf => (buf ? loadImage(Buffer.from(buf)) : null))
                    .catch(() => null)
            );
        }
        const img = await avatarCache.get(url);
        if (img) return { img, isSpriteFallback: false };
    }

    const info = catalogue[name];
    if (info?.texture) {
        const spriteFile = path.join(SKY_ASSETS_DIR, info.texture);
        if (fs.existsSync(spriteFile)) {
            if (!avatarCache.has(spriteFile)) {
                avatarCache.set(spriteFile, loadImage(spriteFile).catch(() => null));
            }
            const img = await avatarCache.get(spriteFile);
            if (img) return { img, isSpriteFallback: true, info };
        }
    }

    return null;
}

function applyPuffyBulge(sourceCanvas, size, strength = 0.58) {
    const out = createCanvas(size, size);
    const sctx = sourceCanvas.getContext('2d');
    const octx = out.getContext('2d');
    const src = sctx.getImageData(0, 0, size, size).data;
    const dstImg = octx.createImageData(size, size);
    const dst = dstImg.data;
    const cx = size * 0.5;
    const cy = size * 0.62;
    const maxR = size * 0.52;

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const r = Math.hypot(dx, dy);
            let sx = x;
            let sy = y;
            if (r < maxR && r > 0) {
                const nr = r / maxR;
                const factor = Math.pow(nr, 1 - strength) / nr;
                sx = cx + dx * factor;
                sy = cy + dy * (1 + (factor - 1) * 0.45);
            }
            const ix = Math.round(sx);
            const iy = Math.round(sy);
            if (ix >= 0 && ix < size && iy >= 0 && iy < size) {
                const si = (iy * size + ix) * 4;
                const di = (y * size + x) * 4;
                dst[di] = src[si];
                dst[di + 1] = src[si + 1];
                dst[di + 2] = src[si + 2];
                dst[di + 3] = src[si + 3];
            }
        }
    }
    octx.putImageData(dstImg, 0, 0);
    return out;
}

function applyAvatarStatusOverlay(ctx, size, statusId) {
    if (!statusId) return;
    ctx.save();

    if (statusId === 'gourmand') {
        ctx.fillStyle = 'rgba(255, 115, 135, 0.34)';
        ctx.beginPath();
        ctx.ellipse(size * 0.28, size * 0.68, size * 0.13, size * 0.1, 0, 0, Math.PI * 2);
        ctx.ellipse(size * 0.72, size * 0.68, size * 0.13, size * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
    } else if (statusId === 'intoxique') {
        ctx.fillStyle = 'rgba(85, 195, 65, 0.34)';
        ctx.fillRect(0, 0, size, size);
        ctx.strokeStyle = '#2d6a2e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(size * 0.8, size * 0.28, 7, 0, Math.PI * 1.6);
        ctx.stroke();
    } else if (statusId === 'furax') {
        ctx.fillStyle = 'rgba(220, 35, 35, 0.36)';
        ctx.fillRect(0, 0, size, size);
        ctx.strokeStyle = '#ff2a2a';
        ctx.lineWidth = 3;
        const vx = size * 0.78;
        const vy = size * 0.26;
        ctx.beginPath();
        ctx.moveTo(vx - 7, vy - 2); ctx.lineTo(vx - 2, vy - 2); ctx.lineTo(vx - 2, vy - 7);
        ctx.moveTo(vx + 7, vy - 2); ctx.lineTo(vx + 2, vy - 2); ctx.lineTo(vx + 2, vy - 7);
        ctx.moveTo(vx - 7, vy + 2); ctx.lineTo(vx - 2, vy + 2); ctx.lineTo(vx - 2, vy + 7);
        ctx.moveTo(vx + 7, vy + 2); ctx.lineTo(vx + 2, vy + 2); ctx.lineTo(vx + 2, vy + 7);
        ctx.stroke();
    } else if (statusId === 'paralyse') {
        ctx.fillStyle = 'rgba(255, 220, 40, 0.18)';
        ctx.fillRect(0, 0, size, size);
        ctx.strokeStyle = '#ffd60a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(size * 0.2, size * 0.18);
        ctx.lineTo(size * 0.12, size * 0.35);
        ctx.lineTo(size * 0.22, size * 0.35);
        ctx.lineTo(size * 0.14, size * 0.52);
        ctx.moveTo(size * 0.84, size * 0.22);
        ctx.lineTo(size * 0.76, size * 0.38);
        ctx.lineTo(size * 0.86, size * 0.38);
        ctx.lineTo(size * 0.78, size * 0.55);
        ctx.stroke();
    } else if (statusId === 'sommeil') {
        ctx.fillStyle = 'rgba(18, 36, 86, 0.32)';
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = '#e0e7ff';
        ctx.font = `bold ${Math.round(size * 0.18)}px sans-serif`;
        ctx.fillText('Zzz', size * 0.62, size * 0.24);
    } else if (statusId === 'robot') {
        // Désaturation métallique + scanlines cyan
        const imgData = ctx.getImageData(0, 0, size, size);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
            const g = Math.round(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11);
            d[i] = Math.min(255, g);
            d[i + 1] = Math.min(255, g + 8);
            d[i + 2] = Math.min(255, g + 16);
        }
        ctx.putImageData(imgData, 0, 0);
        ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
        for (let y = 0; y < size; y += 6) ctx.fillRect(0, y, size, 2);
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 3;
        ctx.strokeRect(2, 2, size - 4, size - 4);
    } else if (statusId === 'ivre') {
        ctx.fillStyle = 'rgba(255, 105, 135, 0.28)';
        ctx.beginPath();
        ctx.arc(size * 0.32, size * 0.62, size * 0.08, 0, Math.PI * 2);
        ctx.arc(size * 0.68, size * 0.62, size * 0.08, 0, Math.PI * 2);
        ctx.fill();
    } else if (statusId === 'gele') {
        ctx.fillStyle = 'rgba(130, 220, 255, 0.34)';
        ctx.fillRect(0, 0, size, size);
        ctx.strokeStyle = '#e0f7ff';
        ctx.lineWidth = 3;
        ctx.strokeRect(3, 3, size - 6, size - 6);
    } else if (statusId === 'fantome') {
        ctx.fillStyle = 'rgba(155, 93, 229, 0.32)';
        ctx.fillRect(0, 0, size, size);
    }

    ctx.restore();
}

function traceHeartPath(ctx, cx, cy, size) {
    const topY = cy - size * 0.28;
    ctx.beginPath();
    ctx.moveTo(cx, cy + size * 0.48);
    ctx.bezierCurveTo(cx - size * 0.62, cy + size * 0.08, cx - size * 0.6, topY - size * 0.26, cx, topY + size * 0.04);
    ctx.bezierCurveTo(cx + size * 0.6, topY - size * 0.26, cx + size * 0.62, cy + size * 0.08, cx, cy + size * 0.48);
    ctx.closePath();
}

function drawGlitterStar(ctx, cx, cy, r, fill) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.35;
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawSinglePortraitCanvas(loaded, size) {
    const { img, isSpriteFallback, info } = loaded;
    const base = createCanvas(size, size);
    const bctx = base.getContext('2d');
    const padTop = Math.round(size * 0.28);
    const availH = size - padTop;

    if (isSpriteFallback && info) {
        const dirs = Math.max(1, info.directions || 1);
        const dir = dirs >= 7 ? 6 : 0;
        const col = dir % info.columns;
        const row = Math.floor(dir / info.columns);
        const sx = col * info.frameWidth;
        const sy = row * info.frameHeight;
        const scale = Math.min(size / info.frameWidth, availH / info.frameHeight);
        const drawW = Math.round(info.frameWidth * scale);
        const drawH = Math.round(info.frameHeight * scale);
        const dx = Math.round((size - drawW) / 2);
        const dy = size - drawH;
        bctx.imageSmoothingEnabled = false;
        bctx.drawImage(img, sx, sy, info.frameWidth, info.frameHeight, dx, dy, drawW, drawH);
        drawSantaHat(bctx, { cx: size / 2, topY: dy + Math.round(drawH * 0.08), width: Math.round(drawW * 0.72), tilt: 1 });
    } else {
        const scale = Math.min(size / img.width, availH / img.height);
        const drawW = Math.round(img.width * scale);
        const drawH = Math.round(img.height * scale);
        const dx = Math.round((size - drawW) / 2);
        const dy = size - drawH;
        bctx.drawImage(img, dx, dy, drawW, drawH);
        drawSantaHat(bctx, { cx: size / 2, topY: dy + Math.round(drawH * 0.05), width: Math.round(drawW * 0.54), tilt: 1 });
    }
    return base;
}

async function renderAvatarWithSantaHat(name, size = 128, statusId = null, partnerName = null) {
    const loaded = await loadPortraitImage(name);
    if (!loaded) return null;

    const base = drawSinglePortraitCanvas(loaded, size);

    if (statusId === 'amoureux') {
        const partnerLoaded = partnerName ? await loadPortraitImage(partnerName) : null;
        const partnerCanvas = partnerLoaded ? drawSinglePortraitCanvas(partnerLoaded, size) : null;
        const out = createCanvas(size, size);
        const octx = out.getContext('2d');

        // Fond rose rêvé + découpe en cœur too much
        octx.save();
        traceHeartPath(octx, size / 2, size * 0.5, size * 0.94);
        octx.clip();
        const bg = octx.createRadialGradient(size / 2, size * 0.45, 6, size / 2, size * 0.5, size * 0.6);
        bg.addColorStop(0, '#ffe3f1');
        bg.addColorStop(1, '#ff70a6');
        octx.fillStyle = bg;
        octx.fillRect(0, 0, size, size);

        if (partnerCanvas) {
            const half = Math.round(size * 0.62);
            octx.drawImage(base, Math.round(size * 0.04), Math.round(size * 0.24), half, half);
            octx.drawImage(partnerCanvas, Math.round(size * 0.34), Math.round(size * 0.24), half, half);
        } else {
            const sub = Math.round(size * 0.78);
            octx.drawImage(base, Math.round((size - sub) / 2), Math.round(size * 0.16), sub, sub);
        }
        octx.restore();

        // Double bordure cœur rose flashy
        octx.save();
        traceHeartPath(octx, size / 2, size * 0.5, size * 0.94);
        octx.strokeStyle = '#ff1f7a';
        octx.lineWidth = Math.max(5, Math.round(size * 0.065));
        octx.stroke();
        octx.strokeStyle = '#ffb3d1';
        octx.lineWidth = Math.max(2, Math.round(size * 0.025));
        octx.stroke();
        octx.restore();

        // Paillettes / étincelles partout autour du cœur
        const sparkles = [
            [0.14, 0.2, 6, '#ffffff'], [0.86, 0.2, 6, '#fff0f6'],
            [0.1, 0.52, 4.5, '#ffd166'], [0.9, 0.52, 4.5, '#ffd166'],
            [0.5, 0.16, 5, '#ffffff'], [0.24, 0.78, 4.5, '#ffffff'],
            [0.76, 0.78, 4.5, '#ffd166'], [0.5, 0.92, 5.5, '#ffffff'],
        ];
        for (const [rx, ry, r, col] of sparkles) {
            drawGlitterStar(octx, size * rx, size * ry, r * (size / 128), col);
        }
        return out.toBuffer('image/png');
    }

    const out = createCanvas(size, size);
    const octx = out.getContext('2d');
    octx.save();
    if (statusId === 'gourmand') {
        const bulged = applyPuffyBulge(base, size, 0.42);
        octx.translate(size / 2, size / 2);
        octx.scale(1.32, 0.96);
        octx.drawImage(bulged, -size / 2, -size / 2);
    } else if (statusId === 'mini') {
        const mini = Math.round(size * 0.46);
        octx.drawImage(base, Math.round((size - mini) / 2), size - mini, mini, mini);
    } else if (statusId === 'sommeil') {
        octx.translate(size / 2, size / 2);
        octx.rotate(Math.PI / 2);
        octx.drawImage(base, -size / 2, -size / 2);
    } else if (statusId === 'ivre') {
        octx.translate(size / 2, size / 2);
        octx.rotate(-0.18);
        octx.drawImage(base, -size / 2, -size / 2);
    } else if (statusId === 'fantome') {
        octx.globalAlpha = 0.62;
        octx.drawImage(base, 0, 0);
    } else {
        octx.drawImage(base, 0, 0);
    }
    octx.restore();

    applyAvatarStatusOverlay(octx, size, statusId);
    return out.toBuffer('image/png');
}

module.exports = {
    drawSantaHat,
    resolvePortraitFile,
    renderAvatarWithSantaHat,
};
