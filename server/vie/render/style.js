// Style d'un CV : réglages de mise en page choisis par moi, jamais par la veille.
//
// Il voyage DANS le contenu de chaque CV (`cv.model_a.fr.style`), donc dans la
// version : une version enregistrée garde son style, et la rendre à nouveau
// donne le même document. Sans style (anciennes versions, veille), on retombe
// sur le style par défaut — celui de mes deux modèles d'origine.
//
//   accent  couleur du gabarit (A : bande et texte ; B : nom, titres, filets).
//           Toujours lisible sur blanc ET sous du texte blanc : contraste
//           WCAG ≥ 4,5:1, sinon refus (`low_contrast`).
//   photo   imprimer la photo du profil (si le profil en a une).
//   size    'auto' (la plus grande échelle qui tient sur une page) ou une
//           échelle fixe de SCALES — fixe et trop long : refus (`too_long`).
//   order   ordre des sections (A : dans chaque colonne).
//   hidden  sections masquées (jamais les expériences ni les coordonnées).

// Resserrement progressif pour tenir sur une page : tailles et espacements
// verticaux × 1 → × 0,85 (corps 9 → 7,7 pt). En dessous, le texte devient
// pénible à lire : on refuse plutôt que de rapetisser encore.
export const SCALES = [1, 0.96, 0.92, 0.88, 0.85];

export const SECTIONS = {
  A: {
    main: ['summary', 'skills', 'experience', 'education'],
    side: ['contact', 'languages', 'interests', 'engagements'],
    hideable: ['skills', 'education', 'languages', 'interests', 'engagements'],
  },
  B: {
    main: ['summary', 'experience', 'education', 'langSkills'],
    side: [],
    hideable: ['education', 'languages', 'skills', 'interests'],
  },
};

// Couleurs proposées. La première est celle du modèle d'origine.
export const PRESETS = {
  A: [
    { id: 'origine', label: 'Bleu (mon modèle)', accent: '#3F3CEB' },
    { id: 'marine', label: 'Marine', accent: '#1F3A68' },
    { id: 'petrole', label: 'Pétrole', accent: '#0F5E63' },
    { id: 'vert', label: 'Vert', accent: '#2C6A3F' },
    { id: 'bordeaux', label: 'Bordeaux', accent: '#8A1C3B' },
    { id: 'violet', label: 'Violet', accent: '#5B2C83' },
    { id: 'graphite', label: 'Graphite', accent: '#2F3237' },
  ],
  B: [
    { id: 'origine', label: 'Noir (mon modèle)', accent: '#202124' },
    { id: 'bleu', label: 'Bleu', accent: '#3F3CEB' },
    { id: 'marine', label: 'Marine', accent: '#1F3A68' },
    { id: 'petrole', label: 'Pétrole', accent: '#0F5E63' },
    { id: 'bordeaux', label: 'Bordeaux', accent: '#8A1C3B' },
  ],
};

export const gabaritOf = (variant) => (variant === 'model_b' ? 'B' : 'A');

export function defaultStyle(variant) {
  const g = gabaritOf(variant);
  return { accent: PRESETS[g][0].accent, photo: true, size: 'auto', order: [...SECTIONS[g].main, ...SECTIONS[g].side], hidden: [] }; // eslint-disable-line security/detect-object-injection -- clé fixe
}

const HEX = /^#[0-9a-f]{6}$/i;

// Contraste WCAG d'une couleur avec le blanc.
export function contrastWithWhite(hex) {
  if (!HEX.test(String(hex))) return 0;
  const lin = (i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  return 1.05 / (L + 0.05);
}
export const MIN_CONTRAST = 4.5;

// Style complet et sûr à partir de n'importe quelle entrée. Une couleur mal
// formée retombe sur celle du modèle ; une couleur bien formée mais trop
// claire est GARDÉE ici, pour que la validation la refuse en le disant.
export function normalizeStyle(raw, variant) {
  const g = gabaritOf(variant);
  const def = defaultStyle(variant);
  const s = raw && typeof raw === 'object' ? raw : {};
  const all = def.order;
  const order = [];
  for (const k of Array.isArray(s.order) ? s.order : []) if (all.includes(k) && !order.includes(k)) order.push(k);
  for (const k of all) if (!order.includes(k)) order.push(k);
  const hideable = SECTIONS[g].hideable; // eslint-disable-line security/detect-object-injection -- clé fixe
  const hidden = [];
  for (const k of Array.isArray(s.hidden) ? s.hidden : []) if (hideable.includes(k) && !hidden.includes(k)) hidden.push(k);
  const size = SCALES.includes(Number(s.size)) ? Number(s.size) : 'auto';
  return {
    accent: HEX.test(String(s.accent || '')) ? String(s.accent).toUpperCase() : def.accent,
    photo: s.photo !== false,
    size,
    order,
    hidden,
  };
}

// Problèmes d'un style normalisé (codes de validation).
export function styleIssues(style) {
  return contrastWithWhite(style.accent) < MIN_CONTRAST ? [{ code: 'low_contrast', detail: style.accent }] : [];
}

// Sections d'une colonne, dans l'ordre choisi.
export function ordered(style, keys) {
  return style.order.filter((k) => keys.includes(k));
}

// Ce que l'éditeur affiche pour régler le style d'un gabarit.
export function describeStyle(variant) {
  const g = gabaritOf(variant);
  return { default: defaultStyle(variant), sections: SECTIONS[g], presets: PRESETS[g], scales: SCALES, min_contrast: MIN_CONTRAST }; // eslint-disable-line security/detect-object-injection -- clé fixe
}
