const { AttachmentBuilder } = require('discord.js');
const { pickRandomGift } = require('../utils/christmasItems.js');
const { renderChristmasGiftGif } = require('../utils/christmasGiftGif.js');
const { setUserStatus } = require('../utils/christmasStatuses.js');
const christmasEvent = require('../utils/christmasEvent.js');

const CHRISTMAS_GIFT_CHANNEL_ID = christmasEvent.TEST_CHANNEL_ID;
const COOLDOWN_BYPASS_USERS = new Set(['744964573249011712']);
const COOLDOWN_MS = 60 * 60 * 1000; // 1 heure
const cooldowns = new Map();

function getRemainingCooldownMs(userId, now = Date.now(), store = cooldowns) {
    if (COOLDOWN_BYPASS_USERS.has(userId)) return 0;
    const lastUsed = store.get(userId);
    if (!lastUsed) return 0;
    const remaining = lastUsed + COOLDOWN_MS - now;
    return remaining > 0 ? remaining : 0;
}

function formatRemainingTime(ms) {
    const totalSeconds = Math.ceil(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes > 0 && seconds > 0) return `${minutes} min ${seconds} s`;
    if (minutes > 0) return `${minutes} min`;
    return `${seconds} s`;
}

function pickRandomReceiver(activeNames, giverName, rng = Math.random) {
    const candidates = activeNames.filter(name => name && name !== giverName);
    if (candidates.length === 0) return null;
    const index = Math.floor(rng() * candidates.length);
    return candidates[Math.min(index, candidates.length - 1)];
}

async function execute(interaction, deps = {}) {
    if (process.env.CHRISTMAS_EVENT_ENABLED === 'false') {
        return interaction.reply({
            content: "L'événement de Noël est désactivé.",
            flags: ['Ephemeral'],
        });
    }

    const now = deps.now ? deps.now() : Date.now();
    const nowDate = new Date(now);
    const allowed = deps.allowedChannelId
        ? interaction.channelId === deps.allowedChannelId
        : christmasEvent.isActiveChannel(interaction.channelId, nowDate);
    if (!allowed) {
        const hintChannel = deps.allowedChannelId
            || (christmasEvent.isPublicChristmasActive(nowDate) ? christmasEvent.ROLEPLAY_CHANNEL_ID : christmasEvent.TEST_CHANNEL_ID);
        return interaction.reply({
            content: `L'événement de Noël est réservé au salon <#${hintChannel}>.`,
            flags: ['Ephemeral'],
        });
    }

    const store = deps.cooldowns || cooldowns;
    const remainingMs = getRemainingCooldownMs(interaction.user.id, now, store);

    if (remainingMs > 0) {
        const nextAvailableUnix = Math.ceil((now + remainingMs) / 1000);
        return interaction.reply({
            content: `Tu as déjà offert un cadeau récemment. Réessaie dans **${formatRemainingTime(remainingMs)}** (<t:${nextAvailableUnix}:R>).`,
            flags: ['Ephemeral'],
        });
    }

    await interaction.deferReply();

    try {
        const anonyme = (!deps.getPseudoAnonyme || !deps.getAssignedCharacterNames || !deps.getIdFromPseudo)
            ? require('./anonyme.js')
            : null;
        const getPseudo = deps.getPseudoAnonyme || anonyme.getPseudoAnonyme;
        const getAssigned = deps.getAssignedCharacterNames || anonyme.getAssignedCharacterNames;
        const getReceiverId = deps.getIdFromPseudo || anonyme.getIdFromPseudo;
        const pickGift = deps.pickRandomGift || pickRandomGift;
        const renderGif = deps.renderChristmasGiftGif || renderChristmasGiftGif;
        const applyStatus = deps.setUserStatus || setUserStatus;

        const giverName = await getPseudo(interaction.user.id);
        const activeNames = await getAssigned();
        const receiverName = pickRandomReceiver(activeNames, giverName);

        if (!receiverName) {
            return interaction.editReply({
                content: "Personne d'autre n'a encore d'identité active aujourd'hui. Attends qu'un autre participant parle pour pouvoir lui offrir un cadeau.",
            });
        }

        const gift = pickGift();
        const gifBuffer = await renderGif({ giverName, receiverName, gift });

        // Applique le statut éventuel au destinataire pour le salon de Noël
        if (gift.status) {
            const receiverUserId = await getReceiverId(receiverName).catch(() => null);
            const partnerName = gift.status === 'amoureux' ? giverName : null;
            if (receiverUserId) applyStatus(receiverUserId, gift.status, partnerName);
        }

        // On n'enregistre le cooldown qu'une fois l'envoi prêt
        if (!COOLDOWN_BYPASS_USERS.has(interaction.user.id)) {
            store.set(interaction.user.id, now);
        }

        const desc = gift.description ? `\n*${gift.description.replace(/\n+/g, ' ')}*` : '';
        const loveLine = gift.status === 'amoureux' ? `\n**${receiverName}** tombe amoureux de **${giverName}** !` : '';
        await interaction.editReply({
            content: `**${giverName}** offre un cadeau à **${receiverName}** : **${gift.name}**${desc}${loveLine}`,
            files: [new AttachmentBuilder(gifBuffer, { name: 'cadeau-noel.gif' })],
        });
    } catch (error) {
        console.error('Erreur lors de /cadeau :', error);
        await interaction.editReply({
            content: 'Impossible de préparer le cadeau pour le moment.',
        });
    }
}

module.exports = {
    CHRISTMAS_GIFT_CHANNEL_ID,
    COOLDOWN_BYPASS_USERS,
    COOLDOWN_MS,
    cooldowns,
    getRemainingCooldownMs,
    formatRemainingTime,
    pickRandomReceiver,
    execute,
};
