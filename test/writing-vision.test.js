import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { normalizeVision } from '../server/settings/vision.js';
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

describe('« Ma vision » — normalisation', () => {
  it('garde les valeurs connues, retombe sur le défaut pour le reste', () => {
    const v = normalizeVision({
      design: { mode: 'quote', emblem: 'plume', surface: 'inconnue', accent: '#AABBCC', showCycle: false, showTitle: 'oui', pirate: 1 },
      text: { fr: { quote: 'Une phrase', steps: [{ k: 'A', t: 'B', p: 'C' }, { k: '', t: ' ', p: '' }], cycle: ['x', '', 'y'], html: '<b>' }, de: { quote: 'nein' } },
    });
    assert.equal(v.design.mode, 'quote');
    assert.equal(v.design.emblem, 'plume');
    assert.equal(v.design.surface, 'verre', 'une valeur hors liste retombe sur le défaut');
    assert.equal(v.design.accent, '#aabbcc');
    assert.equal(v.design.showCycle, false);
    assert.equal(v.design.showTitle, true, 'un booléen mal typé est ignoré');
    assert.equal('pirate' in v.design, false);
    assert.deepEqual(Object.keys(v.text), ['fr'], 'seules fr/en/ko sont gardées');
    assert.equal(v.text.fr.quote, 'Une phrase');
    assert.equal(v.text.fr.steps.length, 1, 'une étape vide est retirée');
    assert.deepEqual(v.text.fr.cycle, ['x', 'y']);
    assert.equal('html' in v.text.fr, false);
  });

  it('borne les longueurs et refuse ce qui n\'est pas un objet', () => {
    const v = normalizeVision({ text: { fr: { quote: 'a'.repeat(5000), steps: Array.from({ length: 20 }, () => ({ k: 'k' })) } } });
    assert.equal(v.text.fr.quote.length, 600);
    assert.equal(v.text.fr.steps.length, 8);
    assert.equal(normalizeVision(null), null);
    assert.equal(normalizeVision([1, 2]), null);
    assert.equal(normalizeVision({ design: { accent: 'red' } }).design.accent, '');
  });
});

describe('« Ma vision » — API', () => {
  it('lecture publique : rien d\'enregistré au départ', async () => {
    const r = await fetcher(server.base).get('/api/settings/writing-vision');
    assert.equal(r.status, 200);
    assert.equal(r.json.vision, null);
  });

  it('écriture réservée à l\'admin', async () => {
    const anon = await fetcher(server.base).put('/api/settings/writing-vision', { body: { vision: { design: { mode: 'quote' } } } });
    assert.equal(anon.status, 401);
    const member = await loggedIn(MEMBER);
    const m = await member.put('/api/settings/writing-vision', { body: { vision: { design: { mode: 'quote' } } } });
    assert.equal(m.status, 403);
  });

  it('l\'admin enregistre, le site relit le document normalisé, puis revient au défaut', async () => {
    const admin = await loggedIn(ADMIN);
    const bad = await admin.put('/api/settings/writing-vision', { body: { vision: 'texte' } });
    assert.equal(bad.status, 400);
    const ok = await admin.put('/api/settings/writing-vision', {
      body: { vision: { design: { mode: 'quote', steps: 'frise' }, text: { fr: { quote: 'La perfection est une direction.' } } } },
    });
    assert.equal(ok.status, 200);
    const pub = await fetcher(server.base).get('/api/settings/writing-vision');
    assert.equal(pub.json.vision.design.mode, 'quote');
    assert.equal(pub.json.vision.design.steps, 'frise');
    assert.equal(pub.json.vision.text.fr.quote, 'La perfection est une direction.');
    const reset = await admin.delete('/api/settings/writing-vision');
    assert.equal(reset.status, 200);
    assert.equal((await fetcher(server.base).get('/api/settings/writing-vision')).json.vision, null);
  });
});
