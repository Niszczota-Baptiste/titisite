import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { emitEvent } from './events.js';
import { DOCS_DIR, listTemplates, validatedProfile } from './profile.js';
import { docxText, renderDocx } from './render/docx.js';
import { GABARITS, buildCvModel, buildLetterModel, modelText, profileGroup, profileInterest, untranslatedProfile } from './render/model.js';
import { fitPage, pdfPageCount, pdfText, renderPdf } from './render/pdf.js';
import { normalizeStyle, styleIssues } from './render/style.js';
import { CV_TEMPLATES, LETTER_TEMPLATE } from './render/templates.js';
import { getSettings } from './settings.js';
import { readZip } from './render/zip.js';
import { offerPath } from './urls.js';
import { VieError, cleanList, cleanStr, nowSec, parseJson, sha256, unsupportedChars, uuid } from './util.js';
import { hasActiveCredential } from './access.js';
import { documentFileName } from './naming.js';

// Générations de documents : l'automatisation envoie le CONTENU adapté (4 CV +
// 2 lettres) ; le serveur le valide contre le profil validé et l'offre, puis
// rend lui-même les fichiers Word et PDF des deux gabarits, hors de toute
// transaction et sans bloquer les requêtes. Le .pages natif vient du
// convertisseur Mac (documents.js) — jamais d'un .docx renommé.
//
// Le contenu remplit les EMPLACEMENTS des gabarits (render/templates.js) ; le
// site impose l'ordre, les langues traduites et la page unique. Je peux aussi
// corriger une version à la main : c'est une NOUVELLE version (source
// « owner »), validée par la même fonction — les bornes d'emplacement et les
// chiffres hors profil y deviennent des avertissements, puisque c'est moi qui
// les écris — et marquée « à vérifier » pour la relecture de la veille.

export const CONTENTS = [
  { kind: 'cv', variant: 'model_a', lang: 'fr' }, { kind: 'cv', variant: 'model_a', lang: 'en' },
  { kind: 'cv', variant: 'model_b', lang: 'fr' }, { kind: 'cv', variant: 'model_b', lang: 'en' },
  { kind: 'cover_letter', variant: 'standard', lang: 'fr' }, { kind: 'cover_letter', variant: 'standard', lang: 'en' },
];
export const FORMATS = ['docx', 'pdf', 'pages'];

const fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const coreTitle = (s) => fold(s).replace(/\b(h\/f|f\/h|m\/f|m\/w|vie|v\.i\.e\.?)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const PLACEHOLDER = /\[[^\]\n]{0,40}\]|\{\{|\}\}|<[^>\n]{1,40}>|\bX{3,}\b|lorem ipsum|\bTODO\b|\bTBD\b|\bA COMPLETER\b|\bÀ COMPLÉTER\b|nom de l'entreprise|\[company\]|\(company name\)/i;

function cleanItem(x) {
  if (typeof x === 'string') return { ref: cleanStr(x, 80), label: null };
  if (x && typeof x === 'object') return { ref: cleanStr(x.ref, 80), label: cleanStr(x.label, 80) };
  return { ref: null, label: null };
}

export function normalizeCv(c, variant = 'model_a') {
  return {
    style: normalizeStyle(c?.style, variant),
    headline: cleanStr(c?.headline, 140) || '',
    subtitle: cleanStr(c?.subtitle, 140) || '',
    summary: cleanStr(c?.summary, 900, { multiline: true }) || '',
    experiences: (Array.isArray(c?.experiences) ? c.experiences : []).slice(0, 15)
      .map((e) => ({ ref: cleanStr(e?.ref, 32), bullets: cleanList(e?.bullets, 8, 300) })),
    education: (Array.isArray(c?.education) ? c.education : []).slice(0, 10)
      .map((e) => ({ ref: cleanStr(e?.ref, 32), bullets: cleanList(e?.bullets, 4, 300) })),
    skills: (Array.isArray(c?.skills) ? c.skills : []).slice(0, 8)
      .map((g) => ({ group: cleanStr(g?.group, 60), items: (Array.isArray(g?.items) ? g.items : []).slice(0, 20).map(cleanItem).filter((i) => i.ref) }))
      .filter((g) => g.group && g.items.length),
    interests: (Array.isArray(c?.interests) ? c.interests : []).slice(0, 8).map(cleanItem).filter((i) => i.ref),
  };
}

export function normalizeLetter(l) {
  return {
    subject: cleanStr(l?.subject, 240) || '',
    salutation: cleanStr(l?.salutation, 120) || '',
    paragraphs: cleanList(l?.paragraphs, 7, 1500),
    closing: cleanStr(l?.closing, 300) || '',
  };
}

// Toutes les chaînes d'un objet (pour l'ensemble des chiffres autorisés).
function allStrings(v, out = []) {
  if (typeof v === 'string' || typeof v === 'number') out.push(String(v));
  else if (Array.isArray(v)) v.forEach((x) => allStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => allStrings(x, out));
  return out;
}
const numbersIn = (text) => (String(text).match(/\d+[.,]\d+|\d+/g) || []).map((n) => n.replace(',', '.'));

// Valide le contenu adapté. Erreurs = refus (422), avertissements = conservés
// dans le manifeste et affichés sur le dossier.
// Codes qui, sur une version écrite par moi, avertissent au lieu de refuser.
const OWNER_SOFT = new Set([
  'unverified_number', 'unknown_skill', 'unknown_interest', 'untranslated', 'too_many_entries', 'too_many_bullets',
  'bullet_too_long', 'text_too_long', 'too_many_groups', 'too_many_items', 'too_many_paragraphs', 'letter_missing_title',
]);

export function validateGeneration({ profile, offer, body, mode = 'runner', measure = true }) {
  const errors = [];
  const warnings = [];
  const err = (code, where, detail) => {
    const e = { code, where, ...(detail !== undefined && detail !== null ? { detail } : {}) };
    if (mode === 'owner' && OWNER_SOFT.has(code)) warnings.push(e); else errors.push(e);
  };
  const p = profile.data;
  const cv = {};
  const letter = {};
  for (const v of ['model_a', 'model_b']) {
    cv[v] = {}; // eslint-disable-line security/detect-object-injection -- clés fixes
    for (const lang of ['fr', 'en']) {
      const raw = body?.cv?.[v]?.[lang]; // eslint-disable-line security/detect-object-injection
      if (!raw) { err('missing_content', `cv.${v}.${lang}`); continue; }
      cv[v][lang] = normalizeCv(raw, v); // eslint-disable-line security/detect-object-injection
    }
  }
  for (const lang of ['fr', 'en']) {
    const raw = body?.letter?.[lang]; // eslint-disable-line security/detect-object-injection
    if (!raw) { err('missing_content', `letter.${lang}`); continue; }
    letter[lang] = normalizeLetter(raw); // eslint-disable-line security/detect-object-injection
  }
  if (errors.length) return { errors, warnings, content: null };

  const expIds = new Set((p.experiences || []).map((e) => e.id));
  const eduIds = new Set((p.education || []).map((e) => e.id));
  const profileSkills = new Set((p.skills || []).flatMap((g) => g.items).map(fold));
  const factText = fold(allStrings([p.experiences, p.education, p.certifications]).join(' '));
  const profileInterests = new Set((p.interests || []).flatMap((i) => (typeof i === 'string' ? [i] : [i?.label_fr, i?.label_en])).filter(Boolean).map(fold));
  const allowedNumbers = new Set([...numbersIn(allStrings(p).join(' ')), ...numbersIn(allStrings(offer).join(' '))]);
  const forbidden = (p.forbidden_terms || []).map(fold).filter(Boolean);

  const checkText = (where, text) => {
    if (!text) return;
    if (PLACEHOLDER.test(text)) err('placeholder', where, text.match(PLACEHOLDER)[0]);
    const f = fold(text);
    for (const term of forbidden) if (f.includes(term)) err('forbidden_term', where, term);
    for (const n of numbersIn(text)) if (!allowedNumbers.has(n)) err('unverified_number', where, n);
  };

  for (const v of ['model_a', 'model_b']) {
    for (const lang of ['fr', 'en']) {
      const c = cv[v][lang]; // eslint-disable-line security/detect-object-injection
      const w = `cv.${v}.${lang}`;
      if (!c.experiences.length) err('no_experience', w);
      for (const e of c.experiences) if (!expIds.has(e.ref)) err('unknown_ref', w, e.ref);
      for (const e of c.education) if (!eduIds.has(e.ref)) err('unknown_ref', w, e.ref);
      checkText(`${w}.headline`, c.headline);
      checkText(`${w}.subtitle`, c.subtitle);
      checkText(`${w}.summary`, c.summary);
      c.experiences.forEach((e, i) => e.bullets.forEach((b) => checkText(`${w}.experiences[${i}]`, b)));
      c.education.forEach((e, i) => e.bullets.forEach((b) => checkText(`${w}.education[${i}]`, b)));
      for (const g of c.skills) {
        for (const it of g.items) {
          if (!profileSkills.has(fold(it.ref)) && !factText.includes(fold(it.ref))) err('unknown_skill', w, it.ref);
          if (it.label) checkText(`${w}.skills`, it.label);
        }
      }
      for (const it of c.interests) if (!profileInterests.has(fold(it.ref))) err('unknown_interest', w, it.ref);
      for (const issue of styleIssues(c.style)) err(issue.code, `${w}.style`, issue.detail);
      checkSlots(err, w, c, CV_TEMPLATES[v], lang); // eslint-disable-line security/detect-object-injection -- clés fixes
      if (lang === 'en') checkEnglish(err, w, p, c);
    }
    const fr = cv[v].fr.experiences.map((e) => e.ref).join(','); // eslint-disable-line security/detect-object-injection
    const en = cv[v].en.experiences.map((e) => e.ref).join(','); // eslint-disable-line security/detect-object-injection
    if (fr !== en) warnings.push({ code: 'fr_en_mismatch', where: `cv.${v}` });
  }
  // Libellés du profil sans version anglaise : omis des CV anglais. Le
  // contenu n'y peut rien (c'est le profil) : simple avertissement.
  for (const u of untranslatedProfile(p)) for (const v of u.variants) warnings.push({ code: 'profile_untranslated', where: `cv.${v}.en`, detail: u.field });
  const a = new Set(cv.model_a.fr.experiences.map((e) => e.ref));
  const b = new Set(cv.model_b.fr.experiences.map((e) => e.ref));
  if (a.size !== b.size || [...a].some((x) => !b.has(x))) warnings.push({ code: 'models_differ', where: 'cv', detail: 'Les modèles A et B ne citent pas les mêmes expériences.' });

  for (const lang of ['fr', 'en']) {
    const l = letter[lang]; // eslint-disable-line security/detect-object-injection
    const w = `letter.${lang}`;
    if (l.paragraphs.length < LETTER_TEMPLATE.paragraphs.min) err('letter_too_short', w);
    if (l.paragraphs.length > LETTER_TEMPLATE.paragraphs.max) err('too_many_paragraphs', w, `${l.paragraphs.length}/${LETTER_TEMPLATE.paragraphs.max}`);
    if (!l.salutation || !l.closing) err('letter_incomplete', w);
    [l.subject, l.salutation, ...l.paragraphs, l.closing].forEach((t) => checkText(w, t));
    const full = fold([l.subject, ...l.paragraphs].join(' '));
    if (!full.includes(fold(offer.company?.name))) err('letter_missing_company', w);
    if (offer.reference && !full.includes(fold(offer.reference))) err('letter_missing_reference', w);
    if (coreTitle(offer.title) && !coreTitle([l.subject, ...l.paragraphs].join(' ')).includes(coreTitle(offer.title))) err('letter_missing_title', w);
  }

  const content = { cv, letter };
  if (errors.length) return { errors, warnings, content: null };
  // Le texte réellement rendu (faits du profil compris) doit tenir dans les
  // polices des documents…
  const bad = new Set();
  const models = modelsFor({ profile: p, offer, content, dateIso: '2026-01-01' });
  for (const m of models) for (const ch of unsupportedChars(modelText(m.model))) bad.add(ch);
  if (bad.size) err('unsupported_characters', 'documents', [...bad].join(' '));
  if (errors.length) return { errors, warnings, content: null };
  if (!measure) return { errors, warnings, content, fit: null };
  // … et sur UNE page, mesurée sur le PDF lui-même.
  const fit = {};
  for (const m of models) {
    const f = fitPage(m.model, m.gabarit);
    const key = docKey(m);
    fit[key] = f.scale; // eslint-disable-line security/detect-object-injection -- clé construite ici
    if (!f.fits) err('too_long', key, `${f.overflow_lines} ligne${f.overflow_lines > 1 ? 's' : ''} de trop`);
  }
  if (errors.length) return { errors, warnings, content: null };
  return { errors, warnings, content, fit };
}

export const docKey = (m) => (m.kind === 'cv' ? `cv.${m.variant}.${m.lang}` : `letter.${m.lang}`);

// Bornes des emplacements du gabarit.
function checkSlots(err, w, c, tpl) {
  const s = tpl.slots;
  if (c.headline.length > s.headline.max) err('text_too_long', `${w}.headline`, `${c.headline.length}/${s.headline.max}`);
  if (c.summary.length > s.summary.max) err('text_too_long', `${w}.summary`, `${c.summary.length}/${s.summary.max}`);
  if (s.subtitle && c.subtitle.length > s.subtitle.max) err('text_too_long', `${w}.subtitle`, `${c.subtitle.length}/${s.subtitle.max}`);
  if (c.experiences.length > s.experiences.max) err('too_many_entries', `${w}.experiences`, `${c.experiences.length}/${s.experiences.max}`);
  if (c.education.length > s.education.max) err('too_many_entries', `${w}.education`, `${c.education.length}/${s.education.max}`);
  const b = s.bullets;
  let total = 0;
  c.experiences.forEach((e, i) => {
    total += e.bullets.length;
    if (e.bullets.length > b.per_experience) err('too_many_bullets', `${w}.experiences[${i}]`, `${e.bullets.length}/${b.per_experience}`);
    e.bullets.forEach((x, j) => { if (x.length > b.chars) err('bullet_too_long', `${w}.experiences[${i}].bullets[${j}]`, `${x.length}/${b.chars}`); });
  });
  if (total > b.total) err('too_many_bullets', `${w}.experiences`, `${total}/${b.total}`);
  c.education.forEach((e, i) => {
    if (e.bullets.length > b.per_education) err('too_many_bullets', `${w}.education[${i}]`, `${e.bullets.length}/${b.per_education}`);
    e.bullets.forEach((x, j) => { if (x.length > b.education_chars) err('bullet_too_long', `${w}.education[${i}].bullets[${j}]`, `${x.length}/${b.education_chars}`); });
  });
  if (c.skills.length > s.skills.max) err('too_many_groups', `${w}.skills`, `${c.skills.length}/${s.skills.max}`);
  c.skills.forEach((g, i) => { if (g.items.length > s.skills.items) err('too_many_items', `${w}.skills[${i}]`, `${g.items.length}/${s.skills.items}`); });
  if (c.interests.length > s.interests.max) err('too_many_entries', `${w}.interests`, `${c.interests.length}/${s.interests.max}`);
}

// Version anglaise : un libellé du profil qui n'a pas de traduction et que le
// contenu ne traduit pas sortirait en français dans le CV anglais.
function checkEnglish(err, w, p, c) {
  for (const g of c.skills) {
    const pg = profileGroup(p, g.group);
    if (pg && !pg.group_en && fold(g.group) === fold(pg.group)) err('untranslated', `${w}.skills`, g.group);
  }
  for (const it of c.interests) {
    const pi = profileInterest(p, it.ref);
    if (!it.label && pi && !pi.label_en && fold(it.ref) === fold(pi.label_fr)) err('untranslated', `${w}.interests`, it.ref);
  }
}

// Les six modèles de document d'une génération.
export function modelsFor({ profile, offer, content, dateIso, only = null }) {
  const resolveItems = (items) => items.map((it) => it.label || it.ref);
  const out = [];
  for (const { kind, variant, lang } of CONTENTS) {
    if (only && only !== (kind === 'cv' ? `cv.${variant}.${lang}` : `letter.${lang}`)) continue;
    if (kind === 'cv') {
      const c = content.cv[variant][lang]; // eslint-disable-line security/detect-object-injection
      const model = buildCvModel({
        profile, lang, variant,
        content: { ...c, skills: c.skills.map((g) => ({ group: g.group, items: resolveItems(g.items) })) },
      });
      out.push({ kind, variant, lang, model, gabarit: GABARITS[variant].id }); // eslint-disable-line security/detect-object-injection
    } else {
      out.push({ kind, variant, lang, model: buildLetterModel({ profile, content: content.letter[lang], offer, lang, dateIso }), gabarit: 'L' }); // eslint-disable-line security/detect-object-injection
    }
  }
  return out;
}

// Le style est à moi : celui d'une version de la veille est TOUJOURS le
// style par défaut de mes réglages, quoi qu'elle envoie.
export function withDefaultStyles(body, defaults = {}) {
  if (!body?.cv || typeof body.cv !== 'object') return body;
  const cv = {};
  for (const v of ['model_a', 'model_b']) {
    const pair = body.cv[v]; // eslint-disable-line security/detect-object-injection -- clés fixes
    if (!pair || typeof pair !== 'object') continue;
    cv[v] = {}; // eslint-disable-line security/detect-object-injection
    for (const lang of ['fr', 'en']) {
      if (pair[lang]) cv[v][lang] = { ...pair[lang], style: normalizeStyle(defaults[v], v) }; // eslint-disable-line security/detect-object-injection
    }
  }
  return { ...body, cv };
}

export function createGeneration(ownerId, offerRow, body) {
  return insertGeneration(ownerId, offerRow, withDefaultStyles(body, getSettings(ownerId).cv_style), { source: 'runner' });
}

// Version corrigée à la main : le contenu complet (4 CV + 2 lettres), repris
// d'une version précédente et modifié dans l'éditeur. Rendue avec le profil
// validé ACTUEL — corriger le profil puis réenregistrer suffit à réimprimer.
export function createOwnerGeneration(ownerId, offerRow, { base_generation_id: baseId, content } = {}) {
  const base = baseId ? db.prepare(`SELECT id FROM vie_generations WHERE id = ? AND owner_id = ? AND offer_id = ?`).get(String(baseId), ownerId, offerRow.id) : null;
  if (baseId && !base) throw new VieError('generation_not_found', 404);
  const profile = validatedProfile(ownerId);
  if (!profile) throw new VieError('profile_not_validated', 409);
  return insertGeneration(ownerId, offerRow, { ...content, profile_version: profile.version }, { source: 'owner', baseId: base?.id || null, review: true });
}

function insertGeneration(ownerId, offerRow, body, { source, baseId = null, review = false }) {
  const profile = validatedProfile(ownerId);
  if (!profile) throw new VieError('profile_not_validated', 409);
  if (body?.profile_version !== profile.version) throw new VieError('profile_version_mismatch', 409, { profile_version: profile.version });
  const offer = parseJson(offerRow.data, {});
  const { errors, warnings, content, fit } = validateGeneration({ profile, offer, body, mode: source });
  if (errors.length) throw new VieError('generation_invalid', 422, { errors: errors.slice(0, 50), warnings: warnings.slice(0, 50) });
  const templates = listTemplates(ownerId).current;
  const tplInfo = Object.fromEntries(Object.entries(GABARITS).map(([slot, g]) => {
    const tpl = templates[slot === 'standard' ? 'letter' : slot]; // eslint-disable-line security/detect-object-injection
    return [slot, { gabarit: `${g.id}-${g.version}`, original_version: tpl?.version ?? null, original_sha256: tpl?.sha256 ?? null }];
  }));
  const pagesState = hasActiveCredential(ownerId, 'converter') ? 'waiting_converter' : 'not_configured';
  const out = db.transaction(() => {
    const version = (db.prepare(`SELECT MAX(version) AS v FROM vie_generations WHERE offer_id = ?`).get(offerRow.id).v || 0) + 1;
    const id = uuid();
    db.prepare(`
      INSERT INTO vie_generations (id, owner_id, offer_id, version, profile_version, templates, content, validation, status, source, base_generation_id, review_state, review_requested_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'rendering', ?, ?, ?, ?)
    `).run(id, ownerId, offerRow.id, version, profile.version, JSON.stringify(tplInfo), JSON.stringify(content), JSON.stringify({ warnings, fit }),
      source, baseId, review ? 'requested' : 'none', review ? nowSec() : null);
    const ins = db.prepare(`INSERT INTO vie_documents (id, owner_id, generation_id, offer_id, kind, variant, lang, format, status, file_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const c of CONTENTS) {
      for (const format of FORMATS) {
        const name = documentFileName({ profile: profile.data, offer, ...c, format, version, date: new Date() });
        ins.run(uuid(), ownerId, id, offerRow.id, c.kind, c.variant, c.lang, format, format === 'pages' ? pagesState : 'pending', name);
      }
    }
    return { id, version };
  })();
  scheduleRender();
  return { generation_id: out.id, version: out.version, warnings };
}

// ── File de rendu (dans le processus, reprise au démarrage) ────────────────

let running = false;
let again = false;

export function scheduleRender() {
  if (running) { again = true; return; }
  running = true;
  setImmediate(async () => {
    try {
      do { again = false; await renderPending(); } while (again);
    } catch (e) {
      console.error('[vie] rendu interrompu :', e?.message);
    } finally {
      running = false;
    }
  });
}

export function verifyRendered(format, buf, model) {
  // Ce que le fichier doit contenir : nom et accroche sous la forme où le
  // gabarit les imprime (capitales du modèle A, « NOM PRÉNOM » du B).
  const expected = (model.kind === 'letter' ? [model.name, model.subject.split(' — ')[0]] : model.verify || [model.name, model.headline]).filter(Boolean);
  if (format === 'docx') {
    const z = readZip(buf);
    const xml = z.read('word/document.xml');
    const text = docxText(xml ? xml.toString('utf8') : '');
    const missing = expected.filter((e) => !text.includes(e));
    return { ok: !!xml && missing.length === 0, entries: z.names.length, missing };
  }
  const head = buf.subarray(0, 5).toString('latin1') === '%PDF-';
  const tail = buf.subarray(-1024).toString('latin1').includes('%%EOF');
  const pages = pdfPageCount(buf);
  const text = pdfText(buf).replace(/\s+/g, ' ');
  const missing = expected.filter((e) => !text.includes(e.replace(/\s+/g, ' ')));
  return { ok: head && tail && pages > 0 && missing.length === 0, pages, missing };
}

async function renderPending() {
  for (;;) {
    const doc = db.prepare(`SELECT * FROM vie_documents WHERE status = 'pending' AND format IN ('docx','pdf') ORDER BY created_at LIMIT 1`).get();
    if (!doc) return;
    const gen = db.prepare(`SELECT * FROM vie_generations WHERE id = ?`).get(doc.generation_id);
    const offerRow = db.prepare(`SELECT * FROM vie_offers WHERE id = ?`).get(doc.offer_id);
    const prof = db.prepare(`SELECT * FROM vie_profiles WHERE owner_id = ? AND version = ?`).get(doc.owner_id, gen.profile_version);
    let status = 'failed';
    let error = null;
    let fields = {};
    try {
      const offer = parseJson(offerRow.data, {});
      const date = new Date(gen.created_at * 1000);
      const all = modelsFor({ profile: parseJson(prof.data, {}), offer, content: parseJson(gen.content, {}), dateIso: date.toISOString().slice(0, 10) });
      const m = all.find((x) => x.kind === doc.kind && x.variant === doc.variant && x.lang === doc.lang);
      const title = doc.file_name.replace(/\.[a-z]+$/, '');
      // Échelle retenue à la validation (une page) ; à défaut, remesurée.
      const scale = parseJson(gen.validation, {}).fit?.[docKey(m)] || fitPage(m.model, m.gabarit).scale;
      const buf = doc.format === 'docx'
        ? renderDocx(m.model, { title, gabarit: m.gabarit, date, scale })
        : await renderPdf(m.model, { title, gabarit: m.gabarit, date, scale });
      const check = verifyRendered(doc.format, buf, m.model);
      if (!check.ok) throw new Error(`verification_failed:${check.missing?.join('|')}`);
      const stored = `${doc.id}.${doc.format}`;
      fs.writeFileSync(path.join(DOCS_DIR, stored), buf, { mode: 0o600 }); // eslint-disable-line security/detect-non-literal-fs-filename -- nom généré
      status = 'ready';
      fields = { stored_name: stored, size: buf.length, sha256: sha256(buf), validation: JSON.stringify(check) };
    } catch (e) {
      error = String(e?.message || 'render_failed').slice(0, 200);
      console.error('[vie] rendu en échec', doc.id, error);
    }
    db.prepare(`
      UPDATE vie_documents SET status = ?, stored_name = COALESCE(?, stored_name), size = COALESCE(?, size), sha256 = COALESCE(?, sha256),
        validation = COALESCE(?, validation), error = ?, attempts = attempts + 1, updated_at = strftime('%s','now') WHERE id = ?
    `).run(status, fields.stored_name ?? null, fields.size ?? null, fields.sha256 ?? null, fields.validation ?? null, error, doc.id);
    finishGenerationIfDone(doc.generation_id);
  }
}

export function finishGenerationIfDone(generationId) {
  const rows = db.prepare(`SELECT status FROM vie_documents WHERE generation_id = ? AND format IN ('docx','pdf')`).all(generationId);
  if (rows.some((r) => r.status === 'pending')) return;
  const ok = rows.every((r) => r.status === 'ready');
  const gen = db.prepare(`SELECT * FROM vie_generations WHERE id = ?`).get(generationId);
  if (gen.status !== 'rendering') return;
  db.transaction(() => {
    db.prepare(`UPDATE vie_generations SET status = ? WHERE id = ?`).run(ok ? 'ready' : 'partial', generationId);
    const latest = db.prepare(`SELECT id FROM vie_generations WHERE offer_id = ? ORDER BY version DESC LIMIT 1`).get(gen.offer_id);
    const t = db.prepare(`SELECT state FROM vie_tracking WHERE offer_id = ?`).get(gen.offer_id);
    if (ok && latest.id === generationId && (t?.state === 'new' || t?.state === 'shortlisted')) {
      emitEvent({ ownerId: gen.owner_id, type: 'documents_ready', offerIds: [gen.offer_id], path: offerPath(gen.offer_id), dedupKey: `documents_ready:${generationId}`, notBefore: nowSec() });
    }
  })();
}

export function resumeRendering() {
  const n = db.prepare(`SELECT COUNT(*) AS n FROM vie_documents WHERE status = 'pending'`).get().n;
  if (n) scheduleRender();
  return n;
}
