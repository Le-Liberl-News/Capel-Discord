// The daily reply, on the translation platform in place of the Google sheets (its app/DailyDiscord.php): the platform
// draws it and shows the same one, Capel leads the round. `mission_actuelle.sheet_id` is "daily:<day>" and `ligne` the
// bubbles' numbers in their file.
const platformTexts = require('./platformTexts.js');

const PREFIX = 'daily:';
const ENDPOINT = '/plateforme/api/daily-round.php';

const sheetId = day => PREFIX + day;
/** The day of a mission (or of a row of its tables), null for one drawn from the sheets. */
const missionDay = row => (String(row?.sheet_id || '').startsWith(PREFIX) ? row.sheet_id.slice(PREFIX.length) : null);
/** False for a proposal of the platform whose author has no Discord account there ("site:<id>"): no XP, no mention. */
const isDiscordUser = userId => /^\d+$/.test(String(userId));

const post = body => platformTexts.request(ENDPOINT, { method: 'POST', body });
/** `another`: never the reply in progress (/runtrad). */
const draw = async (another = false) => (await post({ action: 'draw', another })).round;
/** The reply an administrator published on the platform, until it is posted here. */
const pending = async () => (await platformTexts.request(ENDPOINT, { query: { pending: 1 }, auth: true })).round;
const posted = () => post({ action: 'posted' });
const sync = async (day, phase, proposals) => (await post({ action: 'sync', day, phase, proposals })).state;
const edit = (day, id, texts) => post({ action: 'edit', day, id, texts });
const remove = (day, id) => post({ action: 'remove', day, id });
const accept = async (day, proposal, review) => (await post({ action: 'accept', day, ...proposal, review })).kept;
const finish = day => post({ action: 'finish', day });
const round = async day => (await platformTexts.request(ENDPOINT, { query: { day }, auth: true })).round;
const state = async day => (await platformTexts.request(ENDPOINT, { query: { day, state: 1 }, auth: true })).state;

/** A round as the rest of the bot knows a mission. */
function mission(drawn) {
    const lines = drawn.lines.filter(line => line.target);
    return {
        feuille: { id: sheetId(drawn.day), nom: drawn.script, endroit: drawn.place, lien: drawn.url },
        bulle: {
            nom_perso: lines[0].character || '*Inconnu*',
            lignes: lines.map(line => line.ordinal).join(','),
            jap: lines.map(line => line.jp).join(' |BR| '),
            eng: lines.map(line => line.en).join(' |BR| '),
        },
        script: scriptText(drawn),
    };
}

/** The whole file for the AI prompts, the mission's bubbles marked. */
function scriptText(drawn) {
    return drawn.lines.filter(line => line.en.trim() || line.jp.trim()).map(line => (line.target
        ? `\n>>> CIBLE [Ligne ${line.ordinal}] ${line.character} : ${line.jp.trim() || 'N/A'} | ${line.en.trim()} <<<\n`
        : `[${line.character}] : ${line.en.trim()}\n`)).join('');
}

/** The script of a saved mission. */
async function missionScript(row) {
    try {
        const day = missionDay(row);
        const drawn = day && await round(day);
        return drawn ? scriptText(drawn) : 'Script indisponible.';
    } catch (error) {
        console.error('Erreur lors de la récupération du script :', error.message);
        return 'Script indisponible.';
    }
}

module.exports = { sheetId, missionDay, isDiscordUser, draw, pending, posted, sync, edit, remove, accept, finish, round, state, mission, missionScript };
