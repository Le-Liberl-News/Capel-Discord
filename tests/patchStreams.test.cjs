const test = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_PATH = [process.env.NODE_PATH, require('node:path').join(__dirname, '../../Capel-Discord/node_modules')].filter(Boolean).join(require('node:path').delimiter);
require('node:module').Module._initPaths();
const { createPatchStreams } = require('../utils/patchStreams.js');

const ADMINS = '1015201390244671498';
const PUBLIC = '1221893481853882543';

function stream(id, extra = {}) {
    return {
        id, user_id: `u${id}`, user_login: `chaine${id}`, user_name: `Chaîne ${id}`, game_name: 'The Legend of Heroes: Trails in the Sky SC',
        title: 'Trails in the Sky SC en VF ! patch Liberl News', started_at: '2026-12-18T19:00:00Z',
        thumbnail_url: 'https://static-cdn.jtvnw.net/previews-ttv/live_user_x-{width}x{height}.jpg', ...extra,
    };
}

// A fake Twitch: the live streams can change between two ticks; `fail` makes the streams call fail.
function twitch() {
    const calls = [];
    const server = { live: [], fail: false, calls };
    server.fetch = async url => {
        calls.push(url);
        if (url.startsWith('https://id.twitch.tv/')) return { ok: true, status: 200, json: async () => ({ access_token: 'jeton', expires_in: 3600 }) };
        if (url.includes('/helix/games')) return { ok: true, status: 200, json: async () => ({ data: [{ id: '1' }, { id: '2' }, { id: '3' }] }) };
        if (server.fail) return { ok: false, status: 503, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => ({ data: server.live, pagination: {} }) };
    };
    return server;
}

// A fake Discord: every message sent or edited, per channel.
function discord() {
    const sent = { [ADMINS]: [], [PUBLIC]: [] };
    let next = 1;
    const channel = id => ({
        send: async payload => { const message = { id: String(next++), payload }; sent[id].push(message); return message; },
        messages: { fetch: async messageId => ({ edit: async payload => { sent[id].find(m => m.id === messageId).payload = payload; } }) },
    });
    return { sent, client: { channels: { fetch: async id => channel(id) } } };
}

function memory() {
    let data = null;
    return { load: () => data, save: value => { data = JSON.parse(JSON.stringify(value)); } };
}

function make(server, chat, store = memory()) {
    const streams = createPatchStreams({ client: chat.client, adminChannelId: ADMINS, publicChannelId: PUBLIC, store, clientId: 'id', clientSecret: 'secret', fetch: server.fetch, every: 1e9, log: () => {} });
    streams.stop();
    return streams;
}

function click(streams, customId, message, channelId = ADMINS) {
    let edited = null, replied = null;
    const interaction = {
        isButton: () => true, customId, channelId, message, member: { displayName: 'Twn' }, user: { username: 'twn' },
        deferUpdate: async () => {}, editReply: async value => { edited = value; }, reply: async value => { replied = value; },
        followUp: async value => assert.fail(value.content),
    };
    return streams.handle(interaction).then(result => ({ result, edited, replied }));
}

test('a French stream is proposed once to the admins, with its three buttons, and only in French', async () => {
    const server = twitch(), chat = discord(), streams = make(server, chat);
    server.live = [stream('10')];
    await streams.tick();
    await streams.tick();
    assert.equal(chat.sent[ADMINS].length, 1);
    assert.equal(chat.sent[PUBLIC].length, 0);
    const data = chat.sent[ADMINS][0].payload.embeds[0].toJSON();
    assert.match(data.title, /Chaîne 10 est en live sur Trails in the Sky SC/);
    assert.equal(data.url, 'https://www.twitch.tv/chaine10');
    assert.match(data.image.url, /640x360/);
    assert.deepEqual(chat.sent[ADMINS][0].payload.components[0].toJSON().components.map(b => b.custom_id),
        ['stream-patch:validated:10', 'stream-patch:rejected:10', 'stream-patch:ignored:10']);
    const query = server.calls.find(url => url.includes('/helix/streams'));
    assert.match(query, /game_id=1&game_id=2&game_id=3&language=fr/);
});

test('validated: announced in the public channel; at the end of the live it says it was live', async () => {
    const server = twitch(), chat = discord(), streams = make(server, chat);
    server.live = [stream('10')];
    await streams.tick();
    const admin = chat.sent[ADMINS][0];
    const { result, edited } = await click(streams, 'stream-patch:validated:10', { embeds: [admin.payload.embeds[0].toJSON()] });
    assert.equal(result, true);
    assert.equal(edited.embeds[0].toJSON().footer.text, 'Annoncé par Twn');
    assert.deepEqual(edited.components, []);
    assert.equal(chat.sent[PUBLIC].length, 1);
    assert.match(chat.sent[PUBLIC][0].payload.embeds[0].toJSON().description, /joue à \*\*Trails in the Sky SC\*\* avec notre patch français/);
    // A second click (another admin at the same time) announces nothing more.
    await click(streams, 'stream-patch:validated:10', { embeds: [admin.payload.embeds[0].toJSON()] });
    assert.equal(chat.sent[PUBLIC].length, 1);
    server.live = [];
    await streams.tick();
    const ended = chat.sent[PUBLIC][0].payload.embeds[0].toJSON();
    assert.match(ended.author.name, /était en live/);
    assert.equal(ended.image, undefined);
    assert.deepEqual(streams.state.streams, {});
});

test('not our patch: nothing public; an ignored channel is never proposed again', async () => {
    const server = twitch(), chat = discord(), streams = make(server, chat);
    server.live = [stream('10'), stream('11')];
    await streams.tick();
    await click(streams, 'stream-patch:rejected:10', { embeds: [chat.sent[ADMINS][0].payload.embeds[0].toJSON()] });
    const { edited } = await click(streams, 'stream-patch:ignored:11', { embeds: [chat.sent[ADMINS][1].payload.embeds[0].toJSON()] });
    assert.equal(edited.embeds[0].toJSON().footer.text, 'Chaîne ignorée par Twn');
    assert.equal(chat.sent[PUBLIC].length, 0);
    // Next sessions: the rejected channel is asked about again, the ignored one is not.
    server.live = [];
    await streams.tick();
    server.live = [stream('20', { user_id: 'u10' }), stream('21', { user_id: 'u11' })];
    await streams.tick();
    assert.deepEqual(chat.sent[ADMINS].slice(2).map(m => m.payload.components[0].toJSON().components[0].custom_id), ['stream-patch:validated:20']);
});

test('a live that ends unchecked closes its question; a failed Twitch call ends nothing', async () => {
    const server = twitch(), chat = discord(), streams = make(server, chat);
    server.live = [stream('10')];
    await streams.tick();
    server.fail = true;
    await streams.tick();
    assert.ok(streams.state.streams['10']);
    server.fail = false;
    server.live = [];
    await streams.tick();
    const closed = chat.sent[ADMINS][0].payload;
    assert.equal(closed.embeds[0].toJSON().footer.text, 'Live terminé sans vérification');
    assert.deepEqual(closed.components, []);
});

test('the state survives a restart: a known stream is not proposed again', async () => {
    const server = twitch(), chat = discord(), store = memory();
    server.live = [stream('10')];
    await make(server, chat, store).tick();
    await make(server, chat, store).tick();
    assert.equal(chat.sent[ADMINS].length, 1);
});

test('buttons only answer in the admins channel; other buttons are not theirs; no keys, no calls', async () => {
    const server = twitch(), chat = discord(), streams = make(server, chat);
    const { replied } = await click(streams, 'stream-patch:validated:10', {}, '123');
    assert.match(replied.content, /salon des admins/);
    assert.equal(await streams.handle({ isButton: () => true, customId: 'upvote' }), false);
    const silent = createPatchStreams({ client: chat.client, adminChannelId: ADMINS, publicChannelId: PUBLIC, clientId: '', clientSecret: '', fetch: server.fetch, every: 1e9, log: () => {} });
    silent.stop();
    const before = server.calls.length;
    await silent.tick();
    assert.equal(server.calls.length, before);
});
