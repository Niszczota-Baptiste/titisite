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
// États :
//   new / shortlisted              ouverte (à traiter, ou « Intéressante »)
//   declined                       « Pas intéressante » : je l'écarte
//   applied → interview → offered / rejected / withdrawn
//                                  candidature envoyée, puis sa suite
// « restore » remet À traiter (correction d'un marquage erroné) SANS réémettre
// d'alerte « nouvelle offre » (sa clé de déduplication existe déjà).
//
// Une issue (`set_outcome`) n'existe qu'après un envoi : un entretien sans
// candidature fausserait les statistiques. `interview_at` reste posé une fois
// l'entretien passé, même si l'issue devient un refus ou une proposition :
// c'est ce qui permet de compter « a obtenu un entretien ».

export const OPEN_STATES = ['new', 'shortlisted'];
export const OUTCOMES = ['applied', 'interview', 'offered', 'rejected', 'withdrawn'];
export const STATES = [...OPEN_STATES, 'declined', ...OUTCOMES];
export const ACTIONS = ['mark_applied', 'decline', 'archive', 'set_outcome', 'restore', 'favorite', 'note', 'snooze', 'unsnooze'];

// Ce que la veille voit de mon suivi (contrat vie-runner/1, inchangé) : open,
// applied (envoyée, quelle qu'en soit la suite) ou archived (écartée).
export function runnerState(state) {
  if (OPEN_STATES.includes(state)) return 'open';
  return OUTCOMES.includes(state) ? 'applied' : 'archived';
}

// Date facultative d'un fait passé (« envoyée le », « entretien le ») :
// aujourd'hui par défaut, jamais dans le futur.
function pastDate(value, today, field) {
  if (!value) return nowSec();
  const d = cleanDate(value);
  if (!d || d > today) throw new VieError(`invalid_${field}`, 422, { field });
  return Math.floor(Date.parse(`${d}T12:00:00Z`) / 1000);
}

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
    const next = {
      state: t.state, favorite: t.favorite, note: t.note, applied_at: t.applied_at, applied_generation_id: t.applied_generation_id,
      snoozed_until: t.snoozed_until, interview_at: t.interview_at, outcome_at: t.outcome_at,
    };
    switch (action) {
      case 'mark_applied': {
        // Date d'envoi : aujourd'hui par défaut, ou la date indiquée (passée).
        next.state = 'applied';
        next.applied_at = pastDate(body.applied_on, today, 'applied_on');
        // Les fichiers de la version envoyée restent ceux-là : une adaptation
        // ultérieure crée une nouvelle version, jamais un remplacement.
        next.applied_generation_id = db.prepare(`SELECT id FROM vie_generations WHERE offer_id = ? ORDER BY version DESC LIMIT 1`).get(offerId)?.id || null;
        next.snoozed_until = null;
        next.interview_at = null;
        next.outcome_at = null;
        if (typeof body.note === 'string') next.note = cleanStr(body.note, 2000, { multiline: true }) || '';
        break;
      }
      case 'decline':
      case 'archive': // ancien nom de « decline »
        // « Pas intéressante ». Seulement avant un envoi : après, c'est une
        // issue (« je me désiste »), qui garde la candidature dans les chiffres.
        if (!OPEN_STATES.includes(t.state)) throw new VieError('invalid_state', 409, { state: t.state });
        next.state = 'declined';
        next.snoozed_until = null;
        next.outcome_at = nowSec();
        break;
      case 'set_outcome': {
        const outcome = body.outcome;
        if (!OUTCOMES.includes(outcome)) throw new VieError('invalid_outcome', 422, { field: 'outcome' });
        if (!t.applied_at || !OUTCOMES.includes(t.state)) throw new VieError('not_applied', 409, { state: t.state });
        const when = pastDate(body.on, today, 'on');
        next.state = outcome;
        if (outcome === 'interview') next.interview_at = t.interview_at || when;
        // Revenir à « en attente » corrige une issue saisie par erreur.
        next.outcome_at = ['offered', 'rejected', 'withdrawn'].includes(outcome) ? when : null;
        if (outcome === 'applied') next.interview_at = null;
        break;
      }
      case 'restore':
        next.state = next.favorite ? 'shortlisted' : 'new';
        next.applied_at = null;
        next.applied_generation_id = null;
        next.interview_at = null;
        next.outcome_at = null;
        break;
      case 'favorite':
        next.favorite = body.value ? 1 : 0;
        if (OPEN_STATES.includes(t.state)) next.state = next.favorite ? 'shortlisted' : 'new';
        break;
      case 'note':
        next.note = cleanStr(body.note, 2000, { multiline: true }) || '';
        break;
      case 'snooze': {
        const until = body.until === 'tomorrow' ? addDays(today, 1) : cleanDate(body.until);
        if (!until || until <= today) throw new VieError('invalid_snooze', 422, { field: 'until' });
        if (!OPEN_STATES.includes(t.state)) throw new VieError('invalid_state', 409);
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
        interview_at = ?, outcome_at = ?, version = version + 1, updated_at = strftime('%s','now')
      WHERE offer_id = ? AND version = ?
    `).run(next.state, next.favorite, next.note, next.applied_at, next.applied_generation_id, next.snoozed_until,
      next.interview_at, next.outcome_at, offerId, t.version);
    const stateChanged = next.state !== t.state || next.snoozed_until !== t.snoozed_until;
    if (stateChanged) emitSync(ownerId);
    return db.prepare(`SELECT * FROM vie_tracking WHERE offer_id = ?`).get(offerId);
  })();
  return trackingOut(result);
}

export function trackingOut(t) {
  return t && {
    state: t.state, favorite: !!t.favorite, note: t.note, applied_at: t.applied_at,
    applied_generation_id: t.applied_generation_id, snoozed_until: t.snoozed_until,
    interview_at: t.interview_at ?? null, outcome_at: t.outcome_at ?? null, version: t.version, updated_at: t.updated_at,
  };
}
