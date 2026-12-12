// Niveaux de langue du formulaire de profil et ligne imprimée sur le CV.
//
// Miroir d'AFFICHAGE de server/vie/languages.js (même tables, même phrase) pour
// montrer pendant la saisie ce que le CV imprimera. Le serveur reste seul juge
// au rendu ; test/vie-cv.test.js vérifie que les deux disent la même chose.

export const LEVEL_OPTIONS = [
  ['native', 'Langue maternelle'],
  ['C2', 'C2 — bilingue, maîtrise'],
  ['C1', 'C1 — courant'],
  ['B2', 'B2 — avancé, professionnel'],
  ['B1', 'B1 — intermédiaire'],
  ['A2', 'A2 — notions'],
  ['A1', 'A1 — débutant'],
];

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

// Ligne imprimée (modèle A) pour une langue SAISIE au formulaire : « Anglais :
// Courant, TOEIC 940 ».
export function printedLine(l, lang) {
  const words = LEVEL_WORDS[lang === 'en' ? 'en' : 'fr'];
  const cefr = l?.cefr && words[l.cefr] ? l.cefr : null;
  const show = cefr && cefr !== 'native' && l.show_cefr !== false;
  const exam = typeof l?.exam === 'string' ? l.exam.trim() : '';
  const level = [cefr ? words[cefr] : '', show ? cefr : '', exam].filter(Boolean).join(', ');
  const name = (lang === 'en' ? l?.label_en : l?.label_fr) || LANGUAGE_NAMES[l?.code]?.[lang] || l?.code || '';
  return level ? `${name}${lang === 'en' ? ': ' : ' : '}${level}` : name;
}
