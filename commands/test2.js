// /runtrad: another daily reply, in place of the one in progress.
const { dailySync } = require('../utils/dailySync.js');

const ROLES_AUTORISES = [
    "1020694737725956106"
];
const SALON_READONLY_ID = "1493171302624657428";

module.exports = {
    async execute(interaction) {
        const membreRoles = interaction.member.roles.cache;
        const estAutorise = ROLES_AUTORISES.some(roleId => membreRoles.has(roleId));
        if (!estAutorise) return interaction.reply({ content: "🛑 Tu n'as pas le rôle requis.", ephemeral: true });

        await interaction.deferReply({ ephemeral: true });

        try {
            const sync = dailySync(interaction.client);
            const refus = await sync.post({ another: true });
            void sync.tick();
            await interaction.editReply(refus || `✅ Mission déployée avec succès dans <#${SALON_READONLY_ID}> !`);
        } catch (err) {
            console.error("[CAPEL-ERREUR]", err);
            await interaction.editReply("❌ Erreur : " + (err.message || "Erreur inconnue").substring(0, 1900))
                .catch(() => console.error("Impossible d'envoyer l'erreur à Discord."));
        }
    }
};
