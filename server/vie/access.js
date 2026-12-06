import crypto from 'node:crypto';
import { db } from '../db.js';

// Mes V.I.E. — contrôle d'accès. Tout est côté serveur ; l'interface ne fait
// que refléter `canVie`.
//
// 1. PROPRIÉTAIRE : rôle `admin` ET `users.can_vie`, sans outrepassement admin
//    (un second administrateur n'entre pas). Le drapeau n'est accepté par
//    aucune route d'édition des comptes : il est recalculé à chaque démarrage
//    depuis la configuration (VIE_OWNER_EMAIL, sinon AUTHOR_OWNER_EMAIL, sinon
//    ADMIN_EMAIL). Écritures : en-tête anti-CSRF `X-Vie-Request: 1` en plus du
//    cookie SameSite=Strict (même patron que X-Author-Request).
// 2. ACCÈS DE SERVICE (`vie_credentials`) : `runner` (automatisation Claude)
//    et `converter` (Mac + Pages). Jeton porteur dédié, préfixé, haché en base,
//    révocable, lié au compte propriétaire. Jamais la session, jamais le
//    secret JWT : un jeton V.I.E. présenté à `requireAuth` est refusé (ce n'est
//    pas un JWT), et un cookie présenté à une route de service est ignoré.
// 3. APPAREIL (`vie_devices`) : accès délégué du téléphone associé, limité au
//    résumé, au flux, aux événements et à sa propre cible push.
//
// Un accès de service ou un appareil dont le propriétaire n'est plus le
// propriétaire désigné (configuration changée) cesse d'être accepté.

export const TOKEN_PREFIX = { runner: 'vie_run_', converter: 'vie_cvt_', device: 'vie_dev_' };
export const CREDENTIAL_KINDS = ['runner', 'converter'];

export function newSecret(prefix) {
  return `${prefix}${crypto.randomBytes(32).toString('base64url')}`;
}

export function hashSecret(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest('hex');
}

export function syncVieOwner(env = process.env) {
  const email = String(env.VIE_OWNER_EMAIL || env.AUTHOR_OWNER_EMAIL || env.ADMIN_EMAIL || '').toLowerCase().trim();
  db.transaction(() => {
    db.prepare(`UPDATE users SET can_vie = 0 WHERE can_vie <> 0 AND (email <> ? OR role <> 'admin')`).run(email);
    if (email) db.prepare(`UPDATE users SET can_vie = 1 WHERE email = ? AND role = 'admin'`).run(email);
  })();
  const owner = email ? db.prepare(`SELECT id, email FROM users WHERE email = ? AND role = 'admin'`).get(email) : null;
  return { owner: owner?.email ?? null };
}

export function isVieOwner(user) {
  return !!user && user.role === 'admin' && user.can_vie === 1;
}

export function vieFlags(user) {
  return { canVie: isVieOwner(user) };
}

export function requireVieOwner(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'not_authenticated' });
  if (!isVieOwner(req.user)) return res.status(403).json({ error: 'forbidden' });
  req.vieOwnerId = req.user.id;
  return next();
}

export function requireVieHeader(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  if (req.get('X-Vie-Request') !== '1') return res.status(403).json({ error: 'csrf_header_missing' });
  return next();
}

// Pas de cache partagé, pas d'indexation, sur TOUT le module (API comprise).
export function privateHeaders(_req, res, next) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return next();
}

function bearer(req) {
  const h = req.get('Authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

const OWNER_JOIN = `JOIN users u ON u.id = c.owner_id AND u.role = 'admin' AND u.can_vie = 1`;

// Accès de service : `kind` = 'runner' | 'converter'.
export function requireCredential(kind) {
  const prefix = TOKEN_PREFIX[kind];
  return (req, res, next) => {
    const token = bearer(req);
    if (!token || !token.startsWith(prefix) || token.length > 200) {
      return res.status(401).json({ error: 'invalid_credential' });
    }
    const row = db.prepare(`
      SELECT c.* FROM vie_credentials c ${OWNER_JOIN}
      WHERE c.token_hash = ? AND c.kind = ? AND c.revoked_at IS NULL
    `).get(hashSecret(token), kind);
    if (!row) return res.status(401).json({ error: 'invalid_credential' });
    const now = Math.floor(Date.now() / 1000);
    if (!row.last_used_at || now - row.last_used_at > 60) {
      db.prepare(`UPDATE vie_credentials SET last_used_at = ? WHERE id = ?`).run(now, row.id);
    }
    req.credential = row;
    req.vieOwnerId = row.owner_id;
    return next();
  };
}

export function requireDevice(req, res, next) {
  const token = bearer(req);
  if (!token || !token.startsWith(TOKEN_PREFIX.device) || token.length > 200) {
    return res.status(401).json({ error: 'invalid_device' });
  }
  const row = db.prepare(`
    SELECT c.* FROM vie_devices c ${OWNER_JOIN}
    WHERE c.token_hash = ? AND c.revoked_at IS NULL
  `).get(hashSecret(token));
  if (!row) return res.status(401).json({ error: 'invalid_device' });
  const now = Math.floor(Date.now() / 1000);
  if (!row.last_seen_at || now - row.last_seen_at > 60) {
    db.prepare(`UPDATE vie_devices SET last_seen_at = ? WHERE id = ?`).run(now, row.id);
  }
  req.device = row;
  req.vieOwnerId = row.owner_id;
  return next();
}

// ── Gestion des accès (session du propriétaire seulement) ───────────────────

export function createCredential(ownerId, kind, name) {
  if (!CREDENTIAL_KINDS.includes(kind)) throw Object.assign(new Error('invalid_kind'), { status: 422 });
  const token = newSecret(TOKEN_PREFIX[kind]);
  const info = db.prepare(`INSERT INTO vie_credentials (owner_id, kind, name, token_hash) VALUES (?, ?, ?, ?)`)
    .run(ownerId, kind, String(name || '').slice(0, 80), hashSecret(token));
  return { id: Number(info.lastInsertRowid), kind, token };
}

export function listCredentials(ownerId) {
  return db.prepare(`
    SELECT id, kind, name, created_at, last_used_at, revoked_at FROM vie_credentials
    WHERE owner_id = ? ORDER BY revoked_at IS NOT NULL, created_at DESC
  `).all(ownerId);
}

export function revokeCredential(ownerId, id) {
  return db.prepare(`UPDATE vie_credentials SET revoked_at = strftime('%s','now') WHERE id = ? AND owner_id = ? AND revoked_at IS NULL`)
    .run(id, ownerId).changes > 0;
}

export function hasActiveCredential(ownerId, kind) {
  return !!db.prepare(`SELECT 1 FROM vie_credentials WHERE owner_id = ? AND kind = ? AND revoked_at IS NULL LIMIT 1`).get(ownerId, kind);
}

// ── Association d'un appareil ───────────────────────────────────────────────
// Code court généré depuis la session web du propriétaire (10 min, usage
// unique), saisi dans Mon Focus, échangé contre un jeton d'appareil révocable.

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O/1/I
export const PAIRING_TTL = 10 * 60;

export function normalizeCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
}

export function createPairingCode(ownerId, now = Math.floor(Date.now() / 1000)) {
  let code = '';
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i += 1) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  db.prepare(`DELETE FROM vie_pairing_codes WHERE expires_at < ?`).run(now - 3600);
  db.prepare(`INSERT INTO vie_pairing_codes (code_hash, owner_id, expires_at) VALUES (?, ?, ?)`)
    .run(hashSecret(code), ownerId, now + PAIRING_TTL);
  return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expires_at: now + PAIRING_TTL };
}

export function redeemPairingCode(rawCode, { name, platform, appVersion }, now = Math.floor(Date.now() / 1000)) {
  const code = normalizeCode(rawCode);
  if (code.length !== 8) return null;
  return db.transaction(() => {
    const row = db.prepare(`
      SELECT p.* FROM vie_pairing_codes p JOIN users u ON u.id = p.owner_id AND u.role = 'admin' AND u.can_vie = 1
      WHERE p.code_hash = ? AND p.used_at IS NULL AND p.expires_at >= ?
    `).get(hashSecret(code), now);
    if (!row) return null;
    const token = newSecret(TOKEN_PREFIX.device);
    const info = db.prepare(`
      INSERT INTO vie_devices (owner_id, name, platform, token_hash, app_version) VALUES (?, ?, ?, ?, ?)
    `).run(row.owner_id, String(name || 'Téléphone').slice(0, 60), platform === 'android' ? 'android' : 'other',
      hashSecret(token), String(appVersion || '').slice(0, 30));
    const deviceId = Number(info.lastInsertRowid);
    db.prepare(`UPDATE vie_pairing_codes SET used_at = ?, device_id = ? WHERE code_hash = ?`).run(now, deviceId, row.code_hash);
    return { token, device_id: deviceId };
  })();
}

export function listDevices(ownerId) {
  return db.prepare(`
    SELECT id, name, platform, push_provider, push_state, push_updated_at, app_version, created_at, last_seen_at, revoked_at
    FROM vie_devices WHERE owner_id = ? ORDER BY revoked_at IS NOT NULL, created_at DESC
  `).all(ownerId);
}

export function revokeDevice(ownerId, id) {
  return db.prepare(`
    UPDATE vie_devices SET revoked_at = strftime('%s','now'), push_token = NULL, push_state = 'revoked'
    WHERE id = ? AND owner_id = ? AND revoked_at IS NULL
  `).run(id, ownerId).changes > 0;
}
