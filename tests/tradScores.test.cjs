const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// A users_stats table in memory, in place of the database
function fakeDb() {
    const state = { columns: { victoires: 'YES' }, rows: [{ user_id: '1', victoires: 7 }, { user_id: '2', victoires: 0 }], queries: [] };
    state.query = async (sql, params = []) => {
        state.queries.push(sql);
        if (sql.includes('information_schema')) return [state.columns[params[0]] ? [{ nullable: state.columns[params[0]] }] : []];
        if (/ADD COLUMN victoires_3rd/.test(sql)) { state.columns.victoires_3rd = 'NO'; state.rows.forEach(r => { r.victoires_3rd = 0; }); }
        else if (/ADD COLUMN victoires_sc/.test(sql)) { state.columns.victoires_sc = 'YES'; state.rows.forEach(r => { r.victoires_sc = null; }); }
        else if (/SET victoires_sc = GREATEST/.test(sql)) state.rows.filter(r => r.victoires_sc === null).forEach(r => { r.victoires_sc = Math.max(0, r.victoires - r.victoires_3rd); });
        else if (/MODIFY COLUMN victoires_sc/.test(sql)) state.columns.victoires_sc = 'NO';
        else if (/SET victoires = victoires \+ 1/.test(sql)) {
            const col = sql.match(/, (victoires_\w+) =/)[1];
            const row = state.rows.find(r => r.user_id === params[0]); row.victoires++; row[col]++;
        } else throw new Error('requête inattendue : ' + sql);
        return [[]];
    };
    return state;
}

function load(db) {
    const dbPath = path.join(__dirname, '../utils/db.js');
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: db };
    delete require.cache[path.join(__dirname, '../utils/tradScores.js')];
    return require('../utils/tradScores.js');
}

test('the past goes to SC, Sky 3rd starts at 0, the total stays the sum', async () => {
    const db = fakeDb(); const scores = load(db);
    await scores.prepare();
    assert.deepEqual(db.rows.map(r => [r.victoires, r.victoires_sc, r.victoires_3rd]), [[7, 7, 0], [0, 0, 0]]);
    await scores.addWin('1', { sheet_id: 'daily:2026-12-21' });
    await scores.addWin('2', { sheet_id: '1JZm08gB7IdSR9cv' });
    assert.deepEqual(db.rows.map(r => [r.victoires, r.victoires_sc, r.victoires_3rd]), [[8, 7, 1], [1, 1, 0]]);
});

test('run again, the migration changes nothing', async () => {
    const db = fakeDb(); await load(db).prepare();
    db.rows[0].victoires_3rd = 2; db.rows[0].victoires = 9;
    db.queries.length = 0;
    await load(db).prepare();
    assert.equal(db.queries.filter(q => !q.includes('information_schema')).length, 0);
    assert.equal(db.rows[0].victoires_sc, 7);
});
