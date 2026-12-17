// The team's mailbox, shown in the admins' channel: each new mail (and what the host filed as spam) with two buttons,
// to the trash or handled. Nothing is ever deleted by itself, and deleting only moves the mail to the mailbox's trash.
// Needs MAIL_USER and MAIL_PASSWORD; MAIL_ALERT ("<@id>" or "<@&id>") is pinged when a mail looks like a legal one.
// Mail contents go to Discord only: never to the logs, nor to the state file.
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');

const PREFIX = 'mail:';
const WEBMAIL = 'https://webmail.fh-mail.net/';
const FOLDERS = { INBOX: { code: 'i', label: 'Boîte de réception' }, Spam: { code: 's', label: 'Classé en spam par l’hébergeur' } };
const TRASH = 'Trash';
const COLOURS = { mail: 0xecd078, spam: 0x8a8a8a, alert: 0xc0392b, done: 0x27ae60, deleted: 0x5b5b5b };
const SHOWN = 3500;             // characters of a mail in its message; a longer one comes whole, as a file
const MAX_BYTES = 512 * 1024;   // of its text part: attachments are never downloaded
const MAX_PER_CHECK = 20;       // the others at the next check
const FIRST_DAYS = 30;          // the first time: the unread mails of these last days
const AUTH_PAUSE = 60 * 60_000; // a refused password is not tried again and again (the host would ban the address)
const SILENT = 10 * 60_000;     // out of reach for this long: the channel is told

// "Copyright © 2026" ends half of the newsletters: that one does not count.
const LEGAL = /falcom|ファルコム|著作権|dmca|cease\s+and\s+desist|take[\s-]?down|mise\s+en\s+demeure|contrefa[çc]on|infring|propri[ée]t[ée]\s+intellectuelle|intellectual\s+property|droits?\s+d[’']auteur|(?<!©\s?)copyright(?!\s*(?:©|\(c\)|\d{4}))/iu;

const cut = (text, length) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);
// A link of a mail cannot hide its address behind other words.
const plain = text => String(text ?? '').replace(/\]\(/g, ']\u200b(').replace(/\u0000/g, '');
const address = list => (list || []).map(one => (one.name ? `${one.name} <${one.address}>` : one.address)).join(', ');

function walk(node, visit) {
    if (!node) return;
    visit(node);
    (node.childNodes || []).forEach(child => walk(child, visit));
}

// The part to read (plain text rather than HTML) and the names of the attached files.
function contents(structure) {
    let text = null, html = null;
    const files = [];
    walk(structure, node => {
        if (node.childNodes?.length) return;
        const name = node.dispositionParameters?.filename || node.parameters?.name;
        if (node.disposition === 'attachment' || name) { files.push(name || node.type); return; }
        if (node.type === 'text/plain') text ??= node;
        else if (node.type === 'text/html') html ??= node;
    });
    const part = text || html;
    return { part: part && { id: part.part || '1', html: part === html }, files };
}

async function read(stream) {
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
}

function toText(html) {
    try {
        const { convert } = require('html-to-text');
        return convert(html, { wordwrap: false, limits: { maxInputLength: MAX_BYTES }, selectors: [{ selector: 'img', format: 'skip' }] });
    } catch {
        return html.replace(/<[^>]*>/g, ' ');
    }
}

function buttons(folder, validity, uid) {
    const id = `${FOLDERS[folder].code}:${validity}:${uid}`;
    return [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${PREFIX}done:${id}`).setLabel('Traité').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${PREFIX}delete:${id}`).setLabel('Supprimer').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setURL(WEBMAIL).setLabel('Webmail').setStyle(ButtonStyle.Link),
    )];
}

function payload(mail, alert) {
    const text = plain(mail.text).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    const long = text.length > SHOWN;
    const legal = LEGAL.test(`${mail.from} ${mail.subject} ${text}`);
    const embed = new EmbedBuilder()
        .setTitle(cut(plain(mail.subject).trim() || 'Sans objet', 250))
        .setDescription(text ? cut(text, SHOWN) : '*Mail sans texte*')
        .addFields({ name: 'De', value: cut(plain(mail.from) || 'Inconnu', 500) })
        .setColor(legal ? COLOURS.alert : mail.folder === 'Spam' ? COLOURS.spam : COLOURS.mail)
        .setFooter({ text: FOLDERS[mail.folder].label });
    if (mail.replyTo && mail.replyTo !== mail.from) embed.addFields({ name: 'Répondre à', value: cut(plain(mail.replyTo), 500) });
    if (mail.files.length) embed.addFields({ name: 'Pièces jointes', value: cut(plain(mail.files.join('\n')), 800) });
    if (mail.date && !Number.isNaN(+mail.date)) embed.setTimestamp(mail.date);
    const message = { embeds: [embed], components: buttons(mail.folder, mail.validity, mail.uid), allowedMentions: { parse: [] } };
    if (legal) {
        message.content = `${alert ? `${alert} ` : ''}**Mail à lire : il parle de Falcom ou de droits d’auteur.**`;
        message.allowedMentions = { parse: alert ? ['users', 'roles'] : [] };
    }
    if (long) message.files = [new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: 'mail.txt' })];
    return message;
}

function imap({ host, user, password }) {
    const { ImapFlow } = require('imapflow');
    return new ImapFlow({
        host, port: 993, secure: true, auth: { user, pass: password }, logger: false, disableAutoIdle: true,
        connectionTimeout: 20_000, greetingTimeout: 15_000, socketTimeout: 60_000,
    });
}

function createMailbox({
    client, channelId, store,
    user = process.env.MAIL_USER, password = process.env.MAIL_PASSWORD, alert = process.env.MAIL_ALERT || '',
    host = process.env.MAIL_HOST || 'mx1.fh-mail.net', every = 3 * 60_000, connect = imap, now = Date.now, log = console.error,
}) {
    const state = Object.assign({ folders: {} }, store?.load() || {});
    const save = () => store?.save(state);
    let busy = false, pausedUntil = 0, failingSince = 0, told = false;

    // One short connection per check or click.
    async function session(work) {
        const mailbox = connect({ host, user, password });
        mailbox.on?.('error', () => {}); // the awaited call reports it; without a listener it would stop the bot
        try {
            await mailbox.connect();
            return await work(mailbox);
        } finally {
            try { await mailbox.logout(); } catch { mailbox.close?.(); }
        }
    }

    async function inFolder(mailbox, folder, work) {
        const lock = await mailbox.getMailboxLock(folder);
        try { return await work(String(mailbox.mailbox.uidValidity), mailbox.mailbox.uidNext); } finally { lock.release(); }
    }

    // The mails not shown yet, oldest first. `last`: every later one is new; `first`: what the first check found.
    async function waiting(mailbox, folder, validity, uidNext) {
        const order = uids => (uids || []).map(Number).sort((a, b) => a - b);
        if (state.folders[folder]?.validity !== validity) {
            // First time here (or the folder was rebuilt by the host): the recent unread mails, and no old spam.
            const since = new Date(now() - FIRST_DAYS * 86_400_000);
            const first = folder === 'INBOX' ? order(await mailbox.search({ seen: false, since }, { uid: true })).filter(uid => uid < uidNext) : [];
            state.folders[folder] = { validity, last: uidNext - 1, first };
            save();
        }
        const known = state.folders[folder];
        const recent = order(await mailbox.search({ uid: `${known.last + 1}:*` }, { uid: true })).filter(uid => uid > known.last);
        return [...known.first, ...recent];
    }

    async function load(mailbox, folder, validity, uid) {
        const found = await mailbox.fetchOne(String(uid), { uid: true, envelope: true, bodyStructure: true, internalDate: true }, { uid: true });
        if (!found) return null;
        const { part, files } = contents(found.bodyStructure);
        let text = '';
        if (part) {
            const { content } = await mailbox.download(String(uid), part.id, { uid: true, maxBytes: MAX_BYTES });
            if (content) text = await read(content);
            if (part.html) text = toText(text);
        }
        const envelope = found.envelope || {};
        return { folder, validity, uid, text, files, subject: envelope.subject, from: address(envelope.from), replyTo: address(envelope.replyTo), date: new Date(envelope.date || found.internalDate) };
    }

    // A mail Discord refuses (50035: invalid content) is announced without its text, so that it never blocks the next ones.
    async function post(channel, mail) {
        try {
            await channel.send(payload(mail, alert));
        } catch (error) {
            if (error.code !== 50035) throw error;
            await channel.send(payload({ ...mail, subject: 'Mail illisible ici, à ouvrir dans le webmail', from: '', replyTo: '', files: [], text: '' }, alert));
        }
    }

    async function tell(content) {
        await (await client.channels.fetch(channelId)).send({ content, allowedMentions: { parse: [] } });
    }

    async function tick() {
        if (busy || now() < pausedUntil) return;
        busy = true;
        if (!user || !password) {
            // Told at each start, once: the mails would be missed without anyone knowing.
            try {
                const missing = [!user && 'MAIL_USER', !password && 'MAIL_PASSWORD'].filter(Boolean).join(' et ');
                if (!told) await tell(`Les mails n’arrivent pas ici : ${missing} manque dans le .env du bot.`);
                told = true;
            } catch { /* at the next check */ }
            busy = false;
            return;
        }
        try {
            const channel = await client.channels.fetch(channelId);
            await session(async mailbox => {
                for (const folder of Object.keys(FOLDERS)) {
                    await inFolder(mailbox, folder, async (validity, uidNext) => {
                        const uids = await waiting(mailbox, folder, validity, uidNext);
                        const known = state.folders[folder];
                        for (const uid of uids.slice(0, MAX_PER_CHECK)) {
                            const mail = await load(mailbox, folder, validity, uid);
                            if (mail) await post(channel, mail);
                            if (known.first[0] === uid) known.first.shift();
                            else known.last = uid;
                            save();
                        }
                    });
                }
            });
            if (told) await tell('La boîte mail répond de nouveau.');
            else if (!state.connected) await tell('Boîte mail connectée : les nouveaux mails arriveront ici.');
            if (!state.connected) { state.connected = true; save(); }
            failingSince = 0;
            told = false;
        } catch (error) {
            if (!failingSince) { failingSince = now(); log('Boîte mail :', error.authenticationFailed ? 'connexion refusée' : error.code || error.message); }
            if (error.authenticationFailed) pausedUntil = now() + AUTH_PAUSE;
            if (!told && (error.authenticationFailed || now() - failingSince >= SILENT)) {
                // The error's code only (ETIMEDOUT, ECONNREFUSED…): its text could quote the mailbox's answers.
                const reason = error.authenticationFailed ? 'le mot de passe est refusé' : `la boîte ne répond pas (${error.code || error.name || 'erreur'})`;
                try {
                    await tell(`Les mails n’arrivent plus ici : ${reason}. En attendant : ${WEBMAIL}`);
                    told = true;
                } catch { /* Discord is the one out of reach: at the next check */ }
            }
        } finally {
            busy = false;
        }
    }

    // A button of one of these messages: true when it was one.
    async function handle(interaction) {
        if (!interaction.isButton?.() || !interaction.customId.startsWith(PREFIX)) return false;
        if (interaction.channelId !== channelId) {
            await interaction.reply({ content: 'Ces boutons ne marchent que dans le salon des admins.', ephemeral: true });
            return true;
        }
        const [decision, code, validity, uid] = interaction.customId.slice(PREFIX.length).split(':');
        const folder = Object.keys(FOLDERS).find(name => FOLDERS[name].code === code);
        await interaction.deferUpdate();
        const who = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;
        try {
            const done = await session(mailbox => inFolder(mailbox, folder, async current => {
                // A rebuilt folder numbers its mails again: this number could be another mail's.
                if (current !== validity || !(await mailbox.fetchOne(uid, { uid: true }, { uid: true }))) return false;
                const result = decision === 'delete'
                    ? await mailbox.messageMove(uid, TRASH, { uid: true })
                    : await mailbox.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
                if (!result) throw new Error('la boîte mail a refusé');
                return true;
            }));
            const embed = interaction.message.embeds[0];
            if (!done) {
                await interaction.editReply({ embeds: [EmbedBuilder.from(embed).setColor(COLOURS.deleted).setFooter({ text: 'Déjà déplacé ou supprimé depuis le webmail' })], components: [] });
            } else if (decision === 'delete') {
                // What was spam does not stay in the channel.
                await interaction.editReply({
                    content: '', attachments: [], components: [],
                    embeds: [new EmbedBuilder().setTitle(embed.title || 'Sans objet').setColor(COLOURS.deleted).setFooter({ text: `Mis à la corbeille par ${who}` })],
                });
            } else {
                await interaction.editReply({ embeds: [EmbedBuilder.from(embed).setColor(COLOURS.done).setFooter({ text: `Traité par ${who}` })], components: [] });
            }
        } catch (error) {
            await interaction.followUp({ content: `Impossible pour l’instant : ${error.authenticationFailed ? 'connexion à la boîte refusée' : error.message}`, ephemeral: true });
        }
        return true;
    }

    if (!user || !password) log('Boîte mail : MAIL_USER ou MAIL_PASSWORD absent, rien n’est relevé.');
    const timer = setInterval(tick, every);
    timer.unref?.();
    return { tick, handle, stop: () => clearInterval(timer), state };
}

module.exports = { createMailbox, payload, contents, LEGAL };
