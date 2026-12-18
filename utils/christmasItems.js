const fs = require('node:fs');
const path = require('node:path');

const SKY_ITEMS_PATH = path.join(__dirname, '../resources/pom/sky-items-fr.json');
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
    { name: 'Gospel original', status: 'robot' },
    { name: 'Strega-B1', status: null },
    { name: 'Talisman de Carnelia', status: null },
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
    { name: 'Photo de Joshua', status: null },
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

// 10 objets du lore / Noël (absents de la table du jeu, chacun lié à un statut)
const LORE_ITEMS = [
    { kind: 'lore', name: 'Bière dorée de Grancel', icon: 14, status: 'ivre', description: "Une pinte mousseuse brassée spécialement pour le réveillon à la capitale." },
    { kind: 'lore', name: "Boîte de chocolats d'Estelle", icon: 19, status: 'gourmand', description: "Une boîte géante de truffes au lait offerte sans modération." },
    { kind: "lore", name: "Bûche de Noël douteuse d'Orvid", icon: 20, status: 'intoxique', description: "Personne n'ose demander avec quels ingrédients de monstre elle a été préparée." },
    { kind: 'lore', name: 'Peluche de Pom Doré', icon: 15, status: 'mini', description: "Une peluche rarissime qui rétrécit quiconque la serre trop fort." },
    { kind: 'lore', name: 'Bonbon pétillant au Septium', icon: 37, status: 'paralyse', description: "Ça crépite sur la langue… et dans tout le système nerveux." },
    { kind: 'lore', name: 'Tisane apaisante de la Reine Alicia', icon: 17, status: 'sommeil', description: "Une infusion royale aux herbes de Grancel qui endort en trois gorgées." },
    { kind: 'lore', name: "Manuel d'Orbment de la Fondation Centrale", icon: 21, status: 'robot', description: "Lecture si dense qu'on finit par penser en binaire." },
    { kind: 'lore', name: 'Pull moche tricoté par Cassius', icon: 10, status: 'furax', description: "Il gratte tellement que même un Bracer de rang S perd son calme." },
    { kind: 'lore', name: 'Plume glacée de Sieg', icon: 16, status: 'gele', description: "Un souffle hivernal venu du ciel de Liberl qui gèle tout sur son passage." },
    { kind: "lore", name: "Poudre d'étoile de Campanella", icon: 38, status: 'fantome', description: "Un tour du Bouffon qui vous rend à moitié invisible." },
];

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

const SKY_ITEMS = [...GAME_ITEMS, ...LORE_ITEMS, ...SKY_ARTS];

function pickRandomGift(rng = Math.random) {
    const index = Math.floor(rng() * SKY_ITEMS.length);
    return SKY_ITEMS[Math.min(index, SKY_ITEMS.length - 1)];
}

module.exports = {
    SKY_ITEMS,
    GAME_ITEMS,
    LORE_ITEMS,
    SKY_ARTS,
    pickRandomGift,
};
