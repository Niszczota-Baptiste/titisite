import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { UPLOADS_DIR } from '../uploads.js';
import { readZip } from './render/zip.js';
import { VieError, cleanList, cleanStr, parseJson, sha256, uuid } from './util.js';
import { safeExternalUrl } from './urls.js';
import { LEVELS, examIn, languageFacts } from './languages.js';

// Profil de référence professionnel et originaux des modèles.
//
// Le profil est la SEULE source des faits (employeurs, intitulés, dates,
// diplômes, niveaux de langue). Il est proposé (brouillon, par le propriétaire
// ou par l'automatisation qui lit les deux CV d'origine) puis VALIDÉ une fois
// par le propriétaire : seules les versions validées servent au score et aux
// documents. Les divergences entre anciennes versions (ex. un score de
// certification différent d'un CV à l'autre) sont listées et doivent être
// tranchées avant validation — jamais écrasées arbitrairement.
//
// Ce module n'accueille que des données PROFESSIONNELLES : aucune donnée de
// santé, de TCC ou d'un autre espace privé n'y entre, et rien n'en est lu.

export const VIE_DIR = path.join(UPLOADS_DIR, 'vie');
export const ORIGINALS_DIR = path.join(VIE_DIR, 'originals');
export const DOCS_DIR = path.join(VIE_DIR, 'documents');
for (const d of [ORIGINALS_DIR, DOCS_DIR]) fs.mkdirSync(d, { recursive: true }); // eslint-disable-line security/detect-non-literal-fs-filename -- chemins fixes sous UPLOADS_DIR

const ym = (v) => (typeof v === 'string' && /^\d{4}$|^\d{4}-\d{2}$/.test(v.trim()) ? v.trim() : null);
const id = (v, i, prefix) => (typeof v === 'string' && /^[a-z0-9-]{1,32}$/i.test(v) ? v : `${prefix}-${i + 1}`);

export function normalizeProfile(input) {
  if (!input || typeof input !== 'object') throw new VieError('profile_invalid');
  const idn = input.identity || {};
  const identity = {
    first_name: cleanStr(idn.first_name, 60), last_name: cleanStr(idn.last_name, 60),
    headline_fr: cleanStr(idn.headline_fr, 140), headline_en: cleanStr(idn.headline_en, 140),
  };
  if (!identity.first_name || !identity.last_name) throw new VieError('profile_identity_required', 422, { field: 'identity' });
  const c = input.contact || {};
  const contact = {
    email: cleanStr(c.email, 120), phone: cleanStr(c.phone, 40), city: cleanStr(c.city, 80),
    links: (Array.isArray(c.links) ? c.links : []).slice(0, 5)
      .map((l) => ({ label: cleanStr(l?.label, 40), url: safeExternalUrl(l?.url) })).filter((l) => l.url),
  };
  if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) throw new VieError('profile_email_invalid', 422, { field: 'contact.email' });
  const experiences = (Array.isArray(input.experiences) ? input.experiences : []).slice(0, 30).map((e, i) => ({
    id: id(e?.id, i, 'exp'), employer: cleanStr(e?.employer, 120), title_fr: cleanStr(e?.title_fr, 140), title_en: cleanStr(e?.title_en, 140),
    start: ym(e?.start), end: ym(e?.end), location: cleanStr(e?.location, 80), location_en: cleanStr(e?.location_en, 80), facts: cleanList(e?.facts, 20, 400),
  }));
  const education = (Array.isArray(input.education) ? input.education : []).slice(0, 20).map((e, i) => ({
    id: id(e?.id, i, 'edu'), school: cleanStr(e?.school, 140), degree_fr: cleanStr(e?.degree_fr, 160), degree_en: cleanStr(e?.degree_en, 160),
    start: ym(e?.start), end: ym(e?.end), location: cleanStr(e?.location, 80), location_en: cleanStr(e?.location_en, 80), facts: cleanList(e?.facts, 10, 300),
  }));
  for (const e of experiences) if (!e.employer || !(e.title_fr || e.title_en)) throw new VieError('profile_experience_incomplete', 422, { field: e.id });
  for (const e of education) if (!e.school || !(e.degree_fr || e.degree_en)) throw new VieError('profile_education_incomplete', 422, { field: e.id });
  const ids = [...experiences, ...education].map((e) => e.id);
  if (new Set(ids).size !== ids.length) throw new VieError('profile_duplicate_id');
  return {
    identity, contact, experiences, education,
    skills: (Array.isArray(input.skills) ? input.skills : []).slice(0, 12)
      .map((g) => ({ group: cleanStr(g?.group ?? g?.group_fr, 60), group_en: cleanStr(g?.group_en, 60), items: cleanList(g?.items, 30, 60) }))
      .filter((g) => g.group && g.items.length),
    languages: (Array.isArray(input.languages) ? input.languages : []).slice(0, 10).map(normalizeLanguage).filter((l) => l.code),
    certifications: (Array.isArray(input.certifications) ? input.certifications : []).slice(0, 12).map((x) => ({
      name: cleanStr(x?.name, 60), score: cleanStr(x?.score, 20), date: ym(x?.date),
    })).filter((x) => x.name),
    interests: (Array.isArray(input.interests) ? input.interests : []).slice(0, 10).map(normalizeInterest).filter(Boolean),
    forbidden_terms: cleanList(input.forbidden_terms, 30, 80),
    eligibility: { note: cleanStr(input.eligibility?.note, 400, { multiline: true }), checked_at: cleanStr(input.eligibility?.checked_at, 10) },
  };
}

// Langue : niveau choisi (`cefr`, liste fermée), certification (`exam`),
// texte libre hérité (`level`) et note privée (`evidence`, jamais imprimée).
// Sans `level`, il est déduit du choix pour que le score le lise comme avant.
function normalizeLanguage(l) {
  const cefr = LEVELS.includes(l?.cefr) ? l.cefr : null;
  const exam = cleanStr(l?.exam, 40) || null;
  const level = cleanStr(l?.level, 40) || (cefr ? (cefr === 'native' ? 'natif' : cefr) : null) || (exam && examIn(exam) ? exam : null);
  return {
    code: cleanStr(l?.code, 10)?.toLowerCase() || null, label_fr: cleanStr(l?.label_fr, 40), label_en: cleanStr(l?.label_en, 40),
    level, ...(cefr ? { cefr } : {}), ...(typeof l?.show_cefr === 'boolean' ? { show_cefr: l.show_cefr } : {}),
    ...(exam ? { exam } : {}), evidence: cleanStr(l?.evidence, 80),
  };
}

// Centre d'intérêt bilingue ; une chaîne seule (format d'avant) est le libellé
// français.
function normalizeInterest(x) {
  if (typeof x === 'string') { const fr = cleanStr(x, 60); return fr ? { label_fr: fr, label_en: null } : null; }
  const fr = cleanStr(x?.label_fr ?? x?.fr, 60);
  const en = cleanStr(x?.label_en ?? x?.en, 60);
  return fr || en ? { label_fr: fr || en, label_en: en } : null;
}

function normalizeDivergences(list) {
  return (Array.isArray(list) ? list : []).slice(0, 50).map((d) => ({
    field: cleanStr(d?.field, 80) || 'champ',
    values: (Array.isArray(d?.values) ? d.values : []).slice(0, 4).map((v) => ({ source: cleanStr(v?.source, 40), value: cleanStr(v?.value, 300) })),
    resolution: cleanStr(d?.resolution, 300),
  }));
}

// `language_facts` : ce que le moteur comprend de chaque langue saisie (niveau
// normalisé, certification) — le formulaire s'en sert pour présélectionner les
// listes d'une saisie en texte libre.
const rowOut = (r) => {
  if (!r) return r;
  const data = parseJson(r.data, null);
  return {
    version: r.version, status: r.status, data, divergences: parseJson(r.divergences, []),
    source: r.source, validated_at: r.validated_at, created_at: r.created_at,
    language_facts: (data?.languages || []).map(languageFacts),
  };
};

export function validatedProfile(ownerId) {
  return rowOut(db.prepare(`SELECT * FROM vie_profiles WHERE owner_id = ? AND status = 'validated' ORDER BY version DESC LIMIT 1`).get(ownerId));
}

export function profileState(ownerId) {
  const draft = db.prepare(`SELECT * FROM vie_profiles WHERE owner_id = ? AND status = 'draft' ORDER BY version DESC LIMIT 1`).get(ownerId);
  const history = db.prepare(`SELECT version, status, source, validated_at, created_at FROM vie_profiles WHERE owner_id = ? ORDER BY version DESC LIMIT 20`).all(ownerId);
  return { validated: validatedProfile(ownerId), draft: rowOut(draft), history };
}

// Un seul brouillon à la fois, modifié sur place ; la validation le fige.
export function saveDraft(ownerId, { data, divergences, source = 'owner' }) {
  const profile = normalizeProfile(data);
  const divs = normalizeDivergences(divergences);
  return db.transaction(() => {
    const draft = db.prepare(`SELECT id, version FROM vie_profiles WHERE owner_id = ? AND status = 'draft' ORDER BY version DESC LIMIT 1`).get(ownerId);
    if (draft) {
      db.prepare(`UPDATE vie_profiles SET data = ?, divergences = ?, source = ? WHERE id = ?`)
        .run(JSON.stringify(profile), JSON.stringify(divs), source, draft.id);
      return draft.version;
    }
    const v = (db.prepare(`SELECT MAX(version) AS v FROM vie_profiles WHERE owner_id = ?`).get(ownerId).v || 0) + 1;
    db.prepare(`INSERT INTO vie_profiles (owner_id, version, status, data, divergences, source) VALUES (?, ?, 'draft', ?, ?, ?)`)
      .run(ownerId, v, JSON.stringify(profile), JSON.stringify(divs), source);
    return v;
  })();
}

export function validateDraft(ownerId, version) {
  const draft = db.prepare(`SELECT * FROM vie_profiles WHERE owner_id = ? AND status = 'draft' AND version = ?`).get(ownerId, version);
  if (!draft) throw new VieError('draft_not_found', 404);
  const open = parseJson(draft.divergences, []).filter((d) => !d.resolution);
  if (open.length) throw new VieError('divergences_unresolved', 422, { fields: open.map((d) => d.field) });
  db.prepare(`UPDATE vie_profiles SET status = 'validated', validated_at = strftime('%s','now') WHERE id = ?`).run(draft.id);
  return validatedProfile(ownerId);
}

// Ce que l'automatisation a le droit de lire : le profil validé SANS les
// coordonnées (injectées au rendu) ni la note d'éligibilité.
export function profileForRunner(p) {
  if (!p) return null;
  const { contact: _c, eligibility: _e, ...rest } = p.data;
  return { version: p.version, validated_at: p.validated_at, data: rest };
}

// ── Originaux (modèle A, modèle B, lettre de référence) ─────────────────────

export const TEMPLATE_SLOTS = ['model_a', 'model_b', 'letter'];
const ORIGINAL_MAX = 15 * 1024 * 1024;

// Reconnaît un fichier à ses OCTETS, jamais à son nom.
export function sniffOriginal(buf) {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) {
    const z = readZip(buf);
    if (z.has('word/document.xml')) return { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    if (z.has('Index/Document.iwa') || z.has('Index.zip')) return { ext: 'pages', mime: 'application/vnd.apple.pages' };
    return null;
  }
  const text = buf.toString('utf8');
  if (!text.includes('\u0000') && !text.includes('�')) return { ext: 'txt', mime: 'text/plain; charset=utf-8' };
  return null;
}

export function storeOriginal(ownerId, slot, { buffer, originalName, note }) {
  if (!TEMPLATE_SLOTS.includes(slot)) throw new VieError('invalid_slot', 404);
  if (!buffer?.length) throw new VieError('file_required');
  if (buffer.length > ORIGINAL_MAX) throw new VieError('file_too_large', 413);
  let kind;
  try { kind = sniffOriginal(buffer); } catch { kind = null; }
  if (!kind) throw new VieError('unsupported_file', 415);
  const stored = `${uuid()}.${kind.ext}`;
  fs.writeFileSync(path.join(ORIGINALS_DIR, stored), buffer, { flag: 'wx', mode: 0o600 }); // eslint-disable-line security/detect-non-literal-fs-filename -- nom généré
  const v = (db.prepare(`SELECT MAX(version) AS v FROM vie_templates WHERE owner_id = ? AND slot = ?`).get(ownerId, slot).v || 0) + 1;
  db.prepare(`INSERT INTO vie_templates (owner_id, slot, version, original_name, stored_name, mime, size, sha256, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(ownerId, slot, v, cleanStr(originalName, 120) || `${slot}.${kind.ext}`, stored, kind.mime, buffer.length, sha256(buffer), cleanStr(note, 300) || '');
  return listTemplates(ownerId);
}

export function listTemplates(ownerId) {
  const rows = db.prepare(`SELECT id, slot, version, original_name, mime, size, sha256, note, created_at FROM vie_templates WHERE owner_id = ? ORDER BY slot, version DESC`).all(ownerId);
  const current = {};
  for (const r of rows) if (!current[r.slot]) current[r.slot] = r; // eslint-disable-line security/detect-object-injection -- slot vient de la base
  return { current, history: rows };
}

export function templateFile(ownerId, id) {
  const r = db.prepare(`SELECT * FROM vie_templates WHERE id = ? AND owner_id = ?`).get(id, ownerId);
  if (!r) return null;
  return { row: r, path: path.join(ORIGINALS_DIR, r.stored_name) };
}
