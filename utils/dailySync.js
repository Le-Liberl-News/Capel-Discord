// Keeps the daily mission the same on Discord and on the translation platform: every few seconds, and right after a
// change here, all the proposals and votes of Discord go to the platform, whose own proposals and scores come back.
// A proposal made there gets its message here like the others (its number in `propositions_site`).
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const dailyPlatform = require('./dailyPlatform.js');

const SALON_READONLY_ID = '1493171302624657428';
const EVERY_MS = 20_000;
const RETRY_MS = 5 * 60_000;
const description = texts => Object.values(texts).join('\n---\n').slice(0, 4000);
const voteRow = () => new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('upvote').setStyle(ButtonStyle.Success).setLabel('👍'));
const randomColour = () => '#' + Math.floor(Math.random() * 0xFFFFFF).toString(16).padStart(6, '0');

function parse(texte) {
    try { return JSON.parse(texte); } catch { return null; }
}

function createDailySync({ client, db, platform = dailyPlatform, submissions, cleanup, evaluate, deploy, log = console.error }) {
    let queue = Promise.resolve(), ready = null, lastError = '', retryAt = 0;

    /** One thing at a time: a decision never crosses a synchronisation. */
    function exclusive(work) {
        const result = queue.then(work);
        queue = result.catch(() => {});
        return result;
    }

    const prepare = () => (ready ||= db.query(`
        CREATE TABLE IF NOT EXISTS propositions_site (
            message_id VARCHAR(32) NOT NULL PRIMARY KEY,
            suggestion_id INT NOT NULL UNIQUE,
            auteur VARCHAR(100) NULL
        )`).catch(error => { ready = null; throw error; }));

    const activeMission = async () => (await db.query('SELECT * FROM mission_actuelle WHERE id = 1'))[0][0] || null;

    async function message(id) {
        const channel = await client.channels.fetch(SALON_READONLY_ID);
        return channel.messages.fetch(id);
    }

    async function proposals(mission) {
        const key = [mission.sheet_id, mission.ligne];
        const [rows] = await db.query(`
            SELECT propositions.*, propositions_site.suggestion_id FROM propositions
            LEFT JOIN propositions_site ON propositions_site.message_id = propositions.message_id
            WHERE propositions.sheet_id = ? AND propositions.ligne = ?`, key);
        const [votes] = await db.query(`
            SELECT votes.message_id, votes.user_id FROM votes
            JOIN propositions ON votes.message_id = propositions.message_id
            WHERE propositions.sheet_id = ? AND propositions.ligne = ?`, key);
        return rows.map(row => ({ ...row, votes: votes.filter(vote => vote.message_id === row.message_id).map(vote => String(vote.user_id)) }));
    }

    async function publish(mission, proposal) {
        const couleur = randomColour();
        const channel = await client.channels.fetch(SALON_READONLY_ID);
        const sent = await channel.send({
            embeds: [new EmbedBuilder().setColor(couleur).setDescription(description(proposal.texts))],
            reply: { messageReference: mission.mission_message_id, failIfNotExists: false },
            components: mission.voting ? [voteRow()] : [],
        });
        const userId = proposal.user_id || `site:${proposal.id}`;
        try {
            await db.query('INSERT INTO propositions_site (message_id, suggestion_id, auteur) VALUES (?, ?, ?)', [sent.id, proposal.id, proposal.author || null]);
            await db.query('INSERT INTO propositions (message_id, texte, score, sheet_id, ligne, user_id, couleur) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [sent.id, JSON.stringify(proposal.texts), proposal.score, mission.sheet_id, mission.ligne, userId, couleur]);
        } catch (error) {
            // Without its row it would be posted again each time.
            await db.query('DELETE FROM propositions_site WHERE message_id = ?', [sent.id]).catch(() => {});
            await sent.delete().catch(() => {});
            throw error;
        }
        if (platform.isDiscordUser(userId)) await submissions.credit(userId, mission, sent.id, client);
        evaluate(client, sent, mission, description(proposal.texts), sent.id);
    }

    async function unpublish(mission, row) {
        for (const table of ['propositions', 'votes', 'propositions_site']) await db.query(`DELETE FROM ${table} WHERE message_id = ?`, [row.message_id]);
        if (platform.isDiscordUser(row.user_id)) await submissions.withdraw(row.user_id, mission, row.message_id, client);
        await message(row.message_id).then(found => found.delete()).catch(() => {});
    }

    /** Sends everything, then applies what the platform answers. */
    async function exchange(mission, phase) {
        const day = platform.missionDay(mission);
        const rows = (await proposals(mission)).filter(row => parse(row.texte));
        const state = await platform.sync(day, phase, rows.map(row => ({
            message_id: String(row.message_id), votes: row.votes,
            ...(row.suggestion_id ? { id: row.suggestion_id } : { user_id: String(row.user_id), texts: parse(row.texte) }),
        })));
        const bySite = new Map(rows.filter(row => row.suggestion_id).map(row => [row.suggestion_id, row]));
        const byMessage = new Map(rows.map(row => [String(row.message_id), row]));
        for (const proposal of state.proposals) {
            const row = proposal.origin === 'site' ? bySite.get(proposal.id) : byMessage.get(proposal.message_id);
            if (!row) {
                if (proposal.origin === 'site' && !state.closed) await publish(mission, proposal);
                continue;
            }
            bySite.delete(proposal.id);
            if (Number(row.score) !== proposal.score) await db.query('UPDATE propositions SET score = ? WHERE message_id = ?', [proposal.score, row.message_id]);
            if (proposal.origin === 'site' && description(parse(row.texte)) !== description(proposal.texts)) {
                await db.query('UPDATE propositions SET texte = ? WHERE message_id = ?', [JSON.stringify(proposal.texts), row.message_id]);
                await message(row.message_id).then(found => found.edit({
                    embeds: [new EmbedBuilder().setColor(row.couleur || '#2F3136').setDescription(description(proposal.texts))],
                })).catch(error => log('Réplique du jour : message non modifié :', error.message));
            }
        }
        if (!state.closed) for (const row of bySite.values()) await unpublish(mission, row);
        return state;
    }

    async function now() {
        await prepare();
        const mission = await activeMission();
        if (!platform.missionDay(mission)) return null;
        return exchange(mission, mission.voting ? 'votes' : 'proposals');
    }

    /** Posts a new mission, after what is going on. `still`: checked once its turn has come. */
    const post = ({ another = false, still = async () => true } = {}) => exclusive(async () => {
        await prepare();
        return (await still()) ? deploy({ another }) : null;
    });

    /** The reply published on the platform, if one waits. @returns false while the mission here is not the platform's */
    async function published() {
        const round = await platform.pending();
        if (!round) return true;
        const mission = await activeMission();
        const lines = round.lines.filter(line => line.target).map(line => line.ordinal).join(',');
        if (platform.missionDay(mission) === round.day && mission.nom_feuille === round.script && mission.ligne === lines) {
            await platform.posted();
            return true;
        }
        if (Date.now() < retryAt) return false;
        retryAt = Date.now() + RETRY_MS;
        await prepare();
        await deploy({});
        retryAt = 0;
        return true;
    }

    /** The decisions an administrator took on the platform while the judges were still at it. */
    async function settle() {
        const [pending] = await db.query('SELECT DISTINCT sheet_id, ligne FROM validations');
        for (const row of pending) {
            const day = platform.missionDay(row);
            if (!day || (await platform.state(day)).phase !== 'done') continue;
            await cleanup.closeMission(client, row.sheet_id, row.ligne, '✅ **Décision prise sur la plateforme.**');
        }
    }

    async function tick() {
        if (!client.isReady()) return;
        try {
            await exclusive(async () => { if (await published()) await now(); await settle(); });
            lastError = '';
        } catch (error) {
            if (error.message !== lastError) log('Réplique du jour : synchronisation impossible :', error.message);
            lastError = error.message;
        }
    }

    /** Closes the votes: the last proposals and votes of both sides, then the final scores. */
    const close = mission => exclusive(async () => {
        await prepare();
        if (!platform.missionDay(mission)) return;
        await exchange(mission, mission.voting ? 'votes' : 'proposals');
        await exchange(mission, 'judging');
    });

    async function siteNumber(messageId) {
        await prepare();
        return (await db.query('SELECT suggestion_id FROM propositions_site WHERE message_id = ?', [messageId]))[0][0]?.suggestion_id || null;
    }

    /** Before a proposal is changed ($texts) or removed (null) here: one of the platform is changed there first. */
    const change = (mission, messageId, texts) => exclusive(async () => {
        const id = await siteNumber(messageId);
        if (!id) return;
        const day = platform.missionDay(mission);
        await (texts ? platform.edit(day, id, texts) : platform.remove(day, id));
        if (!texts) await db.query('DELETE FROM propositions_site WHERE message_id = ?', [messageId]);
    });

    /** The judges' decision on a row of `validations`, written on the platform. @returns the bubbles left as they were */
    async function accept(validation, review) {
        const [rows] = await db.query('SELECT message_id, texte FROM propositions WHERE sheet_id = ? AND ligne = ?', [validation.sheet_id, validation.ligne]);
        const winner = rows.find(row => row.texte === validation.texte);
        if (!winner) throw new Error('proposition gagnante introuvable');
        const id = await siteNumber(winner.message_id);
        return platform.accept(platform.missionDay(validation), id ? { id } : { message_id: String(winner.message_id) }, review);
    }

    return { tick, post, close, change, accept, exclusive, start: () => { void tick(); setInterval(tick, EVERY_MS).unref(); } };
}

let shared = null;
/** The bot's own, made on first use. */
function dailySync(client) {
    if (shared) return shared;
    const db = require('./db.js'), cleanup = require('./cleanup.js'), missions = require('./missionLogic.js');
    const { createMissionDeploy } = require('./deployMission.js');
    return shared = createDailySync({
        client, db, cleanup, submissions: require('./submissions.js'), evaluate: require('./ia_eval.js').evaluerProposition,
        deploy: createMissionDeploy({ client, db, cleanup, platform: dailyPlatform, draw: missions.declencherNouvelleMission, save: missions.enregistrerMission }),
    });
}

module.exports = { createDailySync, dailySync };
