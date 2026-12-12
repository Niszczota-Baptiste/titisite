import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

// Mes V.I.E. — moteur de CV : gabarits à emplacements, langues traduites (la
// note privée n'est jamais imprimée), ordre antichronologique imposé, une page
// mesurée sur le PDF, version anglaise sans libellé resté en français.
// Données FICTIVES (test/fixtures/vie/).

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vie-cv-'));
process.env.DB_PATH = path.join(dir, 'data.sqlite');
process.env.UPLOADS_DIR = path.join(dir, 'uploads');
process.env.JWT_SECRET = 'test';

const { languageFacts, languageLine } = await import('../server/vie/languages.js');
const { normalizeProfile } = await import('../server/vie/profile.js');
const { buildCvModel, byRecency, modelText } = await import('../server/vie/render/model.js');
const { fitPage, layoutPreview, pdfPageCount, pdfText, renderPdf } = await import('../server/vie/render/pdf.js');
const { renderDocx } = await import('../server/vie/render/docx.js');
const { readZip } = await import('../server/vie/render/zip.js');
const { validateGeneration } = await import('../server/vie/generation.js');
const { languageAssessment } = await import('../server/vie/score.js');
const { keywordCoverage, normalizeReview } = await import('../server/vie/review.js');

const fx = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/vie/${n}.json`, import.meta.url), 'utf8'));
const profile = () => normalizeProfile(fx('profile'));

describe('langues : niveau normalisé, traduit, jamais la note privée', () => {
  test('saisies héritées en texte libre', () => {
    const fr = { code: 'fr', label_fr: 'Français', label_en: 'French', level: 'natif', evidence: 'CV A : « Langue maternelle » ; CV B : « natif »' };
    const en = { code: 'en', label_fr: 'Anglais', label_en: 'English', level: 'courant (TOEIC 940)', evidence: 'TOEIC 940' };
    const es = { code: 'es', label_fr: 'Espagnol', label_en: 'Spanish', level: 'B1', evidence: 'CV A : « Intermédiaire, B1 »' };
    const ko = { code: 'ko', label_fr: 'Coréen', label_en: 'Korean', level: 'débutant', evidence: '« Débutant » (aucun niveau certifié)' };
    assert.equal(languageLine(fr, 'en').text, 'French — Native');
    assert.equal(languageLine(fr, 'fr').text, 'Français — Langue maternelle');
    // « courant » vaut C1, mais le code n'a pas été écrit : il n'est pas imprimé.
    assert.equal(languageLine(en, 'en').text, 'English — Fluent · TOEIC 940');
    assert.equal(languageLine(es, 'en').text, 'Spanish — Intermediate (B1)');
    assert.equal(languageLine(ko, 'en').text, 'Korean — Beginner');
    assert.equal(languageFacts(en).cefr, 'C1');
    for (const l of [fr, en, es, ko]) for (const lang of ['fr', 'en']) assert.ok(!/CV A|certifié|«/.test(languageLine(l, lang).text));
  });

  test('saisie du formulaire : niveau choisi, certification, code affiché à la demande', () => {
    const p = normalizeProfile({ ...fx('profile'), languages: [
      { code: 'en', label_fr: 'Anglais', label_en: 'English', cefr: 'C1', exam: 'TOEIC 940', evidence: 'note privée' },
      { code: 'ja', cefr: 'A1', show_cefr: false },
      { code: 'ZZZ', cefr: 'Z9' },
    ] });
    const [en, ja, zz] = p.languages;
    assert.equal(en.level, 'C1', 'le score lit toujours `level`');
    assert.equal(languageLine(en, 'en').text, 'English — Fluent (C1) · TOEIC 940');
    assert.equal(languageLine(ja, 'en').text, 'Japanese — Beginner');
    assert.equal(languageLine(ja, 'fr').text, 'Japonais — Débutant');
    assert.equal(zz.cefr, undefined, 'niveau hors liste ignoré');
    const a = languageAssessment([{ language: 'Anglais', level: 'C1', requirement: 'mandatory' }], p);
    assert.equal(a.rows[0].candidate_level, 5);
    assert.equal(a.rows[0].met, true);
  });

  test('profil : groupes, centres d\'intérêt et lieux bilingues ; ancien format accepté', () => {
    const p = normalizeProfile({ ...fx('profile'),
      skills: [{ group: 'Données et BI', group_en: 'Data and BI', items: ['SQL'] }],
      interests: ['Randonnée', { label_fr: 'Photographie', label_en: 'Photography' }] });
    assert.deepEqual(p.skills[0], { group: 'Données et BI', group_en: 'Data and BI', items: ['SQL'] });
    assert.deepEqual(p.interests, [{ label_fr: 'Randonnée', label_en: null }, { label_fr: 'Photographie', label_en: 'Photography' }]);
  });
});

describe('modèle de CV', () => {
  test('ordre antichronologique imposé, en cours en tête, quel que soit l\'ordre du contenu', () => {
    const list = [
      { start: '2023-05', end: '2023-08' }, { start: '2025-01', end: '2025-09' }, { start: '2026-04', end: null },
      { start: '2023-09', end: '2024-02' }, { start: '2025-10', end: '2026-03' },
    ].sort(byRecency);
    assert.deepEqual(list.map((x) => x.start), ['2026-04', '2025-10', '2025-01', '2023-09', '2023-05']);
    const p = profile();
    const c = fx('generation').cv.model_a.en;
    const m = buildCvModel({ profile: p, content: { ...c, experiences: [...c.experiences].reverse() }, lang: 'en', variant: 'model_a' });
    assert.deepEqual(m.experience.map((e) => e.ref), ['exp-1', 'exp-2']);
  });

  test('version anglaise : libellés EN du profil, lieu EN ; référence inconnue ignorée à l\'aperçu', () => {
    const p = normalizeProfile({ ...fx('profile'),
      skills: [{ group: 'Langages', group_en: 'Programming languages', items: ['SQL'] }],
      interests: [{ label_fr: 'Randonnée', label_en: 'Hiking' }],
      experiences: fx('profile').experiences.map((e) => ({ ...e, location: 'Séoul', location_en: 'Seoul' })) });
    const m = buildCvModel({ profile: p, lang: 'en', variant: 'model_a', content: {
      headline: 'h', summary: 's', experiences: [{ ref: 'exp-1', bullets: [] }, { ref: 'exp-404', bullets: [] }], education: [],
      skills: [{ group: 'Langages', items: ['SQL'] }], interests: [{ ref: 'Randonnée' }],
    } });
    assert.equal(m.skills[0].title, 'Programming languages');
    assert.deepEqual(m.interests, ['Hiking']);
    assert.equal(m.experience.length, 1);
    assert.match(m.experience[0].sub, /Seoul$/);
    assert.ok(!modelText(m).includes('Séoul'));
  });
});

describe('une page, mesurée', () => {
  const p = profile();
  const content = fx('generation').cv.model_b.fr;

  test('un CV normal tient à pleine taille ; le PDF rendu fait une page', async () => {
    const m = buildCvModel({ profile: p, content, lang: 'fr', variant: 'model_b' });
    const f = fitPage(m, 'B');
    assert.equal(f.fits, true);
    assert.equal(f.scale, 1);
    const buf = await renderPdf(m, { title: 't', gabarit: 'B' });
    assert.equal(pdfPageCount(buf), 1);
    assert.ok(pdfText(buf).includes('Débutant (A1)'));
  });

  test('trop long : resserré jusqu\'à 85 %, puis refusé avec les lignes en trop', () => {
    const filler = 'Conception et suivi d\'une application React et Node.js utilisée par 40 agences, avec documentation bilingue';
    const grow = (n) => buildCvModel({ profile: p, lang: 'fr', variant: 'model_a', content: {
      ...content, experiences: content.experiences.map((e) => ({ ...e, bullets: Array(n).fill(filler) })),
    } });
    const tight = fitPage(grow(16), 'A');
    assert.equal(tight.fits, true);
    assert.ok(tight.scale < 1 && tight.scale >= 0.85, String(tight.scale));
    const over = fitPage(grow(30), 'A');
    assert.equal(over.fits, false);
    assert.ok(over.overflow_lines > 0);
  });

  test('aperçu : relevé de ce que le PDF dessine, page par page', () => {
    const m = buildCvModel({ profile: p, content, lang: 'fr', variant: 'model_b' });
    const l = layoutPreview(m, 'B');
    assert.equal(l.pages.length, 1);
    const items = l.pages[0].items;
    assert.ok(items.some((i) => i.t === 'Camille Exemple' && i.f === 'Times-Bold'));
    assert.ok(items.every((i) => i.x >= 0 && i.x < l.size.w && i.y > 0 && i.y < l.size.h));
    assert.ok(l.pages[0].rules.length >= 1);
  });

  test('le Word suit l\'échelle retenue (tailles et marges)', () => {
    const m = buildCvModel({ profile: p, content, lang: 'fr', variant: 'model_a' });
    const xml = (k) => readZip(renderDocx(m, { title: 't', gabarit: 'A', scale: k })).read('word/document.xml').toString();
    assert.match(xml(1), /w:sz w:val="44"/);
    assert.match(xml(0.9), /w:sz w:val="40"/);
    assert.match(xml(0.9), /w:left="920"/);
  });
});

describe('validation des emplacements', () => {
  const p = { version: 1, data: profile() };
  const offer = fx('offer').offer;
  const body = () => ({ profile_version: 1, ...structuredClone(fx('generation')) });

  test('le contenu de référence passe et donne l\'échelle de chaque document', () => {
    const r = validateGeneration({ profile: p, offer, body: body() });
    assert.deepEqual(r.errors, []);
    assert.equal(Object.keys(r.fit).length, 6);
  });

  test('bornes dépassées : refus pour la veille, avertissement pour moi', () => {
    const b = body();
    b.cv.model_a.fr.experiences[0].bullets = ['Un', 'Deux', 'Trois', 'Quatre'];
    b.cv.model_a.fr.headline = 'Développeuse web '.repeat(8);
    const runner = validateGeneration({ profile: p, offer, body: b });
    assert.ok(runner.errors.some((e) => e.code === 'too_many_bullets' && e.where === 'cv.model_a.fr.experiences[0]'));
    assert.ok(runner.errors.some((e) => e.code === 'text_too_long' && e.where === 'cv.model_a.fr.headline'));
    const owner = validateGeneration({ profile: p, offer, body: b, mode: 'owner' });
    assert.deepEqual(owner.errors, []);
    assert.ok(owner.warnings.some((e) => e.code === 'too_many_bullets'));
  });

  test('CV anglais : un groupe ou un intérêt resté en français est refusé', () => {
    const b = body();
    b.cv.model_a.en.skills[0].group = 'Langages';
    b.cv.model_a.en.interests = [{ ref: 'Randonnée' }];
    const r = validateGeneration({ profile: p, offer, body: b });
    const un = r.errors.filter((e) => e.code === 'untranslated').map((e) => e.detail);
    assert.deepEqual(un.sort(), ['Langages', 'Randonnée']);
    // Avec la traduction dans le profil, plus rien à redire.
    const p2 = { version: 1, data: normalizeProfile({ ...fx('profile'),
      skills: fx('profile').skills.map((g) => ({ ...g, group_en: g.group === 'Langages' ? 'Languages' : 'Tools' })),
      interests: [{ label_fr: 'Photographie', label_en: 'Photography' }, { label_fr: 'Randonnée', label_en: 'Hiking' }] }) };
    assert.ok(!validateGeneration({ profile: p2, offer, body: b }).errors.some((e) => e.code === 'untranslated'));
  });
});

describe('vérification', () => {
  test('mots-clés de l\'annonce absents du texte (correspondance exacte)', () => {
    const m = buildCvModel({ profile: profile(), content: fx('generation').cv.model_a.en, lang: 'en', variant: 'model_a' });
    const c = keywordCoverage({ mission: { skills: ['React', 'Node.js', 'Kubernetes'] } }, m);
    assert.deepEqual(c.found, ['React', 'Node.js']);
    assert.deepEqual(c.missing, ['Kubernetes']);
  });

  test('avis de la veille normalisé : verdict fermé, résumé obligatoire, listes bornées', () => {
    assert.throws(() => normalizeReview({ verdict: 'bof', summary: 'x' }), /invalid_verdict/);
    assert.throws(() => normalizeReview({ verdict: 'ok' }), /summary_required/);
    const r = normalizeReview({ verdict: 'ok', summary: 'Bien.', points: Array(40).fill({ level: 'nope', text: 't' }), missing: ['a'] });
    assert.equal(r.points.length, 20);
    assert.equal(r.points[0].level, 'warn');
    const s = normalizeReview({ verdict: 'adjust', summary: 'À retoucher.', suggestions: ['Citer React', { where: 'cv.model_a.en.summary', text: 'Raccourcir' }, 42] });
    assert.deepEqual(s.suggestions, [{ where: null, text: 'Citer React' }, { where: 'cv.model_a.en.summary', text: 'Raccourcir' }]);
  });
});

describe('formulaire de profil', () => {
  test('l\'aperçu du formulaire imprime la même ligne que le serveur', async () => {
    const client = await import('../src/components/vie/levels.js');
    const server = await import('../server/vie/languages.js');
    assert.deepEqual(client.LEVEL_WORDS, server.LEVEL_WORDS);
    assert.deepEqual(client.LANGUAGE_NAMES, server.LANGUAGE_NAMES);
    assert.deepEqual(client.LEVEL_OPTIONS.map(([v]) => v), server.LEVELS);
    const cases = [
      { code: 'fr', cefr: 'native' },
      { code: 'en', cefr: 'C1', exam: 'TOEIC 940' },
      { code: 'en', cefr: 'C1', show_cefr: false },
      { code: 'ko', cefr: 'A1' },
      { code: 'ja', cefr: 'B1', show_cefr: true, exam: 'JLPT N4' },
      { code: 'vi', label_fr: 'Vietnamien', label_en: 'Vietnamese', cefr: 'A2' },
      { code: 'de' },
    ];
    for (const l of cases) {
      for (const lang of ['fr', 'en']) {
        assert.equal(client.printedLine(l, lang), server.languageLine(l, lang).text, `${l.code} ${lang}`);
      }
    }
  });
});
