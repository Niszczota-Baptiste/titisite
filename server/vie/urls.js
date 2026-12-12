import net from 'node:net';

// Liens venus d'une annonce : données NON FIABLES.
//
// Une URL d'offre doit être une vraie adresse HTTP(S) d'une source externe
// identifiée. Refusés : autre protocole (javascript:, data:, file:…),
// identifiants dans l'URL, adresse IP littérale, nom local, notre propre
// domaine (aucune destination interne ne peut être injectée par une annonce),
// paramètres qui ressemblent à un lien d'authentification.
//
// Un chemin INTERNE (notification, lien de l'appareil) ne peut être qu'un
// chemin du module /vie, sans hôte, sans protocole, sans « // ».

const AUTH_PARAMS = /^(token|access_token|id_token|refresh_token|auth|authorization|session|sessionid|sid|password|passwd|pwd|otp|magic|magic_link|login_token|sso)$/i;

function ownHosts(env = process.env) {
  const hosts = new Set(['baptiste-niszczota.com', 'www.baptiste-niszczota.com']);
  try {
    if (env.CANONICAL_ORIGIN) hosts.add(new URL(env.CANONICAL_ORIGIN).hostname.toLowerCase());
  } catch { /* ignoré */ }
  return hosts;
}

// `allowOwn` : le lien vers ce site lui-même est refusé pour une annonce, mais
// légitime sur un CV (mon site personnel).
export function safeExternalUrl(raw, env = process.env, { allowOwn = false } = {}) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > 2000) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || !host.includes('.')) return null;
  if (net.isIP(host.replace(/^\[|\]$/g, ''))) return null;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (!allowOwn && ownHosts(env).has(host)) return null;
  for (const key of u.searchParams.keys()) if (AUTH_PARAMS.test(key)) return null;
  u.hash = u.hash.length > 200 ? '' : u.hash;
  return u.toString();
}

// URL normalisée pour reconnaître une même annonce : hôte en minuscules,
// sans fragment, sans paramètres de suivi, sans « / » final.
export function normalizedUrlKey(raw) {
  const safe = safeExternalUrl(raw);
  if (!safe) return null;
  const u = new URL(safe);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|source$)/i.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  return `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
}

const INTERNAL = /^\/vie(?:\/[A-Za-z0-9-]{1,64})?(?:\?filtre=(?:a-traiter|prets|interessantes|envoyees|archivees))?$/; // eslint-disable-line security/detect-unsafe-regex -- ancré, quantificateurs bornés

export function safeInternalPath(p) {
  return typeof p === 'string' && INTERNAL.test(p) ? p : null;
}

export const LIST_TO_APPLY = '/vie?filtre=a-traiter';
export const offerPath = (id) => `/vie/${id}`;
