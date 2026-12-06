import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { emitEvent } from './events.js';
import { DOCS_DIR, listTemplates, validatedProfile } from './profile.js';
import { docxText, renderDocx } from './render/docx.js';
import { GABARITS, buildCvModel, buildLetterModel, modelText } from './render/model.js';
import { pdfPageCount, pdfText, renderPdf } from './render/pdf.js';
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

function normalizeCv(c) {
  return {
    headline: cleanStr(c?.headline, 140) || '',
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

function normalizeLetter(l) {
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
export function validateGeneration({ profile, offer, body }) {
  const errors = [];
  const warnings = [];
  const err = (code, where, detail) => errors.push({ code, where, ...(detail ? { detail } : {}) });
  const p = profile.data;
  const cv = {};
  const letter = {};
  for (const v of ['model_a', 'model_b']) {
    cv[v] = {}; // eslint-disable-line security/detect-object-injection -- clés fixes
    for (const lang of ['fr', 'en']) {
      const raw = body?.cv?.[v]?.[lang]; // eslint-disable-line security/detect-object-injection
      if (!raw) { err('missing_content', `cv.${v}.${lang}`); continue; }
      cv[v][lang] = normalizeCv(raw); // eslint-disable-line security/detect-object-injection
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
  const profileInterests = new Set((p.interests || []).map(fold));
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
    }
    const fr = cv[v].fr.experiences.map((e) => e.ref).join(','); // eslint-disable-line security/detect-object-injection
    const en = cv[v].en.experiences.map((e) => e.ref).join(','); // eslint-disable-line security/detect-object-injection
    if (fr !== en) warnings.push({ code: 'fr_en_mismatch', where: `cv.${v}` });
  }
  const a = new Set(cv.model_a.fr.experiences.map((e) => e.ref));
  const b = new Set(cv.model_b.fr.experiences.map((e) => e.ref));
  if (a.size !== b.size || [...a].some((x) => !b.has(x))) warnings.push({ code: 'models_differ', where: 'cv', detail: 'Les modèles A et B ne citent pas les mêmes expériences.' });

  for (const lang of ['fr', 'en']) {
    const l = letter[lang]; // eslint-disable-line security/detect-object-injection
    const w = `letter.${lang}`;
    if (l.paragraphs.length < 2) err('letter_too_short', w);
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
  // polices des documents.
  const bad = new Set();
  for (const m of modelsFor({ profile: p, offer, content, dateIso: '2026-01-01' })) for (const ch of unsupportedChars(modelText(m.model))) bad.add(ch);
  if (bad.size) err('unsupported_characters', 'documents', [...bad].join(' '));
  return { errors, warnings, content };
}

// Les six modèles de document d'une génération.
export function modelsFor({ profile, offer, content, dateIso }) {
  const resolveItems = (items, lang) => items.map((it) => it.label || it.ref);
  const out = [];
  for (const { kind, variant, lang } of CONTENTS) {
    if (kind === 'cv') {
      const c = content.cv[variant][lang]; // eslint-disable-line security/detect-object-injection
      const model = buildCvModel({
        profile, lang, variant,
        content: { ...c, skills: c.skills.map((g) => ({ group: g.group, items: resolveItems(g.items, lang) })), interests: resolveItems(c.interests, lang) },
      });
      out.push({ kind, variant, lang, model, gabarit: GABARITS[variant].id }); // eslint-disable-line security/detect-object-injection
    } else {
      out.push({ kind, variant, lang, model: buildLetterModel({ profile, content: content.letter[lang], offer, lang, dateIso }), gabarit: 'L' }); // eslint-disable-line security/detect-object-injection
    }
  }
  return out;
}

export function createGeneration(ownerId, offerRow, body) {
  const profile = validatedProfile(ownerId);
  if (!profile) throw new VieError('profile_not_validated', 409);
  if (body?.profile_version !== profile.version) throw new VieError('profile_version_mismatch', 409, { profile_version: profile.version });
  const offer = parseJson(offerRow.data, {});
  const { errors, warnings, content } = validateGeneration({ profile, offer, body });
  if (errors.length) throw new VieError('generation_invalid', 422, { errors: errors.slice(0, 50) });
  const templates = listTemplates(ownerId).current;
  const tplInfo = Object.fromEntries(Object.entries(GABARITS).map(([slot, g]) => {
    const tpl = templates[slot === 'standard' ? 'letter' : slot]; // eslint-disable-line security/detect-object-injection
    return [slot, { gabarit: `${g.id}-${g.version}`, original_version: tpl?.version ?? null, original_sha256: tpl?.sha256 ?? null }];
  }));
  const pagesState = hasActiveCredential(ownerId, 'converter') ? 'waiting_converter' : 'not_configured';
  const genId = db.transaction(() => {
    const version = (db.prepare(`SELECT MAX(version) AS v FROM vie_generations WHERE offer_id = ?`).get(offerRow.id).v || 0) + 1;
    const id = uuid();
    db.prepare(`INSERT INTO vie_generations (id, owner_id, offer_id, version, profile_version, templates, content, validation, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'rendering')`)
      .run(id, ownerId, offerRow.id, version, profile.version, JSON.stringify(tplInfo), JSON.stringify(content), JSON.stringify({ warnings }));
    const ins = db.prepare(`INSERT INTO vie_documents (id, owner_id, generation_id, offer_id, kind, variant, lang, format, status, file_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const c of CONTENTS) {
      for (const format of FORMATS) {
        const name = documentFileName({ profile: profile.data, offer, ...c, format, version, date: new Date() });
        ins.run(uuid(), ownerId, id, offerRow.id, c.kind, c.variant, c.lang, format, format === 'pages' ? pagesState : 'pending', name);
      }
    }
    return id;
  })();
  scheduleRender();
  return { generation_id: genId, warnings };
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
  const expected = [model.name, model.kind === 'letter' ? model.subject.split(' — ')[0] : model.headline].filter(Boolean);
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
      const buf = doc.format === 'docx' ? renderDocx(m.model, { title, gabarit: m.gabarit, date }) : await renderPdf(m.model, { title, gabarit: m.gabarit, date });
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
