// Posts the daily mission on Discord: at midnight, for /runtrad, or when an administrator published one on the platform.
const { AttachmentBuilder } = require('discord.js');
const { verifierSalonPublication } = require('./discordPublication.js');

const SALON_READONLY_ID = '1493171302624657428';
const SALON_VOTE_ID = '1492972991418732685';

/** The announcement in the channel where people talk. */
function announcement(lien, multiplicateur) {
    const bonus = (multiplicateur - 1) * 100;
    return `\`\`\`text
    The Orbal Calculator
    CAPEL SYSTEM Ver.7.0
    COPYRIGHT C.T.Z.
    ----------------------------------
    [STATUT]  : NOUVELLE ENTREE DETECTEE
    [REQUETE] : SOUMISSIONS OUVERTES
    ----------------------------------\`\`\`
    **Cible localisée :**
    🔗 [Accéder au bloc de répliques du jour](${lien})

    **Fonctions système disponibles :**
    > \`/trad\`    : Transférer vos propositions dans la base de données.
    > \`/context\` : Extraire le script environnant et l'analyse de la situation.
    > (les autres commandes sont détaillées dans le message épinglé sur ce salon)
    ${bonus > 0 ? `\nBonus de ${bonus} % sur les propositions soumises aujourd'hui !` : ''}
    *Bonne chance aux participants !*`;
}

/** `draw` and `save`: declencherNouvelleMission and enregistrerMission. */
function createMissionDeploy({ client, db, platform, cleanup, draw, save, log = console.error }) {
    /** The mission replaced: its proposals and votes go (the platform keeps them), unless the judges are at it. */
    async function clearPrevious() {
        const [[previous]] = await db.query('SELECT sheet_id, ligne FROM mission_actuelle WHERE id = 1');
        if (!previous) return;
        const key = [previous.sheet_id, previous.ligne];
        const [judged] = await db.query('SELECT 1 FROM validations WHERE sheet_id = ? AND ligne = ? LIMIT 1', key);
        if (!judged.length) await cleanup.closeMission(client, ...key);
    }

    /** @returns {Promise<string|null>} why there is none to post */
    return async function deploy({ another = false } = {}) {
        const channel = await client.channels.fetch(SALON_READONLY_ID);
        const talk = await client.channels.fetch(SALON_VOTE_ID);
        const { peutJoindre } = verifierSalonPublication(channel, client, { attachmentOptional: true });
        verifierSalonPublication(talk, client, { attachmentOptional: true });

        const result = await draw({ another });
        if (typeof result === 'string') { await channel.send(result); return result; }

        if (peutJoindre) await channel.send({ files: [new AttachmentBuilder('./capel.gif')] });
        const message = await channel.send({ content: result.principal });
        await clearPrevious();
        await save(result.mission, message.id);
        // From here the mission is on: what follows never posts it again.
        await platform.posted().catch(error => log('Réplique du jour : plateforme non prévenue :', error.message));
        const lien = `https://discord.com/channels/${channel.guildId}/${SALON_READONLY_ID}/${message.id}`;
        await talk.send({ content: announcement(lien, result.mission.multiplicateur) })
            .catch(error => log('Réplique du jour : annonce non envoyée :', error.message));
        return null;
    };
}

module.exports = { createMissionDeploy };
