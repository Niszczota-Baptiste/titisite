import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

// Mes V.I.E. — édition sur la page, réglages de style et aides à la retouche :
// la logique PURE du navigateur (src/components/vie/editing.js, diff.js),
// testée sans navigateur. Données FICTIVES.

// Le module serveur de génération ouvre la base : une base jetable.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vie-editing-'));
process.env.DB_PATH = path.join(dir, 'data.sqlite');
process.env.UPLOADS_DIR = path.join(dir, 'uploads');
process.env.JWT_SECRET = 'test';

const E = await import('../src/components/vie/editing.js');
const D = await import('../src/components/vie/diff.js');
const S = await import('../server/vie/render/style.js');
const { normalizeCv } = await import('../server/vie/generation.js');

const cv = () => ({
  headline: 'Développeuse full-stack',
  summary: 'Résumé',
  experiences: [
    { ref: 'exp-1', bullets: ['', 'Première puce imprimée', '   ', 'Deuxième puce imprimée'] },
    { ref: 'exp:2', bullets: ['Une puce'] },
  ],
  education: [{ ref: 'edu-1', bullets: ['Option systèmes distribués'] }],
  skills: [{ group: 'Vide', items: ['', ' '] }, { group: 'Langages', items: ['JavaScript', { ref: 'Python', label: null }] }],
  interests: ['', 'Photographie', { ref: 'Randonnée', label: 'Hiking' }],
});

describe('source de l\'aperçu → endroit du contenu', () => {
  test('la puce n° j de la page est la j-ième puce NON VIDE du contenu', () => {
    const v = cv();
    const t = E.targetOf('exp:exp-1:1', v);
    assert.deepEqual(t.path, ['experiences', 0, 'bullets', 3]);
    assert.equal(E.readTarget(v, t), 'Deuxième puce imprimée');
    const w = E.writeTarget(v, t, 'Puce corrigée');
    assert.equal(w.experiences[0].bullets[3], 'Puce corrigée');
    assert.equal(v.experiences[0].bullets[3], 'Deuxième puce imprimée', 'contenu d\'origine intact');
    assert.equal(w.experiences[1], v.experiences[1], 'le reste est partagé, pas recopié');
    // Une référence qui contient « : ».
    assert.deepEqual(E.targetOf('exp:exp:2:0', v).path, ['experiences', 1, 'bullets', 0]);
    assert.equal(E.targetOf('exp:exp-1:5', v), null);
    assert.equal(E.targetOf('exp:inconnue:0', v), null);
  });

  test('mêmes règles que le serveur : ce qu\'il garde, dans quel ordre', () => {
    const v = cv();
    const n = normalizeCv(v, 'model_a');
    // Le groupe sans compétence et l'intérêt vide disparaissent côté serveur.
    assert.equal(n.skills.length, 1);
    assert.equal(E.targetOf('skills:0', v).path[1], 1);
    assert.equal(n.interests[0].ref, 'Photographie');
    assert.deepEqual(E.targetOf('interest:0', v).path, ['interests', 1]);
    assert.equal(n.experiences[0].bullets[1], E.readTarget(v, E.targetOf('exp:exp-1:1', v)));
  });

  test('formation : une puce par ligne ; compétences : une liste à virgules qui garde ses objets', () => {
    const v = cv();
    const edu = E.targetOf('edu:edu-1', v);
    assert.equal(edu.type, 'lines');
    assert.deepEqual(E.writeTarget(v, edu, 'Une\nDeux').education[0].bullets, ['Une', 'Deux']);
    const sk = E.targetOf('skills:0', v);
    assert.equal(sk.type, 'items');
    assert.equal(E.readTarget(v, sk), 'JavaScript, Python');
    const w = E.writeTarget(v, sk, 'JavaScript, Python, SQL');
    assert.deepEqual(w.skills[1].items, ['JavaScript', { ref: 'Python', label: null }, 'SQL']);
  });

  test('titres, en-têtes, profil, lettre', () => {
    const v = cv();
    assert.deepEqual(E.targetOf('section:skills', v), { type: 'section', key: 'section:skills', section: 'skills' });
    assert.equal(E.targetOf('exphead:exp-1', v).type, 'entry');
    assert.equal(E.targetOf('profile:photo', v).what, 'photo');
    assert.equal(E.targetOf('interests', v).type, 'field');
    const letter = { subject: 'Objet', paragraphs: ['', 'Premier', 'Second'] };
    assert.deepEqual(E.targetOf('para:1', letter).path, ['paragraphs', 2]);
    assert.equal(E.targetOf('subject', letter).multiline, false);
    assert.equal(E.targetOf('n_importe_quoi', letter), null);
  });

  test('zones : union des lignes, textes modifiables au-dessus des en-têtes', () => {
    const boxes = [
      { k: 'summary', x: 10, y: 20, w: 100, h: 10, s: 9, f: 'Helvetica' },
      { k: 'summary', x: 10, y: 31, w: 60, h: 10, s: 9, f: 'Helvetica' },
      { k: 'section:summary', x: 10, y: 5, w: 50, h: 12, s: 14, f: 'Helvetica-Bold' },
      { k: 'exphead:exp-1', x: 10, y: 50, w: 200, h: 30 },
    ];
    assert.deepEqual(E.boxOf(boxes, 'summary'), { x: 10, y: 20, w: 100, h: 21, s: 9, f: 'Helvetica' });
    assert.equal(E.boxOf(boxes, 'absent'), null);
    const order = E.hitGroups(boxes).map(([k]) => k);
    assert.equal(order[order.length - 1], 'summary');
    assert.equal(E.hitGroups(boxes).find(([k]) => k === 'summary')[1].length, 2);
  });
});

describe('économie de lignes', () => {
  const blocks = [
    { k: 'summary', lines: 4, last_chars: 9, fill: 0.08 },
    { k: 'exp:exp-1:0', lines: 2, last_chars: 40, fill: 0.4 },
    { k: 'exp:exp-1:1', lines: 1, last_chars: 30, fill: 0.3 },
    { k: 'section:skills', lines: 2, last_chars: 2, fill: 0.02 },
    { k: 'edu:edu-1', lines: 3, last_chars: 14, fill: 0.15 },
  ];
  test('les coupes les moins chères : plusieurs lignes, dernière la plus courte, textes modifiables seulement', () => {
    assert.deepEqual(E.cheapestCuts(blocks).map((b) => b.k), ['summary', 'edu:edu-1', 'exp:exp-1:0']);
    assert.deepEqual(E.cheapestCuts(blocks, 1).map((b) => b.k), ['summary']);
  });
  test('dernière ligne presque vide', () => {
    assert.equal(E.shortLastLine(blocks[0]), true);
    assert.equal(E.shortLastLine(blocks[1]), false);
    assert.equal(E.shortLastLine(blocks[2]), false, 'une seule ligne : rien à gagner');
    assert.equal(E.shortLastLine(undefined), false);
  });
  test('clé de mesure d\'une puce du formulaire (indice brut → indice imprimé)', () => {
    const b = ['', 'Une', ' ', 'Deux'];
    assert.equal(E.bulletKey('exp-1', b, 3), 'exp:exp-1:1');
    assert.equal(E.bulletKey('exp-1', b, 0), null);
    assert.equal(E.liveIndex(b, 1), 0);
    assert.equal(E.rawIndex(b, 1), 3);
  });
});

describe('style', () => {
  test('les couleurs proposées sont lisibles ; le contraste est le même des deux côtés', () => {
    for (const g of ['A', 'B']) {
      for (const p of S.PRESETS[g]) {
        assert.ok(S.contrastWithWhite(p.accent) >= S.MIN_CONTRAST, `${g} ${p.id}`);
        assert.equal(E.contrastWithWhite(p.accent), S.contrastWithWhite(p.accent));
      }
    }
    for (const hex of ['#FFFFFF', '#000000', '#9EA7FF', '#3f3ceb', 'rouge']) assert.equal(E.contrastWithWhite(hex), S.contrastWithWhite(hex));
    assert.ok(S.contrastWithWhite('#000000') > 20);
  });

  test('normalisation : couleur mal formée → défaut ; trop claire → gardée pour être refusée', () => {
    const d = S.defaultStyle('model_a');
    assert.deepEqual(S.normalizeStyle(undefined, 'model_a'), d);
    assert.equal(S.normalizeStyle({ accent: 'bleu' }, 'model_a').accent, '#3F3CEB');
    const pale = S.normalizeStyle({ accent: '#ffe600' }, 'model_b');
    assert.equal(pale.accent, '#FFE600');
    assert.deepEqual(S.styleIssues(pale), [{ code: 'low_contrast', detail: '#FFE600' }]);
    assert.deepEqual(S.styleIssues(d), []);
    const s = S.normalizeStyle({ order: ['education', 'education', 'inconnue', 'summary'], hidden: ['experience', 'skills', 'skills', 'contact'], size: 0.5, photo: false }, 'model_a');
    assert.deepEqual(s.order.slice(0, 2), ['education', 'summary']);
    assert.equal(s.order.length, d.order.length);
    assert.deepEqual(s.hidden, ['skills'], 'expériences et coordonnées ne se masquent pas');
    assert.equal(s.size, 'auto');
    assert.equal(s.photo, false);
    assert.equal(S.normalizeStyle({ size: 0.92 }, 'model_a').size, 0.92);
  });

  test('le style du navigateur complète comme le serveur', () => {
    for (const variant of ['model_a', 'model_b']) {
      const desc = S.describeStyle(variant);
      for (const raw of [undefined, { accent: '#0f5e63' }, { order: ['education'], hidden: ['skills', 'nope'], size: 0.96 }, { photo: false, size: 2 }]) {
        assert.deepEqual(E.styleOf(raw, desc), S.normalizeStyle(raw, variant), JSON.stringify({ variant, raw }));
      }
    }
  });

  test('monter / descendre DANS sa colonne, masquer', () => {
    const desc = S.describeStyle('model_a');
    const st = E.styleOf(null, desc);
    const col = E.columnOf(desc.sections, 'skills');
    assert.equal(col, desc.sections.main);
    const down = E.moveSection(st, 'skills', 1, col);
    assert.deepEqual(E.inOrder(down, col), ['summary', 'experience', 'skills', 'education']);
    assert.deepEqual(E.inOrder(down, desc.sections.side), E.inOrder(st, desc.sections.side), 'la bande ne bouge pas');
    assert.equal(E.moveSection(st, 'summary', -1, col), st, 'déjà en tête');
    assert.deepEqual(E.inOrder(E.moveSection(st, 'contact', 1, desc.sections.side), desc.sections.side), ['languages', 'contact', 'interests', 'engagements']);
    const h = E.setHidden(st, 'skills', true);
    assert.deepEqual(h.hidden, ['skills']);
    assert.deepEqual(E.setHidden(h, 'skills', false).hidden, []);
    assert.ok(E.sameStyle(st, E.styleOf(undefined, desc)));
  });
});

describe('preuve d\'un mot-clé : ajout en un clic', () => {
  test('fait du profil → puce de l\'expérience (et l\'entrée si le CV ne la cite pas)', () => {
    const v = cv();
    const a = E.addBullet(v, 'experiences', 'exp-1', 'Encadrement de 2 stagiaires');
    assert.deepEqual(a.experiences[0].bullets, ['Première puce imprimée', 'Deuxième puce imprimée', 'Encadrement de 2 stagiaires']);
    assert.equal(E.addBullet(a, 'experiences', 'exp-1', 'Encadrement de 2 stagiaires'), a, 'pas de doublon');
    const b = E.addBullet(v, 'experiences', 'exp-9', 'Fait');
    assert.deepEqual(b.experiences[2], { ref: 'exp-9', bullets: ['Fait'] });
  });
  test('compétence → son groupe (nom français ou anglais), sinon un groupe nouveau', () => {
    const v = cv();
    const a = E.addSkill(v, { group: 'Langages', group_en: 'Languages' }, 'fr', 'Kotlin');
    assert.deepEqual(a.skills[1].items.map(E.itemRef), ['JavaScript', 'Python', 'Kotlin']);
    assert.equal(E.addSkill(a, { group: 'Langages' }, 'fr', 'kotlin'), a, 'pas de doublon');
    const en = E.addSkill(v, { group: 'Outils', group_en: 'Tools' }, 'en', 'Docker');
    assert.deepEqual(en.skills[2], { group: 'Tools', items: ['Docker'] });
  });
});

describe('comparer deux versions', () => {
  test('différence mot à mot, retours à la ligne compris, espaces ignorés', () => {
    const d = D.diffWords('Conception d\'une application React', 'Conception  d\'une API React\net Node.js');
    assert.deepEqual(d.map((p) => [p.op, p.words.join(' ')]), [
      ['eq', 'Conception d\'une'], ['del', 'application'], ['ins', 'API'], ['eq', 'React'], ['ins', '\n et Node.js'],
    ]);
    assert.deepEqual(D.diffWords('', ''), []);
    assert.ok(D.sameText('a  b\tc', 'a b c'));
    assert.ok(!D.sameText('a b', 'a\nb'));
    // Très long : pas de table géante, l'ancien barré et le nouveau.
    const big = Array(600).fill('mot').join(' ');
    const r = D.diffWords(big, `${big} fin`);
    assert.deepEqual(r.map((p) => p.op), ['del', 'ins']);
  });

  test('emplacements d\'un CV, reprendre un texte ou une expérience sans toucher au reste', () => {
    const a = cv();
    const b = structuredClone(a);
    b.headline = 'Ingénieure logiciel';
    b.experiences[0].bullets = ['Autre puce'];
    b.experiences.push({ ref: 'exp-3', bullets: ['Nouvelle'] });
    b.experiences = b.experiences.filter((e) => e.ref !== 'exp:2');
    const rows = D.compareDocs('cv', a, b).filter((r) => !r.same);
    assert.deepEqual(rows.map((r) => r.id), ['headline', 'exp:exp-1', 'exp:exp:2', 'exp:exp-3']);
    assert.equal(rows.find((r) => r.id === 'exp:exp-1').a, 'Première puce imprimée\nDeuxième puce imprimée', 'puces vides ignorées');
    assert.equal(D.takeSlot('cv', a, b, 'headline').headline, 'Ingénieure logiciel');
    assert.deepEqual(D.takeSlot('cv', a, b, 'exp:exp-1').experiences[0].bullets, ['Autre puce']);
    assert.ok(!D.takeSlot('cv', a, b, 'exp:exp:2').experiences.some((e) => e.ref === 'exp:2'), 'absente de l\'autre : retirée');
    assert.deepEqual(D.takeSlot('cv', a, b, 'exp:exp-3').experiences.at(-1), { ref: 'exp-3', bullets: ['Nouvelle'] });
    const taken = D.takeSlot('cv', a, b, 'exp:exp-1');
    taken.experiences[0].bullets.push('x');
    assert.deepEqual(b.experiences[0].bullets, ['Autre puce'], 'repris par copie');
  });

  test('style et lettre', () => {
    const txt = (s) => `couleur ${s?.accent || 'défaut'}`;
    const rows = D.compareDocs('cv', { style: { accent: '#0F5E63' } }, {}, { styleText: txt });
    assert.equal(rows.find((r) => r.id === 'style').same, false);
    assert.equal(D.takeSlot('cv', { style: { accent: '#0F5E63' }, headline: 'x' }, {}, 'style').style, undefined);
    const l = D.compareDocs('letter', { subject: 'A', paragraphs: ['Un', ''] }, { subject: 'A', paragraphs: ['Un', 'Deux'] });
    assert.deepEqual(l.filter((r) => !r.same).map((r) => r.id), ['paragraphs']);
    assert.deepEqual(D.takeSlot('letter', { paragraphs: ['Un'] }, { paragraphs: ['Un', 'Deux'] }, 'paragraphs').paragraphs, ['Un', 'Deux']);
  });
});
