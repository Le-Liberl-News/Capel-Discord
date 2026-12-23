const test = require('node:test');
const assert = require('node:assert/strict');
const { createMissionDeploy } = require('../utils/deployMission.js');
const { createDailySync } = require('../utils/dailySync.js');
const { missionDay, isDiscordUser } = require('../utils/dailyPlatform.js');

const round = (day, script, ordinal) => ({ day, phase: null, script, lines: [{ ordinal, target: true }] });

/** A bot in memory: the mission's row, what is posted, and a platform. */
function bot({ validations = [], fail = false } = {}) {
    const log = [], state = { mission: { sheet_id: 'daily:2026-12-23', ligne: '4', nom_feuille: 't1000' }, pending: null, fail, drawn: 0 };
    const db = { query: async sql => {
        if (/FROM mission_actuelle/.test(sql)) return [state.mission ? [state.mission] : []];
        if (/FROM validations/.test(sql)) return [validations];
        return [[]];
    } };
    const channel = id => ({ id, guildId: 'g', name: id, isTextBased: () => true, isThread: () => false, permissionsFor: () => ({ has: () => true }),
        send: async ({ content, files }) => { if (state.fail) throw new Error('Discord en panne'); log.push(files ? 'image' : content.includes('Cible localisée') ? 'annonce' : 'mission'); return { id: 'm1' }; } });
    const client = { user: {}, isReady: () => true, channels: { fetch: async id => channel(id) } };
    const platform = { missionDay, isDiscordUser, pending: async () => state.pending, posted: async () => { log.push('posté'); state.pending = null; },
        sync: async day => { log.push('sync ' + day); return { closed: false, proposals: [] }; }, state: async () => ({ phase: 'judging' }) };
    const cleanup = { closeMission: async (c, sheet, ligne) => { log.push(`fin ${sheet} ${ligne}`); state.mission = null; } };
    const draw = async ({ another }) => { state.drawn++; log.push(another ? 'autre' : 'tirage'); return { principal: 'mission', mission: { sheetId: 'daily:2026-12-23', lignes: '4', nomFeuille: 't2000', multiplicateur: 1 } }; };
    const save = async mission => { log.push('enregistrée'); state.mission = { sheet_id: mission.sheetId, ligne: mission.lignes, nom_feuille: mission.nomFeuille }; };
    const quiet = () => {};
    const deploy = createMissionDeploy({ client, db, platform, cleanup, draw, save, log: quiet });
    return { log, state, sync: createDailySync({ client, db, platform, cleanup, deploy, submissions: {}, evaluate: quiet, log: quiet }) };
}

test('/runtrad always asks for another reply, and the former one ends even with the same day and lines', async () => {
    const { log, sync } = bot();
    assert.equal(await sync.post({ another: true }), null);
    assert.deepEqual(log, ['autre', 'image', 'mission', 'fin daily:2026-12-23 4', 'enregistrée', 'posté', 'annonce']);
});

test('a mission the judges have keeps its proposals', async () => {
    const { log, sync } = bot({ validations: [{ 1: 1 }] });
    await sync.post({ another: true });
    assert.ok(!log.some(line => line.startsWith('fin')));
});

test('a reply published on the platform is posted once, before anything is synchronised', async () => {
    const { log, state, sync } = bot();
    state.pending = round('2026-12-23', 't2000', 4);
    await sync.tick(); await sync.tick();
    assert.equal(state.drawn, 1);
    assert.ok(log.indexOf('posté') < log.indexOf('sync 2026-12-23'));
});

test('already on Discord when the platform was not told: only told again', async () => {
    const { log, state, sync } = bot();
    state.pending = round('2026-12-23', 't1000', 4);
    await sync.tick();
    assert.deepEqual([state.drawn, log[0]], [0, 'posté']);
});

test('Discord down: nothing is sent to the platform under the wrong reply, no new try at once', async () => {
    const { log, state, sync } = bot({ fail: true });
    state.pending = round('2026-12-23', 't2000', 4);
    await sync.tick(); await sync.tick();
    assert.deepEqual([state.drawn, log], [1, ['tirage']]);
});

test('midnight does not draw again when its turn comes after a publication', async () => {
    const { state, sync } = bot();
    await sync.post({ still: async () => false });
    assert.equal(state.drawn, 0);
});
