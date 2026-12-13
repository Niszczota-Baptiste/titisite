// Édition sur la page et aides à la retouche — logique PURE, testée sans
// navigateur (test/vie-editing.test.js).
//
// L'aperçu renvoie, pour chaque texte dessiné, la SOURCE qui l'a produit
// (`exp:<ref>:<j>`, `skills:<i>`, `section:education`…). Ce module traduit une
// source en endroit du contenu. Piège : le serveur normalise le contenu avant
// de le dessiner (puces vides retirées, groupes sans compétence retirés…), donc
// la puce n° j de la page est la j-ième puce NON VIDE du contenu, pas
// forcément la j-ième. `rawIndex` fait la correspondance, avec les mêmes règles
// que `server/vie/generation.js#normalizeCv` / `normalizeLetter`.

/* eslint-disable security/detect-object-injection -- chemins et clés construits ici, jamais lus d'une entrée */

export const itemRef = (x) => (typeof x === 'string' ? x : x?.ref || '');
const filled = (v) => String(v ?? '').replace(/\s+/g, ' ').trim() !== '';
const keepGroup = (g) => filled(g?.group) && (Array.isArray(g?.items) ? g.items : []).slice(0, 20).some((x) => filled(itemRef(x)));
const keepInterest = (x) => filled(itemRef(x));

// Indice dans la liste BRUTE du i-ème élément que le serveur garde. `cap` :
// le serveur coupe la liste brute à `cap` éléments AVANT de filtrer.
export function rawIndex(list, i, keep = filled, cap = Infinity) {
  const arr = Array.isArray(list) ? list : [];
  let n = -1;
  for (let j = 0; j < Math.min(arr.length, cap); j += 1) {
    if (keep(arr[j])) { n += 1; if (n === i) return j; }
  }
  return -1;
}
// L'inverse : rang à l'impression de l'élément brut j (ou -1 s'il n'est pas imprimé).
export function liveIndex(list, j, keep = filled, cap = Infinity) {
  const arr = Array.isArray(list) ? list : [];
  if (j < 0 || j >= Math.min(arr.length, cap) || !keep(arr[j])) return -1;
  let n = 0;
  for (let k = 0; k < j; k += 1) if (keep(arr[k])) n += 1;
  return n;
}

export function getAt(obj, path) {
  return path.reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
export function setAt(obj, path, val) {
  if (!path.length) return val;
  const [k, ...rest] = path;
  const base = Array.isArray(obj) ? [...obj] : typeof k === 'number' && obj == null ? [] : { ...(obj || {}) };
  base[k] = setAt(base[k], rest, val);
  return base;
}

// `exp:<ref>:<j>` → { ref, j } (une référence peut contenir « : »).
function refAndIndex(rest) {
  const at = rest.lastIndexOf(':');
  return at < 0 ? null : { ref: rest.slice(0, at), j: Number(rest.slice(at + 1)) };
}

const TEXT_LABEL = {
  headline: 'Accroche', subtitle: 'Sous-titre', summary: 'Résumé',
  subject: 'Objet', salutation: 'Formule d\'appel', closing: 'Formule de politesse',
};

// Ce que désigne une source de l'aperçu dans le document `value` (un CV ou une
// lettre). Types :
//   text      une chaîne (accroche, puce, paragraphe…)
//   lines     une liste éditée une ligne par élément (puces d'une formation)
//   items     une liste séparée par des virgules (compétences d'un groupe)
//   interest  un centre d'intérêt (choix dans le profil)
//   field     se modifie dans le formulaire (ligne « Intérêts » du modèle B)
//   section   titre de section : ordre, masquer
//   entry     en-tête d'une expérience / formation : vient du profil
//   profile   identité, coordonnées, langues, photo, engagements : le profil
export function targetOf(key, value) {
  const k = String(key || '');
  const v = value || {};
  if (TEXT_LABEL[k]) return { type: 'text', key: k, path: [k], label: TEXT_LABEL[k], slot: k, multiline: k === 'summary' || k === 'closing' };
  if (k === 'interests') return { type: 'field', key: k, field: 'interests', label: 'Centres d\'intérêt' };
  const [head] = k.split(':');
  const rest = k.slice(head.length + 1);
  if (head === 'para') {
    const i = Number(rest);
    const at = rawIndex(v.paragraphs, i);
    return at < 0 ? null : { type: 'text', key: k, path: ['paragraphs', at], label: `Paragraphe ${i + 1}`, slot: 'paragraph', multiline: true };
  }
  if (head === 'exp') {
    const ri = refAndIndex(rest);
    if (!ri) return null;
    const ei = (v.experiences || []).findIndex((x) => x?.ref === ri.ref);
    const bi = ei < 0 ? -1 : rawIndex(v.experiences[ei].bullets, ri.j);
    return bi < 0 ? null : { type: 'text', key: k, path: ['experiences', ei, 'bullets', bi], label: `Puce ${ri.j + 1}`, slot: 'bullet', ref: ri.ref, multiline: false };
  }
  if (head === 'edu') {
    const ei = (v.education || []).findIndex((x) => x?.ref === rest);
    return ei < 0 ? null : { type: 'lines', key: k, path: ['education', ei, 'bullets'], label: 'Formation — une puce par ligne (le diplôme vient du profil)', slot: 'education', ref: rest };
  }
  if (head === 'skills') {
    const gi = rawIndex(v.skills, Number(rest), keepGroup, 8);
    return gi < 0 ? null : { type: 'items', key: k, path: ['skills', gi, 'items'], label: `Compétences « ${v.skills[gi].group} » — séparées par des virgules`, slot: 'skills' };
  }
  if (head === 'interest') {
    const ii = rawIndex(v.interests, Number(rest), keepInterest, 8);
    return ii < 0 ? null : { type: 'interest', key: k, path: ['interests', ii], label: 'Centre d\'intérêt' };
  }
  if (head === 'section') return { type: 'section', key: k, section: rest };
  if (head === 'exphead' || head === 'eduhead') {
    const list = head === 'exphead' ? 'experiences' : 'education';
    return { type: 'entry', key: k, list, ref: rest };
  }
  if (head === 'profile') return { type: 'profile', key: k, what: rest };
  return null;
}

// Texte à montrer dans le champ posé sur la page.
export function readTarget(value, t) {
  const x = getAt(value, t.path);
  if (t.type === 'lines') return (Array.isArray(x) ? x : []).join('\n');
  if (t.type === 'items') return (Array.isArray(x) ? x : []).map(itemRef).join(', ');
  return typeof x === 'string' ? x : '';
}
// Écrit la saisie. Les éléments vides restent pendant la frappe (le serveur
// les retire) : le champ garde son propre brouillon, il ne relit pas.
export function writeTarget(value, t, text) {
  if (t.type === 'lines') return setAt(value, t.path, String(text).split('\n'));
  if (t.type === 'items') {
    const old = new Map((getAt(value, t.path) || []).map((x) => [itemRef(x), x]));
    return setAt(value, t.path, String(text).split(',').map((s) => s.trim()).map((r) => old.get(r) || r));
  }
  return setAt(value, t.path, String(text));
}

// Zone d'une source sur la page : l'union de ses rectangles (un par ligne ou
// par fragment), avec la taille et la police de son premier texte.
export function boxOf(boxes, key) {
  const list = (boxes || []).filter((b) => b.k === key);
  if (!list.length) return null;
  const x = Math.min(...list.map((b) => b.x));
  const y = Math.min(...list.map((b) => b.y));
  const r = Math.max(...list.map((b) => b.x + b.w));
  const bt = Math.max(...list.map((b) => b.y + b.h));
  const s = list.find((b) => b.s);
  return { x, y, w: r - x, h: bt - y, s: s?.s || null, f: s?.f || null };
}

// Zones cliquables regroupées par source, les TEXTES MODIFIABLES dessinés en
// dernier (au-dessus d'un en-tête ou d'un titre qu'ils chevaucheraient).
const EDITABLE = /^(?:headline|subtitle|summary|interests|subject|salutation|closing|(?:exp|edu|skills|interest|para):)/;
export const isEditable = (k) => EDITABLE.test(String(k || ''));
export function hitGroups(boxes) {
  const by = new Map();
  for (const b of boxes || []) {
    if (!by.has(b.k)) by.set(b.k, []);
    by.get(b.k).push(b);
  }
  return [...by.entries()].sort(([a], [b]) => Number(isEditable(a)) - Number(isEditable(b)));
}

// ── Économie de lignes ──────────────────────────────────────────────────────

// Une dernière ligne presque vide coûte une ligne entière pour quelques mots.
export const shortLastLine = (b) => Boolean(b && b.lines >= 2 && (b.fill <= 0.33 || b.last_chars <= 18));

// Les coupes les moins chères : les textes de plusieurs lignes dont la dernière
// est la plus courte (retirer ces caractères fait gagner une ligne entière).
export function cheapestCuts(blocks, n = 5) {
  return (blocks || []).filter((b) => b.lines >= 2 && isEditable(b.k))
    .sort((a, b) => a.last_chars - b.last_chars || b.lines - a.lines || a.k.localeCompare(b.k))
    .slice(0, n);
}

// Clé de mesure d'une puce d'expérience du FORMULAIRE (indice brut) : la même
// que celle de la page, ou null si la puce n'est pas imprimée (vide).
export function bulletKey(ref, bullets, j) {
  const live = liveIndex(bullets, j);
  return live < 0 ? null : `exp:${ref}:${live}`;
}

// ── Style ───────────────────────────────────────────────────────────────────

const HEX = /^#[0-9a-f]{6}$/i;
// Miroir de server/vie/render/style.js#contrastWithWhite (parité testée).
export function contrastWithWhite(hex) {
  if (!HEX.test(String(hex))) return 0;
  const lin = (i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  return 1.05 / (L + 0.05);
}

// Style complet d'un document : celui du contenu, complété par le défaut du
// gabarit (une version d'avant les réglages de style n'en a pas). Le serveur
// renormalise de toute façon.
export function styleOf(raw, desc) {
  const def = desc.default;
  const s = raw && typeof raw === 'object' ? raw : {};
  const order = [];
  for (const k of Array.isArray(s.order) ? s.order : []) if (def.order.includes(k) && !order.includes(k)) order.push(k);
  for (const k of def.order) if (!order.includes(k)) order.push(k);
  const hidden = (Array.isArray(s.hidden) ? s.hidden : []).filter((k, i, a) => desc.sections.hideable.includes(k) && a.indexOf(k) === i);
  return {
    accent: HEX.test(String(s.accent || '')) ? String(s.accent).toUpperCase() : def.accent,
    photo: s.photo !== false,
    size: desc.scales.includes(Number(s.size)) ? Number(s.size) : 'auto',
    order,
    hidden,
  };
}
export const sameStyle = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Colonne d'une section (A : principale ou bande ; B : une seule).
export function columnOf(sections, key) {
  if (sections.main.includes(key)) return sections.main;
  if (sections.side.includes(key)) return sections.side;
  return null;
}
// Monte (dir = -1) ou descend (+1) une section DANS sa colonne.
export function moveSection(style, key, dir, column) {
  const order = [...style.order];
  const mine = order.filter((k) => column.includes(k));
  const i = mine.indexOf(key);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= mine.length) return style;
  const a = order.indexOf(mine[i]);
  const b = order.indexOf(mine[j]);
  [order[a], order[b]] = [order[b], order[a]];
  return { ...style, order };
}
export function setHidden(style, key, hide) {
  const hidden = style.hidden.filter((k) => k !== key);
  return { ...style, hidden: hide ? [...hidden, key] : hidden };
}
// Sections dans l'ordre choisi, pour une colonne.
export const inOrder = (style, column) => style.order.filter((k) => column.includes(k));

// ── Aides : preuve d'un mot-clé dans le profil ──────────────────────────────

// Ajoute un fait du profil comme puce d'une expérience ou d'une formation du
// document (et l'entrée elle-même si le CV ne la cite pas encore).
export function addBullet(value, list, ref, text) {
  const entries = Array.isArray(value?.[list]) ? value[list] : [];
  const i = entries.findIndex((x) => x?.ref === ref);
  if (i < 0) return { ...value, [list]: [...entries, { ref, bullets: [text] }] };
  const bullets = (entries[i].bullets || []).filter(filled);
  if (bullets.some((b) => b.trim() === text.trim())) return value;
  return setAt(value, [list, i, 'bullets'], [...bullets, text]);
}

// Ajoute une compétence au groupe correspondant (nom français ou anglais),
// ou crée le groupe.
export function addSkill(value, { group, group_en: groupEn }, lang, item) {
  const groups = Array.isArray(value?.skills) ? value.skills : [];
  const names = [group, groupEn].filter(Boolean).map((s) => s.toLowerCase());
  const i = groups.findIndex((g) => names.includes(String(g?.group || '').toLowerCase()));
  if (i < 0) return { ...value, skills: [...groups, { group: lang === 'en' ? groupEn || group : group, items: [item] }] };
  const items = (groups[i].items || []).filter((x) => filled(itemRef(x)));
  if (items.some((x) => itemRef(x).toLowerCase() === item.toLowerCase())) return value;
  return setAt(value, ['skills', i, 'items'], [...items, item]);
}
