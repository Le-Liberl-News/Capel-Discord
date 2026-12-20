const { declencherNouvelleMission, enregistrerMission } = require('../utils/missionLogic.js');
const { verifierSalonPublication } = require('../utils/discordPublication.js');
const { AttachmentBuilder } = require('discord.js');
const { dailySync } = require('../utils/dailySync.js');
const { decouperTexte } = require('../utils/strings.js');

const ROLES_AUTORISES = [
    "1020694737725956106"
];
const SALON_READONLY_ID = "1493171302624657428";
const SALON_VOTE_ID = "1492972991418732685";

module.exports = {
    async execute(interaction) {
        const membreRoles = interaction.member.roles.cache;
        const estAutorise = ROLES_AUTORISES.some(roleId => membreRoles.has(roleId));
        if (!estAutorise) return interaction.reply({ content: "🛑 Tu n'as pas le rôle requis.", ephemeral: true });

        await interaction.deferReply({ ephemeral: true });

        try {
            const targetChannel = await interaction.client.channels.fetch(SALON_READONLY_ID);
            const discu_channel = await interaction.client.channels.fetch(SALON_VOTE_ID);
            const permissionsMission = verifierSalonPublication(targetChannel, interaction.client, { attachmentOptional: true });
            verifierSalonPublication(discu_channel, interaction.client, { attachmentOptional: true });

            const result = await declencherNouvelleMission();
            console.log(`[CAPEL-LOG] Redirection de la mission vers le salon : ${SALON_READONLY_ID}`);
            
            const capelAvatar = new AttachmentBuilder('./capel.gif');
            
            if (typeof result === 'string') { await targetChannel.send(result); return interaction.editReply(result); }

            if (permissionsMission.peutJoindre) {
                await targetChannel.send({ files: [capelAvatar] });
            } else {
                console.warn(`[PERMISSIONS] capel.gif ignoré : permission Joindre des fichiers absente dans ${SALON_READONLY_ID}.`);
            }


            const missionMsg = await targetChannel.send({ content: result.principal });
            const lienMission = `https://discord.com/channels/${interaction.guildId}/${SALON_READONLY_ID}/${missionMsg.id}`;

            const messageAnnonce = `\`\`\`text
    The Orbal Calculator
    CAPEL SYSTEM Ver.7.0
    COPYRIGHT C.T.Z.
    ----------------------------------
    [STATUT]  : NOUVELLE ENTREE DETECTEE
    [REQUETE] : SOUMISSIONS OUVERTES
    ----------------------------------\`\`\`
    **Cible localisée :**
    🔗 [Accéder au bloc de répliques du jour](${lienMission})

    **Fonctions système disponibles :**
    > \`/trad\`    : Transférer vos propositions dans la base de données.
    > \`/context\` : Extraire le script environnant et l'analyse de la situation.
    > (les autres commandes sont détaillées dans le message épinglé sur ce salon)

    *Bonne chance aux participants !*`;

            const tutoMsg = await discu_channel.send({ content: messageAnnonce });

            await enregistrerMission(result.mission, missionMsg.id);
            void dailySync(interaction.client).tick();

            await interaction.editReply(`✅ Mission déployée avec succès dans <#${SALON_READONLY_ID}> !`);

        } catch (err) {
            const messageErreur = err.message || "Erreur inconnue";
            const erreurCourte = messageErreur.substring(0, 1900);

            try { await interaction.editReply("❌ Erreur Test 2 : " + erreurCourte);
            } catch (finalErr) { console.error("Impossible d'envoyer l'erreur à Discord, crash total."); }

            console.error("[CAPEL-ERREUR]", err);
        }
    }
};
