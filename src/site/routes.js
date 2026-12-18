// Les trois pages du site public et leurs sections (adresse = /page/section).
// Les sections réellement affichées sont filtrées par les réglages admin
// (« Sections du site ») : voir visibleSections(). Les « grandes cartes » en haut
// de Mon parcours et de Ce que je crée suivent ces sections : voir pageCards().

export const PAGES = {
  home: { path: '/', slug: '', alias: [], sections: ['vision', 'contact'] },
  profil: { path: '/parcours', slug: 'parcours', alias: ['profil'], sections: ['about', 'experience', 'education', 'certifications', 'contact'] },
  creations: { path: '/creations', slug: 'creations', alias: [], sections: ['projects', 'ecriture', 'music', 'photos', 'current'] },
};
export const PAGE_ICONS = { home: 'home', profil: 'route', creations: 'sparkle' };

// Sections pilotées par l'admin (la vision, elle, est toujours là)
export const ADMIN_IDS = new Set(['projects', 'ecriture', 'photos', 'music', 'about', 'education', 'certifications', 'experience', 'current', 'contact']);

// Pages qui ont une rangée de grandes cartes, et carte affichée par défaut
// (miroir de server/settings/sections.js, utilisé tant que l'admin n'a rien enregistré).
export const CARD_PAGES = ['profil', 'creations'];
export const CARD_DEFAULTS = {
  projects: true, ecriture: true, music: true, photos: true, current: false,
  about: true, experience: true, education: true, certifications: true,
};

// Sections tenues en tête de leur page, dans cet ordre, quel que soit l'ordre admin :
// « Ce que je crée » commence par Développement, puis Écriture, puis Musique.
export const FIXED_HEAD = { creations: ['projects', 'ecriture', 'music'] };

// Ordre et visibilité des sections de chaque page d'après la liste admin
// [{ id, visible }]. L'ordre admin s'applique à l'intérieur de chaque page
// (hors sections de tête et contact, toujours en dernier).
export function visibleSections(adminList) {
  const list = Array.isArray(adminList) ? adminList : [];
  const pos = new Map(list.map((s, i) => [s.id, i]));
  const hidden = new Set(list.filter((s) => !s.visible).map((s) => s.id));
  const out = {};
  Object.keys(PAGES).forEach((p) => {
    const ids = PAGES[p].sections.filter((id) => !(ADMIN_IDS.has(id) && hidden.has(id)));
    // Le contact reste en fin de page ; le reste suit l'ordre admin quand il est connu.
    const head = FIXED_HEAD[p] || [];
    const isMovable = (id) => id !== 'contact' && !head.includes(id) && pos.has(id);
    const sorted = ids.filter(isMovable).sort((a, b) => pos.get(a) - pos.get(b));
    let k = 0;
    out[p] = ids.map((id) => (isMovable(id) ? sorted[k++] : id));
  });
  return out;
}

// Grandes cartes de chaque page : les sections visibles de la page (dans leur
// ordre) dont la carte est cochée dans l'admin.
export function pageCards(adminList, pageSections) {
  const list = Array.isArray(adminList) ? adminList : [];
  const flag = new Map(list.map((s) => [s.id, s.card]));
  const out = {};
  CARD_PAGES.forEach((p) => {
    out[p] = (pageSections?.[p] || []).filter((id) => {
      if (!(id in CARD_DEFAULTS)) return false;
      const f = flag.get(id);
      return typeof f === 'boolean' ? f : CARD_DEFAULTS[id];
    });
  });
  return out;
}

export function parseRoute(pathname) {
  const parts = String(pathname || '/').split('/').filter(Boolean);
  if (!parts.length) return { page: 'home', section: null };
  const slug = parts[0];
  const page = Object.keys(PAGES).find((k) => k !== 'home' && (PAGES[k].slug === slug || PAGES[k].alias.includes(slug)));
  if (page && parts.length <= 2) {
    return { page, section: parts[1] && PAGES[page].sections.includes(parts[1]) ? parts[1] : null, alias: PAGES[page].slug !== slug };
  }
  if (parts.length === 1 && PAGES.home.sections.includes(slug)) return { page: 'home', section: slug };
  return { page: 'notfound', section: null };
}

export function sectionPath(page, id) {
  return (page === 'home' ? '' : PAGES[page].path) + '/' + id;
}

export function pageOfSection(id) {
  return Object.keys(PAGES).find((k) => PAGES[k].sections.includes(id)) || 'home';
}

export function sectionLabelKey(id) { return id; }

// Où aller pour « Me contacter » depuis une page donnée
export function contactPage(page, pageSections) {
  const has = (p) => (pageSections?.[p] || PAGES[p]?.sections || []).includes('contact');
  if (PAGES[page] && has(page)) return page;
  if (has('home')) return 'home';
  return has('profil') ? 'profil' : 'home';
}

// Anciennes adresses de la page unique (#projects, ?vue=ecriture…) → nouvelles
export const LEGACY_HASH = {
  hero: '/', projects: '/creations/projects', ecriture: '/creations/ecriture', music: '/creations/music',
  photos: '/creations/photos', current: '/creations/current', about: '/parcours/about',
  experience: '/parcours/experience', education: '/parcours/education', certifications: '/parcours/certifications', contact: '/contact',
};
