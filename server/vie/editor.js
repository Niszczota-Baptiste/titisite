import { db } from '../db.js';
import { CONTENTS, docKey, modelsFor, normalizeCv, normalizeLetter, validateGeneration } from './generation.js';
import { validatedProfile } from './profile.js';
import { period } from './render/model.js';
import { layoutPreview } from './render/pdf.js';
import { describeTemplates } from './render/templates.js';
import { keywordCoverage, keywordEvidence, reviewOut } from './review.js';
import { getSettings } from './settings.js';
import { VieError, parseJson } from './util.js';

// Éditeur de documents (propriétaire) : contenu d'une version, aperçu fidèle
// d'un document en cours de modification, contrôle automatique.
//
// L'aperçu n'est PAS un second rendu : c'est le relevé de ce que le moteur PDF
// dessine (pdf.js#layoutPreview), rejoué en SVG par le navigateur. Il est
// calculé avec le profil validé ACTUEL, comme le sera la version enregistrée.

const DOC_KEYS = CONTENTS.map((c) => (c.kind === 'cv' ? `cv.${c.variant}.${c.lang}` : `letter.${c.lang}`));

function genRow(ownerId, id) {
  return db.prepare(`SELECT * FROM vie_generations WHERE id = ? AND owner_id = ?`).get(String(id), ownerId);
}

// Ce que l'éditeur affiche à côté des champs : les faits du profil, en lecture
// seule (on les corrige dans le profil, pas dans un CV).
function profileFacts(p) {
  const entry = (e, title) => ({
    id: e.id, title_fr: e[`${title}_fr`] || '', title_en: e[`${title}_en`] || '', org: e.employer || e.school || '',
    start: e.start || null, end: e.end || null,
    period_fr: period(e.start, e.end, 'fr'), period_en: period(e.start, e.end, 'en'), facts: e.facts || [],
  });
  return {
    experiences: (p.experiences || []).map((e) => entry(e, 'title')),
    education: (p.education || []).map((e) => entry(e, 'degree')),
    skills: (p.skills || []).map((g) => ({ group: g.group, group_en: g.group_en || null, items: g.items })),
    interests: (p.interests || []).map((i) => (typeof i === 'string' ? { label_fr: i, label_en: null } : i)),
    // Seulement le fait qu'une photo existe (le panneau de style le signale).
    has_photo: Boolean(p.identity?.photo_id),
  };
}

export function editorState(ownerId, generationId) {
  const g = genRow(ownerId, generationId);
  if (!g) throw new VieError('not_found', 404);
  const profile = validatedProfile(ownerId);
  const validation = parseJson(g.validation, {});
  return {
    generation: {
      id: g.id, offer_id: g.offer_id, version: g.version, status: g.status, source: g.source || 'runner',
      profile_version: g.profile_version, base_generation_id: g.base_generation_id || null, created_at: g.created_at,
    },
    content: parseJson(g.content, {}),
    warnings: validation.warnings || [],
    fit: validation.fit || null,
    review: reviewOut(g),
    profile: profile ? { version: profile.version, ...profileFacts(profile.data) } : null,
    templates: describeTemplates({ withStyle: true }),
    default_style: getSettings(ownerId).cv_style,
    documents: DOC_KEYS,
    // Les autres versions de la même offre, pour comparer.
    versions: db.prepare(`SELECT id, version, source, created_at FROM vie_generations WHERE owner_id = ? AND offer_id = ? ORDER BY version DESC`)
      .all(ownerId, g.offer_id).map((v) => ({ ...v, source: v.source || 'runner' })),
  };
}

// Aperçu d'un document du contenu (modifié ou non) + messages de validation
// du contenu entier, sans mesure de page des autres documents (rapide).
export function previewDocument(ownerId, offerRow, { doc, content }) {
  if (!DOC_KEYS.includes(doc)) throw new VieError('invalid_document', 422, { field: 'doc' });
  const profile = validatedProfile(ownerId);
  if (!profile) throw new VieError('profile_not_validated', 409);
  const offer = parseJson(offerRow.data, {});
  const [kind, variant, lang] = doc.split('.');
  const { errors, warnings } = validateGeneration({ profile, offer, body: { profile_version: profile.version, ...content }, mode: 'owner', measure: false });
  // Le document lui-même, normalisé seul : un autre document en erreur ne
  // doit pas empêcher de voir celui-ci.
  const one = kind === 'cv'
    ? { cv: { [variant]: { [lang]: normalizeCv(content?.cv?.[variant]?.[lang], variant) } }, letter: {} } // eslint-disable-line security/detect-object-injection -- clés validées par DOC_KEYS
    : { cv: {}, letter: { [variant]: normalizeLetter(content?.letter?.[variant]) } }; // eslint-disable-line security/detect-object-injection
  const m = modelsFor({ profile: profile.data, offer, content: one, dateIso: new Date().toISOString().slice(0, 10), only: doc });
  const target = m.find((x) => docKey(x) === doc);
  const layout = layoutPreview(target.model, target.gabarit);
  const mine = (e) => e.where === doc || String(e.where || '').startsWith(`${doc}.`) || (kind === 'letter' && e.where === `letter.${variant}`);
  return {
    doc, profile_version: profile.version, layout,
    errors: errors.filter(mine), warnings: warnings.filter(mine),
    other_errors: errors.filter((e) => !mine(e)).length,
    coverage: kind === 'cv' ? withEvidence(keywordCoverage(offer, target.model), profile.data) : null,
  };
}

function withEvidence(coverage, profileData) {
  return { ...coverage, evidence: keywordEvidence(profileData, coverage.missing) };
}

// Contrôle automatique d'une version enregistrée, document par document.
export function autoCheck(ownerId, g, offer) {
  const prof = db.prepare(`SELECT data FROM vie_profiles WHERE owner_id = ? AND version = ?`).get(ownerId, g.profile_version);
  if (!prof) return null;
  const models = modelsFor({ profile: parseJson(prof.data, {}), offer, content: parseJson(g.content, {}), dateIso: '2026-01-01' });
  return Object.fromEntries(models.filter((m) => m.kind === 'cv').map((m) => [docKey(m), keywordCoverage(offer, m.model)]));
}
