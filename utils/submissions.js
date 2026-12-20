const db = require('./db.js');
const { ajouterXP } = require('./xpManager.js');

/** Whether somebody has another proposal for this mission than `messageId`. */
async function hasAnother(userId, mission, messageId) {
    const [rows] = await db.query(`
        SELECT 1 FROM propositions
        WHERE user_id = ? AND sheet_id = ? AND ligne = ? AND message_id != ?
        LIMIT 1
    `, [userId, mission.sheet_id, mission.ligne, messageId]);
    return rows.length > 0;
}

/** The first proposal of somebody for a mission: one more submission, 20 PB. */
async function credit(userId, mission, messageId, client) {
    if (await hasAnother(userId, mission, messageId)) return;
    await db.query(`
        INSERT INTO users_stats (user_id, total_soumissions) VALUES (?, 1)
        ON DUPLICATE KEY UPDATE total_soumissions = total_soumissions + 1
    `, [userId]);
    await ajouterXP(userId, 20, client);
}

/** Their last one removed: taken back. */
async function withdraw(userId, mission, messageId, client) {
    if (await hasAnother(userId, mission, messageId)) return;
    await db.query(`
        INSERT INTO users_stats (user_id, total_soumissions) VALUES (?, 1)
        ON DUPLICATE KEY UPDATE total_soumissions = total_soumissions - 1
    `, [userId]);
    await ajouterXP(userId, -20, client);
}

module.exports = { credit, withdraw };
