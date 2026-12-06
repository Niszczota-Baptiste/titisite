import crypto from 'node:crypto';
import fs from 'node:fs';

// Fournisseurs d'envoi vers les appareils.
//
// - `fcm`  : Firebase Cloud Messaging, API HTTP v1. Les identifiants du compte
//   de service restent sur le SERVEUR (fichier hors dépôt désigné par
//   VIE_FCM_SERVICE_ACCOUNT_FILE) ; l'application n'embarque que la
//   configuration publique de son projet Firebase.
// - `file` : écrit chaque message dans un fichier JSONL (tests, développement).
// - aucun  : rien n'est poussé ; l'appareil récupère les événements par son
//   relevé périodique (`GET /api/vie/mobile/feed`).
//
// Le message ne porte QUE des données minimales (identifiant d'événement,
// type, chemin relatif, dates) : ni titre d'offre, ni CV, ni jeton, ni URL de
// document. Le texte affiché est demandé ensuite par l'appareil, authentifié.

const GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

export class PushError extends Error {
  constructor(code, { transient = false, invalidTarget = false } = {}) {
    super(code);
    this.code = code;
    this.transient = transient;
    this.invalidTarget = invalidTarget;
  }
}

function loadServiceAccount(file) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- chemin fixé par la configuration du serveur
  const sa = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (sa.type !== 'service_account' || typeof sa.client_email !== 'string' || typeof sa.private_key !== 'string') {
    throw new Error('vie_fcm_service_account_invalid');
  }
  if (typeof sa.project_id !== 'string' || !/^[a-z0-9-]{4,40}$/.test(sa.project_id)) throw new Error('vie_fcm_project_invalid');
  // Le jeton OAuth n'est demandé qu'à Google : un fichier qui désignerait une
  // autre adresse est refusé (pas de requête vers une destination arbitraire).
  if (sa.token_uri && sa.token_uri !== GOOGLE_TOKEN_URI) throw new Error('vie_fcm_token_uri_invalid');
  return sa;
}

function fcmProvider(file) {
  const sa = loadServiceAccount(file);
  let cached = null;

  async function accessToken() {
    const now = Math.floor(Date.now() / 1000);
    if (cached && cached.exp - 120 > now) return cached.token;
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claims = Buffer.from(JSON.stringify({ iss: sa.client_email, scope: FCM_SCOPE, aud: GOOGLE_TOKEN_URI, iat: now, exp: now + 3600 })).toString('base64url');
    const signature = crypto.createSign('RSA-SHA256').update(`${header}.${claims}`).sign(sa.private_key).toString('base64url');
    const res = await fetch(GOOGLE_TOKEN_URI, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${signature}` }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!res) throw new PushError('oauth_unreachable', { transient: true });
    if (!res.ok) throw new PushError(`oauth_${res.status}`, { transient: res.status >= 500 });
    const body = await res.json();
    cached = { token: body.access_token, exp: now + (Number(body.expires_in) || 3600) };
    return cached.token;
  }

  return {
    name: 'fcm',
    configured: true,
    async send({ target, data, highPriority, ttlSec, collapseKey }) {
      const token = await accessToken();
      const message = {
        token: target,
        data,
        android: { priority: highPriority ? 'HIGH' : 'NORMAL', ttl: `${Math.max(0, ttlSec)}s`, ...(collapseKey ? { collapse_key: collapseKey } : {}) },
      };
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      if (!res) throw new PushError('fcm_unreachable', { transient: true });
      if (res.ok) return { providerId: String((await res.json()).name || '').slice(-60) };
      let code = '';
      try {
        const err = (await res.json()).error || {};
        code = (err.details || []).map((d) => d.errorCode).find(Boolean) || err.status || '';
      } catch { /* corps illisible */ }
      if (res.status === 401) cached = null;
      if (code === 'UNREGISTERED' || res.status === 404 || (res.status === 400 && code === 'INVALID_ARGUMENT')) {
        throw new PushError(`fcm_${code || res.status}`, { invalidTarget: true });
      }
      throw new PushError(`fcm_${code || res.status}`, { transient: res.status === 429 || res.status >= 500 || res.status === 401 });
    },
  };
}

function fileProvider(file) {
  return {
    name: 'file',
    configured: true,
    async send({ target, data, highPriority, ttlSec, collapseKey }) {
      if (target === 'invalid-target') throw new PushError('file_unregistered', { invalidTarget: true });
      if (target === 'flaky-target') throw new PushError('file_unavailable', { transient: true });
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- chemin de test fixé par la configuration
      fs.appendFileSync(file, `${JSON.stringify({ target, data, highPriority, ttlSec, collapseKey })}\n`);
      return { providerId: `file-${data.event_id}` };
    },
  };
}

const NONE = { name: 'none', configured: false, async send() { throw new PushError('no_provider'); } };

let provider = null;

export function pushProvider(env = process.env) {
  if (provider) return provider;
  try {
    if (env.VIE_PUSH_PROVIDER === 'file' && env.VIE_PUSH_FILE) provider = fileProvider(env.VIE_PUSH_FILE);
    else if (env.VIE_FCM_SERVICE_ACCOUNT_FILE) provider = fcmProvider(env.VIE_FCM_SERVICE_ACCOUNT_FILE);
    else provider = NONE;
  } catch (e) {
    // Configuration illisible : on le dit dans les diagnostics, sans détail.
    console.error('[vie] fournisseur push non chargé :', e?.message);
    provider = { ...NONE, error: 'config_invalid' };
  }
  return provider;
}

// Type de cible accepté pour un appareil : le fournisseur configuré, ou
// « none » (relevé périodique seulement).
export function acceptsTarget(name) {
  return name === pushProvider().name && pushProvider().configured;
}
