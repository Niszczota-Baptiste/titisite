# Changelog

All notable changes to titisite are documented here.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [Unreleased] — mes-vie

### « Mes V.I.E. » : espace privé de candidatures, et l'alerte sur le téléphone
Module `/vie` réservé au propriétaire (`users.can_vie`, sans outrepassement
admin). Le site **ne cherche rien et n'appelle aucun modèle** : la veille Claude
quotidienne, externe, lui parle avec un jeton de service dédié (`vie_run_`,
haché, révocable, limité au module, incapable de marquer une candidature
envoyée). Détail : `docs/vie.md`, contrat `docs/vie-api.yaml`.

- **Offres** importées avec leur provenance (« Non précisé » plutôt qu'une
  valeur inventée), liens vérifiés (https, hôtes publics), score de
  compatibilité déterministe 35/25/15/15/10, langue obligatoire bloquante.
- **Documents** : deux modèles de CV (A/B) en français et en anglais, deux
  lettres, rendus en DOCX et PDF puis **relus** par le site ; chaque adaptation
  est une version immuable avec manifeste et empreintes ; téléchargement par
  sélection (modèle, langue, format, contenu) ou en ZIP, derrière la session.
  `.pages` seulement s'il sort d'un vrai Pages (`scripts/vie-pages-converter.mjs`
  sur le Mac, jeton `vie_cvt_`) — un `.docx` renommé est refusé.
- **Suivi** : seule la confirmation explicite « Candidature envoyée » arrête
  les rappels ; archivage, intérêt, notes.
- **Notifications** : outbox `vie_events` (émis après commit, dédoublonné,
  fenêtre de regroupement), import de migration silencieux, rappel du soir une
  fois par date locale (20:00 Europe/Paris par défaut, fenêtre de 2 h, recompté
  avant envoi, robuste aux changements d'heure et aux redémarrages). Charge
  push minimale `{v, event_id, type, path, created_at, expires_at}`.
- **Mon Focus** (dépôt AndroidApp, contrat `titisite-vie--mon-focus`) :
  association par code court depuis la session web, jeton d'appareil
  `vie_dev_` révocable, FCM facultatif (clé de service seulement sur le
  serveur) et flux de relevé de repli, revérification de chaque événement.
- Confidentialité : fichiers sous `uploads/vie/`, servis en pièce jointe
  derrière la garde, `Cache-Control: private, no-store`, exclus des analytics,
  du service worker et de `robots.txt`.

## [Unreleased] — mon-atelier

### « Mon Atelier » : l'atelier d'auteur sur le téléphone, et la musique
Un seul atelier sur deux supports. L'application Android (dépôt AndroidApp,
`apps/mon-atelier`) embarque l'interface construite ici (`src/mobile/` +
`src/components/author/`, `npm run build:atelier`) et la sert **sous l'origine
du site** : seules les requêtes `/api` sortent, donc le cookie de session reste
`HttpOnly` et de première partie — ni CORS, ni jeton côté JavaScript, aucun
changement de l'authentification. Détail : `docs/atelier-mobile.md`.

- **Accueil centré création** : capturer une idée, écrire, enregistrer un son,
  reprendre un projet, explorer. Capturer et enregistrer fonctionnent sans
  réseau, sans compte, dès le premier lancement.
- **Boîte de réception locale** (texte, lien, image, son, provenance gardée) :
  on classe plus tard, ou jamais. Un partage venu d'une autre application est
  montré en aperçu avant d'être importé. L'envoi est rejouable : une réponse
  perdue ne crée jamais de doublon.
- **Atelier musical privé** : idées musicales (`sound`), prises audio dans
  `author_media` (`kind='audio'`, contenu vérifié par ses octets, SHA-256,
  envoi idempotent, lecture par plages derrière la garde), repères, boucle
  A–B, extraits non destructifs, versions et prise de référence, métronome et
  tap tempo. **Le portfolio public (`/api/tracks`, `/api/audio`) ne reçoit
  jamais un brouillon** : publier est une copie explicite en trois temps.
- **Éditeur** : marques de travail `{{reprendre}}` / `{{question}}` /
  `{{variante: A || B}}` (privées : retirées côté serveur de ce que voient les
  invités, du manuscrit, de la recherche et des compteurs), recherche dans le
  chapitre, aperçu d'une fiche citée sans perdre sa place, interligne,
  compteurs masquables, composition coréenne préservée.
- **Continuité** : cinq états jamais confondus (sauvegardé sur l'appareil, en
  attente d'envoi, synchronisé, conflit, échec), réseau coupé / session expirée
  / accès refusé distingués, reconnexion sans perdre le travail.
- **Hors connexion honnête** : le panneau dit ce qui est réellement sur
  l'appareil (texte, miniatures, sons). Un son n'est gardé que sur demande, et
  s'écoute alors sans réseau, déplacement dans la piste compris.
- **Explorer**, idées « à revoir plus tard » (sans notification), nature du
  projet (roman, nouvelle, poésie, scène, univers, musique, mixte, libre).
- **Cohérence** : nature de chaque signalement (calculée / déclarée /
  suggestion), « Ignorer » avec une raison gardée.
- **Assistance facultative** : éteinte par défaut, activée projet par projet,
  clé côté serveur ; seul l'extrait choisi part, et une proposition n'entre
  dans le texte que sur un geste, comme variante ou comme question.

### Corrigé
- **Écrasement silencieux pendant un conflit** (`useEntityDoc`) : une
  sauvegarde relancée pendant que la boîte de conflit était affichée partait
  sur la révision du serveur et écrasait sa version. Le conflit est désormais
  posé de façon synchrone et gardé avec le brouillon local.
- **Focus volé dans les dialogues** : `onClose` recréé à chaque rendu relançait
  le focus initial — la frappe changeait de champ, et une composition en cours
  (clavier coréen) était cassée.
- Les téléchargements d'originaux n'entrent plus dans le cache des lectures.

### Déploiement
- Migrations **additives** (colonnes et tables nouvelles, aucune réécriture).
  Procédure — sauvegarde, répétition sur une copie, retour arrière — dans
  `docs/atelier-mobile.md#migrations-et-sauvegarde` ; répétition scriptée sur
  données de test : `test/tools/migration-rehearsal.mjs`.
- `deploy/nginx.conf` : bloc d'envoi des prises audio privées (260 Mo).
- `.env` (facultatif) : `AUTHOR_AUDIO_MAX_BYTES`, `AUTHOR_ASSIST_MODEL`.
- `Permissions-Policy` : le micro n'est ouvert que pour `/auteur`.

---

## [Unreleased] — items-customs-minefield

### Nouveau module « 🧪 Items customs Minefield » (`/items`)
Reprise du tableur des scribes (*BASE DE DONNÉE DES ITEMS CUSTOMS SUR
MINEFIELD*, v1.0, xadrow) en module global — et ce qu'un tableur ne pouvait pas
faire : un calcul de puissance, l'unicité des CMD, une vue d'équilibrage.
- **Relationnel plutôt qu'une colonne de texte** : `mf_items` + ses enfants
  `mf_item_attributes` / `mf_item_enchants`. `mode` (`flat`/`pourcent`) distingue
  les deux opérations vanilla que le tableur notait « 4 » et « −15 % » — sans
  quoi « +4 » et « +4 % » seraient indiscernables. `statut` remplace la
  **couleur de cellule** qui marquait « pas encore en jeu » : une couleur
  n'était atteignable par aucune requête, une colonne se filtre.
- **Calcul de puissance** (`server/items/power.js`, pur et testé) :
  `poids(matériau) × coef(classe) + Σ attributs + Σ enchantements + forfait
  incassable`. **La rareté ne multiplie pas la puissance** — ça masquerait
  précisément un « Commun » aussi fort qu'un artefact ; elle fournit le
  `budget` du palier, et l'indice puissance/budget est le signal d'équilibrage.
  Jamais stockée : recalculée depuis le barème courant, sinon elle se
  désynchroniserait au premier poids corrigé.
- **Barème en base et éditable en ligne** (`mf_power_weights`) : la fiche montre
  le calcul ligne à ligne (« Vitesse −15 % × 0,1 = −0,015 × 300 = −4,5 »), donc
  un score contesté se corrige au bon endroit — le poids, pas l'item.
- **Verdict `incomplet` ≠ `sous`** : un item sans aucune stat a une fiche à
  documenter, pas un équilibrage à revoir. Deux gestes, deux mots.
- **CMD** : index **unique** (deux items sur un même CMD cassent silencieusement
  le modèle de l'un des deux dans le resource pack) → **409** nommant l'item qui
  le détient, `GET /series/:id/next-cmd` pour le prochain libre, et l'onglet CMD
  affiche les **trous** de numérotation.
- **Commande `/give` régénérée** (`server/items/command.js`) à côté de celle
  saisie à la main, conservée sans être interprétée. UUID déterministes (au
  hasard, la commande changerait à chaque affichage) et **apostrophes échappées**
  dans le SNBT — `Lore:['[{"text":"sous l'eau"}]']` ferme la chaîne au milieu du
  mot, le document source en contient plusieurs, cassées.
- **Aperçu vivant** du formulaire servi par `POST /api/items/power` : une seule
  implémentation du calcul, celle qui décide aussi du score enregistré.
- Quatre onglets — 📦 Catalogue, ⚖️ Équilibrage (population et budget de chaque
  palier), 🎨 CMD, ⚙️ Référentiel — et deux flags d'accès,
  `users.can_view_items` / `can_edit_items` (admins outre).
- **Séparé de `quest_custom_items`** (catalogue de butin des joueurs) : pont
  facultatif `mf_items.unique_item_id`, `ON DELETE SET NULL`.
- Seed `server/seed-items.js` : les 51 items réels du **classeur** (et non de
  son export PDF), idempotent **ligne par ligne** sur la clé (série, nom) —
  l'onglet Nostra reprend les pièces de la guilde d'explorateurs sous les mêmes
  noms, dans une autre série donc une autre plage de CMD. `SEED_ITEMS=off`.
- Documentation : `docs/items.md`.

### Import : ce que le classeur porte et que le PDF perdait
- **La couleur de police est le statut.** « Les items en rouges ne sont pas
  encore introduits en jeu » : seule marque de statut du document, invisible à
  tout export texte. 32 items arrivent en `a_tester`, 19 en `en_jeu` — au lieu
  d'une heuristique « a une commande /give donc en jeu ».
- **Le format de cellule sépare les deux opérations vanilla.** « 0.05 » affiché
  « 5 % » est un multiply_base (Operation 1) ; « 4.0 » sans format est un ajout
  brut (Operation 0). Le PDF ne montrait que le rendu. Cas limite traité : une
  valeur tapée en toutes lettres (`pls 5% (0.05)`) est lue au signe `%` de son
  texte — sans quoi « 5 » deviendrait +5 blocs/tick, trente fois la vitesse de
  marche, et un gambison « Banal » pèserait 1558 points.
- **Le nom des onglets porte le code de série** : les neuf séries réelles
  remplacent les quatre devinées (Tréfonds était en 03, il est en 04 ; Ondiens
  en 04, il est en 06), et l'onglet Rafvenwout — les sets Rossignol, Colombe,
  Louve, Corbeau — rejoint sa série 05 au lieu de la 01.
- **Colonnes repérées par leur libellé, pas par leur lettre** : la commande
  `/give` est en BA sur un onglet et en BB sur un autre, la liste des
  enchantements se décale d'une colonne dans l'onglet Tréfonds, et l'entête du
  palier y est noyé dans une phrase (« TIER   NB: système trefonds: … »).
- **La commande `/give` fait foi** sur les colonnes, et l'écart est noté sur la
  fiche : la Jupette annonce 20 d'armure en colonne et 8 dans sa commande ; le
  « 10 » du Trident est dans la colonne *Infinity* alors que sa commande dit
  `impaling`, et ses deux vitesses (main principale et secondaire) ne tenaient
  pas dans une cellule. Le lore vient aussi de la commande, qui le découpe en
  deux lignes là où la colonne l'aplatit.
- **Passe unique de resynchronisation** (`mf_items_source_xlsx` dans
  `site_settings`, même patron que `item_sets_backfilled`) pour une base déjà
  amorcée par la version PDF : n'efface que les items intacts (`created_by IS
  NULL AND updated_by IS NULL AND updated_at = created_at`) avant de les
  recréer. Un item créé ou retouché en ligne n'est jamais touché —
  `test/items-seed.test.js` le vérifie.
- Un **code de série** en doublon répond 409 (`code_taken`) en nommant la série
  qui le détient, comme un CMD en doublon — au lieu d'une 500 de contrainte.
- Les fautes de frappe du classeur sont conservées (« Epée batarde », « Haume du
  Corbeau ») : ce sont les noms des scribes, à corriger dans l'application.

---

## [Unreleased] — sets-de-joyaux

### Quêtes — sets d'items (« les 6 sets de joyaux »)
- **Nouvelle entité `unique_item_sets`** (nom, couleur, `taille` = ce que le set
  compte en jeu) + `quest_custom_items.set_id`. Un set est une **collection
  attendue** : ses membres sont les items qui pointent dessus, et la complétude
  affichée (« Joyaux bleus 3/5 ») se dérive des deux — jamais une liste saisie.
  Table éditable en ligne comme l'échelle de rareté, parce que le jeu en ajoute.
- **Rattachement automatique depuis le lore déjà écrit** (« Fait partie du set
  des joyaux bleus ») : le classement est en toutes lettres dans les fiches, le
  ressaisir en ferait une seconde source de vérité. Lecture pure et testée
  (`server/quests/item-sets.js`), passe **unique** marquée en base — retirer un
  set à la main tient, le boot suivant ne le rend pas.
- **Catalogue** : bandeau des sets (« 💎 Joyaux bleus 3/5 », complet en vert) qui
  filtre en un clic, filtre « set » dans la barre, pastille colorée sur chaque
  carte, et un gestionnaire de sets pour les éditeurs. **Fiche d'item** : la
  pastille du set et la liste des autres pièces connues, avec ce qu'il en manque.
- API : `GET /api/quests/sets` (lecture quêtes) et `POST|PUT|DELETE
  /api/quests/sets[/:id]` (éditeurs). Supprimer un set ne supprime aucun objet.

### Quêtes — une source manuelle peut renvoyer à une quête
- `unique_item_sources.quest_id` (optionnel, `ON DELETE SET NULL`) : « le golem
  des grottes, croisé pendant *Les grottes hurlantes* ». Sélecteur de quête dans
  l'éditeur de sources, ligne cliquable sur la fiche qui ouvre la quête.
- La distinction tient : les quêtes qui **donnent** l'objet restent **dérivées**
  des récompenses, jamais ressaisies ; ce lien-ci ne fait que **situer** une
  source qu'aucune relation ne peut déduire. Le titre est résolu à la lecture,
  et supprimer la quête laisse la source en place, sans lien.

### Quêtes — un résultat de butin ne s'affiche plus « custom:9 »
- Le picker de résultat travaille sur le catalogue **augmenté** : il renvoie
  `custom:<id>` même quand le type resté sélectionné est « item du codex ». La
  ligne se rangeait alors en référence texte — nom brut à l'écran, pas de prix
  (donc hors du calcul d'espérance), pas de lien, et **invisible dans « Où
  l'obtenir »**, qui suit la clé étrangère.
- `normalizeLootResult()` range désormais ces résultats sous leur FK à
  l'écriture, table de butin **et** journal d'ouvertures — sinon le même objet
  comptait comme deux résultats distincts selon le chemin de saisie. La
  détection de cycle voit ces cibles, et l'éditeur bascule le type dès qu'on
  choisit un item unique.
- Les lignes déjà écrites sont rattrapées au boot
  (`db.js#linkCustomRefsInLoot`), sur les deux tables à la fois pour garder la
  clé de regroupement alignée.

---

## [Unreleased] — reset-ouvertures-geodes

### Quêtes — remise à zéro du journal d'ouvertures
- **Le serveur de jeu a été mis à jour ⇒ les taux relevés sont périmés.**
  Nouvelle route `DELETE /api/quests/unique-items/:id/observations` : elle vide
  le journal d'ouvertures d'un contenant d'un coup, au lieu de supprimer les
  relevés ligne à ligne. `?scope=mine` n'efface que ses propres relevés — même
  règle que la suppression unitaire, donc ouverte à tout lecteur de quêtes ;
  sans paramètre (`scope=all`) elle efface ceux de tout le monde et reste
  **réservée aux éditeurs**. Réponse `{ supprimees, resume, recentes }`.
- **La table de butin déclarée n'est jamais touchée** : c'est l'observation qui
  est périmée, pas la table. L'appel est rejouable — n'avoir plus rien à
  effacer répond `{ supprimees: 0 }`, pas une erreur.
- **Fiche d'item** : deux boutons dans le bloc « Table de butin », visibles dès
  qu'une ouverture est relevée — « ↺ Mes relevés » (tout le monde) et
  « ↺ Tout réinitialiser » (éditeurs), tous deux derrière une confirmation qui
  annonce ce qui sera effacé, et un retour chiffré une fois fait.

---

## [Unreleased] — lore-nostra-module

### Lore « Nostra » — salle d'enquête collaborative (`/lore`)
- **Module global** gated par le tag `users.can_view_lore` (lecture ET
  écriture, admins outre) : documenter le lore de la map Minefield, le
  géolocaliser, le relier, et faire vivre des hypothèses **confirmables ou
  réfutables** — les pistes mortes restent consultables avec la raison de
  l'abandon, jamais supprimées ni masquées définitivement.
- **Entrées** : slug stable, coords nullables, dimension, canon/interprétation,
  tags libres colorés, relations orientées, images (WebP + miniature, servies
  UNIQUEMENT derrière le gate — un faux PNG est rejeté au décodage), snapshots
  du corps à chaque save, recherche **FTS5** (première du repo), commentaires
  via la table globale. Markdown maison XSS-safe avec liens internes
  `[[Titre d'entrée]]` autocomplétés ; le champ coordonnées avale le collage F3.
- **Carte** : render calibré par deux points de référence, formes par type,
  mode **origine** (rose des vents 8 axes, relèvements servis par
  `/api/lore/geo/ring` — nord = Z décroissant, verrouillé par tests, aucune
  trigo côté client), alignements ±2° surlignés + table triée par angle,
  mesure de distance, création d'entrée pré-remplie au clic, **tracés**
  persistants entre points (`lore_shapes`), miniature au survol.
- **Hypothèses** : kanban par statut (pistes mortes repliées par défaut,
  dépliées en un clic), confiance 0-100, deux colonnes de preuves — une
  observation a UNE position par hypothèse (soutient/contredit/neutre) mais
  peut différer d'une hypothèse à l'autre ; clore en confirmed/refuted/
  abandoned **exige la note de résolution** (API + UI).
- **Vue graphe** (simulation de forces maison, zéro dépendance), **timeline**
  (découvertes + résolutions intercalées), **export JSON** complet et
  **dossier imprimable** (palette papier, `@media print`).
- **Mondes** : Nostra et Novum, chacun avec ses trois dimensions — points,
  tracés et fonds de carte cloisonnés (six cartes indépendantes).
- **Fond de carte collaboratif en tuiles 128×128**, sur la vraie grille des
  cartes Minecraft (un joueur posé en 0/0 est au centre de la sienne) :
  chacun clique une case et y dépose la capture de sa carte in-game,
  re-déposer remplace l'image. La carte se précise au fil de l'exploration ;
  le render global calibré reste possible en complément.
- **Peuples & PNJ** : un PNJ est une *entrée* de type « PNJ » rattachée à un
  peuple (il garde donc coordonnées, images et preuves), et porte autant de
  dialogues que relevé, chacun avec un nom de quête optionnel.
- Le tag « Canon / interprétation » disparaît de l'UI : tout le contenu est
  posé par la modération, la distinction n'avait plus d'objet.
- Raccourci « 🔍 Lore — carte » dans le dashboard admin (`/lore?tab=carte`).
- Seed = les vraies données relevées (KotaNostra, 21 bâtiments, 9 tours,
  5 Poèmes de Jade, 7 hypothèses dont 4 réfutées — le comportement voulu).
  Docs : `docs/lore.md` + `README-lore.md`. ~75 tests dédiés.

---

## [Unreleased] — quetes-items-uniques-geodes

### Quêtes — catalogue d'items uniques, contenants aléatoires, crafts & achats
- **Catalogue d'items uniques** : `quest_custom_items` est promue en entité de
  premier plan (slug, lore, rareté, catégorie, faction d'origine, prix + monnaie,
  ouvrable, tags). **Extension en place** et non table parallèle : aucun id ne
  bouge, les `ref_code = 'custom:<id>'` déjà écrits dans les quêtes continuent de
  résoudre, et les items existants héritent d'un slug au premier boot. Un item se
  crée **sans aucune quête**.
- **Échelle de rareté** (`unique_item_rarities`) ordonnée et éditable en ligne —
  une table, pas un enum : de nouveaux paliers apparaissent en jeu.
- **Contenants ouvrables** (`loot_entries`) : table de butin par géode, résultat
  = item unique (FK) / item du codex / PA / réputation / texte libre, fourchette
  de quantité, probabilité et **provenance** de cette probabilité (officielle /
  estimée / observée). La somme n'est jamais contrainte : elle est signalée, et
  un reliquat « rien / commun » est proposé en un clic.
- **« Vendre ou ouvrir ? »** : espérance d'une ouverture comparée au prix de
  revente, verdict lisible et détail du calcul dépliable. Deux règles
  d'honnêteté — un résultat sans prix est exclu (sa part est affichée) au lieu
  d'être compté zéro, et aucun taux de change n'est inventé entre monnaies.
- **Journal d'ouvertures** (`loot_observations`) : taux empiriques avec
  intervalle de Wilson à 95 %, affichés à côté des probabilités déclarées, plus
  l'alerte « obtenu en jeu mais absent de la table ». Seule écriture ouverte aux
  simples lecteurs de quêtes.
- **Récompenses aléatoires de quête** : une récolte peut ne rien donner, ou n
  objets. Mêmes % de chance, mêmes fourchettes et même provenance de probabilité
  que les tables de butin, mais portés par la ligne de récompense —
  `probabilite` NULL = récompense garantie, le comportement historique. La fiche
  sépare « garanties » et « 🎲 tirage aléatoire », vérifie la somme et donne le
  gain moyen du tirage. Les **gains potentiels sont désormais pondérés** par la
  probabilité (une prime à 3 % ne compte plus pour sa valeur pleine).
- **Familles de quêtes** (`quests.categorie`) : récolte / craft / achat / PvP /
  autre, avec facette et sections dédiées dans la liste.
- **Quêtes de craft** : grille 3×3, poste de craft, maîtrise requise,
  pré-remplissage depuis le référentiel de recettes du serveur. Les ingrédients
  restent des `quest_inputs` → « Où trouver dans les coffres » et le flux cockpit
  marchent d'emblée sur les crafts.
- **Quêtes d'achat** (`quest_offers`) : plusieurs offres par quête, payables en
  PA **ou en items** (les monnaies sont des items uniques), lisibles en une ligne
  « 12 × Écaille du devin → Botte de célérité », avec stock, limite et point de
  carte.
- **« Où trouver quoi »** : pour chaque objet, toutes les sources — récompense de
  quête, contenu de contenant (avec probabilité), résultat de craft, offre
  d'achat, source manuelle — **et l'inverse** (« à quoi ça sert »). Tout est
  dérivé des relations existantes, rien n'est ressaisi ; filtre « sans source
  connue » pour repérer les trous de documentation.
- Fiche d'objet au rendu de l'infobulle en jeu (lore violet, nom coloré par la
  rareté, id namespacé), réutilisée en aperçu direct dans l'éditeur.
- Seed : les 5 raretés et les 3 géodes relevées en jeu, idempotent **par ligne**
  (donc applicable à une base déjà remplie), tables de butin laissées vides.
  `SEED_UNIQUE_ITEMS=off` pour ne rien insérer.
- Validation serveur systématique (bornes, `min ≤ max`, FK, énumérations) et
  **refus des cycles** contenant → contenu, directs comme indirects.

## [Unreleased] — audit-corrections-nouvelles-fonctionnalites

### Espace projet — Minecraft (coffres + codex + lecture IA)
- Onglet « ⛏️ Minecraft » par workspace (flag `is_minecraft`) : l'inventaire
  (`minecraft_resources`) est désormais organisable en **coffres**
  (`minecraft_chests` : nom, monde, X/Y/Z, note ; `chest_id` sur les ressources,
  `ON DELETE SET NULL` → les items d'un coffre supprimé repassent en
  « Non rangé »). Vue « Par coffre » (panneaux repliables) ou « Tout ».
- **Codex d'icônes** bundlé dans `public/codex/` : items/blocs custom du serveur
  Minefield (≈2000) + vanilla 1.18.2 (778), avec vraies textures
  (`image-rendering: pixelated`) dans le picker et les cartes, repli emoji.
  Crédit discret « Objets et textures © serveur Minefield ».
- **Mise à jour d'un coffre depuis un screenshot** (hybride) :
  `POST …/minecraft/scan-screenshot` envoie l'image à Claude
  (`@anthropic-ai/sdk`, sortie structurée) → brouillon items + quantités à
  valider, puis `POST …/minecraft/chests/:id/apply` (`replace`|`merge`). Actif si
  `ANTHROPIC_API_KEY` est défini (modèle via `MINECRAFT_VISION_MODEL`, défaut
  `claude-sonnet-4-6`) ; sinon repli sur la saisie manuelle, screenshot en
  référence. Upload en mémoire (jamais persisté).

### Security / Ops (LOT 1)
- `concurrently` passé en ^10 (CVE critique shell-quote) — `npm audit` à zéro.
- Arrêt gracieux SIGTERM/SIGINT (`server.close()` + force-exit 30 s) — les
  reloads PM2 ne coupent plus les requêtes en vol.
- `deploy/deploy.sh` : health-check `/api/health` après reload et **rollback
  automatique** vers le commit précédent (reset + rebuild + reload) en cas
  d'échec.
- Sauvegardes : `deploy/backup.sh` (`sqlite3 .backup` + tar.gz des uploads
  vers `/var/backups/titisite/`, rétention 14 jours) + unité/timer systemd.
- `Cache-Control: public, max-age=31536000, immutable` sur `/api/images/:f`
  et `/api/audio/:f` (noms UUID immuables).
- Analytics : fail-fast si `JWT_SECRET` absent (suppression du salt de repli
  public) + purge au boot des beacons de plus de 180 jours.
- `SALT_ROUNDS` centralisé dans `server/users.js`.
- Nginx : logs d'erreur neutralisés sur `/api/calendar/`,
  `client_max_body_size` 10M par défaut et relevé uniquement par location
  d'upload (builds 1200M, audio 120M, documents 60M, images 50M).
- CI : workflow `build.yml` (lint sécurité + build + tests sur PR et main).

### Frontend / SEO (LOT 2)
- `ErrorBoundary` au root avec fallback stylé.
- `index.html` : canonical, `og:image`/`twitter:image` (placeholder généré
  `public/og-image.jpg`), JSON-LD `Person`.
- Sitemap dynamique `GET /sitemap.xml` (DB : projets portfolio + univers et
  œuvres d'écriture publiés) — `public/sitemap.xml` supprimé.
- Hook `usePageMeta` : titre/description/canonical par route (Public, Photos,
  fiches projet, pages écriture).
- Chunks Vite dédiés `three` (≈ 853 kB, chargé uniquement avec la carte 3D)
  et `react` ; `dispose()` des géométries/textures du terrain voxel.
- A11y : focus-trap dans la `Modal` partagée, `type="button"` sur 126 boutons
  non-submit, `prefers-reduced-motion` + pause sur `visibilitychange` pour
  `AmbientCanvas`/`CursorEffect`.

### Added
- **Formulaire de contact réel** (LOT 3) : table `contact_messages`,
  `POST /api/contact` public (validation, honeypot, rate-limit 5/min/IP,
  notification SMTP best-effort), onglet « Messages » dans l'admin, états
  d'envoi côté section Contact avec mailto en secours, chaînes fr/en/ko.
- **Player musique persistant** (LOT 4) : `MusicPlayerContext` global +
  mini-player flottant qui survit aux changements de route (extrait 30 s
  conservé) ; masqué sur /admin et dans le reader (qui met le clip en pause
  au profit de `ReaderAudio`).
- **Confort de lecture** (LOT 5) : reprise de lecture (position mémorisée par
  œuvre + bandeau « Reprendre au chapitre X ? »), navigation chapitre
  précédent/suivant avec indicateur « chapitre X/N », panneau de réglages
  (taille de police S/M/L, largeur, thème sombre/sépia) persisté.
- **Badges nouveautés workspace** (LOT 6) : `last_seen_at` par membre,
  `GET /api/workspaces/:slug/activity-count`, badges sur les onglets et les
  cartes projets.
- **Autosave** (LOT 6) : brouillons localStorage (débounce 5 s) pour le texte
  des chapitres et les descriptions de features, avec « Restaurer le
  brouillon » si plus récent que la version serveur.

---

## [Précédent] — hierarchie-monde-cite

### Fixed
- La molette sur la carte-monde publique ne fait plus défiler la page (React
  enregistre `wheel` en passif ; listener natif non-passif + preventDefault).

### Changed
- **Zoom + déplacement dans les surfaces d'édition admin** : le board des
  lieux/tracés/territoires et le pinceau de terrain zooment à la molette
  (vers le curseur, jusqu'à ~28× — précision cellule par cellule sur un monde
  1024) avec indicateur de zoom et bouton ⌂ ; déplacement en glissant le fond
  (board) ou via le nouvel outil ✋ Naviguer (pinceau). Les coups de pinceau
  ne repeignent plus que la région touchée (fluide sur les mondes colossaux).

### Added
- **Tracé libre des routes** (deux niveaux de carte) : chaque connexion porte
  des points de passage `via` dessinés à la main — bouton ✏️ dans l'admin,
  clic sur la carte 2D pour ajouter un point, glisser pour déplacer,
  double-clic pour supprimer ; la route creusée (et l'arc lumineux) suivent
  exactement le tracé, en 2D comme en 3D (Catmull-Rom épousant le relief).
- **Territoires** sur la carte-monde : polygone dessiné point par point autour
  d'une capitale/cité (couleur au choix) — zone d'influence teintée +
  frontière pointillée sur l'atlas public et le board admin.
- **Noms géographiques** : marqueur `etiquette` (texte cartographique seul,
  italique) pour nommer monts, fleuves, mers… taille et inclinaison réglables
  (sliders), grossit avec le zoom.
- **Cartes-mondes géantes 2D** (« atlas ») : plusieurs par univers (Surface,
  Profondeurs…), échelle configurable (1 cellule = 8/16/32 blocs, mondes
  jusqu'à ~32 000 blocs de côté), pan + zoom libres (molette/pinch, zoom vers
  le curseur), recherche qui recentre, **POI à marqueurs hiérarchisés**
  (👑 royaume, 🏰 capitale, cité, village, forteresse, temple, port, ruine…)
  avec étiquettes selon importance et niveau de zoom. Clic sur un lieu =
  **plongée cinématique** puis ouverture de sa page de lore.
- **Cartes locales par élément** : chaque cité/région (`writing_works`) porte
  sa propre carte voxel 3D/2D sur sa page de lecture (`map_biome` +
  `map_terrain` par work, zones scopées `work_id`) — l'ancien moteur de carte
  d'univers descend d'un niveau ; admin via l'onglet « Cartes » (cartes-mondes
  + sélecteur d'élément).
- **Biomes Minecraft complets** : ~23 biomes Overworld (tournesols, bouleaux,
  forêt sombre, cerisiers, jungle, taïgas, pics gelés, collines, savane,
  badlands, mangrove, champignons…) + Nether/End (néant, forêts
  pourpre/biscornue, vallée des âmes, basalte, End), avec 7 nouveaux décors
  voxel (bouleau, cerisier, jungle, acacia, champignon, pic de glace, chorus).
- Couche peinte compressée **RLE** (un monde 640×640 ≈ 100 Ko), table
  `writing_worldmaps`, endpoints publics `worldmaps`/`map` et CRUD admin.

## [Unreleased] — carte-voxel-minecraft

### Fixed
- **Rendu 3D cassé sur certaines cartes** : toute la géométrie voxel était
  enroulée en sens horaire — le monde se rendait « retourné » (faces
  extérieures supprimées par le backface culling, parois intérieures
  visibles). Triangles désormais émis en anti-horaire : terrain plein et
  stable sous tous les angles.

### Added
- Biome **forêt de bambous** (`bambou`) : sol vert vif, cannes de bambou
  de hauteurs variées avec touffes de feuilles.
- Décor `fleurs` (têtes rouges/blanches/jaunes) + modèle d'exemple « monde
  forestier » reproduisant une carte Minecraft fournie : carré 64, rivières
  violettes sinueuses, forêt sombre, clairières fleuries, montagne
  seigneuriale (bouton « Insérer le modèle d'exemple » de l'admin).
- **Éditeur de terrain au pinceau** (admin, sans JSON) : on peint
  élévation/abaissement, eau et biomes directement sur la carte 2D ; le
  dessin est sauvé en grilles compactes (`mapTerrain.grid`) et remplace le
  relief généré. Boutons régénérer / supprimer le dessin.
- **Formes et tailles de carte** : île ronde, continent aux côtes
  irrégulières, carré ; tailles 40 à 80 blocs (sélecteurs dans l'admin,
  32–88 en JSON). Caméra, brouillard, lucioles et densité de décor
  s'adaptent à la taille.

### Changed
- **Refonte direction artistique de la carte** : moteur **voxel multi-biomes**
  façon Minecraft/diorama. Terrain entièrement piloté par données
  (`writing_projects.map_terrain`, JSON : régions/hauteurs, rivières, lacs,
  forêts, chemins, biomes personnalisés) — éditable dans l'admin avec aperçu
  live, ponts automatiques au-dessus de l'eau, plages générées, 9 biomes de
  base (plaines, forêt, montagne, désert, marais, toundra, neige, océan,
  volcan).
- **Mode 2D** type carte Minecraft, généré automatiquement depuis les mêmes
  grilles que la 3D (canvas pixelisé + marqueurs DOM, zéro three.js, choix
  persisté) + bascule **jour/nuit** en 3D (transition douce).
- **Bâtiments voxel en blueprints** (listes de boîtes, géométrie fusionnée) :
  set coréen d'après les builds Minecraft fournis — pagode, hanok, pavillon
  rouge, porte de pierre aux bambous — + les 10 types historiques revoxelisés.
- **Connexions typées** `{ to, style }` : `route` (chemin creusé + pont +
  pulse lumineux au survol) ou `arc` (ligne lumineuse) ; anciens ids nus
  migrés automatiquement. Effets : brume au sol, eau scintillante animée,
  drag & drop admin ancré au relief.

## [Unreleased] — carte-3d-ecriture

### Added
- **Carte du monde 3D par univers** (espace Écriture) : île isométrique low-poly
  (three.js / react-three-fiber, lazy-loaded), 6 biomes, 10 bâtiments, zones
  cliquables liées aux livres/personnages/lexique (contenu résolu côté serveur,
  zéro double saisie) ou libres. Survol = halo + aperçu ; clic = zoom caméra +
  panneau latéral (Markdown maison, stats chapitres/mots/minutes, CTA).
  Recherche, filtres par catégorie, arcs de connexion entre zones, lucioles,
  animation d'intro (respecte `prefers-reduced-motion`), qualité auto sur
  mobile, fallback clavier/lecteur d'écran. Onglet admin « Carte 3D » avec
  placement **drag & drop directement sur l'île**. Voir `docs/carte-3d.md`.
- Table `writing_map_zones` + colonne `writing_projects.map_biome` ;
  `GET /api/ecriture/:project` expose `map: { biome, zones }` ; CRUD admin
  sous `/api/writing/projects/:id/map-zones`.

---

## [Unreleased] — production-deployment-prep

### Security
- Add `Permissions-Policy` header (camera, microphone, geolocation, payment, usb, interest-cohort all disabled)
- Compression middleware (gzip) added at Express level for all responses

### Performance
- Hashed Vite assets served with `Cache-Control: public, max-age=31536000, immutable`
- `index.html` served with `no-cache, no-store, must-revalidate` so updates are always picked up
- `loading="lazy"` + `decoding="async"` added to all `<img>` tags (About photo, project screenshots)

### SEO / Meta
- `index.html` enriched: Open Graph tags, Twitter Card tags, `theme-color`, `robots`, `author`, favicon `<link>` stubs
- `public/robots.txt` created (disallows `/admin`, `/project`, `/api`)
- `public/sitemap.xml` created (update domain before go-live)

### Documentation
- `README.md`: corrected security section (JWT stored in HttpOnly cookie, not localStorage)
- `README.md`: added missing env vars (`CANONICAL_ORIGIN`, SMTP block)
- `CHANGELOG.md` created (this file)
- `.gitignore`: added `Thumbs.db`, `*.tmp`, `*.bak`, `*.swp`

---

## [1.0.0] — initial release

### Added
- Public portfolio (SPA, FR/EN/KO, dark/light themes)
- Admin dashboard: sections, projects, music, education, experience, currently, workspaces, users
- Project workspace: Kanban, Calendar, Documents, Builds, Meetings, Discussion
- iCal feed export (per-user token, rotatable)
- Email digest (daily/weekly, opt-in)
- JWT auth via HttpOnly cookie, bcrypt passwords, token revocation table
- Rate limiting: global API cap + login brute-force (SQLite-backed) + audio + calendar
- Helmet (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, …)
- Multer uploads with double MIME + extension allowlist validation
- Minecraft resource tracker workspace tab
