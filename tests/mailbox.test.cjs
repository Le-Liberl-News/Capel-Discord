const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
process.env.NODE_PATH = [process.env.NODE_PATH, require('node:path').join(__dirname, '../../Capel-Discord/node_modules')].filter(Boolean).join(require('node:path').delimiter);
require('node:module').Module._initPaths();
const { createMailbox, contents, LEGAL } = require('../utils/mailbox.js');

const CHANNEL = '1015201390244671498';

// A fake mailbox: folders of mails; `down` or `refused` makes the connection fail.
function server() {
    const box = { validity: 7n, folders: { INBOX: [], Spam: [], Trash: [] }, next: { INBOX: 1, Spam: 1, Trash: 1 }, down: false, refused: false, connections: 0 };
    box.add = (folder, mail = {}) => {
        const uid = box.next[folder]++;
        box.folders[folder].push({ uid, seen: false, subject: `Objet ${uid}`, text: 'Bonjour', from: 'joueur@example.com', ...mail });
        return uid;
    };
    box.connect = () => {
        box.connections++;
        let folder = null;
        const find = uid => box.folders[folder].find(mail => mail.uid === Number(uid));
        return {
            on() {},
            async connect() {
                if (box.down) throw Object.assign(new Error('coupé'), { code: 'ECONNREFUSED' });
                if (box.refused) throw Object.assign(new Error('non'), { authenticationFailed: true });
            },
            async logout() {}, close() {},
            get mailbox() { return { uidValidity: box.validity, uidNext: box.next[folder] }; },
            async getMailboxLock(name) { folder = name; return { release() {} }; },
            async search(query) {
                const mails = box.folders[folder];
                if (query.seen === false) return mails.filter(mail => !mail.seen).map(mail => mail.uid);
                // As IMAP does: "9:*" gives the last mail even when its number is below 9.
                const from = Number(query.uid.split(':')[0]);
                return mails.filter((mail, at) => mail.uid >= from || at === mails.length - 1).map(mail => mail.uid);
            },
            async fetchOne(uid) {
                const mail = find(uid);
                return mail ? { uid: mail.uid, envelope: { subject: mail.subject, from: [{ address: mail.from }], date: new Date('2026-12-17T10:00:00Z') }, bodyStructure: { type: mail.html ? 'text/html' : 'text/plain' } } : false;
            },
            async download(uid) { const mail = find(uid); return { content: Readable.from([Buffer.from(mail.html || mail.text)]) }; },
            async messageMove(uid, to) {
                const mail = find(uid);
                box.folders[folder] = box.folders[folder].filter(one => one !== mail);
                box.folders[to].push({ ...mail, uid: box.next[to]++ });
                return { path: folder, destination: to };
            },
            async messageFlagsAdd(uid) { find(uid).seen = true; return true; },
        };
    };
    return box;
}

function setup(box, { saved = { state: { connected: true } }, alert = '<@1>', send, password = 'secret' } = {}) {
    const sent = [];
    const client = { channels: { fetch: async () => ({ send: async payload => { await send?.(payload); sent.push(payload); } }) } };
    const clock = { time: Date.parse('2026-12-17T12:00:00Z') };
    const store = { load: () => structuredClone(saved.state), save: state => { saved.state = structuredClone(state); } };
    const logs = [];
    const mailbox = createMailbox({ client, channelId: CHANNEL, store, user: 'u', password, alert, connect: box.connect, now: () => clock.time, log: (...line) => logs.push(line.join(' ')) });
    mailbox.stop();
    return { mailbox, sent, clock, saved, logs, titles: () => sent.map(payload => payload.embeds?.[0].data.title) };
}

function click(payload, action, channelId = CHANNEL) {
    const button = payload.components[0].components.find(one => one.data.custom_id?.startsWith(`mail:${action}:`));
    const result = { edits: [], replies: [], errors: [] };
    return Object.assign(result, {
        interaction: {
            isButton: () => true, customId: button.data.custom_id, channelId, message: { embeds: [payload.embeds[0].toJSON()] },
            user: { username: 'twn' }, member: { displayName: 'Twn' },
            deferUpdate: async () => {}, editReply: async edit => result.edits.push(edit), reply: async one => result.replies.push(one), followUp: async one => result.errors.push(one),
        },
    });
}

test('first check: the unread mails only, then each new one once, even after a restart', async () => {
    const box = server();
    box.add('INBOX', { seen: true, subject: 'Lu' });
    box.add('INBOX', { subject: 'Non lu' });
    box.add('INBOX', { seen: true, subject: 'Lu aussi' });
    box.add('Spam', { subject: 'Vieux spam' });
    const first = setup(box);
    await first.mailbox.tick();
    await first.mailbox.tick();
    assert.deepEqual(first.titles(), ['Non lu']);
    const second = setup(box, { saved: first.saved });
    await second.mailbox.tick();
    box.add('INBOX', { subject: 'Nouveau' });
    box.add('Spam', { subject: 'Nouveau spam' });
    await second.mailbox.tick();
    await second.mailbox.tick();
    assert.deepEqual(second.titles(), ['Nouveau', 'Nouveau spam']);
});

test('many unread mails the first time: by 20, without the read ones in between', async () => {
    const box = server();
    for (let i = 1; i <= 50; i++) box.add('INBOX', { seen: i % 2 === 0 });
    const { mailbox, sent, saved } = setup(box);
    await mailbox.tick();
    assert.equal(sent.length, 20);
    await mailbox.tick();
    await mailbox.tick();
    assert.equal(sent.length, 25);
    assert.deepEqual(saved.state.folders.INBOX.first, []);
});

test('delete moves the mail to the trash and takes its text off Discord', async () => {
    const box = server();
    box.add('INBOX', { subject: 'Pub', text: 'Achetez' });
    const { mailbox, sent } = setup(box);
    await mailbox.tick();
    const pressed = click(sent[0], 'delete');
    assert.equal(await mailbox.handle(pressed.interaction), true);
    assert.equal(box.folders.INBOX.length, 0);
    assert.equal(box.folders.Trash[0].subject, 'Pub');
    assert.ok(!JSON.stringify(pressed.edits).includes('Achetez'));
    assert.match(JSON.stringify(pressed.edits), /Mis à la corbeille par Twn/);
    assert.deepEqual(pressed.edits[0].components, []);
});

test('handled marks it read and leaves it', async () => {
    const box = server();
    box.add('INBOX');
    const { mailbox, sent } = setup(box);
    await mailbox.tick();
    const pressed = click(sent[0], 'done');
    await mailbox.handle(pressed.interaction);
    assert.equal(box.folders.INBOX[0].seen, true);
    assert.match(JSON.stringify(pressed.edits), /Traité par Twn/);
});

test('never another mail: folder rebuilt, mail already moved, other channel, box out of reach', async () => {
    const box = server();
    box.add('INBOX');
    const { mailbox, sent } = setup(box);
    await mailbox.tick();
    const elsewhere = click(sent[0], 'delete', '42');
    await mailbox.handle(elsewhere.interaction);
    assert.equal(elsewhere.replies.length, 1);
    box.down = true;
    const unreachable = click(sent[0], 'delete');
    await mailbox.handle(unreachable.interaction);
    assert.equal(unreachable.edits.length, 0);
    assert.equal(unreachable.errors.length, 1);
    box.down = false;
    box.validity = 8n;
    const rebuilt = click(sent[0], 'delete');
    await mailbox.handle(rebuilt.interaction);
    assert.equal(box.folders.INBOX.length, 1);
    assert.match(JSON.stringify(rebuilt.edits), /Déjà déplacé/);
    assert.equal(await mailbox.handle({ isButton: () => true, customId: 'autre:1' }), false);
});

test('a legal mail pings, an ordinary copyright line does not', async () => {
    for (const text of ['Nihon Falcom Corporation', 'This is a DMCA notice', 'Mise en demeure', 'copyright infringement', '著作権侵害', 'violation du droit d’auteur', 'We own the copyright of this game'])
        assert.ok(LEGAL.test(text), text);
    for (const text of ['Copyright © 2026 Shop', '© Copyright 2026', 'Copyright 2026 Shop Inc.', 'Bravo pour le patch !'])
        assert.ok(!LEGAL.test(text), text);
    const box = server();
    box.add('INBOX', { subject: 'Notice', text: 'On behalf of Nihon Falcom @everyone' });
    const { mailbox, sent } = setup(box);
    await mailbox.tick();
    assert.match(sent[0].content, /^<@1> /);
    assert.deepEqual(sent[0].allowedMentions.parse, ['users', 'roles']);
});

test('HTML mail as text, disguised link shown, long mail attached', async () => {
    const box = server();
    box.add('INBOX', { html: '<style>p{}</style><p>Bonjour <b>toi</b></p><a href="https://piege.example/">Banque</a>' });
    box.add('INBOX', { text: '[leliberlnews.fr](https://piege.example/)' });
    box.add('INBOX', { text: 'a'.repeat(9000) });
    const { mailbox, sent } = setup(box);
    await mailbox.tick();
    const text = at => sent[at].embeds[0].data.description;
    assert.match(text(0), /Bonjour toi/);
    assert.match(text(0), /https:\/\/piege\.example/);
    assert.ok(!text(0).includes('<') && !text(0).includes('p{}'));
    assert.ok(!text(1).includes(']('));
    assert.equal(sent[2].files.length, 1);
    assert.ok(text(2).length <= 3500);
});

test('parts: plain text first, attachments by name only', () => {
    const { part, files } = contents({ type: 'multipart/mixed', childNodes: [
        { type: 'multipart/alternative', childNodes: [{ part: '1.1', type: 'text/html' }, { part: '1.2', type: 'text/plain' }] },
        { part: '2', type: 'application/pdf', disposition: 'attachment', dispositionParameters: { filename: 'lettre.pdf' } },
        { part: '3', type: 'text/plain', disposition: 'attachment', dispositionParameters: { filename: 'note.txt' } },
    ] });
    assert.deepEqual(part, { id: '1.2', html: false });
    assert.deepEqual(files, ['lettre.pdf', 'note.txt']);
});

test('refused password: told once, not tried again for an hour; the password is never shown', async () => {
    const box = server();
    box.refused = true;
    const { mailbox, sent, clock, logs } = setup(box);
    await mailbox.tick();
    await mailbox.tick();
    assert.equal(box.connections, 1);
    assert.equal(sent.length, 1);
    box.refused = false;
    clock.time += 61 * 60_000;
    await mailbox.tick();
    assert.match(sent.at(-1).content, /répond de nouveau/);
    assert.ok(!JSON.stringify([sent, logs]).includes('secret'));
});

test('a short cut is silent, ten minutes are told once, with the code', async () => {
    const box = server();
    box.down = true;
    const { mailbox, sent, clock } = setup(box);
    await mailbox.tick();
    assert.equal(sent.length, 0);
    clock.time += 11 * 60_000;
    await mailbox.tick();
    await mailbox.tick();
    assert.equal(sent.length, 1);
    assert.match(sent[0].content, /ECONNREFUSED/);
});

test('a mail Discord refuses does not block the next ones', async () => {
    const box = server();
    box.add('INBOX', { subject: 'Cassé' });
    box.add('INBOX', { subject: 'Suivant' });
    const { mailbox, titles } = setup(box, { send: async payload => { if (payload.embeds[0].data.title === 'Cassé') throw Object.assign(new Error('invalid'), { code: 50035 }); } });
    await mailbox.tick();
    assert.deepEqual(titles(), ['Mail illisible ici, à ouvrir dans le webmail', 'Suivant']);
});

test('the first connection is told once; a missing password too, without any connection', async () => {
    const box = server();
    const { mailbox, sent } = setup(box, { saved: {} });
    await mailbox.tick();
    await mailbox.tick();
    assert.deepEqual(sent.map(one => one.content), ['Boîte mail connectée : les nouveaux mails arriveront ici.']);
    const empty = server();
    const without = setup(empty, { password: '' });
    await without.mailbox.tick();
    await without.mailbox.tick();
    assert.equal(empty.connections, 0);
    assert.equal(without.sent.length, 1);
    assert.match(without.sent[0].content, /MAIL_PASSWORD manque/);
});
