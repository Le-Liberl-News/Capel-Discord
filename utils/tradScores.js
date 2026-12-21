// The translations each bracer had chosen, per game: `users_stats.victoires` stays the total (what the ranking shows),
// `victoires_sc` and `victoires_3rd` split it. Everything won before the split goes to SC, the Sky 3rd count starts at 0.
// A mission of the platform ("daily:<day>") is a Sky 3rd one, a mission of the sheets an SC one.
const db = require('./db.js');
const dailyPlatform = require('./dailyPlatform.js');

let ready = null;

async function column(name) {
    const [rows] = await db.query(`SELECT IS_NULLABLE AS nullable FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users_stats' AND COLUMN_NAME = ?`, [name]);
    return rows[0] || null;
}

/** Adds the two columns once; run again, it changes nothing. */
function prepare() {
    return (ready ||= (async () => {
        if (!await column('victoires_3rd')) await db.query('ALTER TABLE users_stats ADD COLUMN victoires_3rd INT NOT NULL DEFAULT 0');
        if (!await column('victoires_sc')) await db.query('ALTER TABLE users_stats ADD COLUMN victoires_sc INT NULL DEFAULT NULL');
        // Filled from the total until the column is closed to NULL: a second run after a stop in between ends the job
        if ((await column('victoires_sc')).nullable === 'YES') {
            await db.query('UPDATE users_stats SET victoires_sc = GREATEST(0, COALESCE(victoires, 0) - victoires_3rd) WHERE victoires_sc IS NULL');
            await db.query('ALTER TABLE users_stats MODIFY COLUMN victoires_sc INT NOT NULL DEFAULT 0');
        }
    })().catch(error => { ready = null; throw error; }));
}

const gameColumn = mission => (dailyPlatform.missionDay(mission) ? 'victoires_3rd' : 'victoires_sc');

/** One more chosen translation for a bracer: the total and the mission's game. */
async function addWin(userId, mission) {
    await prepare();
    const col = gameColumn(mission);
    await db.query(`UPDATE users_stats SET victoires = victoires + 1, ${col} = ${col} + 1 WHERE user_id = ?`, [userId]);
}

module.exports = { prepare, addWin, gameColumn };
