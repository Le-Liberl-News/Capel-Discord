const test = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_PATH = [process.env.NODE_PATH, require('node:path').join(__dirname, '../../Capel-Discord/node_modules')].filter(Boolean).join(require('node:path').delimiter);
require('node:module').Module._initPaths();
const { createMailbox, parse, LEGAL } = require('../utils/mailbox.js');
const { createWebmail, commands } = require('../utils/webmail.js');

const CHANNEL = '1015201390244671498';

// A fake Roundcube 1.6, answering as its source does: login form, request token, list by pages, source, move, mark.
// `down` cuts the network, `refused` refuses the password, `expire()` ends the open session.
function server({ pageSize = 50 } = {}) {
    const box = { folders: { INBOX: [], Spam: [], Trash: [] }, next: { INBOX: 1, Spam: 1, Trash: 1 }, down: false, refused: false, storage: true, logins: 0, calls: 0, session: null, broken: new Set() };
    box.add = (folder, mail = {}) => {
        const uid = box.next[folder]++;
        const full = { uid, seen: false, subject: `Objet ${uid}`, text: 'Bonjour', from: 'joueur@example.com', date: 'Thu, 17 Dec 2026 10:00:00 +0000', ...mail };
        full.raw ??= [`Message-ID: <${folder}-${uid}-${full.subject.length}@example>`, `From: ${full.from}`, `Subject: =?UTF-8?B?${Buffer.from(full.subject).toString('base64')}?=`, `Date: ${full.date}`, 'MIME-Version: 1.0', `Content-Type: text/${full.html ? 'html' : 'plain'}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', Buffer.from(full.html || full.text).toString('base64')].join('\r\n');
        box.folders[folder].push(full);
        return uid;
    };
    box.expire = () => { box.session = null; };
    const html = (body, status = 200, headers = []) => new Response(status === 302 ? null : body, { status, headers: [['content-type', 'text/html'], ...headers] });
    const json = (env, exec) => Response.json({ action: 'x', env, exec: exec.map(([name, ...args]) => `this.${name}(${args.map(one => JSON.stringify(one)).join(',')});\n`).join('') });
    box.fetch = async (url, { method, headers, body }) => {
        box.calls++;
        if (box.down) throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
        const query = Object.fromEntries(new URL(url).searchParams), form = Object.fromEntries(body || []);
        const cookies = Object.fromEntries(headers.Cookie.split('; ').filter(Boolean).map(one => one.split('=')));
        if (query._task === 'login') {
            if (method === 'GET') return html('<input type="hidden" name="_token" value="avant"><input name="_pass">', 200, [['set-cookie', 'roundcube_sessid=visiteur; path=/; HttpOnly']]);
            assert.equal(form._token, 'avant');
            assert.equal(cookies.roundcube_sessid, 'visiteur');
            box.logins++;
            if (!box.storage) return html('display_message("La connexion au serveur de stockage a échoué.","warning")', 401);
            if (box.refused || form._pass !== 'secret&é') return html('display_message("La connexion a échoué.","warning")', 401);
            box.session = `s${box.logins}`;
            return html('', 302, [['location', './?_task=mail'], ['set-cookie', '-x=1'], ['set-cookie', `roundcube_sessid=${box.session}; path=/; HttpOnly`], ['set-cookie', 'roundcube_sessauth=auth; path=/']]);
        }
        const open = box.session && cookies.roundcube_sessid === box.session && cookies.roundcube_sessauth === 'auth';
        const ajax = !!headers['X-Roundcube-Request'];
        if (!open) return ajax ? json({}, [['session_error', './?_err=session']]) : html('<input name="_token" value="avant"><input name="_pass">');
        if (!query._action) return html('<script>rcmail.set_env({"task":"mail","request_token":"jeton"});</script>');
        if (ajax) assert.equal(headers['X-Roundcube-Request'], 'jeton');
        const folder = form._mbox || query._mbox, mails = box.folders[folder];
        const uid = Number(form._uid || query._uid), mail = mails.find(one => one.uid === uid);
        if (query._action === 'list') {
            const page = Number(query._page), rows = [...mails].reverse().slice((page - 1) * pageSize, page * pageSize);
            return json({ messagecount: mails.length, pagecount: Math.ceil(mails.length / pageSize), current_page: page, exists: mails.length },
                [['set_rowcount', 'Messages', folder], ...rows.map(one => ['add_message_row', one.uid, { subject: `${one.subject});\n this.x(` }, { ...(one.seen ? { seen: 1 } : {}), ctype: 'text/plain', mbox: folder }, false])]);
        }
        if (query._action === 'viewsource') {
            assert.equal(query._token, 'jeton');
            return new Response(mail && !box.broken.has(uid) ? mail.raw : '', { headers: { 'content-disposition': 'attachment; filename="x.eml"', 'content-type': 'text/plain' } });
        }
        assert.equal(method, 'POST');
        if (!mail) return json({}, [['display_message', 'Error', 'error', 0]]);
        if (query._action === 'move') {
            box.folders[folder] = mails.filter(one => one !== mail);
            box.folders[form._target_mbox].push({ ...mail, uid: box.next[form._target_mbox]++ });
        } else if (form._flag === 'read') mail.seen = true;
        return json({}, [['display_message', 'Fait', 'confirmation', 0]]);
    };
    return box;
}

function setup(box, { saved = { state: { connected: true } }, alert = '<@1>', send, password = 'secret&é' } = {}) {
    const sent = [];
    const client = { channels: { fetch: async () => ({ send: async payload => { await send?.(payload); sent.push(payload); } }) } };
    const clock = { time: Date.parse('2026-12-17T12:00:00Z') };
    const store = { load: () => structuredClone(saved.state), save: state => { saved.state = structuredClone(state); } };
    const logs = [];
    const mailbox = createMailbox({ client, channelId: CHANNEL, store, user: 'u', password, alert, webmail: password && createWebmail({ url: 'https://webmail.example', user: 'u', password, fetch: box.fetch }), now: () => clock.time, log: (...line) => logs.push(line.join(' ')) });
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
    box.folders.INBOX = [];
    box.next.INBOX = 1;
    box.add('INBOX', { subject: 'Un tout autre mail' });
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

test('parts: plain text first, attachments by name only', async () => {
    const mail = await parse(Buffer.from(['From: Legal <l@example.com>', 'Subject: x', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=B', '', '--B', 'Content-Type: multipart/alternative; boundary=C', '',
        '--C', 'Content-Type: text/plain; charset=iso-8859-1', 'Content-Transfer-Encoding: quoted-printable', '', 'Texte =E9', '--C', 'Content-Type: text/html', '', '<p>HTML</p>', '--C--',
        '--B', 'Content-Type: application/pdf', 'Content-Disposition: attachment; filename="lettre.pdf"', 'Content-Transfer-Encoding: base64', '', 'AAAA', '--B--', ''].join('\r\n')));
    assert.equal(mail.text.trim(), 'Texte é');
    assert.deepEqual(mail.files, ['lettre.pdf']);
});

test('every page is read; an expired session is opened again; one login for many checks', async () => {
    const box = server({ pageSize: 2 });
    for (let i = 0; i < 7; i++) box.add('INBOX');
    const { mailbox, sent } = setup(box);
    await mailbox.tick();
    await mailbox.tick();
    assert.equal(sent.length, 7);
    assert.equal(box.logins, 1);
    box.expire();
    const pressed = click(sent[0], 'delete');
    await mailbox.handle(pressed.interaction);
    assert.equal(box.logins, 2);
    assert.equal(box.folders.Trash.length, 1);
    box.expire();
    box.add('INBOX', { subject: 'Après' });
    await mailbox.tick();
    assert.equal(sent.at(-1).embeds[0].data.title, 'Après');
});

test('the webmail out of reach of its mailbox is not a refused password; an empty source is announced', async () => {
    const box = server();
    box.storage = false;
    box.add('INBOX');
    box.broken.add(1);
    const { mailbox, sent } = setup(box);
    await mailbox.tick();
    assert.equal(sent.length, 0);
    box.storage = true;
    await mailbox.tick();
    assert.equal(sent[0].embeds[0].data.title, 'Mail illisible ici, à ouvrir dans le webmail');
});

test('commands of an answer, whatever the text in them', () => {
    assert.deepEqual(commands('this.a(1,{"s":"x);\\nthis.b(2);"});\nthis.c();\n'), [{ name: 'a', args: [1, { s: 'x);\nthis.b(2);' }] }, { name: 'c', args: [] }]);
});

test('refused password: told once, not tried again for an hour; the password is never shown', async () => {
    const box = server();
    box.refused = true;
    const { mailbox, sent, clock, logs } = setup(box);
    await mailbox.tick();
    await mailbox.tick();
    assert.equal(box.logins, 1);
    assert.equal(sent.length, 1);
    box.refused = false;
    clock.time += 61 * 60_000;
    await mailbox.tick();
    assert.match(sent.at(-1).content, /répond de nouveau/);
    assert.ok(!JSON.stringify([sent, logs]).includes('secret&'));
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
    assert.equal(empty.calls, 0);
    assert.equal(without.sent.length, 1);
    assert.match(without.sent[0].content, /MAIL_PASSWORD manque/);
});
