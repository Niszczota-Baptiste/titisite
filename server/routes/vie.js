import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import multer from 'multer';
import { requireAuth } from '../auth.js';
import {
  createCredential, createPairingCode, listCredentials, listDevices, privateHeaders, redeemPairingCode, requireCredential,
  requireDevice, requireVieHeader, requireVieOwner, revokeCredential, revokeDevice,
} from '../vie/access.js';
import {
  buildDownload, claimJobs, converterState, documentById, failJob, generationsFor, jobSource, manifest, parseSelection,
  pickGeneration, planDownload, planOut, sendFile, storeJobResult, syncPagesState,
} from '../vie/documents.js';
import { createGeneration, createOwnerGeneration } from '../vie/generation.js';
import { autoCheck, editorState, previewDocument } from '../vie/editor.js';
import { requestReview, reviewOut, storeReview } from '../vie/review.js';
import { emitSync } from '../vie/events.js';
import {
  FILTERS, getOfferRow, importOffer, listOffers, normalizeImport, offerView, overview, recordCheck, stats,
} from '../vie/offers.js';
import {
  ackEvent, deliveryStats, emitTest, eventForDevice, feed, setPushTarget,
} from '../vie/notify.js';
import {
  TEMPLATE_SLOTS, listTemplates, profileState, saveDraft, storeOriginal, templateFile, validateDraft,
} from '../vie/profile.js';
import { PHOTO_MAX, readPhoto, storePhoto } from '../vie/photo.js';
import { pushProvider } from '../vie/push.js';
import { reminderState } from '../vie/reminder.js';
import { finishRun, idempotent, listRuns, runnerContext, startRun } from '../vie/runner.js';
import { getSettings, localDateIn, updateSettings } from '../vie/settings.js';
import { OPEN_STATES, applyTracking, runnerState } from '../vie/tracking.js';
import { VieError, cleanStr, nowSec } from '../vie/util.js';
import { db } from '../db.js';

// Mes V.I.E. — API privée. Quatre portes, quatre gardes, aucune ne passe par
// une autre :
//
//   /api/vie/runner/*     veille Claude     jeton de service `runner`
//   /api/vie/converter/*  Mac + Pages       jeton de service `converter`
//   /api/vie/mobile/*     Mon Focus         jeton d'appareil (sauf /pair)
//   /api/vie/*            moi, navigateur   session + propriétaire + X-Vie-Request
//
// Toutes les réponses : `Cache-Control: private, no-store` et `X-Robots-Tag:
// noindex`. Les erreurs ne renvoient qu'un code, jamais un contenu.

export const vieRouter = Router();
vieRouter.use(privateHeaders);

const h = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (e) {
    if (e instanceof VieError) return res.status(e.status).json({ error: e.code, ...e.extra });
    if (e?.status === 422 && e.message === 'invalid_kind') return res.status(422).json({ error: 'invalid_kind' });
    return next(e);
  }
};

const limiter = (max, windowMs = 60_000, error = 'rate_limited') => rateLimit({
  windowMs, max, standardHeaders: true, legacyHeaders: false, message: { error },
});
const idParam = (v) => (typeof v === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(v) ? v : null);
const intParam = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);

// ── Veille (automatisation Claude) ─────────────────────────────────────────

const runner = Router();
runner.use(limiter(300), requireCredential('runner'));

runner.get('/context', h((req, res) => res.json(runnerContext(req.vieOwnerId))));

runner.get('/templates/:id/file', h((req, res) => {
  const id = intParam(req.params.id);
  const t = id && templateFile(req.vieOwnerId, id);
  if (!t) return res.status(404).json({ error: 'not_found' });
  const ext = t.row.stored_name.split('.').pop();
  return sendFile(res, { name: `original_${t.row.slot}_v${t.row.version}.${ext}`, mime: t.row.mime, body: fs.readFileSync(t.path) }); // eslint-disable-line security/detect-non-literal-fs-filename -- chemin généré, lu en base
}));

runner.post('/runs', idempotent(h((req, res) => res.status(201).json(startRun(req.vieOwnerId, req.credential.id, req.body)))));
runner.patch('/runs/:id', idempotent(h((req, res) => res.json(finishRun(req.vieOwnerId, req.params.id, req.body)))));

runner.post('/offers', idempotent(h((req, res) => {
  const runId = typeof req.body?.run_id === 'string' && db.prepare(`SELECT id FROM vie_runs WHERE id = ? AND owner_id = ?`).get(req.body.run_id, req.vieOwnerId)?.id;
  const out = importOffer(req.vieOwnerId, normalizeImport(req.body), { runId: runId || null });
  return res.status(out.created ? 201 : 200).json(out);
})));

runner.post('/offers/:id/check', idempotent(h((req, res) => res.json(recordCheck(req.vieOwnerId, req.params.id, req.body)))));

runner.put('/profile-draft', idempotent(h((req, res) => {
  const version = saveDraft(req.vieOwnerId, { data: req.body?.data, divergences: req.body?.divergences, source: 'runner' });
  return res.json({ draft_version: version });
})));

runner.post('/offers/:id/generations', idempotent(h((req, res) => {
  const row = getOfferRow(req.vieOwnerId, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  // Une candidature envoyée (et sa suite) ou une offre que j'ai écartée ne se
  // réadapte pas par l'automate : les fichiers envoyés restent ceux de la
  // version envoyée.
  const t = db.prepare(`SELECT state FROM vie_tracking WHERE offer_id = ?`).get(row.id);
  if (t && !OPEN_STATES.includes(t.state)) return res.status(409).json({ error: 'offer_closed', state: runnerState(t.state) });
  return res.status(201).json(createGeneration(req.vieOwnerId, row, req.body));
})));

runner.get('/generations/:id', h((req, res) => {
  const g = db.prepare(`SELECT id, offer_id, version, status FROM vie_generations WHERE id = ? AND owner_id = ?`).get(String(req.params.id), req.vieOwnerId);
  if (!g) return res.status(404).json({ error: 'not_found' });
  const docs = db.prepare(`SELECT kind, variant, lang, format, status, error FROM vie_documents WHERE generation_id = ?`).all(g.id);
  return res.json({ ...g, documents: docs });
}));

// Relecture d'une version « à vérifier » : contenu, annonce et contrôle
// automatique ; puis l'avis. Jamais de coordonnées (injectées au rendu).
runner.get('/generations/:id/review-material', h((req, res) => {
  const g = db.prepare(`SELECT * FROM vie_generations WHERE id = ? AND owner_id = ?`).get(String(req.params.id), req.vieOwnerId);
  if (!g) return res.status(404).json({ error: 'not_found' });
  const offer = JSON.parse(db.prepare(`SELECT data FROM vie_offers WHERE id = ?`).get(g.offer_id)?.data || '{}');
  return res.json({
    generation: { id: g.id, offer_id: g.offer_id, version: g.version, source: g.source || 'runner', profile_version: g.profile_version, base_generation_id: g.base_generation_id || null },
    review: reviewOut(g),
    offer,
    content: JSON.parse(g.content || '{}'),
    warnings: JSON.parse(g.validation || '{}').warnings || [],
    auto_check: autoCheck(req.vieOwnerId, g, offer),
  });
}));

runner.post('/generations/:id/review', idempotent(h((req, res) => res.json(storeReview(req.vieOwnerId, req.params.id, req.body)))));

vieRouter.use('/runner', runner);

// ── Convertisseur Pages (Mac du propriétaire) ──────────────────────────────

const converter = Router();
converter.use(limiter(120), requireCredential('converter'));
converter.get('/ping', (req, res) => res.json({ ok: true, contract: 'vie-converter/1' }));
converter.post('/jobs/claim', h((req, res) => res.json({ jobs: claimJobs(req.credential, Number(req.body?.max) || 4) })));
converter.get('/jobs/:id/source', h((req, res) => sendFile(res, jobSource(req.credential, req.params.id))));
converter.put('/jobs/:id/result', express.raw({ type: 'application/octet-stream', limit: '40mb' }), h((req, res) => {
  if (!Buffer.isBuffer(req.body)) return res.status(415).json({ error: 'octet_stream_required' });
  return res.json(storeJobResult(req.credential, req.params.id, req.body, req.get('X-Content-SHA256')));
}));
converter.post('/jobs/:id/fail', h((req, res) => res.json(failJob(req.credential, req.params.id, cleanStr(req.body?.reason, 120)))));
vieRouter.use('/converter', converter);

// ── Mon Focus (appareil associé) ───────────────────────────────────────────

const mobile = Router();
mobile.use(limiter(120));

// Association : code court affiché par la session web, échangé une seule fois.
mobile.post('/pair', limiter(10, 15 * 60_000, 'pair_rate_limited'), h((req, res) => {
  const r = redeemPairingCode(req.body?.code, { name: cleanStr(req.body?.name, 60), platform: req.body?.platform, appVersion: cleanStr(req.body?.app_version, 30) });
  if (!r) return res.status(400).json({ error: 'invalid_code' });
  const p = pushProvider();
  return res.status(201).json({ device_token: r.token, device_id: r.device_id, push: { provider: p.configured ? p.name : 'none' } });
}));

mobile.use(requireDevice);

mobile.get('/summary', h((req, res) => {
  const ownerId = req.vieOwnerId;
  const o = overview(ownerId);
  const settings = getSettings(ownerId);
  const localDate = localDateIn(settings.reminder_tz);
  const next = listOffers(ownerId, { filter: 'a-traiter' }).slice(0, 5).map((v) => ({
    id: v.id, path: `/vie/${v.id}`, title: v.title, company: v.company?.name || null, country: v.country, city: v.city,
    deadline: v.dates?.deadline || null, documents: v.documents.label, documents_ready: v.documents.state === 'ready', state: v.tracking?.state,
  }));
  const p = pushProvider();
  res.json({
    server_time: nowSec(), local_date: localDate,
    counts: { to_apply: o.counts.to_apply, ready: o.counts.ready, preparing: o.counts.preparing, new: o.counts.new },
    next,
    last_run: o.last_run ? { status: o.last_run.status, started_at: o.last_run.started_at, finished_at: o.last_run.finished_at } : null,
    reminder: (({ enabled, time, tz, next_at }) => ({ enabled, time, tz, next_at }))(reminderState(ownerId)),
    lockscreen_detail: settings.lockscreen_detail,
    push: { provider: p.configured ? p.name : 'none', state: req.device.push_state },
    paths: { list: '/vie', to_apply: '/vie?filtre=a-traiter', settings: '/vie/reglages' },
  });
}));

mobile.get('/feed', h((req, res) => res.json(feed(req.device, intParam(req.query.since)))));

mobile.get('/events/:id', h((req, res) => {
  const ev = eventForDevice(req.device, req.params.id);
  if (!ev) return res.status(404).json({ error: 'not_found' });
  return res.json(ev);
}));

mobile.post('/events/:id/ack', h((req, res) => res.json(ackEvent(req.device, req.params.id, req.body?.state))));
mobile.put('/push-target', h((req, res) => res.json(setPushTarget(req.device, { provider: req.body?.provider ?? null, token: req.body?.token }))));
mobile.post('/unpair', h((req, res) => {
  revokeDevice(req.vieOwnerId, req.device.id);
  return res.json({ ok: true });
}));

vieRouter.use('/mobile', mobile);

// ── Propriétaire (navigateur) ──────────────────────────────────────────────

const owner = Router();
owner.use(requireAuth, requireVieOwner, requireVieHeader);

const uploadOriginal = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 4 } });

owner.get('/overview', h((req, res) => {
  const ownerId = req.vieOwnerId;
  const prof = profileState(ownerId);
  res.json({
    ...overview(ownerId),
    reminder: reminderState(ownerId),
    profile: { validated_version: prof.validated?.version ?? null, draft_version: prof.draft?.version ?? null },
    pages: converterState(ownerId),
  });
}));

owner.get('/stats', h((req, res) => res.json(stats(req.vieOwnerId))));

owner.get('/offers', h((req, res) => {
  const filter = FILTERS.includes(req.query.filtre) ? req.query.filtre : 'a-traiter';
  res.json({ filter, offers: listOffers(req.vieOwnerId, { filter, country: req.query.pays, q: req.query.q }) });
}));

owner.get('/offers/:id', h((req, res) => {
  const row = getOfferRow(req.vieOwnerId, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const localDate = localDateIn(getSettings(req.vieOwnerId).reminder_tz);
  return res.json({ offer: offerView(row, localDate, { full: true }), generations: generationsFor(req.vieOwnerId, row.id) });
}));

owner.post('/offers/:id/tracking', h((req, res) => {
  if (!getOfferRow(req.vieOwnerId, req.params.id)) return res.status(404).json({ error: 'not_found' });
  return res.json({ tracking: applyTracking(req.vieOwnerId, req.params.id, req.body) });
}));

const downloads = limiter(60);

owner.get('/offers/:id/download/plan', downloads, h((req, res) => {
  const row = getOfferRow(req.vieOwnerId, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const gen = pickGeneration(req.vieOwnerId, row.id, req.query.generation);
  return res.json(planOut(planDownload(gen, parseSelection(req.query))));
}));

// Sélection complète prête → fichier ou ZIP. Sélection incomplète → 409 avec
// ce qui manque, sauf `partial=1` qui livre le sous-ensemble prêt.
owner.get('/offers/:id/download', downloads, h((req, res) => {
  const row = getOfferRow(req.vieOwnerId, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  const gen = pickGeneration(req.vieOwnerId, row.id, req.query.generation);
  const plan = planDownload(gen, parseSelection(req.query));
  if (plan.missing.length && req.query.partial !== '1') return res.status(409).json({ error: 'selection_incomplete', plan: planOut(plan) });
  return sendFile(res, buildDownload(req.vieOwnerId, row, plan));
}));

owner.get('/documents/:id/file', downloads, h((req, res) => {
  const d = documentById(req.vieOwnerId, idParam(req.params.id));
  if (!d) return res.status(404).json({ error: 'not_found' });
  return sendFile(res, d);
}));

owner.get('/generations/:id/manifest', h((req, res) => {
  const m = manifest(req.vieOwnerId, idParam(req.params.id));
  if (!m) return res.status(404).json({ error: 'not_found' });
  return res.json(m);
}));

// Éditeur : contenu d'une version, aperçu fidèle, nouvelle version à la
// main (marquée « à vérifier »), demande de relecture par la veille.
owner.get('/generations/:id/editor', h((req, res) => res.json(editorState(req.vieOwnerId, idParam(req.params.id)))));

owner.post('/offers/:id/preview', limiter(90), h((req, res) => {
  const row = getOfferRow(req.vieOwnerId, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  return res.json(previewDocument(req.vieOwnerId, row, { doc: req.body?.doc, content: req.body?.content }));
}));

owner.post('/offers/:id/generations', limiter(20), h((req, res) => {
  const row = getOfferRow(req.vieOwnerId, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  return res.status(201).json(createOwnerGeneration(req.vieOwnerId, row, req.body));
}));

owner.post('/generations/:id/review-request', h((req, res) => res.json(requestReview(req.vieOwnerId, idParam(req.params.id)))));

owner.get('/settings', h((req, res) => res.json({ settings: getSettings(req.vieOwnerId), reminder: reminderState(req.vieOwnerId) })));
owner.put('/settings', h((req, res) => {
  const settings = updateSettings(req.vieOwnerId, req.body);
  emitSync(req.vieOwnerId);
  return res.json({ settings, reminder: reminderState(req.vieOwnerId) });
}));

owner.get('/profile', h((req, res) => res.json(profileState(req.vieOwnerId))));
owner.put('/profile/draft', h((req, res) => res.json({ draft_version: saveDraft(req.vieOwnerId, { data: req.body?.data, divergences: req.body?.divergences, source: 'owner' }) })));
owner.post('/profile/validate', h((req, res) => {
  const v = intParam(req.body?.version);
  if (!v) return res.status(422).json({ error: 'invalid_version', field: 'version' });
  return res.json({ validated: validateDraft(req.vieOwnerId, v) });
}));

// Photo du CV : envoyée ici, recadrée et stockée sous uploads/vie/photos ; le
// profil n'en garde que l'identifiant. Lue par le seul propriétaire (aperçu).
const uploadPhoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX, files: 1, fields: 2 } });
owner.post('/profile/photo', limiter(20), uploadPhoto.single('file'), h(async (req, res) => {
  if (!req.file) return res.status(422).json({ error: 'file_required' });
  return res.status(201).json(await storePhoto(req.file.buffer));
}));
owner.get('/profile/photo/:id', h((req, res) => {
  const body = readPhoto(req.params.id);
  if (!body) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Content-Length', body.length);
  res.setHeader('Content-Disposition', 'inline; filename="photo.jpg"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  return res.end(body);
}));

owner.get('/templates', h((req, res) => res.json(listTemplates(req.vieOwnerId))));
owner.post('/templates/:slot', uploadOriginal.single('file'), h((req, res) => {
  if (!TEMPLATE_SLOTS.includes(req.params.slot)) return res.status(404).json({ error: 'invalid_slot' });
  if (!req.file) return res.status(422).json({ error: 'file_required' });
  return res.status(201).json(storeOriginal(req.vieOwnerId, req.params.slot, { buffer: req.file.buffer, originalName: req.file.originalname, note: req.body?.note }));
}));
owner.get('/templates/:id/file', h((req, res) => {
  const id = intParam(req.params.id);
  const t = id && templateFile(req.vieOwnerId, id);
  if (!t) return res.status(404).json({ error: 'not_found' });
  const ext = t.row.stored_name.split('.').pop();
  return sendFile(res, { name: `original_${t.row.slot}_v${t.row.version}.${ext}`, mime: t.row.mime, body: fs.readFileSync(t.path) }); // eslint-disable-line security/detect-non-literal-fs-filename -- chemin généré, lu en base
}));

owner.get('/access', h((req, res) => {
  const p = pushProvider();
  res.json({
    credentials: listCredentials(req.vieOwnerId), devices: listDevices(req.vieOwnerId),
    push: { provider: p.configured ? p.name : 'none', error: p.error || null },
  });
}));
// Le jeton n'est montré qu'UNE fois, dans cette réponse.
owner.post('/access/credentials', h((req, res) => {
  const out = createCredential(req.vieOwnerId, req.body?.kind, cleanStr(req.body?.name, 80) || '');
  if (out.kind === 'converter') syncPagesState(req.vieOwnerId);
  return res.status(201).json(out);
}));
owner.delete('/access/credentials/:id', h((req, res) => {
  const id = intParam(req.params.id);
  if (!id || !revokeCredential(req.vieOwnerId, id)) return res.status(404).json({ error: 'not_found' });
  syncPagesState(req.vieOwnerId);
  return res.json({ ok: true });
}));
owner.post('/access/pairing-code', limiter(10), h((req, res) => res.status(201).json(createPairingCode(req.vieOwnerId))));
owner.delete('/access/devices/:id', h((req, res) => {
  const id = intParam(req.params.id);
  if (!id || !revokeDevice(req.vieOwnerId, id)) return res.status(404).json({ error: 'not_found' });
  return res.json({ ok: true });
}));
owner.post('/access/devices/:id/test', limiter(6), h((req, res) => res.json(emitTest(req.vieOwnerId, intParam(req.params.id)))));

owner.get('/runs', h((req, res) => res.json({ runs: listRuns(req.vieOwnerId) })));

// Diagnostics : états, pas de contenu. Aucun jeton, aucune coordonnée.
owner.get('/diagnostics', h((req, res) => {
  const ownerId = req.vieOwnerId;
  const queue = Object.fromEntries(db.prepare(`SELECT status, COUNT(*) AS n FROM vie_documents WHERE owner_id = ? AND format IN ('docx','pdf') GROUP BY status`).all(ownerId).map((r) => [r.status, r.n]));
  const failures = db.prepare(`
    SELECT d.kind, d.variant, d.lang, d.format, d.error, d.updated_at, g.offer_id FROM vie_documents d JOIN vie_generations g ON g.id = d.generation_id
    WHERE d.owner_id = ? AND d.status = 'failed' ORDER BY d.updated_at DESC LIMIT 10
  `).all(ownerId);
  res.json({
    server_time: nowSec(),
    runs: listRuns(ownerId, 5),
    render_queue: queue, render_failures: failures,
    pages: converterState(ownerId),
    notifications: deliveryStats(ownerId),
    reminder: reminderState(ownerId),
    devices: listDevices(ownerId).filter((d) => !d.revoked_at),
    credentials: listCredentials(ownerId).filter((c) => !c.revoked_at).map(({ id, kind, name, last_used_at }) => ({ id, kind, name, last_used_at })),
    profile: (({ validated, draft }) => ({ validated: validated?.version ?? null, draft: draft?.version ?? null, open_divergences: (draft?.divergences || []).filter((d) => !d.resolution).length }))(profileState(ownerId)),
    templates: Object.fromEntries(Object.entries(listTemplates(ownerId).current).map(([k, t]) => [k, { version: t.version, size: t.size, created_at: t.created_at }])),
  });
}));

vieRouter.use('/', owner);

vieRouter.use((req, res) => res.status(404).json({ error: 'not_found' }));
