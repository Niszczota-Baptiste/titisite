# Cartes du monde (espace Écriture)

Système de cartes à deux niveaux, inspiré de Minecraft :

1. **Cartes-mondes** (« atlas ») — l'univers entier en 2D à l'échelle macro
   (1 cellule = 8/16/32 blocs, jusqu'à ~32 000 blocs de côté), plusieurs par
   univers (Surface, Profondeurs…), pan + zoom libres, marqueurs de POI
   hiérarchisés (👑 royaume / 🏰 capitale toujours étiquetés, villages au
   zoom). Cliquer un lieu joue une plongée cinématique puis ouvre sa page de
   lore. Affichées sur la page de l'univers (`/projets/ecriture/:project`) dès
   qu'une carte-monde existe (sinon, l'ancienne carte projet s'affiche
   encore).
2. **Cartes locales** — le diorama **3D/2D** d'un élément (cité,
   région… = `writing_works`), affiché sur sa page de lecture quand il a des
   zones. C'est l'ancien moteur de carte d'univers, descendu d'un niveau.

Les biomes suivent l'Overworld de Minecraft (~23 : plaines, tournesols,
forêts, bouleaux, forêt sombre, cerisiers, jungle, bambous, taïgas, neiges,
pics gelés, montagnes, collines, savane, désert, badlands, marais, mangrove,
champignons, plage, océan…) + Nether/End (néant, forêts pourpre/biscornue,
vallée des âmes, basalte, End).

## Style : une carte de livre

Les cartes doivent sembler **tirées du livre** qu'on lit, pas d'un moteur de
jeu : papier, encre, lavis d'aquarelle. Tout part de `map/paper.js` (palette
papier/encre/rubrique, `pigment()` qui désature et adoucit une couleur de
biome vers le papier, ambiances `PAPER_AMBIANCES`, styles DOM partagés :
`chip`, `card`, `pinStyle`, `labelStyle`, police `SERIF`). Règles :

- jamais de lueur, de particules ni de reflet brillant — la mer est du
  **papier lavé**, pas de l'eau ;
- les traits (côtes, courbes de niveau, contours) sont à l'**encre sépia**,
  les trajets et la sélection à l'**encre rouge** (rubrique, `RUBRIC_CSS`) ;
- textes en serif italique avec un halo papier ; étiquettes, aperçus
  (`PaperUI.jsx#PlaceCard`), panneau et HUD sont des **feuillets de papier**
  posés sur un sous-main brun (`DESK`).
- **Jour par défaut** (la page éclairée) ; la nuit est « à la bougie » :
  papier assombri, encre dorée, lumière chaude — un choix du lecteur.

## Modes d'affichage des cartes locales

- **3D** : la **maquette du livre** (three.js + react-three-fiber) — relief
  continu (`relief.js`) teinté au lavis (couleurs de biome passées par
  `pigment`), grain d'aquarelle, courbes de niveau et trait de côte à l'encre
  dessinés dans le shader (`fwidth`, donc nets à tout zoom). La mer est un
  plan **non éclairé** de la couleur du papier (`toneMapped: false`, comme
  le fond et le brouillard → l'horizon se fond dans la page) avec un lavis
  côtier et trois **lignes d'écho** parallèles à la côte, lus dans une
  texture de distance à la côte (`meshes.js#buildCoastTexture`, depuis
  `relief.js#coastDistance` / `openWater`). Arbres et bâtiments ont un
  **contour encré** (`meshes.js#makeInkOutline` : coque en `BackSide`
  extrudée le long des normales). Ombres portées douces sur la mer. Rotation
  / zoom, survol (halo + aperçu papier), clic (zoom cinématique + panneau),
  bascule **jour / bougie** (transition douce des couleurs de papier/encre).
- **2D** : une **planche gravée** (`map/parchment.js#paintParchment`),
  **générée depuis le même relief lissé que la 3D** (`terrain.js` et
  `relief.js` sont sans three.js) : parchemin marbré et grainé, lavis des
  biomes avec estompage, courbes de niveau et côte à l'encre, lignes d'écho
  en mer, bords brûlés ; puis une passe vectorielle de **pictogrammes**
  (montagnes, collines, arbres par essence — cerisiers roses, sapins,
  palmiers… —, dunes, marais, rochers, touffes d'herbe), routes en tirets,
  ponts en double trait, trajets `arc` en pointillés rouges, territoires
  lavés et bordés, **cadre gradué** et **rose des vents** placée dans le coin
  le plus marin. Marqueurs DOM cliquables (épingles d'encre), aperçu au
  survol, mêmes panneau/recherche/filtres. Chargement instantané — le chunk
  three.js n'est jamais téléchargé dans ce mode. Choix persisté en
  `localStorage`. Les éditeurs admin (pinceau, plateau des zones) gardent la
  vue par cases (`Map2D#paintWorld`), plus lisible pour peindre.
- L'**atlas** (carte-monde) est peint par la même `paintParchment` (1 px par
  case au-delà de 160 cases), posé sur le sous-main avec une ombre ;
  marqueurs en pastilles papier, capitales en double anneau.

## Stack

- `three` + `@react-three/fiber` (rendu) + `@react-three/drei`. React 18 →
  fiber v8 / drei v9 (ne pas monter en v9/v10 sans passer à React 19).
- Tout le code three.js vit derrière `React.lazy(() => import('./Scene'))` :
  le chunk (~236 kB gzip) n'est chargé que lorsque la carte 3D approche du
  viewport (IntersectionObserver, marge 300 px).
- Performance : terrain entier = **1 draw call** (géométrie fusionnée à
  couleurs par sommet), décor fusionné = 1, chaque bâtiment = 2 (solide +
  parties émissives). Qualité auto (mobile / ≤ 4 cœurs : moins de
  décor, ombres réduites, DPR plafonné).

## Modèle de données

- Table `writing_worldmaps` (scopée par `project_id`) : `name` + `terrain`
  JSON (≤ 1,5 Mo — la couche `grid` peinte est compressée RLE, ~100 Ko pour
  un monde 640×640). `blocksPerCell` (8/16/32) donne l'échelle affichée.
- `writing_works.map_biome` / `map_terrain` — la carte locale d'un élément
  (≤ 120 Ko). Les colonnes équivalentes sur `writing_projects` restent pour
  les installs pré-hiérarchie.
- Table `writing_map_zones`, scopée par `worldmap_id` (POI d'atlas, champ
  `marker` : royaume, capitale, cite, village, forteresse, temple, port,
  ruine, antre, montagne, foret, ile, personnage, livre, lieu) **ou**
  `work_id` (zone de carte locale, champ `building`) :
  - `kind` : `work` / `character` / `glossary` (zone **liée** — contenu résolu
    depuis l'entité à la lecture, les champs propres non vides surchargent) ou
    `libre`.
  - `x`, `z` (±40, selon la taille de carte), `scale`, `rotation`, `building` (14 types dont le set
    coréen `pagode`, `hanok`, `pavillon`, `porte`), `content` (Markdown maison,
    tokens `[[perso:…]]` / `{{kr:…}}`).
  - `connections` : `[{ "to": id, "style": "route" | "arc", "via": [[x,z]…] }]`
    (les anciens ids nus sont normalisés en routes). **route** = chemin creusé
    dans le terrain, pont en planches au-dessus de l'eau, pulse lumineux quand
    une extrémité est active ; **arc** = trajet à l'encre rouge en pointillés.
    `via` = **tracé libre** dessiné point par point dans l'admin (bouton ✏️
    d'une connexion → clic sur la carte 2D ajoute un point, glisser déplace,
    double-clic supprime) ; sans `via`, la route suit une courbe automatique.
  - `territory` (POI de carte-monde) : polygone `{ color, points:[[x,z]…] }`
    dessiné autour d'une capitale/cité — rendu en lavis léger + frontière
    en tiret-point sur l'atlas.
  - marqueur `etiquette` : **nom géographique en texte seul** (monts, fleuves…),
    sans pastille — taille via `scale`, inclinaison via `rotation` (sliders
    dans l'admin), typographie cartographique italique.

## Éditer le monde

Trois façons, de la plus simple à la plus fine :

1. **Pinceau (admin, sans JSON)** — onglet Carte 3D → « Terrain du monde » →
   **Pinceau** : on peint directement sur la carte 2D (élever, abaisser, eau,
   biome, taille de pinceau). Le dessin est sauvé dans `mapTerrain.grid`
   (grilles explicites compactes, ~9 Ko en 64×64) et **remplace** le relief
   généré ; plages, plateaux de zones et routes restent automatiques.
   « Régénérer le relief » repart de la forme/taille choisie, « Supprimer le
   dessin » revient au généré.
2. **Forme & taille** — sélecteurs dans le même panneau : `ile` (ronde),
   `continent` (côtes irrégulières), `carre` ; tailles 40/48/64/80 blocs
   (32–88 en JSON). Caméra, brouillard et densité de décor s'adaptent.
3. **JSON avancé** — onglet « JSON avancé », pour les rivières/régions
   paramétriques et les biomes personnalisés (schéma ci-dessous).

## Schéma du terrain JSON

```json
{
  "seed": 7,
  "shape": "ile",
  "size": 48,
  "waterLevel": 1,
  "waterColor": "#1d4e6e",
  "baseBiome": "plaines",
  "regions":  [{ "biome": "montagne", "cx": 10, "cz": -10, "r": 8, "height": 6, "relief": 3 }],
  "rivers":   [{ "points": [[10, -18], [0, 2], [-6, 20]], "width": 1.4 }],
  "lakes":    [{ "cx": -12, "cz": 8, "r": 4 }],
  "forests":  [{ "cx": -8, "cz": -6, "r": 7, "density": 0.3 }],
  "paths":    [{ "points": [[0, 0], [8, 4]] }],
  "biomes":   { "cendre": { "top": "#6a5560", "side": "#4a3a44", "decor": "rocher", "density": 0.08 } }
}
```

- `regions` élèvent le relief (collines/montagnes/vallées par contraste) et
  attribuent le biome là où leur poids gagne ; `relief` ajoute du bruit.
- `rivers`/`lakes` creusent sous le niveau d'eau avec berges douces ;
  les plages de sable apparaissent automatiquement au contact de l'eau.
- `biomes` déclare des **biomes personnalisés par projet** (fusionnés sur les
  presets) — décors possibles : `herbe`, `fleurs`, `arbre`, `sapin`,
  `cactus`, `rocher`, `roseau`, `palmier`, `bambou`, `none`.
- Tout est clampé par `presets.js#normalizeTerrain` ; un JSON vide donne une
  île simple du biome de base.
- Champ optionnel `grid` (écrit par le pinceau) : `{ size, heights: [lignes
  hex 0..c], biomes: { palette, cells } }` — quand il est présent, il remplace
  la génération (`regions`/`rivers`/`lakes` sont ignorés).
- Les grilles restent en **cases** (hauteurs entières, un biome par case) :
  c'est le modèle que le pinceau édite. `relief.js#reliefField` en tire un
  champ continu (sur-échantillonné puis flouté, plateaux des zones aplanis
  pour que les bâtiments y reposent) partagé par la 3D et la 2D ;
  `reliefColors` fond les biomes, sable des rives, chemins et roche des
  pentes. Le maillage du relief (`meshes.js#buildReliefGeometry`) émet ses
  triangles en sens anti-horaire vu du dessus — l'inverser fait disparaître
  le sol (backface culling).

## API

- Public : `GET /api/ecriture/:project` → `worldmaps: [{ id, name, terrain,
  zones }]` (+ `map` legacy) ; `GET /api/ecriture/:project/:work` →
  `map: { biome, terrain, zones }` (carte locale). Zones résolues, brouillons
  exclus, stats chapitres/mots/minutes.
- Admin : worldmaps `GET|POST /api/writing/projects/:id/worldmaps`,
  `PUT|DELETE /api/writing/worldmaps/:id` ; POI
  `GET|POST /api/writing/worldmaps/:id/zones` ; zones locales
  `GET|POST /api/writing/works/:id/map-zones` ;
  `PUT|DELETE /api/writing/map-zones/:id` (commun). Carte locale d'un work
  via `PUT /api/writing/works/:id` (`mapBiome`, `mapTerrain`). Côté client :
  `api.writing.worldmaps.*` / `api.writing.workMapZonesFor(workId)`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `map/presets.js` | Biomes, ambiances jour/nuit, bâtiments, normalisation du terrain — **allowlists miroir de `server/routes/writing-admin.js`** |
| `map/terrain.js` | Moteur de grilles (hauteurs, biomes, eau, routes, ponts, plages) — sans three.js, partagé 3D/2D |
| `map/relief.js` | Relief lissé + couleurs fondues + distance à la côte / mer ouverte, partagé 3D/2D (sans three.js) |
| `map/paper.js` | Palette papier/encre, `pigment()`, ambiances jour/bougie, styles DOM des feuillets (sans three.js) |
| `map/parchment.js` | Planche 2D sur parchemin : raster (lavis, estompage, encre, échos) + pictogrammes, routes, cadre, rose des vents |
| `map/PaperUI.jsx` | `PlaceCard` : aperçu d'un lieu sur un feuillet (2D, 3D, atlas) |
| `map/meshes.js` | Géométries fusionnées : relief, texture de côte (pour la mer), végétation douce, blocs arrondis des bâtiments, contour encré |
| `map/blueprints.js` | Bâtiments = listes de boîtes (données) ; le set coréen reproduit les builds Minecraft fournis |
| `map/buildings.jsx` | Rendu d'un blueprint (mesh solide + lanternes + contour encré) |
| `map/SmoothTerrain.jsx` | Relief au lavis + encre (shader greffé sur `MeshStandardMaterial`), mer de papier, végétation encrée |
| `map/Scene.jsx` | Canvas, ambiance papier jour/bougie, drag des zones sur le relief (point d'entrée lazy) |
| `map/ZoneMarker.jsx` | Zone cliquable : socle de pierre, anneau d'encre, pulse au clic, étiquette papier + aperçu |
| `map/CameraRig.jsx` | Intro caméra (sautée si `prefers-reduced-motion`) + recentrage sur sélection |
| `map/effects.jsx` | Trajets `arc` à l'encre rouge + pulses de routes |
| `map/Map2D.jsx` | Vue 2D auto-générée (`paintParchment` + épingles DOM ; `paintWorld` par cases pour l'admin) |
| `map/WorldMap.jsx` | Wrapper public carte locale : modes 2D/3D, lazy-mount, recherche/filtres/sélection |
| `map/WorldAtlas.jsx` | Carte-monde publique : pan/zoom canvas, marqueurs hiérarchisés, plongée cinématique vers les pages de lore, onglets multi-mondes |
| `map/MapHud.jsx` | Recherche, filtres, bascules 2D/3D et jour/nuit, stats |
| `map/ZonePanel.jsx` | Panneau latéral en page de parchemin (Markdown maison à l'encre, stats, CTA) |
| `admin/editors/writing/TerrainPainter.jsx` | Pinceau 2D : élever/abaisser/eau/biome, forme & taille, sauvegarde en couche `grid` |
| `admin/editors/writing/MapEditor.jsx` | Carte locale d'un élément : biome, terrain (pinceau + JSON), drag & drop 3D, connexions |
| `admin/editors/writing/WorldmapsEditor.jsx` | Cartes-mondes : CRUD, pinceau macro, POI drag & drop sur la 2D, marqueurs |
| `admin/editors/writing/MapsHub.jsx` | Onglet « Cartes » : bascule cartes-mondes / cartes locales |

## Accessibilité / SEO

- Fallback lecteur d'écran/clavier : liste `<nav>` masquée exposant chaque
  zone en `<button>` ; en 2D les marqueurs sont déjà des boutons DOM.
- Les listes classiques de la page (Contenu / Personnages / Lexique) restent
  sous la carte — le SEO ne dépend ni du WebGL ni du canvas.

## Ajouter… sans toucher au moteur

- **Un biome** : entrée `biomes` du terrain JSON (par projet) ou preset dans
  `presets.js#BIOMES` (+ allowlist serveur si utilisé comme biome de base).
- **Un bâtiment** : nouvelle liste de boîtes dans `blueprints.js`
  (`BLUEPRINTS` + `BUILDING_HEIGHT`) + clé dans l'allowlist serveur. Pour
  reproduire une capture d'écran : décomposer le build en boîtes
  (murs/toits/piliers) comme le set coréen.
- **Une région / rivière / route / connexion / zone** : via l'admin
  uniquement (terrain JSON + drag & drop), zéro code.
