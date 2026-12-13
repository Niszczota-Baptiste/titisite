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

// Texte replié pour une comparaison par MOTS : minuscules sans accents,
// ponctuation → espace (un point n'est gardé qu'entre deux caractères :
// « node.js », pas « Python. »), entouré d'espaces.
const fold = (s) => ` ${String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9+#.]+/g, ' ').replace(/\.(?![a-z0-9])|(?<![a-z0-9])\./g, ' ').replace(/\s+/g, ' ').trim()} `;

// Un nom technique : majuscule initiale (« Python », « Power »), sigle
// (« SQL », « MS »), majuscule interne (« iOS »), ou C#, C++, .NET.
const TECH_RE = /^(?:\p{Lu}[\p{L}\d+#./-]*|[a-z]+[A-Z][\p{L}\d]*)$/u;
const isTech = (w) => TECH_RE.test(w) || /^(?:c#|c\+\+|\.net)$/i.test(w);

// Suites de noms techniques d'un fragment (au plus trois mots chacune).
function techRuns(text, { skipFirst }) {
  const out = [];
  let run = [];
  const flush = () => { if (run.length) out.push(run.join(' ')); run = []; };
  text.split(/\s+/).forEach((w0, i) => {
    const w = w0.replace(/^[«"'(]+|[»"'),;:!?]+$/g, '').replace(/\.$/, '');
    if (!(skipFirst && i === 0) && w && isTech(w) && run.length < 3) run.push(w); else flush();
    if (/[,;:]$/.test(w0)) flush();
  });
  flush();
  return out;
}
const unique = (list) => {
  const seen = new Set();
  return list.filter((k) => { const f = fold(k); if (f.trim().length < 2 || seen.has(f)) return false; seen.add(f); return true; });
};

// Mots-clés COURTS de l'offre. La veille les donne (`mission.keywords`) ; à
// défaut, on les tire des compétences demandées : une compétence courte est
// gardée telle quelle ; d'une phrase (« Maîtrise du pack MS Office (Excel,
// PowerPoint) »), on garde les listes entre parenthèses et les noms techniques
// hors premier mot (« MS Office », « Excel », « PowerPoint »). Chercher la
// phrase entière dans un CV ne la trouve jamais.
export function offerKeywords(offer) {
  const given = (offer?.mission?.keywords || []).map((k) => String(k).trim()).filter(Boolean);
  if (given.length) return { list: unique(given).slice(0, 25), source: 'offer' };
  const out = [];
  for (const raw of offer?.mission?.skills || []) {
    const s = String(raw || '').trim().slice(0, 300);
    if (!s) continue;
    if (s.split(/\s+/).length <= 4 && s.length <= 40) { out.push(s.replace(/[.;:,]+$/, '')); continue; }
    for (const m of s.matchAll(/\(([^()]{1,160})\)/g)) {
      for (const part of m[1].split(/,|\/|;| et | and | ou | or /)) {
        const t = part.trim().replace(/[.;:]+$/, '');
        if (!t) continue;
        if (!/\s/.test(t)) out.push(t); else out.push(...techRuns(t, { skipFirst: false }));
      }
    }
    out.push(...techRuns(s.replace(/\([^()]*\)/g, ' , '), { skipFirst: true }));
  }
  return { list: unique(out).slice(0, 25), source: out.length ? 'derived' : 'none' };
}

export function keywordCoverage(offer, model) {
  const text = fold(modelText(model));
  const { list, source } = offerKeywords(offer);
  const found = [];
  const missing = [];
  for (const k of list) (text.includes(fold(k)) ? found : missing).push(k);
  return { found, missing, total: list.length, source };
}

// Où le PROFIL prouve un mot-clé absent du CV : un fait d'expérience ou de
// formation, une compétence d'un groupe, une certification. Rien trouvé =
// absent du profil : l'éditeur dit de ne pas l'ajouter (ce serait l'inventer).
export function keywordEvidence(profile, keywords) {
  const p = profile || {};
  const has = (text, k) => fold(text).includes(fold(k));
  return keywords.map((keyword) => {
    const proofs = [];
    for (const e of p.experiences || []) {
      (e.facts || []).forEach((t, i) => { if (has(t, keyword)) proofs.push({ kind: 'experience', ref: e.id, org: e.employer || '', index: i, text: t }); });
    }
    for (const e of p.education || []) {
      (e.facts || []).forEach((t, i) => { if (has(t, keyword)) proofs.push({ kind: 'education', ref: e.id, org: e.school || '', index: i, text: t }); });
    }
    for (const g of p.skills || []) {
      for (const item of g.items || []) if (has(item, keyword)) proofs.push({ kind: 'skill', group: g.group, group_en: g.group_en || null, text: item });
    }
    for (const c of p.certifications || []) {
      const t = [c.name, c.score].filter(Boolean).join(' ');
      if (has(t, keyword)) proofs.push({ kind: 'certification', text: t });
    }
    return { keyword, in_profile: proofs.length > 0, proofs: proofs.slice(0, 4) };
  });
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
