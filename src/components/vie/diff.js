// Comparaison de deux versions d'un document — logique PURE, testée sans
// navigateur (test/vie-editing.test.js).
//
// `diffWords` : différence mot à mot par plus longue sous-suite commune. Les
// retours à la ligne sont des mots à part (une puce par ligne) ; les espaces
// ne comptent pas (« a  b » et « a b » sont le même texte imprimé).
//
// `compareDocs` / `takeSlot` : un document découpé en EMPLACEMENTS (accroche,
// résumé, puces d'une expérience…), et reprendre un emplacement de l'autre
// version sans toucher au reste.

/* eslint-disable security/detect-object-injection -- clés d'emplacement construites ici */

import { itemRef } from './editing.js';

const tokens = (s) => String(s ?? '').match(/\n|[^\s]+/g) || [];

// Au-delà, la table de la sous-suite commune coûterait trop : on montre
// l'ancien texte barré et le nouveau, sans détail.
const MAX_CELLS = 250_000;

export function diffWords(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  const out = [];
  const push = (op, text) => {
    const last = out[out.length - 1];
    if (last && last.op === op) last.words.push(text);
    else out.push({ op, words: [text] });
  };
  if ((A.length + 1) * (B.length + 1) > MAX_CELLS) {
    A.forEach((w) => push('del', w));
    B.forEach((w) => push('ins', w));
    return out;
  }
  const n = A.length;
  const m = B.length;
  const W = m + 1;
  const L = new Uint32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      L[i * W + j] = A[i] === B[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { push('eq', A[i]); i += 1; j += 1; } else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) { push('del', A[i]); i += 1; } else { push('ins', B[j]); j += 1; }
  }
  while (i < n) { push('del', A[i]); i += 1; }
  while (j < m) { push('ins', B[j]); j += 1; }
  return out;
}

export const sameText = (a, b) => tokens(a).join(' ') === tokens(b).join(' ');

const interestText = (x) => (typeof x === 'string' ? x : x?.label || x?.ref || '');
const lines = (list) => (Array.isArray(list) ? list : []).map((x) => String(x ?? '').trim()).filter(Boolean).join('\n');

// Emplacements d'un document, dans l'ordre d'affichage.
// `styleText(style)` : description lisible du style (CV seulement).
export function slotsOf(kind, value, { styleText } = {}) {
  const v = value || {};
  if (kind === 'letter') {
    return [
      { id: 'subject', text: v.subject || '' },
      { id: 'salutation', text: v.salutation || '' },
      { id: 'paragraphs', text: (v.paragraphs || []).map((p) => String(p ?? '').trim()).filter(Boolean).join('\n') },
      { id: 'closing', text: v.closing || '' },
    ];
  }
  const out = [
    { id: 'headline', text: v.headline || '' },
    { id: 'subtitle', text: v.subtitle || '' },
    { id: 'summary', text: v.summary || '' },
  ];
  for (const e of v.experiences || []) if (e?.ref) out.push({ id: `exp:${e.ref}`, ref: e.ref, text: lines(e.bullets) });
  for (const e of v.education || []) if (e?.ref) out.push({ id: `edu:${e.ref}`, ref: e.ref, text: lines(e.bullets) });
  out.push({ id: 'skills', text: (v.skills || []).map((g) => `${g?.group || ''} : ${(g?.items || []).map(itemRef).filter(Boolean).join(', ')}`).join('\n') });
  out.push({ id: 'interests', text: (v.interests || []).map(interestText).filter(Boolean).join(', ') });
  if (styleText) out.push({ id: 'style', text: styleText(v.style) });
  return out;
}

// Emplacements des deux versions côte à côte : `a` = version ouverte,
// `b` = l'autre. Une expérience présente d'un seul côté a un texte vide de
// l'autre (`inA` / `inB` le disent).
export function compareDocs(kind, current, other, opts = {}) {
  const A = slotsOf(kind, current, opts);
  const B = slotsOf(kind, other, opts);
  const byB = new Map(B.map((s) => [s.id, s]));
  const byA = new Map(A.map((s) => [s.id, s]));
  const ids = [...A.map((s) => s.id), ...B.map((s) => s.id).filter((id) => !byA.has(id))];
  return ids.map((id) => {
    const a = byA.get(id);
    const b = byB.get(id);
    return { id, ref: (a || b).ref, a: a?.text || '', b: b?.text || '', inA: Boolean(a), inB: Boolean(b), same: Boolean(a && b) && sameText(a.text, b.text) };
  });
}

// Reprend dans `current` l'emplacement `id` de `other`.
export function takeSlot(kind, current, other, id) {
  const c = current || {};
  const o = other || {};
  const clone = (x) => (x === undefined ? undefined : structuredClone(x));
  if (!id.includes(':')) {
    const field = id;
    const val = clone(o[field]);
    if (val === undefined) {
      const { [field]: _drop, ...rest } = c;
      return rest;
    }
    return { ...c, [field]: val };
  }
  const [head, ...rest] = id.split(':');
  const ref = rest.join(':');
  const list = head === 'exp' ? 'experiences' : 'education';
  const mine = Array.isArray(c[list]) ? c[list] : [];
  const theirs = (Array.isArray(o[list]) ? o[list] : []).find((x) => x?.ref === ref);
  const at = mine.findIndex((x) => x?.ref === ref);
  if (!theirs) return { ...c, [list]: mine.filter((x) => x?.ref !== ref) };
  if (at < 0) return { ...c, [list]: [...mine, clone(theirs)] };
  return { ...c, [list]: mine.map((x, i) => (i === at ? { ...x, bullets: clone(theirs.bullets || []) } : x)) };
}
