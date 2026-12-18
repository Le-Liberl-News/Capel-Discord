// Catalogue d'objets de Trails in the Sky (FC / SC / The 3rd) + quelques objets inventés pour l'événement de Noël.
// Chaque objet possède un nom, une catégorie (pour l'icône vectorielle) et une courte description festive.

const SKY_ITEMS = [
    // --- Consommables & Soin ---
    { name: "Baume de Larme", category: "potion", description: "Indispensable après une bataille de boules de neige un peu trop intense." },
    { name: "Baume de Larme S", category: "potion", description: "Pour soigner même les pires engelures de Grancel." },
    { name: "Goutte de Zeram", category: "potion", description: "Un miracle en flacon… à ne pas boire d'un coup au réveillon !" },
    { name: "Capsule de Zeram", category: "potion", description: "Le cadeau ultime pour survivre aux fêtes de fin d'année." },
    { name: "Onguent de Revivification", category: "potion", description: "Utile le lendemain matin du banquet royal." },
    { name: "Sérum d'Énergie", category: "potion", description: "Recharge les PC avant d'ouvrir les autres paquets." },
    { name: "Sérum d'Énergie S", category: "potion", description: "De quoi lancer un S-Craft sous le sapin." },
    { name: "Goutte d'EP", category: "potion", description: "Pour que votre orbment tienne jusqu'à minuit." },
    { name: "Charge d'EP III", category: "potion", description: "Pleine puissance orbale pour illuminer les guirlandes." },
    { name: "Fiole Curative", category: "potion", description: "Soigne tous les maux, même l'indigestion de bûche." },

    // --- Plats & Gourmandises de Liberl ---
    { name: "Omelette du Roi", category: "food", description: "Un grand classique du Café Barathrum, encore tout chaud !" },
    { name: "Bouillabaisse Royale", category: "food", description: "La spécialité de Ruan, parfaite pour réchauffer l'hiver." },
    { name: "Crème Glacée d'Azélia", category: "food", description: "Un peu frais pour décembre, mais tellement bon." },
    { name: "Café Noir de Rolent", category: "food", description: "Pour veiller jusqu'au passage du Père Noël." },
    { name: "Ragoût de Poisson de Bose", category: "food", description: "Mijoté avec soin dans les montagnes enneigées." },
    { name: "Tarte aux Pommes de Liberl", category: "food", description: "Dorée à point, avec une petite touche de cannelle." },
    { name: "Sandwich à la Tomate Amère", category: "food", description: "Estelle n'est pas sûre d'apprécier le goût…" },
    { name: "Fondue au Fromage de Zeiss", category: "food", description: "Le plat parfait pour une soirée d'hiver entre Bracers." },
    { name: "Soupe d'Oignons Gratinée", category: "food", description: "Servie bien chaude à l'auberge du Soleil Couchant." },
    { name: "Biscuit au Gingembre d'Erbe", category: "food", description: "Croquant, épicé et en forme de petit Pom." },
    { name: "Vin Doux de Grancel", category: "food", description: "À déguster avec modération (message destiné à Scherazard)." },
    { name: "Thé Noir de la Reine", category: "food", description: "Un grand cru servi au château de Grancel." },

    // --- Quartz & Orbments ---
    { name: "Quartz Action 3", category: "quartz", description: "Pour déballer ses cadeaux deux fois plus vite !" },
    { name: "Quartz Cast 2", category: "quartz", description: "Pratique pour lancer un sort de cheminée instantané." },
    { name: "Quartz Esprit 3", category: "quartz", description: "Fait briller les arts de glace comme jamais." },
    { name: "Quartz Chance", category: "quartz", description: "Augmente les chances de tomber sur un bon cadeau." },
    { name: "Quartz Brume", category: "quartz", description: "Idéal pour cacher les paquets dans le salon." },
    { name: "Quartz Information", category: "quartz", description: "Permet de deviner ce qu'il y a dans le papier cadeau." },
    { name: "Cristal de Septium (1000)", category: "quartz", description: "Un joli tas de sepith tout scintillant." },
    { name: "Orbment Tactique ARCUS… non, Enigma… non, classique !", category: "quartz", description: "Un bon vieil orbment de la Fondation Centrale." },

    // --- Équipement & Accessoires ---
    { name: "Bague de Gladiateur", category: "accessory", description: "Un bijou brillant qui donne un moral d'acier." },
    { name: "Bandeau de Gladiateur", category: "accessory", description: "Pour garder les oreilles au chaud avec style." },
    { name: "Chaussures de Strega", category: "accessory", description: "Le modèle limité que tout Liberl s'arrache !" },
    { name: "Strega-B1 (Édition Hiver)", category: "accessory", description: "Estelle en a déjà fait trois fois le tour du sapin." },
    { name: "Poupée de Tita", category: "accessory", description: "Protège d'un coup critique… ou décore juste l'étagère." },
    { name: "Médaille d'Or de Liberl", category: "accessory", description: "Une récompense digne d'un héros du royaume." },
    { name: "Broche d'Argent", category: "accessory", description: "Un souvenir délicat de la capitale royale." },
    { name: "Cape de Brigand", category: "accessory", description: "Bien chaude pour traverser le col de Krone." },

    // --- Livres & Objets cultes ---
    { name: "Carnelia (Tome Complet)", category: "book", description: "De la bonne lecture au coin du feu." },
    { name: "Les Aventures de Gambler Jack", category: "book", description: "Tome complet dédicacé (ou presque)." },
    { name: "Nouvelles du Liberl (Spécial Noël)", category: "book", description: "Avec une interview exclusive de Nial et Dorothy." },
    { name: "Harmonica de Joshua", category: "key", description: "Il manque peut-être une note, mais l'intention est là." },
    { name: "Emblème de Bracer", category: "key", description: "Un badge tout neuf qui brille sous les guirlandes." },
    { name: "Canne à Pêche de Lakelord", category: "key", description: "Estelle et Lloyd approuvent ce cadeau à 100 %." },
    { name: "Plume de Sieg", category: "key", description: "Douce et porte-bonheur, tombée du ciel de Kloe." },
    { name: "Peluche de Pom Doré", category: "key", description: "Attention, elle risque de fuir si on la secoue trop !" },
    { name: "Journal d'Antoine", category: "book", description: "Contient uniquement des « Miaou ! » très distingués." },

    // --- Objets inventés pour le fun ---
    { name: "Pull moche de Noël tricoté par Estelle", category: "fun", description: "Les coutures sont… artisanales, mais c'est fait avec le cœur !" },
    { name: "Ticket de réduction de 5 % chez Orvid", category: "fun", description: "Valable uniquement sur les ingrédients suspects." },
    { name: "Autographe d'Olivier en slip de bain", category: "fun", description: "Une pièce de collection dont personne ne voulait vraiment." },
    { name: "Chèque-cadeau pour une nuit chez Anton", category: "fun", description: "Garanti 100 % drame romantique et quiproquos." },
    { name: "Bouteille d'eau du Lac Valleria (millésime 1202)", category: "fun", description: "C'est juste de l'eau du lac, mais l'étiquette est classe." },
    { name: "Mini-canon Orbal de Noël (calibre fête)", category: "fun", description: "Tita jure que ça ne tire que des confettis. Normalement." },
    { name: "Chaussette de Noël remplie de… charbon orbique", category: "fun", description: "Quelqu'un n'a pas été très sage dans le salon anonyme !" },
    { name: "Boîte de chocolats signée Bleublanc", category: "fun", description: "La boîte est vide, mais il y a une énigme dedans." },
    { name: "Cours particulier de flûte avec Campanella", category: "fun", description: "Le professeur disparaît dès qu'on cligne des yeux." },
    { name: "Photographie floue d'un Pom par Dorothy", category: "fun", description: "On ne voit rien, mais c'est un chef-d'œuvre d'après Nial." },
    { name: "Tasse « Meilleur Bracer du Jour »", category: "fun", description: "Offert par Jean avec un sourire fatigué." },
    { name: "Bon pour une séance de bricolage avec le Prof. Russell", category: "fun", description: "Prévoir un extincteur et des lunettes de protection." }
];

function pickRandomGift(rng = Math.random) {
    const index = Math.floor(rng() * SKY_ITEMS.length);
    return SKY_ITEMS[Math.min(index, SKY_ITEMS.length - 1)];
}

module.exports = {
    SKY_ITEMS,
    pickRandomGift,
};
