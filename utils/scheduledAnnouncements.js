// Posts scheduled in the announcements channel, from Discord: /annonce lists them (to the one who asked only), and each
// one is created, changed (text, date, time, image) or deleted there. Only the members of ROLE can.
// Every post is sent once, at its time or as soon as the bot is back (a nonce per post), then leaves the list.
// The list lives in .runtime/scheduled-announcements.json, the images next to it.
const fs = require('node:fs');
const path = require('node:path');
const {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, LabelBuilder, TextInputBuilder,
    TextInputStyle, FileUploadBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, SlashCommandBuilder,
} = require('discord.js');

const ROLE = '1020694737725956106';
const CHANNEL = '915557045774716969';
const PREFIX = 'annonce:';
const ZONE = 'Europe/Paris';
const MAX_FILE = 10 * 1024 * 1024;
const EPHEMERAL = 64;

const command = new SlashCommandBuilder().setName('annonce').setDescription('Posts programmés dans le salon annonces').setDMPermission(false);

// The offset of Paris from UTC at that instant, in milliseconds.
function offset(at) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
        .formatToParts(new Date(at)).map(p => [p.type, p.value]));
    return Date.UTC(+parts.year, parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - Math.floor(at / 1000) * 1000;
}

// "18/12/2026" (or "18/12") and "18:00" (or "18h", "18h30"), in Paris time → a UTC instant, or null.
function parseParis(date, time, now = Date.now()) {
    const d = String(date).trim().match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/);
    const t = String(time).trim().toLowerCase().match(/^(\d{1,2})\s*(?:[:h]\s*(\d{2})?)?$/);
    if (!d || !t) return null;
    const year = d[3] ? (d[3].length === 2 ? 2000 + +d[3] : +d[3]) : new Date(now + offset(now)).getUTCFullYear();
    const [day, month, hour, minute] = [+d[1], +d[2], +t[1], +(t[2] || 0)];
    const local = Date.UTC(year, month - 1, day, hour, minute);
    const check = new Date(local);
    if (check.getUTCDate() !== day || check.getUTCMonth() !== month - 1 || hour > 23 || minute > 59) return null;
    let at = local - offset(local);
    at = local - offset(at);
    return at;
}

function parisParts(at) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        .formatToParts(new Date(at)).map(p => [p.type, p.value]));
    return { date: `${parts.day}/${parts.month}/${parts.year}`, time: `${parts.hour}:${parts.minute}` };
}
const label = at => { const p = parisParts(at); return `${p.date} à ${p.time}`; };
const cut = (text, length) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);
const excerpt = text => cut(text.replace(/\s+/g, ' ').trim(), 100) || '—';
const safeName = name => String(name || 'image').replace(/[^\w.-]+/g, '_').slice(-80) || 'image';

function createScheduledAnnouncements({ client, store, dir, now = Date.now, download = async url => Buffer.from(await (await fetch(url)).arrayBuffer()) }) {
    const state = store.load() || { next: 1, posts: [], sent: [] };
    const sending = new Set();
    let running = false;
    const save = () => store.save(state);
    const find = id => state.posts.find(post => post.id === id);
    const sorted = () => [...state.posts].sort((a, b) => a.at - b.at);
    const allowed = interaction => { const roles = interaction.member?.roles; return Boolean(roles?.cache?.has?.(ROLE) || (Array.isArray(roles) && roles.includes(ROLE))); };
    const imagePath = post => post.image && path.join(dir, post.image.file);
    const dropImage = post => { if (post.image) fs.rmSync(imagePath(post), { force: true }); post.image = null; };

    async function keepImage(post, attachment) {
        if (attachment.size > MAX_FILE) throw Object.assign(new Error('too big'), { user: 'Image trop lourde (10 Mo au plus).' });
        const data = await download(attachment.url);
        fs.mkdirSync(dir, { recursive: true });
        const file = `${post.id}-${Date.now()}-${safeName(attachment.name)}`;
        fs.writeFileSync(path.join(dir, file), data);
        dropImage(post);
        post.image = { file, name: safeName(attachment.name) };
    }

    // The posts whose time has come, oldest first.
    async function tick() {
        if (running || !client.isReady()) return;
        running = true;
        try {
            for (const post of sorted()) {
                if (post.at > now()) break;
                sending.add(post.id);
                try {
                    const channel = await client.channels.fetch(CHANNEL);
                    const message = await channel.send({
                        content: post.text,
                        files: post.image ? [{ attachment: imagePath(post), name: post.image.name }] : [],
                        allowedMentions: { parse: ['everyone', 'roles', 'users'] },
                        nonce: `annonce-${post.id}`, enforceNonce: true,
                    });
                    state.posts = state.posts.filter(p => p !== post);
                    state.sent = [...(state.sent || []), { id: post.id, key: post.key, at: post.at, message: message.id }].slice(-50);
                    save();
                    dropImage(post);
                } finally { sending.delete(post.id); }
            }
        } finally { running = false; }
    }

    function listView() {
        const posts = sorted();
        const embed = new EmbedBuilder().setTitle('Posts programmés').setColor(0xecd078)
            .setDescription(posts.length ? posts.map(p => `<t:${Math.floor(p.at / 1000)}:f> · ${cut(excerpt(p.text), 80)}`).join('\n').slice(0, 4000) : 'Aucun post programmé.');
        const rows = [];
        if (posts.length) rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}pick`).setPlaceholder('Choisir un post')
            .addOptions(posts.slice(0, 25).map(p => new StringSelectMenuOptionBuilder().setLabel(label(p.at)).setDescription(excerpt(p.text)).setValue(String(p.id))))));
        rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${PREFIX}new`).setLabel('Nouveau post').setStyle(ButtonStyle.Primary)));
        return { content: '', embeds: [embed], components: rows, files: [], attachments: [] };
    }

    function postView(post, confirmDelete = false) {
        const embed = new EmbedBuilder().setColor(0xecd078).setTitle(label(post.at)).setDescription(post.text)
            .addFields({ name: 'Publication', value: `<t:${Math.floor(post.at / 1000)}:F> · <t:${Math.floor(post.at / 1000)}:R>` });
        if (post.image) embed.setImage(`attachment://${post.image.name}`);
        const buttons = confirmDelete
            ? [new ButtonBuilder().setCustomId(`${PREFIX}delok:${post.id}`).setLabel('Supprimer définitivement').setStyle(ButtonStyle.Danger),
                new ButtonBuilder().setCustomId(`${PREFIX}show:${post.id}`).setLabel('Annuler').setStyle(ButtonStyle.Secondary)]
            : [new ButtonBuilder().setCustomId(`${PREFIX}edit:${post.id}`).setLabel('Modifier').setStyle(ButtonStyle.Primary),
                ...(post.image ? [new ButtonBuilder().setCustomId(`${PREFIX}noimg:${post.id}`).setLabel("Retirer l'image").setStyle(ButtonStyle.Secondary)] : []),
                new ButtonBuilder().setCustomId(`${PREFIX}del:${post.id}`).setLabel('Supprimer').setStyle(ButtonStyle.Danger),
                new ButtonBuilder().setCustomId(`${PREFIX}back`).setLabel('Retour').setStyle(ButtonStyle.Secondary)];
        return { content: '', embeds: [embed], components: [new ActionRowBuilder().addComponents(...buttons)],
            files: post.image ? [{ attachment: imagePath(post), name: post.image.name }] : [], attachments: [] };
    }

    function modal(post) {
        const at = post ? parisParts(post.at) : parisParts(now() + 3600e3);
        const text = new TextInputBuilder().setCustomId('text').setStyle(TextInputStyle.Paragraph).setMaxLength(2000).setRequired(true);
        const date = new TextInputBuilder().setCustomId('date').setStyle(TextInputStyle.Short).setPlaceholder('JJ/MM/AAAA').setMaxLength(10).setRequired(true).setValue(at.date);
        const time = new TextInputBuilder().setCustomId('time').setStyle(TextInputStyle.Short).setPlaceholder('HH:MM').setMaxLength(5).setRequired(true).setValue(at.time);
        if (post) text.setValue(post.text);
        const file = new FileUploadBuilder().setCustomId('image').setRequired(false).setMaxValues(1);
        return new ModalBuilder().setCustomId(`${PREFIX}modal:${post ? post.id : 'new'}`).setTitle(post ? 'Modifier le post' : 'Nouveau post').addLabelComponents(
            new LabelBuilder().setLabel('Texte').setTextInputComponent(text),
            new LabelBuilder().setLabel('Date').setTextInputComponent(date),
            new LabelBuilder().setLabel('Heure (Paris)').setTextInputComponent(time),
            new LabelBuilder().setLabel(post?.image ? 'Image (remplace la précédente)' : 'Image').setFileUploadComponent(file),
        );
    }

    const gone = interaction => interaction.reply({ content: 'Ce post a déjà été publié ou supprimé.', flags: EPHEMERAL });
    const busy = post => !post || sending.has(post.id);

    async function submit(interaction, which) {
        const post = which === 'new' ? null : find(+which);
        if (which !== 'new' && busy(post)) return gone(interaction);
        const text = interaction.fields.getTextInputValue('text').trim();
        const at = parseParis(interaction.fields.getTextInputValue('date'), interaction.fields.getTextInputValue('time'), now());
        if (!text) return interaction.reply({ content: 'Le texte est vide.', flags: EPHEMERAL });
        if (at === null) return interaction.reply({ content: 'Date ou heure illisible (JJ/MM/AAAA et HH:MM).', flags: EPHEMERAL });
        if (at <= now()) return interaction.reply({ content: 'Cette heure est déjà passée.', flags: EPHEMERAL });
        const attachment = interaction.fields.getUploadedFiles('image')?.first();
        await interaction.deferUpdate();
        const target = post || { id: state.next, text, at, image: null, author: interaction.user.id };
        try { if (attachment) await keepImage(target, attachment); }
        catch (error) { return interaction.followUp({ content: error.user || "L'image n'a pas pu être récupérée.", flags: EPHEMERAL }); }
        if (!post) { state.next += 1; state.posts.push(target); }
        Object.assign(target, { text, at, editedBy: interaction.user.id });
        save();
        return interaction.editReply(postView(target));
    }

    async function handle(interaction) {
        const ours = (interaction.isChatInputCommand?.() && interaction.commandName === 'annonce') || String(interaction.customId || '').startsWith(PREFIX);
        if (!ours) return false;
        if (!allowed(interaction)) { await interaction.reply({ content: 'Réservé au rôle <@&' + ROLE + '>.', flags: EPHEMERAL, allowedMentions: { parse: [] } }); return true; }
        if (interaction.isChatInputCommand()) { await interaction.reply({ ...listView(), flags: EPHEMERAL }); return true; }
        const [, action, arg] = interaction.customId.split(':');
        if (interaction.isModalSubmit()) { await submit(interaction, arg); return true; }
        if (interaction.isStringSelectMenu() && action === 'pick') {
            const post = find(+interaction.values[0]);
            await interaction.update(post ? postView(post) : listView());
            return true;
        }
        const post = arg ? find(+arg) : null;
        if (action === 'new') await interaction.showModal(modal(null));
        else if (action === 'back') await interaction.update(listView());
        else if (busy(post)) await interaction.update(listView());
        else if (action === 'show') await interaction.update(postView(post));
        else if (action === 'edit') await interaction.showModal(modal(post));
        else if (action === 'del') await interaction.update(postView(post, true));
        else if (action === 'delok') { state.posts = state.posts.filter(p => p !== post); dropImage(post); save(); await interaction.update(listView()); }
        else if (action === 'noimg') { dropImage(post); save(); await interaction.update(postView(post)); }
        return true;
    }

    // A post made elsewhere (by code), added once: a second call with the same key changes nothing.
    function add({ key, text, at, image }) {
        if (state.posts.some(post => post.key === key) || (state.sent || []).some(post => post.key === key)) return null;
        const post = { id: state.next, key, text, at, image: null, author: null };
        if (image) {
            fs.mkdirSync(dir, { recursive: true });
            const file = `${post.id}-${safeName(image.name)}`;
            fs.copyFileSync(image.path, path.join(dir, file));
            post.image = { file, name: safeName(image.name) };
        }
        state.next += 1;
        state.posts.push(post);
        save();
        return post;
    }

    return { handle, tick, add, state };
}

function scheduleAnnouncements(options) {
    const service = createScheduledAnnouncements(options);
    let retryAt = 0;
    const run = () => { if (Date.now() < retryAt) return; service.tick().catch(error => { retryAt = Date.now() + 30000; console.error('Post programmé impossible :', error.code || error.status || error.message); }); };
    options.client.once('clientReady', run);
    setInterval(run, 5000).unref();
    return service;
}

module.exports = { ROLE, CHANNEL, command, parseParis, label, createScheduledAnnouncements, scheduleAnnouncements };
