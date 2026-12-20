const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const db = require('./db.js');
require('dotenv').config();
const { recupererLexique } = require('./sheetManager.js');
const { missionScript } = require('./dailyPlatform.js');

const genAI = new GoogleGenerativeAI(process.env.API_GEMINI);

async function evaluerProposition(client, messageDiscord, mission, textePropose, propositionId) {
    try {
        const lexique_string = await recupererLexique();
        const contexte_texte = await missionScript(mission);

        const promptSysteme = `
Donne un rapport HYPER SUCCINCT sous la forme d'une liste de toutes les fautes de syntaxe, de conjugaison, de grammaire, de ligatures, d'accords en restant purement factuel. Si la traduction est parfaite linguistiquement, tu le dis et tu t'arrêtes là sans développer.

BLOC ORIGINAL (Japonais) : 
"${mission.texte_jap}"

TRADUCTION PROPOSÉE (Bulles séparées par des tirets) : 
"${textePropose}"

CONSIGNE : Utilise le lexique suivant pour vérifier les termes propres à l'univers :
${lexique_string}

CONTEXTE : Voici le script entourant les répliques (cibles marquées par >>> CIBLE <<<) :
${contexte_texte}`;

        const model = genAI.getGenerativeModel({ model: "models/gemma-4-31b-it" });
        
        console.log(`[IA] Lancement de l'évaluation pour la proposition ${propositionId}...`);
        const reponseJSON = await model.generateContent({
            contents: [{ role: "user", parts: [{ text: promptSysteme }] }],
            generationConfig: {
                thinkingConfig: { includeThoughts: true }
            }
        });

        let texteFinal = "";

        for (const part of reponseJSON.response.candidates[0].content.parts) {
            if (part.text) texteFinal = part.text.trim();
        }

        console.log(`[DEBUG-SQL] Tentative d'UPDATE sur message_id: ${propositionId}`);
        const [result_db] = await db.query('UPDATE propositions SET gemma_eval = ? WHERE message_id = ?',[texteFinal, String(propositionId)]);
        console.log(`[DEBUG-SQL] Lignes modifiées : ${result_db.affectedRows}`);

        const nouveauBouton = new ButtonBuilder()
            .setCustomId(`voir_rapport_${propositionId}`)
            .setLabel(`Langue`)
            .setStyle(ButtonStyle.Secondary);

        const ancienneRow = messageDiscord.components[0];
        let row;
        if (ancienneRow) {
            row = ActionRowBuilder.from(ancienneRow).addComponents(nouveauBouton);
        } else {
            row = new ActionRowBuilder().addComponents(nouveauBouton);
        }
        await messageDiscord.edit({ components: [row] });

    } catch (err) { console.error("❌ Échec de l'évaluation IA :", err); }
}

module.exports = { evaluerProposition };
