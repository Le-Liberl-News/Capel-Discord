const db = require('../utils/db.js');
const submissions = require('../utils/submissions.js');
const { dailySync } = require('../utils/dailySync.js');
const { ouvrirModaleEdit } = require('../commands/edit.js');
const SALON_READONLY_ID = "1493171302624657428";

module.exports = async function handleSelectMenus(interaction) {

    if (interaction.customId === 'remplacer_trad') {
        const oldMessageId = interaction.values[0];
        const [mission_rows] = await db.query('SELECT * FROM mission_actuelle WHERE id = 1');
        try { await dailySync(interaction.client).change(mission_rows[0], oldMessageId, null);
        } catch (e) { return interaction.reply({ content: `❌ Suppression impossible : ${e.message}`, ephemeral: true }); }

        try {
            const targetChannel = await interaction.client.channels.fetch(SALON_READONLY_ID);
            const oldMsg = await targetChannel.messages.fetch(oldMessageId);
            if (oldMsg) await oldMsg.delete();
          
        } catch (e) { console.log("Ancien message déjà supprimé ou introuvable."); }
      
        await db.query('DELETE FROM propositions WHERE message_id = ?', [oldMessageId]);
        await db.query('DELETE FROM votes WHERE message_id = ?', [oldMessageId]);
        void dailySync(interaction.client).tick();
      
        await interaction.update({
            content: "✅ Ancienne proposition supprimée !",
            components: [],
            ephemeral: true
        });
    }

    if (interaction.customId === 'selectionner_prop_edit') {
        const messageId = interaction.values[0];
        const [mission_rows] = await db.query('SELECT * FROM mission_actuelle WHERE id = 1');
        const mission = mission_rows[0];
        const [proposition_rows] = await db.query('SELECT * FROM propositions WHERE message_id = ?', [messageId]);
        const proposition = proposition_rows[0];

        if (!proposition || !mission) return interaction.reply({ content: "❌ Proposition introuvable.", ephemeral: true });
        await ouvrirModaleEdit(interaction, mission, proposition);
    }

    if (interaction.customId === 'selectionner_suppr') {
  	    const messageId = interaction.values[0];
  	    const [mission_rows] = await db.query('SELECT * FROM mission_actuelle WHERE id = 1');
  	    const mission = mission_rows[0];
  	    const [proposition_rows] = await db.query('SELECT * FROM propositions WHERE message_id = ?', [messageId]);
  	    const proposition = proposition_rows[0];
  	
  	    if (!proposition || !mission) return interaction.reply({ content: "❌ Proposition introuvable.", ephemeral: true });
        try { await dailySync(interaction.client).change(mission, messageId, null);
        } catch (e) { return interaction.reply({ content: `❌ Suppression impossible : ${e.message}`, ephemeral: true }); }
		await interaction.update({ content: "🗑️ Suppression de la proposition", components: [] });
        await db.query('DELETE FROM propositions WHERE message_id = ?', [messageId]);
		await db.query('DELETE FROM votes WHERE message_id = ?', [messageId]);
        void dailySync(interaction.client).tick();

        await submissions.withdraw(interaction.user.id, mission, messageId, interaction.client);

        try {
            const targetChannel = await interaction.client.channels.fetch(SALON_READONLY_ID);
            const oldMsg = await targetChannel.messages.fetch(messageId);
            if (oldMsg) await oldMsg.delete();
          
        } catch (e) { console.log("Message déjà supprimé ou introuvable.");	}
    }
};
