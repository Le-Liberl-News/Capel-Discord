const { AttachmentBuilder } = require('discord.js');
const { renderAvatarWithSantaHat } = require('./christmasHat.js');
const { getUserStatusEntry, applyStatusToText } = require('./christmasStatuses.js');

const ENABLED = process.env.CHRISTMAS_EVENT_ENABLED !== 'false';
const CHANNEL_ID = process.env.CHRISTMAS_GIFT_CHANNEL_ID || '889835278494203915';
const TEST_USER_ID = '744964573249011712';
const ADMIN_ROLES = ['1306002617725353997', '1020694737725956106'];

let testWebhook = null;
let lastAvatarPseudo = null;

async function getTestWebhook(channel) {
    if (testWebhook) return testWebhook;
    const hooks = await channel.fetchWebhooks();
    let hook = hooks.find(h => h.name === 'Capel Noël' && h.token);
    if (!hook) {
        hook = await channel.createWebhook({ name: 'Capel Noël' });
    }
    testWebhook = hook;
    return testWebhook;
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
    if (!ENABLED || message.channelId !== CHANNEL_ID) return false;

    if (message.content.trim() === '!cadeau') {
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

    let webhook;
    try {
        webhook = await getTestWebhook(message.channel);
    } catch (e) {
        console.error('Impossible de créer/récupérer le webhook de test Noël :', e.message);
        return true;
    }

    const { getPseudoAnonyme } = require('../commands/anonyme.js');
    const pseudo = await getPseudoAnonyme(message.author.id);
    const BASE_URL = process.env.BASE_URL;
    const statusEntry = getUserStatusEntry(message.author.id);
    const statusId = statusEntry?.id || null;
    const partnerName = statusEntry?.partnerName || null;
    const texte = applyStatusToText(message.content, statusId, Math.random, { partnerName });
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
        const payload = { content: texte, username: pseudo };
        const avatarBuffer = await renderAvatarWithSantaHat(pseudo, 128, statusId, partnerName).catch(() => null);
        const avatarKey = `${pseudo}:${statusId || ''}:${partnerName || ''}`;
        if (avatarBuffer) {
            if (lastAvatarPseudo !== avatarKey) {
                await webhook.edit({ avatar: avatarBuffer }).catch(() => {});
                lastAvatarPseudo = avatarKey;
            }
        } else {
            payload.avatarURL = `${BASE_URL}/pp/${encodeURIComponent(pseudo + ko)}.webp`;
        }
        if (fichiersTelecharges.length > 0) payload.files = fichiersTelecharges;
        await webhook.send(payload);
    } catch (e) {
        console.error('Erreur envoi anonymisé Noël :', e);
    }
    return true;
}

async function decorateIdentityEmbed(interaction, pseudo, embedProfil) {
    if (!ENABLED || interaction.channelId !== CHANNEL_ID) return null;
    const statusEntry = getUserStatusEntry(interaction.user.id);
    const avatarBuffer = await renderAvatarWithSantaHat(pseudo, 128, statusEntry?.id || null, statusEntry?.partnerName || null).catch(() => null);
    if (!avatarBuffer) return null;
    embedProfil.setThumbnail('attachment://avatar-noel.png');
    return [new AttachmentBuilder(avatarBuffer, { name: 'avatar-noel.png' })];
}

module.exports = {
    ENABLED,
    CHANNEL_ID,
    registerWeb,
    handleMessage,
    decorateIdentityEmbed,
};
