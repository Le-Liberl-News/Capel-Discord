const fs = require('node:fs');
const path = require('node:path');

const SKY_ITEMS_PATH = path.join(__dirname, '../resources/pom/sky-items-fr.json');
const LORE_ITEMS_PATH = path.join(__dirname, '../resources/pom/christmas-lore-items.json');
const RAW_GAME_ITEMS = fs.existsSync(SKY_ITEMS_PATH)
    ? JSON.parse(fs.readFileSync(SKY_ITEMS_PATH, 'utf-8'))
    : [];
const GAME_BY_NAME = new Map(RAW_GAME_ITEMS.map(item => [item.name, item]));

// 30 objets diversifiés de Trails in the Sky (icône, nom FR, description FR officielle, statut optionnel)
const CURATED_GAME_SPECS = [
    { name: 'Baume Lacrym', status: null },
    { name: 'Capsule Zeram', status: null },
    { name: 'Poudre Zeram', status: null },
    { name: 'Roche zémurienne', status: null },
    { name: 'Harmonica de Joshua', status: null },
    { name: 'Gospel original', status: null },
    { name: 'Strega-B1', status: null },
    { name: 'Talisman de Carnelia', status: 'amoureux' },
    { name: 'Ceinture de gladiateur', status: 'furax' },
    { name: 'Voile des brumes', status: 'fantome' },
    { name: 'Chocolats amers', status: 'gourmand' },
    { name: 'Castella angulaire', status: 'gourmand' },
    { name: 'Omelette intense', status: 'gourmand' },
    { name: 'Tempura divine', status: 'gourmand' },
    { name: 'Carnelia - Chapitre 1', status: 'sommeil' },
    { name: 'Jack, joueur invétéré - Vol.1', status: null },
    { name: 'Carnet de bracer novice', status: null },
    { name: 'Appareil photo orbal', status: null },
    { name: 'Clé de contact du Lynx', status: null },
    { name: "Billet d'embarquement", status: null },
    { name: 'Photo de Joshua', status: 'amoureux' },
    { name: 'Canne en bambou', status: null },
    { name: 'PV 1', status: null },
    { name: 'Action 3', status: null },
    { name: 'Esprit 3', status: 'gele' },
    { name: 'Chance', status: null },
    { name: 'Uniforme de Jenis', status: null },
    { name: 'Piment rouge', status: 'furax' },
    { name: 'Champignon luciole', status: 'intoxique' },
    { name: 'Cristal de données Z', status: 'robot' },
];

const GAME_ITEMS = CURATED_GAME_SPECS.map(spec => {
    const found = GAME_BY_NAME.get(spec.name);
    return {
        kind: 'item',
        name: spec.name,
        description: found?.description || 'Objet emblématique de Trails in the Sky.',
        icon: found?.icon ?? 15,
        status: spec.status,
    };
});

function loadLoreItems() {
    if (!fs.existsSync(LORE_ITEMS_PATH)) return [];
    try {
        const parsed = JSON.parse(fs.readFileSync(LORE_ITEMS_PATH, 'utf-8'));
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function saveLoreItems(items) {
    const cleaned = items.map(item => ({
        kind: 'lore',
        name: String(item.name || '').trim() || 'Objet sans nom',
        icon: typeof item.icon === 'number' ? item.icon : 15,
        status: item.status || null,
        description: String(item.description || '').trim(),
    }));
    fs.writeFileSync(LORE_ITEMS_PATH, JSON.stringify(cleaned, null, 2) + '\n', 'utf-8');
    return cleaned;
}

const LORE_ITEMS = loadLoreItems();

// 20 Arts de Trails in the Sky (nom FR, description FR, élément, type, effet natif .ef pré-cuit, statut optionnel)
const SKY_ARTS = [
    { kind: 'art', name: 'Marteau Rocheux', element: 'earth', artType: 'attaque', fx: 'earth_lance', status: null, description: 'Cible unique - Attaque : Largue un rocher sur un ennemi.' },
    { kind: 'art', name: 'Souffle Pétrifiant', element: 'earth', artType: 'attaque', fx: 'earth_guard', status: 'paralyse', description: 'Cible unique - Attaque : Souffle un gaz pétrifiant sur un ennemi.' },
    { kind: 'art', name: 'Géo-catastrophe', element: 'earth', artType: 'attaque', fx: 'earth_quake', status: null, description: 'Tout le terrain - Attaque : Fait trembler le sol avec un fracas titanesque.' },
    { kind: 'art', name: 'Jet Aqueux', element: 'water', artType: 'attaque', fx: 'water_jet', status: null, description: 'Cible unique - Attaque : Projette un puissant jet de glace.' },
    { kind: 'art', name: 'Poussière de Diamant', element: 'water', artType: 'attaque', fx: 'freeze', status: 'gele', description: 'Zone (M) - Attaque : Enveloppe la cible dans un blizzard glacial.' },
    { kind: 'art', name: 'Cocytus', element: 'water', artType: 'attaque', fx: 'freeze', status: 'gele', description: 'Zone (G) - Attaque : Déchaîne une tempête polaire dévastatrice.' },
    { kind: 'art', name: 'Boule de Feu', element: 'fire', artType: 'attaque', fx: 'fire_ball', status: null, description: 'Cible unique - Attaque : Lance une sphère de flammes ardentes.' },
    { kind: 'art', name: 'Chute Météorique', element: 'fire', artType: 'attaque', fx: 'ragna', status: 'furax', description: 'Zone (G) - Attaque : Fait pleuvoir des météores enflammés.' },
    { kind: 'art', name: 'Éruption Solaire', element: 'fire', artType: 'attaque', fx: 'fire_beam', status: null, description: 'Tout le terrain - Attaque : Libère une vague de chaleur solaire.' },
    { kind: 'art', name: 'Aéro-tempête', element: 'wind', artType: 'attaque', fx: 'wind_storm', status: null, description: 'Zone (M) - Attaque : Soulève un tourbillon de lames de vent.' },
    { kind: 'art', name: 'Foudroiement', element: 'wind', artType: 'attaque', fx: 'wind_storm', status: 'paralyse', description: 'Zone (M) - Attaque : Fait tomber la foudre sur la cible.' },
    { kind: 'art', name: 'Déflagration Ragna', element: 'wind', artType: 'attaque', fx: 'ragna', status: 'paralyse', description: 'Tout le terrain - Attaque : Déchaîne une tempête électrique.' },
    { kind: 'art', name: 'Lance Obscure', element: 'time', artType: 'attaque', fx: 'dark_lance', status: 'fantome', description: 'Cible unique - Attaque : Transperce la cible avec une lance d’ombre.' },
    { kind: 'art', name: 'Porte des Enfers', element: 'time', artType: 'attaque', fx: 'dark_matter', status: 'intoxique', description: 'Zone (G) - Attaque : Ouvre une faille ténébreuse sous la cible.' },
    { kind: 'art', name: 'Géhenne Blanche', element: 'time', artType: 'attaque', fx: 'dark_matter', status: 'fantome', description: 'Tout le terrain - Attaque : Engloutit la zone dans une lumière abyssale.' },
    { kind: 'art', name: 'Matière Noire', element: 'space', artType: 'attaque', fx: 'dark_matter', status: 'mini', description: 'Zone (G) - Attaque : Comprime la gravité autour de la cible.' },
    { kind: 'art', name: "Épines d'Argent", element: 'mirage', artType: 'attaque', fx: 'silver_thorn', status: null, description: 'Zone (M) - Attaque : Fait jaillir des lames illusoires argentées.' },
    { kind: 'art', name: 'Douleur Fantôme', element: 'mirage', artType: 'attaque', fx: 'dark_lance', status: 'sommeil', description: 'Zone (G) - Attaque : Plonge la cible dans une torpeur illusoire.' },
    { kind: 'art', name: 'Alacrymalia', element: 'water', artType: 'soin', fx: 'heal', status: null, description: 'Zone (G) - Soin : Restaure abondamment les PV avec une lumière apaisante.' },
    { kind: 'art', name: 'Crest', element: 'earth', artType: 'buff', fx: 'crest', status: null, description: 'Cible unique - Soutien : Enveloppe d’un bouclier doré protecteur.' },
];

const EMPTY_GIFT = {
    kind: 'empty',
    name: 'Cadeau vide',
    icon: null,
    status: 'furax',
    description: "Il n'y a absolument rien à l'intérieur… juste du papier froissé.",
};

const LOVED_BY_RECEIVER = {
    Estelle: ['Strega-B1', 'Canne en bambou', 'Harmonica de Joshua', 'Photo de Joshua'],
    Dorothy: ['Appareil photo orbal'],
    Scherazard: ['Bière dorée de Grancel'],
    Olivier: ['Bière dorée de Grancel'],
    Kloe: ['Plume glacée de Sieg', 'Talisman de Carnelia'],
    Tita: ['Appareil photo orbal', 'Cristal de données Z'],
    'Professeur Russell': ['Cristal de données Z', 'Gospel original'],
};

const MUNDANE_ITEMS = new Set([
    "Billet d'embarquement",
    'Carnet de bracer novice',
    'Uniforme de Jenis',
    'PV 1',
    'Chance',
    'Action 3',
]);

const OUROBOROS = new Set(['Weissmann', 'Loewe', 'Luciola', 'Walter', 'Bleublanc', 'Campanella', 'Renne', 'Gilbert']);

function getAppreciation({ giverName, receiverName, gift }) {
    if (!gift || gift.kind === 'empty' || gift.status) return null;
    if (gift.kind === 'art') return gift.artType === 'attaque' ? 'disappointed' : 'happy';
    if (LOVED_BY_RECEIVER[receiverName]?.includes(gift.name)) return 'happy';
    const giverEvil = OUROBOROS.has(giverName);
    const receiverEvil = OUROBOROS.has(receiverName);
    if (giverEvil !== receiverEvil && MUNDANE_ITEMS.has(gift.name)) return 'disappointed';
    if (MUNDANE_ITEMS.has(gift.name)) {
        const hash = (String(giverName).length * 17 + String(receiverName).length * 31 + gift.name.length) % 10;
        return hash < 6 ? 'disappointed' : 'happy';
    }
    return 'happy';
}

function getAllItems() {
    return [...GAME_ITEMS, ...loadLoreItems(), EMPTY_GIFT, ...SKY_ARTS];
}

const SKY_ITEMS = getAllItems();

function pickRandomGift(rng = Math.random) {
    const all = getAllItems();
    const index = Math.floor(rng() * all.length);
    return all[Math.min(index, all.length - 1)];
}

module.exports = {
    SKY_ITEMS,
    GAME_ITEMS,
    LORE_ITEMS,
    EMPTY_GIFT,
    SKY_ARTS,
    LORE_ITEMS_PATH,
    loadLoreItems,
    saveLoreItems,
    getAllItems,
    getAppreciation,
    pickRandomGift,
};
