const STATUS_DEFINITIONS = {
    gourmand: {
        id: 'gourmand',
        label: 'Boursouflé',
        reaction: 'inflate',
        transformText(text, rng = Math.random) {
            const breaths = ['*pff*', '*ouf*', '*munch*'];
            return text.split(/\s+/).map((w, i) => (i > 0 && rng() < 0.35 ? `${breaths[Math.floor(rng() * breaths.length)]} ${w}` : w)).join(' ');
        },
    },
    intoxique: {
        id: 'intoxique',
        label: 'Intoxiqué',
        reaction: 'sick',
        transformText(text, rng = Math.random) {
            const burps = ['*burp*', '*urp*', '*gloups*'];
            return text.split(/\s+/).map((w, i) => (i > 0 && rng() < 0.35 ? `${burps[Math.floor(rng() * burps.length)]} ${w}` : w)).join(' ');
        },
    },
    paralyse: {
        id: 'paralyse',
        label: 'Paralysé',
        reaction: 'shock',
        transformText(text, rng = Math.random) {
            return text.split(/\s+/).map(w => (w.length > 2 && rng() < 0.5 ? `${w[0]}-${w[0].toLowerCase()}-${w}...` : w)).join(' ');
        },
    },
    sommeil: {
        id: 'sommeil',
        label: 'Endormi',
        reaction: 'sleep',
        transformText(text, rng = Math.random) {
            const zzz = ['Zzz...', 'zZzZzz...', '*bâille*'];
            return text.split(/\s+/).map((w, i) => (i > 0 && rng() < 0.35 ? `${zzz[Math.floor(rng() * zzz.length)]} ${w}` : w)).join(' ') + ' Zzz...';
        },
    },
    mini: {
        id: 'mini',
        label: 'Minuscule',
        reaction: 'shrink',
        transformText(text) {
            return `-# ${text.toLowerCase()}`;
        },
    },
    furax: {
        id: 'furax',
        label: 'Furax',
        reaction: 'angry',
        transformText(text) {
            return `${text.toUpperCase()} !!!`;
        },
    },
    robot: {
        id: 'robot',
        label: 'Robotisé',
        reaction: 'robot',
        transformText(text, rng = Math.random) {
            const tags = ['[OK]', '0x2A', '//', 'return;'];
            const body = text.split(/\s+/).map((w, i) => (i > 0 && rng() < 0.3 ? `${tags[Math.floor(rng() * tags.length)]} ${w}` : w)).join(' ');
            return `\`${body}\``;
        },
    },
    ivre: {
        id: 'ivre',
        label: 'Ivre',
        reaction: 'drunk',
        transformText(text, rng = Math.random) {
            return text.split(/\s+/).map((w, i) => (i > 0 && rng() < 0.35 ? `*hips* ${w}` : w)).join(' ');
        },
    },
    gele: {
        id: 'gele',
        label: 'Gelé',
        reaction: 'freeze',
        transformText(text, rng = Math.random) {
            return text.split(/\s+/).map(w => (w.length > 1 && rng() < 0.55 ? `${w[0]}-${w[0].toLowerCase()}-${w}` : w)).join(' ') + ' *brrr*';
        },
    },
    fantome: {
        id: 'fantome',
        label: 'Spectral',
        reaction: 'ghost',
        transformText(text) {
            return `*oooh...* ${text.split('').join(' ')} *...oooh*`;
        },
    },
    amoureux: {
        id: 'amoureux',
        label: 'Amoureux',
        reaction: 'love',
        transformText(text, rng = Math.random, meta = {}) {
            const partner = meta?.partnerName || 'mon cœur';
            const ends = [` *soupir* ♡`, ` <3`, `... oh ${partner} ♡`];
            const suffix = ends[Math.floor(rng() * ends.length)];
            return `${text.replace(/[.!?]+$/, '')}${suffix}`;
        },
    },
};

const userStatuses = new Map();

function setUserStatus(userId, statusId, partnerName = null, store = userStatuses) {
    if (!userId) return;
    if (!statusId || !STATUS_DEFINITIONS[statusId]) {
        store.delete(userId);
        return;
    }
    store.set(userId, { id: statusId, partnerName: partnerName || null });
}

function getUserStatusEntry(userId, store = userStatuses) {
    const entry = store.get(userId);
    if (!entry) return null;
    return typeof entry === 'string' ? { id: entry, partnerName: null } : entry;
}

function getUserStatus(userId, store = userStatuses) {
    return getUserStatusEntry(userId, store)?.id || null;
}

function applyStatusToText(text, statusId, rng = Math.random, meta = {}) {
    if (!text || !statusId || !STATUS_DEFINITIONS[statusId]) return text;
    return STATUS_DEFINITIONS[statusId].transformText(text, rng, meta);
}

module.exports = {
    STATUS_DEFINITIONS,
    userStatuses,
    setUserStatus,
    getUserStatus,
    getUserStatusEntry,
    applyStatusToText,
};
