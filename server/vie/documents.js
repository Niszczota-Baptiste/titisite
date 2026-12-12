import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { hasActiveCredential } from './access.js';
import { DOCS_DIR, validatedProfile } from './profile.js';
import { GABARITS } from './render/model.js';
import { ZipError, readZip, zipBuffers } from './render/zip.js';
import { bundleName } from './naming.js';
import { VieError, nowSec, parseJson, sha256 } from './util.js';
import { CONTENTS } from './generation.js';
import { reviewOut } from './review.js';

// Documents rendus : manifeste, téléchargements (fichier seul ou ZIP privé),
// et file du convertisseur Pages (Mac du propriétaire).
//
// Rien n'est servi sans la session du propriétaire (ou, pour le .docx source
// d'une conversion, sans l'accès de service `converter` qui a pris le travail).
// Aucun lien permanent : chaque téléchargement repasse par les gardes.

export const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  pages: 'application/vnd.apple.pages',
  zip: 'application/zip',
};
const PAGES_MAX = 40 * 1024 * 1024;
const LEASE_SEC = 10 * 60;
const MAX_CONVERT_ATTEMPTS = 3;

const docOut = (d) => ({
  id: d.id, kind: d.kind, variant: d.variant, lang: d.lang, format: d.format, status: d.status,
  file_name: d.file_name, size: d.size, sha256: d.sha256, error: d.status === 'failed' ? d.error : null, updated_at: d.updated_at,
});

export function generationsFor(ownerId, offerId) {
  const gens = db.prepare(`SELECT * FROM vie_generations WHERE offer_id = ? AND owner_id = ? ORDER BY version DESC`).all(offerId, ownerId);
  return gens.map((g) => ({
    id: g.id, version: g.version, profile_version: g.profile_version, status: g.status, created_at: g.created_at,
    source: g.source || 'runner', base_generation_id: g.base_generation_id || null, review: reviewOut(g),
    fit: parseJson(g.validation, {}).fit || null,
    templates: parseJson(g.templates, {}), warnings: parseJson(g.validation, {}).warnings || [],
    documents: db.prepare(`SELECT * FROM vie_documents WHERE generation_id = ? ORDER BY kind DESC, variant, lang, format`).all(g.id).map(docOut),
  }));
}

// Manifeste : matrice des 18 cases (6 contenus × 3 formats), empreintes,
// versions du profil et des gabarits. Il décrit, il ne contient aucun texte.
export function manifest(ownerId, generationId) {
  const g = db.prepare(`SELECT * FROM vie_generations WHERE id = ? AND owner_id = ?`).get(generationId, ownerId);
  if (!g) return null;
  const docs = db.prepare(`SELECT * FROM vie_documents WHERE generation_id = ?`).all(g.id);
  const offer = parseJson(db.prepare(`SELECT data FROM vie_offers WHERE id = ?`).get(g.offer_id)?.data, {});
  return {
    schema: 'vie-manifest/1',
    generation: { id: g.id, version: g.version, status: g.status, created_at: new Date(g.created_at * 1000).toISOString() },
    offer: { id: g.offer_id, title: offer.title, company: offer.company?.name, reference: offer.reference || null, country: offer.country },
    profile_version: g.profile_version,
    gabarits: Object.fromEntries(Object.entries(GABARITS).map(([k, v]) => [k, `${v.id}-${v.version}`])),
    templates: parseJson(g.templates, {}),
    warnings: parseJson(g.validation, {}).warnings || [],
    matrix: CONTENTS.map((c) => ({
      ...c,
      formats: Object.fromEntries(['docx', 'pdf', 'pages'].map((f) => {
        const d = docs.find((x) => x.kind === c.kind && x.variant === c.variant && x.lang === c.lang && x.format === f);
        return [f, d ? { status: d.status, file_name: d.file_name, size: d.size, sha256: d.sha256 } : null];
      })),
    })),
  };
}

// ── Téléchargements ─────────────────────────────────────────────────────────

const CHOICES = {
  model: { a: ['model_a'], b: ['model_b'], both: ['model_a', 'model_b'] },
  lang: { fr: ['fr'], en: ['en'], both: ['fr', 'en'] },
  format: { docx: ['docx'], pdf: ['pdf'], pages: ['pages'], all: ['docx', 'pdf', 'pages'] },
  content: { cv: ['cv'], letter: ['cover_letter'], both: ['cv', 'cover_letter'] },
};

export function parseSelection(q) {
  const out = {};
  for (const [k, table] of Object.entries(CHOICES)) {
    const v = String(q?.[k] ?? 'both').toLowerCase(); // eslint-disable-line security/detect-object-injection -- clés fixes
    const def = k === 'format' ? 'all' : 'both';
    const key = Object.hasOwn(table, v) ? v : (q?.[k] === undefined ? def : null); // eslint-disable-line security/detect-object-injection
    if (!key) throw new VieError('invalid_selection', 422, { field: k });
    out[k] = table[key]; // eslint-disable-line security/detect-object-injection
  }
  return out;
}

// Choix de la génération : celle qui a été ENVOYÉE si l'offre est marquée
// envoyée (sauf demande explicite), sinon la plus récente.
export function pickGeneration(ownerId, offerId, requested) {
  if (requested) {
    const g = db.prepare(`SELECT * FROM vie_generations WHERE id = ? AND offer_id = ? AND owner_id = ?`).get(String(requested), offerId, ownerId);
    if (!g) throw new VieError('generation_not_found', 404);
    return g;
  }
  const t = db.prepare(`SELECT applied_generation_id FROM vie_tracking WHERE offer_id = ?`).get(offerId);
  if (t?.applied_generation_id) {
    const g = db.prepare(`SELECT * FROM vie_generations WHERE id = ?`).get(t.applied_generation_id);
    if (g) return g;
  }
  const g = db.prepare(`SELECT * FROM vie_generations WHERE offer_id = ? AND owner_id = ? ORDER BY version DESC LIMIT 1`).get(offerId, ownerId);
  if (!g) throw new VieError('no_documents', 404);
  return g;
}

// Plan de téléchargement : ce qui est demandé, ce qui est prêt, ce qui manque.
// La lettre n'a qu'une variante : la choisir avec « les deux modèles » ne la
// duplique pas.
export function planDownload(generation, sel) {
  const docs = db.prepare(`SELECT * FROM vie_documents WHERE generation_id = ?`).all(generation.id);
  const wanted = [];
  for (const kind of sel.content) {
    const variants = kind === 'cv' ? sel.model : ['standard'];
    for (const variant of variants) {
      for (const lang of sel.lang) {
        for (const format of sel.format) wanted.push({ kind, variant, lang, format });
      }
    }
  }
  const ready = [];
  const missing = [];
  for (const w of wanted) {
    const d = docs.find((x) => x.kind === w.kind && x.variant === w.variant && x.lang === w.lang && x.format === w.format);
    if (d && d.status === 'ready' && d.stored_name) ready.push(d);
    else missing.push({ ...w, status: d?.status || 'absent' });
  }
  return { generation_id: generation.id, version: generation.version, requested: wanted.length, ready, missing };
}

export function planOut(plan) {
  return {
    generation_id: plan.generation_id, version: plan.version, requested: plan.requested,
    ready: plan.ready.map((d) => ({ id: d.id, file_name: d.file_name, kind: d.kind, variant: d.variant, lang: d.lang, format: d.format, size: d.size })),
    missing: plan.missing,
  };
}

function readStored(d) {
  const buf = fs.readFileSync(path.join(DOCS_DIR, d.stored_name)); // eslint-disable-line security/detect-non-literal-fs-filename -- nom généré, lu en base
  if (sha256(buf) !== d.sha256) throw new VieError('integrity_error', 500);
  return buf;
}

// Contenu à envoyer : un fichier seul tel quel, sinon un ZIP construit à la
// volée (jamais stocké, jamais d'URL).
export function buildDownload(ownerId, offerRow, plan) {
  if (!plan.ready.length) throw new VieError('nothing_ready', 409, { plan: planOut(plan) });
  if (plan.ready.length === 1) {
    const d = plan.ready[0];
    return { name: d.file_name, mime: MIME[d.format], body: readStored(d) };
  }
  const profile = validatedProfile(ownerId)?.data || {};
  const offer = parseJson(offerRow.data, {});
  const gen = db.prepare(`SELECT created_at FROM vie_generations WHERE id = ?`).get(plan.generation_id);
  const date = new Date(gen.created_at * 1000);
  const body = zipBuffers(plan.ready.map((d) => ({ name: d.file_name, data: readStored(d), store: true })), { date });
  return { name: bundleName({ profile, offer, version: plan.version, date }), mime: MIME.zip, body };
}

export function documentById(ownerId, docId) {
  if (typeof docId !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(docId)) return null;
  const d = db.prepare(`SELECT * FROM vie_documents WHERE id = ? AND owner_id = ?`).get(docId, ownerId);
  if (!d || d.status !== 'ready' || !d.stored_name) return null;
  return { name: d.file_name, mime: MIME[d.format], body: readStored(d) };
}

// En-têtes d'un téléchargement privé : pièce jointe, nom ASCII (garanti par
// naming.js), aucun cache, aucun reniflage de type.
export function sendFile(res, { name, mime, body }) {
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', body.length);
  res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.end(body);
}

// ── Convertisseur Pages ─────────────────────────────────────────────────────
//
// Le .pages natif n'est produit QUE par Pages (Mac du propriétaire, script
// scripts/vie-pages-converter.mjs). Le serveur vérifie que ce qu'il reçoit est
// bien un paquet Pages (archive contenant Index/Document.iwa) — un .docx
// renommé est refusé. Sans convertisseur actif, l'état affiché est « Pages
// natif : non configuré », jamais « prêt ».

// Recalcule l'état des cases Pages après création / révocation d'un accès
// convertisseur.
export function syncPagesState(ownerId) {
  if (hasActiveCredential(ownerId, 'converter')) {
    db.prepare(`UPDATE vie_documents SET status = 'waiting_converter', updated_at = strftime('%s','now') WHERE owner_id = ? AND format = 'pages' AND status = 'not_configured'`).run(ownerId);
  } else {
    db.prepare(`UPDATE vie_documents SET status = 'not_configured', lease_until = NULL, lease_holder = NULL, updated_at = strftime('%s','now') WHERE owner_id = ? AND format = 'pages' AND status IN ('waiting_converter','converting')`).run(ownerId);
  }
}

const sourceOf = (d) => db.prepare(`SELECT * FROM vie_documents WHERE generation_id = ? AND kind = ? AND variant = ? AND lang = ? AND format = 'docx'`)
  .get(d.generation_id, d.kind, d.variant, d.lang);

export function claimJobs(credential, max = 4) {
  const now = nowSec();
  return db.transaction(() => {
    const rows = db.prepare(`
      SELECT p.* FROM vie_documents p
      JOIN vie_documents s ON s.generation_id = p.generation_id AND s.kind = p.kind AND s.variant = p.variant AND s.lang = p.lang AND s.format = 'docx' AND s.status = 'ready'
      WHERE p.owner_id = ? AND p.format = 'pages'
        AND (p.status = 'waiting_converter' OR (p.status = 'converting' AND p.lease_until < ?))
      ORDER BY p.created_at LIMIT ?
    `).all(credential.owner_id, now, Math.min(Math.max(1, max), 10));
    const upd = db.prepare(`UPDATE vie_documents SET status = 'converting', lease_until = ?, lease_holder = ?, updated_at = ? WHERE id = ?`);
    return rows.map((p) => {
      upd.run(now + LEASE_SEC, credential.id, now, p.id);
      const s = sourceOf(p);
      return { job_id: p.id, file_name: p.file_name, source_sha256: s.sha256, source_size: s.size, lease_until: now + LEASE_SEC };
    });
  })();
}

function leasedJob(credential, jobId) {
  if (typeof jobId !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(jobId)) return null;
  const d = db.prepare(`SELECT * FROM vie_documents WHERE id = ? AND owner_id = ? AND format = 'pages'`).get(jobId, credential.owner_id);
  if (!d || d.status !== 'converting' || d.lease_holder !== credential.id || d.lease_until < nowSec()) return null;
  return d;
}

export function jobSource(credential, jobId) {
  const d = leasedJob(credential, jobId);
  if (!d) throw new VieError('job_not_leased', 409);
  const s = sourceOf(d);
  return { name: s.file_name, mime: MIME.docx, body: readStored(s) };
}

// Ce qui fait un vrai document Pages : une archive (paquet zippé) qui contient
// Index/Document.iwa (format iWork 2013+), ou l'ancien Index.zip. Un .docx
// (word/document.xml) est refusé explicitement.
export function verifyPages(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 100) return { ok: false, reason: 'empty' };
  if (buf.length > PAGES_MAX) return { ok: false, reason: 'too_large' };
  let z;
  try { z = readZip(buf, { maxEntries: 5000, maxTotal: 400 * 1024 * 1024, maxRatio: 400 }); } catch (e) {
    return { ok: false, reason: e instanceof ZipError ? e.message : 'not_zip' };
  }
  if (z.has('word/document.xml') || z.has('[Content_Types].xml')) return { ok: false, reason: 'docx_renamed' };
  if (!z.has('Index/Document.iwa') && !z.has('Index.zip')) return { ok: false, reason: 'not_pages_package' };
  return { ok: true, entries: z.names.length, iwa: z.names.filter((n) => n.endsWith('.iwa')).length };
}

export function storeJobResult(credential, jobId, buf, declaredSha) {
  const d = leasedJob(credential, jobId);
  if (!d) throw new VieError('job_not_leased', 409);
  if (typeof declaredSha !== 'string' || declaredSha.toLowerCase() !== sha256(buf)) throw new VieError('hash_mismatch', 422);
  const check = verifyPages(buf);
  if (!check.ok) {
    failJob(credential, jobId, `invalid_result:${check.reason}`);
    throw new VieError('invalid_pages', 422, { reason: check.reason });
  }
  const stored = `${d.id}.pages`;
  fs.writeFileSync(path.join(DOCS_DIR, stored), buf, { mode: 0o600 }); // eslint-disable-line security/detect-non-literal-fs-filename -- nom généré
  db.prepare(`
    UPDATE vie_documents SET status = 'ready', stored_name = ?, size = ?, sha256 = ?, validation = ?, error = NULL,
      lease_until = NULL, lease_holder = NULL, attempts = attempts + 1, updated_at = strftime('%s','now') WHERE id = ?
  `).run(stored, buf.length, sha256(buf), JSON.stringify({ ...check, converter: credential.name || `#${credential.id}` }), d.id);
  return { job_id: d.id, status: 'ready' };
}

export function failJob(credential, jobId, reason) {
  const d = leasedJob(credential, jobId);
  if (!d) throw new VieError('job_not_leased', 409);
  const attempts = d.attempts + 1;
  const status = attempts >= MAX_CONVERT_ATTEMPTS ? 'failed' : 'waiting_converter';
  db.prepare(`UPDATE vie_documents SET status = ?, error = ?, attempts = ?, lease_until = NULL, lease_holder = NULL, updated_at = strftime('%s','now') WHERE id = ?`)
    .run(status, String(reason || 'conversion_failed').replace(/[^\w:.-]/g, '_').slice(0, 120), attempts, d.id);
  return { job_id: d.id, status };
}

export function converterState(ownerId) {
  const cred = db.prepare(`SELECT id, name, last_used_at FROM vie_credentials WHERE owner_id = ? AND kind = 'converter' AND revoked_at IS NULL ORDER BY last_used_at DESC LIMIT 1`).get(ownerId);
  const counts = Object.fromEntries(db.prepare(`SELECT status, COUNT(*) AS n FROM vie_documents WHERE owner_id = ? AND format = 'pages' GROUP BY status`).all(ownerId).map((r) => [r.status, r.n]));
  return { configured: !!cred, name: cred?.name || null, last_seen_at: cred?.last_used_at || null, counts };
}
