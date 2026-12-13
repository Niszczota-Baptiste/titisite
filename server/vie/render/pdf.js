import zlib from 'node:zlib';
import PDFDocument from 'pdfkit';
import { photoExists, readPhoto } from '../photo.js';
import { SCALES, SECTIONS, normalizeStyle, ordered } from './style.js';

// Rendu PDF des CV (gabarits A et B) et des lettres — texte réel (sélectionnable
// et extractible), liens cliquables, A4, sauts de page gérés. Polices standard
// du PDF (Helvetica / Times) en codage WinAnsi : accents français, « », €, œ,
// apostrophe typographique. Les caractères hors de cet ensemble sont refusés
// en amont (validation de la génération) au lieu de sortir en carrés vides.

const THEMES = {
  L: { body: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', head: 'Helvetica-Bold', accent: '#1F3A68', muted: '#5A6270', size: 10.5 },
};
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const INK = '#1D1D1F';
export { SCALES };
export const marginAt = (k) => Math.max(42, Math.round(51 * k));
const clean = (s) => String(s ?? '').replace(/[  ]/g, ' ').replace(/‑/g, '-');
const upper = (x) => clean(x).toLocaleUpperCase('fr-FR');

// ── Gabarits de CV ──────────────────────────────────────────────────────────
//
// Reproduction de mes deux modèles (mesurés sur leurs PDF : positions, tailles,
// interlignes, couleurs). Police Helvetica, métriquement identique à l'Arial /
// Liberation Sans des originaux. Positions horizontales fixes ; tailles et
// écarts verticaux multipliés par l'échelle `k` pour tenir sur une page.
// Aucune pagination : on mesure ce qui dépasse et on resserre, ou on refuse.
//
// Chaque texte dessiné porte sa SOURCE (`src`) : « headline », « exp:<réf>:2 »
// (puce 3 de cette expérience), « section:skills », « profile:contact »… Le
// relevé de l'aperçu en tire les zones cliquables (édition sur la page) et la
// mesure des lignes de chaque bloc (aides à la retouche). Le PDF n'en garde
// rien.

const F = { r: 'Helvetica', b: 'Helvetica-Bold', i: 'Helvetica-Oblique' };
const DARK = '#202124';
const WHITE = '#FFFFFF';
// Hauteur de ligne de pdfkit pour Helvetica, en multiple de la taille, et
// écart entre le haut d'une ligne et le haut de ses glyphes.
const LH = 1.156;
const TOP = 0.075;

// Contexte de mise en page : document, échelle, et relevé facultatif de ce
// qui est dessiné (pour l'aperçu à l'écran, identique au PDF).
function context(doc, t, k, rec) {
  const M = marginAt(k);
  const z = (n) => n * k;
  const rule = (x1, x2, y, color, w) => {
    doc.moveTo(x1, y).lineTo(x2, y).lineWidth(w).strokeColor(color).stroke();
    if (rec) rec.rules.push({ p: rec.page(), x1, x2, y, c: color, w });
  };
  const rect = (x, y, w, h, color) => {
    doc.rect(x, y, w, h).fill(color);
    if (rec) rec.rects.push({ p: rec.page(), x, y, w, h, c: color });
  };
  const image = (photo, x, y, w, h) => {
    if (photo.buffer) doc.image(photo.buffer, x, y, { width: w, height: h });
    if (rec) rec.images.push({ p: rec.page(), x, y, w, h, id: photo.id });
  };
  const c = { doc, t, k, z, M, W: PAGE_W - 2 * M, rule, rect, image, bottom: 0, over: 0, rec };
  // Bas atteint par une zone, comparé à sa limite.
  c.reach = (top, size, limit) => {
    const b = top + size * LH;
    c.bottom = Math.max(c.bottom, b);
    c.over = Math.max(c.over, b - limit);
  };
  // Source du texte en cours (relevé) et zone qu'il occupe.
  c.cur = (src) => { if (rec) rec.cur = src || null; };
  // `s`, `f` : taille et police du texte (l'édition sur la page s'y cale).
  c.box = (src, x, y, w, h, s, f) => {
    if (!rec || !src) return;
    const b = { p: rec.page(), k: src, x, y, w, h };
    if (s) { b.s = Math.round(s * 100) / 100; b.f = f || F.r; }
    rec.boxes.push(b);
  };
  return c;
}

// Texte posé par le HAUT de ses glyphes (`top`, comme les mesures des
// modèles). Rend le haut de sa DERNIÈRE ligne.
function put(c, str, x, top, { font = F.r, size, color, width, lead, limit = PAGE_H, src }) {
  const { doc } = c;
  const s = clean(str);
  if (!s) return top;
  const y = top + TOP * size;
  doc.font(font).fontSize(size).fillColor(color);
  c.cur(src);
  let last = top;
  if (!width) {
    doc.text(s, x, y, { lineBreak: false });
    c.reach(top, size, limit);
    c.box(src, x, top, doc.widthOfString(s), size * LH, size, font);
  } else {
    const lh = lead || size * LH;
    doc.text(s, x, y, { width, lineGap: lh - size * LH });
    last = top + (Math.max(1, Math.round((doc.y - y) / lh)) - 1) * lh;
    c.reach(last, size, limit);
    c.box(src, x, top, width, last - top + size * LH, size, font);
  }
  c.cur(null);
  return last;
}

// « Libellé : suite » — libellé en gras, suite en romain, même paragraphe.
function labeled(c, label, rest, x, top, { size, color, width, lead, limit = PAGE_H, src }) {
  const { doc } = c;
  if (!clean(rest)) return put(c, label, x, top, { font: F.b, size, color, width, lead, limit, src });
  const y = top + TOP * size;
  const gap = lead - size * LH;
  c.cur(src);
  doc.font(F.b).fontSize(size).fillColor(color).text(clean(label), x, y, { width, lineGap: gap, continued: true });
  doc.font(F.r).text(clean(rest), { lineGap: gap });
  const last = top + (Math.max(1, Math.round((doc.y - y) / lead)) - 1) * lead;
  c.reach(last, size, limit);
  c.box(src, x, top, width, last - top + size * LH, size, F.r);
  c.cur(null);
  return last;
}

// Texte souligné et cliquable (adresse électronique, site, LinkedIn).
function linked(c, text, x, top, { size, color, link, limit, src }) {
  const { doc } = c;
  const s = clean(text);
  put(c, s, x, top, { size, color, limit, src });
  doc.font(F.r).fontSize(size);
  const w = doc.widthOfString(s);
  const base = top + TOP * size + 0.718 * size;
  c.rule(x, x + w, base + 1.1 * c.k, color, 0.5);
  if (link) doc.link(x, top, w, size * LH, link);
  return x + w;
}

// Puces : glyphe à gauche, texte replié sur sa colonne. Rend le haut de la
// dernière ligne de la dernière puce. `srcs[i]` : source de la puce i.
function bulletList(c, items, top, { gx, tx, width, size, lead, color, glyphColor, limit, srcs = [] }) {
  let y = top;
  let last = top;
  items.forEach((b, i) => {
    if (i) y = last + lead;
    put(c, '•', gx, y - c.z(0.7), { size: c.z(10), color: glyphColor, limit });
    last = put(c, b, tx, y, { size, color, width, lead, limit, src: srcs[i] }); // eslint-disable-line security/detect-object-injection -- indice
  });
  return last;
}

const styleOf = (m) => m.style || normalizeStyle(null, m.variant);

// Modèle A : bande latérale colorée (photo, coordonnées, langues, intérêts,
// engagements), colonne principale colorée sur blanc.
function cvA(c, m) {
  const { z } = c;
  const st = styleOf(m);
  const ACC = st.accent;
  const lab = m.labels.a;
  const colon = m.labels.colon;
  const LIMIT = PAGE_H - 36;
  c.rect(0, 14.2, 212.6, 804.1, ACC);

  // Bande latérale.
  const SX = 19.9;
  const SW = 180;
  const side = { color: WHITE, limit: LIMIT };
  let y = 34;
  if (m.photo) { c.image(m.photo, 28.9, 34, 172.9, 230.5); c.box('profile:photo', 28.9, 34, 172.9, 230.5); y = 273.6; }
  let last = null;
  const head = (key, title, size = 14.5, after = 23.1) => {
    if (last !== null) y = last + z(23.5);
    put(c, title, SX, y, { font: F.b, size: z(size), width: SW, lead: z(size * 1.15), ...side, src: `section:${key}` });
    y += z(after);
    last = null;
  };
  const line = (fn, gap = 14.8) => { if (last !== null) y = last + z(gap); last = fn(y); };
  const PC = 'profile:contact';
  const SIDE = {
    contact: () => {
      const contacts = [];
      if (m.address.length) contacts.push(() => { line((t) => put(c, m.address[0], SX, t, { size: z(9.5), width: SW, lead: z(11.7), ...side, src: PC })); m.address.slice(1).forEach((a) => line((t) => put(c, a, SX, t, { size: z(9.5), width: SW, lead: z(11.7), ...side, src: PC }), 11.7)); });
      if (m.email) contacts.push(() => line((t) => { linked(c, m.email, SX, t, { size: z(9.5), color: WHITE, link: `mailto:${m.email}`, limit: LIMIT, src: PC }); return t; }, m.address.length ? 16.6 : 14.8));
      if (m.phone) contacts.push(() => line((t) => put(c, m.phone, SX, t, { size: z(9.5), ...side, src: PC })));
      for (const l of m.links) contacts.push(() => line((t) => { linked(c, l.text, SX, t, { size: z(9.5), color: WHITE, link: l.link, limit: LIMIT, src: PC }); return t; }));
      if (m.license) contacts.push(() => line((t) => put(c, m.license, SX, t, { size: z(9.5), width: SW, ...side, src: PC })));
      if (contacts.length) { head('contact', lab.contact); contacts.forEach((f) => f()); }
    },
    languages: () => {
      if (!m.languages.length) return;
      head('languages', lab.languages);
      for (const l of m.languages) line((t) => labeled(c, l.level ? `${l.name}${colon}` : l.name, l.level, SX, t, { size: z(9.5), width: SW, lead: z(11.5), ...side, src: 'profile:languages' }), 16.6);
    },
    interests: () => {
      if (!m.interests.length) return;
      head('interests', lab.interests);
      m.interests.forEach((it, i) => line((t) => put(c, it, SX, t, { size: z(9.5), width: SW, lead: z(11.5), ...side, src: `interest:${i}` }), 16.6));
    },
    engagements: () => {
      if (!m.engagements.length) return;
      head('engagements', lab.engagements, 13, 21.4);
      for (const e of m.engagements) {
        line((t) => put(c, `${e.role}, ${e.org}`, SX, t, { font: F.b, size: z(9), width: SW, lead: z(11), ...side, src: 'profile:engagements' }), 17.1);
        if (e.description) line((t) => put(c, e.description, SX, t, { size: z(9), width: SW, lead: z(11), ...side, src: 'profile:engagements' }), 13.1);
      }
    },
  };
  for (const key of ordered(st, SECTIONS.A.side)) SIDE[key](); // eslint-disable-line security/detect-object-injection -- clés fixes

  // Colonne principale.
  const X = 235.3;
  const W = 572.5 - X;
  const main = { color: ACC, limit: LIMIT };
  y = 39.2;
  if (m.last_name) { put(c, upper(m.last_name), X, y, { font: F.b, size: z(35), ...main, src: 'profile:identity' }); y += z(39.2); }
  if (m.first_name) { put(c, m.first_name, X, y, { font: F.b, size: z(28), ...main, src: 'profile:identity' }); y += z(37.8); }
  last = null;
  if (m.headline) last = put(c, upper(m.headline), X, y, { font: F.b, size: z(12), width: W, lead: z(14), ...main, src: 'headline' });
  if (m.subtitle) { if (last !== null) y = last + z(17.5); last = put(c, m.subtitle, X, y, { size: z(10), width: W, lead: z(12), ...main, src: 'subtitle' }); }
  const section = (key, title) => {
    if (last !== null) y = last + z(21.9);
    put(c, title, X, y, { font: F.b, size: z(14), width: W, ...main, src: `section:${key}` });
    const ry = y + z(18.5) + 0.5;
    c.rule(X, X + W, ry, ACC, 1);
    y = ry + z(8.4);
    last = null;
  };
  const gapAfter = (g) => { if (last !== null) { y = last + z(g); last = null; } };
  const MAIN = {
    summary: () => {
      if (!m.summary) return;
      section('summary', lab.profile);
      last = put(c, m.summary, X, y, { size: z(9), width: W, lead: z(11.1), ...main, src: 'summary' });
      gapAfter(18.6);
    },
    skills: () => {
      if (!m.skills.length) return;
      section('skills', lab.skills);
      m.skills.forEach((s, i) => { if (i) y = last + z(13.9); last = labeled(c, `${s.title}${colon}`, s.items.join(', '), X, y, { size: z(9), width: W, lead: z(11.1), ...main, src: `skills:${i}` }); });
      gapAfter(18.6);
    },
    experience: () => {
      if (!m.experience.length) return;
      section('experience', lab.experience);
      m.experience.forEach((e, i) => {
        const hk = `exphead:${e.ref}`;
        if (i) y = last + z(15);
        put(c, [e.employer, e.city].filter(Boolean).join(' - '), X, y, { font: F.b, size: z(10), width: W, ...main, src: hk });
        y += z(13.2);
        last = put(c, e.title, X, y, { font: F.b, size: z(9.5), width: W, lead: z(11.5), ...main, src: hk });
        if (e.meta) { y = last + z(12); last = put(c, e.meta, X, y, { font: F.i, size: z(9), ...main, src: hk }); }
        if (e.bullets.length) {
          last = bulletList(c, e.bullets, last + z(14.1), { gx: X + 1.1, tx: X + 9.1, width: W - 9.1, size: z(9), lead: z(11.1), color: ACC, glyphColor: DARK, limit: LIMIT, srcs: e.bullets.map((_, j) => `exp:${e.ref}:${j}`) });
        }
      });
      gapAfter(18.9);
    },
    education: () => {
      if (!m.education.length) return;
      section('education', lab.education);
      m.education.forEach((e, i) => {
        if (i) y = last + z(16.2);
        const head1 = [[e.school, e.city].filter(Boolean).join(', '), e.meta].filter(Boolean).join(' - ');
        last = put(c, head1, X, y, { font: F.b, size: z(9.5), width: W, lead: z(11.5), ...main, src: `eduhead:${e.ref}` });
        if (e.description) last = put(c, e.description, X, last + z(13.6), { size: z(9), width: W, lead: z(11), ...main, src: `edu:${e.ref}` });
      });
      gapAfter(18.6);
    },
  };
  for (const key of ordered(st, SECTIONS.A.main)) MAIN[key](); // eslint-disable-line security/detect-object-injection -- clés fixes
}

// Modèle B : photo et identité en tête, sections pleine largeur, dates dans
// une colonne à gauche. La couleur du style teinte le nom, les titres et les
// filets ; le texte reste noir.
function cvB(c, m) {
  const { z } = c;
  const st = styleOf(m);
  const ACC = st.accent;
  const lab = m.labels.b;
  const colon = m.labels.colon;
  const LIMIT = PAGE_H - 42.5;
  const L = 42.5;
  const R = 552.8;
  const ink = { color: DARK, limit: LIMIT };
  const HX = m.photo ? 138.9 : L;
  if (m.photo) { c.image(m.photo, 51.5, 31.2, 82.3, 109.7); c.box('profile:photo', 51.5, 31.2, 82.3, 109.7); }
  let y = 34.4;
  let last = put(c, upper(`${m.last_name} ${m.first_name}`), HX, y, { font: F.b, size: z(22), width: R - HX, lead: z(25), ...ink, color: ACC, src: 'profile:identity' });
  if (m.headline) last = put(c, m.headline, HX, last + z(28.8), { font: F.b, size: z(13), width: R - HX, lead: z(15), ...ink, src: 'headline' });
  let gap = 20.4;
  const info = (fn) => { y = last + z(gap); last = fn(y); gap = 13.1; };
  const PC = 'profile:contact';
  if (m.personal) info((t) => put(c, m.personal, HX, t, { size: z(9), width: R - HX, lead: z(11), ...ink, src: 'profile:identity' }));
  if (m.address.length) info((t) => put(c, m.address.join(', '), HX, t, { size: z(9), width: R - HX, lead: z(11), ...ink, src: PC }));
  if (m.phone) info((t) => put(c, m.phone, HX, t, { size: z(9), ...ink, src: PC }));
  if (m.email) info((t) => { linked(c, m.email, HX, t, { size: z(9), color: DARK, link: `mailto:${m.email}`, limit: LIMIT, src: PC }); return t; });
  if (m.links.length) {
    info((t) => {
      let x = HX;
      m.links.forEach((l, i) => {
        if (i) { put(c, '  ·  ', x, t, { size: z(9), ...ink }); c.doc.font(F.r).fontSize(z(9)); x += c.doc.widthOfString('  ·  '); }
        x = linked(c, l.text, x, t, { size: z(9), color: DARK, link: l.link, limit: LIMIT, src: PC });
      });
      return t;
    });
  }
  y = Math.max(last + z(21.5), m.photo ? 140.8 + 17.5 : 0);
  last = null;
  const section = (key, title, after = 9.7) => {
    put(c, upper(title), L, y, { font: F.b, size: z(11), width: R - L, ...ink, color: ACC, src: `section:${key}` });
    const ry = y + z(15.5) + 0.5;
    c.rule(L, R, ry, ACC, 1);
    y = ry + z(after);
  };
  const DX = 138.9;
  const DW = R - DX;
  // Une entrée datée : date à gauche (repliée sur sa colonne), contenu à droite.
  const dated = (meta, top, src) => (meta ? put(c, meta, L + 0.1, top, { font: F.i, size: z(9), width: 84, lead: z(11), ...ink, src }) : top);
  const MAIN = {
    summary: () => {
      if (!m.summary) return;
      section('summary', lab.profile);
      last = put(c, m.summary, L, y, { size: z(9.5), width: R - L, lead: z(11.6), ...ink, src: 'summary' });
      y = last + z(18.9);
    },
    experience: () => {
      if (!m.experience.length) return;
      section('experience', lab.experience, 13);
      m.experience.forEach((e, i) => {
        const hk = `exphead:${e.ref}`;
        if (i) y = last + z(23.2);
        const dl = dated(e.meta, y, hk);
        let l2 = put(c, [e.employer, e.title].filter(Boolean).join(' - '), DX, y + z(0.2), { font: F.b, size: z(10), width: DW, lead: z(12), ...ink, src: hk });
        if (e.location) l2 = put(c, e.location, DX, l2 + z(13.3), { font: F.i, size: z(9), width: DW, ...ink, src: hk });
        if (e.bullets.length) l2 = bulletList(c, e.bullets, l2 + z(14.1), { gx: DX + 1.2, tx: 148, width: R - 148, size: z(9.5), lead: z(11.6), color: DARK, glyphColor: DARK, limit: LIMIT, srcs: e.bullets.map((_, j) => `exp:${e.ref}:${j}`) });
        last = Math.max(dl, l2);
      });
      y = last + z(23.6);
    },
    education: () => {
      if (!m.education.length) return;
      section('education', lab.education, 11.6);
      m.education.forEach((e, i) => {
        const hk = `eduhead:${e.ref}`;
        if (i) y = last + z(22);
        const dl = dated(e.meta, y, hk);
        let l2 = put(c, [e.school, e.city].filter(Boolean).join(', '), DX, y + z(0.2), { font: F.b, size: z(10), width: DW, lead: z(12), ...ink, src: hk });
        if (e.description) l2 = put(c, e.description, DX, l2 + z(14.2), { size: z(9.5), width: DW, lead: z(11.4), ...ink, src: `edu:${e.ref}` });
        last = Math.max(dl, l2);
      });
      y = last + z(27.3);
    },
    langSkills: () => {
      if (!(m.languageSentence || m.skills.length || m.interests.length)) return;
      section('langSkills', lab.langSkills, 9.6);
      last = null;
      const row = (fn, g) => { if (last !== null) y = last + z(g); last = fn(y); };
      if (m.languageSentence) row((t) => put(c, m.languageSentence, L, t, { size: z(9), width: R - L, lead: z(11), ...ink, src: 'profile:languages' }), 13.8);
      m.skills.forEach((s, i) => row((t) => labeled(c, `${s.title}${colon}`, s.items.join(', '), L, t, { size: z(9), width: R - L, lead: z(11), ...ink, src: `skills:${i}` }), last !== null && !i ? 14.9 : 13.8));
      if (m.interests.length) row((t) => labeled(c, `${lab.interests}${colon}`, m.interests.join(', '), L, t, { size: z(9), width: R - L, lead: z(11), ...ink, src: 'interests' }), 13.8);
      y = last + z(23.6);
    },
  };
  for (const key of ordered(st, SECTIONS.B.main)) MAIN[key](); // eslint-disable-line security/detect-object-injection -- clés fixes
}

function letter(c, m) {
  const { doc, t, z, M, W, rec } = c;
  // Un bloc de la lettre, relevé avec sa source (s'il ne change pas de page).
  const tagged = (src, fn) => {
    const p0 = rec ? rec.page() : 0;
    const y0 = doc.y;
    c.cur(src);
    fn();
    c.cur(null);
    if (rec && rec.page() === p0) c.box(src, M, y0, W, doc.y - y0, doc._fontSize, doc._font?.name);
  };
  tagged('profile:identity', () => doc.font(t.bold).fontSize(z(14)).fillColor(t.accent).text(clean(m.name), M, M, { width: W }));
  tagged('profile:contact', () => { for (const ct of m.contact) doc.font(t.body).fontSize(z(9.5)).fillColor(ct.link ? t.accent : t.muted).text(clean(ct.text), M, doc.y, { width: W, link: ct.link || null, underline: false }); });
  doc.moveDown(1.2);
  const RX = M + W * 0.55;
  m.recipient.forEach((r, i) => doc.font(i ? t.body : t.bold).fontSize(z(t.size)).fillColor(INK).text(clean(r), RX, doc.y, { width: W * 0.45 }));
  doc.moveDown(1);
  doc.font(t.body).fontSize(z(t.size)).fillColor(INK).text(clean(m.dateLine), M, doc.y, { width: W, align: 'right' });
  doc.moveDown(1.2);
  tagged('subject', () => doc.font(t.bold).text(`${clean(m.subjectLabel)}${m.colon || ' : '}${clean(m.subject)}`, M, doc.y, { width: W }));
  doc.moveDown(1);
  tagged('salutation', () => doc.font(t.body).text(clean(m.salutation), M, doc.y, { width: W }));
  doc.moveDown(0.7);
  m.paragraphs.forEach((p, i) => { tagged(`para:${i}`, () => doc.text(clean(p), M, doc.y, { width: W, align: 'justify', lineGap: z(2) })); doc.moveDown(0.7); });
  tagged('closing', () => doc.text(clean(m.closing), M, doc.y, { width: W, lineGap: z(2) }));
  doc.moveDown(2);
  doc.font(t.bold).text(clean(m.signature), M, doc.y, { width: W, align: 'right' });
}

// Relevé de ce que pdfkit dessine réellement (fragments de ligne déjà coupés
// et alignés) : l'aperçu à l'écran rejoue ces positions, il ne recalcule rien.
function instrument(doc) {
  let page = 0;
  let color = INK;
  const rec = { items: [], rules: [], rects: [], images: [], boxes: [], cur: null, page: () => page };
  const fill = doc.fillColor.bind(doc);
  doc.fillColor = (col, o) => { color = col; return fill(col, o); };
  doc.on('pageAdded', () => { page += 1; });
  // `_fragment` : point d'entrée unique du texte déjà coupé et aligné.
  const frag = doc._fragment.bind(doc);
  doc._fragment = (text, x, y, options) => {
    const str = String(text).replace(/\n/g, '');
    if (str) {
      const size = doc._fontSize;
      const font = doc._font;
      const align = options.width ? options.align || 'left' : 'left';
      const w = doc.widthOfString(str.replace(/\s+$/, ''), options);
      rec.items.push({
        p: page, t: str, x: align === 'right' ? x + options.lineWidth - w : x, y: y + (font.ascender / 1000) * size, w,
        f: font.name, s: size, c: color, j: align === 'justify' ? options.lineWidth : 0, ls: options.characterSpacing || 0, k: rec.cur,
      });
    }
    return frag(text, x, y, options);
  };
  return rec;
}

// Un CV est mis en page à la main, sans saut de page : marge basse
// « infinie » pour que pdfkit n'en ajoute jamais (ce qui dépasse est mesuré).
function newDoc(model, k, { title, date } = {}) {
  const M = marginAt(k);
  const margins = model.kind === 'letter' ? { top: M, bottom: M, left: M, right: M } : { top: 0, bottom: -100000, left: 0, right: 0 };
  return new PDFDocument({
    size: 'A4', margins,
    info: { Title: title || '', Author: model.name, Creator: 'titisite', CreationDate: date || new Date(0), ModDate: date || new Date(0) },
    lang: model.lang === 'en' ? 'en-GB' : 'fr-FR', displayTitle: true, bufferPages: false, autoFirstPage: true,
  });
}

// La photo n'est lue que pour le vrai rendu ; à blanc, on vérifie seulement
// qu'elle existe (sinon le gabarit se met en page sans elle).
function withPhoto(model, real) {
  if (model.kind !== 'cv' || !model.photo) return model;
  const { id } = model.photo;
  if (!real) return photoExists(id) ? model : { ...model, photo: null };
  const buffer = readPhoto(id);
  return { ...model, photo: buffer ? { id, buffer } : null };
}

function draw(doc, model, gabarit, k, rec) {
  const c = context(doc, THEMES.L, k, rec);
  const m = withPhoto(model, !rec);
  if (m.kind === 'letter') letter(c, m);
  else if (gabarit === 'B') cvB(c, m);
  else cvA(c, m);
  return c;
}

// Mise en page à blanc (aucun octet produit) : ce qui dépasse, en lignes, et
// relevé pour l'aperçu. Lettre : pagination de pdfkit ; CV : bas mesuré.
function dryRun(model, gabarit, k) {
  const doc = newDoc(model, k);
  const rec = instrument(doc);
  const c = draw(doc, model, gabarit, k, rec);
  if (model.kind === 'cv') {
    const lines = Math.ceil(c.over / c.z(11.1));
    return { pages: c.over > 0.5 ? 2 : 1, rec, overflowLines: c.over > 0.5 ? Math.max(1, lines) : 0, bottom: c.bottom, lineHeight: c.z(11.1) };
  }
  const pages = rec.page() + 1;
  const usable = PAGE_H - 2 * c.M;
  const overflow = pages > 1 ? (pages - 2) * usable + (doc.y - c.M) : 0;
  return { pages, rec, overflowLines: Math.ceil(overflow / (c.z(THEMES.L.size) * 1.25)), bottom: doc.y, lineHeight: c.z(THEMES.L.size) * 1.25 };
}

// Échelles à essayer : toutes (« auto »), ou celle que le style impose.
const scalesFor = (model) => (model.kind === 'cv' && model.style && model.style.size !== 'auto' ? [model.style.size] : SCALES);

// Ajustement sur une page : plus grande échelle qui tient. Sinon, ce qui
// dépasse à la plus petite, en lignes — c'est ce qu'il faut couper.
export function fitPage(model, gabarit) {
  let last = null;
  const fixed = scalesFor(model).length === 1;
  for (const k of scalesFor(model)) {
    last = { k, ...dryRun(model, gabarit, k) };
    if (last.pages <= 1) return { fits: true, scale: k, fixed, pages: 1, overflow_lines: 0, rec: last.rec, bottom: last.bottom, lineHeight: last.lineHeight };
  }
  return { fits: false, scale: last.k, fixed, pages: last.pages, overflow_lines: last.overflowLines, rec: last.rec, bottom: last.bottom, lineHeight: last.lineHeight };
}

// Sources qu'on peut modifier dans le contenu (les autres viennent du profil
// ou du gabarit).
const EDITABLE = /^(?:headline|subtitle|summary|interests|subject|salutation|closing|(?:exp|edu|skills|interest|para):)/;

// Mesure des lignes de chaque bloc modifiable : nombre de lignes, caractères
// et remplissage de la DERNIÈRE. Une dernière ligne presque vide coûte une
// ligne entière pour quelques mots : c'est la coupe la moins chère.
function blocksOf(items, boxes) {
  const byKey = new Map();
  for (const it of items) {
    if (!it.k || !EDITABLE.test(it.k)) continue;
    if (!byKey.has(it.k)) byKey.set(it.k, []);
    byKey.get(it.k).push(it);
  }
  const out = [];
  for (const [k, list] of byKey) {
    const rows = new Map();
    for (const it of list) {
      const y = Math.round(it.y * 10) / 10;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push(it);
    }
    const ys = [...rows.keys()].sort((a, b) => a - b);
    const lastRow = rows.get(ys[ys.length - 1]);
    const box = boxes.find((b) => b.k === k);
    const left = box ? box.x : Math.min(...list.map((i) => i.x));
    const width = box ? box.w : Math.max(...list.map((i) => i.x + i.w)) - left;
    const right = Math.max(...lastRow.map((i) => i.x + i.w));
    out.push({
      k, lines: ys.length,
      last_chars: lastRow.map((i) => i.t).join('').trim().length,
      fill: width > 0 ? Math.round(Math.min(1, (right - left) / width) * 100) / 100 : 1,
    });
  }
  return out;
}

// Aperçu : relevé de la mise en page RETENUE. Un CV tient sur UNE page de
// relevé ; ce qui dépasse y figure sous le bas de la page (`overflow_to`),
// pour que l'aperçu montre où ça déborde. `boxes` : zones cliquables (source
// de chaque texte) ; `blocks` : mesure des lignes des textes modifiables.
export function layoutPreview(model, gabarit) {
  const f = fitPage(model, gabarit);
  const n = model.kind === 'cv' ? 1 : f.pages;
  const only = (list, p) => list.filter((x) => (model.kind === 'cv' ? true : x.p === p)).map(({ p: _p, ...x }) => x);
  const pages = Array.from({ length: n }, (_, p) => ({
    items: only(f.rec.items, p).map(({ k: _k, ...x }) => x), rules: only(f.rec.rules, p), rects: only(f.rec.rects, p),
    images: only(f.rec.images, p), boxes: only(f.rec.boxes, p),
  }));
  const fit = { fits: f.fits, scale: f.scale, fixed: f.fixed, pages: f.pages, overflow_lines: f.overflow_lines, line_height: Math.round(f.lineHeight * 10) / 10 };
  if (model.kind === 'cv' && !f.fits) fit.overflow_to = Math.ceil(f.bottom);
  if (model.kind === 'cv') fit.bottom = Math.ceil(f.bottom);
  return { size: { w: PAGE_W, h: PAGE_H }, fit, pages, blocks: blocksOf(f.rec.items, f.rec.boxes) };
}

export function renderPdf(model, { title, gabarit, date = new Date(), scale } = {}) {
  const k = scale || fitPage(model, gabarit).scale;
  return new Promise((resolve, reject) => {
    const doc = newDoc(model, k, { title, date });
    const chunks = [];
    doc.on('data', (ch) => chunks.push(ch));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc, model, gabarit, k, null);
      doc.end();
    } catch (err) { reject(err); }
  });
}

// ── Vérification d'un PDF (produit ici ou reçu) ─────────────────────────────

const CP1252_HIGH = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ';
function cp1252(bytes) {
  let s = '';
  for (const b of bytes) s += b >= 0x80 && b <= 0x9F ? CP1252_HIGH[b - 0x80] : String.fromCharCode(b);
  return s;
}

// Texte des opérateurs Tj/TJ (chaînes hexadécimales ou littérales) des flux
// du PDF — suffisant pour les polices standard en WinAnsi produites ici.
export function pdfText(buf) {
  const src = buf.toString('latin1');
  const out = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = re.exec(src))) {
    let data = Buffer.from(m[1], 'latin1');
    try { data = zlib.inflateSync(data); } catch { /* flux non compressé */ }
    const s = data.toString('latin1');
    const ops = /\[((?:[^\]\\]|\\.)*)\]\s*TJ|(<[0-9a-fA-F\s]*>)\s*Tj|\(((?:[^)\\]|\\.)*)\)\s*Tj|(T\*|Td|TD|Tm|ET)/g;
    let o;
    let line = '';
    while ((o = ops.exec(s))) {
      if (o[4]) { if (line) { out.push(line); line = ''; } continue; }
      // Alternatives disjointes : linéaire ; ne lit que nos propres PDF.
      // eslint-disable-next-line security/detect-unsafe-regex
      const parts = o[1] !== undefined ? o[1].match(/<[0-9a-fA-F\s]*>|\((?:[^)\\]|\\.)*\)|-?\d+(?:\.\d+)?/g) || [] : [o[2] || `(${o[3]})`];
      for (const p of parts) {
        if (p.startsWith('<')) line += cp1252(Buffer.from(p.slice(1, -1).replace(/\s/g, ''), 'hex'));
        else if (p.startsWith('(')) line += p.slice(1, -1).replace(/\\([()\\])/g, '$1');
        else if (Number(p) < -200) line += ' ';
      }
    }
    if (line) out.push(line);
  }
  return out.join('\n');
}

export function pdfPageCount(buf) {
  return (buf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
}
