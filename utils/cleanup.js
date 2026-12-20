const db = require('./db.js');
const { EmbedBuilder } = require('discord.js');
const { missionDay } = require('./dailyPlatform.js');

const SALON_READONLY_ID = "1493171302624657428";

async function clearButtons(client, sheet_id, ligne) {
    try {
        db.query(`DELETE FROM tentatives`);
        const [propositions] = await db.query('SELECT message_id, score, couleur, texte FROM propositions WHERE sheet_id = ? AND ligne = ?', [sheet_id, ligne]);
        if (propositions.length === 0) return;

        const salon = await client.channels.fetch(SALON_READONLY_ID);

        for (const prop of propositions) {
            let texte = "";
            try { texte = Object.values(JSON.parse(prop.texte)).join('\n---\n');
            } catch (e) { texte = prop.texte; }

            const scoreActuel = prop?.score ?? 0;
            const embedEdite = new EmbedBuilder()
                .setColor(prop?.couleur || '#2F3136')
                .setDescription(`${texte}\n### **Score final :** \`${scoreActuel}\``);

            try {
                const msg = await salon.messages.fetch(prop.message_id);
                await msg.edit({ embeds: [embedEdite], components: [] });
            } catch {console.error(`[ClearButtons] Message ${prop.message_id} introuvable ou déjà supprimé.`)}
        }
    } catch (erreur) { console.error("❌ Erreur critique dans clearButtons :", erreur); }
}

async function purgeMission(sheetId, ligne, validationMessageId) {
    try {
        await db.query('DELETE FROM mission_actuelle WHERE sheet_id = ? AND ligne = ?', [sheetId, ligne]);
        const [props] = await db.query('SELECT message_id FROM propositions WHERE sheet_id = ? AND ligne = ?', [sheetId, ligne]);

        for (const p of props) {
            await db.query('DELETE FROM votes WHERE message_id = ?', [p.message_id]);
            if (missionDay({ sheet_id: sheetId })) await db.query('DELETE FROM propositions_site WHERE message_id = ?', [p.message_id]);
        }

        await db.query('DELETE FROM propositions WHERE sheet_id = ? AND ligne = ?', [sheetId, ligne]);

        if (validationMessageId) {
            await db.query('DELETE FROM validations WHERE message_id = ?', [validationMessageId]);
            await db.query('DELETE FROM votes_juges WHERE message_id = ?', [validationMessageId]);
        }
        console.log(`🧹 [CLEANUP] Nettoyage terminé pour la ligne ${ligne} !`);

    } catch (err) { console.error(`❌ [CLEANUP] Erreur lors du nettoyage :`, err); }
}

/** A mission decided: the judges' messages still open say so (`raison`), then all of it goes. */
async function closeMission(client, sheetId, ligne, raison) {
    const [validations] = await db.query('SELECT message_id FROM validations WHERE sheet_id = ? AND ligne = ?', [sheetId, ligne]);
    for (const { message_id } of validations) {
        try {
            const salon = await client.channels.fetch(process.env.SECRET_CHANNEL_ID);
            await (await salon.messages.fetch(message_id)).edit({ content: raison, components: [] });
        } catch { console.error(`[CLEANUP] Message de validation ${message_id} introuvable.`); }
        await db.query('DELETE FROM validations WHERE message_id = ?', [message_id]);
        await db.query('DELETE FROM votes_juges WHERE message_id = ?', [message_id]);
    }
    await clearButtons(client, sheetId, ligne);
    await purgeMission(sheetId, ligne);
}

module.exports = {
clearButtons,
purgeMission,
closeMission
};
