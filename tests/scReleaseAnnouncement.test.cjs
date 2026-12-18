const test = require('node:test');
const assert = require('node:assert/strict');
const { RELEASE_AT, ANNOUNCEMENTS, TEXT, createScReleaseAnnouncement } = require('../utils/scReleaseAnnouncement.js');

function setup({ ready = true, saved = null, fail = 0 } = {}) {
    const sent = [], store = { data: saved, load() { return this.data; }, save(data) { this.data = JSON.parse(JSON.stringify(data)); } };
    let clock = RELEASE_AT - 1000;
    const client = {
        isReady: () => ready,
        channels: { fetch: async id => ({ send: async message => { if (fail-- > 0) throw Object.assign(new Error('down'), { code: 'ECONNRESET' }); sent.push({ id, ...message }); return { id: 'm' + sent.length }; } }) },
    };
    return { sent, store, client, tick: createScReleaseAnnouncement({ client, store, now: () => clock }), at: time => { clock = time; } };
}

test('18:00 in Paris is 17:00 UTC on 2026-12-18', () => {
    assert.equal(new Date(RELEASE_AT).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }), '18/12/2026 18:00:00');
});

test('nothing before the release, then one announcement with @everyone in the announcements channel', async () => {
    const run = setup();
    await run.tick();
    assert.equal(run.sent.length, 0);
    run.at(RELEASE_AT);
    await run.tick();
    await run.tick();
    assert.equal(run.sent.length, 1);
    assert.equal(run.sent[0].id, ANNOUNCEMENTS);
    assert.ok(TEXT.startsWith('@everyone'));
    assert.deepEqual(run.sent[0].allowedMentions, { parse: ['everyone'] });
    assert.equal(run.sent[0].enforceNonce, true);
    assert.equal(run.store.data.message, 'm1');
});

test('once posted, a restart does not post it again', async () => {
    const run = setup({ saved: { message: 'm1' } });
    run.at(RELEASE_AT + 3600e3);
    await run.tick();
    assert.equal(run.sent.length, 0);
});

test('the bot away at 18:00 posts it when back; a failure is tried again', async () => {
    const run = setup({ ready: false, fail: 1 });
    run.at(RELEASE_AT + 60e3);
    await run.tick();
    assert.equal(run.sent.length, 0);
    run.client.isReady = () => true;
    await assert.rejects(run.tick());
    await run.tick();
    assert.equal(run.sent.length, 1);
});
