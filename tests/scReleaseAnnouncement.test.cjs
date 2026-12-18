const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { RELEASE_AT, ANNOUNCEMENTS, moveScReleaseAnnouncement } = require('../utils/scReleaseAnnouncement.js');
const { createScheduledAnnouncements } = require('../utils/scheduledAnnouncements.js');

const memory = data => ({ data, load() { return this.data; }, save(d) { this.data = JSON.parse(JSON.stringify(d)); } });

function setup(old = null) {
    const sent = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-')), scheduled = memory(null), store = memory(old);
    let clock = RELEASE_AT - 3600e3;
    const client = { isReady: () => true, channels: { fetch: async id => ({ guildId: '42', send: async m => { sent.push({ id, ...m }); return { id: 'm' + sent.length }; } }) } };
    const service = createScheduledAnnouncements({ client, store: scheduled, dir, now: () => clock });
    return { sent, dir, store, scheduled, client, service, at: t => { clock = t; } };
}

test('18:00 in Paris is 17:00 UTC on 2026-12-18', () => {
    assert.equal(new Date(RELEASE_AT).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }), '18/12/2026 18:00:00');
});

test('moved once into the scheduled posts, then sent once at 18:00 with @everyone, the link and the image', async () => {
    const run = setup();
    await moveScReleaseAnnouncement(run);
    await moveScReleaseAnnouncement(run);
    run.store.data = null; // even if its own file were lost, the key keeps it single
    await moveScReleaseAnnouncement(run);
    assert.equal(run.scheduled.data.posts.length, 1);
    const post = run.scheduled.data.posts[0];
    assert.equal(post.at, RELEASE_AT);
    assert.ok(fs.statSync(path.join(run.dir, post.image.file)).size > 100000);
    await run.service.tick();
    assert.equal(run.sent.length, 0);
    run.at(RELEASE_AT);
    await run.service.tick();
    await run.service.tick();
    assert.equal(run.sent.length, 1);
    assert.equal(run.sent[0].id, ANNOUNCEMENTS);
    assert.ok(run.sent[0].content.startsWith('@everyone'));
    assert.ok(run.sent[0].content.includes('[ce message](https://discord.com/channels/42/1219535068121534505/1573964663845294130)'));
    assert.equal(run.sent[0].files[0].name, 'patch-sc-disponible.png');
    run.store.data = null;
    await moveScReleaseAnnouncement(run);
    assert.equal(run.scheduled.data.posts.length, 0, 'not added again once sent');
});

test('already posted by the former module: not moved', async () => {
    const run = setup({ message: 'm1' });
    await moveScReleaseAnnouncement(run);
    assert.equal(run.scheduled.data, null);
});
