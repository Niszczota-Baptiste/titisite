// Gabarits de CV à EMPLACEMENTS.
//
// Un gabarit fixe la mise en page ; l'automatisation (ou moi, à la main) ne
// remplit que des emplacements bornés. Tout ce qui est un FAIT vient du profil
// et n'est jamais écrit dans le contenu : intitulés, employeurs, lieux, dates,
// diplômes, langues (niveau traduit + certification), coordonnées. L'ordre des
// expériences et des formations est imposé ici (plus récente d'abord), pas
// choisi par le contenu.
//
// Les bornes sont des garde-fous ; la vraie contrainte est « une page » : le
// rendu PDF mesure le document, resserre la mise en page si besoin, et refuse
// (`too_long`) ce qui ne tient pas, avec le nombre de lignes en trop.

import { describeStyle } from './style.js';

const CV_SLOTS = {
  headline: { max: 90, hint: 'Intitulé visé, une ligne, dans la langue du document.' },
  summary: { max: 420, hint: '2 à 3 phrases, sans chiffre absent du profil.' },
  experiences: { max: 5, hint: 'Expériences du profil citées par `ref` ; l\'ordre affiché est antichronologique.' },
  education: { max: 3, hint: 'Formations du profil citées par `ref` ; le diplôme est imprimé, les puces le prolongent en un paragraphe.' },
  skills: { max: 4, items: 8, hint: '`group` : un groupe du profil (son nom FR ou EN) ; `items` : compétences du profil.' },
  interests: { max: 4, hint: 'Centres d\'intérêt du profil ; `label` = libellé dans la langue du document si le profil n\'a pas la traduction.' },
};

// Les deux gabarits reproduisent mes deux CV d'origine. A : bande latérale
// (photo, coordonnées, langues, intérêts, engagements) et colonne principale ;
// pas de résumé dans l'original, un SOUS-TITRE (les technologies) sous
// l'intitulé. B : en-tête photo, profil, dates à gauche, puis « Langues et
// compétences » (les intérêts y sont une ligne facultative).
export const CV_TEMPLATES = {
  model_a: {
    id: 'A', version: 3, label: 'Modèle A — bande latérale', pages: 1,
    slots: {
      ...CV_SLOTS,
      headline: { max: 90, hint: 'Intitulé visé, imprimé en capitales sous le nom : court (45 caractères au plus conseillés).' },
      subtitle: { max: 70, hint: 'Une ligne sous l\'intitulé : 2 à 4 technologies ou domaines de l\'offre présents dans le profil (« Java, Oracle APEX et API REST »).' },
      summary: { max: 420, hint: 'Facultatif : le modèle d\'origine n\'en a pas — laisser vide sauf besoin réel.' },
      bullets: { per_experience: 3, total: 13, chars: 160, per_education: 2, education_chars: 120 },
    },
  },
  model_b: {
    id: 'B', version: 3, label: 'Modèle B — dates à gauche', pages: 1,
    slots: {
      ...CV_SLOTS,
      interests: { max: 4, hint: 'Facultatif sur B (ligne « Intérêts » en bas) : le modèle d\'origine n\'en a pas.' },
      bullets: { per_experience: 3, total: 11, chars: 140, per_education: 1, education_chars: 110 },
    },
  },
};

export const LETTER_TEMPLATE = { id: 'L', version: 2, label: 'Lettre standard', pages: 1, paragraphs: { min: 2, max: 5, chars: 900 } };

// Ce que la veille lit dans son contexte : les emplacements, leurs bornes et
// ce qui est rempli par le site.
// `withStyle` : réglages de style (éditeur seulement — la veille n'y touche pas).
export function describeTemplates({ withStyle = false } = {}) {
  return {
    schema: 'vie-cv-templates/1',
    filled_by_site: ['identité', 'photo', 'coordonnées', 'permis', 'nationalité et date de naissance (B, si demandé)', 'intitulés', 'employeurs', 'lieux', 'dates', 'diplômes', 'langues (niveau traduit + certification)', 'engagements associatifs (A)', 'ordre antichronologique'],
    cv: Object.fromEntries(Object.entries(CV_TEMPLATES).map(([k, t]) => [k, { id: t.id, version: t.version, label: t.label, pages: t.pages, slots: t.slots, ...(withStyle ? { style: describeStyle(k) } : {}) }])),
    letter: LETTER_TEMPLATE,
  };
}
