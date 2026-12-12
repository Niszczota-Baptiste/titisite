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

const CV_SLOTS = {
  headline: { max: 90, hint: 'Intitulé visé, une ligne, dans la langue du document.' },
  summary: { max: 420, hint: '2 à 3 phrases, sans chiffre absent du profil.' },
  experiences: { max: 5, hint: 'Expériences du profil citées par `ref` ; l\'ordre affiché est antichronologique.' },
  education: { max: 3, hint: 'Formations du profil citées par `ref`.' },
  skills: { max: 4, items: 8, hint: '`group` : un groupe du profil (son nom FR ou EN) ; `items` : compétences du profil.' },
  interests: { max: 4, hint: 'Centres d\'intérêt du profil ; `label` = libellé dans la langue du document si le profil n\'a pas la traduction.' },
};

export const CV_TEMPLATES = {
  model_a: {
    id: 'A', version: 2, label: 'Modèle A — une colonne', pages: 1,
    slots: { ...CV_SLOTS, bullets: { per_experience: 3, total: 13, chars: 160, per_education: 2, education_chars: 120 } },
  },
  model_b: {
    id: 'B', version: 2, label: 'Modèle B — deux colonnes', pages: 1,
    slots: { ...CV_SLOTS, bullets: { per_experience: 3, total: 11, chars: 140, per_education: 1, education_chars: 110 } },
  },
};

export const LETTER_TEMPLATE = { id: 'L', version: 2, label: 'Lettre standard', pages: 1, paragraphs: { min: 2, max: 5, chars: 900 } };

// Ce que la veille lit dans son contexte : les emplacements, leurs bornes et
// ce qui est rempli par le site.
export function describeTemplates() {
  return {
    schema: 'vie-cv-templates/1',
    filled_by_site: ['identité', 'coordonnées', 'intitulés', 'employeurs', 'lieux', 'dates', 'diplômes', 'langues (niveau traduit + certification)', 'ordre antichronologique'],
    cv: Object.fromEntries(Object.entries(CV_TEMPLATES).map(([k, t]) => [k, { id: t.id, version: t.version, label: t.label, pages: t.pages, slots: t.slots }])),
    letter: LETTER_TEMPLATE,
  };
}
