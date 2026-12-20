const test = require('node:test');
const assert = require('node:assert/strict');
const platform = require('../utils/dailyPlatform.js');

const line = (ordinal, character, jp, en, target = false) => ({ id: 500 + ordinal, ordinal, character, jp, en, fr: '', target });
const drawn = { day: '2026-12-20', phase: 'proposals', script: 't1000', place: 'Chapitre 1 · Cathédrale', url: 'https://example.test/#entry-504',
    lines: [line(3, 'Ries', 'はい', 'Yes.'), line(4, 'Kevin', 'い', 'One.', true), line(5, 'Kevin', 'ろ', 'Two.', true), line(6, '', '', '')] };

test('a round of the platform becomes a mission', () => {
    const mission = platform.mission(drawn);
    assert.deepEqual(mission.bulle, { nom_perso: 'Kevin', lignes: '4,5', jap: 'い |BR| ろ', eng: 'One. |BR| Two.' });
    assert.equal(mission.feuille.id, 'daily:2026-12-20');
    assert.equal(mission.script, '[Ries] : Yes.\n\n>>> CIBLE [Ligne 4] Kevin : い | One. <<<\n\n>>> CIBLE [Ligne 5] Kevin : ろ | Two. <<<\n');
});

test('missions of the old sheets and authors without Discord are told apart', () => {
    assert.equal(platform.missionDay({ sheet_id: 'daily:2026-12-20' }), '2026-12-20');
    assert.equal(platform.missionDay({ sheet_id: '1JZm08gB7IdSR9cv' }), null);
    assert.equal(platform.missionDay(undefined), null);
    assert.equal(platform.isDiscordUser('900000000000000001'), true);
    assert.equal(platform.isDiscordUser('site:12'), false);
});
