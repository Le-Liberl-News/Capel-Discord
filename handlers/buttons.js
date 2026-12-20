const db = require('../utils/db.js');
const { ajouterXP } = require('../utils/xpManager.js');
const cleanup = require('../utils/cleanup.js');
const platformTexts = require('../utils/platformTexts.js');
const { missionDay, isDiscordUser, finish } = require('../utils/dailyPlatform.js');
const { dailySync } = require('../utils/dailySync.js');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');

const SALON_READONLY_ID = "1493171302624657428";

module.exports = async function handleButtons(interaction) {

    if (interaction.customId === 'upvote') {
        await interaction.deferUpdate();
        const messageId = interaction.message.id;
        const userId = interaction.user.id;
        let messageRetour = "";

        try {
            const [propositions] = await db.query('SELECT * FROM propositions WHERE message_id = ?', messageId);
            const proposition = propositions[0];
            if (!proposition) return interaction.followUp({ content: "Cette proposition n'est plus dans la base.", ephemeral: true });
            const [missionRows] = await db.query('SELECT * FROM mission_actuelle WHERE id = 1');
            const mission = missionRows[0] ? missionRows[0] : null;
            if (!mission?.voting) return interaction.followUp({ content: "Les votes ne sont pas encore ouverts !\nAttendez demain (oui, c'est un bug que ce bouton soit déjà présent).", ephemeral: true });

            const [votePrecedent_rows] = await db.query('SELECT 1 FROM votes WHERE message_id = ? AND user_id = ?', [messageId, userId]);
            const votePrecedent = votePrecedent_rows[0];
            const [votes] = await db.query(`
                SELECT votes.*, propositions.user_id AS author_id FROM votes
                JOIN propositions ON votes.message_id = propositions.message_id
                WHERE votes.user_id = ?
                AND propositions.sheet_id = ?
                AND propositions.ligne = ?
                `, [userId, mission.sheet_id, mission.ligne]);
            let change = false;
      
            if (votePrecedent) {
                if (proposition.user_id !== userId && votes.filter((l) => l.author_id !== userId).length === 1 && votes.length > 1) {
                    messageRetour = "Bien essayé, mais non.";
                } else {
                    await db.query('DELETE FROM votes WHERE message_id = ? AND user_id = ?', [messageId, userId]);
                    await db.query('UPDATE propositions SET score = score - 1 WHERE message_id = ?', [messageId]);
                    messageRetour = "Ton vote a été retiré ! 🔙";
                    change = true;
                }
            } else {
                if (proposition.user_id === userId && votes.filter((l) => l.author_id !== userId).length === 0) {
                    messageRetour = "☝️ Interdit de voter pour sa propre proposition sans avoir voté pour quelqu'un d'autre !";
                } else if (votes.length >= 3) {
                    messageRetour = "☝️ Maximum 3 votes simultanés ! Utilisez /votes pour retrouver vos votes actifs.";
                } else {
                    await db.query('INSERT INTO votes (message_id, user_id) VALUES (?, ?)', [messageId, userId]);
                    await db.query('UPDATE propositions SET score = score + 1 WHERE message_id = ?', [messageId]);
                    messageRetour = "Ton vote a été pris en compte ! 👍";
                    change = true;
                }
            }

            await interaction.followUp({ content: messageRetour, ephemeral: true });
            if (change) void dailySync(interaction.client).tick();

        } catch (err) {
            console.error("Erreur bouton toggle :", err);
            if (!interaction.replied && !interaction.deferred) {
                await interaction.reply({ content: "❌ Erreur interne lors du vote.", ephemeral: true });
            }
        }
    }
  
    if (interaction.customId.startsWith('voir_rapport_')) {
        const propId = interaction.customId.split('_')[2];
        const [data_rows] = await db.query('SELECT gemma_eval FROM propositions WHERE message_id = ?', [propId]);
        const data = data_rows[0];

        if (data && data.gemma_eval) {
            await interaction.reply({ 
                content: `### Évaluation du Capel\n\n${data.gemma_eval}`, 
                ephemeral: true 
            });
        } else {
            await interaction.reply({ content: "⚠️ Rapport en cours de génération ou indisponible.", ephemeral: true });
        }
    }
  
    if (interaction.customId === 'juge_ok' || interaction.customId === 'juge_rejet') {
        await interaction.deferUpdate();
        const val = interaction.customId === 'juge_ok' ? 'OK' : 'REJET';
        const msgId = interaction.message.id;

        const [dejaVote_rows] = await db.query('SELECT * FROM votes_juges WHERE message_id = ? AND juge_id = ?', [msgId, interaction.user.id]);
        const dejaVote = dejaVote_rows[0];
        if (dejaVote) return interaction.followUp({ content: "Tu as déjà voté, l'ami !", ephemeral: true });
        
        await db.query('INSERT INTO votes_juges (message_id, juge_id) VALUES (?, ?)', [msgId, interaction.user.id, val]);

        if (val === 'OK') {
            await db.query('UPDATE validations SET votes_positifs = votes_positifs + 1 WHERE message_id = ?', [msgId]);
        } else {
            await db.query('UPDATE validations SET votes_negatifs = votes_negatifs + 1 WHERE message_id = ?', [msgId]);
        }
    
        const [v_rows] = await db.query('SELECT * FROM validations WHERE message_id = ?', [msgId]);
        const v = v_rows[0];
        if (!v) return;

        const estRejete = v.votes_negatifs >= 2;
        const estValide = v.votes_positifs >= 2;
        const estEgalite = v.votes_positifs >= 1 && v.votes_negatifs >= 1;
    
        if (estRejete || estValide || estEgalite) {
            const sync = dailySync(interaction.client);
            const retirerValidation = async () => {
                await db.query('DELETE FROM validations WHERE message_id = ?', [msgId]);
                await db.query('DELETE FROM votes_juges WHERE message_id = ?', [msgId]);
            };
            try {
                await sync.exclusive(async () => {
                    const [encore] = await db.query('SELECT 1 FROM validations WHERE message_id = ?', [msgId]);
                    if (!encore[0]) return; // Decided on the platform meanwhile.
                    const day = missionDay(v);
                    if (!day) throw new Error('mission tirée des anciennes feuilles Google');

                    if (estValide || estEgalite) {
                        const gardees = await sync.accept(v, !estValide);
                        if (isDiscordUser(v.user_id)) await ajouterXP(v.user_id, estValide ? 60 : 30, interaction.client);
                        console.log(`[JURY] Bloc validé et écrit pour ${v.user_id}.`);
                        const statut = estValide ? 'validées et écrites sur la plateforme' : 'écrites sur la plateforme mais nécessitent correction';
                        const note = gardees.length > 0 ? ` Déjà traduites entre-temps, laissées telles quelles : ${gardees.join(', ')}.` : '';
                        await interaction.channel.send(`✅ Système : Groupe de lignes [${v.ligne}] ${statut}.${note}`);
                        await interaction.message.edit({ components: [] });
                        await retirerValidation();
                        await cleanup.closeMission(interaction.client, v.sheet_id, v.ligne, '✅ **Une autre proposition a été retenue.**');
                        return;
                    }

                    const [[{ total }]] = await db.query('SELECT COUNT(*) as total FROM validations WHERE sheet_id = ? AND ligne = ?', [v.sheet_id, v.ligne]);
                    if (total <= 1) await finish(day);
                    await interaction.message.edit({ content: "❌ **Traduction rejetée.**", components: [], embeds: [] });
                    if (total > 1) {
                        await retirerValidation();
                        await interaction.channel.send(`✅ Décision enregistrée. ${total - 1} proposition(s) encore en attente de jugement.`);
                        return;
                    }
                    await interaction.channel.send(`✅ Système : Groupe de lignes [${v.ligne}] rejetées. Les propositions restent sur la plateforme.`);
                    await retirerValidation();
                    await cleanup.closeMission(interaction.client, v.sheet_id, v.ligne, '');
                });
            } catch (e) {
                console.error("⚠️ ERREUR ORBALE :", e);
                // A decision is not lost with the platform: the judge's vote is taken back, to be given again.
                await db.query('DELETE FROM votes_juges WHERE message_id = ? AND juge_id = ?', [msgId, interaction.user.id]);
                await db.query(`UPDATE validations SET ${val === 'OK' ? 'votes_positifs = votes_positifs' : 'votes_negatifs = votes_negatifs'} - 1 WHERE message_id = ?`, [msgId]);
                await interaction.channel.send(`⚠️ Alerte : Échec de l'écriture sur la plateforme (${e.message}). Votez à nouveau.`);
            }
        } else {
            await interaction.followUp({ content: "Vote enregistré. En attente de la décision finale.", ephemeral: true });
        }
    }

    if (interaction.customId.startsWith('btn_fix_')) {
        const baseName = interaction.customId.split('_')[2];

        const modal = new ModalBuilder()
        .setCustomId(`modal_fix_${baseName}`)
        .setTitle(`Correction pour ${baseName}`);

        const textInput = new TextInputBuilder()
        .setCustomId('new_translation')
        .setLabel("Nouvelle traduction :")
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true);

        modal.addComponents(new ActionRowBuilder().addComponents(textInput));
        await interaction.showModal(modal);
    }
    if (interaction.customId.startsWith('btn_read|')) {
        const parts = interaction.customId.split('|');
        const feuille = parts[1];
        const ligne = parseInt(parts[2], 10);

        await interaction.deferReply({ ephemeral: true });

        try {
            const item = await platformTexts.bubble(feuille, ligne);
            const reponse = platformTexts.formatBubble(item, ligne, feuille, interaction.user.id, false);

            await interaction.editReply(reponse);
        } catch (error) {
            console.error("Erreur bouton Read :", error);
            await interaction.editReply("❌ Erreur lors de la lecture des détails.");
        }
    }
    if (interaction.customId.startsWith('btn_edit|')) {
        const parts = interaction.customId.split('|');
        const feuille = parts[1];
        const ligne = parseInt(parts[2], 10);

        try {
            const item = await platformTexts.bubble(feuille, ligne);
            if (!item) throw new Error(`ligne ${ligne} de ${feuille} introuvable sur la plateforme`);
            const texteActuel = item.fr || '';

            const modal = new ModalBuilder()
            .setCustomId(`modal_save|${feuille}|${ligne}`)
            .setTitle(`Correction : ${feuille} (L.${ligne})`);

            const textInput = new TextInputBuilder()
            .setCustomId('input_trad_fr')
            .setLabel("Traduction (FR)")
            .setStyle(TextInputStyle.Paragraph)
            .setValue(texteActuel)
            .setRequired(true);

            const rowModal = new ActionRowBuilder().addComponents(textInput);
            modal.addComponents(rowModal);
            await interaction.showModal(modal);

        } catch (error) {
            console.error("❌ ERREUR MODALE :", error);
            await interaction.reply({ content: "❌ Impossible d'ouvrir l'éditeur orbal.", ephemeral: true });
        }
    }

    if (interaction.customId.startsWith('btn_revert_')) {
        const baseName = interaction.customId.split('_')[2];

        const parentMessage = await interaction.channel.messages.fetch(interaction.message.reference.messageId);
        const repliqueOriginale = parentMessage.content.split('💬 **Réplique :**\n> ')[1].split('\n')[0];
        const tradAnnulee = interaction.message.content.split('Nouveau texte : `')[1].split('`')[0];

        await interaction.deferUpdate();

        try {
            await platformTexts.replaceTranslation(baseName, tradAnnulee, repliqueOriginale);
            await interaction.editReply({
                content: `⏪ **Restauration effectuée**.\nLe texte original (\`${repliqueOriginale}\`) a été remis à la place de (\`${tradAnnulee}\`).`,
                components: []
            });

        } catch (error) { await interaction.followUp({ content: "❌ Impossible d'annuler.", ephemeral: true }); }
    }

    if (interaction.customId === 'resultats') {
        await interaction.deferUpdate();
        const userId = interaction.user.id;
        const [resultats] = await db.query(`SELECT * FROM users_stats WHERE user_id = ?`, [userId]);
        if (resultats.length < 1 || !resultats[0].resultats_du_jour) return interaction.followUp({ content: "Tu n'as pas proposé de traduction à la dernière mission ! (ou alors il y a un bug)", ephemeral: true });
        await interaction.followUp({ content : resultats[0].resultats_du_jour, ephemeral: true});
    }
}
