import 'dotenv/config';
// En premier : les rejets des gestionnaires async vont à next(err) (cf. le module).
import './asyncErrors.js';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAuth, requireRole } from './auth.js';
import { assertCanonicalOriginConfigured } from './canonicalUrl.js';
import { SqliteStore } from './rateLimitStore.js';
import { COLLECTIONS, db } from './db.js';
import { startDigestScheduler } from './digest.js';
import { resolveWorkspace } from './middleware/scope.js';
import { activityRouter } from './routes/activity.js';
import { analyticsRouter, purgeOldAnalytics } from './routes/analytics.js';
import { authRouter } from './routes/auth.js';
import { authorRouter } from './routes/author.js';
import { imagesRouter } from './routes/images.js';
import { tracksRouter } from './routes/tracks.js';
import { buildsRouter } from './routes/builds.js';
import { calendarRouter } from './routes/calendar.js';
import { collectionRouter } from './routes/collection.js';
import { commentsRouter } from './routes/comments.js';
import { contactRouter } from './routes/contact.js';
import { documentsRouter } from './routes/documents.js';
import { featuresRouter } from './routes/features.js';
import { meRouter } from './routes/me.js';
import { cockpitMeRouter } from './routes/cockpit-me.js';
import { meetingsRouter } from './routes/meetings.js';
import { minecraftRouter } from './routes/minecraft.js';
import { blueprintsRouter, blueprintsPublicRouter } from './routes/blueprints.js';
import { worldeditTokenRouter } from './routes/worldedit.js';
import { minecraftAdminRouter } from './routes/minecraft-admin.js';
import { itemsRouter } from './routes/items.js';
import { loreRouter } from './routes/lore.js';
import { questsRouter } from './routes/quests.js';
import { questsAdminRouter } from './routes/quests-admin.js';
import { recipesRouter } from './routes/recipes.js';
import { craftRouter } from './routes/craft.js';
import { settingsRouter } from './routes/settings.js';
import { sitemapRouter } from './routes/sitemap.js';
import { stairsRouter } from './routes/stairs.js';
import { systemRouter } from './routes/system.js';
import { summaryRouter } from './routes/summary.js';
import { tagsRouter } from './routes/tags.js';
import { usersRouter } from './routes/users.js';
import { vaultRouter, vaultCategoriesRouter } from './routes/vault.js';
import { ecritureRouter } from './routes/writing.js';
import { writingAdminRouter } from './routes/writing-admin.js';
import { workspacesRouter } from './routes/workspaces.js';
import { seedIfEmpty } from './seed.js';
import { createPlaylistFeature } from './playlist/router.js';
import { vieRouter } from './routes/vie.js';
import { startVie, stopVie } from './vie/lifecycle.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 3001);
const IS_PROD = process.env.NODE_ENV === 'production';

// Fail fast if CANONICAL_ORIGIN is missing in prod — without it, generated
// iCal URLs would be derived from the (attacker-controlled) Host header.
assertCanonicalOriginConfigured();

const app = express();
// Trust the first reverse proxy so rate-limit + req.ip see the real client
app.set('trust proxy', 1);

// Gzip compression for all responses (API + static). Brotli is better handled
// at the reverse-proxy / CDN layer where pre-compressed files are available.
app.use(compression());

// Security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, …).
// CSP allows: same-origin everything, Google Fonts (CSS + woff), inline styles
// because the React tree relies on `style={}` props. HSTS only in prod (would
// break http://localhost in dev). crossOriginEmbedderPolicy is disabled so
// audio/image responses without CORP headers keep loading.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://js-cdn.music.apple.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      // OSM raster tiles are served from {a,b,c}.tile.openstreetmap.org for the
      // /stairs map. Loaded as <img> by Leaflet, so they need imgSrc not connectSrc.
      imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org', 'https://tile.openstreetmap.org', 'https://i.scdn.co', 'https://*.mzstatic.com'],
      mediaSrc: ["'self'", "blob:", "https://*.itunes.apple.com", "https://*.music.apple.com", "https://*.mzstatic.com"],
      connectSrc: ["'self'", 'https://*.mzstatic.com', 'https://*.music.apple.com', 'https://*.itunes.apple.com', 'https://appleid.apple.com'],
      frameSrc: ['https://authorize.music.apple.com', 'https://appleid.apple.com'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: IS_PROD ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  // Deny all framing. Matches the CSP `frameAncestors: 'none'` above so the
  // legacy header and the modern directive express the same intent (modern
  // browsers follow the CSP; the header covers older ones).
  xFrameOptions: { action: 'deny' },
  strictTransportSecurity: IS_PROD
    ? { maxAge: 15552000, includeSubDomains: true }
    : false,
}));

// Permissions-Policy: disable browser features this site doesn't need.
// Helmet v8 doesn't set this header by default, so we add it manually.
app.use((req, res, next) => {
  // geolocation=(self) — needed by the /stairs page's "Ma position" button to
  // capture coordinates via navigator.geolocation. All other features stay off.
  //
  // microphone : fermé partout, SAUF pour le document de l'atelier d'auteur
  // (/auteur…), où le propriétaire peut enregistrer une idée musicale. La
  // politique s'applique au document chargé : arriver sur /auteur par un lien
  // interne depuis une autre page garde le micro fermé jusqu'au rechargement
  // (l'interface le dit). L'application Mon Atelier, elle, enregistre en natif.
  const atelier = req.method === 'GET' && (req.path === '/auteur' || req.path.startsWith('/auteur/'));
  res.setHeader(
    'Permissions-Policy',
    `camera=(), microphone=${atelier ? '(self)' : '()'}, geolocation=(self), payment=(), usb=(), interest-cohort=()`,
  );
  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
// In dev the SPA runs on Vite's port and proxies /api through, so the only
// origin we want to accept is the Vite dev server. In prod the SPA is served
// by the same Express, so CORS stays disabled.
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
app.use(cors({
  origin: IS_PROD ? false : DEV_ORIGINS,
  credentials: true,
}));

const rlMessage = (error) => ({ error });

// Cheap global cap on /api/* to blunt scraping / opportunistic DDoS. Endpoints
// that need a tighter (login, audio) or looser policy layer their own limiter
// on top — express-rate-limit composes correctly: each request increments
// every limiter that matches.
const apiLimiter = rateLimit({
  windowMs: 60_000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: rlMessage('rate_limited'),
});
app.use('/api/', apiLimiter);

// Brute-force shield on the login endpoint. Uses a SQLite-backed store so the
// counter survives server restarts and can't be reset by bouncing the process.
const loginLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: rlMessage('too_many_attempts'),
  store: new SqliteStore(60_000),
});

// Second login shield, keyed by the *target account* instead of the IP. The
// per-IP limiter above doesn't stop a distributed attack (a botnet spreads
// guesses across many IPs against one email); this caps failed attempts per
// email regardless of source. 30 failed tries / 15 min / account. Successful
// logins don't count, and the key is prefixed so it can't collide with an IP.
const ACCOUNT_WINDOW_MS = 15 * 60_000;
const loginAccountLimiter = rateLimit({
  windowMs: ACCOUNT_WINDOW_MS,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: rlMessage('too_many_attempts'),
  store: new SqliteStore(ACCOUNT_WINDOW_MS),
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string'
      ? req.body.email.toLowerCase().trim().slice(0, 254) : '';
    return `acct:${email}`;
  },
});

// Audio streaming: 60 req / minute / IP
const audioLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: rlMessage('rate_limited'),
});

// Calendar feeds get polled by phones every few minutes; cap is generous
const calendarLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: rlMessage('rate_limited'),
});

// Analytics beacon: one POST per public page view. Capped tighter than the
// global limiter so a single client can't flood the pageviews table.
const analyticsLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: rlMessage('rate_limited'),
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// SEO: dynamic sitemap built from the DB (registered before the static SPA
// fallback so it wins over dist/). robots.txt points here.
app.use('/', sitemapRouter);

// Public audio streaming. Two layers of defense beyond the rate limiter:
//   1. Filename regex prevents path traversal / weird chars.
//   2. The filename MUST belong to a row in the `tracks` table — we never
//      serve raw files from `uploads/`, only audio that's been deliberately
//      attached to a public track. Documents and game builds (sharing the
//      same on-disk directory) stay reachable only through their respective
//      authenticated download endpoints.
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(ROOT, 'uploads');
// Lazy-prepared so it's created after migrate() has run on first boot.
let _trackByFilename;
const trackByFilename = (fn) => {
  if (!_trackByFilename) {
    _trackByFilename = db.prepare(
      `SELECT 1 FROM tracks WHERE json_extract(data, '$.filename') = ?`,
    );
  }
  return _trackByFilename.get(fn);
};
app.get('/api/audio/:filename', audioLimiter, (req, res) => {
  const { filename } = req.params;
  if (!/^[\w.-]+$/.test(filename)) return res.status(400).end();
  if (!trackByFilename(filename)) return res.status(404).end();
  // Filenames are immutable UUIDs — replacing a file always changes the URL.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(filename, { root: UPLOADS_DIR }, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// Public image serving — cross-checked against project_images table
// (same security pattern as audio: filename must be a known DB entry)
let _imageByFilename;
const imageByFilename = (fn) => {
  if (!_imageByFilename) {
    _imageByFilename = db.prepare(`SELECT 1 FROM project_images WHERE filename = ?`);
  }
  return _imageByFilename.get(fn);
};
app.get('/api/images/:filename', (req, res) => {
  const { filename } = req.params;
  if (!/^[\w.-]+$/.test(filename)) return res.status(400).end();
  if (!imageByFilename(filename)) return res.status(404).end();
  // Filenames are immutable UUIDs — replacing a file always changes the URL.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(filename, { root: UPLOADS_DIR }, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// Public ICS calendar feed (token-based, no auth header — phones subscribe to this)
app.use('/api/calendar', calendarLimiter, calendarRouter);

// Site analytics: public beacon (POST /hit) + admin-only summary (GET /summary)
app.use('/api/analytics', analyticsLimiter, analyticsRouter);

// Auth + users + tracks (tracks has its own router with audio upload support,
// so we skip the generic collection router for it below)
app.use('/api/auth/login', loginLimiter, loginAccountLimiter);
app.use('/api/auth',   authRouter);
let playlistFeature;
app.use('/api/playlist', (req, res, next) => playlistFeature.router(req, res, next));
app.use('/api/images', imagesRouter);
app.use('/api/users',  usersRouter);
app.use('/api/tracks', tracksRouter);

// Other public-site collections (admin-only writes)
for (const name of COLLECTIONS.filter((n) => n !== 'tracks')) {
  app.use(`/api/${name}`, collectionRouter(name));
}

// Writing space — public reading API (no auth) + admin CRUD (JWT, admin-only).
// Images reuse /api/images; audio reuses /api/audio. No new upload surface.
app.use('/api/ecriture', ecritureRouter);
app.use('/api/writing', writingAdminRouter);

// Contact form: public POST (honeypot + rate-limit dans le router) + admin CRUD
app.use('/api/contact', contactRouter);

// Comments (global polymorphic)
app.use('/api/comments', commentsRouter);

// Site-wide settings (public read for sections order, admin write)
app.use('/api/settings', settingsRouter);

// Stairs catalogue — gated by users.can_view_stairs (admins always allowed).
app.use('/api/stairs', stairsRouter);

// État de la machine (disque, RAM, CPU) — rôle admin only, cf. routes/system.js.
app.use('/api/system', systemRouter);

// Current-user helpers (e.g. /api/me/events for the cross-project calendar)
// Réglages perso du cockpit MF (items + quêtes suivies) : monté avant meRouter
// pour que /api/me/cockpit/* ne tombe pas dans ses handlers génériques.
app.use('/api/me/cockpit', cockpitMeRouter);
app.use('/api/me', meRouter);

// Custom Minecraft recipes (read: any auth user — used by the craft calculator;
// write: admin). Vanilla recipes live client-side in src/data/recipes_vanilla.json.
app.use('/api/recipes', recipesRouter);

// Craft Minefield : recherche/recettes/plan serveur sur le dump CONFIDENTIEL
// server/data/recipes_minefield.json (hors git, jamais servi en statique —
// uniquement ces vues ciblées, derrière requireAuth).
app.use('/api/craft', craftRouter);

// Quest tracker (« Quêtes » — Nostra / Minefield). Global module: read gated by
// can_view_quests, edit by can_edit_quests (admins bypass). The cockpit pull
// feed lives inside questsRouter under a token URL (no cookie). Read router is
// mounted before the admin one so GETs win and writes fall through.
app.use('/api/quests', questsRouter);
app.use('/api/quests', questsAdminRouter);

// Lore « Nostra » : enquête collaborative sur le lore de la map Minefield.
// Module global gaté par users.can_view_lore (admins outre) — TOUT est privé,
// GET et médias compris (servis par ce routeur, jamais en statique).
app.use('/api/lore', loreRouter);

// Base des items customs Minefield : l'atelier de conception des scribes
// (CMD, attributs, enchantements, calcul de puissance). Module global gaté par
// users.can_view_items / can_edit_items, admins outre.
app.use('/api/items', itemsRouter);

// Atelier « Salle des coffres » : plans de rangement Minefield. Module global
// comme les quêtes — un plan appartient à un compte et se partage explicitement.
// Lecture gated par users.can_view_vault (admins outre).
app.use('/api/vault-plans', vaultRouter);
app.use('/api/vault-categories', vaultCategoriesRouter);

// Atelier d'auteur (« cerveau d'auteur ») : espace d'écriture PRIVÉ du compte
// propriétaire — rôle admin + users.can_author (fixé par la config serveur,
// sans outrepassement admin), chaque projet borné à son owner_id, médias servis
// derrière la même garde. Cf. server/author/access.js et docs/atelier-auteur.md.
app.use('/api/author', authorRouter);

// Mes V.I.E. : espace privé du propriétaire (rôle admin + users.can_vie, sans
// outrepassement admin), plus trois portes de service distinctes — veille
// (jeton `runner`), convertisseur Pages (jeton `converter`), Mon Focus (jeton
// d'appareil). Cf. server/vie/access.js et docs/vie.md.
app.use('/api/vie', vieRouter);

// Cross-project Minecraft admin (all workspaces' chests/resources) + shops.
app.use('/api/minecraft-admin', minecraftAdminRouter);

// Builds importés — partage public en lecture seule par token (sans cookie).
app.use('/api/blueprints', blueprintsPublicRouter);

// WorldEdit par lien de partage scopé (view/edit) — auth par token dans l'URL.
app.use('/api/worldedit', worldeditTokenRouter);

// Workspace CRUD
app.use('/api/workspaces', workspacesRouter);

// Per-workspace scoped routes: /api/workspaces/:slug/{features,meetings,documents,builds}
const scoped = express.Router({ mergeParams: true });
scoped.use(requireAuth, requireRole('admin', 'member'), resolveWorkspace);
scoped.use('/features',  featuresRouter);
scoped.use('/meetings',  meetingsRouter);
scoped.use('/documents', documentsRouter);
scoped.use('/builds',    buildsRouter);
scoped.use('/minecraft', minecraftRouter);
scoped.use('/blueprints', blueprintsRouter);
scoped.use('/tags',      tagsRouter);
scoped.use('/summary',   summaryRouter);
scoped.use('/activity-count', activityRouter);
app.use('/api/workspaces/:slug', scoped);

if (IS_PROD) {
  const distDir = path.join(ROOT, 'dist');
  if (fs.existsSync(distDir)) {
    // Vite hashes asset filenames → safe to cache forever.
    // index.html is the SPA entry point and must always be fresh.
    app.use(express.static(distDir, {
      setHeaders(res, filePath) {
        // index.html et le service worker de l'atelier (/auteur-sw.js, régénéré
        // à chaque build) doivent toujours être revérifiés.
        if (path.basename(filePath) === 'index.html' || path.basename(filePath) === 'auteur-sw.js') {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    console.warn('[server] dist/ not found — run `npm run build` before starting in production.');
  }
}

app.use((err, _req, res, _next) => {
  // Corps illisible ou trop gros (express.json / express.raw) : c'est le
  // client qui se trompe. 400/413 sans pile d'appels dans les journaux — sinon
  // n'importe qui remplit le disque de traces en envoyant « {bad ».
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'payload_too_large' });
  if (err && (err.type === 'encoding.unsupported' || err.type === 'charset.unsupported')) {
    return res.status(415).json({ error: 'unsupported_encoding' });
  }
  if (err && err.type === 'request.aborted') return res.status(400).end();
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'file_too_large' });
  }
  // Autres refus de multer (champ inattendu, trop de fichiers…) : requête
  // mal formée, pas une panne.
  if (err && err.name === 'MulterError') return res.status(400).json({ error: 'invalid_upload', code: err.code });
  if (err && (err.code === 'MIME_NOT_ALLOWED' || err.code === 'EXTENSION_NOT_ALLOWED')) {
    return res.status(415).json({
      error: err.code === 'MIME_NOT_ALLOWED' ? 'mime_not_allowed' : 'extension_not_allowed',
      allowed: err.allowed,
    });
  }
  console.error('[server]', err);
  res.status(500).json({ error: 'internal_error' });
});

const boot = await seedIfEmpty();
// Migrations complete before the store prepares statements or starts recovery.
playlistFeature = createPlaylistFeature(db, requireAuth);
if (boot.users?.length) {
  console.log('[seed] created users:', boot.users.map((u) => `${u.email} (${u.role})`).join(', '));
}
if (boot.workspaces) {
  console.log('[seed] workspace migration:', JSON.stringify(boot.workspaces));
}

// RGPD retention: drop raw analytics beacons older than RETENTION_DAYS
// (7 days — the single source of truth is server/routes/analytics.js).
purgeOldAnalytics();

const server = app.listen(PORT, () => {
  console.log(`[server] listening on http://localhost:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
});

// Email digest scheduler — no-op if SMTP is not configured.
startDigestScheduler();
playlistFeature.start();
// Mes V.I.E. : reprise des rendus interrompus, répartiteur des notifications,
// rappel du soir.
startVie();

// Slowloris cap on header reads. 30 s is far more than any legitimate client
// needs and tight enough to drop pathological connections.
server.headersTimeout = 30 * 1000;
// Hard ceiling on a request from headers-done to body-end. Generous because
// uploadBuild allows up to 1 GB and slow uplinks exist; still finite so an
// abandoned upload can't pin a socket forever.
server.requestTimeout = 30 * 60 * 1000;

// Graceful shutdown: stop accepting connections, let in-flight requests
// finish, then exit. PM2 sends SIGINT on reload — without this, a reload
// kills mid-upload requests. The 30 s force-exit covers sockets that never
// drain (e.g. an abandoned slow upload keeping the server open).
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  void playlistFeature.stop();
  stopVie();
  console.log(`[server] ${signal} received — closing (max 30 s)…`);
  const force = setTimeout(() => {
    console.warn('[server] forced exit after 30 s.');
    process.exit(1);
  }, 30_000);
  force.unref();
  server.close(() => {
    console.log('[server] closed cleanly.');
    process.exit(0);
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
// Dernier filet : une promesse rejetée hors requête (minuterie, tâche de fond)
// est journalisée au lieu d'arrêter le site entier.
process.on('unhandledRejection', (reason) => {
  console.error('[server] promesse rejetée non gérée :', reason instanceof Error ? reason.stack : reason);
});
process.on('SIGINT', () => shutdown('SIGINT'));
