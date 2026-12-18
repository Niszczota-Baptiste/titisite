// « Ma vision » (section Écriture du site public) : le document que l'admin
// édite dans Écriture → Ma vision, rangé dans `site_settings`
// (clé `writing_vision`). Fonction pure : elle garde ce qu'elle connaît,
// borne les longueurs et jette le reste — le site ne reçoit jamais de champ
// inattendu. Les textes sont rendus comme du texte React (aucun HTML).
//
// Forme : { design: {…}, text: { fr?: {…}, en?: {…}, ko?: {…} } }
// Une langue absente retombe côté client sur le texte par défaut
// (src/site/vision.js) ; un champ vide masque l'élément (titre, intro…),
// sauf la citation, l'intitulé et les boutons, qui retombent sur le défaut.

export const VISION_LANGS = ['fr', 'en', 'ko'];

export const VISION_ENUMS = {
  // full : citation + explication dépliable ; quote : citation seule.
  mode: ['full', 'quote'],
  emblem: ['chemin', 'plume', 'livre', 'boussole', 'horizon', 'aucun'],
  surface: ['verre', 'lueur', 'papier'],
  align: ['gauche', 'centre'],
  quoteSize: ['normal', 'grand'],
  steps: ['grille', 'liste', 'frise'],
};

export const VISION_DEFAULT_DESIGN = {
  mode: 'full',
  defaultOpen: false,
  emblem: 'chemin',
  accent: '',
  surface: 'verre',
  align: 'gauche',
  quoteSize: 'normal',
  steps: 'grille',
  showNumbers: true,
  showTitle: true,
  showIntro: true,
  showCycle: true,
  showOutro: true,
};

const BOOLS = ['defaultOpen', 'showNumbers', 'showTitle', 'showIntro', 'showCycle', 'showOutro'];

// Longueurs maximales par champ (caractères).
const MAX = {
  kicker: 80, quote: 600, signature: 120, open: 60, close: 60,
  title: 200, intro: 1200, cycleLabel: 80, outro: 2000,
  stepK: 80, stepT: 200, stepP: 3000, cycleItem: 160,
};
const MAX_STEPS = 8;
const MAX_CYCLE = 8;

// Texte sûr : chaîne, caractères de contrôle retirés (sauf retour à la ligne),
// fins de ligne normalisées, longueur bornée.
function str(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').slice(0, max);
}

function normalizeDesign(d) {
  const src = d && typeof d === 'object' ? d : {};
  const out = { ...VISION_DEFAULT_DESIGN };
  for (const [k, allowed] of Object.entries(VISION_ENUMS)) {
    if (allowed.includes(src[k])) out[k] = src[k];
  }
  for (const k of BOOLS) if (typeof src[k] === 'boolean') out[k] = src[k];
  if (typeof src.accent === 'string' && /^#[0-9a-f]{6}$/i.test(src.accent)) out.accent = src.accent.toLowerCase();
  return out;
}

function normalizeText(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  const steps = (Array.isArray(t.steps) ? t.steps : [])
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({ k: str(s.k, MAX.stepK), t: str(s.t, MAX.stepT), p: str(s.p, MAX.stepP) }))
    .filter((s) => s.k.trim() || s.t.trim() || s.p.trim())
    .slice(0, MAX_STEPS);
  const cycle = (Array.isArray(t.cycle) ? t.cycle : [])
    .map((c) => str(c, MAX.cycleItem))
    .filter((c) => c.trim())
    .slice(0, MAX_CYCLE);
  return {
    kicker: str(t.kicker, MAX.kicker),
    quote: str(t.quote, MAX.quote),
    signature: str(t.signature, MAX.signature),
    open: str(t.open, MAX.open),
    close: str(t.close, MAX.close),
    title: str(t.title, MAX.title),
    intro: str(t.intro, MAX.intro),
    steps,
    cycleLabel: str(t.cycleLabel, MAX.cycleLabel),
    cycle,
    outro: str(t.outro, MAX.outro),
  };
}

// Renvoie le document normalisé, ou null si l'entrée n'est pas un objet.
export function normalizeVision(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const text = {};
  const srcText = input.text && typeof input.text === 'object' ? input.text : {};
  for (const l of VISION_LANGS) {
    const n = normalizeText(srcText[l]);
    if (n) text[l] = n;
  }
  return { design: normalizeDesign(input.design), text };
}
