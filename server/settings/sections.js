// Sections du site public (admin « Sections du site »).
//
// Une liste ordonnée [{ id, visible, card }] :
//   - visible : la section est affichée dans sa page (et dans la barre de la page) ;
//   - card    : sa « grande carte » s'affiche aussi dans la rangée en haut de la
//               page (Mon parcours / Ce que je crée). Le contact n'en a jamais.
// L'ordre s'applique à l'intérieur de chaque page (voir src/site/routes.js).

export const DEFAULT_PUBLIC_SECTIONS = [
  { id: 'projects',       visible: true, card: true },
  { id: 'ecriture',       visible: true, card: true },
  { id: 'photos',         visible: true, card: true },
  { id: 'music',          visible: true, card: true },
  { id: 'about',          visible: true, card: true },
  { id: 'education',      visible: true, card: true },
  { id: 'certifications', visible: true, card: true },
  { id: 'experience',     visible: true, card: true },
  { id: 'current',        visible: true, card: false },
  { id: 'contact',        visible: true, card: false },
];

// Sections qui n'ont pas de grande carte
const NO_CARD = new Set(['contact']);
const DEFAULTS = new Map(DEFAULT_PUBLIC_SECTIONS.map((s) => [s.id, s]));

export function normalizeSections(input) {
  if (!Array.isArray(input)) return null;
  const seen = new Set();
  const out = [];
  for (const s of input) {
    if (!s || typeof s !== 'object') continue;
    const id = String(s.id || '');
    const def = DEFAULTS.get(id);
    if (!def || seen.has(id)) continue;
    seen.add(id);
    // Une liste enregistrée avant les grandes cartes n'a pas `card` : on prend le défaut.
    const card = NO_CARD.has(id) ? false : (typeof s.card === 'boolean' ? s.card : def.card);
    out.push({ id, visible: !!s.visible, card });
  }
  // Une section que la liste enregistrée ne connaît pas encore (ajoutée au site
  // après le dernier enregistrement, ex. « certifications ») n'est jamais perdue :
  // elle est insérée juste après sa voisine dans l'ordre par défaut.
  DEFAULT_PUBLIC_SECTIONS.forEach((def, i) => {
    if (seen.has(def.id)) return;
    let at = 0;
    for (let k = i - 1; k >= 0; k--) {
      const j = out.findIndex((s) => s.id === DEFAULT_PUBLIC_SECTIONS[k].id);
      if (j !== -1) { at = j + 1; break; }
    }
    out.splice(at, 0, { ...def });
    seen.add(def.id);
  });
  return out;
}
