// Live streams of the Sky games in French, found on Twitch, proposed in the admins' channel: someone who has a look
// says whether it is our patch, and only then is the stream announced in the public channel. Nothing comes from the
// game or the patch: only what the streamer broadcasts publicly (Twitch's stream directory).
// Needs a Twitch application (dev.twitch.tv): TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET. Without them, nothing runs.
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const PREFIX = 'stream-patch:';
// The original games only: the 2025 remake has its own French.
const GAMES = {
    'The Legend of Heroes: Trails in the Sky': 'Trails in the Sky FC',
    'The Legend of Heroes: Trails in the Sky SC': 'Trails in the Sky SC',
    'The Legend of Heroes: Trails in the Sky the 3rd': 'Trails in the Sky the 3rd',
};
const COLOURS = { pending: 0xecd078, validated: 0x9146ff, rejected: 0x8a8a8a, ended: 0x5b5b5b };

function thumbnail(stream) {
    return `${String(stream.thumbnail_url).replace('{width}', '640').replace('{height}', '360')}?t=${Date.now()}`;
}
const link = stream => `https://www.twitch.tv/${stream.user_login}`;
const gameName = stream => GAMES[stream.game_name] || stream.game_name;

function adminButtons(streamId) {
    return [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}validated:${streamId}`).setLabel('C’est notre patch').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${PREFIX}rejected:${streamId}`).setLabel('Pas notre patch').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${PREFIX}ignored:${streamId}`).setLabel('Ignorer cette chaîne').setStyle(ButtonStyle.Danger),
    )];
}

function adminEmbed(stream) {
    return new EmbedBuilder()
        .setTitle(`${stream.user_name} est en live sur ${gameName(stream)}`)
        .setURL(link(stream))
        .setDescription(`${String(stream.title).slice(0, 300)}\n\n${link(stream)}`)
        .setImage(thumbnail(stream))
        .setColor(COLOURS.pending)
        .setFooter({ text: 'Stream en français · à vérifier' })
        .setTimestamp(new Date(stream.started_at));
}

function publicEmbed(stream, live = true) {
    const built = new EmbedBuilder()
        .setTitle(String(stream.title).slice(0, 250) || `${stream.user_name} sur Twitch`)
        .setURL(link(stream))
        .setAuthor({ name: live ? `${stream.user_name} est en live` : `${stream.user_name} était en live` })
        .setDescription(`**${stream.user_name}** ${live ? 'joue' : 'a joué'} à **${gameName(stream)}** avec notre patch français${live ? ', en direct sur Twitch !' : '.'}`)
        .setColor(live ? COLOURS.validated : COLOURS.ended)
        .setTimestamp(new Date(stream.started_at));
    if (live) built.setImage(thumbnail(stream));
    return built;
}

function createPatchStreams({
    client, adminChannelId, publicChannelId, store,
    clientId = process.env.TWITCH_CLIENT_ID, clientSecret = process.env.TWITCH_CLIENT_SECRET,
    every = 5 * 60_000, fetch = globalThis.fetch, log = console.error,
}) {
    const state = Object.assign({ streams: {}, ignored: [], games: null }, store?.load() || {});
    const save = () => store?.save(state);
    let token = null, tokenExpires = 0, busy = false, warned = false;

    async function twitch(path) {
        if (!token || Date.now() > tokenExpires) {
            const response = await fetch(`https://id.twitch.tv/oauth2/token?${new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' })}`,
                { method: 'POST', signal: AbortSignal.timeout(15_000) });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.access_token) throw new Error(`jeton Twitch refusé (HTTP ${response.status})`);
            token = data.access_token;
            tokenExpires = Date.now() + Math.max(60, (data.expires_in || 3600) - 300) * 1000;
        }
        const response = await fetch(`https://api.twitch.tv/helix/${path}`, {
            headers: { 'Client-Id': clientId, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000),
        });
        if (response.status === 401) token = null;
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(`Twitch HTTP ${response.status}`);
        return data;
    }

    // The three games' Twitch categories, looked up once by their exact names.
    async function games() {
        if (state.games?.length) return state.games;
        const query = Object.keys(GAMES).map(name => `name=${encodeURIComponent(name)}`).join('&');
        const { data = [] } = await twitch(`games?${query}`);
        state.games = data.map(game => game.id);
        if (!state.games.length) throw new Error('catégories Twitch introuvables');
        save();
        return state.games;
    }

    // Every French live stream of these games, all pages.
    async function liveStreams() {
        const ids = await games();
        const streams = [];
        let cursor = null;
        do {
            const query = [...ids.map(id => `game_id=${id}`), 'language=fr', 'first=100', ...(cursor ? [`after=${cursor}`] : [])].join('&');
            const page = await twitch(`streams?${query}`);
            streams.push(...(page.data || []));
            cursor = page.pagination?.cursor || null;
        } while (cursor && streams.length < 500);
        return streams;
    }

    async function editMessage(channelId, messageId, payload) {
        try {
            const channel = await client.channels.fetch(channelId);
            const message = await channel.messages.fetch(messageId);
            await message.edit(payload);
        } catch (error) {
            log('Streams du patch : message introuvable', error.message);
        }
    }

    // A stream gone off air: its question closes, its announcement says it was live.
    async function close(id, known) {
        if (known.status === 'pending') {
            await editMessage(adminChannelId, known.adminMessageId, {
                embeds: [EmbedBuilder.from(adminEmbed(known.stream)).setColor(COLOURS.ended).setImage(null).setFooter({ text: 'Live terminé sans vérification' })],
                components: [],
            });
        }
        if (known.status === 'validated' && known.publicMessageId) {
            await editMessage(publicChannelId, known.publicMessageId, { embeds: [publicEmbed(known.stream, false)] });
        }
        delete state.streams[id];
    }

    async function tick() {
        if (!clientId || !clientSecret || busy) return;
        busy = true;
        try {
            const streams = await liveStreams();
            const live = new Set(streams.map(stream => stream.id));
            const admins = await client.channels.fetch(adminChannelId);
            for (const stream of streams) {
                if (state.streams[stream.id] || state.ignored.includes(stream.user_id)) continue;
                const message = await admins.send({ embeds: [adminEmbed(stream)], components: adminButtons(stream.id), allowedMentions: { parse: [] } });
                state.streams[stream.id] = { status: 'pending', adminMessageId: message.id, stream };
                save();
            }
            // Only after a complete answer from Twitch: a failed call ends nothing.
            for (const [id, known] of Object.entries(state.streams)) {
                if (!live.has(id)) { await close(id, known); save(); }
            }
            warned = false;
        } catch (error) {
            if (!warned) log('Streams du patch :', error.message);
            warned = true;
        } finally {
            busy = false;
        }
    }

    // A button of one of the admins' messages: true when it was one.
    async function handle(interaction) {
        if (!interaction.isButton?.() || !interaction.customId.startsWith(PREFIX)) return false;
        const [decision, id] = interaction.customId.slice(PREFIX.length).split(':');
        if (interaction.channelId !== adminChannelId) {
            await interaction.reply({ content: 'Ces boutons ne marchent que dans le salon des admins.', ephemeral: true });
            return true;
        }
        await interaction.deferUpdate();
        const who = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;
        const known = state.streams[id];
        if (!known || known.status !== 'pending') {
            await interaction.editReply({ components: [] });
            return true;
        }
        const footers = { validated: `Annoncé par ${who}`, rejected: `Pas notre patch, d’après ${who}`, ignored: `Chaîne ignorée par ${who}` };
        try {
            if (decision === 'validated') {
                const channel = await client.channels.fetch(publicChannelId);
                const message = await channel.send({ embeds: [publicEmbed(known.stream)], allowedMentions: { parse: [] } });
                known.publicMessageId = message.id;
            }
            if (decision === 'ignored' && !state.ignored.includes(known.stream.user_id)) state.ignored.push(known.stream.user_id);
            known.status = decision === 'validated' ? 'validated' : 'rejected';
            save();
            const colour = decision === 'validated' ? COLOURS.validated : COLOURS.rejected;
            await interaction.editReply({ embeds: [EmbedBuilder.from(interaction.message.embeds[0]).setColor(colour).setFooter({ text: footers[decision] })], components: [] });
        } catch (error) {
            await interaction.followUp({ content: `Impossible : ${error.message}`, ephemeral: true });
        }
        return true;
    }

    if (!clientId || !clientSecret) log('Streams du patch : TWITCH_CLIENT_ID ou TWITCH_CLIENT_SECRET absent, rien n’est cherché.');
    const timer = setInterval(tick, every);
    timer.unref?.();
    return { tick, handle, stop: () => clearInterval(timer), state };
}

module.exports = { createPatchStreams, adminEmbed, publicEmbed, adminButtons, GAMES };
