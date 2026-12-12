import crypto from 'node:crypto';
import { db } from '../db.js';
import { listTemplates, profileForRunner, validatedProfile } from './profile.js';
import { describeTemplates } from './render/templates.js';
import { pendingReviews } from './review.js';
import { getSettings } from './settings.js';
import { runnerState } from './tracking.js';
import { VieError, cleanStr, nowSec, parseJson, uuid } from './util.js';

// Contrat de l'automatisation (veille quotidienne Claude, EXTERNE au site).
//
// Le site ne cherche rien lui-même et n'appelle aucun modèle : il reçoit ce que
// la veille a retenu, le valide, le stocke, le rend et notifie. Ce module porte
// les relevés de passage (`vie_runs`), le contexte qu'on lui donne à lire et la
// déduplication des écritures par clé d'idempotence.

const RUN_STATUSES = ['running', 'completed', 'partial', 'failed'];
const COVERAGE_KEYS = ['sources', 'consulted', 'failed', 'found', 'retained', 'imported', 'notes'];

function normalizeCoverage(c) {
  if (!c || typeof c !== 'object') return {};
  const out = {};
  for (const k of COVERAGE_KEYS) {
    const v = c[k]; // eslint-disable-line security/detect-object-injection -- clés fixes
    if (k === 'sources' || k === 'failed') {
      if (Array.isArray(v)) out[k] = v.slice(0, 20).map((x) => cleanStr(x, 120)).filter(Boolean); // eslint-disable-line security/detect-object-injection
    } else if (k === 'notes') {
      const s = cleanStr(v, 600, { multiline: true });
      if (s) out.notes = s;
    } else if (Number.isInteger(v) && v >= 0 && v < 100000) {
      out[k] = v; // eslint-disable-line security/detect-object-injection
    }
  }
  return out;
}

export function startRun(ownerId, credentialId, body) {
  const id = uuid();
  db.prepare(`INSERT INTO vie_runs (id, owner_id, credential_id, status, coverage, message) VALUES (?, ?, ?, 'running', ?, ?)`)
    .run(id, ownerId, credentialId, JSON.stringify(normalizeCoverage(body?.coverage)), cleanStr(body?.message, 300) || '');
  return { run_id: id };
}

export function finishRun(ownerId, runId, body) {
  const run = db.prepare(`SELECT * FROM vie_runs WHERE id = ? AND owner_id = ?`).get(String(runId), ownerId);
  if (!run) throw new VieError('run_not_found', 404);
  const status = body?.status;
  if (!RUN_STATUSES.includes(status) || status === 'running') throw new VieError('invalid_status', 422, { field: 'status' });
  const coverage = { ...parseJson(run.coverage, {}), ...normalizeCoverage(body?.coverage) };
  db.prepare(`UPDATE vie_runs SET status = ?, coverage = ?, message = ?, finished_at = ? WHERE id = ?`)
    .run(status, JSON.stringify(coverage), cleanStr(body?.message, 300) || run.message, nowSec(), run.id);
  return { run_id: run.id, status };
}

export function listRuns(ownerId, limit = 20) {
  return db.prepare(`SELECT id, status, started_at, finished_at, coverage, message FROM vie_runs WHERE owner_id = ? ORDER BY started_at DESC LIMIT ?`)
    .all(ownerId, limit).map((r) => ({ ...r, coverage: parseJson(r.coverage, {}) }));
}

// Ce que la veille peut lire : profil validé (sans coordonnées), préférences,
// métadonnées des originaux, et les offres déjà connues (clé, empreinte,
// révision, état) pour ne pas réimporter ni réadapter inutilement. Aucune
// note personnelle, aucune donnée hors recrutement.
export function runnerContext(ownerId) {
  const settings = getSettings(ownerId);
  const templates = listTemplates(ownerId).current;
  const known = db.prepare(`
    SELECT o.id, o.source_key, o.fingerprint, o.revision, o.availability, o.retained, t.state,
      (SELECT MAX(version) FROM vie_generations g WHERE g.offer_id = o.id) AS generation_version
    FROM vie_offers o JOIN vie_tracking t ON t.offer_id = o.id WHERE o.owner_id = ? ORDER BY o.created_at DESC LIMIT 2000
  `).all(ownerId);
  return {
    contract: 'vie-runner/1',
    profile: profileForRunner(validatedProfile(ownerId)),
    preferences: settings.preferences,
    import_mode: settings.import_mode,
    templates: Object.fromEntries(Object.entries(templates).map(([slot, t]) => [slot, {
      id: t.id, version: t.version, original_name: t.original_name, mime: t.mime, size: t.size, sha256: t.sha256,
    }])),
    // `wanted` : offre que la veille n'avait pas retenue mais que j'ai marquée
    // « Intéressante » — elle reçoit ses documents comme une offre retenue.
    known_offers: known.map((k) => ({ ...k, retained: !!k.retained, state: runnerState(k.state), wanted: k.state === 'shortlisted' })),
    // Emplacements des gabarits à remplir et leurs bornes (une page).
    cv_templates: describeTemplates(),
    // Versions « à vérifier » : à relire (GET …/generations/:id/review-material)
    // puis POST …/generations/:id/review.
    reviews: pendingReviews(ownerId),
  };
}

// ── Idempotence ─────────────────────────────────────────────────────────────
// `Idempotency-Key` obligatoire sur les écritures de la veille. Même clé +
// même corps → la réponse d'origine est rejouée ; même clé + autre corps →
// refus. Les réponses 5xx ne sont pas mémorisées (on peut réessayer).

const KEY_RE = /^[A-Za-z0-9_.:-]{8,100}$/;

export function idempotent(handler) {
  return (req, res, next) => {
    const key = req.get('Idempotency-Key');
    if (!key || !KEY_RE.test(key)) return res.status(400).json({ error: 'idempotency_key_required' });
    const route = `${req.method} ${req.baseUrl}${req.route?.path || req.path}`;
    const hash = crypto.createHash('sha256').update(route).update('\n').update(JSON.stringify(req.body ?? null)).update('\n').update(JSON.stringify(req.params ?? {})).digest('hex');
    const prior = db.prepare(`SELECT * FROM vie_idempotency WHERE credential_id = ? AND idem_key = ?`).get(req.credential.id, key);
    if (prior) {
      if (prior.request_hash !== hash) return res.status(422).json({ error: 'idempotency_key_reused' });
      res.setHeader('Idempotent-Replayed', 'true');
      return res.status(prior.status).json(parseJson(prior.response, {}));
    }
    const json = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode < 500) {
        db.prepare(`INSERT OR IGNORE INTO vie_idempotency (credential_id, idem_key, route, request_hash, status, response) VALUES (?, ?, ?, ?, ?, ?)`)
          .run(req.credential.id, key, route, hash, res.statusCode, JSON.stringify(body));
      }
      return json(body);
    };
    return handler(req, res, next);
  };
}

export function purgeIdempotency(days = 14) {
  db.prepare(`DELETE FROM vie_idempotency WHERE created_at < ?`).run(nowSec() - days * 86400);
}
