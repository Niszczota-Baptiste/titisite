import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { DEFAULT_PUBLIC_SECTIONS, normalizeSections } from '../server/settings/sections.js';
import { sectionTitle } from '../src/site/labels.js';
import { pageCards, visibleSections } from '../src/site/routes.js';
import { UI } from '../src/site/strings.js';
import { bootServer, fetcher } from './harness.js';

let server;
const ADMIN = { email: 'admin@test.local', password: 'adminpw1-strong' };
const MEMBER = { email: 'member@test.local', password: 'memberpw1-strong' };

before(async () => { server = await bootServer(); });
after(async () => { await server.stop(); });

function loggedIn(creds) {
  const f = fetcher(server.base);
  return f.post('/api/auth/login', { body: creds }).then((r) => {
    assert.equal(r.status, 200, `login ${creds.email} → ${r.status}`);
    return f;
  });
}

describe('Sections du site — normalisation', () => {
  it('complète une liste enregistrée avant les grandes cartes et les diplômes', () => {
    // Ancienne forme : pas de `card`, pas de « certifications »
    const old = [
      { id: 'projects', visible: true }, { id: 'ecriture', visible: true }, { id: 'photos', visible: false },
      { id: 'music', visible: true }, { id: 'about', visible: true }, { id: 'education', visible: true },
      { id: 'experience', visible: true }, { id: 'current', visible: true }, { id: 'contact', visible: true },
    ];
    const out = normalizeSections(old);
    assert.equal(out.length, DEFAULT_PUBLIC_SECTIONS.length);
    const at = (id) => out.findIndex((s) => s.id === id);
    assert.equal(at('certifications'), at('education') + 1, 'une section nouvelle se range après sa voisine');
    assert.equal(out.find((s) => s.id === 'photos').visible, false, 'la visibilité enregistrée est gardée');
    assert.equal(out.find((s) => s.id === 'photos').card, true, 'carte par défaut quand rien n’est enregistré');
    assert.equal(out.find((s) => s.id === 'current').card, false);
  });

  it('garde le choix de carte, jamais de carte pour le contact, ignore l’inconnu', () => {
    const out = normalizeSections([
      { id: 'music', visible: true, card: false },
      { id: 'contact', visible: true, card: true },
      { id: 'pirate', visible: true, card: true },
      { id: 'music', visible: false, card: true },
    ]);
    assert.equal(out.find((s) => s.id === 'music').card, false);
    assert.equal(out.find((s) => s.id === 'music').visible, true, 'un doublon est ignoré');
    assert.equal(out.find((s) => s.id === 'contact').card, false);
    assert.equal(out.some((s) => s.id === 'pirate'), false);
    assert.equal(normalizeSections('non'), null);
  });
});

describe('Sections du site — grandes cartes côté site', () => {
  it('une carte suit la visibilité et l’ordre de sa section', () => {
    const list = normalizeSections([
      { id: 'experience', visible: true, card: true },
      { id: 'about', visible: true, card: false },
      { id: 'education', visible: false, card: true },
      { id: 'photos', visible: true, card: true },
    ]);
    const vis = visibleSections(list);
    const cards = pageCards(list, vis);
    assert.deepEqual(cards.profil, ['experience', 'certifications'], 'section cachée = pas de carte ; carte décochée = absente');
    assert.deepEqual(cards.creations.slice(0, 3), ['projects', 'ecriture', 'music'], 'les trois piliers restent en tête');
    assert.ok(cards.creations.includes('photos'));
    assert.equal(cards.creations.includes('current'), false, '« En cours » n’a pas de carte par défaut');
  });

  it('sans réglage enregistré, les cartes par défaut s’affichent', () => {
    const vis = visibleSections(null);
    const cards = pageCards(null, vis);
    assert.deepEqual(cards.profil, ['about', 'experience', 'education', 'certifications']);
    assert.deepEqual(cards.creations, ['projects', 'ecriture', 'music', 'photos']);
  });
});

describe('Sections du site — titres accordés au nombre', () => {
  const t = (k) => UI.fr[k] ?? k;
  const many = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: i, ...extra }));

  it('un titre au pluriel dès qu’il y a plusieurs éléments', () => {
    assert.equal(sectionTitle(t, 'experience', { experience: many(1) }), 'Expérience');
    assert.equal(sectionTitle(t, 'experience', { experience: many(3) }), 'Expériences');
    assert.equal(sectionTitle(t, 'education', { education: many(1) }), 'Formation');
    assert.equal(sectionTitle(t, 'education', { education: many(2) }), 'Formations');
    assert.equal(sectionTitle(t, 'photos', { photos: many(1) }), 'Photographie');
    assert.equal(sectionTitle(t, 'photos', { photos: many(8) }), 'Photographies');
    // Sans contenu chargé : le nom habituel, jamais d'erreur
    assert.equal(sectionTitle(t, 'experience', undefined), 'Expérience');
    assert.equal(sectionTitle(t, 'music', {}), 'Musique');
  });

  it('diplômes et certifications comptés séparément', () => {
    const certs = (d, c) => ({ certifications: [...many(d, { kind: 'diplome' }), ...many(c, { kind: 'certification' })] });
    assert.equal(sectionTitle(t, 'certifications', certs(1, 0)), 'Diplôme');
    assert.equal(sectionTitle(t, 'certifications', certs(2, 0)), 'Diplômes');
    assert.equal(sectionTitle(t, 'certifications', certs(0, 1)), 'Certification');
    assert.equal(sectionTitle(t, 'certifications', certs(1, 2)), 'Diplôme & certifications');
    assert.equal(sectionTitle(t, 'certifications', certs(0, 0)), 'Diplômes & certifications');
  });

  it('chaque langue a les titres accordés', () => {
    const keys = ['experienceMany', 'educationMany', 'photosOne', 'certTDipl1', 'certTDiplN', 'certTCert1', 'certTCertN', 'certTJoin'];
    for (const lang of Object.keys(UI)) for (const k of keys) assert.ok(UI[lang][k], `${lang}.${k}`);
  });
});

describe('Sections du site — API', () => {
  it('lecture publique avec le drapeau de carte', async () => {
    const r = await fetcher(server.base).get('/api/settings/public-sections');
    assert.equal(r.status, 200);
    const certs = r.json.sections.find((s) => s.id === 'certifications');
    assert.deepEqual(certs, { id: 'certifications', visible: true, card: true });
  });

  it('écriture réservée à l’admin, carte enregistrée et relue', async () => {
    const body = { sections: [{ id: 'photos', visible: true, card: false }] };
    assert.equal((await fetcher(server.base).put('/api/settings/public-sections', { body })).status, 401);
    const member = await loggedIn(MEMBER);
    assert.equal((await member.put('/api/settings/public-sections', { body })).status, 403);
    const admin = await loggedIn(ADMIN);
    const w = await admin.put('/api/settings/public-sections', { body });
    assert.equal(w.status, 200);
    const back = await fetcher(server.base).get('/api/settings/public-sections');
    assert.equal(back.json.sections.find((s) => s.id === 'photos').card, false);
    assert.equal(back.json.sections.length, DEFAULT_PUBLIC_SECTIONS.length);
  });
});

describe('Diplômes & certifications — collection', () => {
  it('vide au départ, écriture admin, lecture publique', async () => {
    const empty = await fetcher(server.base).get('/api/certifications');
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.json, []);
    const item = { kind: 'langue', title: { fr: 'TOPIK', en: 'TOPIK', ko: '토픽' }, issuer: 'NIIED', score: 'Niveau 4', date: '2024' };
    assert.equal((await fetcher(server.base).post('/api/certifications', { body: item })).status, 401);
    const admin = await loggedIn(ADMIN);
    const c = await admin.post('/api/certifications', { body: item });
    assert.equal(c.status, 201);
    const list = await fetcher(server.base).get('/api/certifications');
    assert.equal(list.json.length, 1);
    assert.equal(list.json[0].score, 'Niveau 4');
  });
});
