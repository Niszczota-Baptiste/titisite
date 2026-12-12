import { parseLevel } from './score.js';

// Langues du profil → faits imprimables, dans la langue du document.
//
// Le profil garde ce que j'ai saisi (`level`, texte libre hérité, et
// `evidence`, une note PRIVÉE : « CV A : Langue maternelle ; CV B : natif »).
// Le CV n'imprime JAMAIS la note : il imprime un niveau normalisé (`cefr`),
// traduit, et la certification (`exam`, ex. « TOEIC 940 »), qui est un fait.
// Le code CECRL n'est affiché que si je l'ai choisi ou écrit moi-même
// (`show_cefr`) : « débutant » ne devient pas « A1 » sur un CV par déduction.

export const LEVELS = ['native', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1'];
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const LEVEL_WORDS = {
  fr: { native: 'Langue maternelle', C2: 'Bilingue', C1: 'Courant', B2: 'Avancé', B1: 'Intermédiaire', A2: 'Notions', A1: 'Débutant' },
  en: { native: 'Native', C2: 'Proficient', C1: 'Fluent', B2: 'Upper intermediate', B1: 'Intermediate', A2: 'Elementary', A1: 'Beginner' },
};

export const LANGUAGE_NAMES = {
  fr: { fr: 'Français', en: 'French' }, en: { fr: 'Anglais', en: 'English' }, ja: { fr: 'Japonais', en: 'Japanese' },
  ko: { fr: 'Coréen', en: 'Korean' }, es: { fr: 'Espagnol', en: 'Spanish' }, de: { fr: 'Allemand', en: 'German' },
  it: { fr: 'Italien', en: 'Italian' }, zh: { fr: 'Chinois', en: 'Chinese' }, pt: { fr: 'Portugais', en: 'Portuguese' },
  ar: { fr: 'Arabe', en: 'Arabic' }, ru: { fr: 'Russe', en: 'Russian' }, nl: { fr: 'Néerlandais', en: 'Dutch' },
};

const fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const NATIVE = /(natif|native|maternel|mother tongue)/;
const CEFR_IN = /\b([abc])\s?([12])\b/;
// Une certification nommée suivie de son résultat : « TOEIC 940 », « JLPT N3 ».
const EXAM = /\b(toeic|toefl ibt|toefl|ielts|jlpt|topik ii|topik i|topik|delf|dalf|dele|hsk|tcf|tef)\s*:?\s*(n[1-5]|[abc][12]|\d{1,3}(?:[.,]\d)?)\b/i; // eslint-disable-line security/detect-unsafe-regex -- alternatives fixes, quantificateurs bornés

export function examIn(text) {
  const m = EXAM.exec(String(text || '').slice(0, 200));
  if (!m) return null;
  return `${m[1].toUpperCase().replace('IBT', 'iBT')} ${m[2].toUpperCase()}`;
}

function cefrFromText(text) {
  const f = fold(text);
  if (!f.trim()) return null;
  if (NATIVE.test(f)) return 'native';
  const n = parseLevel(f);
  if (n === null || n < 1) return null;
  return CEFR[n - 1]; // eslint-disable-line security/detect-object-injection -- entier 1..6
}

// Faits d'une langue du profil, quel que soit l'âge de la saisie.
export function languageFacts(l) {
  const level = typeof l?.level === 'string' ? l.level : '';
  const evidence = typeof l?.evidence === 'string' ? l.evidence : '';
  const given = LEVELS.includes(l?.cefr) ? l.cefr : null;
  const cefr = given || cefrFromText(level) || cefrFromText(evidence);
  const written = Boolean(given) || CEFR_IN.test(fold(level));
  const show = cefr !== 'native' && Boolean(cefr) && (typeof l?.show_cefr === 'boolean' ? l.show_cefr : written);
  const exam = (typeof l?.exam === 'string' && l.exam.trim()) || examIn(level) || examIn(evidence) || null;
  return { cefr, show_cefr: show, exam, rank: cefr ? 7 - LEVELS.indexOf(cefr) : 0 };
}

export function languageName(l, lang) {
  return (lang === 'en' ? l?.label_en : l?.label_fr) || LANGUAGE_NAMES[l?.code]?.[lang] || l?.label_fr || l?.label_en || l?.code || '';
}

// Ligne du modèle A : « Anglais : Courant, TOEIC 940 » / « English: Fluent,
// C1, TOEIC 950 » / « Coréen : Débutant ».
export function languageLine(l, lang) {
  const f = languageFacts(l);
  const words = LEVEL_WORDS[lang === 'en' ? 'en' : 'fr'];
  const level = [f.cefr ? words[f.cefr] : '', f.show_cefr ? f.cefr : '', f.exam].filter(Boolean).join(', ');
  const name = languageName(l, lang);
  return { name, level, text: level ? `${name}${lang === 'en' ? ': ' : ' : '}${level}` : name, rank: f.rank };
}

// Phrase du modèle B : « Français natif ; anglais courant (TOEIC 940) ;
// espagnol B1 ; coréen et japonais débutants. » — « Native French; fluent
// English (TOEIC 940); Spanish B1; beginner Korean and Japanese. » Deux
// langues voisines de même niveau, sans certification, se regroupent.
const ADJ = {
  fr: { native: ['natif', 'natifs'], C2: ['bilingue', 'bilingues'], C1: ['courant', 'courants'], B2: ['avancé', 'avancés'], B1: ['intermédiaire', 'intermédiaires'], A2: ['(notions)', '(notions)'], A1: ['débutant', 'débutants'] },
  en: { native: 'native', C2: 'proficient', C1: 'fluent', B2: 'upper-intermediate', B1: 'intermediate', A2: 'elementary', A1: 'beginner' },
};
export function languageSentence(list, lang) {
  const en = lang === 'en';
  const groups = [];
  for (const l of list) {
    const f = languageFacts(l);
    const key = f.exam ? null : `${f.cefr}|${f.show_cefr}`;
    const prev = groups[groups.length - 1];
    const name = languageName(l, lang);
    if (key && prev && prev.key === key) prev.names.push(name);
    else groups.push({ key, names: [name], f });
  }
  const and = en ? ' and ' : ' et ';
  const parts = groups.map(({ names, f }) => {
    const n = names.map((x) => (en ? x : x.toLowerCase()));
    const who = n.length > 1 ? `${n.slice(0, -1).join(', ')}${and}${n[n.length - 1]}` : n[0];
    const exam = f.exam ? ` (${f.exam})` : '';
    if (!f.cefr) return `${who}${exam}`;
    if (f.show_cefr) return `${who} ${f.cefr}${exam}`;
    if (en) return `${ADJ.en[f.cefr]} ${who}${exam}`;
    return `${who} ${ADJ.fr[f.cefr][n.length > 1 ? 1 : 0]}${exam}`;
  });
  const s = parts.join(en ? '; ' : ' ; ');
  return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}.` : '';
}
