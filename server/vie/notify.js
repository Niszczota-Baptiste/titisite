import { db } from '../db.js';
import { NEW_OFFER_GROUP_SEC, emitEvent, onEventQueued } from './events.js';
import { effectiveAvailability, pendingRows } from './offers.js';
import { PushError, pushProvider } from './push.js';
import { getSettings, localDateIn } from './settings.js';
import { LIST_TO_APPLY, offerPath, safeInternalPath } from './urls.js';
import { VieError, nowSec, parseJson } from './util.js';

// Répartiteur des notifications (outbox → appareils).
//
// - Un événement n'est traité qu'après son `not_before` (fenêtre de
//   regroupement des nouvelles offres) et avant son `expires_at`.
// - Avant tout envoi, la pertinence est RECALCULÉE : une offre marquée envoyée
//   ou archivée entre-temps n'est plus annoncée, un rappel dont le nombre est
//   tombé à zéro n'est pas envoyé.
// - Une livraison par (événement, appareil) : la clé primaire empêche un double
//   envoi, même si deux passes du répartiteur se chevauchent.
// - Sans fournisseur push ou sans cible, l'événement reste publié : l'appareil
//   le récupère par son relevé périodique. On ne promet jamais de délai.

const RETRY_DELAYS = [30, 120, 600, 1800];
const VISIBLE = new Set(['new_offer', 'evening_reminder', 'test']);

// ── Pertinence (recalculée à l'envoi ET à l'affichage) ─────────────────────

function offerStillPending(ownerId, offerId, localDate) {
  const r = db.prepare(`
    SELECT o.*, t.state, t.snoozed_until FROM vie_offers o JOIN vie_tracking t ON t.offer_id = o.id
    WHERE o.id = ? AND o.owner_id = ?
  `).get(offerId, ownerId);
  // Même prédicat que pendingRows : retenue par la veille, ou marquée « Intéressante ».
  if (!r || !(r.retained || r.state === 'shortlisted') || (r.state !== 'new' && r.state !== 'shortlisted')) return null;
  const data = parseJson(r.data, {});
  const avail = effectiveAvailability(r, data, localDate);
  if (avail === 'closed' || avail === 'expired') return null;
  return { id: r.id, data };
}

export function relevance(ev, now = nowSec()) {
  const settings = getSettings(ev.owner_id);
  const localDate = localDateIn(settings.reminder_tz, now * 1000);
  if (ev.expires_at < now) return { relevant: false, reason: 'expired' };
  switch (ev.type) {
    case 'new_offer': {
      if (!settings.notify_new) return { relevant: false, reason: 'disabled' };
      const offers = parseJson(ev.offer_ids, []).map((id) => offerStillPending(ev.owner_id, id, localDate)).filter(Boolean);
      if (!offers.length) return { relevant: false, reason: 'handled' };
      return { relevant: true, count: offers.length, offers, path: offers.length === 1 ? offerPath(offers[0].id) : LIST_TO_APPLY };
    }
    case 'documents_ready': {
      const offers = parseJson(ev.offer_ids, []).map((id) => offerStillPending(ev.owner_id, id, localDate)).filter(Boolean);
      return offers.length ? { relevant: true, count: offers.length, offers, path: ev.path } : { relevant: false, reason: 'handled' };
    }
    case 'evening_reminder': {
      if (!settings.reminder_enabled) return { relevant: false, reason: 'disabled' };
      // Pas de contrôle de date : la fenêtre de 2 h peut passer minuit, et
      // `expires_at` borne déjà l'occurrence.
      const count = pendingRows(ev.owner_id, localDate).length;
      return count ? { relevant: true, count, path: LIST_TO_APPLY } : { relevant: false, reason: 'none_pending' };
    }
    default:
      return { relevant: true, count: 0, path: ev.path };
  }
}

// Texte affiché par le téléphone — demandé par l'appareil authentifié, jamais
// dans le message push. Sur l'écran verrouillé, l'appareil n'affiche que la
// version publique générique (« Mes V.I.E. »).
export function displayText(ev, rel, settings) {
  const n = rel.count || 0;
  if (ev.type === 'new_offer') {
    const one = n === 1 ? rel.offers[0].data : null;
    return {
      title: n > 1 ? `${n} nouvelles offres V.I.E.` : 'Nouvelle offre V.I.E.',
      body: settings.lockscreen_detail && one
        ? `${one.title} — ${one.company?.name || ''}`.trim()
        : (n > 1 ? 'Ouvre Mes V.I.E. pour les voir.' : 'Une offre retenue t\'attend dans Mes V.I.E.'),
    };
  }
  if (ev.type === 'evening_reminder') {
    return { title: 'Mes V.I.E.', body: n > 1 ? `${n} candidatures à envoyer` : '1 candidature à envoyer' };
  }
  if (ev.type === 'test') return { title: 'Mes V.I.E.', body: 'Notification de test : tout fonctionne.' };
  return { title: 'Mes V.I.E.', body: '' };
}

export function payloadFor(ev) {
  return {
    v: '1', event_id: ev.id, type: ev.type, path: ev.path,
    created_at: new Date(ev.created_at * 1000).toISOString(),
    expires_at: new Date(ev.expires_at * 1000).toISOString(),
  };
}

// ── Répartition ────────────────────────────────────────────────────────────

// Regroupe les nouvelles offres arrivées dans la même fenêtre en UN événement.
function mergeNewOffers(ev) {
  return db.transaction(() => {
    const others = db.prepare(`
      SELECT * FROM vie_events WHERE owner_id = ? AND type = 'new_offer' AND status = 'pending' AND id <> ? AND not_before <= ?
    `).all(ev.owner_id, ev.id, ev.not_before + NEW_OFFER_GROUP_SEC);
    if (!others.length) return ev;
    const ids = [...new Set([...parseJson(ev.offer_ids, []), ...others.flatMap((o) => parseJson(o.offer_ids, []))])];
    const path = ids.length === 1 ? offerPath(ids[0]) : LIST_TO_APPLY;
    db.prepare(`UPDATE vie_events SET offer_ids = ?, path = ? WHERE id = ?`).run(JSON.stringify(ids), path, ev.id);
    const mark = db.prepare(`UPDATE vie_events SET status = 'merged', merged_into = ? WHERE id = ? AND status = 'pending'`);
    for (const o of others) mark.run(ev.id, o.id);
    return db.prepare(`SELECT * FROM vie_events WHERE id = ?`).get(ev.id);
  })();
}

async function deliver(ev, device, now) {
  const provider = pushProvider();
  const row = db.prepare(`SELECT * FROM vie_deliveries WHERE event_id = ? AND device_id = ?`).get(ev.id, device.id);
  if (row && !['retry', 'queued'].includes(row.status)) return row.status;
  if (!row) db.prepare(`INSERT OR IGNORE INTO vie_deliveries (event_id, device_id) VALUES (?, ?)`).run(ev.id, device.id);
  const setStatus = (status, extra = {}) => db.prepare(`
    UPDATE vie_deliveries SET status = ?, provider_id = COALESCE(?, provider_id), error = ?, sent_at = COALESCE(?, sent_at),
      attempts = attempts + ?, next_attempt_at = ?, updated_at = ? WHERE event_id = ? AND device_id = ?
  `).run(status, extra.providerId ?? null, extra.error ?? null, extra.sentAt ?? null, extra.attempt ? 1 : 0, extra.next ?? null, now, ev.id, device.id);

  if (!provider.configured || device.push_provider !== provider.name || !device.push_token || device.push_state !== 'active') {
    setStatus('no_target');
    return 'no_target';
  }
  try {
    const r = await provider.send({
      target: device.push_token,
      data: payloadFor(ev),
      highPriority: VISIBLE.has(ev.type),
      ttlSec: ev.expires_at - now,
      collapseKey: ev.type === 'sync' || ev.type === 'documents_ready' ? 'vie_sync' : null,
    });
    setStatus('sent', { providerId: r.providerId, sentAt: now, attempt: true });
    return 'sent';
  } catch (e) {
    const code = e instanceof PushError ? e.code : 'push_failed';
    if (e instanceof PushError && e.invalidTarget) {
      db.prepare(`UPDATE vie_devices SET push_token = NULL, push_state = 'invalid', push_updated_at = ? WHERE id = ?`).run(now, device.id);
      setStatus('invalid_target', { error: code, attempt: true });
      return 'invalid_target';
    }
    const attempts = (row?.attempts || 0) + 1;
    if (e instanceof PushError && e.transient && attempts <= RETRY_DELAYS.length) {
      setStatus('retry', { error: code, attempt: true, next: now + RETRY_DELAYS[attempts - 1] });
      return 'retry';
    }
    setStatus('failed', { error: code, attempt: true });
    return 'failed';
  }
}

function activeDevices(ownerId) {
  return db.prepare(`SELECT * FROM vie_devices WHERE owner_id = ? AND revoked_at IS NULL`).all(ownerId);
}

function finishReminder(ev, status) {
  if (ev.type === 'evening_reminder') {
    db.prepare(`UPDATE vie_reminders SET status = ? WHERE owner_id = ? AND local_date = ? AND event_id = ?`).run(status, ev.owner_id, ev.local_date, ev.id);
  }
}

export async function processEvent(evIn, now = nowSec()) {
  let ev = db.prepare(`SELECT * FROM vie_events WHERE id = ? AND status = 'pending'`).get(evIn.id);
  if (!ev) return null;
  if (ev.type === 'new_offer') ev = mergeNewOffers(ev);
  const rel = relevance(ev, now);
  if (!rel.relevant) {
    const status = rel.reason === 'expired' ? 'expired' : (rel.reason === 'disabled' ? 'suppressed' : 'cancelled');
    db.prepare(`UPDATE vie_events SET status = ?, last_error = ? WHERE id = ? AND status = 'pending'`).run(status, rel.reason, ev.id);
    finishReminder(ev, status === 'expired' ? 'expired' : 'cancelled');
    return status;
  }
  // Publication : l'événement devient visible au relevé périodique, puis on
  // pousse vers chaque appareil qui a une cible.
  const claimed = db.prepare(`UPDATE vie_events SET status = 'sent', sent_at = ?, path = ? WHERE id = ? AND status = 'pending'`)
    .run(now, safeInternalPath(rel.path) || ev.path, ev.id).changes;
  if (!claimed) return null;
  ev = db.prepare(`SELECT * FROM vie_events WHERE id = ?`).get(ev.id);
  finishReminder(ev, 'sent');
  for (const device of activeDevices(ev.owner_id)) await deliver(ev, device, now);
  return 'sent';
}

async function retryDeliveries(now) {
  const rows = db.prepare(`
    SELECT d.event_id, d.device_id FROM vie_deliveries d JOIN vie_events e ON e.id = d.event_id
    WHERE d.status = 'retry' AND d.next_attempt_at <= ? AND e.expires_at > ? LIMIT 50
  `).all(now, now);
  for (const r of rows) {
    const ev = db.prepare(`SELECT * FROM vie_events WHERE id = ?`).get(r.event_id);
    const device = db.prepare(`SELECT * FROM vie_devices WHERE id = ? AND revoked_at IS NULL`).get(r.device_id);
    if (!device) continue;
    if (!relevance(ev, now).relevant) {
      db.prepare(`UPDATE vie_deliveries SET status = 'cancelled', updated_at = ? WHERE event_id = ? AND device_id = ?`).run(now, r.event_id, r.device_id);
      continue;
    }
    await deliver(ev, device, now);
  }
  db.prepare(`UPDATE vie_deliveries SET status = 'expired' WHERE status = 'retry' AND event_id IN (SELECT id FROM vie_events WHERE expires_at <= ?)`).run(now);
}

let busy = false;
let again = false;

export async function dispatchDue(now = nowSec()) {
  if (busy) { again = true; return; }
  busy = true;
  try {
    do {
      again = false;
      db.prepare(`UPDATE vie_events SET status = 'expired' WHERE status = 'pending' AND expires_at < ?`).run(now);
      const due = db.prepare(`SELECT * FROM vie_events WHERE status = 'pending' AND not_before <= ? ORDER BY not_before LIMIT 50`).all(now);
      for (const ev of due) await processEvent(ev, now);
      await retryDeliveries(now);
      now = nowSec();
    } while (again);
  } catch (e) {
    console.error('[vie] répartiteur :', e?.message);
  } finally {
    busy = false;
  }
}

let timer = null;
let pendingWake = null;

export function startNotifier({ intervalMs = Number(process.env.VIE_NOTIFY_INTERVAL_MS) || 10_000 } = {}) {
  if (timer) return;
  // Un événement inséré réveille le répartiteur : s'il est déjà dû (rappel,
  // signal), il part tout de suite ; sinon au tour suivant.
  onEventQueued(() => {
    if (pendingWake) return;
    pendingWake = setTimeout(() => { pendingWake = null; void dispatchDue(); }, 50);
  });
  timer = setInterval(() => { void dispatchDue(); }, intervalMs);
  timer.unref();
  void dispatchDue();
}

export function stopNotifier() {
  if (timer) clearInterval(timer);
  if (pendingWake) clearTimeout(pendingWake);
  timer = null;
  pendingWake = null;
}

// ── Côté appareil ──────────────────────────────────────────────────────────

const FEED_TYPES = ['new_offer', 'documents_ready', 'evening_reminder', 'sync', 'test'];

// Relevé périodique : événements publiés depuis `since` (secondes), non
// expirés. L'appareil déduplique par `event_id`.
export function feed(device, since) {
  const now = nowSec();
  const from = Number.isInteger(since) && since > 0 ? Math.max(since, now - 3 * 86400) : now - 86400;
  const rows = db.prepare(`
    SELECT * FROM vie_events WHERE owner_id = ? AND status = 'sent' AND sent_at >= ? AND expires_at > ?
      AND type IN (${FEED_TYPES.map(() => '?').join(',')})
      AND (type <> 'test' OR offer_ids = ?)
    ORDER BY sent_at LIMIT 50
  `).all(device.owner_id, from, now, ...FEED_TYPES, JSON.stringify([`device:${device.id}`]));
  return { server_time: now, events: rows.map(payloadFor) };
}

export function eventForDevice(device, eventId) {
  if (typeof eventId !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(eventId)) return null;
  const ev = db.prepare(`SELECT * FROM vie_events WHERE id = ? AND owner_id = ?`).get(eventId, device.owner_id);
  if (!ev || ev.status === 'merged') return null;
  if (ev.type === 'test' && ev.offer_ids !== JSON.stringify([`device:${device.id}`])) return null;
  const rel = ev.status === 'sent' ? relevance(ev) : { relevant: false, reason: ev.status };
  const settings = getSettings(ev.owner_id);
  const text = rel.relevant && VISIBLE.has(ev.type) ? displayText(ev, rel, settings) : null;
  return {
    ...payloadFor(ev), path: rel.path || ev.path, relevant: rel.relevant, reason: rel.relevant ? null : rel.reason,
    count: rel.count || 0, display: text, lockscreen_detail: settings.lockscreen_detail,
    notification_tag: ev.type === 'evening_reminder' ? `vie_reminder_${ev.local_date}` : (ev.type === 'new_offer' ? 'vie_new_offer' : `vie_${ev.type}`),
  };
}

const ACK_STATES = ['received', 'displayed', 'opened', 'dismissed', 'stale'];

export function ackEvent(device, eventId, state) {
  if (!ACK_STATES.includes(state)) throw new VieError('invalid_ack', 422, { field: 'state' });
  const ev = eventForDevice(device, eventId);
  if (!ev) throw new VieError('not_found', 404);
  const now = nowSec();
  db.prepare(`INSERT OR IGNORE INTO vie_deliveries (event_id, device_id, status) VALUES (?, ?, 'polled')`).run(eventId, device.id);
  db.prepare(`
    UPDATE vie_deliveries SET
      received_at = COALESCE(received_at, ?),
      displayed_at = CASE WHEN ? IN ('displayed','opened') THEN COALESCE(displayed_at, ?) ELSE displayed_at END,
      outcome = ?, updated_at = ?
    WHERE event_id = ? AND device_id = ?
  `).run(now, state, now, state, now, eventId, device.id);
  return { ok: true };
}

export function setPushTarget(device, { provider, token }) {
  const now = nowSec();
  if (provider === null || provider === 'none') {
    db.prepare(`UPDATE vie_devices SET push_provider = NULL, push_token = NULL, push_state = 'none', push_updated_at = ? WHERE id = ?`).run(now, device.id);
    return { push_state: 'none' };
  }
  const p = pushProvider();
  if (!p.configured || provider !== p.name) throw new VieError('push_provider_unavailable', 409, { available: p.configured ? p.name : null });
  if (typeof token !== 'string' || token.length < 8 || token.length > 4096 || !/^[\w:.-]+$/.test(token)) throw new VieError('invalid_push_token', 422, { field: 'token' });
  // Un même jeton FCM ne cible qu'un appareil : une réinstallation associée à
  // nouveau libère l'ancienne ligne.
  db.prepare(`UPDATE vie_devices SET push_token = NULL, push_state = 'replaced' WHERE push_token = ? AND id <> ?`).run(token, device.id);
  db.prepare(`UPDATE vie_devices SET push_provider = ?, push_token = ?, push_state = 'active', push_updated_at = ? WHERE id = ?`).run(provider, token, now, device.id);
  return { push_state: 'active' };
}

// Notification de test vers UN appareil (diagnostic des réglages).
export function emitTest(ownerId, deviceId) {
  const d = db.prepare(`SELECT id FROM vie_devices WHERE id = ? AND owner_id = ? AND revoked_at IS NULL`).get(deviceId, ownerId);
  if (!d) throw new VieError('not_found', 404);
  const now = nowSec();
  emitEvent({ ownerId, type: 'test', offerIds: [`device:${d.id}`], path: '/vie', dedupKey: `test:${d.id}:${now}`, notBefore: now, expiresAt: now + 3600 });
  return { ok: true };
}

export function deliveryStats(ownerId) {
  const since = nowSec() - 14 * 86400;
  const byStatus = db.prepare(`
    SELECT d.status, COUNT(*) AS n FROM vie_deliveries d JOIN vie_events e ON e.id = d.event_id
    WHERE e.owner_id = ? AND e.created_at >= ? GROUP BY d.status
  `).all(ownerId, since);
  const events = db.prepare(`SELECT type, status, COUNT(*) AS n FROM vie_events WHERE owner_id = ? AND created_at >= ? AND type <> 'sync' GROUP BY type, status`).all(ownerId, since);
  const last = db.prepare(`
    SELECT e.type, e.status, e.created_at, e.sent_at, d.status AS delivery, d.received_at, d.displayed_at, d.outcome, d.error
    FROM vie_events e LEFT JOIN vie_deliveries d ON d.event_id = e.id
    WHERE e.owner_id = ? AND e.type <> 'sync' ORDER BY e.created_at DESC LIMIT 10
  `).all(ownerId);
  const p = pushProvider();
  return { provider: p.configured ? p.name : 'none', provider_error: p.error || null, deliveries: byStatus, events, last };
}
