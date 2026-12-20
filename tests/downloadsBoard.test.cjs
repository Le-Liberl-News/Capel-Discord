const test = require('node:test');
const assert = require('node:assert/strict');
process.env.PLATFORM_TOKEN = 'jeton-de-test';
const { refresh, renderDownloads, rowsOf } = require('../utils/downloadsBoard.js');

test('the picture moves when the day brought downloads, and is still otherwise', async () => {
    const counts = { downloads: { 'sky-fc': 2614, 'sky-sc': 1187 } };
    const still = await renderDownloads(rowsOf(counts));
    assert.equal(still.subarray(1, 4).toString(), 'PNG');
    const moving = await renderDownloads(rowsOf({ ...counts, today: { 'sky-sc': 3 } }));
    assert.equal(moving.subarray(0, 3).toString(), 'GIF');
});

test('sent when a count changes, again after a failure', async t => {
    let saved = null, down = false, today = {}, sent = 0;
    const store = { load: () => saved, save: data => { saved = data; } };
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (options.method === 'GET') return Response.json({ downloads: { 'sky-fc': 1 }, today });
        if (down) return Response.json({ error: 'Discord a répondu 500.' }, { status: 502 });
        sent++;
        return Response.json({ ok: true });
    });
    assert.equal(await refresh(store), true);
    assert.equal(await refresh(store), false);
    today = { 'sky-fc': 1 };
    down = true;
    await assert.rejects(refresh(store), /500/);
    down = false;
    assert.equal(await refresh(store), true);
    assert.equal(sent, 2);
});
