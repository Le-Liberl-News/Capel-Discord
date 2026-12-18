const { AttachmentBuilder } = require('discord.js');
const { renderAvatarWithSantaHat } = require('./christmasHat.js');
const { getUserStatusEntry, applyStatusToText, userStatuses } = require('./christmasStatuses.js');

const ENABLED = process.env.CHRISTMAS_EVENT_ENABLED !== 'false';
const TEST_CHANNEL_ID = process.env.CHRISTMAS_GIFT_CHANNEL_ID || '889835278494203915';
const ROLEPLAY_CHANNEL_ID = process.env.CHRISTMAS_ROLEPLAY_CHANNEL_ID || '1499373178483507210';
const CHANNEL_ID = TEST_CHANNEL_ID;
const TEST_USER_ID = '744964573249011712';
const ADMIN_ROLES = ['1306002617725353997', '1020694737725956106'];

const parisDateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

function isChristmasDayParis(now = new Date()) {
    if (process.env.CHRISTMAS_FORCE_PUBLIC === 'true') return true;
    const parts = parisDateFmt.formatToParts(now);
    const month = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;
    return month === '12' && day === '25';
}

function isPublicChristmasActive(now = new Date()) {
    return ENABLED && isChristmasDayParis(now);
}

function isActiveChannel(channelId, now = new Date()) {
    if (!ENABLED || !channelId) return false;
    if (channelId === TEST_CHANNEL_ID) return true;
    if (channelId === ROLEPLAY_CHANNEL_ID && isChristmasDayParis(now)) return true;
    return false;
}

const webhooksByChannel = new Map();
const lastAvatarKeyByChannel = new Map();

async function getChristmasWebhook(channel) {
    if (webhooksByChannel.has(channel.id)) return webhooksByChannel.get(channel.id);
    const hooks = await channel.fetchWebhooks();
    let hook = hooks.find(h => h.name === 'Capel Noël' && h.token);
    if (!hook) {
        hook = await channel.createWebhook({ name: 'Capel Noël' });
    }
    webhooksByChannel.set(channel.id, hook);
    return hook;
}

async function sendChristmasWebhookMessage(channel, { userId, pseudo, ko = '', content = '', files = [] }) {
    const webhook = await getChristmasWebhook(channel);
    const BASE_URL = process.env.BASE_URL;
    const statusEntry = getUserStatusEntry(userId);
    const statusId = statusEntry?.id || null;
    const partnerName = statusEntry?.partnerName || null;
    const texte = applyStatusToText(content, statusId, Math.random, { partnerName });

    const payload = { content: texte, username: pseudo };
    const avatarBuffer = await renderAvatarWithSantaHat(pseudo, 128, statusId, partnerName).catch(() => null);
    const avatarKey = `${pseudo}:${statusId || ''}:${partnerName || ''}`;
    if (avatarBuffer) {
        if (lastAvatarKeyByChannel.get(channel.id) !== avatarKey) {
            await webhook.edit({ avatar: avatarBuffer }).catch(() => {});
            lastAvatarKeyByChannel.set(channel.id, avatarKey);
        }
    } else if (BASE_URL) {
        payload.avatarURL = `${BASE_URL}/pp/${encodeURIComponent(pseudo + ko)}.webp`;
    }
    if (files.length > 0) payload.files = files;
    await webhook.send(payload);
}

function registerWeb(app) {
    if (!ENABLED) return;
    app.get('/pp-noel/:file', async (req, res) => {
        try {
            const raw = decodeURIComponent(req.params.file || '').replace(/\.(png|webp|jpg|jpeg)$/i, '').replace(/_ko$/i, '');
            const png = await renderAvatarWithSantaHat(raw);
            if (!png) return res.status(404).send('Avatar introuvable.');
            res.setHeader('Content-Type', 'image/png');
            res.setHeader('Cache-Control', 'public, max-age=3600');
            return res.send(png);
        } catch (error) {
            console.error('Erreur /pp-noel :', error);
            return res.status(500).send('Erreur interne.');
        }
    });
}

async function handleMessage(message, { state, databasePersos }) {
    if (!ENABLED || !isActiveChannel(message.channelId)) return false;

    // !cadeau reste un raccourci de test privé dans TEST_CHANNEL_ID uniquement
    if (message.channelId === TEST_CHANNEL_ID && message.content.trim() === '!cadeau') {
        const allowed = message.author.id === TEST_USER_ID
            || message.member?.roles.cache.some(role => ADMIN_ROLES.includes(role.id));
        if (!allowed) return true;
        await message.delete().catch(() => {});
        const cmdCadeau = require('../commands/cadeau.js');
        await cmdCadeau.execute({
            channelId: message.channelId,
            user: message.author,
            reply: async (payload) => {
                const body = typeof payload === 'string'
                    ? { content: payload }
                    : { content: payload.content, files: payload.files };
                const msg = await message.channel.send(body);
                if (payload?.flags?.includes('Ephemeral')) setTimeout(() => msg.delete().catch(() => {}), 8000);
                return msg;
            },
            deferReply: async () => {},
            editReply: async (payload) => {
                const body = typeof payload === 'string'
                    ? { content: payload }
                    : { content: payload.content, files: payload.files };
                return message.channel.send(body);
            },
        });
        return true;
    }

    const { getPseudoAnonyme } = require('../commands/anonyme.js');
    const pseudo = await getPseudoAnonyme(message.author.id);
    const fichiersTelecharges = await Promise.all(
        message.attachments.map(async attachment => {
            const response = await fetch(attachment.url);
            const buffer = await response.arrayBuffer();
            return { attachment: Buffer.from(buffer), name: attachment.name };
        })
    );

    try {
        await message.delete();
    } catch (e) {
        console.error('Impossible de supprimer le message :', e.message);
        return true;
    }

    const statsJoueur = databasePersos[pseudo] || databasePersos.default;
    if (!state.players[pseudo]) {
        state.players[pseudo] = { hpActuel: statsJoueur.hpMax, statuts: [], PCActuel: statsJoueur.PCMax };
    }
    const playerInstance = state.players[pseudo];
    const ko = playerInstance.hpActuel > statsJoueur.hpMax / 5 ? '' : '_ko';

    try {
        await sendChristmasWebhookMessage(message.channel, {
            userId: message.author.id,
            pseudo,
            ko,
            content: message.content,
            files: fichiersTelecharges,
        });
    } catch (e) {
        console.error('Erreur envoi anonymisé Noël :', e);
    }
    return true;
}

async function decorateIdentityEmbed(interaction, pseudo, embedProfil) {
    if (!ENABLED || !isActiveChannel(interaction.channelId)) return null;
    const statusEntry = getUserStatusEntry(interaction.user.id);
    const avatarBuffer = await renderAvatarWithSantaHat(pseudo, 128, statusEntry?.id || null, statusEntry?.partnerName || null).catch(() => null);
    if (!avatarBuffer) return null;
    embedProfil.setThumbnail('attachment://avatar-noel.png');
    return [new AttachmentBuilder(avatarBuffer, { name: 'avatar-noel.png' })];
}

function resetDailyState() {
    userStatuses.clear();
    lastAvatarKeyByChannel.clear();
    try {
        const { cooldowns } = require('../commands/cadeau.js');
        cooldowns.clear();
    } catch {
        // noop
    }
}

function scheduleRollover({ cron, rest, syncApplicationCommands, buildCommands }) {
    if (!ENABLED || !cron) return;
    // Le 25 à 00:00 (Paris) : ouvre /cadeau au public. Le 26 à 00:00 (Paris) : referme /cadeau et réinitialise les statuts.
    cron.schedule('0 0 25,26 12 *', async () => {
        resetDailyState();
        try {
            await syncApplicationCommands(rest, buildCommands(new Date()));
            console.log(`[Noël] Commandes synchronisées (mode public = ${isPublicChristmasActive()})`);
        } catch (error) {
            console.error('[Noël] Impossible de resynchroniser les commandes :', error.code ?? error.message);
        }
    }, { timezone: 'Europe/Paris' });
}

module.exports = {
    ENABLED,
    CHANNEL_ID,
    TEST_CHANNEL_ID,
    ROLEPLAY_CHANNEL_ID,
    TEST_USER_ID,
    ADMIN_ROLES,
    isChristmasDayParis,
    isPublicChristmasActive,
    isActiveChannel,
    sendChristmasWebhookMessage,
    registerWeb,
    handleMessage,
    decorateIdentityEmbed,
    resetDailyState,
    scheduleRollover,
};
