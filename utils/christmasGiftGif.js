const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const { drawSantaHat } = require('./christmasHat.js');
const { getAppreciation } = require('./christmasItems.js');

const SKY_ASSETS_DIR = fs.existsSync(path.join(__dirname, '../resources/pom/characters.json'))
    ? path.join(__dirname, '../resources/pom')
    : path.join(__dirname, '../activity/assets/sky');
const catalogue = require(path.join(SKY_ASSETS_DIR, 'characters.json'));

const WIDTH = 520;
const HEIGHT = 280;
const TOTAL_FRAMES = 38;
const FRAME_DELAY_MS = 85;
const FINAL_FRAME_DELAY_MS = 1600;
const FLOOR_Y = 216;
const RUG_Y = 218;

const DIR_LEFT = 0;
const DIR_RIGHT = 4;
const DIR_DOWN_RIGHT = 5;
const DIR_FRONT = 6;

const spriteCache = new Map();
const headBoundsCache = new Map();
const fxCache = new Map();
const tintBufferCanvas = createCanvas(1, 1);
const ICON_SHEET_PATH = path.join(__dirname, '../resources/pom/h_icon1.png');
const BG_IMAGE_PATH = path.join(__dirname, '../resources/pom/christmas-bg.png');
const FIRE_SHEET_PATH = path.join(__dirname, '../resources/pom/christmas-fx/fire.png');
const FX_DIR = path.join(__dirname, '../resources/pom/christmas-fx');
const FX_COLS = 4;
const FX_ROWS = 3;
const FX_CELL = 128;
const FX_FRAMES = FX_COLS * FX_ROWS;
const ADDITIVE_FX = new Set(['ragna', 'fire_beam', 'wind_storm', 'saint', 'crest', 'heal', 'silver_thorn']);
let iconSheetPromise = null;
let bgImagePromise = null;
let fireSheetPromise = null;

async function loadBgImage() {
    if (!fs.existsSync(BG_IMAGE_PATH)) return null;
    if (!bgImagePromise) bgImagePromise = loadImage(BG_IMAGE_PATH).catch(() => null);
    return bgImagePromise;
}

async function loadFireSheet() {
    if (!fs.existsSync(FIRE_SHEET_PATH)) return null;
    if (!fireSheetPromise) fireSheetPromise = loadImage(FIRE_SHEET_PATH).catch(() => null);
    return fireSheetPromise;
}

async function loadFxSheet(key) {
    if (!key) return null;
    const file = path.join(FX_DIR, `${key}.png`);
    if (!fs.existsSync(file)) return null;
    if (!fxCache.has(file)) {
        fxCache.set(file, loadImage(file).catch(() => null));
    }
    return fxCache.get(file);
}

async function loadIconSheet() {
    if (!fs.existsSync(ICON_SHEET_PATH)) return null;
    if (!iconSheetPromise) {
        iconSheetPromise = loadImage(ICON_SHEET_PATH).catch(() => null);
    }
    return iconSheetPromise;
}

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

const PIXELS_PER_METER = 52;

function computeSpriteDrawSize(info) {
    const scale = (info.pixelScale || 0.02) * PIXELS_PER_METER;
    return {
        drawW: Math.max(16, Math.round(info.frameWidth * scale)),
        drawH: Math.max(24, Math.round(info.frameHeight * scale)),
    };
}

function detectHeadBounds(image, info, { sx, sy, sw, sh }) {
    const key = `${info.texture}:${sx}:${sy}:${sw}:${sh}`;
    if (headBoundsCache.has(key)) return headBoundsCache.get(key);

    const probe = createCanvas(sw, sh);
    const pctx = probe.getContext('2d');
    pctx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
    const { data } = pctx.getImageData(0, 0, sw, sh);

    let minY = sh;
    let maxY = sh - 1;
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
    for (let py = sh - 1; py >= minY; py--) {
        let found = false;
        for (let px = 0; px < sw; px++) {
            if (data[(py * sw + px) * 4 + 3] > 24) {
                maxY = py;
                found = true;
                break;
            }
        }
        if (found) break;
    }

    if (minY >= sh) {
        const fallback = { minY: 0, maxY: sh - 1, centerX: sw / 2, width: sw * 0.55 };
        headBoundsCache.set(key, fallback);
        return fallback;
    }

    const bodyH = Math.max(1, maxY - minY + 1);
    const bandEnd = Math.min(maxY, minY + Math.max(4, Math.round(bodyH * 0.24)));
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

    const bounds = { minY, maxY, centerX: (minX + maxX) / 2, width: Math.max(6, maxX - minX + 1) };
    headBoundsCache.set(key, bounds);
    return bounds;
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

function drawCharacterSprite(ctx, sprite, {
    x, y, pose, direction, hop = 0, hatTilt = 1,
    scaleX = 1, scaleY = 1, bellyScaleX = 1, rotate = 0, alpha = 1,
    tint = null,
}) {
    if (!sprite) return null;
    const { image, info } = sprite;
    const { sx, sy, sw, sh } = getSpriteFrameRect(info, pose, direction);
    const { drawW, drawH } = computeSpriteDrawSize(info);
    const head = detectHeadBounds(image, info, { sx, sy, sw, sh });

    const sX = (drawW / sw) * scaleX;
    const sY = (drawH / sh) * scaleY;
    const bottomPad = (sh - 1 - head.maxY) * (drawH / sh);
    const anchorY = -drawH + bottomPad;

    ctx.save();
    ctx.fillStyle = 'rgba(30, 14, 8, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, Math.max(18, head.width * sX * 0.65), 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = false;
    ctx.translate(x, y - hop);
    if (rotate) ctx.rotate(rotate);
    ctx.scale(bellyScaleX > 1.02 ? 1 : scaleX, scaleY);

    if (bellyScaleX > 1.02) {
        // Dessin par tranches horizontales : tête gonflée + ventre très exagéré
        const bodyStart = head.minY;
        const bodySpan = Math.max(1, head.maxY - head.minY + 1);
        for (let py = 0; py < sh; py++) {
            const rel = (py - bodyStart) / bodySpan;
            let rowStretch = 1;
            if (rel >= 0 && rel < 0.38) {
                rowStretch = 1 + (scaleX - 1) * Math.sin((rel / 0.38) * Math.PI);
            } else if (rel >= 0.38 && rel <= 0.92) {
                rowStretch = 1 + (bellyScaleX - 1) * Math.sin(((rel - 0.38) / 0.54) * Math.PI);
            }
            const rw = drawW * rowStretch;
            const rh = drawH / sh + 0.5;
            const dy = anchorY + (py / sh) * drawH;
            ctx.drawImage(image, sx, sy + py, sw, 1, -rw / 2, dy, rw, rh);
        }
    } else if (tint) {
        // Teinte uniquement les pixels opaques du sprite sur un canvas transparent (jamais un rectangle)
        tintBufferCanvas.width = sw;
        tintBufferCanvas.height = sh;
        const tctx = tintBufferCanvas.getContext('2d');
        tctx.clearRect(0, 0, sw, sh);
        tctx.globalCompositeOperation = 'source-over';
        tctx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
        tctx.globalCompositeOperation = 'source-atop';
        tctx.fillStyle = tint;
        tctx.fillRect(0, 0, sw, sh);
        ctx.drawImage(tintBufferCanvas, 0, 0, sw, sh, -drawW / 2, anchorY, drawW, drawH);
    } else {
        ctx.drawImage(image, sx, sy, sw, sh, -drawW / 2, anchorY, drawW, drawH);
    }
    ctx.restore();

    const bodyDrawH = (head.maxY - head.minY + 1) * sY;
    const faceX = x + (head.centerX - sw / 2) * sX;
    const headTopY = (y - hop) - bodyDrawH;
    const eyeY = headTopY + Math.max(10, Math.round(bodyDrawH * 0.19));
    const eyeSpread = Math.max(5, Math.round(head.width * sX * 0.23));

    if (rotate === 0) {
        const hatWidth = Math.max(14, Math.min(34, head.width * sX * 0.95));
        ctx.save();
        ctx.globalAlpha = alpha;
        drawSantaHat(ctx, { cx: faceX, topY: headTopY, width: hatWidth, tilt: hatTilt });
        ctx.restore();
    }

    return { faceX, headTopY, eyeY, eyeSpread, drawW, drawH };
}

function drawChristmasTree(ctx, cx, baseY, frameIndex) {
    ctx.save();
    ctx.fillStyle = 'rgba(30, 14, 8, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, 42, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5c3419';
    ctx.fillRect(cx - 8, baseY - 18, 16, 20);

    const tiers = [
        { topY: baseY - 82, bottomY: baseY - 16, halfW: 44, color: '#1b5e3a' },
        { topY: baseY - 116, bottomY: baseY - 52, halfW: 34, color: '#227247' },
        { topY: baseY - 148, bottomY: baseY - 90, halfW: 24, color: '#2a8754' },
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

    ctx.strokeStyle = 'rgba(255, 224, 130, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 16, baseY - 104);
    ctx.quadraticCurveTo(cx + 2, baseY - 92, cx + 21, baseY - 98);
    ctx.moveTo(cx - 27, baseY - 68);
    ctx.quadraticCurveTo(cx, baseY - 53, cx + 29, baseY - 62);
    ctx.stroke();

    const ornaments = [
        [-9, -110, '#ef476f'], [10, -100, '#ffd166'], [-17, -74, '#4cc9f0'],
        [4, -64, '#ef476f'], [20, -70, '#ffd166'], [-24, -34, '#ffd166'],
        [-4, -30, '#4cc9f0'], [21, -32, '#ef476f'],
    ];
    ornaments.forEach(([ox, oy, color], i) => {
        const pulse = 3.1 + 0.6 * Math.sin(frameIndex * 0.35 + i);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx + ox, baseY + oy, pulse, 0, Math.PI * 2);
        ctx.fill();
    });

    drawStar(ctx, cx, baseY - 152, 10, 4.5, 5, '#ffd166');
    ctx.restore();
}

function drawCozyLivingRoom(ctx, frameIndex, bgImage = null, fireSheet = null) {
    if (bgImage) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bgImage, 0, 0, WIDTH, HEIGHT);

        // 4 gros flocons organiques dans la fenêtre (x=42..126, y=32..110)
        ctx.save();
        ctx.beginPath();
        ctx.rect(42, 32, 84, 78);
        ctx.clip();
        const flakes = [
            { baseX: 56, speed: 1.5, phase: 0.4, r: 2.6, amp: 5.5, y0: 6 },
            { baseX: 78, speed: 1.15, phase: 2.1, r: 3.1, amp: 4.5, y0: 34 },
            { baseX: 98, speed: 1.8, phase: 4.0, r: 2.1, amp: 6.0, y0: 18 },
            { baseX: 112, speed: 1.3, phase: 5.3, r: 2.8, amp: 4.0, y0: 56 },
        ];
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        for (const fl of flakes) {
            const fx = fl.baseX + Math.sin(frameIndex * 0.24 + fl.phase) * fl.amp;
            const fy = 32 + ((fl.y0 + frameIndex * fl.speed) % 78);
            ctx.beginPath();
            ctx.arc(fx, fy, fl.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        // Vrai feu animé du jeu dans la cheminée (cx=260, base=196)
        const fpX = 260;
        const fpBase = 196;
        const flicker = 0.85 + 0.15 * Math.sin(frameIndex * 0.9);
        const fireGlow = ctx.createRadialGradient(fpX, fpBase - 22, 6, fpX, fpBase - 22, 92 * flicker);
        fireGlow.addColorStop(0, 'rgba(255, 165, 50, 0.34)');
        fireGlow.addColorStop(1, 'rgba(255, 120, 20, 0)');
        ctx.fillStyle = fireGlow;
        ctx.beginPath();
        ctx.arc(fpX, fpBase - 22, 92, 0, Math.PI * 2);
        ctx.fill();

        if (fireSheet) {
            const fIdx = Math.floor(frameIndex / 2) % 4;
            const fw = fireSheet.width / 4;
            const fh = fireSheet.height;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(fireSheet, fIdx * fw, 0, fw, fh, fpX - 28, fpBase - 50, 56, 52);
            ctx.restore();
        }

        // Petites boules scintillantes + étoile sur le sapin texturé du jeu
        const ornaments = [
            [448, 78, '#ef476f'], [468, 86, '#ffd166'], [440, 114, '#4cc9f0'],
            [462, 122, '#ef476f'], [476, 116, '#ffd166'], [436, 150, '#ffd166'],
            [456, 156, '#4cc9f0'], [476, 152, '#ef476f'],
        ];
        ornaments.forEach(([ox, oy, col], i) => {
            const r = 2.8 + 0.6 * Math.sin(frameIndex * 0.35 + i);
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(ox, oy, r, 0, Math.PI * 2);
            ctx.fill();
        });
        drawStar(ctx, 459, 34, 9, 4, 5, '#ffd166');
        ctx.restore();
        return;
    }

    // Mur chaleureux en bois
    const wall = ctx.createLinearGradient(0, 0, 0, FLOOR_Y - 18);
    wall.addColorStop(0, '#432518');
    wall.addColorStop(1, '#6b3e2b');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, WIDTH, FLOOR_Y - 18);

    // Lambris en bois en bas du mur
    ctx.fillStyle = '#3a2015';
    ctx.fillRect(0, FLOOR_Y - 58, WIDTH, 40);
    ctx.fillStyle = '#855138';
    ctx.fillRect(0, FLOOR_Y - 60, WIDTH, 4);

    // Fenêtre sur la nuit enneigée (à gauche)
    ctx.save();
    ctx.fillStyle = '#0e1d38';
    ctx.beginPath();
    ctx.roundRect(42, 32, 84, 78, 6);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.rect(44, 34, 80, 74);
    ctx.clip();
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.arc(104, 54, 9, 0, Math.PI * 2);
    ctx.fill();
    // Quelques gros flocons organiques avec balancement doux
    const flakes = [
        { baseX: 56, speed: 1.5, phase: 0.4, r: 2.6, amp: 5.5, y0: 6 },
        { baseX: 78, speed: 1.15, phase: 2.1, r: 3.1, amp: 4.5, y0: 34 },
        { baseX: 98, speed: 1.8, phase: 4.0, r: 2.1, amp: 6.0, y0: 18 },
        { baseX: 112, speed: 1.3, phase: 5.3, r: 2.8, amp: 4.0, y0: 56 },
    ];
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (const fl of flakes) {
        const fx = fl.baseX + Math.sin(frameIndex * 0.24 + fl.phase) * fl.amp;
        const fy = 32 + ((fl.y0 + frameIndex * fl.speed) % 78);
        ctx.beginPath();
        ctx.arc(fx, fy, fl.r, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#d4a373';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 32, 84, 78);
    ctx.beginPath();
    ctx.moveTo(84, 32); ctx.lineTo(84, 110);
    ctx.moveTo(42, 71); ctx.lineTo(126, 71);
    ctx.stroke();
    ctx.restore();

    // Cheminée chaleureuse derrière les personnages (remplace la guirlande)
    ctx.save();
    const fpX = 260;
    const fpBase = FLOOR_Y - 18;
    // Conduit de cheminée en brique
    ctx.fillStyle = '#5c2d20';
    ctx.fillRect(fpX - 42, 0, 84, fpBase - 78);
    // Corps principal
    ctx.fillStyle = '#733827';
    ctx.fillRect(fpX - 56, fpBase - 82, 112, 82);
    // Légères lignes de briques
    ctx.strokeStyle = 'rgba(35, 14, 8, 0.35)';
    ctx.lineWidth = 1;
    for (let by = fpBase - 70; by < fpBase; by += 12) {
        ctx.beginPath();
        ctx.moveTo(fpX - 56, by); ctx.lineTo(fpX + 56, by);
        ctx.stroke();
    }
    // Manteau en bois
    ctx.fillStyle = '#8d5524';
    ctx.beginPath();
    ctx.roundRect(fpX - 64, fpBase - 90, 128, 12, 3);
    ctx.fill();
    ctx.fillStyle = '#b0703a';
    ctx.fillRect(fpX - 62, fpBase - 89, 124, 3);

    // Deux petites chaussettes de Noël accrochées
    for (const [sx, col] of [[fpX - 44, '#d62828'], [fpX + 38, '#2a8754']]) {
        ctx.fillStyle = col;
        ctx.fillRect(sx, fpBase - 78, 8, 12);
        ctx.beginPath();
        ctx.ellipse(sx + 6, fpBase - 66, 6, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fbff';
        ctx.fillRect(sx - 1, fpBase - 79, 10, 4);
    }

    // Foyer sombre
    ctx.fillStyle = '#1a0c08';
    ctx.beginPath();
    ctx.roundRect(fpX - 30, fpBase - 54, 60, 54, [24, 24, 0, 0]);
    ctx.fill();

    // Halo chaud du feu
    const flicker = 0.85 + 0.15 * Math.sin(frameIndex * 0.9);
    const fireGlow = ctx.createRadialGradient(fpX, fpBase - 22, 6, fpX, fpBase - 22, 82 * flicker);
    fireGlow.addColorStop(0, 'rgba(255, 165, 50, 0.36)');
    fireGlow.addColorStop(1, 'rgba(255, 120, 20, 0)');
    ctx.fillStyle = fireGlow;
    ctx.beginPath();
    ctx.arc(fpX, fpBase - 22, 82, 0, Math.PI * 2);
    ctx.fill();

    // Bûches
    ctx.fillStyle = '#4a2511';
    ctx.fillRect(fpX - 20, fpBase - 11, 40, 7);
    ctx.fillRect(fpX - 15, fpBase - 15, 30, 6);

    // Flammes animées
    const drawFlame = (fx, fw, fh, color, sway) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(fx - fw, fpBase - 10);
        ctx.quadraticCurveTo(fx - fw * 0.6, fpBase - 10 - fh * 0.6, fx + sway, fpBase - 10 - fh);
        ctx.quadraticCurveTo(fx + fw * 0.6, fpBase - 10 - fh * 0.6, fx + fw, fpBase - 10);
        ctx.closePath();
        ctx.fill();
    };
    const s1 = Math.sin(frameIndex * 0.75) * 3;
    const s2 = Math.cos(frameIndex * 0.95) * 2.5;
    drawFlame(fpX, 17, 34 + Math.sin(frameIndex * 0.8) * 4, '#ff5400', s1);
    drawFlame(fpX - 8, 10, 24 + Math.cos(frameIndex * 1.1) * 3, '#ff9e00', -s2);
    drawFlame(fpX + 8, 10, 22 + Math.sin(frameIndex * 1.2) * 3, '#ff9e00', s2);
    drawFlame(fpX, 9, 18 + Math.cos(frameIndex * 0.9) * 3, '#ffe066', s1 * 0.6);
    ctx.restore();

    // Parquet chaleureux
    const floor = ctx.createLinearGradient(0, FLOOR_Y - 18, 0, HEIGHT);
    floor.addColorStop(0, '#7f4f32');
    floor.addColorStop(1, '#58331e');
    ctx.fillStyle = floor;
    ctx.fillRect(0, FLOOR_Y - 18, WIDTH, HEIGHT - (FLOOR_Y - 18));
    ctx.strokeStyle = 'rgba(40, 20, 10, 0.25)';
    ctx.lineWidth = 1;
    for (let y = FLOOR_Y - 4; y < HEIGHT; y += 14) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WIDTH, y);
        ctx.stroke();
    }

    // Tapis festif au centre
    ctx.save();
    ctx.fillStyle = '#8b1e2b';
    ctx.beginPath();
    ctx.ellipse(290, RUG_Y, 138, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fcbf49';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(290, RUG_Y, 128, 23, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Sapin de Noël sur le côté droit
    drawChristmasTree(ctx, 458, FLOOR_Y - 4, frameIndex);
}

function drawGiftBox(ctx, x, y, { scale = 1, shake = 0, openProgress = 0 } = {}) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(shake);
    ctx.scale(scale, scale);

    ctx.fillStyle = 'rgba(30, 14, 8, 0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 18, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.roundRect(-14, -22, 28, 22, 3);
    ctx.fill();

    ctx.fillStyle = '#fcbf49';
    ctx.fillRect(-3, -22, 6, 22);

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
    ctx.strokeStyle = '#fcbf49';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(-5, -8, 5, 3, -0.35, 0, Math.PI * 2);
    ctx.ellipse(5, -8, 5, 3, 0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
}

function drawZoomedItem(ctx, iconSheet, gift, cx, cy, zoomScale, frameIndex) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(zoomScale, zoomScale);

    // Aura étincelante
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
    aura.addColorStop(0, 'rgba(255, 232, 145, 0.95)');
    aura.addColorStop(1, 'rgba(255, 232, 145, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + frameIndex * 0.22;
        const sx = Math.cos(angle) * 24;
        const sy = Math.sin(angle) * 24;
        drawStar(ctx, sx, sy, 4, 1.5, 4, '#fff8d6');
    }

    if (iconSheet && typeof gift?.icon === 'number' && gift.icon > 0) {
        const col = gift.icon % 16;
        const row = Math.floor(gift.icon / 16);
        const size = 38;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(iconSheet, col * 32, row * 32, 32, 32, -size / 2, -size / 2, size, size);
    } else {
        drawStar(ctx, 0, 0, 15, 6.5, 5, '#ffd166');
    }
    ctx.restore();
}

function drawBakedFx(ctx, fxSheet, fxKey, cx, cy, progress, drawSize = 160, passes = 1) {
    if (!fxSheet) return;
    const frameIdx = Math.max(0, Math.min(FX_FRAMES - 1, Math.floor(progress * FX_FRAMES)));
    const col = frameIdx % FX_COLS;
    const row = Math.floor(frameIdx / FX_COLS);
    ctx.save();
    if (ADDITIVE_FX.has(fxKey)) {
        ctx.globalCompositeOperation = 'lighter';
    }
    for (let i = 0; i < passes; i++) {
        ctx.drawImage(
            fxSheet,
            col * FX_CELL, row * FX_CELL, FX_CELL, FX_CELL,
            cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize
        );
    }
    ctx.restore();
}

function drawArtAnimation(ctx, art, fxSheet, cx, cy, progress) {
    const passes = ADDITIVE_FX.has(art.fx) ? 2 : 3;
    drawBakedFx(ctx, fxSheet, art.fx, cx, cy - 58, progress, 320, passes);
}

function drawTwinklingStar(ctx, cx, cy, outerR, innerR, angle, fill) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    drawStar(ctx, 0, 0, outerR, innerR, 4, fill);
    ctx.restore();
}

function drawHeart(ctx, cx, cy, size, fill) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(cx, cy + size * 0.45);
    ctx.bezierCurveTo(cx - size * 0.65, cy, cx - size * 0.6, cy - size * 0.55, cx, cy - size * 0.12);
    ctx.bezierCurveTo(cx + size * 0.6, cy - size * 0.55, cx + size * 0.65, cy, cx, cy + size * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawStatusOverlayOnScene(ctx, statusId, geom, cx, cy, frameIndex, freezeFxSheet = null) {
    if (!statusId) return;
    const faceX = geom?.faceX ?? cx;
    const headTopY = geom?.headTopY ?? (cy - 86);
    const eyeY = geom?.eyeY ?? (cy - 68);
    const eyeSpread = geom?.eyeSpread ?? 7;

    ctx.save();
    if (statusId === 'gele') {
        if (freezeFxSheet) {
            const prog = Math.min(1, (frameIndex - 22) / 14);
            drawBakedFx(ctx, freezeFxSheet, 'freeze', cx, cy - 42, prog, 132);
        } else {
            ctx.fillStyle = 'rgba(135, 225, 255, 0.42)';
            ctx.strokeStyle = '#e0f7ff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(cx - 26, headTopY - 4, 52, (cy - headTopY) + 8, 6);
            ctx.fill();
            ctx.stroke();
        }
    } else if (statusId === 'sommeil') {
        ctx.fillStyle = '#fff8d6';
        ctx.font = 'bold 14px sans-serif';
        const off = ((frameIndex - 22) % 10) * 2.4;
        ctx.fillText('Z', cx + 12, cy - 28 - off);
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('z', cx + 24, cy - 38 - off);
    } else if (statusId === 'paralyse') {
        const j = (frameIndex % 2 === 0) ? 1 : -1;
        ctx.strokeStyle = '#ffd60a';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx - 22 * j, headTopY + 10);
        ctx.lineTo(cx - 30 * j, headTopY + 26);
        ctx.lineTo(cx - 18 * j, headTopY + 26);
        ctx.lineTo(cx - 26 * j, headTopY + 42);
        ctx.stroke();
    } else if (statusId === 'furax') {
        const pulse = 1 + 0.2 * Math.sin(frameIndex * 1.4);
        ctx.save();
        ctx.translate(faceX + 16, headTopY + 10);
        ctx.scale(pulse, pulse);
        ctx.strokeStyle = '#ff2a2a';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-4, -1); ctx.lineTo(-1, -1); ctx.lineTo(-1, -4);
        ctx.moveTo(4, -1); ctx.lineTo(1, -1); ctx.lineTo(1, -4);
        ctx.moveTo(-4, 1); ctx.lineTo(-1, 1); ctx.lineTo(-1, 4);
        ctx.moveTo(4, 1); ctx.lineTo(1, 1); ctx.lineTo(1, 4);
        ctx.stroke();
        ctx.restore();
        const puffY = headTopY - 8 - ((frameIndex * 3) % 16);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.beginPath();
        ctx.arc(faceX - 10, puffY, 4, 0, Math.PI * 2);
        ctx.arc(faceX + 10, puffY - 4, 3.5, 0, Math.PI * 2);
        ctx.fill();
    } else if (statusId === 'robot') {
        ctx.fillStyle = 'rgba(0, 229, 255, 0.85)';
        ctx.fillRect(faceX - eyeSpread - 4, eyeY - 2, eyeSpread * 2 + 8, 4);
    } else if (statusId === 'intoxique') {
        ctx.fillStyle = 'rgba(110, 225, 85, 0.85)';
        for (let i = 0; i < 3; i++) {
            const by = headTopY - 4 - (((frameIndex * 3 + i * 9) % 22));
            const bx = faceX + Math.sin(frameIndex * 0.5 + i * 2) * 12;
            ctx.beginPath();
            ctx.arc(bx, by, 3, 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (statusId === 'ivre') {
        for (let i = 0; i < 3; i++) {
            const a = frameIndex * 0.5 + (i * Math.PI * 2) / 3;
            drawTwinklingStar(ctx, faceX + Math.cos(a) * 18, headTopY - 4 + Math.sin(a) * 5, 4, 1.6, a, '#ffd166');
        }
    } else if (statusId === 'amoureux') {
        for (let i = 0; i < 6; i++) {
            const age = (frameIndex - 22 + i * 3) % 14;
            const hx = faceX - 18 + Math.sin(frameIndex * 0.45 + i * 1.3) * 28;
            const hy = headTopY - 4 - age * 4.2;
            const hs = 6 + (i % 3) * 3;
            drawHeart(ctx, hx, hy, hs, i % 2 === 0 ? '#ff2e88' : '#ff85b3');
        }
    } else if (statusId === 'disappointed') {
        // Grosse goutte de sueur bleue + lignes de dépit verticales
        const dropY = headTopY + 8 + ((frameIndex - 22) % 8) * 2.2;
        const dropX = faceX + eyeSpread + 8;
        ctx.fillStyle = '#4cc9f0';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(dropX, dropY - 7);
        ctx.quadraticCurveTo(dropX + 6, dropY + 1, dropX, dropY + 6);
        ctx.quadraticCurveTo(dropX - 6, dropY + 1, dropX, dropY - 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(110, 145, 200, 0.75)';
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 3; i++) {
            const lx = faceX - eyeSpread - 10 - i * 4;
            const ly = headTopY + 2 + (i % 2) * 4;
            ctx.beginPath();
            ctx.moveTo(lx, ly);
            ctx.lineTo(lx, ly + 14);
            ctx.stroke();
        }
    } else if (statusId === 'happy') {
        // Étoiles scintillantes et rotatives directement sur les yeux
        const pulse = 3.2 + Math.abs(Math.sin(frameIndex * 0.85)) * 3.0;
        const rot = frameIndex * 0.35;
        const colorA = frameIndex % 2 === 0 ? '#ffd166' : '#ffffff';
        const colorB = frameIndex % 2 === 0 ? '#ffffff' : '#ffd166';
        drawTwinklingStar(ctx, faceX - eyeSpread, eyeY, pulse, pulse * 0.36, rot, colorA);
        drawTwinklingStar(ctx, faceX + eyeSpread, eyeY, pulse, pulse * 0.36, -rot, colorB);

        // Petites étincelles qui montent autour de la tête
        for (let i = 0; i < 4; i++) {
            const sy = headTopY - 4 - ((frameIndex * 3 + i * 11) % 24);
            const sx = faceX + (i % 2 === 0 ? -1 : 1) * (18 + (i * 4));
            const sr = 2.5 + 1.5 * Math.abs(Math.sin(frameIndex * 0.7 + i));
            drawTwinklingStar(ctx, sx, sy, sr, sr * 0.4, frameIndex * 0.25 + i, '#fff8d6');
        }
    }
    ctx.restore();
}

function drawRevealBanner(ctx, giverName, receiverName, giftName) {
    ctx.save();
    const bx = 22;
    const by = HEIGHT - 50;
    const bw = WIDTH - 44;
    const bh = 42;

    ctx.fillStyle = 'rgba(26, 14, 10, 0.88)';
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
    ctx.fillText(`${giverName} offre à ${receiverName} :`, WIDTH / 2, by + 13);

    let title = giftName;
    ctx.font = 'bold 15px sans-serif';
    while (ctx.measureText(title).width > bw - 28 && title.length > 8) {
        title = title.slice(0, -2) + '…';
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, WIDTH / 2, by + 30);
    ctx.restore();
}

async function renderChristmasGiftGif({ giverName, receiverName, gift }) {
    const [giverSprite, receiverSprite, iconSheet, bgImage, fireSheet, artFxSheet, freezeFxSheet] = await Promise.all([
        loadCharacterSprite(giverName),
        loadCharacterSprite(receiverName),
        loadIconSheet(),
        loadBgImage(),
        loadFireSheet(),
        gift.kind === 'art' ? loadFxSheet(gift.fx) : Promise.resolve(null),
        gift.status === 'gele' ? loadFxSheet('freeze') : Promise.resolve(null),
    ]);

    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    const gif = GIFEncoder();

    const isArt = gift.kind === 'art';
    const isEmpty = gift.kind === 'empty';
    const isAttackArt = isArt && gift.artType === 'attaque';
    const activeStatus = gift.status || null;
    const appreciation = getAppreciation({ giverName, receiverName, gift });

    for (let f = 0; f < TOTAL_FRAMES; f++) {
        if (f % 4 === 0) await new Promise(setImmediate);

        // Zoom caméra léger pour se rapprocher des personnages
        const camZoom = 1.24;
        ctx.save();
        ctx.translate(WIDTH / 2, 172);
        ctx.scale(camZoom, camZoom);
        ctx.translate(-WIDTH / 2, -162);

        drawCozyLivingRoom(ctx, f, bgImage, fireSheet);

        // Assombrissement dramatique façon Trails pendant un Art
        if (isArt && f >= 22) {
            const artFade = Math.sin(Math.min(1, (f - 22) / 14) * Math.PI);
            ctx.fillStyle = `rgba(10, 4, 22, ${(0.42 * artFade).toFixed(2)})`;
            ctx.fillRect(-100, -100, WIDTH + 200, HEIGHT + 200);
        }

        const walkT = Math.min(1, f / 9);
        let giverX = Math.round(122 + walkT * 88);
        const receiverX = 328;

        const giverRun = giverSprite?.info?.run?.length ? giverSprite.info.run : [0];
        const giverIdle = giverSprite?.info?.idle?.length ? giverSprite.info.idle : [0];
        const receiverIdle = receiverSprite?.info?.idle?.length ? receiverSprite.info.idle : [0];
        const receiverRun = receiverSprite?.info?.run?.length ? receiverSprite.info.run : receiverIdle;
        let receiverDir = DIR_FRONT;
        let receiverPose = receiverIdle[0];

        const giverWalking = f < 10;
        let giverPose = giverWalking ? giverRun[f % giverRun.length] : giverIdle[0];
        let giverDir = giverWalking ? DIR_RIGHT : DIR_DOWN_RIGHT;

        // Réaction du receveur debout sur le tapis
        let rScaleX = 1;
        let rScaleY = 1;
        let rBellyScaleX = 1;
        let rRotate = 0;
        let rAlpha = 1;
        let rTint = null;
        let rHop = 0;
        let rOffsetX = 0;
        let sceneOverlay = null;

        if (f >= 22) {
            if (isAttackArt) {
                rOffsetX = Math.sin(f * 3.1) * 6;
                rTint = f % 2 === 0 ? 'rgba(255, 60, 60, 0.55)' : 'rgba(255, 255, 255, 0.45)';
            } else if (activeStatus === 'gourmand') {
                const t = Math.min(1, (f - 22) / 6);
                rScaleX = 1 + t * 0.48;
                rBellyScaleX = 1 + t * 1.15;
                rScaleY = 1 - t * 0.05;
            } else if (activeStatus === 'intoxique') {
                rTint = 'rgba(85, 195, 65, 0.45)';
                rRotate = Math.sin(f * 0.8) * 0.14;
                sceneOverlay = 'intoxique';
            } else if (activeStatus === 'paralyse') {
                rOffsetX = (f % 2 === 0 ? -4 : 4);
                rTint = 'rgba(255, 220, 40, 0.35)';
                sceneOverlay = 'paralyse';
            } else if (activeStatus === 'sommeil') {
                rRotate = Math.PI / 2;
                rHop = 18;
                rOffsetX = 16;
                sceneOverlay = 'sommeil';
            } else if (activeStatus === 'mini') {
                const t = Math.min(1, (f - 22) / 5);
                rScaleX = 1 - t * 0.45;
                rScaleY = 1 - t * 0.45;
            } else if (activeStatus === 'furax') {
                rTint = 'rgba(235, 35, 35, 0.5)';
                rHop = Math.abs(Math.sin((f - 22) * 1.4)) * 9;
                sceneOverlay = 'furax';
            } else if (activeStatus === 'robot') {
                rTint = 'rgba(130, 170, 190, 0.55)';
                sceneOverlay = 'robot';
            } else if (activeStatus === 'ivre') {
                rRotate = Math.sin(f * 0.5) * 0.2;
                rTint = 'rgba(255, 120, 140, 0.25)';
                sceneOverlay = 'ivre';
            } else if (activeStatus === 'gele') {
                rTint = 'rgba(120, 220, 255, 0.45)';
                sceneOverlay = 'gele';
            } else if (activeStatus === 'fantome') {
                rAlpha = 0.58;
                rHop = 10 + Math.sin(f * 0.4) * 4;
                rTint = 'rgba(155, 93, 229, 0.35)';
            } else if (activeStatus === 'amoureux') {
                const runT = Math.min(1, (f - 22) / 10);
                // Le donneur recule vers la gauche pour rester visible hors de l'objet zoomé
                giverX = Math.round(210 - runT * 74);
                giverDir = DIR_RIGHT;
                giverPose = runT < 1 ? giverRun[f % giverRun.length] : giverIdle[0];
                rOffsetX = -Math.round(runT * 150);
                receiverDir = DIR_LEFT;
                receiverPose = runT < 1 ? receiverRun[f % receiverRun.length] : receiverIdle[0];
                rHop = runT >= 1 ? Math.abs(Math.sin((f - 32) * 1.1)) * 8 : 0;
                sceneOverlay = 'amoureux';
            } else if (appreciation === 'disappointed') {
                rScaleY = 0.94;
                rTint = 'rgba(90, 120, 175, 0.22)';
                sceneOverlay = 'disappointed';
            } else {
                rHop = Math.abs(Math.sin((f - 22) * 0.9)) * 10;
                sceneOverlay = 'happy';
            }
        }

        drawCharacterSprite(ctx, giverSprite, {
            x: giverX,
            y: FLOOR_Y,
            pose: giverPose,
            direction: giverDir,
            hatTilt: -1,
        });

        const receiverGeom = drawCharacterSprite(ctx, receiverSprite, {
            x: receiverX + rOffsetX,
            y: RUG_Y,
            pose: receiverPose,
            direction: receiverDir,
            hop: rHop,
            scaleX: rScaleX,
            scaleY: rScaleY,
            bellyScaleX: rBellyScaleX,
            rotate: rRotate,
            alpha: rAlpha,
            tint: rTint,
            hatTilt: 1,
        });

        if (sceneOverlay) {
            drawStatusOverlayOnScene(ctx, sceneOverlay, receiverGeom, receiverX + rOffsetX, RUG_Y, f, freezeFxSheet);
        }

        // Cadeau
        let giftX = giverX + 26;
        let giftY = FLOOR_Y - 2;
        let shake = 0;
        let openProgress = 0;

        if (f >= 10 && f <= 15) {
            const handoffT = (f - 10) / 5;
            giftX = Math.round(228 + handoffT * 52);
            giftY = Math.round(FLOOR_Y - Math.sin(handoffT * Math.PI) * 18);
        } else if (f >= 16 && f <= 20) {
            giftX = 280;
            giftY = RUG_Y;
            shake = Math.sin((f - 16) * 2.2) * 0.15;
        } else if (f >= 21) {
            giftX = 280;
            giftY = RUG_Y;
            openProgress = Math.min(1, (f - 21) / 3);
        }

        drawGiftBox(ctx, giftX, giftY, { shake, openProgress });

        if (f >= 22) {
            if (isArt) {
                const artProg = Math.min(1, (f - 22) / 14);
                drawArtAnimation(ctx, gift, artFxSheet, receiverX, RUG_Y, artProg);
            } else if (isEmpty) {
                // Petit nuage de poussière + "?" quand la boîte est vide
                const puffT = Math.min(1, (f - 22) / 10);
                ctx.save();
                ctx.fillStyle = `rgba(210, 210, 210, ${Math.max(0, 0.75 - puffT * 0.5)})`;
                ctx.beginPath();
                ctx.arc(274 - puffT * 12, RUG_Y - 36 - puffT * 16, 6 + puffT * 4, 0, Math.PI * 2);
                ctx.arc(286 + puffT * 12, RUG_Y - 34 - puffT * 18, 5 + puffT * 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 20px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('?', 280, RUG_Y - 48 - Math.sin(f * 0.4) * 3);
                ctx.restore();
            } else {
                const zoomT = Math.min(1, (f - 22) / 6);
                const zoomScale = 1 + zoomT * 0.65;
                drawZoomedItem(ctx, iconSheet, gift, 260, 118, zoomScale, f);
            }
        }
        ctx.restore(); // fin du zoom caméra (bannière nette par-dessus)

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
