import { db } from '../db.js';
import { modelText } from './render/model.js';
import { VieError, cleanList, cleanStr, nowSec, parseJson } from './util.js';

// Vérification d'une version de documents, en deux temps.
//
// 1. Contrôle automatique (ici, immédiat, déterministe) : mots-clés de
//    l'annonce absents du texte de chaque document. Correspondance EXACTE (mot
//    plié) — « gestion de projet » n'est pas reconnu dans un CV anglais qui dit
//    « project management » : c'est un repère, pas un jugement.
// 2. Relecture (la veille Claude, à son prochain passage) : une version
//    « à vérifier » apparaît dans son contexte ; elle lit le contenu et
//    l'annonce, et rend un avis (cohérence, manques). Le site stocke l'avis et
//    l'affiche ; il n'appelle aucun modèle et ne modifie rien de lui-même.

const fold = (s) => ` ${String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9+#.]+/g, ' ').trim()} `;

export function keywordCoverage(offer, model) {
  const text = fold(modelText(model));
  const wanted = [...new Set((offer?.mission?.skills || []).map((k) => String(k).trim()).filter(Boolean))].slice(0, 30);
  const found = [];
  const missing = [];
  for (const k of wanted) (text.includes(fold(k)) ? found : missing).push(k);
  return { found, missing, total: wanted.length };
}

// ── Relecture par la veille ────────────────────────────────────────────────

const VERDICTS = ['ok', 'adjust', 'mismatch'];
const LEVELS = ['ok', 'warn', 'bad'];

export function normalizeReview(body) {
  const verdict = VERDICTS.includes(body?.verdict) ? body.verdict : null;
  if (!verdict) throw new VieError('invalid_verdict', 422, { field: 'verdict' });
  const summary = cleanStr(body?.summary, 800, { multiline: true });
  if (!summary) throw new VieError('summary_required', 422, { field: 'summary' });
  return {
    verdict,
    summary,
    points: (Array.isArray(body?.points) ? body.points : []).slice(0, 20).map((x) => ({
      level: LEVELS.includes(x?.level) ? x.level : 'warn',
      where: cleanStr(x?.where, 60) || null,
      text: cleanStr(x?.text, 400),
    })).filter((x) => x.text),
    missing: cleanList(body?.missing, 12, 300),
    // Une suggestion peut arriver en simple texte : elle n'a alors pas d'endroit.
    suggestions: (Array.isArray(body?.suggestions) ? body.suggestions : []).slice(0, 12).map((x) => ({
      where: typeof x === 'string' ? null : cleanStr(x?.where, 60) || null,
      text: cleanStr(typeof x === 'string' ? x : x?.text, 400),
    })).filter((x) => x.text),
  };
}

export function requestReview(ownerId, generationId) {
  const g = db.prepare(`SELECT id, review_state FROM vie_generations WHERE id = ? AND owner_id = ?`).get(String(generationId), ownerId);
  if (!g) throw new VieError('not_found', 404);
  db.prepare(`UPDATE vie_generations SET review_state = 'requested', review_requested_at = ? WHERE id = ?`).run(nowSec(), g.id);
  return { generation_id: g.id, review_state: 'requested' };
}

export function pendingReviews(ownerId, limit = 20) {
  return db.prepare(`
    SELECT id AS generation_id, offer_id, version, source, review_requested_at AS requested_at
    FROM vie_generations WHERE owner_id = ? AND review_state = 'requested' ORDER BY review_requested_at LIMIT ?
  `).all(ownerId, limit);
}

export function storeReview(ownerId, generationId, body) {
  const g = db.prepare(`SELECT id, review_state FROM vie_generations WHERE id = ? AND owner_id = ?`).get(String(generationId), ownerId);
  if (!g) throw new VieError('not_found', 404);
  if (g.review_state !== 'requested') throw new VieError('review_not_requested', 409);
  const review = normalizeReview(body);
  const at = nowSec();
  db.prepare(`UPDATE vie_generations SET review_state = 'done', review = ?, reviewed_at = ? WHERE id = ?`).run(JSON.stringify(review), at, g.id);
  return { generation_id: g.id, review_state: 'done', reviewed_at: at };
}

export function reviewOut(row) {
  return {
    state: row.review_state || 'none',
    requested_at: row.review_requested_at || null,
    reviewed_at: row.reviewed_at || null,
    result: row.review ? parseJson(row.review, null) : null,
  };
}
