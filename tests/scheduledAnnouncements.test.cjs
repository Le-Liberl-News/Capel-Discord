const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ROLE, CHANNEL, command, parseParis, label, createScheduledAnnouncements } = require('../utils/scheduledAnnouncements.js');

const NOW = Date.UTC(2026, 11, 18, 15);

function setup({ saved = null, ready = true, fail = 0 } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'annonces-'));
    const sent = [], store = { data: saved, load() { return this.data; }, save(data) { this.data = JSON.parse(JSON.stringify(data)); } };
    let clock = NOW;
    const client = { isReady: () => ready, channels: { fetch: async id => ({ send: async m => { if (fail-- > 0) throw new Error('down'); sent.push({ id, ...m }); return { id: 'm' + sent.length }; } }) } };
    const service = createScheduledAnnouncements({ client, store, dir, now: () => clock, download: async () => Buffer.from('png') });
    return { dir, sent, store, service, at: t => { clock = t; } };
}

function interaction({ member = true, ...rest }) {
    const replies = [];
    const base = {
        member: { roles: member ? [ROLE] : [] }, user: { id: 'u1' }, replies,
        isChatInputCommand: () => false, isModalSubmit: () => false, isStringSelectMenu: () => false,
        reply: async m => replies.push(['reply', m]), update: async m => replies.push(['update', m]),
        showModal: async m => replies.push(['modal', m]), deferUpdate: async () => replies.push(['defer']),
        editReply: async m => replies.push(['edit', m]), followUp: async m => replies.push(['follow', m]),
    };
    return Object.assign(base, rest);
}

function modalSubmit(which, { text = 'Bonsoir @everyone', date = '18/12/2026', time = '19:30', file = null } = {}) {
    return interaction({
        customId: `annonce:modal:${which}`, isModalSubmit: () => true,
        fields: { getTextInputValue: id => ({ text, date, time })[id], getUploadedFiles: () => (file ? { first: () => file } : null) },
    });
}

test('Paris times, winter and summer', () => {
    assert.equal(parseParis('18/12/2026', '18:00'), Date.UTC(2026, 11, 18, 17));
    assert.equal(parseParis('1/7/2027', '18h'), Date.UTC(2027, 6, 1, 16));
    assert.equal(parseParis('18/12', '9h30', NOW), Date.UTC(2026, 11, 18, 8, 30));
    assert.equal(parseParis('31/02/2027', '10:00'), null);
    assert.equal(parseParis('demain', '10:00'), null);
    assert.equal(label(Date.UTC(2026, 11, 18, 17)), '18/12/2026 à 18:00');
    assert.equal(command.toJSON().name, 'annonce');
});

test('only the role can use it', async () => {
    const run = setup();
    const i = interaction({ member: false, isChatInputCommand: () => true, commandName: 'annonce' });
    assert.equal(await run.service.handle(i), true);
    assert.match(i.replies[0][1].content, /Réservé/);
    assert.equal(i.replies[0][1].flags, 64);
    assert.equal(await run.service.handle(interaction({ customId: 'mail:done:x' })), false);
});

test('create with an image, change its time and text, then it is sent once at that time', async () => {
    const run = setup();
    const create = modalSubmit('new', { file: { url: 'https://cdn/x.png', name: 'x.png', size: 3 } });
    await run.service.handle(create);
    assert.equal(create.replies.at(-1)[0], 'edit');
    assert.equal(run.store.data.posts.length, 1);
    const post = run.store.data.posts[0];
    assert.equal(post.at, Date.UTC(2026, 11, 18, 18, 30));
    assert.ok(fs.existsSync(path.join(run.dir, post.image.file)));

    await run.service.handle(modalSubmit('1', { text: 'Nouveau texte', date: '19/12/2026', time: '10:00' }));
    assert.equal(run.store.data.posts[0].text, 'Nouveau texte');
    assert.equal(run.store.data.posts[0].at, Date.UTC(2026, 11, 19, 9));
    assert.ok(run.store.data.posts[0].image, 'the image stays when none is sent');

    run.at(Date.UTC(2026, 11, 18, 18, 30));
    await run.service.tick();
    assert.equal(run.sent.length, 0, 'not at its former time');
    run.at(Date.UTC(2026, 11, 19, 9));
    await run.service.tick();
    await run.service.tick();
    assert.equal(run.sent.length, 1);
    assert.equal(run.sent[0].id, CHANNEL);
    assert.equal(run.sent[0].content, 'Nouveau texte');
    assert.equal(run.sent[0].nonce, 'annonce-1');
    assert.equal(run.sent[0].files[0].name, 'x.png');
    assert.equal(run.store.data.posts.length, 0);
    assert.equal(fs.readdirSync(run.dir).length, 0);
});

test('past or unreadable times are refused; a failed send is tried again', async () => {
    const run = setup({ fail: 1 });
    const past = modalSubmit('new', { time: '15:00' });
    await run.service.handle(past);
    assert.match(past.replies[0][1].content, /passée/);
    const bad = modalSubmit('new', { date: '32/12/2026' });
    await run.service.handle(bad);
    assert.match(bad.replies[0][1].content, /illisible/);
    await run.service.handle(modalSubmit('new'));
    run.at(Date.UTC(2026, 11, 18, 19));
    await assert.rejects(run.service.tick());
    await run.service.tick();
    assert.equal(run.sent.length, 1);
});

test('list, open, delete after confirmation', async () => {
    const run = setup();
    await run.service.handle(modalSubmit('new'));
    const list = interaction({ isChatInputCommand: () => true, commandName: 'annonce' });
    await run.service.handle(list);
    assert.equal(list.replies[0][1].components.length, 2);
    const pick = interaction({ customId: 'annonce:pick', isStringSelectMenu: () => true, values: ['1'] });
    await run.service.handle(pick);
    assert.equal(pick.replies[0][1].embeds[0].data.description, 'Bonsoir @everyone');
    await run.service.handle(interaction({ customId: 'annonce:del:1' }));
    assert.equal(run.store.data.posts.length, 1);
    await run.service.handle(interaction({ customId: 'annonce:delok:1' }));
    assert.equal(run.store.data.posts.length, 0);
    const late = modalSubmit('1');
    await run.service.handle(late);
    assert.match(late.replies[0][1].content, /publié ou supprimé/);
});
