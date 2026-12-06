import { db } from '../db.js';
import { nowSec, uuid } from './util.js';
import { safeInternalPath } from './urls.js';

// Outbox des notifications. Un événement est inséré DANS la transaction qui
// porte le fait métier (création d'une offre, documents prêts, rappel) ; la
// clé de déduplication UNIQUE garantit qu'un même fait ne produit jamais deux
// événements (même import rejoué, repost, nouvel appel de l'automate).
// L'envoi a lieu après le commit, par le répartiteur (notify.js).

export const EVENT_TYPES = ['new_offer', 'documents_ready', 'evening_reminder', 'sync', 'test'];
// Fenêtre de regroupement des arrivées : les offres importées par une même
// passe de la veille partent en UNE notification. Réglable (0..300 s) pour
// les tests seulement.
const groupEnv = Number(process.env.VIE_NEW_OFFER_GROUP_SEC);
export const NEW_OFFER_GROUP_SEC = Number.isInteger(groupEnv) && groupEnv >= 0 && groupEnv <= 300 ? groupEnv : 20;
const TTL = { new_offer: 3 * 86400, documents_ready: 2 * 86400, sync: 600 };

let wake = () => {};
export function onEventQueued(fn) { wake = fn; }

export function emitEvent({ ownerId, type, offerIds = [], path, dedupKey, notBefore, expiresAt, localDate = null }) {
  const safe = safeInternalPath(path);
  if (!safe) throw new Error('unsafe_event_path');
  const now = nowSec();
  const info = db.prepare(`
    INSERT OR IGNORE INTO vie_events (id, owner_id, type, offer_ids, path, dedup_key, not_before, expires_at, local_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(uuid(), ownerId, type, JSON.stringify(offerIds), safe, dedupKey,
    notBefore ?? now, expiresAt ?? now + (TTL[type] || 86400), localDate); // eslint-disable-line security/detect-object-injection -- type contrôlé
  if (info.changes) setImmediate(() => wake());
  return info.changes > 0;
}

// Signal silencieux aux appareils : l'état a changé (candidature envoyée,
// archivée…) — ils rafraîchissent leur résumé et retirent une notification
// devenue fausse. Une par seconde au plus.
export function emitSync(ownerId) {
  const now = nowSec();
  emitEvent({ ownerId, type: 'sync', path: '/vie', dedupKey: `sync:${ownerId}:${now}`, notBefore: now });
}
