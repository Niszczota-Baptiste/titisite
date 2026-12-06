import { db } from '../db.js';
import { emitSync } from './events.js';
import { addDays, getSettings, localDateIn } from './settings.js';
import { VieError, cleanDate, cleanStr, nowSec } from './util.js';

// Suivi de MA candidature — écrit UNIQUEMENT par la session du propriétaire.
//
// Ni l'ouverture d'une offre, ni un téléchargement, ni la fermeture d'une
// notification ne changent cet état : seule l'action explicite
// « Candidature envoyée » le fait. Chaque écriture porte la version lue
// (`expected_version`) : deux onglets ne s'écrasent pas en silence.
//
// États : new → shortlisted → applied / archived ; « restore » remet À traiter
// (correction d'un marquage erroné) SANS réémettre d'alerte « nouvelle offre »
// (sa clé de déduplication existe déjà).

export const STATES = ['new', 'shortlisted', 'applied', 'archived'];
export const ACTIONS = ['mark_applied', 'archive', 'restore', 'favorite', 'note', 'snooze', 'unsnooze'];

export function applyTracking(ownerId, offerId, body) {
  const action = body?.action;
  if (!ACTIONS.includes(action)) throw new VieError('invalid_action', 422, { field: 'action' });
  const tz = getSettings(ownerId).reminder_tz;
  const today = localDateIn(tz);
  const result = db.transaction(() => {
    const t = db.prepare(`SELECT * FROM vie_tracking WHERE offer_id = ? AND owner_id = ?`).get(offerId, ownerId);
    if (!t) throw new VieError('not_found', 404);
    if (!Number.isInteger(body.expected_version) || body.expected_version !== t.version) {
      throw new VieError('version_conflict', 409, { version: t.version, state: t.state });
    }
    const next = { state: t.state, favorite: t.favorite, note: t.note, applied_at: t.applied_at, applied_generation_id: t.applied_generation_id, snoozed_until: t.snoozed_until };
    switch (action) {
      case 'mark_applied': {
        // Date d'envoi : aujourd'hui par défaut, ou la date indiquée (passée).
        const d = body.applied_on ? cleanDate(body.applied_on) : null;
        if (body.applied_on && (!d || d > today)) throw new VieError('invalid_applied_on', 422, { field: 'applied_on' });
        next.state = 'applied';
        next.applied_at = d ? Math.floor(Date.parse(`${d}T12:00:00Z`) / 1000) : nowSec();
        // Les fichiers de la version envoyée restent ceux-là : une adaptation
        // ultérieure crée une nouvelle version, jamais un remplacement.
        next.applied_generation_id = db.prepare(`SELECT id FROM vie_generations WHERE offer_id = ? ORDER BY version DESC LIMIT 1`).get(offerId)?.id || null;
        next.snoozed_until = null;
        if (typeof body.note === 'string') next.note = cleanStr(body.note, 2000, { multiline: true }) || '';
        break;
      }
      case 'archive':
        next.state = 'archived';
        next.snoozed_until = null;
        break;
      case 'restore':
        next.state = next.favorite ? 'shortlisted' : 'new';
        next.applied_at = null;
        next.applied_generation_id = null;
        break;
      case 'favorite':
        next.favorite = body.value ? 1 : 0;
        if (t.state === 'new' || t.state === 'shortlisted') next.state = next.favorite ? 'shortlisted' : 'new';
        break;
      case 'note':
        next.note = cleanStr(body.note, 2000, { multiline: true }) || '';
        break;
      case 'snooze': {
        const until = body.until === 'tomorrow' ? addDays(today, 1) : cleanDate(body.until);
        if (!until || until <= today) throw new VieError('invalid_snooze', 422, { field: 'until' });
        if (t.state !== 'new' && t.state !== 'shortlisted') throw new VieError('invalid_state', 409);
        next.snoozed_until = until;
        break;
      }
      case 'unsnooze':
        next.snoozed_until = null;
        break;
      default:
        break;
    }
    db.prepare(`
      UPDATE vie_tracking SET state = ?, favorite = ?, note = ?, applied_at = ?, applied_generation_id = ?, snoozed_until = ?,
        version = version + 1, updated_at = strftime('%s','now')
      WHERE offer_id = ? AND version = ?
    `).run(next.state, next.favorite, next.note, next.applied_at, next.applied_generation_id, next.snoozed_until, offerId, t.version);
    const stateChanged = next.state !== t.state || next.snoozed_until !== t.snoozed_until;
    if (stateChanged) emitSync(ownerId);
    return db.prepare(`SELECT * FROM vie_tracking WHERE offer_id = ?`).get(offerId);
  })();
  return {
    state: result.state, favorite: !!result.favorite, note: result.note, applied_at: result.applied_at,
    applied_generation_id: result.applied_generation_id, snoozed_until: result.snoozed_until, version: result.version,
  };
}
