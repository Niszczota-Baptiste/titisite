import crypto from 'node:crypto';
import fs from 'node:fs';
import { pipeline } from 'node:stream';
import path from 'node:path';
import multer from 'multer';

export const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads');
// eslint-disable-next-line security/detect-non-literal-fs-filename -- UPLOADS_DIR comes from env/default, not user input
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// ── Per-route caps ──────────────────────────────────────────────────────────
// Documents / audio are bounded; builds keep the historical 1 GB cap because
// game packages legitimately need it (overridable via env).
export const DOC_MAX_BYTES   = Number(process.env.DOC_MAX_BYTES   || 50 * 1024 * 1024);
export const AUDIO_MAX_BYTES = Number(process.env.AUDIO_MAX_BYTES || 100 * 1024 * 1024);
export const BUILD_MAX_BYTES = Number(process.env.BUILD_MAX_BYTES || 1024 * 1024 * 1024);
// Kept for backwards compatibility with the earlier README env name
export const MAX_UPLOAD_BYTES = BUILD_MAX_BYTES;

// ── MIME + extension allowlists ─────────────────────────────────────────────
// Both must match — MIME alone is browser-supplied and trivially spoofable.
export const ALLOWED_DOCUMENT = {
  mime: new Set([
    'application/pdf',
    'application/zip', 'application/x-zip-compressed',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg', 'image/png', 'image/gif', 'image/webp',
    'text/plain', 'text/markdown', 'text/csv',
    'application/json',
  ]),
  ext: new Set([
    '.pdf', '.zip',
    '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.jpg', '.jpeg', '.png', '.gif', '.webp',
    '.txt', '.md', '.csv', '.json',
  ]),
};

export const ALLOWED_AUDIO = {
  mime: new Set([
    'audio/mpeg', 'audio/mp3',
    'audio/ogg', 'audio/vorbis',
    'audio/wav', 'audio/x-wav', 'audio/wave',
    'audio/flac', 'audio/x-flac',
    'audio/mp4', 'audio/aac', 'audio/x-m4a',
  ]),
  ext: new Set(['.mp3', '.ogg', '.wav', '.flac', '.m4a', '.aac']),
};

// Builds: archives + native packages. Scripts/HTML/PHP are explicitly *not*
// allowed even though they could be uploaded as text/plain — extension
// allowlist blocks them.
export const ALLOWED_BUILD = {
  mime: new Set([
    'application/zip', 'application/x-zip-compressed',
    'application/x-7z-compressed',
    'application/x-tar', 'application/gzip', 'application/x-gzip',
    'application/x-rar-compressed', 'application/vnd.rar',
    'application/vnd.android.package-archive', // .apk
    'application/x-msdownload',                 // .exe
    'application/x-apple-diskimage',            // .dmg
    'application/x-iso9660-image',              // .iso
    'application/octet-stream',                 // many native binaries
  ]),
  ext: new Set([
    '.zip', '.7z', '.tar', '.tar.gz', '.tgz', '.gz', '.rar',
    '.apk', '.exe', '.dmg', '.iso', '.bin', '.pak', '.app',
    '.love', // LÖVE2D
  ]),
};

// ── Filename / path safety ──────────────────────────────────────────────────
// Persist the file under a UUID + sanitized extension; the original name is
// kept in the DB only for the Content-Disposition on download.
function sanitizedExt(originalName) {
  // Jusqu'à 10 caractères pour couvrir « .litematic » / « .schematic ».
  const ext = (path.extname(originalName || '').toLowerCase().match(/^\.[a-z0-9]{1,10}$/) || [''])[0];
  return ext;
}

function makeStorage() {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      cb(null, `${crypto.randomUUID()}${sanitizedExt(file.originalname)}`);
    },
  });
}

function makeFilter(allowed) {
  return (_req, file, cb) => {
    const ext = sanitizedExt(file.originalname);
    if (!allowed.ext.has(ext)) {
      const err = new Error('extension_not_allowed');
      err.code = 'EXTENSION_NOT_ALLOWED';
      err.allowed = [...allowed.ext];
      return cb(err);
    }
    if (!allowed.mime.has(file.mimetype)) {
      const err = new Error('mime_not_allowed');
      err.code = 'MIME_NOT_ALLOWED';
      err.allowed = [...allowed.mime];
      return cb(err);
    }
    cb(null, true);
  };
}

function makeUploader(allowed, maxBytes) {
  return multer({
    storage: makeStorage(),
    fileFilter: makeFilter(allowed),
    limits: { fileSize: maxBytes, files: 1, fields: 16 },
  });
}

export const uploadDocument = makeUploader(ALLOWED_DOCUMENT, DOC_MAX_BYTES);
export const uploadAudio    = makeUploader(ALLOWED_AUDIO,    AUDIO_MAX_BYTES);
export const uploadBuild    = makeUploader(ALLOWED_BUILD,    BUILD_MAX_BYTES);

// Mondes Minecraft à importer : un ZIP du dossier region/ ou un .mca isolé.
// Gros fichiers ; le .mca n'a pas de MIME dédié → octet-stream toléré,
// l'extension fait foi.
export const ALLOWED_WORLD = {
  mime: new Set([
    'application/zip', 'application/x-zip-compressed', 'application/octet-stream',
  ]),
  ext: new Set(['.zip', '.mca']),
};
export const WORLD_MAX_BYTES = Number(process.env.WORLD_MAX_BYTES || 512 * 1024 * 1024);
export const uploadWorld = makeUploader(ALLOWED_WORLD, WORLD_MAX_BYTES);

export const ALLOWED_IMAGE = {
  mime: new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']),
  ext:  new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']),
};
// Large cap on purpose : les panoramas iPhone font 20-60 Mo. L'image est
// recompressée côté serveur (sharp → WebP) juste après l'upload, donc le
// fichier servi au public reste léger quelle que soit la taille d'entrée.
export const IMAGE_MAX_BYTES = Number(process.env.IMAGE_MAX_BYTES || 40 * 1024 * 1024); // 40 MB
export const uploadImage = makeUploader(ALLOWED_IMAGE, IMAGE_MAX_BYTES);

// In-memory uploader for transient images that are processed and discarded
// (jamais persistées sur disque) — utilisé par le scan de screenshot Minecraft :
// l'image part vers l'API vision puis est jetée.
function makeMemoryUploader(allowed, maxBytes) {
  return multer({
    storage: multer.memoryStorage(),
    fileFilter: makeFilter(allowed),
    limits: { fileSize: maxBytes, files: 1, fields: 16 },
  });
}
export const SCREENSHOT_MAX_BYTES = Number(process.env.SCREENSHOT_MAX_BYTES || 15 * 1024 * 1024); // 15 MB
export const uploadScreenshotMemory = makeMemoryUploader(ALLOWED_IMAGE, SCREENSHOT_MAX_BYTES);

// Images du module Lore : allowlist plus stricte que ALLOWED_IMAGE (pas de
// GIF — les pièces d'enquête sont des captures, et le pipeline lore recompresse
// TOUT en WebP sans exception : un fichier que sharp ne décode pas est rejeté).
export const ALLOWED_LORE_IMAGE = {
  mime: new Set(['image/jpeg', 'image/png', 'image/webp']),
  ext:  new Set(['.jpg', '.jpeg', '.png', '.webp']),
};
export const LORE_IMAGE_MAX_BYTES = Number(process.env.LORE_IMAGE_MAX_BYTES || 10 * 1024 * 1024); // 10 MB
export const uploadLoreImage = makeUploader(ALLOWED_LORE_IMAGE, LORE_IMAGE_MAX_BYTES);

// Images de l'atelier d'auteur (références visuelles, cartes, tableau blanc) :
// même allowlist que le Lore et même réencodage WebP systématique côté route ;
// fichiers servis uniquement par /api/author/media/:f, derrière la garde.
export const AUTHOR_IMAGE_MAX_BYTES = Number(process.env.AUTHOR_IMAGE_MAX_BYTES || 15 * 1024 * 1024); // 15 MB
export const uploadAuthorImage = makeUploader(ALLOWED_LORE_IMAGE, AUTHOR_IMAGE_MAX_BYTES);

// Prises audio PRIVÉES de l'atelier d'auteur (idées musicales) : conservées
// telles quelles — jamais réencodées, c'est l'original —, vérifiées par leurs
// premiers octets côté route (server/author/audio.js#sniffAudio) et servies
// uniquement par /api/author/media/:f derrière la garde. Rien à voir avec
// uploadAudio (pistes PUBLIQUES du portfolio). Plafond large : une prise d'une
// heure en AAC pèse 30 à 60 Mo, deux heures en qualité haute jusqu'à 200 Mo.
export const ALLOWED_AUTHOR_AUDIO = {
  mime: new Set([
    'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/aacp', 'audio/x-aac',
    'audio/mpeg', 'audio/mp3',
    'audio/ogg', 'audio/opus', 'audio/vorbis',
    'audio/wav', 'audio/x-wav', 'audio/wave',
    'audio/flac', 'audio/x-flac',
    'audio/webm',
    // Android et certains navigateurs n'annoncent pas toujours un type audio
    // pour ces conteneurs ; l'extension ET les premiers octets font alors foi.
    'video/mp4', 'video/webm', 'application/ogg', 'application/octet-stream',
  ]),
  ext: new Set(['.m4a', '.mp4', '.aac', '.mp3', '.ogg', '.opus', '.wav', '.flac', '.webm']),
};
export const AUTHOR_AUDIO_MAX_BYTES = Number(process.env.AUTHOR_AUDIO_MAX_BYTES || 250 * 1024 * 1024); // 250 MB
export const uploadAuthorAudio = makeUploader(ALLOWED_AUTHOR_AUDIO, AUTHOR_AUDIO_MAX_BYTES);

// Schematics WorldEdit à importer (.schem Sponge / .litematic Litematica) :
// NBT gzip sans MIME dédié → octet-stream toléré, l'extension fait foi. Lu en
// mémoire, parsé vers le presse-papier, jamais persisté tel quel.
export const ALLOWED_SCHEMATIC = {
  mime: new Set(['application/octet-stream', 'application/gzip', 'application/x-gzip', '']),
  ext: new Set(['.schem', '.schematic', '.litematic']),
};
export const SCHEMATIC_MAX_BYTES = Number(process.env.WORLDEDIT_SCHEM_BYTES || 50 * 1024 * 1024); // 50 MB
export const uploadSchematicMemory = makeMemoryUploader(ALLOWED_SCHEMATIC, SCHEMATIC_MAX_BYTES);

export function uploadPath(filename) {
  return path.join(UPLOADS_DIR, filename);
}

export function safeUnlink(filename) {
  if (!filename) return;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- filename is a UUID from DB, not user-controlled path
  fs.unlink(uploadPath(filename), () => {});
}

// Envoie un fichier en flux. `createReadStream(p).pipe(res)` sans écouteur
// d'erreur arrêtait le processus si le fichier disparaissait entre le test
// d'existence et la lecture (staging WorldEdit réécrit en parallèle) : une
// erreur de flux non écoutée est une exception non rattrapée.
export function streamFile(res, p) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- chemins contrôlés par les appelants
  pipeline(fs.createReadStream(p), res, (err) => {
    if (!err) return;
    if (!res.headersSent) {
      res.removeHeader('Content-Encoding');
      res.status(404).json({ error: 'not_found' });
    } else {
      res.destroy();
    }
  });
}
