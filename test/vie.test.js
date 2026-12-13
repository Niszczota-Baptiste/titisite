import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Jar, bootServer, fetcher } from './harness.js';
import { readZip, zipBuffers } from '../server/vie/render/zip.js';

// Mes V.I.E. — parcours complet contre un vrai serveur : accès, import par la
// veille, notification immédiate et regroupée, documents (12 fichiers),
// téléchargements, « Candidature envoyée », appareil associé, convertisseur
// Pages. Les données sont FICTIVES (test/fixtures/vie/).

const fx = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/vie/${n}.json`, import.meta.url), 'utf8'));
const pushFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vie-push-')), 'push.jsonl');
const pushed = () => (fs.existsSync(pushFile) ? fs.readFileSync(pushFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, { timeout = 8000, step = 100 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timeout');
    await sleep(step);
  }
}

let srv;
let owner;
let member;
let anon;
let runnerToken;
let deviceToken;
const W = { headers: { 'X-Vie-Request': '1' } };
const svc = (token, extra = {}) => ({ headers: { authorization: `Bearer ${token}`, ...extra } });
let idem = 0;
const runnerCall = (method, p, body, key = `test-key-${(idem += 1)}-${Date.now()}`) => anon[method](`/api/vie/runner${p}`, { body, ...svc(runnerToken, { 'Idempotency-Key': key }) });

before(async () => {
  srv = await bootServer({
    env: { VIE_PUSH_PROVIDER: 'file', VIE_PUSH_FILE: pushFile, VIE_NEW_OFFER_GROUP_SEC: '1', VIE_NOTIFY_INTERVAL_MS: '200' },
  });
  owner = fetcher(srv.base, new Jar());
  member = fetcher(srv.base, new Jar());
  anon = fetcher(srv.base, new Jar());
  assert.equal((await owner.post('/api/auth/login', { body: { email: 'admin@test.local', password: 'adminpw1-strong' } })).status, 200);
  assert.equal((await member.post('/api/auth/login', { body: { email: 'member@test.local', password: 'memberpw1-strong' } })).status, 200);
});
after(async () => { await srv?.stop(); });

describe('accès', () => {
  test('le propriétaire voit canVie, un membre non, et les réponses ne se mettent pas en cache', async () => {
    const me = await owner.get('/api/auth/me');
    assert.equal(me.json.canVie, true);
    assert.equal((await member.get('/api/auth/me')).json.canVie, false);
    const o = await owner.get('/api/vie/overview');
    assert.equal(o.status, 200);
    assert.match(o.headers.get('cache-control'), /no-store/);
    assert.match(o.headers.get('x-robots-tag'), /noindex/);
  });

  test('anonyme 401, membre 403, écriture sans en-tête anti-CSRF 403', async () => {
    assert.equal((await anon.get('/api/vie/overview')).status, 401);
    assert.equal((await member.get('/api/vie/overview')).status, 403);
    assert.equal((await owner.put('/api/vie/settings', { body: { notify_new: true } })).status, 403);
  });

  test('un jeton de service n\'ouvre pas les routes du propriétaire, et un cookie n\'ouvre pas la veille', async () => {
    const c = await owner.post('/api/vie/access/credentials', { body: { kind: 'runner', name: 'Veille' }, ...W });
    assert.equal(c.status, 201);
    runnerToken = c.json.token;
    assert.match(runnerToken, /^vie_run_/);
    assert.equal((await anon.get('/api/vie/overview', svc(runnerToken))).status, 401);
    assert.equal((await owner.get('/api/vie/runner/context')).status, 401);
    assert.equal((await anon.get('/api/vie/runner/context', svc(runnerToken))).status, 200);
    // Le jeton n'est jamais relisible.
    const list = await owner.get('/api/vie/access');
    assert.ok(!JSON.stringify(list.json).includes(runnerToken));
  });
});

describe('profil, import, notification', () => {
  test('profil proposé par la veille puis validé par moi ; le contexte de la veille ne contient pas mes coordonnées', async () => {
    const draft = await runnerCall('put', '/profile-draft', { data: fx('profile'), divergences: [{ field: 'certifications.TOEIC', values: [{ source: 'CV A', value: '905' }, { source: 'CV B', value: '885' }] }] });
    assert.equal(draft.status, 200, draft.text);
    const v = draft.json.draft_version;
    const refused = await owner.post('/api/vie/profile/validate', { body: { version: v }, ...W });
    assert.equal(refused.status, 422);
    assert.equal(refused.json.error, 'divergences_unresolved');
    const p = fx('profile');
    assert.equal((await owner.put('/api/vie/profile/draft', { body: { data: p, divergences: [{ field: 'certifications.TOEIC', values: [], resolution: 'Valeur du relevé officiel' }] }, ...W })).status, 200);
    const ok = await owner.post('/api/vie/profile/validate', { body: { version: v }, ...W });
    assert.equal(ok.status, 200, ok.text);
    const ctx = await anon.get('/api/vie/runner/context', svc(runnerToken));
    assert.equal(ctx.json.profile.version, v);
    assert.equal(ctx.json.profile.data.contact, undefined);
    assert.ok(!JSON.stringify(ctx.json).includes(p.contact.email));
  });

  test('photo et champs personnels : propriétaire seul, jamais transmis à la veille, jamais effacés par elle', async () => {
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 500, height: 500, channels: 3, background: '#557799' } }).png().toBuffer();
    const fd = (buf, type = 'image/png', name = 'photo.png') => { const f = new FormData(); f.append('file', new Blob([buf], { type }), name); return f; };
    assert.equal((await owner.post('/api/vie/profile/photo', { body: fd(png) })).status, 403, 'en-tête anti-CSRF exigé');
    assert.equal((await member.post('/api/vie/profile/photo', { body: fd(png), ...W })).status, 403);
    const fake = await owner.post('/api/vie/profile/photo', { body: fd(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/png'), ...W });
    assert.equal(fake.status, 415, 'reconnue à ses octets, pas à son type déclaré');
    const up = await owner.post('/api/vie/profile/photo', { body: fd(png), ...W });
    assert.equal(up.status, 201, up.text);
    assert.deepEqual([up.json.width, up.json.height], [600, 800]);
    const id = up.json.photo_id;
    const img = await owner.get(`/api/vie/profile/photo/${id}`, { raw: true });
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    assert.match(img.headers.get('cache-control'), /private.*no-store/);
    assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await member.get(`/api/vie/profile/photo/${id}`)).status, 403);
    assert.equal((await anon.get(`/api/vie/profile/photo/${id}`)).status, 401);
    assert.equal((await owner.get('/api/vie/profile/photo/..%2F..%2Fdata.sqlite')).status, 404);

    const p = fx('profile');
    p.identity = { ...p.identity, photo_id: id, nationality_fr: 'Nationalité française', birth_date: '2001-10-11', show_personal: true };
    const d = await owner.put('/api/vie/profile/draft', { body: { data: p }, ...W });
    assert.equal((await owner.post('/api/vie/profile/validate', { body: { version: d.json.draft_version }, ...W })).status, 200);
    const ctx = await anon.get('/api/vie/runner/context', svc(runnerToken));
    const seen = JSON.stringify(ctx.json);
    for (const v of [id, 'Nationalité française', '2001-10-11', p.contact.email]) assert.ok(!seen.includes(v), v);
    // La veille propose un profil (sans ce qu'elle ne voit pas) : le brouillon garde tout.
    const draft = await runnerCall('put', '/profile-draft', { data: ctx.json.profile.data });
    assert.equal(draft.status, 200, draft.text);
    const state = (await owner.get('/api/vie/profile')).json;
    assert.equal(state.draft.version, draft.json.draft_version);
    assert.equal(state.draft.data.identity.photo_id, id);
    assert.equal(state.draft.data.identity.birth_date, '2001-10-11');
    assert.equal(state.draft.data.contact.email, p.contact.email);
    assert.equal((await owner.post('/api/vie/profile/validate', { body: { version: draft.json.draft_version }, ...W })).status, 200);
  });

  test('associer un appareil : code court, jeton d\'appareil, cible push', async () => {
    const code = await owner.post('/api/vie/access/pairing-code', W);
    assert.equal(code.status, 201);
    assert.match(code.json.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal((await anon.post('/api/vie/mobile/pair', { body: { code: 'AAAA-BBBB', name: 'x' } })).status, 400);
    const pair = await anon.post('/api/vie/mobile/pair', { body: { code: code.json.code.toLowerCase(), name: 'Pixel', platform: 'android', app_version: '0.9.0' } });
    assert.equal(pair.status, 201, pair.text);
    deviceToken = pair.json.device_token;
    assert.equal(pair.json.push.provider, 'file');
    // Un code ne sert qu'une fois.
    assert.equal((await anon.post('/api/vie/mobile/pair', { body: { code: code.json.code } })).status, 400);
    assert.equal((await anon.put('/api/vie/mobile/push-target', { body: { provider: 'file', token: 'device-target-1' }, ...svc(deviceToken) })).status, 200);
    // Le jeton d'appareil n'ouvre ni la veille ni les routes du propriétaire.
    assert.equal((await anon.get('/api/vie/runner/context', svc(deviceToken))).status, 401);
    assert.equal((await anon.get('/api/vie/overview', svc(deviceToken))).status, 401);
  });

  let offerId;
  test('import : création → UNE notification minimale, avant tout document ; rejeu idempotent', async () => {
    const run = await runnerCall('post', '/runs', { coverage: { sources: ['Mon Volontariat International'] } });
    assert.equal(run.status, 201);
    const body = { ...fx('offer'), run_id: run.json.run_id };
    const key = `import-${Date.now()}`;
    const r1 = await runnerCall('post', '/offers', body, key);
    assert.equal(r1.status, 201, r1.text);
    assert.equal(r1.json.created, true);
    assert.equal(r1.json.event, true);
    offerId = r1.json.offer_id;
    const r2 = await runnerCall('post', '/offers', body, key);
    assert.equal(r2.headers.get('idempotent-replayed'), 'true');
    assert.deepEqual(r2.json, r1.json);
    // Même clé, autre corps → refus.
    assert.equal((await runnerCall('post', '/offers', { ...body, retained: false }, key)).status, 422);
    // Nouvel import de la même annonce (autre clé) : mise à jour, pas de 2e alerte.
    const r3 = await runnerCall('post', '/offers', body);
    assert.equal(r3.json.created, false);
    assert.equal(r3.json.event, false);

    const msgs = await until(() => { const m = pushed().filter((x) => x.data.type === 'new_offer'); return m.length ? m : null; });
    assert.equal(msgs.length, 1);
    const m = msgs[0];
    assert.equal(m.highPriority, true);
    assert.deepEqual(Object.keys(m.data).sort(), ['created_at', 'event_id', 'expires_at', 'path', 'type', 'v']);
    assert.equal(m.data.path, `/vie/${offerId}`);
    const raw = JSON.stringify(m);
    for (const secret of ['Exemple Japan', 'Software', fx('profile').contact.email, runnerToken, deviceToken]) assert.ok(!raw.includes(secret), secret);
    // Aucun document à ce stade : la notification ne les a pas attendus.
    const d = await owner.get(`/api/vie/offers/${offerId}`);
    assert.equal(d.json.offer.documents.state, 'none');

    // Le téléphone revérifie avant d'afficher.
    const ev = await anon.get(`/api/vie/mobile/events/${m.data.event_id}`, svc(deviceToken));
    assert.equal(ev.json.relevant, true);
    assert.equal(ev.json.display.title, 'Nouvelle offre V.I.E.');
    assert.ok(!ev.json.display.body.includes('Exemple'), 'contenu générique par défaut');
    assert.equal((await anon.post(`/api/vie/mobile/events/${m.data.event_id}/ack`, { body: { state: 'displayed' }, ...svc(deviceToken) })).status, 200);
  });

  test('deux offres de la même passe → UN message groupé vers la liste', async () => {
    const before = pushed().filter((x) => x.data.type === 'new_offer').length;
    const base = fx('offer');
    for (const n of [1, 2]) {
      const b = structuredClone(base);
      b.source.reference = `VIE-90000${n}`;
      b.source.url = `https://mon-vie-via.businessfrance.fr/offres/90000${n}`;
      b.offer.links.offer = b.source.url;
      b.offer.title = `VIE - Data Engineer ${n}`;
      b.offer.city = n === 1 ? 'Osaka' : 'Séoul';
      b.offer.country = n === 1 ? 'JP' : 'KR';
      assert.equal((await runnerCall('post', '/offers', b)).status, 201);
    }
    const msgs = await until(() => { const m = pushed().filter((x) => x.data.type === 'new_offer'); return m.length > before ? m : null; });
    await sleep(1500);
    const after = pushed().filter((x) => x.data.type === 'new_offer');
    assert.equal(after.length, before + 1, 'un seul message pour la passe');
    assert.equal(msgs.at(-1).data.path, '/vie?filtre=a-traiter');
    const ev = await anon.get(`/api/vie/mobile/events/${msgs.at(-1).data.event_id}`, svc(deviceToken));
    assert.equal(ev.json.count, 2);
    assert.equal(ev.json.display.title, '2 nouvelles offres V.I.E.');
  });

  test('mode migration : import silencieux, sans notification', async () => {
    assert.equal((await owner.put('/api/vie/settings', { body: { import_mode: 'migration' }, ...W })).status, 200);
    const before = pushed().filter((x) => x.data.type === 'new_offer').length;
    const b = structuredClone(fx('offer'));
    b.source.reference = 'VIE-777777';
    b.offer.title = 'VIE - Ancienne offre';
    b.offer.links.offer = 'https://mon-vie-via.businessfrance.fr/offres/777777';
    const r = await runnerCall('post', '/offers', b);
    assert.equal(r.json.event, false);
    await sleep(1500);
    assert.equal(pushed().filter((x) => x.data.type === 'new_offer').length, before);
    assert.equal((await owner.put('/api/vie/settings', { body: { import_mode: 'normal' }, ...W })).status, 200);
  });

  test('liens d\'annonce non fiables refusés', async () => {
    for (const bad of ['javascript:alert(1)', 'http://127.0.0.1/x', 'https://baptiste-niszczota.com/api/vie/overview', 'https://x.example.com/apply?token=abc', 'file:///etc/passwd']) {
      const b = structuredClone(fx('offer'));
      b.source.reference = `VIE-BAD-${Math.random()}`;
      b.offer.links.apply = bad;
      const r = await runnerCall('post', '/offers', b);
      assert.equal(r.status, 422, bad);
      assert.equal(r.json.error, 'unsafe_link');
    }
  });

  test('documents : contenu inventé refusé, contenu valide → 12 fichiers Word/PDF vérifiés, Pages « non configuré »', async () => {
    const gen = fx('generation');
    const ctx = await anon.get('/api/vie/runner/context', svc(runnerToken));
    gen.profile_version = ctx.json.profile.version;

    const bad = structuredClone(gen);
    bad.cv.model_a.fr.summary = 'J\'ai augmenté le chiffre d\'affaires de 300 % chez [Entreprise].';
    const refused = await runnerCall('post', `/offers/${offerId}/generations`, bad);
    assert.equal(refused.status, 422);
    const codes = refused.json.errors.map((e) => e.code);
    assert.ok(codes.includes('placeholder'));
    assert.ok(codes.includes('unverified_number'));

    const unknown = structuredClone(gen);
    unknown.cv.model_b.en.experiences[0].ref = 'exp-404';
    const unk = await runnerCall('post', `/offers/${offerId}/generations`, unknown);
    assert.ok(unk.json.errors?.some((e) => e.code === 'unknown_ref'), unk.text);

    const created = await runnerCall('post', `/offers/${offerId}/generations`, gen);
    assert.equal(created.status, 201, created.text);
    const detail = await until(async () => {
      const d = await owner.get(`/api/vie/offers/${offerId}`);
      return d.json.offer.documents.state === 'ready' ? d : null;
    }, { timeout: 30000, step: 300 });
    assert.equal(detail.json.offer.documents.label, 'Word/PDF prêts, Pages non configuré');
    const docs = detail.json.generations[0].documents;
    assert.equal(docs.length, 18);
    const ready = docs.filter((d) => d.status === 'ready');
    assert.equal(ready.length, 12);
    assert.ok(docs.filter((d) => d.format === 'pages').every((d) => d.status === 'not_configured'));
    for (const d of ready) {
      assert.match(d.file_name, /^Camille_Exemple_(CV_Modele[AB]|Lettre|CoverLetter)_Exemple-Japan-K-K_[A-Za-z0-9-]+_JP_(FR|EN)_VIE-224466_\d{8}\.(docx|pdf)$/, d.file_name);
      assert.ok(d.file_name.length <= 150);
    }
    assert.equal(new Set(ready.map((d) => d.file_name)).size, 12);

    const man = await owner.get(`/api/vie/generations/${detail.json.generations[0].id}/manifest`);
    assert.equal(man.json.matrix.length, 6);
    assert.match(man.json.matrix[0].formats.docx.sha256, /^[0-9a-f]{64}$/);
  });

  test('téléchargements : fichier seul, ZIP sans doublon de lettre, sélection incomplète signalée', async () => {
    const one = await owner.get(`/api/vie/offers/${offerId}/download?model=a&lang=en&format=pdf&content=cv`, { raw: true });
    assert.equal(one.status, 200);
    assert.equal(one.headers.get('content-type'), 'application/pdf');
    assert.match(one.headers.get('content-disposition'), /^attachment; filename="Camille_Exemple_CV_ModeleA_.*_EN_.*\.pdf"$/);
    assert.match(one.headers.get('cache-control'), /no-store/);
    const pdf = Buffer.from(await one.arrayBuffer());
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');

    const all = await owner.get(`/api/vie/offers/${offerId}/download?model=both&lang=both&format=docx&content=both`, { raw: true });
    assert.equal(all.status, 200);
    assert.equal(all.headers.get('content-type'), 'application/zip');
    const z = readZip(Buffer.from(await all.arrayBuffer()));
    assert.equal(z.names.length, 6, '4 CV + 2 lettres, la lettre n\'est pas dupliquée');
    for (const n of z.names) assert.ok(readZip(z.read(n)).has('word/document.xml'));

    const incomplete = await owner.get(`/api/vie/offers/${offerId}/download?format=all`);
    assert.equal(incomplete.status, 409);
    assert.equal(incomplete.json.plan.missing.length, 6);
    assert.ok(incomplete.json.plan.missing.every((m) => m.format === 'pages' && m.status === 'not_configured'));
    assert.equal(incomplete.json.plan.ready.length, 12);
    const partial = await owner.get(`/api/vie/offers/${offerId}/download?format=all&partial=1`, { raw: true });
    assert.equal(readZip(Buffer.from(await partial.arrayBuffer())).names.length, 12);

    assert.equal((await member.get(`/api/vie/offers/${offerId}/download?format=pdf`)).status, 403);
    assert.equal((await anon.get(`/api/vie/offers/${offerId}/download?format=pdf`, svc(deviceToken))).status, 401);
  });

  test('convertisseur Pages : un .docx renommé est refusé, un vrai paquet Pages est accepté', async () => {
    const c = await owner.post('/api/vie/access/credentials', { body: { kind: 'converter', name: 'Mac' }, ...W });
    const cvt = c.json.token;
    const claim = await anon.post('/api/vie/converter/jobs/claim', { body: { max: 2 }, ...svc(cvt) });
    assert.equal(claim.json.jobs.length, 2);
    const [job, job2] = claim.json.jobs;
    const src = await anon.get(`/api/vie/converter/jobs/${job.job_id}/source`, { ...svc(cvt), raw: true });
    const docx = Buffer.from(await src.arrayBuffer());
    const put = (buf, sha) => fetch(`${srv.base}/api/vie/converter/jobs/${job.job_id}/result`, {
      method: 'PUT', body: buf, headers: { authorization: `Bearer ${cvt}`, 'content-type': 'application/octet-stream', 'x-content-sha256': sha },
    });
    const { createHash } = await import('node:crypto');
    const sha = (b) => createHash('sha256').update(b).digest('hex');
    const renamed = await put(docx, sha(docx));
    assert.equal(renamed.status, 422);
    assert.equal((await renamed.json()).reason, 'docx_renamed');

    // Le travail est repris après l'échec : nouvelle prise, puis vrai résultat.
    const again = await anon.post('/api/vie/converter/jobs/claim', { body: { max: 1 }, ...svc(cvt) });
    const job3 = again.json.jobs[0];
    const pages = zipBuffers([{ name: 'Index/Document.iwa', data: Buffer.alloc(200, 1) }, { name: 'Metadata/Properties.plist', data: '<plist/>' }, { name: 'preview.jpg', data: Buffer.alloc(300, 2) }]);
    const ok = await fetch(`${srv.base}/api/vie/converter/jobs/${job3.job_id}/result`, {
      method: 'PUT', body: pages, headers: { authorization: `Bearer ${cvt}`, 'content-type': 'application/octet-stream', 'x-content-sha256': sha(pages) },
    });
    assert.equal(ok.status, 200, await ok.clone().text());
    const bad = await fetch(`${srv.base}/api/vie/converter/jobs/${job2.job_id}/result`, {
      method: 'PUT', body: pages, headers: { authorization: `Bearer ${cvt}`, 'content-type': 'application/octet-stream', 'x-content-sha256': '0'.repeat(64) },
    });
    assert.equal(bad.status, 422);
    const d = await owner.get(`/api/vie/offers/${offerId}`);
    assert.equal(d.json.offer.documents.label, 'Word/PDF prêts, Pages en attente');
  });

  test('le téléphone : résumé sans contenu de CV, relevé périodique', async () => {
    const s = await anon.get('/api/vie/mobile/summary', svc(deviceToken));
    assert.equal(s.status, 200);
    assert.equal(s.json.counts.to_apply, 4, 'les 3 offres notifiées + celle importée en silence');
    assert.ok(s.json.next.every((n) => n.path.startsWith('/vie/')));
    assert.ok(!JSON.stringify(s.json).includes(fx('profile').contact.email));
    const f = await anon.get('/api/vie/mobile/feed?since=1', svc(deviceToken));
    assert.ok(f.json.events.some((e) => e.type === 'new_offer'));
  });

  test('éditeur : aperçu fidèle, version corrigée à la main « à vérifier », relecture rendue par la veille', async () => {
    const d0 = await owner.get(`/api/vie/offers/${offerId}`);
    const base = d0.json.generations[0];
    const ed = await owner.get(`/api/vie/generations/${base.id}/editor`);
    assert.equal(ed.status, 200, ed.text);
    assert.equal(ed.json.generation.source, 'runner');
    assert.ok(ed.json.profile.experiences.some((e) => e.id === 'exp-1'));
    assert.ok(ed.json.templates.cv.model_a.slots.bullets.per_experience >= 1);
    const content = structuredClone(ed.json.content);

    // Aperçu : relevé de la mise en page du PDF, une page, langues en anglais.
    content.cv.model_a.en.headline = 'Full-stack developer — web tools for sales teams';
    const pv = await owner.post(`/api/vie/offers/${offerId}/preview`, { body: { doc: 'cv.model_a.en', content }, ...W });
    assert.equal(pv.status, 200, pv.text);
    assert.equal(pv.json.layout.fit.pages, 1);
    const text = pv.json.layout.pages[0].items.map((i) => i.t).join(' ').replace(/\s+/g, ' ');
    // Modèle A : l'accroche en capitales, les langues dans la bande latérale.
    assert.ok(text.includes('WEB TOOLS FOR SALES TEAMS'), text);
    assert.ok(text.includes('English:') && text.includes('Fluent, C1, TOEIC 950'), text);
    assert.ok(!text.includes('débutant'), 'la note privée n\'est jamais imprimée');
    assert.ok(Array.isArray(pv.json.coverage.missing));
    assert.equal((await owner.post(`/api/vie/offers/${offerId}/preview`, { body: { doc: 'cv.model_z.en', content }, ...W })).status, 422);
    assert.equal((await member.post(`/api/vie/offers/${offerId}/preview`, { body: { doc: 'cv.model_a.en', content }, ...W })).status, 403);

    // Trop long pour une page : refusé avec le nombre de lignes en trop.
    const long = structuredClone(content);
    const filler = 'Conception et suivi d\'une application React et Node.js utilisée par 40 agences, migration d\'une base SQLite vers une API REST et documentation technique bilingue';
    long.cv.model_b.fr.summary = `${filler}. ${filler}.`;
    long.cv.model_b.fr.experiences = long.cv.model_b.fr.experiences.map((e) => ({ ...e, bullets: Array(8).fill(`${filler}, ${filler}`.slice(0, 290)) }));
    long.cv.model_b.fr.education = long.cv.model_b.fr.education.map((e) => ({ ...e, bullets: Array(4).fill(filler) }));
    const tooLong = await owner.post(`/api/vie/offers/${offerId}/generations`, { body: { base_generation_id: base.id, content: long }, ...W });
    assert.equal(tooLong.status, 422, tooLong.text);
    assert.ok(tooLong.json.errors.some((e) => e.code === 'too_long' && e.where === 'cv.model_b.fr' && /ligne/.test(e.detail)), tooLong.text);
    assert.ok(tooLong.json.warnings.some((e) => e.code === 'too_many_bullets'), 'mes dépassements de bornes avertissent sans bloquer');

    // Version corrigée : nouvelle version, source « owner », à vérifier.
    const saved = await owner.post(`/api/vie/offers/${offerId}/generations`, { body: { base_generation_id: base.id, content }, ...W });
    assert.equal(saved.status, 201, saved.text);
    assert.equal(saved.json.version, base.version + 1);
    const d1 = await until(async () => {
      const d = await owner.get(`/api/vie/offers/${offerId}`);
      return d.json.offer.documents.state === 'ready' ? d : null;
    }, { timeout: 30000, step: 300 });
    const g1 = d1.json.generations[0];
    assert.equal(g1.source, 'owner');
    assert.equal(g1.base_generation_id, base.id);
    assert.equal(g1.review.state, 'requested');
    assert.match(d1.json.offer.documents.label, /à vérifier/);
    assert.equal(g1.fit['cv.model_a.en'] > 0, true);

    // La veille la voit dans son contexte et lit de quoi la relire.
    const ctx = await anon.get('/api/vie/runner/context', svc(runnerToken));
    assert.ok(ctx.json.reviews.some((r) => r.generation_id === g1.id));
    assert.equal(ctx.json.cv_templates.schema, 'vie-cv-templates/1');
    const mat = await anon.get(`/api/vie/runner/generations/${g1.id}/review-material`, svc(runnerToken));
    assert.equal(mat.status, 200, mat.text);
    assert.equal(mat.json.content.cv.model_a.en.headline, 'Full-stack developer — web tools for sales teams');
    assert.ok(mat.json.auto_check['cv.model_a.en']);
    assert.ok(!mat.text.includes(fx('profile').contact.email), 'jamais de coordonnées');
    assert.equal((await anon.get(`/api/vie/runner/generations/${g1.id}/review-material`, svc(deviceToken))).status, 401);

    const bad = await runnerCall('post', `/generations/${g1.id}/review`, { verdict: 'peut-être', summary: 'x' });
    assert.equal(bad.status, 422);
    const review = {
      verdict: 'adjust', summary: 'Cohérent avec l\'offre ; la gestion de projet mériterait une ligne.',
      points: [{ level: 'warn', where: 'cv.model_a.en.summary', text: 'Le résumé ne cite pas la gestion de projet.' }],
      missing: ['Gestion de projet'], suggestions: [{ where: 'cv.model_a.en.experiences[0]', text: 'Mentionner le suivi des agences.' }],
    };
    const rv = await runnerCall('post', `/generations/${g1.id}/review`, review);
    assert.equal(rv.status, 200, rv.text);
    assert.equal((await runnerCall('post', `/generations/${g1.id}/review`, review)).json.error, 'review_not_requested');
    const d2 = await owner.get(`/api/vie/offers/${offerId}`);
    assert.equal(d2.json.generations[0].review.state, 'done');
    assert.equal(d2.json.generations[0].review.result.missing[0], 'Gestion de projet');
    assert.ok(!(await anon.get('/api/vie/runner/context', svc(runnerToken))).json.reviews.some((r) => r.generation_id === g1.id));

    // Je peux redemander une relecture.
    assert.equal((await owner.post(`/api/vie/generations/${g1.id}/review-request`, W)).json.review_state, 'requested');
  });

  test('style : choisi par moi, imposé aux versions de la veille ; aperçu cliquable et mesuré', async () => {
    // Couleur trop claire : refusée, en le disant.
    const pale = await owner.put('/api/vie/settings', { body: { cv_style: { model_a: { accent: '#9EA7FF' } } }, ...W });
    assert.equal(pale.status, 422);
    assert.equal(pale.json.error, 'low_contrast');
    const set = await owner.put('/api/vie/settings', { body: { cv_style: { model_a: { accent: '#0f5e63', hidden: ['engagements', 'experience'], size: 0.96 } } }, ...W });
    assert.equal(set.status, 200, set.text);
    assert.equal(set.json.settings.cv_style.model_a.accent, '#0F5E63');
    assert.deepEqual(set.json.settings.cv_style.model_a.hidden, ['engagements'], 'les expériences ne se masquent pas');
    assert.equal(set.json.settings.cv_style.model_b.accent, '#202124', 'l\'autre gabarit garde son style');

    // La veille ne choisit pas le style : le sien est remplacé par mon défaut.
    const gen = fx('generation');
    gen.profile_version = (await anon.get('/api/vie/runner/context', svc(runnerToken))).json.profile.version;
    gen.cv.model_a.fr.style = { accent: '#000000', hidden: ['skills'] };
    const created = await runnerCall('post', `/offers/${offerId}/generations`, gen);
    assert.equal(created.status, 201, created.text);
    const ed = await owner.get(`/api/vie/generations/${created.json.generation_id || created.json.id}/editor`);
    assert.equal(ed.status, 200, ed.text);
    assert.equal(ed.json.content.cv.model_a.fr.style.accent, '#0F5E63');
    assert.deepEqual(ed.json.content.cv.model_a.fr.style.hidden, ['engagements']);
    assert.equal(ed.json.content.cv.model_b.fr.style.accent, '#202124');
    assert.equal(ed.json.default_style.model_a.size, 0.96);
    assert.ok(ed.json.templates.cv.model_a.style.presets.length >= 4);
    assert.ok(ed.json.versions.length >= 3 && ed.json.versions.every((v) => v.id && v.version && v.source));
    assert.equal(typeof ed.json.profile.has_photo, 'boolean', 'seulement l\'existence d\'une photo, pas son identifiant');
    const ctx = await anon.get('/api/vie/runner/context', svc(runnerToken));
    assert.ok(!JSON.stringify(ctx.json.cv_templates).includes('presets'), 'la veille ne voit pas les réglages de style');

    // Aperçu : zones cliquables par source, mesure des lignes, section masquée absente.
    const content = structuredClone(ed.json.content);
    content.cv.model_a.fr.style = { ...content.cv.model_a.fr.style, hidden: ['skills'], size: 'auto' };
    const pv = await owner.post(`/api/vie/offers/${offerId}/preview`, { body: { doc: 'cv.model_a.fr', content }, ...W });
    assert.equal(pv.status, 200, pv.text);
    const keys = new Set(pv.json.layout.pages[0].boxes.map((b) => b.k));
    for (const k of ['headline', 'exp:exp-1:0', 'section:experience', 'exphead:exp-1', 'profile:contact']) assert.ok(keys.has(k), k);
    assert.ok(!keys.has('section:skills') && ![...keys].some((k) => k.startsWith('skills:')));
    assert.ok(pv.json.layout.pages[0].boxes.find((b) => b.k === 'headline').s > 9);
    assert.ok(pv.json.layout.blocks.every((b) => b.lines >= 1 && b.fill >= 0 && b.fill <= 1));
    assert.deepEqual(pv.json.layout.pages[0].rects.map((r) => r.c), ['#0F5E63']);
    assert.ok(Array.isArray(pv.json.coverage.evidence));
    // Taille fixée trop grande pour le contenu : refus à l'enregistrement.
    const fixed = structuredClone(content);
    const filler = 'Conception et suivi d\'une application React et Node.js utilisée par 40 agences, avec documentation bilingue';
    fixed.cv.model_a.fr.style.size = 1;
    fixed.cv.model_a.fr.experiences = fixed.cv.model_a.fr.experiences.map((e) => ({ ...e, bullets: Array(8).fill(filler) }));
    fixed.cv.model_a.fr.education = fixed.cv.model_a.fr.education.map((e) => ({ ...e, bullets: Array(4).fill(filler) }));
    fixed.cv.model_a.fr.summary = `${filler}. ${filler}. ${filler}. ${filler}.`;
    const pf = await owner.post(`/api/vie/offers/${offerId}/preview`, { body: { doc: 'cv.model_a.fr', content: fixed }, ...W });
    assert.equal(pf.json.layout.fit.fixed, true);
    assert.equal(pf.json.layout.fit.fits, false);
    const refused = await owner.post(`/api/vie/offers/${offerId}/generations`, { body: { base_generation_id: ed.json.generation.id, content: fixed }, ...W });
    assert.equal(refused.status, 422);
    assert.ok(refused.json.errors.some((e) => e.code === 'too_long' && e.where === 'cv.model_a.fr'), refused.text);
    // Un style trop clair glissé dans une version : refusé.
    const pale2 = structuredClone(content);
    pale2.cv.model_b.en.style = { accent: '#FFE600' };
    const r2 = await owner.post(`/api/vie/offers/${offerId}/generations`, { body: { base_generation_id: ed.json.generation.id, content: pale2 }, ...W });
    assert.equal(r2.status, 422);
    assert.ok(r2.json.errors.some((e) => e.code === 'low_contrast' && e.where === 'cv.model_b.en.style'), r2.text);
  });

  test('« Candidature envoyée » : seule l\'action explicite, la veille ne peut pas le faire, version contrôlée', async () => {
    const d = await owner.get(`/api/vie/offers/${offerId}`);
    const v = d.json.offer.tracking.version;
    // Télécharger ou ouvrir ne change rien.
    assert.equal(d.json.offer.tracking.state, 'new');
    assert.equal((await runnerCall('post', `/offers/${offerId}/tracking`, { action: 'mark_applied' })).status, 401);
    assert.equal((await owner.post(`/api/vie/offers/${offerId}/tracking`, { body: { action: 'mark_applied', expected_version: v + 5 }, ...W })).status, 409);
    const ok = await owner.post(`/api/vie/offers/${offerId}/tracking`, { body: { action: 'mark_applied', expected_version: v }, ...W });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.json.tracking.state, 'applied');
    assert.equal(ok.json.tracking.applied_generation_id, d.json.generations[0].id);
    const s = await anon.get('/api/vie/mobile/summary', svc(deviceToken));
    assert.equal(s.json.counts.to_apply, 3);
    // L'automate ne réadapte pas une candidature envoyée.
    const gen = fx('generation');
    gen.profile_version = (await anon.get('/api/vie/runner/context', svc(runnerToken))).json.profile.version;
    assert.equal((await runnerCall('post', `/offers/${offerId}/generations`, gen)).json.error, 'offer_closed');
    // La suite de la candidature : l'entretien, visible dans les statistiques
    // (réservées au propriétaire, comme le reste).
    const iv = await owner.post(`/api/vie/offers/${offerId}/tracking`, { body: { action: 'set_outcome', outcome: 'interview', expected_version: ok.json.tracking.version }, ...W });
    assert.equal(iv.status, 200, iv.text);
    assert.equal(iv.json.tracking.state, 'interview');
    assert.equal((await member.get('/api/vie/stats')).status, 403);
    assert.equal((await anon.get('/api/vie/stats', svc(runnerToken))).status, 401);
    const st = await owner.get('/api/vie/stats');
    assert.equal(st.status, 200);
    assert.equal(st.json.pays.JP.envoyees, 1);
    assert.equal(st.json.pays.JP.entretiens, 1);
    assert.equal(st.json.total.total, st.json.pays.JP.total + st.json.pays.KR.total);
    assert.ok(!JSON.stringify(st.json).includes(fx('offer').offer.company.name), 'des chiffres, pas d\'offres');
    assert.equal((await runnerCall('post', `/offers/${offerId}/generations`, gen)).json.error, 'offer_closed');
    // L'ancienne alerte n'est plus pertinente : le téléphone la retirera.
    const evId = pushed().find((x) => x.data.type === 'new_offer').data.event_id;
    assert.equal((await anon.get(`/api/vie/mobile/events/${evId}`, svc(deviceToken))).json.relevant, false);
    // Un signal silencieux est parti vers l'appareil.
    await until(() => pushed().some((x) => x.data.type === 'sync'));
  });

  test('dissocier : le jeton d\'appareil cesse de fonctionner', async () => {
    assert.equal((await anon.post('/api/vie/mobile/unpair', svc(deviceToken))).status, 200);
    assert.equal((await anon.get('/api/vie/mobile/summary', svc(deviceToken))).status, 401);
  });

  test('révocation : la veille perd l\'accès immédiatement', async () => {
    const list = await owner.get('/api/vie/access');
    const id = list.json.credentials.find((c) => c.kind === 'runner' && !c.revoked_at).id;
    assert.equal((await owner.delete(`/api/vie/access/credentials/${id}`, W)).status, 200);
    assert.equal((await anon.get('/api/vie/runner/context', svc(runnerToken))).status, 401);
  });
});
