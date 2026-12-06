import { db } from '../db.js';
import { emitEvent } from './events.js';
import { pendingRows } from './offers.js';
import { addDays, getSettings, localDateIn, zonedTime } from './settings.js';
import { LIST_TO_APPLY } from './urls.js';

// Rappel du soir : UN message groupé par propriétaire et par date LOCALE.
//
// - Heure et fuseau viennent des réglages (20:00 Europe/Paris au départ).
// - Fenêtre d'envoi de 2 h après l'heure prévue : un serveur redémarré à
//   20:40 envoie encore le rappel de 20:00 ; à 22:30, il ne l'envoie plus
//   (on note « manqué » pour les diagnostics, sans rattrapage tardif).
// - La clé primaire (owner_id, local_date) rend l'occurrence unique : ni un
//   redémarrage, ni deux passes concurrentes, ni un changement d'heure dans la
//   journée ne produisent un second rappel.
// - Le passage à l'heure d'été/d'hiver est traité par `zonedTime` (heure
//   inexistante → heure suivante ; heure doublée → une seule occurrence).
// - Le nombre est recompté juste avant l'envoi (notify.js) : s'il tombe à
//   zéro, rien ne part.

export const REMINDER_WINDOW_SEC = 2 * 3600;

function owners() {
  return db.prepare(`SELECT id FROM users WHERE can_vie = 1 AND role = 'admin'`).all();
}

// Occurrence (date locale, instant prévu) qui couvre `now` : celle du jour ou,
// si la fenêtre déborde minuit, celle de la veille.
export function dueOccurrence(settings, nowMs = Date.now()) {
  const now = Math.floor(nowMs / 1000);
  const today = localDateIn(settings.reminder_tz, nowMs);
  for (const d of [addDays(today, -1), today]) {
    const at = zonedTime(d, settings.reminder_time, settings.reminder_tz);
    if (now >= at && now < at + REMINDER_WINDOW_SEC) return { localDate: d, at };
  }
  const at = zonedTime(today, settings.reminder_time, settings.reminder_tz);
  return now >= at + REMINDER_WINDOW_SEC ? { localDate: today, at, missed: true } : null;
}

export function nextReminderAt(settings, nowMs = Date.now()) {
  const now = Math.floor(nowMs / 1000);
  const today = localDateIn(settings.reminder_tz, nowMs);
  const at = zonedTime(today, settings.reminder_time, settings.reminder_tz);
  return at > now ? at : zonedTime(addDays(today, 1), settings.reminder_time, settings.reminder_tz);
}

export function reminderTick(nowMs = Date.now()) {
  const results = [];
  for (const { id: ownerId } of owners()) {
    const settings = getSettings(ownerId);
    if (!settings.reminder_enabled) continue;
    const occ = dueOccurrence(settings, nowMs);
    if (!occ) continue;
    const exists = db.prepare(`SELECT status FROM vie_reminders WHERE owner_id = ? AND local_date = ?`).get(ownerId, occ.localDate);
    if (exists) continue;
    if (occ.missed) {
      db.prepare(`INSERT OR IGNORE INTO vie_reminders (owner_id, local_date, scheduled_at, status) VALUES (?, ?, ?, 'missed')`).run(ownerId, occ.localDate, occ.at);
      results.push({ ownerId, localDate: occ.localDate, status: 'missed' });
      continue;
    }
    const count = pendingRows(ownerId, occ.localDate).length;
    const status = db.transaction(() => {
      const ins = db.prepare(`INSERT OR IGNORE INTO vie_reminders (owner_id, local_date, scheduled_at, status, offer_count) VALUES (?, ?, ?, ?, ?)`)
        .run(ownerId, occ.localDate, occ.at, count ? 'queued' : 'none', count);
      if (!ins.changes) return null;
      if (!count) return 'none';
      const dedupKey = `evening_reminder:${ownerId}:${occ.localDate}`;
      emitEvent({ ownerId, type: 'evening_reminder', path: LIST_TO_APPLY, dedupKey, notBefore: Math.floor(nowMs / 1000), expiresAt: occ.at + REMINDER_WINDOW_SEC, localDate: occ.localDate });
      const ev = db.prepare(`SELECT id FROM vie_events WHERE dedup_key = ?`).get(dedupKey);
      db.prepare(`UPDATE vie_reminders SET event_id = ? WHERE owner_id = ? AND local_date = ?`).run(ev.id, ownerId, occ.localDate);
      return 'queued';
    })();
    if (status) results.push({ ownerId, localDate: occ.localDate, status, count });
  }
  return results;
}

export function reminderState(ownerId, nowMs = Date.now()) {
  const settings = getSettings(ownerId);
  const today = localDateIn(settings.reminder_tz, nowMs);
  const rows = db.prepare(`SELECT local_date, scheduled_at, status, offer_count FROM vie_reminders WHERE owner_id = ? ORDER BY local_date DESC LIMIT 7`).all(ownerId);
  return {
    enabled: settings.reminder_enabled, time: settings.reminder_time, tz: settings.reminder_tz,
    next_at: settings.reminder_enabled ? nextReminderAt(settings, nowMs) : null,
    today: rows.find((r) => r.local_date === today) || null, history: rows,
  };
}

let timer = null;
export function startReminders({ intervalMs = 60_000 } = {}) {
  if (timer) return;
  const tick = () => { try { reminderTick(); } catch (e) { console.error('[vie] rappel :', e?.message); } };
  timer = setInterval(tick, intervalMs);
  timer.unref();
  tick();
}
export function stopReminders() {
  if (timer) clearInterval(timer);
  timer = null;
}
