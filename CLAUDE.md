# CLAUDE.md — context for Claude Code

This file is read automatically at session start. Keep it concise; details
that change every commit belong in code or in `README.md`.

## What this repo is

Single-process Node app:
- **Front** : Vite + React 18 (SPA, no SSR), 3 routes top-level (`/`, `/admin`, `/project/*`).
- **Back** : Express + better-sqlite3 (`data.sqlite`), JWT auth, multer uploads.
- In **prod** the Express server serves both `/api/*` and the built `dist/` SPA.
- In **dev** Vite proxies `/api/*` to `http://localhost:3001` so requests are same-origin.

## Conventions

- **Playlist Commune** : module privé `/playlist`, intégré au même Express/SQLite,
  réservé à deux comptes existants. Le premier administrateur active le module dans
  l'interface puis invite le second avec un code ; chacun configure son service musical
  depuis sa propre session, sans clés musicales dans `.env`. État et invariants dans
  [`AGENTS.md`](AGENTS.md), mise en service dans [`docs/playlist-commune.md`](docs/playlist-commune.md).
  Front : `src/pages/Playlist.jsx`, primitives du site et `api.playlist.*`.
  Back : `server/playlist/*`, migration appelée par `db.js#migrate` puis démarrage du
  scheduler après le seed. Spotify `/items` (API 2026), Apple MusicKit, tokens chiffrés,
  matching ISRC, tombstones pour les suppressions, lecture directe Spotify/MusicKit et
  file autonome `playback_queue` (Spotify natif, Apple dans le navigateur),
  réservations Apple contre les doubles onglets et traitement explicite des envois
  incertains. La file ne crée pas de playlist. Même processus PM2 et commandes habituelles
  `backup.sh` / `deploy.sh`.

- **Atelier d'auteur** (`/auteur`, `docs/atelier-auteur.md`) : espace d'écriture
  PRIVÉ du compte propriétaire. Accès = rôle `admin` + `users.can_author`, sans
  outrepassement admin ; le drapeau n'est accepté par aucune route d'édition
  des comptes et est recalculé à chaque boot depuis `AUTHOR_OWNER_EMAIL`
  (défaut `ADMIN_EMAIL`) ; chaque projet n'est servi qu'à son `owner_id` (404
  sinon) ; en-tête `X-Author-Request: 1` exigé sur les écritures. Modèle
  relationnel « class table inheritance » : `author_entities` + une table par
  type (personnages, lieux, lore, événements, chapitres, idées), relations
  typées `author_links` (vraies FK), tags, alias/anciens noms, révisions,
  tableaux blancs (nœuds/flèches en lignes), tâches, médias WebP servis
  derrière la garde (`/api/author/media/:f`, jamais `/api/images`), FTS5
  `author_fts`. Sauvegarde : brouillon localStorage à chaque frappe, PUT
  partiel sous révision avec fusion champ par champ côté client
  (`useEntityDoc`), snapshots auto/manuels, corbeille. Cohérence : règles
  pures dans `server/author/consistency.js`. Back `server/routes/author.js` +
  `server/author/*` ; front `src/components/author/*` (CSS `au-`, thème
  clair/sombre), `api.author.p(pid).*`. Les tables `writing_*` (espace public)
  ne sont PAS réutilisées : `/api/ecriture` est public.
  **Partage en lecture** (`author_project_shares`, Réglages → Partage) à des
  comptes existants : `omniscient` (tout sauf la boîte à idées, les tâches,
  la corbeille, l'historique, la cohérence et les tableaux non partagés ;
  commente via `author_comments`, pas la table `comments` globale) et
  `lecteur` (chapitres « Terminé » ET publiés, `validated_at` retiré par
  déclencheur SQL quand le statut change). `resolveAuthorAccess` pose
  `req.access` ; routeur propriétaire `p` et routeur invité `g` (liste
  blanche, 404/403 `read_only` sinon) distincts ; toute lecture invitée passe
  par `server/author/sharing.js` (filtre `GUEST_KINDS`, liens `[[…]]` vers une
  idée neutralisés). Front : `OwnerProject` / `guest/GuestProject` /
  `reader/ReaderProject` chargés selon l'accès ; `/auth/me` expose
  `authorShared`. Test anti-fuite : `test/author-sharing.test.js`.
  **Hors connexion** : service worker `/auteur-sw.js` (portée `/auteur`, généré
  au build depuis `src/sw/auteur-sw.js` par le plugin `auteurServiceWorker` de
  `vite.config.js`, servi sans cache HTTP) — app + lectures `GET
  /api/author/*` en réseau d'abord avec repli sur copie ; écritures jamais via
  le SW. Côté propriétaire, `src/components/author/offline/` : brouillons
  locaux avec révision + valeurs de base (`useEntityDoc`), créations à id
  temporaire < 0 et idées en file (`offlineApi.js`), passe de synchro pure
  (`sync.js`, fusion champ par champ `merge.js`), créations idempotentes par
  `clientRef` (`author_entities.client_ref`), téléchargement du livre
  (`pack.js`). Copies effacées à la déconnexion / au changement de compte
  (`ensureAuthorCacheOwner` dans `src/api/client.js`). Voir
  `docs/atelier-auteur.md#hors-connexion`.
  **Atelier musical** : type `sound` (idée musicale, PRIVÉ — absent de
  `GUEST_KINDS`), prises audio privées dans `author_media` (`kind='audio'`,
  contenu vérifié par ses octets, SHA-256, envoi idempotent par `clientRef`,
  plages derrière la garde ; `server/author/audio.js`), repères
  `author_media_markers`. `/api/tracks` et `/api/audio` (portfolio PUBLIC) ne
  reçoivent jamais un brouillon : publier = copie explicite en trois temps
  (`server/author/publish.js`). Un son n'est gardé hors connexion que sur
  demande (`offline/audioCache.js`, servi par plages par le service worker).
  **Marques de travail** `{{reprendre: …}}` / `{{question: …}}` /
  `{{variante: A || B}}` : privées, retirées côté serveur de tout ce qui sort
  (invités, manuscrit, FTS, compteurs) — `marks.js` existe des DEUX côtés
  (`server/author/`, `src/components/author/`), parité testée.
  **Assistance facultative** (`server/author/assist.js`) : n'existe qu'avec
  `ANTHROPIC_API_KEY`, éteinte par projet (`author_projects.ai_assist`), seul
  l'extrait choisi part, propositions jamais écrites par le serveur, aucune
  route invité.
  **Application Android « Mon Atelier »** (`docs/atelier-mobile.md`) : bundle
  `src/mobile/` (`npm run build:atelier` → `dist-atelier/`, embarqué dans l'APK
  du dépôt AndroidApp) qui réutilise `src/components/author/*` ; le conteneur
  sert la coquille SOUS L'ORIGINE DU SITE, seules les requêtes `/api` sortent →
  cookie HttpOnly de première partie, ni CORS ni jeton côté JS : ne jamais en
  ajouter. Fonctions natives derrière des ports (`src/mobile/platform/*.js`,
  `recorderPort.js`) avec repli navigateur. Parcours de bout en bout :
  `npm run test:atelier` (Playwright + banc « conteneur » `test/e2e/container.js`).
- **Mes V.I.E.** (`/vie`, `docs/vie.md`, contrat `docs/vie-api.yaml`) : espace
  PRIVÉ de candidatures du propriétaire (`users.can_vie`, recalculé au boot depuis
  `VIE_OWNER_EMAIL` → `AUTHOR_OWNER_EMAIL` → `ADMIN_EMAIL`, sans outrepassement
  admin, `X-Vie-Request: 1` exigé sur les écritures). Ne cherche rien et n'appelle aucun
  modèle : la veille Claude externe parle au site avec un jeton de service
  `vie_run_` (haché, révocable, jamais la session ni le JWT), le Mac avec
  `vie_cvt_` (Pages natif, `scripts/vie-pages-converter.mjs`), Mon Focus avec
  `vie_dev_` (code d'association court). Back `server/vie/*` +
  `server/routes/vie.js` ; front `src/components/vie/*` (CSS `vie-`). Outbox
  `vie_events` (dédup par `dedup_key`, émis APRÈS commit, notifieur hors
  transaction), charge push minimale `{v,event_id,type,path,created_at,expires_at}`,
  rappel du soir une fois par date locale (`vie_reminders`), recompté avant envoi.
  Documents : une adaptation = une version, jamais écrasée ; DOCX/PDF rendus et
  RELUS par le site, `.pages` seulement s'il vient de Pages (`.docx` renommé
  refusé). Fichiers sous `uploads/vie/`, servis en pièce jointe derrière la garde.
  CV : la veille remplit des EMPLACEMENTS (`render/templates.js`, exposés dans le
  contexte) ; le site impose l'ordre antichronologique, imprime langues/dates/lieux
  depuis le profil et mesure UNE page (`pdf.js#fitPage`, échelles 1→0,85).
  Gabarits A (bande latérale) et B (dates à gauche) calqués sur mes CV d'origine,
  positions mesurées en dur. Photo privée (`photo.js`, octets vérifiés, servie
  derrière la garde) ; la veille ne voit ni photo, ni nationalité, ni naissance,
  ni coordonnées, et son brouillon de profil ne peut pas les effacer (`keepHidden`).
  Mots-clés : `mission.keywords` de la veille, sinon tirés de `mission.skills`
  (`review.js#offerKeywords`), comparés par mot entier.
  L'aperçu rejoue en SVG la liste d'affichage du moteur PDF (pas de second calcul) ;
  chaque texte y porte sa SOURCE (`boxes` : `exp:<ref>:<j>` = j-ième puce NON
  VIDE, `section:…`, `profile:…`) et les textes modifiables sont mesurés
  (`blocks`) → édition sur la page (`PageEdit.jsx`, logique pure `editing.js`,
  testée sans navigateur) et aides déterministes (coupes les moins chères,
  preuves d'un mot-clé `review.js#keywordEvidence`, comparaison `diff.js`).
  Style par CV (`render/style.js` : couleur ≥ 4,5:1 sur blanc, sections
  masquées/ordonnées, photo, taille fixe ou auto) DANS le contenu de la version ;
  la veille ne le choisit jamais (`withDefaultStyles`, défaut `vie_settings.cv_style`).
  Version corrigée à la main = « à vérifier », relue par la veille (`review.js`),
  qui rend un avis et n'écrit rien d'autre. Profil saisi par formulaire
  (`ProfileForm.jsx`) ; `levels.js` miroir de `server/vie/languages.js`, parité testée.
- Public-site collections (`projects`, `tracks`, `education`, `experience`,
  `currently`, `certifications`) use a **JSON-blob table per name** (`server/db.js#listAll/insert/update/remove/reorder`).
  CRUD UI uses `ItemList` (`src/components/admin/ItemList.jsx`) — pass
  `renderForm` and `renderPreview`.
- Workspace data (`features`, `meetings`, `documents`, `builds`) is **scoped
  by workspace_id**. Mounted under `/api/workspaces/:slug/{...}` behind
  `resolveWorkspace` middleware (`server/middleware/scope.js`) so the route
  handler always has `req.workspace` and never serves cross-workspace rows.
- The **writing space** (RP / worldbuilding) is **relational** (not JSON-blob)
  and has three content levels: `writing_projects` (a universe, e.g. « Nostra »,
  shown on the home page) → `writing_works` (its books / « livres ») →
  `writing_chapters` (`audio_track_id` FKs the `tracks` collection — the OST flag
  lives in the track JSON blob). `characters` and `glossary_terms` are
  **scoped by `project_id`** (unique to a project); `writing_media` reuses the
  `/api/images` pipeline (stores the UUID filename, never a path). Public read:
  `/api/ecriture` (projects), `/api/ecriture/:project` (books + characters +
  glossary; each book carries `chapterCount` and its nested `children` so the
  site links straight to a saga's volumes — helpers in
  `src/components/writing/tree.js`), `/api/ecriture/:project/:work` (reader,
  with `prev`/`next` sibling books), `/api/ecriture/:project/
  personnages/:slug`. Admin CRUD under `/api/writing/*` (`server/routes/
  writing.js` + `writing-admin.js`). Reading mode at
  `/projets/ecriture/:project/:work` streams the **full** audio file (the 30s cap
  is client-only in `Music.jsx`). Per-work/project ambient effects live in
  `src/components/writing/AmbientEffect.jsx`. Chapter Markdown supports
  `[[perso:slug|Label]]` and `{{kr:terme}}` tokens, rendered by the in-house,
  XSS-safe renderer in `src/components/writing/markdown.jsx` (no
  `dangerouslySetInnerHTML`, no markdown dependency). Maps are two-level
  (`src/components/writing/map/`, see `docs/carte-3d.md`): **worldmaps**
  (`writing_worldmaps`, giant pannable 2D atlases with tiered POI markers,
  Minecraft-style biomes, on the project page) and **local maps** per
  work (`writing_works.map_biome`/`map_terrain`, three.js lazy-loaded 3D +
  auto-generated 2D, on the reader page). The grids stay per-cell (what the
  brush edits); `map/relief.js` smooths them into ONE continuous relief shared
  by the 3D (`SmoothTerrain`, `meshes.js`) and the 2D (`parchment.js#paintParchment`,
  also the atlas) — admin editors keep the per-cell `paintWorld`. The look is a
  **book map**, in one of two charters chosen PER MAP (`terrain.style`,
  `europe` default | `coree`, admin « Style de la carte »; no server column):
  European parchment + broad-nib sepia pen, or Korean hanji + brush, blue-green
  wash, cinnabar seal. Day by default, candle/moonlight at night. Charters
  (palette, 3D ambiances, DOM sheet styles) in `map/paper.js#THEMES`
  (`themeOf(terrain)`), calligraphic thick/thin strokes in `map/brush.js`,
  ink drawings of buildings/markers in `map/glyphs.js` — no glow, particles
  or glossy water. `writing_map_zones` rows are scoped
  by `worldmap_id` or `work_id` and either link an existing
  work/character/glossary term (content resolved at read time) or are
  free-form.
- Frontend API calls go through `src/api/client.js`. Use `api.ws(slug).x`
  helpers for scoped resources and `api.ecriture.*` / `api.writing.*` for the
  writing space, never hand-build URLs.
- **Contact form**: `contact_messages` table, public `POST /api/contact`
  (honeypot field `website`, 5/min/IP rate-limit, SMTP notify best-effort),
  admin inbox under the same router (`server/routes/contact.js`,
  `api.contact.*`), « Messages » tab in the dashboard.
- **Workspace activity badges**: `workspace_members.last_seen_at` +
  scoped `GET /api/workspaces/:slug/activity-count` (and `POST …/seen`),
  consumed by `ProjectLayout` tabs and `Home` cards
  (`api.ws(slug).activityCount()/markSeen()`).
- **Minecraft workspaces** (flag `is_minecraft`): the « ⛏️ Minecraft » tab is an
  inventory tracker scoped by `workspace_id` (`minecraft_resources`),
  organizable into `minecraft_chests` (`chest_id`, world + X/Y/Z + note;
  delete = `SET NULL` → « Non rangé »). Item icons come from a **bundled codex**
  (`public/codex/` Minefield ≈2000 + `public/codex/vanilla/` 1.18.2 778) loaded
  by `src/data/minefieldCatalog.js` (fetched at runtime, not in the JS bundle).
  A chest can be filled from a screenshot: `POST …/minecraft/scan-screenshot`
  reads it with Claude vision (`server/minecraftVision.js`, **optional** — needs
  `ANTHROPIC_API_KEY`, model `MINECRAFT_VISION_MODEL`), then the user validates a
  draft and `POST …/minecraft/chests/:id/apply` (`replace`|`merge`). A
  « Ressources wanted » wishlist card (`minecraft_wanted`, workspace-scoped)
  sits above the chests: priority 1–3 (sorted, done last), progress computed
  client-side from the inventory by normalized name, checkbox when the wanted
  quantity is collected, optional `assigned_to` (member-validated like the
  Kanban assignee; « À moi / Non assignés » filter). `POST …/wanted/bulk`
  merges by normalized name (goal = max, priority = highest, done rows
  reopened) — fed by the « manquant → wanted » buttons of the craft
  calculator and the blueprint BOM. Sibling workspace-scoped modules, all in
  `server/routes/minecraft.js` + `api.ws(slug).minecraft.*`:
  `minecraft_stock_history` (one point per name_norm/day upserted on every
  inventory mutation, absent names drop to 0, boot purge 400 d → « 📈
  Tendances » sparklines in the Résumé, which also shows a « 👥 Qui a fait
  quoi » per-member contributions card), `minecraft_gear` (« ⚔️ Stuff
  nommé » panel on the chests page: renamed tools + free-text enchants,
  owner member or common, stored chest or on-body), `minecraft_villagers` +
  `minecraft_villager_trades` (🧑‍🌾 page: profession, coords, trades with
  normal price + per-player discounted price `discount_user_id`), and
  `minecraft_map_pois` (🗺️ project map, `ProjectMap.jsx`) and `minecraft_maps`
  (named maps per world with a default view + calibrated 2D background image,
  like `quest_maps` — same UX as the quest map: map selector, image opacity,
  grid toggle, Recentrer, 💾 Vue par défaut; base worlds are synthetic
  always-present maps). `minecraft_sketches` (✏️ Schémas, `Sketches.jsx`:
  freehand vector drawing — strokes as 0..1 fractions — over a screenshot or
  blank sheet; canvas editor with palette/width/eraser/undo). `workspace_threads`
  (💬 Discussions/RP, `Discussions.jsx`: RP/lore + discussion threads,
  pinnable, comments reuse the `comments` table with `target_type = 'thread'`
  gated by workspace membership in `comments.js`). `custom_recipes.type` also
  accepts `'brewing'` (⚗️ no grid, free ingredient list in the admin editor).
  **Minefield craft engine** (`server/craft/` + `server/routes/craft.js`):
  the real server recipe dump lives at `server/data/recipes_minefield.json`
  (**CONFIDENTIAL** — gitignored, deploy by hand like `data.sqlite`; never in
  `public/` or `src/data/`), loaded in memory at first use; only recipes
  `enabled && visible && !deprecated` are used. Namespaced ids resolve to the
  codex (`minefield:` → `public/codex/codex.json`, `minecraft:` →
  `src/data/codex_vanilla.json`, with cross-namespace fallback). Endpoints all
  behind `requireAuth` (`api.craft.*`): `GET /api/craft/recipes` (paginated
  search + crafter facet — never the whole dump), `GET /api/craft/recipe/:itemId`,
  `POST /api/craft/plan { item, qty, workspace?, choices? }` — server-side
  recursive tree (Minefield > admin `custom_recipes` > vanilla, cycles cut,
  default = least-deep viable recipe; pure-cycle families peel their base
  material — `_ingot` & co — into a raw leaf whose reverse recipes stay
  forceable via `choices`, incl. the special `'raw'` value), crossed with the
  workspace's chests (FIFO rows → consume/missing/surplus + per-chest
  breakdown). `CraftCalculator.jsx` consumes it (grid 3×3 from the dump's
  `"row,col"` grid, station badge, alternative picker) and still applies via
  `ws.minecraft.craftApply`.
  Member-scoped image upload: `POST …/minecraft/upload-image` reuses the
  sharp/WebP pipeline (`server/images.js`, extracted from `routes/images.js`
  whose `POST /api/images` stays admin-only) so project members can add map
  backgrounds and sketch screenshots. `ImageUploadField` takes an optional
  `uploadFn` to target it.
  A second flag `minecraft_only` (« Projet 100 % Minecraft » in
  `WorkspacesEditor`, implies `is_minecraft` at read time) hides the classic
  tabs (Vue d'ensemble → Réunions) and splits the Minecraft page into
  separate tabs: 📊 Résumé (`MinecraftResume.jsx` — stats, wanted progress,
  latest additions, computed client-side), 📦 Coffres (`/minecraft`),
  🎯 Wanted, 🗺️ Carte (`ProjectMap.jsx`), 🧑‍🌾 Villageois (`Villagers.jsx`),
  ✏️ Schémas (`Sketches.jsx`), 💬 Discussions (`Discussions.jsx`),
  🏗️ Builds 3D, 🧮 Calculateur (`MinecraftTab mode=…`) + a
  📜 Quêtes tab-link to `/quetes` and a 🗝️ Salle des coffres one to
  `/atelier-coffres`; mixed projects reach Carte/Villageois/
  Schémas/Discussions via tool-links in the ⛏️ Minecraft action bar. `tabsFor`/`projectHome`/
  `MINECRAFT_ONLY_TABS` in `ProjectLayout.jsx` drive the tab bar; hidden-tab
  URLs redirect to `/resume`, where Home cards and the switcher also land.
  Mixed projects keep the single ⛏️ Minecraft page (`mode="full"`).
- **Imported builds + WorldEdit** (`minecraft_blueprints`, workspace-scoped):
  `.mca`/`region.zip` imported → parsed to a **sparse artifact** (`data_file`)
  for the 3D viewer; the **source file is kept** (`source_file`) so the server
  can transform the real region files. The **WorldEdit engine** (`server/anvil/`
  read+write, `server/worldedit/`) applies mirror/rotate/translate/replace/set/
  copy-paste with correct **block-state** rewrites on a **non-destructive
  staging copy** under `uploads/worldedit/<id>/` (per-op undo snapshots,
  `worldedit_audit` log, `.mca`/`.zip` export). API under both
  `…/blueprints/:id/worldedit/*` (JWT) and `/api/worldedit/shared/:token/*`
  (scoped share link). Roles **owner/editor/viewer**; scoped links in
  `blueprint_shares` (`view`/`edit` + expiry + revoke), managed by the owner,
  opened at `/we/:token`. UI in `src/components/project/builds/` (`WorldEditPanel`,
  `SharesPanel`). Block-state table + invariants are in `docs/worldedit.md`. The
  Anvil round-trip is **lossless** (unmodified chunks re-emitted byte-for-byte).
  A **screenshot → carte en blocs** entry point (`POST …/blueprints/mapart`,
  `MapArtForm` in `BuildsView.jsx`, `ws.blueprints.fromImage`) creates a NEW flat
  build directly from an image at a chosen **map grid** (each Minecraft map =
  128×128 blocks: 1×1, 2×1, 3×3…), as a vertical **mur** or a flat **sol**. It
  resizes with sharp, maps each pixel to the nearest **flat map-color block**
  (`mapColors.js#imageToMapBlocks`), then reuses the blank-build path
  (`staging.js#buildPlaneFromNames`: `blankRegions` + `RegionStore` + `deriveSparse`)
  so the result is a first-class build — visible in the 3D generator, with a BOM,
  WorldEdit-editable and `.mca`-exportable (walls are capped at 3 maps tall by the
  world height → `too_tall`).
- **Public site** (`src/site/`, look « portfolio v5 ») : three pages routed by
  `src/pages/Public.jsx` — `/` (accueil), `/parcours` (about/experience/
  education) and `/creations` (Développement → Écriture → Musique, then photos
  and « en cours »); every section has its own URL (`/creations/music`,
  `/contact`…), page list in `src/site/routes.js` (old `/#music`, `/profil`,
  `/?vue=ecriture` redirect). Admin « Sections du site » (grouped by page) hides
  sections and orders them inside their page; Développement/Écriture/Musique stay
  first. Each entry of the stored list is `{ id, visible, card }`
  (`server/settings/sections.js`, mirror `routes.js#CARD_DEFAULTS`): `card` puts
  the section's **big card** in the row at the top of « Mon parcours » /
  « Ce que je crée » (`sections/Cards.jsx`, `routes.js#pageCards`, shown from 2
  cards). A section with no content (no `certifications`, nothing `currently`)
  is dropped from the page, the bar and the cards (`Public.jsx`). A section's
  name follows its count everywhere it shows (« Expériences », « Formation »,
  « Diplôme & certifications ») via `src/site/labels.js#sectionTitle`.
  `.bn-shell` clips horizontal overflow: one element wider than the screen makes
  iOS zoom the page out and the fixed background stops covering it.
  `SiteProvider` (`SiteContext.jsx`) adds `html.bn-site` while mounted: all site
  CSS (`site.css`, classes `bn-*`) is scoped under it, so admin/workspaces keep
  their own theme. Sub-pages (writing space, `/photos`, `/projects/:id`) wrap
  themselves in `SiteFrame` + `SubHeader` (breadcrumb); the writing and project
  pages are still drawn for night (`forceTheme="night"`). UI strings live in
  `src/site/strings.js`; bio/mindset/traits stay in `src/data/i18n.js`.
  The « Ma vision » card (top of the Écriture section) is edited in admin
  Écriture → Ma vision (`/admin/writing/vision`, `VisionEditor.jsx`, live
  preview = the real `sections/VisionCard.jsx`): card design + FR/EN/KO texts
  in `site_settings.writing_vision`, normalized by `server/settings/vision.js`
  (public GET, admin PUT/DELETE `/api/settings/writing-vision`; it drops what it
  doesn't know). Defaults = `src/site/vision.js` (no row stored = original
  texts); `src/site/useVision.js` loads it once and its **quote is also the
  home and « Mon parcours » quote**. Mode `quote` = quote only (no toggle, no
  explanation).
- **Espace connecté** (admin, `/project`, `/quetes`, `/lore`, `/items`,
  `/atelier-coffres`, `/stairs`) wears the same v5 look through
  `src/site/AppFrame.jsx` (+ `app.css`): `SiteProvider app` adds `html.bn-app`
  (night only, French only, body back to 16 px / normal line-height), a sticky
  glass bar (Site / Projets / Admin pills, crumbs, shortcuts that fold into a
  menu sheet, user, logout) and an optional tab row. The shared primitives
  (`admin/ui.jsx` `box`/`inputStyle`/`Button`…, `project/shared.jsx`
  `card`/`Section`/`Modal`) read `var(--app-x, <old value>)`: inside the frame
  they get the v5 tokens, elsewhere (Playlist, V.I.E., Atelier d'auteur, which
  keep their own design systems) the fallback = the old look. `Login` switches
  to the v5 card only inside the frame. Admin tabs have their own URL
  (`/admin/<key>`, `/admin` = « Sections du site »). Tool pages use
  `width="full"` and keep their themed banners; the atmosphere takes their
  accent (`accentRgb`). Don't nest frames (the inner one renders bare children).
- **Music playback** is global: `src/music/MusicPlayerContext.jsx` owns the
  single `<audio>` (30 s public clip cap) and `MiniPlayer.jsx` floats across
  routes — hidden on /admin and in the reader, which pauses it (ReaderAudio
  streams the full file there). `src/site/sections/Music.jsx` is just a consumer.
- **Quest tracker** (« Quêtes » — Nostra/Minefield) is a **global** module (not
  workspace-scoped): a few authorised members share one quest DB and each ticks
  **their own** completion. Read gated by `users.can_view_quests`, edit by
  `can_edit_quests` (admins bypass; both surfaced on `/auth/me`). Relational
  tables (`factions`/`faction_tiers`, `quest_chains`, `quests`, `quest_edges`,
  `quest_inputs`/`quest_rewards`/`quest_prerequisites`, `quest_map_points`,
  `quest_completions`, plus user-defined `quest_groups` + `quest_group_items`
  many-to-many, standalone `quest_map_pois`, and `quest_maps`) in
  `db.js#migrate`. Back under `/api/quests`
  (`server/routes/quests.js` read+complete, `quests-admin.js` edit,
  `server/quests/` helpers); front `src/components/quests/*` + page `/quetes`,
  API via `api.quests.*`. **No reputation score is stored** (in-game) —
  factions/tiers are a reference and rewards only *document* gains. Item lines
  reuse the **codex** catalogue (`CodexPicker`, `ref_code` = codex id, no FK).
  **Unique items** (`quest_custom_items`, « 📦 Items » tab in `/quetes`): the
  server's item catalogue — géodes, monnaies, renamed gear. Started life as
  "a renamed codex item"; **extended in place** into a first-class entity
  (slug, lore, rarity, category, faction, price + currency, openable, tags) so
  no id moved and the existing `ref_code = 'custom:<id>'` references keep
  resolving. Items exist **without any quest**. They're merged into the picker
  catalogue via `customCatalogEntries()` (`src/data/minefieldCatalog.js`) both
  in `/quetes` and in the projects' Minecraft tab (chest autocomplete + icons),
  and the stock endpoint matches them by normalized **custom name** so a chest
  row named after the item is tracked.
  Around them: `unique_item_sets` (the 6 gem sets — `taille` = how many pieces
  the set holds *in game*, membership on the item via `set_id`, so « 3/5 » is
  derived and never typed; the first boot fills it from each item's lore via the
  pure `server/quests/item-sets.js`, a one-shot pass flagged in `site_settings`),
  `unique_item_rarities` (ordered, editable in-app — a table, not
  an enum), `unique_item_buyouts` (**buyback scales** of a set: what an NPC
  gives per piece — `lot = 0` — or for the complete set, paid in PA /
  reputation+faction / an item; an `unique_item_id` overrides one piece).
  A set sells two ways that cross — per unit or as a lot, for PA at one NPC or
  reputation at another — so `items/rachat.js` (pure, tested) pits
  `unit × set size` against the lot price, **per currency only** (no invented
  exchange rate, reputation split by faction) and stays silent when the set
  size or one of the two scales is unknown. A unit buyback in PA **counts as a
  price**: `listLoot` surfaces it as `ciblePrix` with
  `ciblePrixSource: 'rachat'`, so a geode full of gems stops reading « 100 % of
  the table isn't valued »; the lot price never does (it assumes the full set).
  `loot_entries` (a container's loot table: result is a unique item
  FK / codex id / PA / reputation / free text, quantity range, probability +
  its provenance), `loot_observations` (per-member opening log → empirical
  rates with a Wilson 95 % interval), `unique_item_sources` (manual sources
  only). `quest_rewards` carry optional
  `probabilite`/`probabilite_source`/`quantite_min`/`quantite_max` — NULL
  probability = guaranteed line (unchanged), set = part of the quest's random
  draw (« rien, ou 1–3 géodes »), so `potentialGains` is now weighted by
  expectation. `quests.categorie` (`recolte|craft|achat|pvp|autre`) drives list
  facets + sections; a craft quest's **ingredients stay in `quest_inputs` and
  its result in `quest_rewards`** (only station/3×3 grid/mastery are new
  columns), so chest lookup and the cockpit feed work on crafts for free;
  `quest_offers`/`quest_offer_lines` carry n purchase offers per quest, payable
  in PA or in items. `GET /unique-items/:id/sources` **derives** every way to
  obtain an item (and every use of it) from those relations — nothing is
  re-entered; catalogue counts are 8 GROUP BY queries, never N+1. Loot maths
  (expected value, « vendre ou ouvrir ? » verdict, Wilson) are pure functions in
  `src/components/quests/items/loot.js`, tested in `test/loot-math.test.js`:
  results with no known price are **excluded** (their share is shown) rather
  than counted as zero, and no exchange rate is ever invented between
  currencies. **A logged observation beats a typed probability**: the game
  server publishes no drop table, so every `probabilite` is a guess (in
  practice left at 0 or set to 100) while a journal is a measurement. One pure
  crossing (`croiserObservations`, key function injectable) drives BOTH random
  tables — `loot_entries` × `loot_observations`, and probabilistic
  `quest_rewards` × `quest_reward_observations` (a quest's draw journal: what
  you actually got, `reward_id` NULL = a result outside the declared list, keyed
  by normalized label). Consequences: expectation / « sell or open » / potential
  gains use the measured rate (server-side too — `REWARD_PROBA` in
  `quests/store.js`); an observed-but-undeclared result **counts** instead of
  being merely flagged; a declared line never drawn is **0 %**, a measurement
  and not a gap; « Où l'obtenir » also lists containers the item only ever came
  *out* of (`declaree: false`), so « no known source » stops naming items you
  just pulled. An « ✎ Déclaré » toggle compares the two, and `fiabilite()`
  qualifies the sample. **Logging is open to plain readers** (`can_view_quests`)
  on all three journals — gating it behind the edit flag would keep those tables
  guessed, which is the problem. Resetting a journal (`?scope=mine|all`) never
  touches the declared table.
  The Items catalogue is **sectioned by a configurable axis** (category,
  rarity, set, faction/people, source container) — pure logic in
  `items/grouping.js`, remembered in localStorage; filters remove, sections
  arrange. Extensible lists live in `server/quests/enums.js` — the two
  `categorie` columns deliberately have **no CHECK** (a SQLite CHECK can't be
  extended without rebuilding the table). See `docs/quetes.md`.
  **Recurring reset is a pure function of `period_key`** (07:00 Europe/Paris,
  `server/quests/period.js`) — no cron, no DB mutation, replayable/self-healing.
  **Cockpit MF integration is PULL**: a secret per-user `cockpit_token`
  (iCal-style) serves `GET /api/quests/cockpit/:token.json` for the user's local
  Python app to poll (opt-in `wants_quest_reminders`). The feed carries
  inputs/rewards/mapPoints per quest, a **personal** `wanted` list
  (`cockpit_items`, per-user — NOT the group `minecraft_wanted`) and a
  per-user follow filter (`cockpit_quest_follows`: no row = send everything).
  The cockpit is **admin-only** and lives ONLY in the dashboard (« 🛰️ Cockpit »
  tab, `CockpitEditor`): `/api/me/cockpit-token*`, `/api/me/quest-reminders`
  and `/api/me/cockpit/*` all require role `admin`, the token feed 404s for
  non-admin tokens, and `/admin` rejects non-admin members entirely
  (`server/routes/cockpit-me.js`, `api.cockpit.*`). The `/quetes` banner has
  no cockpit button — instead a « ⛏️ ← Retour au projet » link back to the
  origin project's Minecraft tab (`QuestsLink` passes `?projet=<slug>`,
  kept in sessionStorage).
  `GET /api/quests/quests/:id/stock` links quest item inputs to the Minecraft
  inventories of the caller's accessible workspaces (normalized-name match via
  `server/codex.js`; chest + world + coords per location) — surfaced in
  `QuestDetail` as « Où trouver dans les coffres ». Map points are raw X/Y/Z
  on a neutral editable grid (`QuestMap.jsx`); a « Carte » tab
  (`QuestWorldMap.jsx`, pan/zoom) aggregates every quest's points plus
  **standalone POIs** (`quest_map_pois` — buildings, farm zones…, add-by-clicking
  for editors), across **multiple named maps** (`quest_maps`, each with its own
  editable centre/span since a world isn't always at 0,0, and an optional real
  2D **background image** reusing the `/api/images` pipeline, calibrated to world
  coords via `img_center_x/z`+`img_span`). Points/POIs are
  scoped by `map_id` (NULL resolves to the default/first map). **Groups**
  (`quest_groups`) are a
  free organizational axis on top of factions/chains — a quest can be in several;
  their contents are replaced in bulk (`PUT /groups/:id/quests`).
  A group can also be a **rotation** (`rotation` + `rotation_occurrence` /
  `_pnj` / `_partagee`, draws in `quest_rotation_draws`, logic in
  `server/quests/releves.js`): the ten merchant deliveries are ten *possible*
  draws of which the NPC offers **one per period**, so the list must not
  announce ten things to do. Members log which one came up;
  `rotation_partagee` changes only the counting (server-wide draw → one period
  = one observation however many members report it; disagreements are surfaced,
  never averaged). Surfaced by `Rotations.jsx` (draw of the period, frequency
  table vs. a uniform draw), a card pill and a « 🎲 Proposées » filter.
  The `/quetes` entry point is a « 📜 Quêtes » link in the Minecraft tab of
  projects (`QuestsLink` in `src/components/project/Minecraft.jsx`) — NOT in
  the public-site footer. See `docs/quetes.md`.
- **Items customs Minefield** (`/items`, `docs/items.md`) est l'atelier de
  conception des scribes/admins du serveur — **distinct** de `quest_custom_items`
  (catalogue de butin des joueurs), reliés par le pont facultatif
  `mf_items.unique_item_id`. Module **global** gaté par deux flags :
  `users.can_view_items` (consultation) et `can_edit_items` (écriture, implique
  la lecture), admins outre. Tables `mf_item_tiers` (échelle **ordonnée et
  éditable** — le serveur en fait coexister deux, `standard` Commun→Artefact et
  `trefonds` Banal→Légendaire — avec un `budget` en points), `mf_item_series`
  (les 2 premiers chiffres du CMD, `code` unique), `mf_item_panoplies`,
  `mf_items` (+ `statut` : le tableur d'origine marquait « pas encore en jeu »
  par une couleur de cellule, donc invisible à toute requête), et les enfants
  `mf_item_attributes` (`mode` = `flat`|`pourcent` → Operation 0|1 ; sans lui
  « +4 » et « +4 % » seraient indiscernables) / `mf_item_enchants` (le drapeau
  incassable y voyage sous la clé réservée `unbreakable_flag`). `idx_mf_items_cmd`
  est **unique** — un CMD partagé casse silencieusement le modèle d'un des deux
  items dans le resource pack ; un doublon répond **409** en nommant l'item qui
  le détient. **La puissance n'est jamais stockée** : fonction pure
  (`server/items/power.js`, testée) recalculée à la lecture depuis
  `mf_power_weights`, un barème éditable en ligne —
  `poids(matériau) × coef(classe) + Σ attributs + Σ enchantements + forfait
  incassable`. La **rareté ne multiplie pas** la puissance (ça masquerait un
  « Commun » aussi fort qu'un artefact) : elle fournit le `budget` du palier, et
  l'indice puissance/budget est le signal d'équilibrage. Verdict `incomplet` ≠
  `sous` (fiche à documenter vs. item à rééquilibrer). Un pourcentage est ramené
  en unité plate via `reference` avant d'être pesé. La commande `/give` est
  **régénérée** (`server/items/command.js` — UUID déterministes, apostrophes
  échappées dans le SNBT) tandis que `mf_items.commande` garde la saisie
  manuelle **sans jamais l'interpréter**. `POST /api/items/power` sert l'aperçu
  vivant du formulaire — pas de second calcul côté client, sinon il divergerait
  de celui qui décide du score. Seed `server/seed-items.js` = les données réelles
  du **classeur** des scribes (pas de son export PDF : la couleur de police y
  porte le statut « pas encore en jeu », le format de cellule sépare Operation 0
  de Operation 1, et le nom des onglets porte le code de série), idempotent
  ligne par ligne sur la clé **(série, nom)** — l'onglet Nostra reprend les
  pièces de la guilde d'explorateurs sous les mêmes noms. Quand une commande
  `/give` contredit les colonnes, **la commande fait foi** et l'écart est noté
  sur la fiche. Une passe unique `resyncDepuisClasseur` (flag
  `mf_items_source_xlsx` dans `site_settings`) rattrape une base amorcée par la
  version PDF, en n'effaçant que les items intacts (`created_by IS NULL AND
  updated_by IS NULL AND updated_at = created_at`). `SEED_ITEMS=off`.
  Entrée : lien « 🧪 Items customs » de l'onglet Minecraft (rendu seulement si
  `canViewItems`).
- **Atelier « Salle des coffres »** (`/atelier-coffres`, `docs/salle-des-coffres.md`)
  is a **design** tool for a Minefield vault room *and its storage layout* — a
  schematic, not a builder and **not an inventory**: no decoration block
  anywhere, and **no quantity is ever stored**. The only container is
  Minefield's **coffre sans fond**: a 1×1×1 block of **72 slots** openable from
  anywhere, so chests have no kind, no facing, no pair and no reachability
  constraint. A chest may be *dedicated* to one or more codex items — a storage
  designation (« la redstone va ici »), never a stock. Global module gated by
  `users.can_view_vault` (admins bypass), but a plan is only visible to its
  owner and the accounts it is explicitly shared with — **no admin bypass
  there**, and an inaccessible plan answers 404.
  Tables: `vault_plans` (scalar metadata + `data` JSON document + `revision`),
  `vault_plan_shares`, `vault_plan_versions` (snapshots freeze document +
  dims + a copy of the categories used), `vault_categories` (**global**,
  seeded from the codex's 9 Minefield categories — vanilla entries have no
  `categorie`, hence an editable table). Document = `floors` (non-overlapping
  Y slices) / `zones` (rect **+ their own `yMin`/`yMax` inside the floor**, so a
  zone is a volume — « 100×5×100 » — plus categories, manual `reservedSlots`
  and the `reserved` update-buffer flag) / `chests` (`x/y/z` + `items`, codex
  ids without quantity) / `circulation` (couloir/escalier/entree). The **Mur**
  tool drags one line and raises it across every level of the zone (500 chests
  in one gesture); a zone's fiche fills its whole volume and distributes a
  category's items over its free chests — that's the « plan dans le plan », and
  the « 📒 Rangement » tab turns it into a searchable index (item → zone, floor,
  exact coordinates, CSV export). `server/vault/validate.js` renormalizes on
  every write **and read** (it doubles as the migration off the old
  single/double model) and 422s only on *structural* breakage; design defects
  (chest outside its zone or levels, overlapping zones, item filed twice,
  isolated floor…) are non-blocking warnings, otherwise a plan being edited
  would become unsaveable mid-autosave. Saving is an atomic
  CAS (`UPDATE … WHERE id = ? AND revision = ?`) → **409** with
  `{ updatedBy, updatedAt, serverRevision }`, autosave pauses and the modal
  offers Recharger / Écraser (`force: true`). Capacity is structural only
  (chests × 72 vs the zone's manual reserve), computed twice on purpose:
  `server/vault/capacity.js` for plan summaries, `src/components/vault/capacity.js`
  for per-zone/per-category figures and warnings. Front: `src/pages/Atelier.jsx`
  + `src/components/vault/*` (native 2D canvas, homemade SVG logic map, lazy
  three.js volume view) + `useVaultPlan.js` (2 s autosave, keepalive flush,
  revision handling). Entry point: the « 🗝️ Salle des coffres » link of a
  project's ⛏️ Minecraft tab (`?projet=<slug>` for the way back).
- **Lore « Nostra »** (`/lore`, `docs/lore.md`) is a **global** investigation
  module (like quests): gated by `users.can_view_lore` (single flag = read AND
  write, admins bypass), relational `lore_*` tables, API under `/api/lore`
  (`server/routes/lore.js` + `server/lore/{store,geo,enums}.js`), front in
  `src/components/lore/` + page `src/pages/Lore.jsx`. Key invariants:
  **north = decreasing Z** — all bearing math lives in `server/lore/geo.js`
  (tested), the map's origin mode consumes `GET /geo/ring` and the client does
  NO trigonometry; geography is scoped by **`monde`** (nostra/novum) ×
  `dimension`, so every map/points/shapes/ring query carries both; the map
  background is collaborative tiles (`lore_map_tiles`) on the real Minecraft
  map grid, at **two zoom levels** (`zoom` ∈ {0, 2} — 128×128 *détail* and
  512×512 *atlas*): tile (i,j) covers `[i·côté-64, i·côté-64+côté)`, and **the
  -64 offset holds at both levels**, so an atlas cell contains exactly 4×4
  detail cells and the two layers stack by plain z-order (no recalibration).
  The atlas is the arrival view (`fitTiles` frames on its union rectangle);
  the detail layer only shows below `DETAIL_MAX_SPAN` (2048 blocks wide),
  overridable by the « 🧩 128 » button. The deposit level is an explicit
  picker in the 🧩 panel (`tileZoom` in `MapTab`, merely *suggested* by the
  current zoom). Re-uploading replaces a tile **at its level only**, and tiles
  are kept keyed by their map id client-side so a
  world switch can never frame on the previous world's tiles; `lore_fts` (FTS5, first in the repo) is synced explicitly
  by the store; media are WebP-recompressed (decode failure = 415) and served
  ONLY via `/api/lore/media/file/:f` behind the gate — never statically;
  terminal hypothesis statuses (confirmed/refuted/**abandoned**) require a
  `resolution_note`, and dead pistes stay browsable (folded by default);
  comments reuse the global `comments` table (`lore_entry`/`lore_hypothesis`);
  a **PNJ is an entry** of type `pnj` with a `peuple_id` (`lore_peuples`) and
  carries N `lore_dialogues` (free-text `quest_name` label, not a FK to the
  quest module); entry menu link (Minecraft tab) renders only when
  `canViewLore`, plus a « 🔍 Lore — carte » shortcut in the admin dashboard
  (`/lore?tab=…` deep-links a tab). Seed
  `server/seed-lore.js` = real survey data, idempotent, `SEED_LORE=off`.
  The **« 🛡 Admin » tab is role-`admin` only** (the `can_view_lore` flag is NOT
  enough) — surveillance of what investigators do: per-member counts + bytes
  uploaded, a media inventory sorted by weight (spot personal-photo dumping),
  and an **append-only journal** (`lore_audit`). The journal exists because
  everything else cascades: `auditLore` (`server/lore/audit.js`) is one
  middleware mounted before all handlers that **snapshots the label and the
  cascade cost before** the handler runs, so a deletion still says what it
  destroyed and who did it. Only 2xx are logged. Adding a mutating lore route
  means adding a line to its `ROUTES` table. Lore **comments** live in the
  global `comments` table, so they bypass that middleware: `comments.js` calls
  `recordLoreComment()` on POST/DELETE (no-op for non-lore targets), flagging
  `ofSomeoneElse` when someone erases another member's message.
- **Server health** (« 🖥 Serveur » tab, role `admin` only): `GET
  /api/system/stats` (`server/routes/system.js` + pure helpers in
  `server/system/metrics.js`, `api.system.stats`). Everything is read from the
  **OS by the Node process itself** — no hosting-provider API, no agent, so it
  is portable across hosts. Disk uses `fs.statfs` with the **`df` convention**
  (`used = blocks - bfree`, available = `bavail`, percentage over
  `used + available`) — deviating from it prints numbers that disagree with the
  server's own `df`. RAM prefers `/proc/meminfo`'s **`MemAvailable`** (never
  `MemFree`, which ignores reclaimable cache), and a **cgroup limit wins over
  `os.totalmem()`** when lower (in a container `os.totalmem()` is the *host's*
  RAM). CPU % comes from the delta between two `os.cpus()` snapshots — a
  single reading means nothing. The per-item disk breakdown walks directories,
  so it is memoised **5 min** server-side (the UI's 5 s auto-refresh must not
  re-walk ~18 k files); `?rescan=1` forces it. `dirSize` never follows
  symlinks and caps at `maxFiles`, reporting `truncated` rather than a wrong
  total.
- **SEO**: `GET /sitemap.xml` is generated from the DB
  (`server/routes/sitemap.js`); per-route meta via
  `src/hooks/usePageMeta.js`. Reader prefs (font size/width/theme) live in
  `src/components/writing/ReaderSettings.jsx` (CSS vars `--reader-*`).
- **Autosave drafts**: `src/hooks/useDraft.js` (5 s debounce, localStorage)
  + `DraftBanner` in `admin/ui.jsx` — used by the chapter editor and
  FeatureModal; drafts are purged on successful save and only offered when
  newer than the server `updatedAt`.
- Components imports: prefer the existing primitives in
  `src/components/admin/ui.jsx` (Button, Field, Input, Textarea) and
  `src/components/project/shared.jsx` (Section, Modal, Tag, Avatar,
  formatDate, …).
- Mobile: there is a `useIsMobile(bp)` hook (`src/hooks/useIsMobile.js`).
  Most layouts use the breakpoint 720px (project) or 860px (home).
- Filenames on disk are UUID + sanitized extension. The original name is
  kept in the DB for `Content-Disposition` only.

## Auth

- Stateful session via **HttpOnly cookie** named `titisite_session`
  (`SameSite=Strict`, `Secure` in prod). Set in
  `server/auth.js#setSessionCookie`, cleared by
  `clearSessionCookie`. **Never store the JWT in localStorage.**
- `requireAuth` reads the cookie first, then falls back to
  `Authorization: Bearer` for non-browser callers.
- Roles: `admin` (full access) and `member` (project workspaces they're a
  member of). `requireRole(...roles)` is a middleware composable.
- Frontend: `src/auth/AuthContext.jsx` boots from cached user info, then
  verifies via `GET /auth/me`. The cookie is the source of truth — the
  `localStorage` user copy is just for UI hydration.
- iCal feed (`/api/calendar/:token.ics`) uses a **separate per-user token**
  in the URL (no cookie auth). Token rotatable via
  `POST /api/me/ical-token/rotate`.

## Security caps already in place

- `express-rate-limit` on `/api/auth/login` (10/min/IP, only counts failed
  attempts), `/api/audio/:filename` (60/min), `/api/calendar/:token.ics`
  (30/min), `/api/contact` (5/min).
- `/api/images/:f` and `/api/audio/:f` send
  `Cache-Control: immutable` (filenames are UUIDs — replacing a file always
  changes the URL).
- Graceful shutdown: SIGTERM/SIGINT → `server.close()` with a 30 s force
  exit. Analytics beacons older than 7 days are purged at boot;
  `JWT_SECRET` is mandatory (also salts the analytics visitor hash).
- Audio endpoint cross-checks the filename against the `tracks` table —
  uploaded documents/builds in `uploads/` cannot leak through it.
- Three multer uploaders (`server/uploads.js`):
  `uploadDocument` (50 MB, doc/image/text MIME),
  `uploadAudio` (100 MB, audio MIME),
  `uploadBuild` (1 GB, archives + native packages).
  Both extension and MIME must be in the allowlist; rejections return 415.
- `app.set('trust proxy', 1)` so rate limits see the real client behind a
  reverse proxy.
- CORS: `credentials: true`, `origin: false` in prod (same-origin), `true`
  in dev (Vite proxy).

## Commands

```bash
npm install
npm run dev          # backend (3001) + Vite (5173) in parallel
npm run build        # vite build → dist/
npm start            # NODE_ENV=production, single Express process
npm run build:atelier   # bundle de l'application Mon Atelier → dist-atelier/
npm run test:atelier    # parcours de bout en bout (après build + build:atelier)
```

`.env.example` lists every var. Required: `JWT_SECRET`, `ADMIN_EMAIL`,
`ADMIN_PASSWORD`, `MEMBER_EMAIL`, `MEMBER_PASSWORD`. Optional:
`ANTHROPIC_API_KEY` (+ `MINECRAFT_VISION_MODEL`) enables the Minecraft
chest-screenshot reader — without it that flow falls back to manual entry.
First boot creates the DB at `DB_PATH` (default `./data.sqlite`) and seeds:
- the two users from env (bcrypt hashed),
- public-site content from `src/data/*.js`,
- a `Projet principal` workspace with both users as members.

## When fixing things

- Run `npm run build` before claiming a UI change works — it catches syntax
  errors that the dev server papers over.
- For backend changes that touch endpoints, do a curl smoke test with
  `data.sqlite` removed first, so seeding runs fresh.
- Don't `git add -A` blindly — `data.sqlite*`, `uploads/`, `dist/`,
  `.env`, `.claude/` are all in `.gitignore` for good reasons.
- `npm install` is fine; never run `npm audit fix --force`.
- The user owns the data files in `src/data/*.js` (their CV/portfolio
  content). Don't reformat or "clean up" their copy without an explicit
  ask. They occasionally edit them by hand and we rebase on top.

## Things that have bitten us before

- **localStorage tokens**: was the original auth, removed for XSS reasons.
  If you ever see `getToken()` / `setToken()` reappear in `client.js`, that's
  a regression — auth is cookie-only now.
- **Public file leak**: `/api/audio/:filename` used to serve any file in
  `uploads/`. It now requires the filename to belong to a `tracks` row.
- **DB-prepared statements at module top level** crash if they reference
  tables created in `migrate()`. Lazy-prepare them inside the handler (see
  `trackByFilename` in `server/index.js`).
- **i18n dropped keys**: `src/data/i18n.js` is hand-edited. A missing
  `music:` (or any other) key on a language variant causes Rollup to choke
  on parse with a misleading line number. Sanity-check the structure when
  any data file commit lands.

## Where to add things

| Add… | …in |
|---|---|
| New section in admin dashboard | `src/components/admin/Dashboard.jsx` (`ADMIN_TABS` array — `group` sets the separator, the key becomes `/admin/<key>`) + new file in `editors/` |
| New machine metric on the Serveur tab | a pure helper in `server/system/metrics.js` (+ its test), then wire it in `server/routes/system.js` and render it in `editors/SystemEditor.jsx` |
| New per-workspace tab | `src/components/project/ProjectLayout.jsx` (`TABS`) + new file in `project/` + route in `src/pages/Project.jsx` |
| New scoped API resource | new file in `server/routes/` with `Router({ mergeParams: true })`, then mount under the `scoped` router in `server/index.js` |
| New public-site collection | append to `PUBLIC_COLLECTIONS` in `server/db.js`, create `src/data/<name>.js`, add seed mapping in `server/seed.js`, write the section in `src/site/sections/` (+ its id in `src/site/routes.js#PAGES` and `server/routes/settings.js#DEFAULT_PUBLIC_SECTIONS`) and its admin editor |
| New item field / referential in the items base | the column in `server/db.js#migrate` + its mapper in `server/items/store.js`, the weight in `power.js#defaultWeights` if it scores, then the route in `server/routes/items.js`, the `api.items.*` helper, and the form field in `src/components/items/ItemForm.jsx` — see `docs/items.md` |
| New public setting | use the existing `site_settings` k/v table — see `server/routes/settings.js` |
| New writing-space field/resource | add the column/table in `server/db.js#migrate`, the mapper + route in `server/routes/writing.js` (public) / `writing-admin.js` (admin), an `api.*` helper in `src/api/client.js`, then the editor in `src/components/admin/editors/writing/` and reader UI in `src/components/writing/` |
| New 3D-map biome/building | `src/components/writing/map/presets.js` (+ the mesh in `buildings.jsx` for a building), then the matching allowlist in `server/routes/writing-admin.js` — see `docs/carte-3d.md` |
| New tool/field in the vault workshop | the field in `server/vault/validate.js#normalizeDoc` (it strips anything it doesn't know), then the tool in `src/components/vault/Toolbar.jsx` + its gesture in `PlanCanvas.jsx` + its fiche in `Inspector.jsx` — see `docs/salle-des-coffres.md` |
| New native capability of the Mon Atelier app | the adapter in `src/mobile/platform/` (with its browser fallback), the Kotlin plugin in the AndroidApp repo (`apps/mon-atelier`), and the contracts table in `docs/atelier-mobile.md` |
| New element kind / relation / consistency rule in the author space | `server/author/enums.js` (+ `schema.js`, `consistency.js#RULES`) and the display mirror `src/components/author/kinds.js` — see `docs/atelier-auteur.md` |
| New field / rule in Mes V.I.E. | the server normalizer (`server/vie/offers.js#normalizeOffer`, `generation.js#validateGeneration`, `settings.js`) — it drops what it doesn't know — then `docs/vie-api.yaml`, the fixture in `test/fixtures/vie/`, and the display in `src/components/vie/` ; a new push field also changes `contracts/titisite-vie--mon-focus.md` in AndroidApp — see `docs/vie.md` |
| New lore entry type / status / tab | `server/lore/enums.js` + visual meta in `src/components/lore/theme.js`; tabs via `TABS` in `src/pages/Lore.jsx` — see `docs/lore.md` |
