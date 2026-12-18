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

/**
 * Dessine un bonnet de Noël vectoriel centré horizontalement sur (cx, topY).
 * topY correspond au sommet de la tête du personnage.
 */
function drawSantaHat(ctx, { cx, topY, width = 24, tilt = 1 } = {}) {
    const w = Math.max(14, width);
    const h = w * 0.85;
    const brimH = Math.max(4, w * 0.24);
    const baseY = topY + brimH * 0.35;

    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(tilt < 0 ? -1 : 1, 1);

    // Cône rouge recourbé vers la droite
    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, 0);
    ctx.quadraticCurveTo(-w * 0.15, -h * 0.95, w * 0.22, -h * 0.98);
    ctx.quadraticCurveTo(w * 0.56, -h * 0.96, w * 0.62, -h * 0.32);
    ctx.quadraticCurveTo(w * 0.46, -h * 0.48, w * 0.42, 0);
    ctx.closePath();
    ctx.fill();

    // Ombre légère sur le côté droit du bonnet
    ctx.fillStyle = 'rgba(110, 12, 18, 0.26)';
    ctx.beginPath();
    ctx.moveTo(w * 0.08, -h * 0.86);
    ctx.quadraticCurveTo(w * 0.52, -h * 0.86, w * 0.62, -h * 0.32);
    ctx.quadraticCurveTo(w * 0.46, -h * 0.48, w * 0.42, 0);
    ctx.lineTo(w * 0.14, 0);
    ctx.closePath();
    ctx.fill();

    // Bordure blanche duveteuse
    ctx.fillStyle = '#f8fbff';
    ctx.beginPath();
    ctx.roundRect(-w * 0.54, -brimH * 0.55, w * 1.08, brimH, brimH * 0.5);
    ctx.fill();

    ctx.strokeStyle = 'rgba(180, 200, 224, 0.65)';
    ctx.lineWidth = Math.max(0.8, w * 0.03);
    ctx.stroke();

    // Pompon blanc au bout du bonnet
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

async function renderAvatarWithSantaHat(name, size = 128) {
    const loaded = await loadPortraitImage(name);
    if (!loaded) return null;

    const { img, isSpriteFallback, info } = loaded;
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');

    // Espace en haut pour que le bonnet ne soit pas coupé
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

        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, sx, sy, info.frameWidth, info.frameHeight, dx, dy, drawW, drawH);
        drawSantaHat(ctx, {
            cx: size / 2,
            topY: dy + Math.round(drawH * 0.08),
            width: Math.round(drawW * 0.72),
            tilt: 1,
        });
        return canvas.toBuffer('image/png');
    }

    const scale = Math.min(size / img.width, availH / img.height);
    const drawW = Math.round(img.width * scale);
    const drawH = Math.round(img.height * scale);
    const dx = Math.round((size - drawW) / 2);
    const dy = size - drawH;

    ctx.drawImage(img, dx, dy, drawW, drawH);
    drawSantaHat(ctx, {
        cx: size / 2,
        topY: dy + Math.round(drawH * 0.05),
        width: Math.round(drawW * 0.54),
        tilt: 1,
    });

    return canvas.toBuffer('image/png');
}

module.exports = {
    drawSantaHat,
    resolvePortraitFile,
    renderAvatarWithSantaHat,
};
