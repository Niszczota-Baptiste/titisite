import { db } from '../db.js';
import { normalizeStyle, styleIssues } from './render/style.js';
import { VieError, cleanList, cleanStr, parseJson } from './util.js';

// Réglages V.I.E. du propriétaire + calculs de date locale (fuseau, changement
// d'heure). 20:00 Europe/Paris est une valeur INITIALE : `reminder_customized`
// dit si l'utilisateur a lui-même choisi l'heure.

export const DEFAULT_SETTINGS = Object.freeze({
  notify_new: true, reminder_enabled: true, reminder_time: '20:00', reminder_tz: 'Europe/Paris',
  reminder_customized: false, lockscreen_detail: false, import_mode: 'normal',
  preferences: { countries: ['JP', 'KR'], domains: [], availability: '', min_score: null, eligibility_note: '' },
});

// Style par défaut des CV (couleur, sections, photo, taille) : appliqué aux
// versions de la veille et proposé dans l'éditeur. Normalisé à la lecture.
const cvStyles = (raw) => ({ model_a: normalizeStyle(raw?.model_a, 'model_a'), model_b: normalizeStyle(raw?.model_b, 'model_b') });

export function validTimeZone(tz) {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

function wallParts(ms, tz) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const o = {};
  for (const p of parts) o[p.type] = p.value;
  return o;
}

export function localDateIn(tz, ms = Date.now()) {
  const p = wallParts(ms, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

function offsetMs(ms, tz) {
  const p = wallParts(ms, tz);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

// Instant (secondes) de « localDate à HH:MM » dans le fuseau. Une heure qui
// n'existe pas (passage à l'heure d'été) glisse vers l'heure suivante ; une
// heure ambiguë (passage à l'heure d'hiver) donne une seule des deux occurrences.
export function zonedTime(localDate, hhmm, tz) {
  const [y, m, d] = localDate.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const o1 = offsetMs(guess, tz);
  let t = guess - o1;
  const o2 = offsetMs(t, tz);
  if (o2 !== o1) {
    const alt = guess - o2;
    t = offsetMs(alt, tz) === o2 ? Math.min(t, alt) : Math.max(t, alt);
  }
  return Math.floor(t / 1000);
}

export function addDays(localDate, n) {
  const [y, m, d] = localDate.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

function rowOut(r) {
  if (!r) return { ...DEFAULT_SETTINGS, preferences: { ...DEFAULT_SETTINGS.preferences }, cv_style: cvStyles(null) };
  return {
    notify_new: !!r.notify_new, reminder_enabled: !!r.reminder_enabled, reminder_time: r.reminder_time, reminder_tz: r.reminder_tz,
    reminder_customized: !!r.reminder_customized, lockscreen_detail: !!r.lockscreen_detail, import_mode: r.import_mode,
    preferences: { ...DEFAULT_SETTINGS.preferences, ...parseJson(r.preferences, {}) },
    cv_style: cvStyles(parseJson(r.cv_style, {})),
  };
}

export function getSettings(ownerId) {
  return rowOut(db.prepare(`SELECT * FROM vie_settings WHERE owner_id = ?`).get(ownerId));
}

export function updateSettings(ownerId, body) {
  const cur = getSettings(ownerId);
  const next = { ...cur };
  for (const k of ['notify_new', 'reminder_enabled', 'lockscreen_detail']) {
    if (typeof body?.[k] === 'boolean') next[k] = body[k]; // eslint-disable-line security/detect-object-injection -- clés fixes
  }
  if (body?.reminder_time !== undefined) {
    if (typeof body.reminder_time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.reminder_time)) throw new VieError('invalid_time', 422, { field: 'reminder_time' });
    if (body.reminder_time !== cur.reminder_time) next.reminder_customized = true;
    next.reminder_time = body.reminder_time;
  }
  if (body?.reminder_tz !== undefined) {
    if (!validTimeZone(body.reminder_tz)) throw new VieError('invalid_timezone', 422, { field: 'reminder_tz' });
    next.reminder_tz = body.reminder_tz;
  }
  if (body?.import_mode !== undefined) {
    if (!['normal', 'migration'].includes(body.import_mode)) throw new VieError('invalid_import_mode', 422, { field: 'import_mode' });
    next.import_mode = body.import_mode;
  }
  if (body?.preferences && typeof body.preferences === 'object') {
    const p = body.preferences;
    next.preferences = {
      countries: cleanList(p.countries, 2, 2).filter((c) => c === 'JP' || c === 'KR'),
      domains: cleanList(p.domains, 20, 80),
      availability: cleanStr(p.availability, 200) || '',
      min_score: Number.isInteger(p.min_score) && p.min_score >= 0 && p.min_score <= 100 ? p.min_score : null,
      eligibility_note: cleanStr(p.eligibility_note, 600, { multiline: true }) || '',
    };
  }
  if (body?.cv_style && typeof body.cv_style === 'object') {
    const styles = cvStyles({ ...cur.cv_style, ...body.cv_style });
    for (const v of ['model_a', 'model_b']) {
      const bad = styleIssues(styles[v]); // eslint-disable-line security/detect-object-injection -- clés fixes
      if (bad.length) throw new VieError(bad[0].code, 422, { field: `cv_style.${v}.accent` });
    }
    next.cv_style = styles;
  }
  db.prepare(`
    INSERT INTO vie_settings (owner_id, notify_new, reminder_enabled, reminder_time, reminder_tz, reminder_customized, lockscreen_detail, preferences, import_mode, cv_style, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%s','now'))
    ON CONFLICT(owner_id) DO UPDATE SET notify_new = excluded.notify_new, reminder_enabled = excluded.reminder_enabled,
      reminder_time = excluded.reminder_time, reminder_tz = excluded.reminder_tz, reminder_customized = excluded.reminder_customized,
      lockscreen_detail = excluded.lockscreen_detail, preferences = excluded.preferences, import_mode = excluded.import_mode,
      cv_style = excluded.cv_style, updated_at = excluded.updated_at
  `).run(ownerId, next.notify_new ? 1 : 0, next.reminder_enabled ? 1 : 0, next.reminder_time, next.reminder_tz,
    next.reminder_customized ? 1 : 0, next.lockscreen_detail ? 1 : 0, JSON.stringify(next.preferences), next.import_mode, JSON.stringify(next.cv_style));
  return getSettings(ownerId);
}
