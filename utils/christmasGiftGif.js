const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const { drawSantaHat } = require('./christmasHat.js');

const SKY_ASSETS_DIR = fs.existsSync(path.join(__dirname, '../resources/pom/characters.json'))
    ? path.join(__dirname, '../resources/pom')
    : path.join(__dirname, '../activity/assets/sky');
const catalogue = require(path.join(SKY_ASSETS_DIR, 'characters.json'));
const WIDTH = 520;
const HEIGHT = 280;
const TOTAL_FRAMES = 34;
const FRAME_DELAY_MS = 85;
const FINAL_FRAME_DELAY_MS = 1500;
const GROUND_Y = 220;

const spriteCache = new Map();
const headBoundsCache = new Map();

// Directions dans les spritesheets Sky : 0=gauche, 4=droite, 5=bas-droite, 6=face, 7=bas-gauche
const DIR_LEFT = 0;
const DIR_RIGHT = 4;
const DIR_DOWN_RIGHT = 5;
const DIR_FRONT = 6;
const DIR_DOWN_LEFT = 7;

async function loadCharacterSprite(name) {
    const info = catalogue[name];
    if (!info || !info.texture) return null;
    const file = path.join(SKY_ASSETS_DIR, info.texture);
    if (!spriteCache.has(file)) {
        spriteCache.set(file, loadImage(file).catch(() => null));
    }
    const image = await spriteCache.get(file);
    return image ? { image, info } : null;
}

function getSpriteFrameRect(info, pose, direction) {
    const dirs = Math.max(1, info.directions || 1);
    const dir = direction % dirs;
    const maxPose = Math.max(0, Math.floor((info.frames || 1) / dirs) - 1);
    const clampedPose = Math.max(0, Math.min(maxPose, pose));
    const frameIndex = clampedPose * dirs + dir;
    const col = frameIndex % info.columns;
    const row = Math.floor(frameIndex / info.columns);
    return {
        sx: col * info.frameWidth,
        sy: row * info.frameHeight,
        sw: info.frameWidth,
        sh: info.frameHeight,
    };
}

function computeSpriteDrawSize(info) {
    const desiredHeight = Math.max(72, Math.min(108, Math.round((info.height || 1.7) * 54)));
    const scale = desiredHeight / info.frameHeight;
    let drawW = Math.round(info.frameWidth * scale);
    let drawH = desiredHeight;
    if (drawW > 110) {
        const clamp = 110 / drawW;
        drawW = 110;
        drawH = Math.round(drawH * clamp);
    }
    return { drawW, drawH };
}

function detectHeadBounds(image, info, { sx, sy, sw, sh }) {
    const key = `${info.texture}:${sx}:${sy}:${sw}:${sh}`;
    if (headBoundsCache.has(key)) return headBoundsCache.get(key);

    const probe = createCanvas(sw, sh);
    const pctx = probe.getContext('2d');
    pctx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
    const { data } = pctx.getImageData(0, 0, sw, sh);

    let minY = sh;
    for (let py = 0; py < sh; py++) {
        let found = false;
        for (let px = 0; px < sw; px++) {
            if (data[(py * sw + px) * 4 + 3] > 24) {
                minY = py;
                found = true;
                break;
            }
        }
        if (found) break;
    }

    if (minY >= sh) {
        const fallback = { minY: 0, centerX: sw / 2, width: sw * 0.55 };
        headBoundsCache.set(key, fallback);
        return fallback;
    }

    const bandEnd = Math.min(sh - 1, minY + Math.max(4, Math.round(sh * 0.22)));
    let minX = sw;
    let maxX = 0;
    for (let py = minY; py <= bandEnd; py++) {
        for (let px = 0; px < sw; px++) {
            if (data[(py * sw + px) * 4 + 3] > 24) {
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
            }
        }
    }

    const bounds = {
        minY,
        centerX: (minX + maxX) / 2,
        width: Math.max(6, maxX - minX + 1),
    };
    headBoundsCache.set(key, bounds);
    return bounds;
}

function drawCharacterSprite(ctx, sprite, { x, y, pose, direction, flipX = false, hop = 0, hatTilt = 1 }) {
    if (!sprite) return;
    const { image, info } = sprite;
    const { sx, sy, sw, sh } = getSpriteFrameRect(info, pose, direction);
    const { drawW, drawH } = computeSpriteDrawSize(info);
    const head = detectHeadBounds(image, info, { sx, sy, sw, sh });

    // Ombre au sol
    ctx.save();
    ctx.fillStyle = 'rgba(20, 42, 74, 0.24)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, Math.max(18, drawW * 0.36), 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(x, y - hop);
    if (flipX && (info.directions || 1) === 1) {
        ctx.scale(-1, 1);
    }
    ctx.drawImage(image, sx, sy, sw, sh, -drawW / 2, -drawH, drawW, drawH);
    ctx.restore();

    const scaleX = drawW / sw;
    const scaleY = drawH / sh;
    const headCenterOffset = (head.centerX - sw / 2) * scaleX * (flipX && (info.directions || 1) === 1 ? -1 : 1);
    const hatCx = x + headCenterOffset;
    const hatTopY = (y - hop) - drawH + head.minY * scaleY;
    const hatWidth = Math.max(16, Math.min(34, head.width * scaleX * 0.95));

    drawSantaHat(ctx, { cx: hatCx, topY: hatTopY, width: hatWidth, tilt: hatTilt });
}

function drawStar(ctx, cx, cy, outerR, innerR, points, fill) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = (i * Math.PI) / points - Math.PI / 2;
        const px = cx + Math.cos(angle) * r;
        const py = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawVectorBackground(ctx, frameIndex) {
    // Ciel nocturne hivernal
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#091326');
    sky.addColorStop(0.55, '#162b4d');
    sky.addColorStop(1, '#264978');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Lune douce
    ctx.save();
    const moonGlow = ctx.createRadialGradient(445, 48, 8, 445, 48, 46);
    moonGlow.addColorStop(0, 'rgba(255, 244, 196, 0.45)');
    moonGlow.addColorStop(1, 'rgba(255, 244, 196, 0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(445, 48, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.arc(445, 48, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#112340';
    ctx.beginPath();
    ctx.arc(452, 43, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Étoiles scintillantes
    const stars = [
        [45, 34, 3], [92, 58, 2], [148, 26, 3.5], [202, 48, 2],
        [275, 24, 3], [326, 52, 2.5], [385, 30, 3], [492, 74, 2]
    ];
    stars.forEach(([sx, sy, r], idx) => {
        const twinkle = 0.55 + 0.45 * Math.sin(frameIndex * 0.45 + idx * 1.3);
        ctx.save();
        ctx.globalAlpha = twinkle;
        drawStar(ctx, sx, sy, r * 1.6, r * 0.5, 4, '#fff8d6');
        ctx.restore();
    });

    // Collines enneigées lointaines
    ctx.fillStyle = '#89a7c9';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.quadraticCurveTo(95, 162, 200, 190);
    ctx.quadraticCurveTo(330, 148, 440, 186);
    ctx.quadraticCurveTo(490, 174, WIDTH, 188);
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#b9d1ea';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.quadraticCurveTo(130, 178, 270, 198);
    ctx.quadraticCurveTo(400, 176, WIDTH, 198);
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Lampadaire chaleureux à gauche
    ctx.save();
    ctx.fillStyle = '#2d3748';
    ctx.fillRect(52, 108, 5, 106);
    ctx.fillRect(46, 209, 17, 6);
    ctx.fillRect(44, 104, 21, 5);
    const lanternGlow = ctx.createRadialGradient(54.5, 94, 3, 54.5, 94, 36);
    lanternGlow.addColorStop(0, 'rgba(255, 214, 102, 0.75)');
    lanternGlow.addColorStop(1, 'rgba(255, 214, 102, 0)');
    ctx.fillStyle = lanternGlow;
    ctx.beginPath();
    ctx.arc(54.5, 94, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.roundRect(47, 84, 15, 20, 3);
    ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.moveTo(43, 85);
    ctx.lineTo(54.5, 75);
    ctx.lineTo(66, 85);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Sol enneigé au premier plan
    const snow = ctx.createLinearGradient(0, GROUND_Y - 14, 0, HEIGHT);
    snow.addColorStop(0, '#f4f9ff');
    snow.addColorStop(1, '#cfe1f5');
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y - 6);
    ctx.quadraticCurveTo(WIDTH * 0.5, GROUND_Y - 18, WIDTH, GROUND_Y - 4);
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Sapin de Noël vectoriel au centre-arrière
    drawChristmasTree(ctx, 260, GROUND_Y - 10, frameIndex);
}

function drawChristmasTree(ctx, cx, baseY, frameIndex) {
    ctx.save();
    // Ombre du sapin
    ctx.fillStyle = 'rgba(20, 42, 74, 0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, 42, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tronc
    ctx.fillStyle = '#6b4226';
    ctx.fillRect(cx - 8, baseY - 18, 16, 20);

    // 3 étages de branches
    const tiers = [
        { topY: baseY - 82, bottomY: baseY - 16, halfW: 46, color: '#1b5e3a' },
        { topY: baseY - 116, bottomY: baseY - 52, halfW: 36, color: '#227247' },
        { topY: baseY - 148, bottomY: baseY - 90, halfW: 25, color: '#2a8754' },
    ];
    for (const tier of tiers) {
        ctx.fillStyle = tier.color;
        ctx.beginPath();
        ctx.moveTo(cx, tier.topY);
        ctx.lineTo(cx + tier.halfW, tier.bottomY);
        ctx.quadraticCurveTo(cx, tier.bottomY + 6, cx - tier.halfW, tier.bottomY);
        ctx.closePath();
        ctx.fill();
    }

    // Guirlande dorée
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 17, baseY - 104);
    ctx.quadraticCurveTo(cx + 2, baseY - 92, cx + 22, baseY - 98);
    ctx.moveTo(cx - 28, baseY - 68);
    ctx.quadraticCurveTo(cx, baseY - 53, cx + 31, baseY - 62);
    ctx.stroke();

    // Boules de Noël clignotantes doucement
    const ornaments = [
        [-10, -110, '#ef476f'], [11, -100, '#ffd166'], [-18, -74, '#4cc9f0'],
        [4, -64, '#ef476f'], [21, -70, '#ffd166'], [-26, -34, '#ffd166'],
        [-4, -30, '#4cc9f0'], [22, -32, '#ef476f'],
    ];
    ornaments.forEach(([ox, oy, color], i) => {
        const pulse = 3.2 + 0.6 * Math.sin(frameIndex * 0.35 + i);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx + ox, baseY + oy, pulse, 0, Math.PI * 2);
        ctx.fill();
    });

    // Étoile au sommet
    drawStar(ctx, cx, baseY - 152, 10, 4.5, 5, '#ffd166');
    ctx.restore();
}

function drawGiftBox(ctx, x, y, { scale = 1, shake = 0, openProgress = 0 } = {}) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(shake);
    ctx.scale(scale, scale);

    // Ombre
    ctx.fillStyle = 'rgba(20, 42, 74, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 18, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Corps de la boîte
    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.roundRect(-14, -22, 28, 22, 3);
    ctx.fill();

    // Ruban vertical
    ctx.fillStyle = '#fcbf49';
    ctx.fillRect(-3, -22, 6, 22);

    // Couvercle (s'envole quand openProgress > 0)
    ctx.save();
    const lidLift = openProgress * 22;
    const lidRot = -openProgress * 0.65;
    ctx.translate(-openProgress * 12, -23 - lidLift);
    ctx.rotate(lidRot);
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.roundRect(-16, -6, 32, 8, 2);
    ctx.fill();
    ctx.fillStyle = '#fcbf49';
    ctx.fillRect(-3, -6, 6, 8);
    // Nœud du ruban
    ctx.strokeStyle = '#fcbf49';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(-5, -8, 5, 3, -0.35, 0, Math.PI * 2);
    ctx.ellipse(5, -8, 5, 3, 0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
}

function drawCategoryIcon(ctx, category, cx, cy, pulse) {
    ctx.save();
    ctx.translate(cx, cy);

    // Halo doré derrière l'objet
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 26 + pulse * 3);
    aura.addColorStop(0, 'rgba(255, 224, 130, 0.9)');
    aura.addColorStop(1, 'rgba(255, 224, 130, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();

    if (category === 'potion') {
        ctx.fillStyle = '#a8dadc';
        ctx.beginPath();
        ctx.arc(0, 4, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2ec4b6';
        ctx.beginPath();
        ctx.arc(0, 6, 8, 0, Math.PI);
        ctx.fill();
        ctx.fillStyle = '#e0fbfc';
        ctx.fillRect(-4, -10, 8, 6);
        ctx.fillStyle = '#b07d4f';
        ctx.fillRect(-3, -14, 6, 4);
    } else if (category === 'food') {
        ctx.fillStyle = '#f8f9fa';
        ctx.beginPath();
        ctx.ellipse(0, 6, 15, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f4a261';
        ctx.beginPath();
        ctx.arc(0, 2, 10, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-4, -10);
        ctx.quadraticCurveTo(-7, -14, -3, -18);
        ctx.moveTo(4, -10);
        ctx.quadraticCurveTo(7, -14, 3, -18);
        ctx.stroke();
    } else if (category === 'quartz') {
        ctx.fillStyle = '#4cc9f0';
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(11, -3);
        ctx.lineTo(7, 13);
        ctx.lineTo(-7, 13);
        ctx.lineTo(-11, -3);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#caf0f8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    } else if (category === 'accessory') {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 2, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ef476f';
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(5, -8);
        ctx.lineTo(0, -3);
        ctx.lineTo(-5, -8);
        ctx.closePath();
        ctx.fill();
    } else if (category === 'book') {
        ctx.fillStyle = '#8d2b2b';
        ctx.beginPath();
        ctx.roundRect(-11, -12, 22, 24, 2);
        ctx.fill();
        ctx.fillStyle = '#fcbf49';
        ctx.fillRect(-11, -12, 4, 24);
        ctx.fillStyle = '#fff3d6';
        ctx.fillRect(-3, -7, 10, 4);
    } else if (category === 'key') {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(-6, -2, 6, 0, Math.PI * 2);
        ctx.moveTo(0, -2);
        ctx.lineTo(13, -2);
        ctx.moveTo(9, -2);
        ctx.lineTo(9, 4);
        ctx.moveTo(13, -2);
        ctx.lineTo(13, 4);
        ctx.stroke();
    } else {
        drawStar(ctx, 0, 0, 14, 6, 5, '#ffd166');
    }

    ctx.restore();
}

function drawSnowflakes(ctx, frameIndex) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 26; i++) {
        const seedX = (i * 73 + 19) % WIDTH;
        const speed = 2.6 + (i % 4) * 0.9;
        const sway = Math.sin(frameIndex * 0.28 + i) * 7;
        const x = (seedX + sway + WIDTH) % WIDTH;
        const y = ((i * 29 + frameIndex * speed) % (HEIGHT - 30));
        const r = 1.4 + (i % 3) * 0.7;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawRevealBanner(ctx, giverName, receiverName, giftName) {
    ctx.save();
    const bx = 24;
    const by = HEIGHT - 54;
    const bw = WIDTH - 48;
    const bh = 44;

    ctx.fillStyle = 'rgba(9, 19, 38, 0.88)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 10);
    ctx.fill();

    ctx.strokeStyle = '#fcbf49';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`${giverName} offre à ${receiverName} :`, WIDTH / 2, by + 14);

    let title = giftName;
    ctx.font = 'bold 15px sans-serif';
    while (ctx.measureText(title).width > bw - 28 && title.length > 8) {
        title = title.slice(0, -2) + '…';
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, WIDTH / 2, by + 31);
    ctx.restore();
}

function drawSparkles(ctx, cx, cy, progress) {
    ctx.save();
    const count = 10;
    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + progress * 0.6;
        const dist = 12 + progress * 38;
        const sx = cx + Math.cos(angle) * dist;
        const sy = cy + Math.sin(angle) * dist - progress * 10;
        const alpha = Math.max(0, 1 - progress * 0.85);
        ctx.globalAlpha = alpha;
        drawStar(ctx, sx, sy, 4.5, 1.8, 4, i % 2 === 0 ? '#ffd166' : '#ffffff');
    }
    ctx.restore();
}

async function renderChristmasGiftGif({ giverName, receiverName, gift }) {
    const [giverSprite, receiverSprite] = await Promise.all([
        loadCharacterSprite(giverName),
        loadCharacterSprite(receiverName),
    ]);

    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    const gif = GIFEncoder();

    for (let f = 0; f < TOTAL_FRAMES; f++) {
        if (f % 4 === 0) await new Promise(setImmediate);

        drawVectorBackground(ctx, f);

        // Phase 0..9 : le donneur marche vers le centre
        // Phase 10..15 : remise du cadeau
        // Phase 16..20 : le cadeau tremble
        // Phase 21..33 : ouverture + révélation de l'objet
        const walkT = Math.min(1, f / 9);
        const giverX = Math.round(115 + walkT * 95);
        const receiverX = 385;

        const giverRun = giverSprite?.info?.run?.length ? giverSprite.info.run : [0];
        const giverIdle = giverSprite?.info?.idle?.length ? giverSprite.info.idle : [0];
        const receiverIdle = receiverSprite?.info?.idle?.length ? receiverSprite.info.idle : [0];

        const giverWalking = f < 10;
        const giverPose = giverWalking ? giverRun[f % giverRun.length] : giverIdle[0];
        const giverDir = giverWalking ? DIR_RIGHT : (f >= 22 ? DIR_DOWN_RIGHT : DIR_RIGHT);
        const giverHop = f >= 23 && f <= 29 ? Math.abs(Math.sin((f - 23) * 0.9)) * 7 : 0;

        const receiverDir = f >= 24 ? DIR_DOWN_LEFT : DIR_LEFT;
        const receiverHop = f >= 22 && f <= 30 ? Math.abs(Math.sin((f - 22) * 0.85)) * 10 : 0;

        drawCharacterSprite(ctx, giverSprite, {
            x: giverX,
            y: GROUND_Y,
            pose: giverPose,
            direction: giverDir,
            hop: giverHop,
            hatTilt: -1,
        });

        drawCharacterSprite(ctx, receiverSprite, {
            x: receiverX,
            y: GROUND_Y,
            pose: receiverIdle[0],
            direction: receiverDir,
            hop: receiverHop,
            hatTilt: 1,
        });

        // Position et état du cadeau
        let giftX = giverX + 28;
        let giftY = GROUND_Y - 4;
        let shake = 0;
        let openProgress = 0;

        if (f >= 10 && f <= 15) {
            const handoffT = (f - 10) / 5;
            giftX = Math.round(238 + handoffT * 94);
            giftY = Math.round(GROUND_Y - 4 - Math.sin(handoffT * Math.PI) * 18);
        } else if (f >= 16 && f <= 20) {
            giftX = 332;
            shake = Math.sin((f - 16) * 2.2) * 0.14;
        } else if (f >= 21) {
            giftX = 332;
            openProgress = Math.min(1, (f - 21) / 3);
        }

        drawGiftBox(ctx, giftX, giftY, { shake, openProgress });

        if (f >= 21 && f <= 28) {
            drawSparkles(ctx, giftX, giftY - 28, (f - 21) / 7);
        }

        if (f >= 22) {
            const floatY = giftY - 46 - Math.sin((f - 22) * 0.35) * 3;
            drawCategoryIcon(ctx, gift.category, giftX, floatY, Math.sin(f * 0.5));
        }

        drawSnowflakes(ctx, f);

        if (f >= 22) {
            drawRevealBanner(ctx, giverName, receiverName, gift.name);
        }

        const { data } = ctx.getImageData(0, 0, WIDTH, HEIGHT);
        const palette = quantize(data, 256);
        const index = applyPalette(data, palette);
        const delay = f === TOTAL_FRAMES - 1 ? FINAL_FRAME_DELAY_MS : FRAME_DELAY_MS;
        gif.writeFrame(index, WIDTH, HEIGHT, { palette, delay, repeat: 0 });
    }

    gif.finish();
    return Buffer.from(gif.bytes());
}

module.exports = {
    renderChristmasGiftGif,
    loadCharacterSprite,
    getSpriteFrameRect,
};
