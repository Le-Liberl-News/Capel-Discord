const test = require('node:test');
const assert = require('node:assert/strict');
const { SKY_ITEMS, GAME_ITEMS, LORE_ITEMS, SKY_ARTS, pickRandomGift } = require('../utils/christmasItems.js');
const { renderChristmasGiftGif } = require('../utils/christmasGiftGif.js');
const { renderAvatarWithSantaHat } = require('../utils/christmasHat.js');
const { STATUS_DEFINITIONS, applyStatusToText } = require('../utils/christmasStatuses.js');
const {
    CHRISTMAS_GIFT_CHANNEL_ID,
    COOLDOWN_MS,
    getRemainingCooldownMs,
    pickRandomReceiver,
    execute,
} = require('../commands/cadeau.js');
const { commands, buildCommands } = require('../utils/applicationCommands.js');
const {
    TEST_CHANNEL_ID,
    ROLEPLAY_CHANNEL_ID,
    isChristmasDayParis,
    isActiveChannel,
    resetDailyState,
} = require('../utils/christmasEvent.js');
const { userStatuses } = require('../utils/christmasStatuses.js');

test('SKY_ITEMS contains 30 game items, 10 lore items, 1 empty gift, and 20 arts', () => {
    assert.equal(GAME_ITEMS.length, 30);
    assert.equal(LORE_ITEMS.length, 10);
    assert.equal(SKY_ARTS.length, 20);
    assert.equal(SKY_ITEMS.length, 61);
    const gospel = GAME_ITEMS.find(i => i.name === 'Gospel original');
    assert.equal(gospel.status, null);
    assert.equal(applyStatusToText('Salut', 'fantome'), 'S a l u t');
    for (const item of SKY_ITEMS) {
        assert.ok(item.name && typeof item.name === 'string');
        assert.ok(item.description && typeof item.description === 'string');
    }
    const picked = pickRandomGift(() => 0);
    assert.equal(picked.name, SKY_ITEMS[0].name);
});

test('all 11 statuses transform text and render avatar overlays (including amoureux heart)', async () => {
    const keys = Object.keys(STATUS_DEFINITIONS);
    assert.equal(keys.length, 11);
    for (const id of keys) {
        const out = applyStatusToText('Bonjour les amis', id, () => 0.1, { partnerName: 'Joshua' });
        assert.ok(out && typeof out === 'string');
        const png = await renderAvatarWithSantaHat('Estelle', 128, id, id === 'amoureux' ? 'Joshua' : null);
        assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
    }
});

test('renderChristmasGiftGif renders offensive Art animation', async () => {
    const buffer = await renderChristmasGiftGif({
        giverName: 'Joshua',
        receiverName: 'Tita',
        gift: SKY_ARTS[6],
    });
    assert.equal(buffer.subarray(0, 6).toString('ascii'), 'GIF89a');
});

test('pickRandomReceiver excludes giver and handles empty active list', () => {
    assert.equal(pickRandomReceiver(['Estelle'], 'Estelle'), null);
    assert.equal(pickRandomReceiver([], 'Estelle'), null);
    const receiver = pickRandomReceiver(['Estelle', 'Tita', 'Joshua'], 'Estelle', () => 0);
    assert.equal(receiver, 'Tita');
});

test('renderChristmasGiftGif produces a valid animated GIF buffer with Sky sprites', async () => {
    const buffer = await renderChristmasGiftGif({
        giverName: 'Estelle',
        receiverName: 'Tita',
        gift: SKY_ITEMS[0],
    });
    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.length > 5000, 'GIF buffer should be non-trivial');
    assert.equal(buffer.subarray(0, 6).toString('ascii'), 'GIF89a');
});

test('renderChristmasGiftGif handles 1-direction illustration characters without error', async () => {
    const buffer = await renderChristmasGiftGif({
        giverName: 'Jack',
        receiverName: 'Ein Selnate',
        gift: SKY_ITEMS[SKY_ITEMS.length - 1],
    });
    assert.equal(buffer.subarray(0, 6).toString('ascii'), 'GIF89a');
});

test('renderAvatarWithSantaHat produces a valid PNG buffer', async () => {
    const png = await renderAvatarWithSantaHat('Estelle');
    assert.ok(Buffer.isBuffer(png));
    assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
});

test('/cadeau is confined to channel 889835278494203915', async () => {
    assert.equal(CHRISTMAS_GIFT_CHANNEL_ID, '889835278494203915');
    const store = new Map();
    let replyPayload = null;
    await execute({
        channelId: '123456789',
        user: { id: 'u1' },
        reply: async (p) => { replyPayload = p; },
        deferReply: async () => { throw new Error('Should not defer outside allowed channel'); },
    }, { cooldowns: store });
    assert.match(replyPayload.content, /889835278494203915/);
    assert.deepEqual(replyPayload.flags, ['Ephemeral']);
    assert.equal(getRemainingCooldownMs('u1', Date.now(), store), 0);
});

test('/cadeau enforces 1-hour per-user cooldown and does not consume cooldown if no other active user', async () => {
    const store = new Map();
    let now = 1_000_000;

    // 1. Aucun autre personnage actif -> pas de cooldown consommé
    let replyPayload = null;
    let editPayload = null;
    await execute({
        channelId: CHRISTMAS_GIFT_CHANNEL_ID,
        user: { id: 'u1' },
        reply: async (p) => { replyPayload = p; },
        deferReply: async () => {},
        editReply: async (p) => { editPayload = p; },
    }, {
        now: () => now,
        cooldowns: store,
        getPseudoAnonyme: async () => 'Estelle',
        getAssignedCharacterNames: async () => ['Estelle'],
    });
    assert.match(editPayload.content, /Personne d'autre/);
    assert.equal(getRemainingCooldownMs('u1', now, store), 0);

    // 2. Succès -> message normal avec PJ (pas d'embed) + cooldown d'1 heure appliqué
    editPayload = null;
    await execute({
        channelId: CHRISTMAS_GIFT_CHANNEL_ID,
        user: { id: 'u1' },
        reply: async (p) => { replyPayload = p; },
        deferReply: async () => {},
        editReply: async (p) => { editPayload = p; },
    }, {
        now: () => now,
        cooldowns: store,
        getPseudoAnonyme: async () => 'Estelle',
        getAssignedCharacterNames: async () => ['Estelle', 'Tita'],
        getIdFromPseudo: async () => 'u2',
        pickRandomGift: () => SKY_ITEMS[0],
        renderChristmasGiftGif: async () => Buffer.from('GIF89a'),
        setUserStatus: () => {},
    });
    assert.equal(editPayload.files.length, 1);
    assert.equal(editPayload.embeds, undefined);
    assert.match(editPayload.content, /Estelle.*Tita/);
    assert.equal(getRemainingCooldownMs('u1', now, store), COOLDOWN_MS);

    // 3. Re-tentative immédiate -> bloquée en éphémère
    replyPayload = null;
    await execute({
        channelId: CHRISTMAS_GIFT_CHANNEL_ID,
        user: { id: 'u1' },
        reply: async (p) => { replyPayload = p; },
        deferReply: async () => { throw new Error('Should not defer when on cooldown'); },
        editReply: async () => {},
    }, {
        now: () => now + 60_000,
        cooldowns: store,
    });
    assert.match(replyPayload.content, /déjà offert un cadeau/);
    assert.deepEqual(replyPayload.flags, ['Ephemeral']);

    // 4. Bypass cooldown pour l'utilisateur de test 744964573249011712
    assert.equal(getRemainingCooldownMs('744964573249011712', now, store), 0);
});

test('/cadeau is registered in applicationCommands and hidden from non-admins during tests', () => {
    const cmd = commands.find(c => c.name === 'cadeau');
    assert.ok(cmd, 'cadeau command should be registered');
    assert.equal(cmd.default_member_permissions, '0');
});

test('Christmas rollover activates roleplay channel 1499373178483507210 only on Dec 25 (Europe/Paris)', async () => {
    const dec24Late = new Date('2026-12-24T22:59:59Z'); // 23:59:59 Paris
    const dec25Start = new Date('2026-12-24T23:00:00Z'); // 00:00:00 Paris
    const dec25End = new Date('2026-12-25T22:59:59Z'); // 23:59:59 Paris
    const dec26Start = new Date('2026-12-25T23:00:00Z'); // 00:00:00 Paris

    assert.equal(TEST_CHANNEL_ID, '889835278494203915');
    assert.equal(ROLEPLAY_CHANNEL_ID, '1499373178483507210');

    assert.equal(isChristmasDayParis(dec24Late), false);
    assert.equal(isChristmasDayParis(dec25Start), true);
    assert.equal(isChristmasDayParis(dec25End), true);
    assert.equal(isChristmasDayParis(dec26Start), false);

    assert.equal(isActiveChannel(ROLEPLAY_CHANNEL_ID, dec24Late), false);
    assert.equal(isActiveChannel(ROLEPLAY_CHANNEL_ID, dec25Start), true);
    assert.equal(isActiveChannel(ROLEPLAY_CHANNEL_ID, dec25End), true);
    assert.equal(isActiveChannel(ROLEPLAY_CHANNEL_ID, dec26Start), false);

    assert.equal(isActiveChannel(TEST_CHANNEL_ID, dec24Late), true);
    assert.equal(isActiveChannel(TEST_CHANNEL_ID, dec25Start), true);
    assert.equal(isActiveChannel(TEST_CHANNEL_ID, dec26Start), true);

    assert.equal(buildCommands(dec24Late).find(c => c.name === 'cadeau').default_member_permissions, '0');
    assert.equal(buildCommands(dec25Start).find(c => c.name === 'cadeau').default_member_permissions, undefined);
    assert.equal(buildCommands(dec26Start).find(c => c.name === 'cadeau').default_member_permissions, '0');

    // Bloqué dans le salon roleplay le 24
    let replyPayload = null;
    await execute({
        channelId: ROLEPLAY_CHANNEL_ID,
        user: { id: 'u-rp' },
        reply: async (p) => { replyPayload = p; },
        deferReply: async () => { throw new Error('Should not defer on Dec 24 in roleplay channel'); },
    }, { now: () => dec24Late.getTime(), cooldowns: new Map() });
    assert.deepEqual(replyPayload.flags, ['Ephemeral']);
    assert.match(replyPayload.content, /889835278494203915/);

    // Autorisé dans le salon roleplay le 25
    let editPayload = null;
    await execute({
        channelId: ROLEPLAY_CHANNEL_ID,
        user: { id: 'u-rp' },
        reply: async (p) => { replyPayload = p; },
        deferReply: async () => {},
        editReply: async (p) => { editPayload = p; },
    }, {
        now: () => dec25Start.getTime(),
        cooldowns: new Map(),
        getPseudoAnonyme: async () => 'Estelle',
        getAssignedCharacterNames: async () => ['Estelle', 'Tita'],
        getIdFromPseudo: async () => 'u2',
        pickRandomGift: () => SKY_ITEMS[0],
        renderChristmasGiftGif: async () => Buffer.from('GIF89a'),
        setUserStatus: () => {},
    });
    assert.equal(editPayload.files.length, 1);

    // resetDailyState nettoie les statuts
    userStatuses.set('u-test-reset', { id: 'gourmand' });
    resetDailyState();
    assert.equal(userStatuses.size, 0);
});
