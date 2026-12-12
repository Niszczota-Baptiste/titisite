// Compatibilité offre ↔ profil professionnel VALIDÉ — fonctions pures.
//
// Ce n'est PAS une probabilité d'embauche : c'est l'adéquation entre les
// critères publiés de l'offre et les faits du profil de référence, AVANT toute
// reformulation de CV. Grille : compétences techniques 35, missions /
// transférabilité 25, expérience 15, langues 15, formation 10.
//
// L'automatisation fournit, critère par critère, un degré de correspondance
// (0..1) avec ses justifications ; le CALCUL est fait ici, déterministe. Un
// critère inconnu (null) n'est pas compté comme zéro : il élargit la
// fourchette. Les langues sont recalculées ici depuis l'offre et le profil :
// une langue OBLIGATOIRE non démontrée est un point bloquant, quel que soit le
// reste — « débutant » ne devient jamais une maîtrise professionnelle.

export const WEIGHTS = Object.freeze({ technical: 35, missions: 25, experience: 15, languages: 15, education: 10 });
export const CRITERIA_LABELS = Object.freeze({
  technical: 'Compétences techniques', missions: 'Missions / transférabilité', experience: 'Expérience',
  languages: 'Langues', education: 'Formation',
});

const LANG_CODES = [
  ['ja', /^(ja|jp|jpn|japonais|japanese|日本語)$/i],
  ['ko', /^(ko|kr|kor|coreen|coréen|korean|한국어)$/i],
  ['en', /^(en|eng|anglais|english)$/i],
  ['fr', /^(fr|fra|fre|francais|français|french)$/i],
  ['zh', /^(zh|chinois|chinese|mandarin)$/i],
];
export const LANG_LABELS = { ja: 'Japonais', ko: 'Coréen', en: 'Anglais', fr: 'Français', zh: 'Chinois' };

export function langCode(raw) {
  const s = String(raw || '').trim();
  for (const [code, re] of LANG_CODES) if (re.test(s)) return code;
  return null;
}

// Niveau 0..6 (A1=1 … C2=6) depuis CECRL, JLPT, TOPIK, TOEIC ou des mots.
// null = non déterminable (jamais deviné).
//
// Un niveau CECRL écrit en toutes lettres (« B2 ») fait foi. Sinon, une même
// mention peut porter un examen ET un mot — « courant (TOEIC 940) ». Un examen
// ne mesure qu'une partie des compétences (le TOEIC : compréhension écrite et
// orale) : c'est un PLANCHER. Côté profil (`candidate`, le défaut), le niveau
// déclaré et validé par le propriétaire l'emporte donc sur le plancher s'il est
// plus haut : « courant (TOEIC 940) » vaut C1, pas B2. Côté offre
// (`requirement`), on retient le seuil le plus bas des deux : « TOEIC 785,
// courant » est satisfait par un B2 mesuré.
export function parseLevel(raw, { as = 'candidate' } = {}) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').slice(0, 120);
  const cefr = /\b([abc])\s?([12])\b/.exec(s);
  if (cefr) return { a: 0, b: 2, c: 4 }[cefr[1]] + Number(cefr[2]);
  const exam = examLevel(s);
  const word = wordLevel(s);
  if (exam === null) return word;
  if (word === null) return exam;
  return as === 'requirement' ? Math.min(exam, word) : Math.max(exam, word);
}

function examLevel(s) {
  let m = /\bjlpt\s*n?\s*([1-5])\b|\bn([1-5])\b/.exec(s);
  if (m) return 6 - Number(m[1] || m[2]);
  m = /\btopik\s*(?:i{1,2}\s*)?(?:niveau|level)?\s*([1-6])\b/.exec(s); // eslint-disable-line security/detect-unsafe-regex -- entrée bornée (niveau de langue, 120 car.)
  if (m) return Number(m[1]);
  m = /\btoeic\D{0,12}(\d{3})\b/.exec(s);
  if (m) {
    const t = Number(m[1]);
    if (t >= 945) return 5;
    if (t >= 785) return 4;
    if (t >= 550) return 3;
    if (t >= 225) return 2;
    return 1;
  }
  return null;
}

function wordLevel(s) {
  if (/(natif|native|maternel|bilingue|bilingual)/.test(s)) return 6;
  if (/(courant|fluent|professionnel|professional|business|avance|advanced|operationnel|full working)/.test(s)) return 5;
  if (/(intermediaire|intermediate|conversation)/.test(s)) return 3;
  if (/(debutant|beginner|notions|basic|elementaire|elementary|scolaire)/.test(s)) return 1;
  return null;
}

export const LEVEL_NAMES = ['aucun', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function profileLanguage(profile, code) {
  const l = (profile?.languages || []).find((x) => langCode(x.code || x.language || x.label) === code);
  if (!l) return { level: null, text: null };
  // Niveau choisi dans le formulaire du profil (`cefr`) d'abord, sinon le
  // texte saisi ; la certification complète le texte affiché.
  const fixed = l.cefr === 'native' ? 6 : ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].indexOf(l.cefr) + 1;
  const text = [typeof l.level === 'string' ? l.level : '', typeof l.exam === 'string' && !String(l.level || '').includes(l.exam) ? l.exam : '']
    .filter(Boolean).join(' · ').slice(0, 80) || null;
  return { level: fixed > 0 ? fixed : parseLevel(l.level), text };
}

// Exigences linguistiques de l'offre comparées au profil validé.
export function languageAssessment(offerLanguages, profile) {
  const rows = [];
  const blocking = [];
  for (const req of offerLanguages || []) {
    const code = langCode(req.language);
    const required = parseLevel(req.level, { as: 'requirement' });
    const mandatory = req.requirement === 'mandatory';
    const mine = code ? profileLanguage(profile, code) : { level: null, text: null };
    const candidate = mine.level;
    let met = null;
    if (candidate === null) met = profile ? false : null;
    else if (required !== null) met = candidate >= required;
    else met = mandatory ? candidate >= 3 : null;
    const ratio = candidate === null ? 0 : (required ? Math.min(1, candidate / required) : (met === true ? 1 : null));
    const label = LANG_LABELS[code] || req.language || 'Langue';
    const row = { language: code || req.language, label, required: req.level || null, required_level: required,
      candidate: mine.text, candidate_level: candidate, mandatory, met, ratio };
    rows.push(row);
    if (mandatory && profile && met !== true) {
      const reqTxt = req.level ? ` (${req.level})` : '';
      const candTxt = candidate === null ? 'non démontré' : `démontré : ${LEVEL_NAMES[candidate]}`;
      blocking.push(`${label}${reqTxt} obligatoire — niveau ${candTxt}`);
    }
  }
  // Correspondance du critère : moyenne pondérée (obligatoire 1, souhaitée 0,5)
  // sur les langues dont le rapport est connu ; aucune exigence → inconnu.
  let num = 0; let den = 0;
  for (const r of rows) {
    if (r.ratio === null) continue;
    const w = r.mandatory ? 1 : 0.5;
    num += w * r.ratio; den += w;
  }
  return { rows, blocking, match: den ? num / den : null };
}

// Justification du critère « Langues », écrite depuis le calcul lui-même : ce
// que l'offre demande, ce que le profil démontre.
function languageEvidence(rows) {
  const lvl = (n) => (n === null || n === undefined ? null : LEVEL_NAMES[n]); // eslint-disable-line security/detect-object-injection -- entier 0..6
  const evidence = []; const gaps = [];
  for (const r of rows) {
    const asked = lvl(r.required_level) || r.required || 'niveau non précisé';
    const mine = lvl(r.candidate_level);
    const said = r.candidate && r.candidate.trim().toUpperCase() !== mine ? ` : ${r.candidate}` : '';
    const line = `${r.label} : ${asked} demandé — ${mine ? `profil ${mine}${said}` : 'absent du profil'}`;
    (r.met === false ? gaps : evidence).push(line);
  }
  return { evidence, gaps };
}

const clamp01 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null);
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 300)).slice(0, 12) : []);

export function computeScore({ evaluation, offer, profile }) {
  const crit = evaluation?.criteria || {};
  const langs = languageAssessment(offer?.languages || [], profile);
  const breakdown = Object.entries(WEIGHTS).map(([key, weight]) => {
    const c = crit[key] || {}; // eslint-disable-line security/detect-object-injection -- clés de WEIGHTS
    let match = clamp01(c.match);
    let evidence = list(c.evidence);
    let gaps = list(c.gaps);
    if (key === 'languages' && langs.match !== null) {
      // Le calcul des langues est fait ici : sa justification aussi, sinon la
      // ligne dirait « 12 / 15 » sans dire pourquoi.
      match = langs.match;
      const own = languageEvidence(langs.rows);
      evidence = own.evidence;
      gaps = own.gaps;
    }
    return {
      criterion: key, label: CRITERIA_LABELS[key], weight, match, // eslint-disable-line security/detect-object-injection
      points: match === null ? null : Math.round(match * weight * 10) / 10,
      evidence, gaps,
    };
  });
  const known = breakdown.filter((b) => b.points !== null).reduce((s, b) => s + b.points, 0);
  const unknown = breakdown.filter((b) => b.points === null).reduce((s, b) => s + b.weight, 0);
  const min = Math.round(known);
  const max = Math.round(known + unknown);
  const blocking = [...new Set([...langs.blocking, ...list(evaluation?.blocking)])];
  return {
    basis: profile ? 'profil validé' : 'profil non validé',
    profile_version: profile?.version ?? null,
    min, max, value: unknown === 0 ? min : null,
    label: unknown === 0 ? `${min} %` : `${min}–${max} %`,
    breakdown, languages: langs.rows, blocking,
    strengths: list(evaluation?.strengths), gaps: list(evaluation?.gaps),
  };
}
