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

const { languageFacts, languageLine, languageSentence } = await import('../server/vie/languages.js');
const { normalizeProfile } = await import('../server/vie/profile.js');
const { buildCvModel, byRecency, modelText, period } = await import('../server/vie/render/model.js');
const { profileForRunner } = await import('../server/vie/profile.js');
const { storePhoto, readPhoto } = await import('../server/vie/photo.js');
const { fitPage, layoutPreview, pdfPageCount, pdfText, renderPdf } = await import('../server/vie/render/pdf.js');
const { renderDocx } = await import('../server/vie/render/docx.js');
const { readZip } = await import('../server/vie/render/zip.js');
const { validateGeneration } = await import('../server/vie/generation.js');
const { languageAssessment } = await import('../server/vie/score.js');
const { keywordCoverage, normalizeReview, offerKeywords } = await import('../server/vie/review.js');

const fx = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/vie/${n}.json`, import.meta.url), 'utf8'));
const profile = () => normalizeProfile(fx('profile'));

describe('langues : niveau normalisé, traduit, jamais la note privée', () => {
  test('saisies héritées en texte libre', () => {
    const fr = { code: 'fr', label_fr: 'Français', label_en: 'French', level: 'natif', evidence: 'CV A : « Langue maternelle » ; CV B : « natif »' };
    const en = { code: 'en', label_fr: 'Anglais', label_en: 'English', level: 'courant (TOEIC 940)', evidence: 'TOEIC 940' };
    const es = { code: 'es', label_fr: 'Espagnol', label_en: 'Spanish', level: 'B1', evidence: 'CV A : « Intermédiaire, B1 »' };
    const ko = { code: 'ko', label_fr: 'Coréen', label_en: 'Korean', level: 'débutant', evidence: '« Débutant » (aucun niveau certifié)' };
    assert.equal(languageLine(fr, 'en').text, 'French: Native');
    assert.equal(languageLine(fr, 'fr').text, 'Français : Langue maternelle');
    // « courant » vaut C1, mais le code n'a pas été écrit : il n'est pas imprimé.
    assert.equal(languageLine(en, 'en').text, 'English: Fluent, TOEIC 940');
    assert.equal(languageLine(es, 'en').text, 'Spanish: Intermediate, B1');
    assert.equal(languageLine(es, 'fr').text, 'Espagnol : Intermédiaire, B1');
    assert.equal(languageLine(ko, 'en').text, 'Korean: Beginner');
    // Modèle B : une phrase, langues de même niveau regroupées.
    const ja = { ...ko, code: 'ja', label_fr: 'Japonais', label_en: 'Japanese' };
    assert.equal(languageSentence([fr, en, es, ko, ja], 'fr'), 'Français natif ; anglais courant (TOEIC 940) ; espagnol B1 ; coréen et japonais débutants.');
    assert.equal(languageSentence([fr, en, es, ko, ja], 'en'), 'Native French; fluent English (TOEIC 940); Spanish B1; beginner Korean and Japanese.');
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
    assert.equal(languageLine(en, 'en').text, 'English: Fluent, C1, TOEIC 940');
    assert.equal(languageLine(ja, 'en').text, 'Japanese: Beginner');
    assert.equal(languageLine(ja, 'fr').text, 'Japonais : Débutant');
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
    // Modèle B : les langues en une phrase, niveaux voisins regroupés.
    assert.ok(pdfText(buf).replace(/\s+/g, ' ').includes('japonais et coréen A1'));
  });

  test('trop long : resserré jusqu\'à 85 %, puis refusé avec les lignes en trop', () => {
    const filler = 'Conception et suivi d\'une application React et Node.js utilisée par 40 agences, avec documentation bilingue';
    const grow = (n) => buildCvModel({ profile: p, lang: 'fr', variant: 'model_a', content: {
      ...content, experiences: content.experiences.map((e) => ({ ...e, bullets: Array(n).fill(filler) })),
    } });
    const tight = fitPage(grow(10), 'A');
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
    // « NOM PRÉNOM » en capitales, comme dans le modèle B.
    assert.ok(items.some((i) => i.t === 'EXEMPLE CAMILLE' && i.f === 'Helvetica-Bold'));
    assert.ok(items.every((i) => i.x >= 0 && i.x < l.size.w && i.y > 0 && i.y < l.size.h));
    assert.ok(l.pages[0].rules.length >= 1);
    assert.deepEqual(l.pages[0].images, [], 'pas de photo dans le profil');
    // Modèle A : la bande latérale est un aplat relevé pour l'aperçu.
    const a = layoutPreview(buildCvModel({ profile: p, content, lang: 'fr', variant: 'model_a' }), 'A');
    assert.deepEqual(a.pages[0].rects.map((r) => r.c), ['#3F3CEB']);
    assert.ok(a.pages[0].items.some((i) => i.t === 'EXEMPLE' && i.s === 35));
  });

  test('ce qui dépasse reste sur le relevé, sous le bas de la page', () => {
    const filler = 'Conception et suivi d\'une application React et Node.js utilisée par 40 agences, avec documentation bilingue';
    const m = buildCvModel({ profile: p, lang: 'fr', variant: 'model_a', content: {
      ...content, experiences: content.experiences.map((e) => ({ ...e, bullets: Array(16).fill(filler) })),
    } });
    const l = layoutPreview(m, 'A');
    assert.equal(l.fit.fits, false);
    assert.equal(l.pages.length, 1);
    assert.ok(l.fit.overflow_to > l.size.h);
    assert.ok(l.pages[0].items.some((i) => i.y > l.size.h));
  });

  test('le Word suit l\'échelle retenue (tailles et marges)', () => {
    const m = buildCvModel({ profile: p, content, lang: 'fr', variant: 'model_a' });
    const xml = (k) => readZip(renderDocx(m, { title: 't', gabarit: 'A', scale: k })).read('word/document.xml').toString();
    // Nom de famille : 35 pt (70 demi-points), interligne exact 39,2 pt.
    assert.match(xml(1), /w:sz w:val="70"/);
    assert.match(xml(1), /w:line="784" w:lineRule="exact"/);
    assert.match(xml(0.9), /w:sz w:val="63"/);
    assert.match(xml(0.9), /w:line="706" w:lineRule="exact"/);
    // Bande latérale : cellule colorée, page sans marge gauche.
    assert.match(xml(1), /w:fill="3F3CEB"/);
    assert.match(xml(1), /w:left="0" w:header/);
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

describe('gabarits de mes deux modèles', () => {
  const full = () => normalizeProfile({
    ...fx('profile'),
    identity: { ...fx('profile').identity, nationality_fr: 'Nationalité française', nationality_en: 'French nationality', birth_date: '2001-10-11', born_fr: 'née', show_personal: true },
    contact: { ...fx('profile').contact, address: '1 rue Exemple', postcode: '69001', license_fr: 'Permis B', license_en: 'Driving licence (B)' },
    engagements: [{ org: 'Club Exemple', role_fr: 'Trésorière', role_en: 'Treasurer', description_fr: 'Budget et événements.', description_en: '' }],
  });

  test('périodes écrites comme mes modèles', () => {
    assert.equal(period('2026-04', null, 'fr'), 'Avr. 2026 - aujourd’hui');
    assert.equal(period('2026-04', null, 'fr', { present: 'à ce jour' }), 'Avr. 2026 - à ce jour');
    assert.equal(period('2025-10', '2026-03', 'fr'), 'Oct. 2025 - mars 2026');
    assert.equal(period('2025-01', '2025-09', 'fr'), 'Janv. - sept. 2025');
    assert.equal(period('2019', '2024', 'fr'), '2019 - 2024');
    assert.equal(period('2023-05', '2023-08', 'en'), 'May - Aug 2023');
    assert.equal(period('2026-04', null, 'en'), 'Apr 2026 - present');
  });

  test('profil complété : adresse, permis, ligne personnelle (B), engagements (A), formation en paragraphe', () => {
    const p = full();
    const content = { ...fx('generation').cv.model_a.fr, subtitle: 'React, Node.js et API REST' };
    const a = buildCvModel({ profile: p, content, lang: 'fr', variant: 'model_a' });
    assert.deepEqual(a.address, ['1 rue Exemple', '69001 Lyon']);
    assert.equal(a.license, 'Permis B');
    assert.equal(a.personal, 'Nationalité française ; Née le 11 octobre 2001');
    assert.equal(a.subtitle, 'React, Node.js et API REST');
    assert.deepEqual(a.engagements, [{ role: 'Trésorière', org: 'Club Exemple', description: 'Budget et événements.' }]);
    assert.deepEqual(a.verify, ['EXEMPLE', 'Camille', a.headline.toLocaleUpperCase('fr-FR')]);
    assert.ok(a.education[0].description.startsWith(a.education[0].degree));
    const b = buildCvModel({ profile: p, content, lang: 'en', variant: 'model_b' });
    assert.equal(b.personal, 'French nationality; Born October 11, 2001');
    assert.equal(b.subtitle, '', 'le modèle B n\'a pas de sous-titre');
    assert.deepEqual(b.engagements, [], 'les engagements sont du modèle A');
    assert.equal(b.verify[0], 'EXEMPLE CAMILLE');
    // En anglais, une description sans traduction est omise, et signalée.
    const ae = buildCvModel({ profile: p, content, lang: 'en', variant: 'model_a' });
    assert.equal(ae.engagements[0].description, '');
    const r = validateGeneration({ profile: { version: 1, data: p }, offer: fx('offer').offer, body: { profile_version: 1, ...fx('generation') } });
    assert.deepEqual(r.errors, []);
    assert.ok(r.warnings.some((w) => w.code === 'profile_untranslated' && w.where === 'cv.model_a.en' && /description_en/.test(w.detail)));
    // Le PDF rendu contient les formes imprimées.
    const text = (async () => pdfText(await renderPdf(b, { title: 't', gabarit: 'B' })).replace(/\s+/g, ' '))();
    return text.then((t) => { assert.ok(t.includes('EXEMPLE CAMILLE')); assert.ok(t.includes('Born October 11, 2001')); });
  });

  test('la veille ne lit ni photo, ni nationalité, ni date de naissance, ni coordonnées', () => {
    const p = full();
    const out = profileForRunner({ version: 3, validated_at: 1, data: { ...p, identity: { ...p.identity, photo_id: '00000000-0000-4000-8000-000000000000' } } });
    assert.equal(out.data.contact, undefined);
    assert.equal(out.data.eligibility, undefined);
    for (const k of ['photo_id', 'show_photo', 'nationality_fr', 'nationality_en', 'birth_date', 'born_fr', 'show_personal']) assert.equal(out.data.identity[k], undefined, k);
    assert.equal(out.data.identity.first_name, 'Camille');
    assert.equal(out.data.engagements.length, 1);
  });

  test('photo : reconnue à ses octets, recadrée 3:4, posée dans le PDF et le Word', async () => {
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#88aacc' } }).png().toBuffer();
    await assert.rejects(storePhoto(Buffer.from('pas une image')), /unsupported_file/);
    await assert.rejects(storePhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), /unsupported_file/);
    const ph = await storePhoto(png);
    const meta = await sharp(readPhoto(ph.photo_id)).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ['jpeg', 600, 800]);
    assert.equal(readPhoto('../../etc/passwd'), null);
    const p = normalizeProfile({ ...fx('profile'), identity: { ...fx('profile').identity, photo_id: ph.photo_id } });
    const m = buildCvModel({ profile: p, content: fx('generation').cv.model_a.fr, lang: 'fr', variant: 'model_a' });
    assert.deepEqual(m.photo, { id: ph.photo_id });
    const l = layoutPreview(m, 'A');
    assert.equal(l.pages[0].images[0].id, ph.photo_id);
    const pdf = await renderPdf(m, { title: 't', gabarit: 'A' });
    assert.match(pdf.toString('latin1'), /\/Subtype \/Image/);
    const z = readZip(renderDocx(m, { title: 't', gabarit: 'A' }));
    assert.ok(z.has('word/media/photo.jpg'));
    assert.match(z.read('word/_rels/document.xml.rels').toString(), /media\/photo\.jpg/);
    // Masquée : plus imprimée, sans avoir à la supprimer.
    const hidden = normalizeProfile({ ...fx('profile'), identity: { ...fx('profile').identity, photo_id: ph.photo_id, show_photo: false } });
    assert.equal(buildCvModel({ profile: hidden, content: fx('generation').cv.model_a.fr, lang: 'fr', variant: 'model_a' }).photo, null);
  });
});

describe('vérification', () => {
  test('mots-clés de l\'annonce absents du texte (correspondance exacte)', () => {
    const m = buildCvModel({ profile: profile(), content: fx('generation').cv.model_a.en, lang: 'en', variant: 'model_a' });
    const c = keywordCoverage({ mission: { skills: ['React', 'Node.js', 'Kubernetes'] } }, m);
    assert.deepEqual(c.found, ['React', 'Node.js']);
    assert.deepEqual(c.missing, ['Kubernetes']);
  });

  test('mots-clés courts : ceux de la veille, sinon tirés des phrases de l\'annonce', () => {
    const m = buildCvModel({ profile: profile(), content: fx('generation').cv.model_a.en, lang: 'en', variant: 'model_a' });
    // Une phrase entière n'est jamais dans un CV : on en tire les noms techniques.
    const derived = offerKeywords({ mission: { skills: [
      'Maîtrise du pack MS Office (Excel, PowerPoint)', 'Connaissance de Power BI appréciée',
      'Bon niveau d’anglais (TOEIC 850 minimum)', 'Strong knowledge of Python and SQL; experience with Node.js, C# or .NET.',
    ] } });
    assert.equal(derived.source, 'derived');
    assert.deepEqual(derived.list, ['Excel', 'PowerPoint', 'MS Office', 'Power BI', 'TOEIC', 'Python', 'SQL', 'Node.js', 'C#', '.NET']);
    // La liste de la veille passe devant ; doublons repliés.
    assert.deepEqual(offerKeywords({ mission: { keywords: ['React', 'react', 'SQL'], skills: ['Kubernetes'] } }), { list: ['React', 'SQL'], source: 'offer' });
    // Correspondance par MOT : « Java » ne se trouve pas dans « JavaScript ».
    const c = keywordCoverage({ mission: { keywords: ['Java', 'JavaScript', 'React'] } }, m);
    assert.deepEqual(c.found, ['JavaScript', 'React']);
    assert.deepEqual(c.missing, ['Java']);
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
