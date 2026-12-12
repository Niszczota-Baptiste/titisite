import crypto from 'node:crypto';
import { db } from '../db.js';
import { NEW_OFFER_GROUP_SEC, emitEvent, emitSync } from './events.js';
import { validatedProfile } from './profile.js';
import { computeScore } from './score.js';
import { getSettings, localDateIn } from './settings.js';
import { OUTCOMES, trackingOut } from './tracking.js';
import { offerPath, normalizedUrlKey, safeExternalUrl } from './urls.js';
import { VieError, asciiSlug, cleanDate, cleanInt, cleanList, cleanStr, nowSec, parseJson, uuid } from './util.js';

// Offres V.I.E. : import idempotent par l'automatisation, lecture par le
// propriétaire. Les annonces sont des données NON FIABLES : tout est borné,
// les liens filtrés (urls.js), et rien de ce qu'elles contiennent ne pilote
// autre chose qu'un affichage.

export const AVAILABILITY = ['open', 'closed', 'expired', 'unverified'];
export const PROVENANCE = ['offer', 'apply_page', 'company_site', 'other'];
const PROVENANCE_KEYS = ['title', 'summary_fr', 'company.name', 'company.url', 'country', 'city', 'contract', 'mission',
  'dates.published', 'dates.deadline', 'dates.start', 'duration', 'languages', 'experience', 'education', 'conditions',
  'links.offer', 'links.apply'];

const str = (v, n) => cleanStr(v, n);
const ml = (v, n) => cleanStr(v, n, { multiline: true });

function normalizeOffer(o, source) {
  if (!o || typeof o !== 'object') throw new VieError('offer_required');
  const country = String(o.country || '').toUpperCase();
  if (!['JP', 'KR'].includes(country)) throw new VieError('country_out_of_scope', 422, { field: 'offer.country' });
  const title = str(o.title, 200);
  if (!title) throw new VieError('title_required', 422, { field: 'offer.title' });
  const companyName = str(o.company?.name, 160);
  if (!companyName) throw new VieError('company_required', 422, { field: 'offer.company.name' });
  const offerUrl = safeExternalUrl(o.links?.offer);
  if (o.links?.offer && !offerUrl) throw new VieError('unsafe_link', 422, { field: 'offer.links.offer' });
  const applyUrl = safeExternalUrl(o.links?.apply);
  if (o.links?.apply && !applyUrl) throw new VieError('unsafe_link', 422, { field: 'offer.links.apply' });
  const companyUrl = safeExternalUrl(o.company?.url);
  const langs = (Array.isArray(o.languages) ? o.languages : []).slice(0, 8).map((l) => ({
    language: str(l?.language, 40), level: str(l?.level, 80),
    requirement: l?.requirement === 'mandatory' ? 'mandatory' : (l?.requirement === 'preferred' ? 'preferred' : null),
  })).filter((l) => l.language);
  return {
    title,
    summary_fr: ml(o.summary_fr, 1200),
    company: { name: companyName, url: companyUrl },
    country,
    city: str(o.city, 80),
    contract: {
      vie_verified: o.contract?.vie_verified === true,
      domain: str(o.contract?.domain, 120), job_type: str(o.contract?.job_type, 120), remote: str(o.contract?.remote, 120),
    },
    mission: { summary: ml(o.mission?.summary, 2000), tasks: cleanList(o.mission?.tasks, 20, 300), skills: cleanList(o.mission?.skills, 30, 80), keywords: cleanList(o.mission?.keywords, 25, 40) },
    dates: { published: cleanDate(o.dates?.published), deadline: cleanDate(o.dates?.deadline), start: cleanDate(o.dates?.start) },
    duration: { months: cleanInt(o.duration?.months, 1, 36), start: cleanDate(o.duration?.start), end: cleanDate(o.duration?.end) },
    languages: langs,
    experience: { level: str(o.experience?.level, 200), prerequisites: cleanList(o.experience?.prerequisites, 15, 200) },
    education: { level: str(o.education?.level, 200) },
    conditions: { allowance: str(o.conditions?.allowance, 200), benefits: cleanList(o.conditions?.benefits, 10, 200), reserves: str(o.conditions?.reserves, 300) },
    reference: str(source.reference, 80),
    links: { offer: offerUrl || source.url, apply: applyUrl },
  };
}

function normalizeSource(s) {
  const name = str(s?.name, 120);
  if (!name) throw new VieError('source_required', 422, { field: 'source.name' });
  const url = safeExternalUrl(s?.url);
  if (s?.url && !url) throw new VieError('unsafe_link', 422, { field: 'source.url' });
  const consulted = Date.parse(s?.consulted_at);
  return {
    name, reference: str(s?.reference, 80), url,
    consulted_at: Number.isFinite(consulted) ? Math.floor(consulted / 1000) : nowSec(),
  };
}

function normalizeEvaluation(e) {
  if (!e || typeof e !== 'object') return {};
  const crit = {};
  for (const k of ['technical', 'missions', 'experience', 'languages', 'education']) {
    const c = e.criteria?.[k]; // eslint-disable-line security/detect-object-injection -- clés fixes
    if (!c) continue;
    crit[k] = { match: typeof c.match === 'number' ? c.match : null, evidence: cleanList(c.evidence, 8, 300), gaps: cleanList(c.gaps, 8, 300) }; // eslint-disable-line security/detect-object-injection
  }
  return { criteria: crit, strengths: cleanList(e.strengths, 10, 300), gaps: cleanList(e.gaps, 10, 300), blocking: cleanList(e.blocking, 10, 300) };
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(h\/f|f\/h|m\/f|vie|v\.i\.e\.?)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

export function offerKeys(data, source) {
  const sourceKey = source.reference
    ? `${asciiSlug(source.name, 40).toLowerCase()}:${source.reference.toLowerCase()}`
    : (normalizedUrlKey(data.links.offer) ? `url:${normalizedUrlKey(data.links.offer)}` : null);
  if (!sourceKey) throw new VieError('source_reference_or_url_required', 422, { field: 'source.reference' });
  const fingerprint = crypto.createHash('sha256')
    .update([norm(data.company.name), norm(data.title), norm(data.city), data.country].join('|')).digest('hex');
  return { sourceKey, fingerprint };
}

export function normalizeImport(body) {
  const source = normalizeSource(body?.source);
  const data = normalizeOffer(body?.offer, source);
  const provenance = {};
  for (const [k, v] of Object.entries(body?.provenance || {})) {
    if (PROVENANCE_KEYS.includes(k) && PROVENANCE.includes(v)) provenance[k] = v; // eslint-disable-line security/detect-object-injection -- clé vérifiée
  }
  const availability = AVAILABILITY.includes(body?.availability) ? body.availability : 'unverified';
  return {
    source, data, provenance, availability,
    checkOk: body?.check_ok !== false,
    retained: body?.retained !== false,
    evaluation: normalizeEvaluation(body?.evaluation),
    silent: body?.silent === true,
    expectedRevision: Number.isInteger(body?.expected_revision) ? body.expected_revision : null,
    ...offerKeys(data, source),
  };
}

const hashOf = (obj) => crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');

function isNotifiable(retained, availability) {
  return retained && (availability === 'open' || availability === 'unverified');
}

// Import d'UNE offre. Idempotent : même clé de source (ou repost reconnu à son
// empreinte) → mise à jour, jamais une seconde offre ni une seconde alerte. Le
// suivi de candidature (vie_tracking) n'est JAMAIS modifié ici.
// Profil tel que le score l'attend : les faits validés + leur version.
export function scoringProfile(ownerId) {
  const p = validatedProfile(ownerId);
  return p ? { ...p.data, version: p.version } : null;
}

export function importOffer(ownerId, input, { runId = null } = {}) {
  const profile = scoringProfile(ownerId);
  const settings = getSettings(ownerId);
  const now = nowSec();
  return db.transaction(() => {
    let existing = db.prepare(`
      SELECT o.* FROM vie_offers o WHERE o.owner_id = ? AND o.source_key = ?
      UNION ALL
      SELECT o.* FROM vie_offer_aliases a JOIN vie_offers o ON o.id = a.offer_id WHERE a.owner_id = ? AND a.source_key = ?
      LIMIT 1
    `).get(ownerId, input.sourceKey, ownerId, input.sourceKey);
    let repost = false;
    if (!existing) {
      existing = db.prepare(`SELECT * FROM vie_offers WHERE owner_id = ? AND fingerprint = ? ORDER BY created_at LIMIT 1`).get(ownerId, input.fingerprint);
      if (existing) {
        repost = true;
        db.prepare(`INSERT OR IGNORE INTO vie_offer_aliases (owner_id, source_key, offer_id) VALUES (?, ?, ?)`).run(ownerId, input.sourceKey, existing.id);
      }
    }
    const record = { ...input.data, source: { name: input.source.name, url: input.source.url }, provenance: input.provenance };
    const score = computeScore({ evaluation: input.evaluation, offer: input.data, profile });

    if (existing) {
      if (input.expectedRevision !== null && input.expectedRevision !== existing.revision) {
        throw new VieError('revision_conflict', 409, { revision: existing.revision });
      }
      // Un repost garde l'annonce d'origine comme référence affichée.
      const nextData = repost ? { ...parseJson(existing.data, {}), reposted_as: input.source.reference || input.data.links.offer } : record;
      // Une lecture ratée de la source ne ferme JAMAIS une offre : on garde la
      // disponibilité connue et on note l'échec.
      const availability = input.checkOk ? input.availability : existing.availability;
      const changed = hashOf(nextData) !== existing.content_hash;
      db.prepare(`
        UPDATE vie_offers SET data = ?, evaluation = ?, score = ?, availability = ?, content_hash = ?,
          revision = revision + ?, retained = ?,
          last_checked_at = CASE WHEN ? THEN ? ELSE last_checked_at END,
          last_check_failed_at = CASE WHEN ? THEN last_check_failed_at ELSE ? END,
          updated_at = ?
        WHERE id = ?
      `).run(JSON.stringify(nextData), JSON.stringify(input.evaluation), JSON.stringify(score), availability, hashOf(nextData),
        changed ? 1 : 0, input.retained ? 1 : 0, input.checkOk ? 1 : 0, input.source.consulted_at, input.checkOk ? 1 : 0, now, now, existing.id);
      // Première fois qu'elle devient pertinente (non retenue auparavant) : la
      // clé de déduplication garantit une seule alerte « nouvelle offre ».
      let event = false;
      if (!existing.retained && isNotifiable(input.retained, availability) && !input.silent && settings.import_mode !== 'migration') {
        event = emitEvent({ ownerId, type: 'new_offer', offerIds: [existing.id], path: offerPath(existing.id), dedupKey: `new_offer:${existing.id}`, notBefore: now + NEW_OFFER_GROUP_SEC });
      }
      return { offer_id: existing.id, created: false, repost, revision: existing.revision + (changed ? 1 : 0), event };
    }

    const id = uuid();
    const availability = input.checkOk ? input.availability : 'unverified';
    const silent = input.silent || settings.import_mode === 'migration';
    db.prepare(`
      INSERT INTO vie_offers (id, owner_id, source_key, fingerprint, country, retained, availability, data, evaluation, score,
        content_hash, first_run_id, last_checked_at, last_check_failed_at, imported_silently, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, ownerId, input.sourceKey, input.fingerprint, input.data.country, input.retained ? 1 : 0, availability,
      JSON.stringify(record), JSON.stringify(input.evaluation), JSON.stringify(score), hashOf(record), runId,
      input.checkOk ? input.source.consulted_at : null, input.checkOk ? null : now, silent ? 1 : 0, now, now);
    db.prepare(`INSERT INTO vie_tracking (offer_id, owner_id) VALUES (?, ?)`).run(id, ownerId);
    let event = false;
    if (isNotifiable(input.retained, availability) && !silent) {
      event = emitEvent({ ownerId, type: 'new_offer', offerIds: [id], path: offerPath(id), dedupKey: `new_offer:${id}`, notBefore: now + NEW_OFFER_GROUP_SEC });
    }
    return { offer_id: id, created: true, repost: false, revision: 1, event };
  })();
}

// ── Lecture ────────────────────────────────────────────────────────────────

// Disponibilité EFFECTIVE : une échéance passée vaut « expirée », sans
// réécrire ce que la source a dit.
export function effectiveAvailability(row, data, localDate) {
  if (row.availability === 'closed' || row.availability === 'expired') return row.availability;
  if (data?.dates?.deadline && data.dates.deadline < localDate) return 'expired';
  return row.availability;
}

export function docSummary(offerId) {
  const gen = db.prepare(`SELECT id, version, status, created_at, review_state FROM vie_generations WHERE offer_id = ? ORDER BY version DESC LIMIT 1`).get(offerId);
  if (!gen) return { state: 'none', label: 'Aucun document' };
  const rows = db.prepare(`SELECT format, status FROM vie_documents WHERE generation_id = ?`).all(gen.id);
  const base = rows.filter((r) => r.format !== 'pages');
  const ready = base.filter((r) => r.status === 'ready').length;
  const failed = base.filter((r) => r.status === 'failed').length;
  const pages = rows.filter((r) => r.format === 'pages');
  const pagesReady = pages.filter((r) => r.status === 'ready').length;
  const pagesState = pagesReady === pages.length && pages.length ? 'ready'
    : (pages.some((r) => r.status === 'waiting_converter' || r.status === 'converting') ? 'waiting' : 'not_configured');
  let state = 'preparing';
  if (ready === base.length && base.length) state = 'ready';
  else if (failed && ready + failed === base.length) state = 'failed';
  const label = state === 'ready'
    ? (pagesState === 'ready' ? 'Word, PDF et Pages prêts' : `Word/PDF prêts, Pages ${pagesState === 'waiting' ? 'en attente' : 'non configuré'}`)
    : state === 'failed' ? 'Préparation en échec' : `Documents en préparation (${ready}/${base.length})`;
  // « Préparée mais à vérifier » : relecture demandée, la veille ne l'a pas
  // encore rendue.
  const review = gen.review_state || 'none';
  const reviewLabel = review === 'requested' ? ' · à vérifier (relecture demandée)' : review === 'done' ? ' · relue par la veille' : '';
  return { state, label: `${label}${reviewLabel}`, generation_id: gen.id, version: gen.version, ready, total: base.length, pages: pagesState, pages_ready: pagesReady, review };
}

// Le score est RECALCULÉ à chaque lecture depuis l'évaluation stockée, l'offre
// et le profil validé d'aujourd'hui : la colonne `score` n'est qu'une trace de
// l'import. Sans ça, valider une nouvelle version du profil, ou corriger la
// lecture d'un niveau de langue, laisserait toutes les offres déjà importées
// sur l'ancien calcul. computeScore est pur et ne coûte rien.
export function offerView(row, localDate, { full = false, profile } = {}) {
  const data = parseJson(row.data, {});
  const t = db.prepare(`SELECT * FROM vie_tracking WHERE offer_id = ?`).get(row.id);
  const evaluation = parseJson(row.evaluation, null);
  const score = evaluation
    ? computeScore({ evaluation, offer: data, profile: profile === undefined ? scoringProfile(row.owner_id) : profile })
    : parseJson(row.score, {});
  const view = {
    id: row.id, revision: row.revision, retained: !!row.retained,
    availability: effectiveAvailability(row, data, localDate), availability_source: row.availability,
    last_checked_at: row.last_checked_at, last_check_failed_at: row.last_check_failed_at,
    created_at: row.created_at, updated_at: row.updated_at,
    title: data.title, company: data.company, country: data.country, city: data.city,
    contract: data.contract, duration: data.duration, dates: data.dates, reference: data.reference, links: data.links,
    score: { label: score.label, min: score.min, max: score.max, value: score.value, blocking: score.blocking || [], basis: score.basis, profile_version: score.profile_version ?? null },
    documents: docSummary(row.id),
    tracking: trackingOut(t),
  };
  if (full) {
    Object.assign(view, {
      summary_fr: data.summary_fr, mission: data.mission, languages: data.languages, experience: data.experience,
      education: data.education, conditions: data.conditions, source: data.source, provenance: data.provenance || {},
      reposted_as: data.reposted_as || null, score_detail: score,
    });
  }
  return view;
}

// Candidatures « à envoyer » : MÊME prédicat pour le compteur de la page, le
// résumé du téléphone et le rappel du soir. Une offre y entre si la veille
// l'a retenue, OU si je l'ai marquée « Intéressante » moi-même.
export const PENDING_SQL = `(o.retained = 1 OR t.state = 'shortlisted') AND t.state IN ('new','shortlisted')`;

export function pendingRows(ownerId, localDate) {
  const rows = db.prepare(`
    SELECT o.*, t.state, t.snoozed_until FROM vie_offers o JOIN vie_tracking t ON t.offer_id = o.id
    WHERE o.owner_id = ? AND ${PENDING_SQL}
  `).all(ownerId);
  return rows.filter((r) => {
    const data = parseJson(r.data, {});
    const avail = effectiveAvailability(r, data, localDate);
    if (avail === 'closed' || avail === 'expired') return false;
    return !r.snoozed_until || r.snoozed_until <= localDate;
  });
}

// Offres que la veille n'a PAS retenues et sur lesquelles je n'ai rien dit :
// elles s'affichent sans couleur, pour que je les écarte ou les reprenne.
function toReviewRows(ownerId, localDate) {
  const rows = db.prepare(`
    SELECT o.* FROM vie_offers o JOIN vie_tracking t ON t.offer_id = o.id
    WHERE o.owner_id = ? AND o.retained = 0 AND t.state = 'new'
  `).all(ownerId);
  return rows.filter((r) => !['closed', 'expired'].includes(effectiveAvailability(r, parseJson(r.data, {}), localDate)));
}

// `envoyees` et `archivees` : anciens noms, gardés pour les liens déjà émis.
export const FILTERS = ['a-traiter', 'a-examiner', 'prets', 'interessantes', 'candidatures', 'refusees', 'toutes', 'envoyees', 'archivees'];
const OUTCOMES_SQL = OUTCOMES.map((o) => `'${o}'`).join(',');

export function listOffers(ownerId, { filter = 'a-traiter', country, q } = {}) {
  const localDate = localDateIn(getSettings(ownerId).reminder_tz);
  let rows;
  if (filter === 'a-traiter' || filter === 'prets') {
    rows = pendingRows(ownerId, localDate);
  } else if (filter === 'a-examiner') {
    rows = toReviewRows(ownerId, localDate);
  } else {
    const where = {
      interessantes: `(t.favorite = 1 OR t.state = 'shortlisted') AND t.state <> 'declined'`,
      candidatures: `t.state IN (${OUTCOMES_SQL})`,
      envoyees: `t.state IN (${OUTCOMES_SQL})`,
      refusees: `t.state = 'declined'`,
      archivees: `t.state = 'declined'`,
      toutes: '1 = 1',
    }[filter] || '1 = 1';
    rows = db.prepare(`SELECT o.* FROM vie_offers o JOIN vie_tracking t ON t.offer_id = o.id WHERE o.owner_id = ? AND ${where}`).all(ownerId);
  }
  const profile = scoringProfile(ownerId);
  let views = rows.map((r) => offerView(r, localDate, { profile }));
  if (filter === 'prets') views = views.filter((v) => v.documents.state === 'ready');
  if (country === 'JP' || country === 'KR') views = views.filter((v) => v.country === country);
  const fold = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const needle = fold(cleanStr(q, 80) || '');
  if (needle) views = views.filter((v) => fold(`${v.title} ${v.company?.name} ${v.city} ${v.reference}`).includes(needle));
  if (filter === 'candidatures' || filter === 'envoyees') {
    // Les plus récemment envoyées d'abord.
    views.sort((a, b) => (b.tracking?.applied_at || 0) - (a.tracking?.applied_at || 0));
  } else {
    // Échéance la plus proche d'abord, puis les plus récentes.
    views.sort((a, b) => (a.dates?.deadline || '9999').localeCompare(b.dates?.deadline || '9999') || b.created_at - a.created_at);
  }
  return views;
}

export function getOfferRow(ownerId, id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(id)) return null;
  return db.prepare(`SELECT * FROM vie_offers WHERE id = ? AND owner_id = ?`).get(id, ownerId) || null;
}

export function overview(ownerId) {
  const settings = getSettings(ownerId);
  const localDate = localDateIn(settings.reminder_tz);
  const profile = scoringProfile(ownerId);
  const pending = pendingRows(ownerId, localDate).map((r) => offerView(r, localDate, { profile }));
  const counts = db.prepare(`
    SELECT
      SUM(CASE WHEN t.state IN (${OUTCOMES_SQL}) THEN 1 ELSE 0 END) AS applied,
      SUM(CASE WHEN t.state = 'declined' THEN 1 ELSE 0 END) AS declined,
      SUM(CASE WHEN (t.favorite = 1 OR t.state = 'shortlisted') AND t.state <> 'declined' THEN 1 ELSE 0 END) AS interesting,
      SUM(CASE WHEN t.state IN ('new','shortlisted') AND t.snoozed_until > ? THEN 1 ELSE 0 END) AS snoozed
    FROM vie_offers o JOIN vie_tracking t ON t.offer_id = o.id WHERE o.owner_id = ?
  `).get(localDate, ownerId);
  const lastRun = db.prepare(`SELECT id, status, started_at, finished_at, coverage, message FROM vie_runs WHERE owner_id = ? ORDER BY started_at DESC LIMIT 1`).get(ownerId);
  return {
    local_date: localDate,
    counts: {
      to_apply: pending.length,
      ready: pending.filter((v) => v.documents.state === 'ready').length,
      preparing: pending.filter((v) => v.documents.state === 'preparing').length,
      without_documents: pending.filter((v) => v.documents.state === 'none' || v.documents.state === 'failed').length,
      new: pending.filter((v) => v.tracking?.state === 'new').length,
      to_review: toReviewRows(ownerId, localDate).length,
      applied: counts.applied || 0, declined: counts.declined || 0, archived: counts.declined || 0,
      interesting: counts.interesting || 0, snoozed: counts.snoozed || 0,
    },
    last_run: lastRun ? { ...lastRun, coverage: parseJson(lastRun.coverage, {}) } : null,
  };
}

// Statistiques de TOUTES les offres importées (retenues ou non), par pays.
// Chaque offre tombe dans exactement une case de `etat` ; `envoyees` et
// `entretiens` sont des étapes franchies (une candidature refusée après
// entretien compte dans les deux).
export function stats(ownerId) {
  const localDate = localDateIn(getSettings(ownerId).reminder_tz);
  const rows = db.prepare(`
    SELECT o.id, o.country, o.retained, o.availability, o.data, t.state, t.applied_at, t.interview_at
    FROM vie_offers o JOIN vie_tracking t ON t.offer_id = o.id WHERE o.owner_id = ?
  `).all(ownerId);
  const blank = () => ({
    total: 0, retenues: 0, envoyees: 0, reponses: 0, entretiens: 0,
    etat: { a_traiter: 0, a_examiner: 0, expirees_sans_suite: 0, refusees_par_moi: 0, en_attente: 0, entretien: 0, proposition: 0, refus_entreprise: 0, desistement: 0 },
  });
  const by = { JP: blank(), KR: blank(), total: blank() };
  const STATE_KEY = { declined: 'refusees_par_moi', applied: 'en_attente', interview: 'entretien', offered: 'proposition', rejected: 'refus_entreprise', withdrawn: 'desistement' };
  for (const r of rows) {
    let key = STATE_KEY[r.state];
    if (!key) {
      const avail = effectiveAvailability(r, parseJson(r.data, {}), localDate);
      if (avail === 'closed' || avail === 'expired') key = 'expirees_sans_suite';
      else key = r.retained || r.state === 'shortlisted' ? 'a_traiter' : 'a_examiner';
    }
    for (const b of [by[r.country], by.total]) {
      if (!b) continue;
      b.total += 1;
      if (r.retained) b.retenues += 1;
      if (r.applied_at) b.envoyees += 1;
      // Réponse de l'entreprise : un entretien, un refus ou une proposition.
      if (r.applied_at && (r.interview_at || r.state === 'rejected' || r.state === 'offered')) b.reponses += 1;
      if (r.interview_at) b.entretiens += 1;
      b.etat[key] += 1; // eslint-disable-line security/detect-object-injection -- clé d'une table fixe
    }
  }
  const rate = (n, d) => (d ? Math.round((n / d) * 100) : null);
  for (const b of Object.values(by)) {
    b.taux = { reponse: rate(b.reponses, b.envoyees), entretien: rate(b.entretiens, b.envoyees) };
  }
  return { local_date: localDate, pays: { JP: by.JP, KR: by.KR }, total: by.total };
}

// Revérification d'une offre connue par la veille (ouverte, fermée…). Une
// lecture ratée (`check_ok: false`) ne change JAMAIS la disponibilité : elle
// note seulement l'échec, pour que la page dise « à vérifier ».
export function recordCheck(ownerId, offerId, body) {
  const row = getOfferRow(ownerId, offerId);
  if (!row) throw new VieError('not_found', 404);
  const now = nowSec();
  const consulted = Date.parse(body?.consulted_at);
  const at = Number.isFinite(consulted) ? Math.min(Math.floor(consulted / 1000), now) : now;
  if (body?.check_ok === false) {
    db.prepare(`UPDATE vie_offers SET last_check_failed_at = ?, updated_at = ? WHERE id = ?`).run(at, now, row.id);
    return { offer_id: row.id, availability: row.availability, check_ok: false };
  }
  if (!AVAILABILITY.includes(body?.availability)) throw new VieError('invalid_availability', 422, { field: 'availability' });
  const changed = body.availability !== row.availability;
  db.prepare(`UPDATE vie_offers SET availability = ?, last_checked_at = ?, updated_at = ? WHERE id = ?`).run(body.availability, at, now, row.id);
  if (changed) emitSync(ownerId);
  return { offer_id: row.id, availability: body.availability, check_ok: true };
}
