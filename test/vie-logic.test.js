import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, describe, test } from 'node:test';

// Mes V.I.E. — logique en processus, horloge simulée : rappel du soir
// (heure, fuseau, changement d'heure, fenêtre de 2 h, redémarrage), regroupement
// et recalcul avant envoi, score, nommage, liens, paquets Pages.

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vie-logic-'));
process.env.DB_PATH = path.join(dir, 'data.sqlite');
process.env.UPLOADS_DIR = path.join(dir, 'uploads');
process.env.JWT_SECRET = 'test';
process.env.VIE_OWNER_EMAIL = 'owner@test.local';

const { db, migrate } = await import('../server/db.js');
migrate();
const { syncVieOwner } = await import('../server/vie/access.js');
const { saveDraft, validateDraft } = await import('../server/vie/profile.js');
const { importOffer, listOffers, normalizeImport, pendingRows, stats } = await import('../server/vie/offers.js');
const { runnerContext } = await import('../server/vie/runner.js');
const { updateSettings, zonedTime, localDateIn } = await import('../server/vie/settings.js');
const { reminderTick, dueOccurrence } = await import('../server/vie/reminder.js');
const { processEvent, relevance } = await import('../server/vie/notify.js');
const { applyTracking, runnerState } = await import('../server/vie/tracking.js');
const { computeScore, parseLevel, languageAssessment } = await import('../server/vie/score.js');
const { documentFileName } = await import('../server/vie/naming.js');
const { safeExternalUrl, safeInternalPath } = await import('../server/vie/urls.js');
const { verifyPages } = await import('../server/vie/documents.js');
const { zipBuffers } = await import('../server/vie/render/zip.js');

const fx = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/vie/${n}.json`, import.meta.url), 'utf8'));
const at = (iso) => Date.parse(iso);
const sec = (iso) => Math.floor(Date.parse(iso) / 1000);
let ownerId;

function addOffer(ref) {
  const b = structuredClone(fx('offer'));
  b.source.reference = ref;
  b.offer.title = `VIE - Poste ${ref}`;
  b.offer.links.offer = `https://mon-vie-via.businessfrance.fr/offres/${ref}`;
  return importOffer(ownerId, normalizeImport(b)).offer_id;
}
const reminders = () => db.prepare(`SELECT * FROM vie_reminders WHERE owner_id = ? ORDER BY local_date`).all(ownerId);
const reminderEvents = () => db.prepare(`SELECT * FROM vie_events WHERE owner_id = ? AND type = 'evening_reminder' ORDER BY created_at`).all(ownerId);

before(() => {
  db.prepare(`INSERT INTO users (email, name, password_hash, role) VALUES ('owner@test.local', 'Owner', 'x', 'admin')`).run();
  db.prepare(`INSERT INTO users (email, name, password_hash, role) VALUES ('other@test.local', 'Other', 'x', 'admin')`).run();
  syncVieOwner(process.env);
  ownerId = db.prepare(`SELECT id FROM users WHERE email = 'owner@test.local'`).get().id;
});

describe('accès', () => {
  test('un seul propriétaire, et pas un autre administrateur', () => {
    const rows = db.prepare(`SELECT email, can_vie FROM users ORDER BY email`).all();
    assert.deepEqual(rows.map((r) => [r.email, r.can_vie]), [['other@test.local', 0], ['owner@test.local', 1]]);
  });
});

describe('rappel du soir', () => {
  test('rien avant l\'heure, un rappel à 20:00 Europe/Paris, jamais deux pour la même date', () => {
    addOffer('R-1');
    addOffer('R-2');
    assert.deepEqual(reminderTick(at('2026-12-07T18:59:00Z')), []);
    const r = reminderTick(at('2026-12-07T19:00:20Z'));
    assert.deepEqual(r.map((x) => [x.localDate, x.status, x.count]), [['2026-12-07', 'queued', 2]]);
    // Redémarrage, seconde passe, ou nouvelle passe dans la fenêtre : rien de plus.
    assert.deepEqual(reminderTick(at('2026-12-07T19:00:40Z')), []);
    assert.deepEqual(reminderTick(at('2026-12-07T20:30:00Z')), []);
    assert.equal(reminderEvents().length, 1);
    const ev = reminderEvents()[0];
    assert.equal(ev.dedup_key, `evening_reminder:${ownerId}:2026-12-07`);
    assert.equal(ev.expires_at, sec('2026-12-07T21:00:00Z'));
    // Même si l'heure du rappel change dans la journée.
    updateSettings(ownerId, { reminder_time: '21:30' });
    assert.deepEqual(reminderTick(at('2026-12-07T20:31:00Z')), []);
    updateSettings(ownerId, { reminder_time: '20:00' });
  });

  test('le nombre est recompté juste avant l\'envoi : envoyé, puis annulé s\'il tombe à zéro', async () => {
    const ev = reminderEvents()[0];
    assert.equal(await processEvent(ev, sec('2026-12-07T19:01:00Z')), 'sent');
    assert.equal(reminders()[0].status, 'sent');
    // Le lendemain : les deux candidatures envoyées entre-temps.
    for (const r of pendingRows(ownerId, '2026-12-08')) {
      const t = db.prepare(`SELECT version FROM vie_tracking WHERE offer_id = ?`).get(r.id);
      applyTracking(ownerId, r.id, { action: 'mark_applied', expected_version: t.version });
    }
    const tick = reminderTick(at('2026-12-08T19:00:10Z'));
    assert.deepEqual(tick.map((x) => x.status), ['none'], 'aucune candidature à envoyer : rien ne part');
    assert.equal(reminderEvents().length, 1);
  });

  test('candidature marquée envoyée entre la création et l\'envoi : le rappel est annulé', async () => {
    const id = addOffer('R-3');
    reminderTick(at('2026-12-09T19:00:05Z'));
    const ev = reminderEvents().at(-1);
    assert.equal(ev.local_date, '2026-12-09');
    const t = db.prepare(`SELECT version FROM vie_tracking WHERE offer_id = ?`).get(id);
    applyTracking(ownerId, id, { action: 'mark_applied', expected_version: t.version });
    assert.equal(await processEvent(ev, sec('2026-12-09T19:00:30Z')), 'cancelled');
    assert.equal(reminders().at(-1).status, 'cancelled');
  });

  test('serveur arrêté pendant la fenêtre de 2 h : pas de rappel tardif, occurrence notée « manquée »', () => {
    addOffer('R-4');
    const r = reminderTick(at('2026-12-10T21:30:00Z')); // 22:30 à Paris
    assert.deepEqual(r.map((x) => x.status), ['missed']);
    assert.ok(!reminderEvents().some((e) => e.local_date === '2026-12-10'));
  });

  test('redémarrage à 20:40 : le rappel de 20:00 part encore', () => {
    const r = reminderTick(at('2026-12-11T19:40:00Z'));
    assert.deepEqual(r.map((x) => [x.localDate, x.status]), [['2026-12-11', 'queued']]);
  });

  test('changement d\'heure : 20:00 reste 20:00 locale, et une heure inexistante glisse à la suivante', () => {
    assert.equal(zonedTime('2027-03-27', '20:00', 'Europe/Paris'), sec('2027-03-27T19:00:00Z'));
    assert.equal(zonedTime('2027-03-28', '20:00', 'Europe/Paris'), sec('2027-03-28T18:00:00Z'));
    assert.equal(zonedTime('2027-10-31', '20:00', 'Europe/Paris'), sec('2027-10-31T19:00:00Z'));
    assert.equal(zonedTime('2027-03-28', '02:30', 'Europe/Paris'), sec('2027-03-28T01:30:00Z'));
    const twice = zonedTime('2027-10-31', '02:30', 'Europe/Paris');
    assert.ok([sec('2027-10-31T00:30:00Z'), sec('2027-10-31T01:30:00Z')].includes(twice));
    // Le jour du passage à l'heure d'été, le rappel part bien à 18:00 UTC.
    const s = { reminder_enabled: true, reminder_time: '20:00', reminder_tz: 'Europe/Paris' };
    assert.equal(dueOccurrence(s, at('2027-03-28T17:59:00Z')), null);
    assert.deepEqual(dueOccurrence(s, at('2027-03-28T18:00:30Z')), { localDate: '2027-03-28', at: sec('2027-03-28T18:00:00Z') });
  });

  test('fuseau réglé : Asia/Tokyo, et une fenêtre qui passe minuit garde la date de la veille', () => {
    const s = { reminder_enabled: true, reminder_time: '23:30', reminder_tz: 'Asia/Tokyo' };
    assert.equal(localDateIn('Asia/Tokyo', at('2026-12-12T15:10:00Z')), '2026-12-13');
    assert.deepEqual(dueOccurrence(s, at('2026-12-12T15:10:00Z')), { localDate: '2026-12-12', at: sec('2026-12-12T14:30:00Z') });
  });
});

describe('nouvelles offres', () => {
  test('regroupement : plusieurs arrivées → un seul événement, chemin vers la liste', async () => {
    const before = db.prepare(`SELECT COUNT(*) AS n FROM vie_events WHERE type = 'new_offer' AND status = 'pending'`).get().n;
    addOffer('G-1');
    addOffer('G-2');
    const pending = db.prepare(`SELECT * FROM vie_events WHERE type = 'new_offer' AND status = 'pending' ORDER BY not_before`).all();
    assert.equal(pending.length, before + 2);
    const out = await processEvent(pending[0], pending.at(-1).not_before + 1);
    assert.equal(out, 'sent');
    const sent = db.prepare(`SELECT * FROM vie_events WHERE id = ?`).get(pending[0].id);
    assert.ok(JSON.parse(sent.offer_ids).length >= 2);
    assert.equal(sent.path, '/vie?filtre=a-traiter');
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM vie_events WHERE type = 'new_offer' AND status = 'pending'`).get().n, 0);
  });

  test('offre archivée avant l\'envoi : l\'alerte n\'est plus pertinente', () => {
    const id = addOffer('G-3');
    const ev = db.prepare(`SELECT * FROM vie_events WHERE dedup_key = ?`).get(`new_offer:${id}`);
    const t = db.prepare(`SELECT version FROM vie_tracking WHERE offer_id = ?`).get(id);
    applyTracking(ownerId, id, { action: 'archive', expected_version: t.version });
    assert.equal(relevance(ev).relevant, false);
  });
});

describe('suivi et statistiques (Corée, offres non retenues comprises)', () => {
  // Offres coréennes : les autres suites n'importent que des offres japonaises,
  // donc les chiffres de KR ne dépendent que de ce bloc.
  function addKr(ref, { retained = true } = {}) {
    const b = structuredClone(fx('offer'));
    b.source.reference = ref;
    b.retained = retained;
    b.offer.country = 'KR';
    b.offer.city = 'Séoul';
    b.offer.title = `VIE - Analyste ${ref}`;
    b.offer.dates.deadline = null;
    b.offer.links.offer = `https://mon-vie-via.businessfrance.fr/offres/${ref}`;
    return importOffer(ownerId, normalizeImport(b)).offer_id;
  }
  const track = (id, body) => {
    const { version } = db.prepare(`SELECT version FROM vie_tracking WHERE offer_id = ?`).get(id);
    return applyTracking(ownerId, id, { ...body, expected_version: version });
  };
  const ids = (filter) => listOffers(ownerId, { filter, country: 'KR' }).map((v) => v.id);
  const pendingIds = () => pendingRows(ownerId, localDateIn('Europe/Paris')).map((r) => r.id);
  const err = (fn) => { try { fn(); return null; } catch (e) { return [e.status, e.code]; } };
  let a; let b; let c; let d;

  test('une offre non retenue est visible « à examiner », sans compter dans « à envoyer » ni notifier', () => {
    a = addKr('KR-A', { retained: false });
    b = addKr('KR-B', { retained: false });
    c = addKr('KR-C');
    d = addKr('KR-D');
    assert.deepEqual(ids('a-examiner').sort(), [a, b].sort());
    assert.ok(!pendingIds().includes(a));
    assert.ok(pendingIds().includes(c));
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM vie_events WHERE dedup_key = ?`).get(`new_offer:${a}`).n, 0);
  });

  test('« Intéressante » la fait passer à envoyer, et la veille la voit comme voulue', () => {
    track(a, { action: 'favorite', value: true });
    assert.ok(pendingIds().includes(a));
    assert.ok(!ids('a-examiner').includes(a));
    const known = runnerContext(ownerId).known_offers.find((k) => k.id === a);
    assert.deepEqual([known.retained, known.state, known.wanted], [false, 'open', true]);
  });

  test('« Pas intéressante » l\'écarte ; une issue exige un envoi ; refuser après envoi est un désistement', () => {
    track(b, { action: 'decline' });
    assert.deepEqual(ids('refusees'), [b]);
    assert.deepEqual(ids('archivees'), [b], 'ancien nom du filtre');
    assert.ok(!ids('a-examiner').includes(b));
    assert.equal(runnerContext(ownerId).known_offers.find((k) => k.id === b).state, 'archived');
    assert.deepEqual(err(() => track(c, { action: 'set_outcome', outcome: 'interview' })), [409, 'not_applied']);
    assert.deepEqual(err(() => track(c, { action: 'set_outcome', outcome: 'hired' })), [422, 'invalid_outcome']);
    track(c, { action: 'mark_applied' });
    assert.deepEqual(err(() => track(c, { action: 'decline' })), [409, 'invalid_state']);
    assert.deepEqual(err(() => track(c, { action: 'set_outcome', outcome: 'interview', on: '2999-01-01' })), [422, 'invalid_on']);
  });

  test('entretien puis refus : l\'étape « entretien » reste comptée', () => {
    track(c, { action: 'set_outcome', outcome: 'interview', on: '2026-12-01' });
    const t = track(c, { action: 'set_outcome', outcome: 'rejected' });
    assert.equal(t.state, 'rejected');
    assert.equal(t.interview_at, sec('2026-12-01T12:00:00Z'));
    assert.ok(t.outcome_at);
    assert.equal(runnerContext(ownerId).known_offers.find((k) => k.id === c).state, 'applied');
    track(d, { action: 'mark_applied' });
    assert.deepEqual(ids('candidatures').sort(), [c, d].sort());
    assert.deepEqual(ids('envoyees').sort(), [c, d].sort(), 'ancien nom du filtre');
  });

  test('statistiques : toutes les offres de Corée, chacune dans une seule case', () => {
    const kr = stats(ownerId).pays.KR;
    assert.equal(kr.total, 4);
    assert.equal(kr.retenues, 2);
    assert.equal(kr.envoyees, 2);
    assert.equal(kr.entretiens, 1);
    assert.equal(kr.reponses, 1);
    assert.deepEqual(kr.taux, { reponse: 50, entretien: 50 });
    assert.deepEqual(kr.etat, {
      a_traiter: 1, a_examiner: 0, expirees_sans_suite: 0, refusees_par_moi: 1, en_attente: 1, entretien: 0, proposition: 0, refus_entreprise: 1, desistement: 0,
    });
    assert.equal(Object.values(kr.etat).reduce((x, y) => x + y, 0), kr.total);
    const all = stats(ownerId);
    assert.equal(all.total.total, all.pays.JP.total + all.pays.KR.total);
  });

  test('« Remettre à traiter » efface l\'envoi et sa suite', () => {
    const t = track(c, { action: 'restore' });
    assert.deepEqual([t.state, t.applied_at, t.interview_at, t.outcome_at], ['new', null, null, null]);
    assert.deepEqual(['new', 'shortlisted', 'declined', 'applied', 'interview', 'offered', 'rejected', 'withdrawn'].map(runnerState),
      ['open', 'open', 'archived', 'applied', 'applied', 'applied', 'applied', 'applied']);
  });
});

describe('score', () => {
  const profile = { version: 1, languages: [{ code: 'en', level: 'C1' }, { code: 'ja', level: 'débutant' }] };
  test('déterministe, grille 35/25/15/15/10, fourchette quand un critère est inconnu', () => {
    const evaluation = { criteria: { technical: { match: 1 }, missions: { match: 1 }, experience: { match: 1 }, education: { match: 1 } } };
    const offer = { languages: [{ language: 'Anglais', level: 'B2', requirement: 'mandatory' }] };
    const a = computeScore({ evaluation, offer, profile });
    const b = computeScore({ evaluation, offer, profile });
    assert.deepEqual(a, b);
    assert.equal(a.value, 100);
    const partial = computeScore({ evaluation: { criteria: { technical: { match: 0.5 } } }, offer: {}, profile });
    assert.equal(partial.min, 18);
    assert.equal(partial.max, 83);
    assert.equal(partial.value, null);
  });

  test('langue obligatoire non démontrée = bloquant ; « débutant » n\'est jamais professionnel', () => {
    assert.equal(parseLevel('débutant'), 1);
    assert.ok(parseLevel('professionnel') >= 5);
    const l = languageAssessment([{ language: 'Japonais', level: 'professionnel', requirement: 'mandatory' }], profile);
    assert.equal(l.blocking.length, 1);
    assert.match(l.blocking[0], /Japonais .* obligatoire — niveau démontré : A1/);
    const k = languageAssessment([{ language: 'Coréen', level: null, requirement: 'mandatory' }], profile);
    assert.match(k.blocking[0], /non démontré/);
  });
});

describe('niveau de langue : examen et niveau déclaré', () => {
  test('« courant (TOEIC 940) » vaut C1 dans le profil : le TOEIC est un plancher', () => {
    assert.equal(parseLevel('TOEIC 940'), 4);
    assert.equal(parseLevel('courant (TOEIC 940)'), 5);
    // Un niveau CECRL écrit fait foi, même à côté d'un mot plus flatteur.
    assert.equal(parseLevel('courant (B2)'), 4);
    // Côté offre, le seuil le plus bas des deux : un B2 mesuré suffit.
    assert.equal(parseLevel('TOEIC 785, courant', { as: 'requirement' }), 4);
    assert.equal(parseLevel('débutant (TOEIC 300)'), 2);
  });

  test('anglais « bon niveau professionnel » exigé, profil « courant (TOEIC 940) » : 15 / 15, justifié', () => {
    const profile = { version: 1, languages: [{ code: 'en', level: 'courant (TOEIC 940)' }] };
    const s = computeScore({ evaluation: { criteria: {} }, offer: { languages: [{ language: 'Anglais', level: 'bon niveau professionnel', requirement: 'mandatory' }] }, profile });
    const l = s.breakdown.find((b) => b.criterion === 'languages');
    assert.equal(l.points, 15);
    assert.deepEqual(l.evidence, ['Anglais : C1 demandé — profil C1 : courant (TOEIC 940)']);
    assert.deepEqual(s.blocking, []);
    const weak = computeScore({ evaluation: { criteria: {} }, offer: { languages: [{ language: 'Japonais', level: 'JLPT N2', requirement: 'mandatory' }] }, profile: { languages: [{ code: 'ja', level: 'A1' }] } });
    assert.deepEqual(weak.breakdown.find((b) => b.criterion === 'languages').gaps, ['Japonais : B2 demandé — profil A1']);
  });

  test('le score suit le profil validé d\'aujourd\'hui, pas celui de l\'import', () => {
    const id = addOffer('SCORE-RELU');
    const before = listOffers(ownerId, { filter: 'toutes' }).find((o) => o.id === id).score;
    assert.equal(before.basis, 'profil non validé');
    const data = structuredClone(fx('profile'));
    data.languages = data.languages.map((l) => (l.code === 'en' ? { ...l, level: 'courant (TOEIC 940)' } : l));
    const version = saveDraft(ownerId, { data, divergences: [] });
    validateDraft(ownerId, version);
    const after = listOffers(ownerId, { filter: 'toutes' }).find((o) => o.id === id).score;
    assert.equal(after.basis, 'profil validé');
    assert.equal(after.profile_version, version);
  });
});

describe('fichiers et liens', () => {
  test('noms de fichiers ASCII, bornés, uniques par version', () => {
    const profile = { identity: { first_name: 'Élodie', last_name: 'Ñúñez-Kōno' } };
    const offer = { country: 'KR', reference: 'VIE/2026 #42', company: { name: 'Société Générale Séoul' }, title: 'Ingénieur(e) logiciel – plateforme données & IA générative, très long intitulé pour tester la borne' };
    const n1 = documentFileName({ profile, offer, kind: 'cv', variant: 'model_b', lang: 'en', format: 'docx', version: 1, date: new Date('2026-12-06') });
    const n2 = documentFileName({ profile, offer, kind: 'cv', variant: 'model_b', lang: 'en', format: 'docx', version: 2, date: new Date('2026-12-06') });
    assert.match(n1, /^[A-Za-z0-9_.-]+$/);
    assert.ok(n1.length <= 150, n1);
    assert.match(n1, /^Elodie_Nunez-Kono_CV_ModeleB_Societe-Generale-Seoul_Ingenieur-e-logiciel.*_KR_EN_VIE-2026-42_20261206\.docx$/);
    assert.notEqual(n1, n2);
    assert.match(n2, /_v2\.docx$/);
  });

  test('liens d\'annonce et chemins internes', () => {
    assert.equal(safeExternalUrl('https://www.welcometothejungle.com/fr/jobs/x'), 'https://www.welcometothejungle.com/fr/jobs/x');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://user:pw@example.com/', 'http://10.0.0.1/', 'http://localhost:3001/api', 'https://baptiste-niszczota.com/vie', 'https://example.com/login?magic_link=1']) {
      assert.equal(safeExternalUrl(bad), null, bad);
    }
    assert.equal(safeInternalPath('/vie/abc-123'), '/vie/abc-123');
    for (const bad of ['//evil.com', '/admin', 'https://x.com/vie', '/vie/../admin', '/vie?filtre=x&token=1']) assert.equal(safeInternalPath(bad), null, bad);
  });

  test('un vrai paquet Pages est reconnu ; un .docx renommé ou une archive quelconque non', () => {
    const pages = zipBuffers([{ name: 'Index/Document.iwa', data: Buffer.alloc(300, 7) }, { name: 'Metadata/Properties.plist', data: '<plist/>' }]);
    assert.equal(verifyPages(pages).ok, true);
    const docx = zipBuffers([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'word/document.xml', data: '<w:document/>'.repeat(20) }]);
    assert.equal(verifyPages(docx).reason, 'docx_renamed');
    assert.equal(verifyPages(zipBuffers([{ name: 'a.txt', data: 'x'.repeat(200) }])).reason, 'not_pages_package');
    assert.equal(verifyPages(Buffer.from('%PDF-1.7 '.repeat(20))).ok, false);
  });
});
