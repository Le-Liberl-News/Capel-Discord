const { EmbedBuilder } = require('discord.js');
const db = require('../utils/db.js');
const { missionDay, round } = require('../utils/dailyPlatform.js');

module.exports = {
    async execute(interaction) {
        await interaction.deferReply({ ephemeral: true });

        try {
            const [mission_rows] = await db.query('SELECT * FROM mission_actuelle WHERE id = 1');
            const mission = mission_rows[0];
            if (!mission) return interaction.editReply("❌ Aucune réplique du jour n'est actuellement définie.");

            const tirage = missionDay(mission) ? await round(missionDay(mission)) : null;
            if (!tirage) return interaction.editReply("❌ Impossible de récupérer le contexte depuis la plateforme.");

            const premiere = tirage.lines.findIndex(line => line.target);
            const derniere = tirage.lines.findLastIndex(line => line.target);
            const citer = texte => texte.replace(/\n/g, '\n> ');

            let texteContexte = "";
            for (const line of tirage.lines.slice(Math.max(0, premiere - 3), derniere + 4)) {
                if (!line.jp && !line.en) continue;

                const perso = line.character || "???";
                const repliques = `> 🇯🇵 ${line.jp ? citer(line.jp) : "..."}\n> 🇺🇸 ${line.en ? citer(line.en) : "..."}\n`;
                if (line.target) {
                    texteContexte += `\n🎯 **[LIGNE ${line.ordinal}] ${perso}**\n${repliques}`;
                } else {
                    texteContexte += `\n*[Ligne ${line.ordinal}]* **${perso}**\n${repliques}${line.fr ? `> 🇫🇷 ${citer(line.fr)}\n` : ""}`;
                }
            }

            let scriptSafe = texteContexte;
            if (scriptSafe.length > 4000) scriptSafe = scriptSafe.substring(0, 4000) + "\n...[Texte tronqué car trop long]...";

            if (mission.context) {
                let iaSafe = mission.context;
                if (iaSafe.length > 4000) iaSafe = iaSafe.substring(0, 4000) + "...";

                const embedIA = new EmbedBuilder()
                    .setColor('#4A90E2')
                    .setTitle(`Résumé et remarques`)
                    .setDescription(iaSafe);
                await interaction.editReply({ embeds: [embedIA] });

                const embedScript = new EmbedBuilder()
                    .setColor('#2F3136')
                    .setTitle(`📚 Script : ${mission.nom_feuille}\n📍 Lieu : ${mission.endroit}`)
                    .setDescription(`**Autour du bloc ${mission.ligne} :**\n${scriptSafe}`)
                await interaction.followUp({ embeds: [embedScript], ephemeral: true });

            } else {
                const embedScript = new EmbedBuilder()
                    .setColor('#2F3136')
                    .setTitle(`📚 Contexte : ${mission.nom_feuille}\n📍 Lieu : ${mission.endroit}`)
                    .setDescription(`**Script (Autour du bloc ${mission.ligne}) :**\n${scriptSafe}`)
                await interaction.editReply({ embeds: [embedScript] });
            }

        } catch (err) {
            console.error("Erreur /context :", err);
            await interaction.editReply("❌ Une erreur est survenue lors de la récupération du contexte.");
        }
    }
};
