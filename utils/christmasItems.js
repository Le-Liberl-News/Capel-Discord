const fs = require('node:fs');
const path = require('node:path');

const SKY_ITEMS_PATH = path.join(__dirname, '../resources/pom/sky-items-fr.json');
const GAME_ITEMS = fs.existsSync(SKY_ITEMS_PATH)
    ? JSON.parse(fs.readFileSync(SKY_ITEMS_PATH, 'utf-8'))
    : [];

// Quelques objets inventés pour le fun, mélangés aux vrais objets du jeu
const FUN_ITEMS = [
    { name: "Pull moche de Noël tricoté par Estelle", category: "fun", icon: null, description: "Les coutures sont artisanales, mais c'est fait avec le cœur." },
    { name: "Ticket de réduction de 5 % chez Orvid", category: "fun", icon: null, description: "Valable uniquement sur les ingrédients suspects." },
    { name: "Autographe d'Olivier en slip de bain", category: "fun", icon: null, description: "Une pièce de collection dont personne ne voulait vraiment." },
    { name: "Chèque-cadeau pour une nuit chez Anton", category: "fun", icon: null, description: "Garanti 100 % drame romantique et quiproquos." },
    { name: "Bouteille d'eau du Lac Valleria (millésime 1202)", category: "fun", icon: null, description: "C'est juste de l'eau du lac, mais l'étiquette est classe." },
    { name: "Mini-canon Orbal de Noël (calibre fête)", category: "fun", icon: null, description: "Tita jure que ça ne tire que des confettis. Normalement." },
    { name: "Boîte de chocolats signée Bleublanc", category: "fun", icon: null, description: "La boîte est vide, mais il y a une énigme dedans." },
    { name: "Photographie floue d'un Pom par Dorothy", category: "fun", icon: null, description: "On ne voit rien, mais c'est un chef-d'œuvre d'après Nial." },
    { name: "Tasse « Meilleur Bracer du Jour »", category: "fun", icon: null, description: "Offert par Jean avec un sourire fatigué." },
    { name: "Bon pour une séance de bricolage avec le Prof. Russell", category: "fun", icon: null, description: "Prévoir un extincteur et des lunettes de protection." }
];

const SKY_ITEMS = [...GAME_ITEMS, ...FUN_ITEMS];

function pickRandomGift(rng = Math.random) {
    const index = Math.floor(rng() * SKY_ITEMS.length);
    return SKY_ITEMS[Math.min(index, SKY_ITEMS.length - 1)];
}

module.exports = {
    SKY_ITEMS,
    GAME_ITEMS,
    FUN_ITEMS,
    pickRandomGift,
};
