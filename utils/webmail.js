// The team's mailbox through its webmail (Roundcube 1.6): the Capel's host lets no IMAP connection out, only the web.
// The same requests as the webmail's own page: the login form, the list, a mail's source, "move" and "mark as read".
// The session is kept from one request to the next and opened again when it has expired. Nothing here is logged.
const MAX_SOURCE = 3 * 1024 * 1024; // of a mail's source: past it only attachments are cut
const MAX_PAGES = 10;

const failure = (code, extra = {}) => Object.assign(new Error(`webmail : ${code}`), { code }, extra);

// The commands of an answer: `this.name(json, json…);`, one per line.
function commands(exec) {
    return String(exec || '').split('\n').map(line => line.trim().match(/^(?:this|parent\.rcmail|rcmail)\.(\w+)\((.*)\);$/)).filter(Boolean).map(([, name, args]) => {
        try { return { name, args: JSON.parse(`[${args}]`) }; } catch { return { name, args: [] }; }
    });
}

function createWebmail({ url, user, password, fetch = globalThis.fetch }) {
    const base = `${url.replace(/\/+$/, '')}/`;
    const cookies = new Map();
    let token = null, queue = Promise.resolve();

    async function request(query, { form, ajax } = {}) {
        let response;
        try {
            response = await fetch(`${base}?${new URLSearchParams(query)}`, {
                method: form ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(30_000),
                headers: {
                    'Accept-Language': 'en-US,en', Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
                    ...(ajax ? { 'X-Roundcube-Request': token, 'X-Requested-With': 'XMLHttpRequest' } : {}),
                },
                body: form ? new URLSearchParams(form) : undefined,
            });
        } catch (error) {
            throw failure(error.cause?.code || error.name);
        }
        for (const line of response.headers.getSetCookie()) {
            const [, name, value] = line.match(/^([^=]+)=([^;]*)/) || [];
            if (!name) continue;
            if (value === '-del-' || value === '') cookies.delete(name); else cookies.set(name, value);
        }
        return response;
    }

    const tokenOf = html => html.match(/"request_token":"([^"]+)"/)?.[1] || html.match(/name="_token"[^>]*value="([^"]+)"/)?.[1];

    async function login() {
        cookies.clear();
        token = null;
        const page = await request({ _task: 'login' });
        if (!page.ok) throw failure(`HTTP ${page.status}`);
        const first = tokenOf(await page.text());
        if (!first) throw failure('PAGE_INCONNUE');
        const answer = await request({ _task: 'login' }, { form: { _token: first, _task: 'login', _action: 'login', _timezone: 'Europe/Paris', _url: '', _user: user, _pass: password } });
        const html = await answer.text();
        if (answer.status !== 302) {
            // 401 for a wrong password, but also when the webmail itself cannot reach the mailbox ("La connexion au
            // serveur de stockage a échoué"). This webmail speaks French whatever the language asked.
            if (/login failed|la connexion a (?:é|\\u00e9)chou/i.test(html)) throw failure('REFUSE', { authenticationFailed: true });
            throw failure(answer.status === 401 ? 'CONNEXION_IMPOSSIBLE' : `HTTP ${answer.status}`);
        }
        const inbox = await request({ _task: 'mail' });
        const opened = await inbox.text();
        if (!inbox.ok || /name="_pass"/.test(opened) || !tokenOf(opened)) throw failure('SESSION_REFUSEE');
        token = tokenOf(opened);
    }

    // One request at a time; `work` gives undefined when the session had expired: logged in again, once.
    function run(work) {
        const result = queue.then(async () => {
            if (!token) await login();
            let value = await work();
            if (value === undefined) { await login(); value = await work(); }
            if (value === undefined) { token = null; throw failure('SESSION_EXPIREE'); }
            return value;
        });
        queue = result.catch(() => {});
        return result;
    }

    async function ajax(query, form) {
        const response = await request({ ...query, _remote: '1' }, { ajax: true, form: form && { ...form, _remote: '1', _token: token } });
        if (response.status === 403) { await response.body?.cancel(); return undefined; }
        if (!response.ok) throw failure(`HTTP ${response.status}`);
        const answer = await response.json().catch(() => null);
        if (!answer) return undefined;
        const list = commands(answer.exec);
        return list.some(one => one.name === 'session_error') ? undefined : { env: answer.env || {}, list };
    }

    return {
        // Every mail of a folder: [{ uid, seen }], oldest first. The order shown in the webmail is the team's own
        // setting and is left alone, so a new mail may be on any page.
        list: folder => run(async () => {
            const mails = new Map();
            let pages = 1;
            for (let page = 1; page <= Math.min(pages, MAX_PAGES); page++) {
                const answer = await ajax({ _task: 'mail', _action: 'list', _mbox: folder, _page: String(page) });
                if (!answer) return undefined;
                if (answer.env.messagecount === undefined) throw failure('LISTE_ILLISIBLE');
                for (const { args: [uid, , flags] } of answer.list.filter(one => one.name === 'add_message_row')) {
                    // Another folder's list (two windows of the same session): never mixed up.
                    if (flags?.mbox !== folder) throw failure('DOSSIER_INATTENDU');
                    mails.set(Number(uid), { uid: Number(uid), seen: !!flags.seen });
                }
                if (page === 1 && Number(answer.env.messagecount) > 0 && !mails.size) throw failure('LISTE_ILLISIBLE');
                pages = Number(answer.env.pagecount) || 1;
            }
            return [...mails.values()].sort((a, b) => a.uid - b.uid);
        }),

        // A mail as it was received, without marking it read; null when it is no longer there.
        source: (folder, uid) => run(async () => {
            const response = await request({ _task: 'mail', _action: 'viewsource', _mbox: folder, _uid: String(uid), _save: '1', _token: token });
            const attached = /^attachment/i.test(response.headers.get('content-disposition') || '');
            if (!attached) {
                await response.body?.cancel();
                if (response.status >= 500) return null;
                return undefined;
            }
            const chunks = [];
            let size = 0;
            for await (const chunk of response.body) {
                chunks.push(chunk);
                size += chunk.length;
                if (size >= MAX_SOURCE) break;
            }
            return size ? Buffer.concat(chunks).subarray(0, MAX_SOURCE) : null;
        }),

        move: (folder, uid, target) => run(async () => {
            const answer = await ajax({ _task: 'mail', _action: 'move' }, { _mbox: folder, _uid: String(uid), _target_mbox: target });
            return answer && succeeded(answer);
        }),

        markRead: (folder, uid) => run(async () => {
            const answer = await ajax({ _task: 'mail', _action: 'mark' }, { _mbox: folder, _uid: String(uid), _flag: 'read' });
            return answer && succeeded(answer);
        }),
    };
}

// The webmail says how it went in the message it shows: "confirmation", or "error"/"warning".
function succeeded({ list }) {
    const kinds = list.filter(one => one.name === 'display_message').map(one => one.args[1]);
    return kinds.includes('confirmation') && !kinds.includes('error');
}

module.exports = { createWebmail, commands };
