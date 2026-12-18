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

## Style : une carte de livre, européenne ou coréenne

Les cartes doivent sembler **tirées du livre** qu'on lit, pas d'un moteur de
jeu : papier, encre, lavis. Deux chartes au choix, **par carte** (champ
`style` du terrain JSON, sélecteur « Style de la carte » dans l'admin des
cartes locales et des cartes-mondes ; défaut `europe`) :

| | `europe` — livre européen | `coree` — carte coréenne |
|---|---|---|
| Support | parchemin marbré, bords brûlés, cadre gradué | hanji fibreux, monté sur soie (bande, treillis, filet d'or) |
| Trait | **plume biseautée** sépia (plein et délié selon l'angle) | **pinceau** à l'encre noire (appui, respiration, queue effilée) |
| Relief | courbes de niveau à la plume, avec lacunes | lavis bleu-vert (malachite puis azurite) qui monte avec l'altitude, versants lavés d'encre |
| Mer | lignes d'écho parallèles à la côte | bancs de vagues ondulées au large |
| Routes | tirets de plume, pont en double trait à planches | trait de pinceau jalonné de bornes, pont en arche |
| Trajets `arc` | virgules à l'encre rouge | tirets au cinabre |
| Signe | rose des vents | sceau au cinabre gravé 山 |
| Noms | serif italique sur réserve de papier | cartouche à double cadre |
| Nuit | « à la bougie » (papier assombri, lumière chaude) | « au clair de lune » (papier bleu nuit) |

Tout part de `map/paper.js` : `THEMES.europe` / `THEMES.coree`, chacun
`{ key, pal, amb, ui }` — palette (`pal`, et `pigment` qui désature/adoucit
une couleur de biome vers le papier), ambiances 3D jour/nuit (`amb`), styles
DOM des feuillets (`ui` : `chip`, `label`, `slip`, `place`, `card`, police,
séparateur, libellés jour/nuit…). `themeOf(terrain)` choisit la charte ; un
`style` inconnu retombe sur `europe` (`presets.js#normalizeTerrain`). Le style
est rangé dans le terrain : **aucune colonne ni route serveur** en plus, et le
changer ne remonte pas le pinceau (un dessin non enregistré n'est pas perdu).

Le trait calligraphique vient de `map/brush.js` : `outline(points, { w, kind:
'pen'|'brush' })` transforme une polyligne en **polygone de largeur variable**
(plume à angle fixe, ou pinceau qui appuie puis s'effile), rempli au lieu
d'être tracé — c'est ce qui donne le plein et le délié des côtes, routes,
pictogrammes et cadres. Bâtiments et marqueurs sont des **dessins à l'encre**
(`map/glyphs.js` : `BUILDING_GLYPH`, `markerGlyph(style, marker)`, SVG avec
aplats légèrement décalés du trait comme une impression) — un même type de
bâtiment se dessine dans les deux chartes ; les marqueurs d'atlas ont leur
table par style (couronne/donjon/ancre… ou sceau/palais/hanok/pagode/bateau…).

Règles communes :

- jamais de lueur, de particules ni de reflet brillant — la mer est du
  **papier lavé**, pas de l'eau ;
- la sélection et les trajets sont à l'**encre rouge** (`ui.rubric`) ;
- le graveur **épargne la place des noms** : pas de pictogramme sous le
  symbole ni sous le nom d'un lieu (`parchment.js`, ellipses `avoid`) ;
- **jour par défaut** (la page éclairée) ; la nuit est un choix du lecteur.

## Modes d'affichage des cartes locales

- **3D** : la **maquette du livre** (three.js + react-three-fiber) — relief
  continu (`relief.js`) teinté au lavis (couleurs de biome passées par
  `themePigment`), grain d'aquarelle, encre de la charte dessinée dans le
  shader (`fwidth`, donc nette à tout zoom ; variante choisie par `#define
  COREE` + `customProgramCacheKey`) : courbes de niveau à lacunes et côte en
  plein et délié (européen), ou lavis des versants, points de mousse et côte
  au pinceau (coréen). La mer est un plan **non éclairé** de la couleur du
  papier (`toneMapped: false`, comme le fond et le brouillard → l'horizon se
  fond dans la page) avec un lavis côtier et, selon la charte, trois **lignes
  d'écho** ou des **bancs de vagues** (effacés au loin avant de griser), lus
  dans une texture de distance à la côte (`meshes.js#buildCoastTexture`,
  depuis `relief.js#coastDistance` / `openWater`). Les **routes** sont des
  rubans d'encre posés sur le relief (`meshes.js#buildRouteGeometry` +
  `makeRouteMaterial` : tirets de plume effilés ou trait de pinceau à bornes).
  Arbres et bâtiments ont un **contour encré d'épaisseur variable**
  (`meshes.js#makeInkOutline(épaisseur, couleur, variation)` : coque en
  `BackSide` extrudée le long des normales, plus épaisse au pinceau). Ombres
  portées douces sur la mer. Rotation
  / zoom, survol (halo + aperçu papier), clic (zoom cinématique + panneau),
  bascule **jour / bougie** (transition douce des couleurs de papier/encre).
- **2D** : une **planche** (`map/parchment.js#paintParchment(canvas, world,
  { px, zones, routes, frame, th })`), **générée depuis le même relief lissé
  que la 3D** (`terrain.js` et `relief.js` sont sans three.js) : un raster
  (papier, lavis des biomes, estompage, encre de la charte, mer) puis une
  passe vectorielle au trait calligraphique (`brush.js`) — **pictogrammes**
  (montagnes, collines, arbres par essence, dunes, marais, rochers, herbe ;
  monts au lavis, pins et bambous au pinceau en coréen), routes et chemins
  (`terrain.paths` compris), ponts, trajets `arc`, territoires lavés et
  bordés, cadre ou montage de soie, rose des vents ou sceau dans le coin le
  plus marin. Marqueurs DOM cliquables (dessins à l'encre de `glyphs.js`
  + nom), aperçu au
  survol, mêmes panneau/recherche/filtres. Chargement instantané — le chunk
  three.js n'est jamais téléchargé dans ce mode. Choix persisté en
  `localStorage`. Les éditeurs admin (pinceau, plateau des zones) gardent la
  vue par cases (`Map2D#paintWorld`), plus lisible pour peindre.
- L'**atlas** (carte-monde) est peint par la même `paintParchment` (1 px par
  case au-delà de 160 cases), posé sur le sous-main avec une ombre ;
  marqueurs dessinés à l'encre (`markerGlyph`), taille selon le rang.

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
  "style": "europe",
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
- `style` : `europe` (défaut) ou `coree` — la charte de dessin (voir plus
  haut, `presets.js#MAP_STYLES`).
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
| `map/paper.js` | Chartes `THEMES.europe` / `THEMES.coree` : palette, `pigment()`, ambiances jour/nuit, styles DOM des feuillets ; `themeOf(terrain)` (sans three.js) |
| `map/brush.js` | Trait calligraphique : polyligne → polygone de largeur variable (plume biseautée / pinceau), tirets, bornes, lissage (sans three.js) |
| `map/glyphs.js` | Dessins à l'encre des bâtiments et marqueurs (SVG), `BUILDING_GLYPH`, `markerGlyph(style, marker)` |
| `map/parchment.js` | Planche 2D selon la charte : raster (papier, lavis, estompage, encre, mer) + pictogrammes, routes, ponts, cadre/montage, rose des vents/sceau |
| `map/PaperUI.jsx` | `PlaceCard` (aperçu d'un lieu sur un feuillet) et `Glyph` (dessin à l'encre d'un lieu, rouge au survol) |
| `map/meshes.js` | Géométries fusionnées : relief, texture de côte (pour la mer), végétation douce, blocs arrondis des bâtiments, contour encré variable, rubans de routes |
| `map/blueprints.js` | Bâtiments = listes de boîtes (données) ; le set coréen reproduit les builds Minecraft fournis |
| `map/buildings.jsx` | Rendu d'un blueprint (mesh solide + lanternes + contour encré) |
| `map/SmoothTerrain.jsx` | Relief au lavis + encre selon la charte (shader greffé sur `MeshStandardMaterial`), mer de papier (échos ou vagues), routes à l'encre, végétation encrée |
| `map/Scene.jsx` | Canvas, charte et ambiance jour/nuit (`themeOf`), drag des zones sur le relief (point d'entrée lazy) |
| `map/ZoneMarker.jsx` | Zone cliquable : socle de pierre, anneau d'encre, pulse au clic, étiquette (feuillet ou cartouche selon la charte) + aperçu |
| `map/CameraRig.jsx` | Intro caméra (sautée si `prefers-reduced-motion`) + recentrage sur sélection |
| `map/effects.jsx` | Trajets `arc` à l'encre rouge + pulses de routes |
| `map/Map2D.jsx` | Vue 2D auto-générée (`paintParchment` + épingles DOM ; `paintWorld` par cases pour l'admin) |
| `map/WorldMap.jsx` | Wrapper public carte locale : modes 2D/3D, lazy-mount, recherche/filtres/sélection |
| `map/WorldAtlas.jsx` | Carte-monde publique : pan/zoom canvas, marqueurs hiérarchisés, plongée cinématique vers les pages de lore, onglets multi-mondes |
| `map/MapHud.jsx` | Recherche, filtres, bascules 2D/3D et jour/nuit, stats |
| `map/ZonePanel.jsx` | Panneau latéral en page de parchemin (Markdown maison à l'encre, stats, CTA) |
| `admin/editors/writing/TerrainPainter.jsx` | Pinceau 2D : élever/abaisser/eau/biome, forme & taille, sauvegarde en couche `grid` |
| `admin/editors/writing/MapEditor.jsx` | Carte locale d'un élément : biome, style (européen/coréen), terrain (pinceau + JSON), drag & drop 3D, connexions |
| `admin/editors/writing/WorldmapsEditor.jsx` | Cartes-mondes : CRUD, style, pinceau macro, POI drag & drop sur la 2D, marqueurs |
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
