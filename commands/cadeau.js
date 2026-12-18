const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const { pickRandomGift } = require('../utils/christmasItems.js');
const { renderChristmasGiftGif } = require('../utils/christmasGiftGif.js');
const { renderAvatarWithSantaHat } = require('../utils/christmasHat.js');

const CHRISTMAS_GIFT_CHANNEL_ID = process.env.CHRISTMAS_GIFT_CHANNEL_ID || '889835278494203915';
const COOLDOWN_MS = 60 * 60 * 1000; // 1 heure
const cooldowns = new Map();

function getRemainingCooldownMs(userId, now = Date.now(), store = cooldowns) {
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
            content: "🎄 L'événement de Noël est désactivé.",
            flags: ['Ephemeral'],
        });
    }

    const allowedChannelId = deps.allowedChannelId ?? CHRISTMAS_GIFT_CHANNEL_ID;
    if (allowedChannelId && interaction.channelId !== allowedChannelId) {
        return interaction.reply({
            content: `🎄 L'événement de Noël est réservé au salon <#${allowedChannelId}> pour les tests.`,
            flags: ['Ephemeral'],
        });
    }

    const now = deps.now ? deps.now() : Date.now();
    const store = deps.cooldowns || cooldowns;
    const remainingMs = getRemainingCooldownMs(interaction.user.id, now, store);

    if (remainingMs > 0) {
        const nextAvailableUnix = Math.ceil((now + remainingMs) / 1000);
        return interaction.reply({
            content: `⏳ Tu as déjà offert un cadeau récemment ! Réessaie dans **${formatRemainingTime(remainingMs)}** (<t:${nextAvailableUnix}:R>).`,
            flags: ['Ephemeral'],
        });
    }

    await interaction.deferReply();

    try {
        const anonyme = (!deps.getPseudoAnonyme || !deps.getAssignedCharacterNames)
            ? require('./anonyme.js')
            : null;
        const getPseudo = deps.getPseudoAnonyme || anonyme.getPseudoAnonyme;
        const getAssigned = deps.getAssignedCharacterNames || anonyme.getAssignedCharacterNames;
        const pickGift = deps.pickRandomGift || pickRandomGift;
        const renderGif = deps.renderChristmasGiftGif || renderChristmasGiftGif;

        const giverName = await getPseudo(interaction.user.id);
        const activeNames = await getAssigned();
        const receiverName = pickRandomReceiver(activeNames, giverName);

        if (!receiverName) {
            return interaction.editReply({
                content: "❄️ Personne d'autre n'a encore d'identité active aujourd'hui ! Attends qu'un autre participant parle en `/anonyme` pour pouvoir lui offrir un cadeau.",
            });
        }

        const gift = pickGift();
        const renderAvatar = deps.renderAvatarWithSantaHat || renderAvatarWithSantaHat;
        const [gifBuffer, avatarBuffer] = await Promise.all([
            renderGif({ giverName, receiverName, gift }),
            renderAvatar(giverName).catch(() => null),
        ]);

        // On n'enregistre le cooldown qu'une fois l'envoi prêt
        store.set(interaction.user.id, now);

        const files = [new AttachmentBuilder(gifBuffer, { name: 'cadeau-noel.gif' })];
        const embed = new EmbedBuilder()
            .setColor('#d62828')
            .setTitle(`🎄 ${giverName} offre un cadeau à ${receiverName} !`)
            .setDescription(`🎁 **${gift.name}**\n*${gift.description}*`)
            .setImage('attachment://cadeau-noel.gif')
            .setFooter({ text: 'Événement de Noël • 1 cadeau par heure' });

        if (avatarBuffer) {
            files.push(new AttachmentBuilder(avatarBuffer, { name: 'avatar-noel.png' }));
            embed.setThumbnail('attachment://avatar-noel.png');
        }

        await interaction.editReply({
            embeds: [embed],
            files,
        });
    } catch (error) {
        console.error('Erreur lors de /cadeau :', error);
        await interaction.editReply({
            content: '❌ Impossible de préparer le cadeau pour le moment.',
        });
    }
}

module.exports = {
    CHRISTMAS_GIFT_CHANNEL_ID,
    COOLDOWN_MS,
    cooldowns,
    getRemainingCooldownMs,
    formatRemainingTime,
    pickRandomReceiver,
    execute,
};
