import { readPhoto } from '../photo.js';
import { marginAt } from './pdf.js';
import { SECTIONS, normalizeStyle, ordered } from './style.js';
import { zipBuffers } from './zip.js';

// Rendu Word (.docx) des CV (gabarits A et B) et des lettres.
//
// Construit à la main (WordprocessingML strict et sobre) pour rester lisible
// dans Word ET dans Apple Pages : Arial (métriquement identique à la police de
// mes modèles), vraies listes à puces, liens hypertexte, photo en ligne.
// Aucune zone de texte ni objet flottant : les colonnes des gabarits sont des
// tableaux sans bordure (A : une ligne, bande latérale colorée ; B : en-tête
// photo + identité, puis une ligne par entrée, date à gauche). Un CV tenant
// sur UNE page, aucune ligne de tableau n'a à se couper entre deux pages.
//
// `scale` est l'échelle retenue par l'ajustement PDF sur une page (pdf.js) :
// tailles et espacements suivent, pour que le Word tienne aussi sur une page —
// à la police près, Word mettant en page lui-même.

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/[  ]/g, ' ').replace(/‑/g, '-');

const THEMES = {
  A: { body: 'Arial', head: 'Arial', accent: '3F3CEB', muted: '3F3CEB', size: 18 },
  B: { body: 'Arial', head: 'Arial', accent: '202124', muted: '202124', size: 18 },
  L: { body: 'Arial', head: 'Arial', accent: '1F3A68', muted: '5A6270', size: 22 },
};
const DARK = '202124';
const WHITE = 'FFFFFF';
const upper = (x) => String(x ?? '').toLocaleUpperCase('fr-FR');
const hex = (c) => String(c || '').replace(/^#/, '').toUpperCase();
const tw = (pt) => Math.round(pt * 20);
const EMU = 12700;

class Doc {
  constructor(theme, k = 1) {
    this.t = theme;
    this.k = k;
    this.body = [];
    this.rels = [];
  }

  link(url) {
    const id = `rIdL${this.rels.length + 1}`;
    this.rels.push({ id, url });
    return id;
  }

  run(text, { bold, italic, size, color, font, caps, underline } = {}) {
    const pr = [
      font ? `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>` : '',
      bold ? '<w:b/>' : '', italic ? '<w:i/>' : '', caps ? '<w:caps/>' : '',
      color ? `<w:color w:val="${color}"/>` : '', underline ? '<w:u w:val="single"/>' : '',
      size ? `<w:sz w:val="${this.z(size)}"/><w:szCs w:val="${this.z(size)}"/>` : '',
    ].join('');
    const parts = String(text ?? '').split('\t');
    return parts.map((t, i) => `${i ? `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:tab/></w:r>` : ''}<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`).join('');
  }

  z(n) { return Math.round(n * this.k); }

  hyper(text, url, opts = {}) {
    const id = this.link(url);
    return `<w:hyperlink r:id="${id}" w:history="1">${this.run(text, { ...opts, color: opts.color || this.t.accent })}</w:hyperlink>`;
  }

  p(runs, { style, align, before = 0, after = 80, indent, hanging, tabs, border, keepNext, pageBreakBefore, numId } = {}) {
    const pPr = [
      style ? `<w:pStyle w:val="${style}"/>` : '',
      keepNext ? '<w:keepNext/>' : '',
      pageBreakBefore ? '<w:pageBreakBefore/>' : '',
      border ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="${border}"/></w:pBdr>` : '',
      numId ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>` : '',
      tabs ? `<w:tabs>${tabs.map((t) => `<w:tab w:val="${t.align || 'left'}" w:pos="${t.pos}"/>`).join('')}</w:tabs>` : '',
      `<w:spacing w:before="${this.z(before)}" w:after="${this.z(after)}"/>`,
      indent !== undefined || hanging !== undefined ? `<w:ind w:left="${indent || 0}"${hanging ? ` w:hanging="${hanging}"` : ''}/>` : '',
      align ? `<w:jc w:val="${align}"/>` : '',
    ].join('');
    this.body.push(`<w:p><w:pPr>${pPr}</w:pPr>${runs}</w:p>`);
  }

  // Paragraphe des CV : interligne EXACT et espacements en points (× échelle),
  // pour reproduire le rythme vertical mesuré sur les modèles.
  q(runs, { line, before = 0, after = 0, indent, hanging, numId, border, borderColor, align, keepNext } = {}) {
    const k = this.k;
    const pPr = [
      keepNext ? '<w:keepNext/>' : '',
      border ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="${Math.round(border * k)}" w:color="${borderColor}"/></w:pBdr>` : '',
      numId ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>` : '',
      `<w:spacing w:before="${tw(before * k)}" w:after="${tw(after * k)}"${line ? ` w:line="${tw(line * k)}" w:lineRule="exact"` : ''}/>`,
      indent !== undefined || hanging !== undefined ? `<w:ind w:left="${indent || 0}"${hanging ? ` w:hanging="${hanging}"` : ''}/>` : '',
      align ? `<w:jc w:val="${align}"/>` : '',
    ].join('');
    this.body.push(`<w:p><w:pPr>${pPr}</w:pPr>${runs}</w:p>`);
  }

  // Paragraphes écrits par `fn`, rendus en XML au lieu d'aller dans le corps
  // (contenu d'une cellule de tableau).
  capture(fn) {
    const saved = this.body;
    this.body = [];
    fn();
    const out = this.body.join('') || '<w:p/>';
    this.body = saved;
    return out;
  }

  // Photo en ligne (JPEG du profil), à la taille donnée en points.
  image(buffer, wPt, hPt) {
    this.photo = buffer;
    const cx = Math.round(wPt * EMU);
    const cy = Math.round(hPt * EMU);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Photo"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="photo.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPhoto"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
}

const NO_BORDERS = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => `<w:${b} w:val="nil"/>`).join('')}</w:tblBorders>`;

// Tableau sans bordure : `cols` en twips, `rows` = [{ cells: [{ xml, fill,
// mar: { top, left, right, bottom } }], height }].
function table(doc, cols, rows) {
  const grid = cols.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const mar = (m = {}) => `<w:tcMar>${['top', 'left', 'bottom', 'right'].map((s) => `<w:${s} w:w="${m[s] || 0}" w:type="dxa"/>`).join('')}</w:tcMar>`; // eslint-disable-line security/detect-object-injection -- côtés fixes
  const tr = rows.map((r) => `<w:tr><w:trPr><w:cantSplit/>${r.height ? `<w:trHeight w:val="${r.height}" w:hRule="atLeast"/>` : ''}</w:trPr>${r.cells.map((cell, i) => `<w:tc><w:tcPr><w:tcW w:w="${cols[i]}" w:type="dxa"/>${cell.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.fill}"/>` : ''}${mar(cell.mar)}</w:tcPr>${cell.xml}</w:tc>`).join('')}</w:tr>`).join(''); // eslint-disable-line security/detect-object-injection -- indice de colonne
  doc.body.push(`<w:tbl><w:tblPr><w:tblW w:w="${cols.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${NO_BORDERS}<w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${tr}</w:tbl>`);
}

const PAGE = { w: 11906, h: 16838 }; // A4 ; marges selon l'échelle (1,8 cm à 1)

// Modèle A : une ligne de tableau sur toute la page — bande colorée à gauche
// (photo, coordonnées, langues, intérêts, engagements), colonne principale.
// Couleur, ordre des sections et sections masquées : ceux du style.
function cvA(doc, m) {
  const st = m.style || normalizeStyle(null, 'model_a');
  const ACC = hex(st.accent);
  const lab = m.labels.a;
  const colon = m.labels.colon;
  const w = { color: WHITE };
  const b = { color: ACC };
  const side = doc.capture(() => {
    if (m.photo?.buffer) doc.q(doc.image(m.photo.buffer, 172.9, 230.5), { indent: 180, after: 9.1 });
    const head = (title, size = 14.5, after = 6.1) => doc.q(doc.run(title, { bold: true, size: size * 2, ...w }), { line: size * 1.17, after, keepNext: true });
    const SIDE = {
      contact: () => {
        const lines = [];
        m.address.forEach((a, i) => lines.push([doc.run(a, { size: 19, ...w }), i < m.address.length - 1 ? 0 : 4.9]));
        if (m.email) lines.push([doc.hyper(m.email, `mailto:${m.email}`, { size: 19, underline: true, ...w }), 3.1]);
        if (m.phone) lines.push([doc.run(m.phone, { size: 19, ...w }), 3.1]);
        for (const l of m.links) lines.push([doc.hyper(l.text, l.link, { size: 19, underline: true, ...w }), 3.1]);
        if (m.license) lines.push([doc.run(m.license, { size: 19, ...w }), 3.1]);
        if (!lines.length) return;
        head(lab.contact);
        lines.forEach(([r, after], i) => doc.q(r, { line: 11.7, after: i === lines.length - 1 ? 12.7 : after }));
      },
      languages: () => {
        if (!m.languages.length) return;
        head(lab.languages);
        m.languages.forEach((l, i) => doc.q(`${doc.run(l.level ? `${l.name}${colon}` : l.name, { bold: true, size: 19, ...w })}${l.level ? doc.run(l.level, { size: 19, ...w }) : ''}`, { line: 11.5, after: i === m.languages.length - 1 ? 12 : 5.1 }));
      },
      interests: () => {
        if (!m.interests.length) return;
        head(lab.interests);
        m.interests.forEach((it, i) => doc.q(doc.run(it, { size: 19, ...w }), { line: 11.5, after: i === m.interests.length - 1 ? 12 : 5.1 }));
      },
      engagements: () => {
        if (!m.engagements.length) return;
        head(lab.engagements, 13, 6.4);
        for (const e of m.engagements) {
          doc.q(doc.run(`${e.role}, ${e.org}`, { bold: true, size: 18, ...w }), { line: 11, after: e.description ? 2.1 : 6.1, keepNext: Boolean(e.description) });
          if (e.description) doc.q(doc.run(e.description, { size: 18, ...w }), { line: 11, after: 6.1 });
        }
      },
    };
    for (const key of ordered(st, SECTIONS.A.side)) SIDE[key](); // eslint-disable-line security/detect-object-injection -- clés fixes
  });
  const main = doc.capture(() => {
    if (m.last_name) doc.q(doc.run(upper(m.last_name), { bold: true, size: 70, ...b }), { line: 39.2 });
    if (m.first_name) doc.q(doc.run(m.first_name, { bold: true, size: 56, ...b }), { line: 33, after: 4.8 });
    if (m.headline) doc.q(doc.run(upper(m.headline), { bold: true, size: 24, ...b }), { line: 14, after: 3.5 });
    if (m.subtitle) doc.q(doc.run(m.subtitle, { size: 20, ...b }), { line: 12, after: 3 });
    const section = (title) => doc.q(doc.run(title, { bold: true, size: 28, ...b }), { line: 16.5, before: 6.9, after: 8.4, border: 2, borderColor: ACC, keepNext: true });
    const MAIN = {
      summary: () => { if (m.summary) { section(lab.profile); doc.q(doc.run(m.summary, { size: 18, ...b }), { line: 11.1, after: 7.5 }); } },
      skills: () => {
        if (!m.skills.length) return;
        section(lab.skills);
        m.skills.forEach((s, i) => doc.q(`${doc.run(`${s.title}${colon}`, { bold: true, size: 18, ...b })}${doc.run(s.items.join(', '), { size: 18, ...b })}`, { line: 11.1, after: i === m.skills.length - 1 ? 7.5 : 2.8 }));
      },
      experience: () => {
        if (!m.experience.length) return;
        section(lab.experience);
        m.experience.forEach((e, i) => {
          const lastEntry = i === m.experience.length - 1;
          doc.q(doc.run([e.employer, e.city].filter(Boolean).join(' - '), { bold: true, size: 20, ...b }), { line: 12, after: 1.2, keepNext: true });
          doc.q(doc.run(e.title, { bold: true, size: 19, ...b }), { line: 11.5, after: 0.5, keepNext: true });
          if (e.meta) doc.q(doc.run(e.meta, { italic: true, size: 18, ...b }), { line: 11, after: 3.1, keepNext: e.bullets.length > 0 });
          e.bullets.forEach((x, j) => doc.q(doc.run(x, { size: 18, ...b }), { numId: 3, line: 11.1, after: j === e.bullets.length - 1 ? (lastEntry ? 7.8 : 3.9) : 0 }));
        });
      },
      education: () => {
        if (!m.education.length) return;
        section(lab.education);
        for (const e of m.education) {
          doc.q(doc.run([[e.school, e.city].filter(Boolean).join(', '), e.meta].filter(Boolean).join(' - '), { bold: true, size: 19, ...b }), { line: 11.5, after: 2.1, keepNext: Boolean(e.description) });
          if (e.description) doc.q(doc.run(e.description, { size: 18, ...b }), { line: 11, after: 5.2 });
        }
      },
    };
    for (const key of ordered(st, SECTIONS.A.main)) MAIN[key](); // eslint-disable-line security/detect-object-injection -- clés fixes
  });
  table(doc, [4252, 7198], [{
    height: 16080,
    cells: [{ xml: side, fill: ACC, mar: { top: 396, left: 398, right: 240 } }, { xml: main, mar: { top: 400, left: 454 } }],
  }]);
  // Word exige un paragraphe après un tableau : 1 pt, sans espacement.
  doc.q('', { line: 1 });
}

// Modèle B : en-tête photo + identité, sections pleine largeur titrées en
// capitales et filet, une ligne de tableau par entrée (date | contenu). La
// couleur du style teinte le nom, les titres et les filets.
function cvB(doc, m) {
  const st = m.style || normalizeStyle(null, 'model_b');
  const ACC = hex(st.accent);
  const lab = m.labels.b;
  const colon = m.labels.colon;
  const d = { color: DARK };
  const CW = PAGE.w - 2 * 850;
  const identity = () => {
    doc.q(doc.run(upper(`${m.last_name} ${m.first_name}`), { bold: true, size: 44, color: ACC }), { line: 25, after: 3.8 });
    if (m.headline) doc.q(doc.run(m.headline, { bold: true, size: 26, ...d }), { line: 15, after: 5.4 });
    const info = [];
    if (m.personal) info.push(doc.run(m.personal, { size: 18, ...d }));
    if (m.address.length) info.push(doc.run(m.address.join(', '), { size: 18, ...d }));
    if (m.phone) info.push(doc.run(m.phone, { size: 18, ...d }));
    if (m.email) info.push(doc.hyper(m.email, `mailto:${m.email}`, { size: 18, underline: true, ...d }));
    if (m.links.length) info.push(m.links.map((l) => doc.hyper(l.text, l.link, { size: 18, underline: true, ...d })).join(doc.run('  ·  ', { size: 18, ...d })));
    info.forEach((r) => doc.q(r, { line: 11, after: 2.1 }));
  };
  if (m.photo?.buffer) {
    const photo = doc.capture(() => doc.q(doc.image(m.photo.buffer, 82.3, 109.7), { indent: 180 }));
    const text = doc.capture(identity);
    table(doc, [1926, CW - 1926], [{ cells: [{ xml: photo }, { xml: text }] }]);
  } else identity();
  // Écart avant un titre : celui du modèle selon ce qui précède, moins
  // l'interligne de ce qui précède.
  const BEFORE = { summary: 7.3, experience: 12, education: 15.9, langSkills: 12 };
  let prev = null;
  const section = (key, title, after = 9.7) => {
    doc.q(doc.run(upper(title), { bold: true, size: 22, color: ACC }), { line: 13, before: prev ? BEFORE[prev] : 9, after, border: 2, borderColor: ACC, keepNext: true }); // eslint-disable-line security/detect-object-injection -- clés fixes
    prev = key;
  };
  const DATE = 1926;
  const dated = (rows) => table(doc, [DATE, CW - DATE], rows.map(([meta, xml]) => ({
    cells: [{ xml: doc.capture(() => doc.q(doc.run(meta, { italic: true, size: 18, ...d }), { line: 11 })) }, { xml }],
  })));
  const MAIN = {
    summary: () => { if (m.summary) { section('summary', lab.profile); doc.q(doc.run(m.summary, { size: 19, ...d }), { line: 11.6 }); } },
    experience: () => {
      if (!m.experience.length) return;
      section('experience', lab.experience, 13);
      dated(m.experience.map((e, i) => [e.meta, doc.capture(() => {
        const last = i === m.experience.length - 1 ? 0 : 11.6;
        doc.q(doc.run([e.employer, e.title].filter(Boolean).join(' - '), { bold: true, size: 20, ...d }), { line: 12, after: 1.3 });
        if (e.location) doc.q(doc.run(e.location, { italic: true, size: 18, ...d }), { line: 11, after: e.bullets.length ? 3.1 : last });
        e.bullets.forEach((x, j) => doc.q(doc.run(x, { size: 19, ...d }), { numId: 3, line: 11.6, after: j === e.bullets.length - 1 ? last : 0 }));
      })]));
    },
    education: () => {
      if (!m.education.length) return;
      section('education', lab.education, 11.6);
      dated(m.education.map((e, i) => [e.meta, doc.capture(() => {
        const last = i === m.education.length - 1 ? 0 : 10.6;
        doc.q(doc.run([e.school, e.city].filter(Boolean).join(', '), { bold: true, size: 20, ...d }), { line: 12, after: e.description ? 2.2 : last });
        if (e.description) doc.q(doc.run(e.description, { size: 19, ...d }), { line: 11.4, after: last });
      })]));
    },
    langSkills: () => {
      if (!(m.languageSentence || m.skills.length || m.interests.length)) return;
      section('langSkills', lab.langSkills, 9.6);
      if (m.languageSentence) doc.q(doc.run(m.languageSentence, { size: 18, ...d }), { line: 11, after: 3.9 });
      const lab2 = (title, rest) => doc.q(`${doc.run(`${title}${colon}`, { bold: true, size: 18, ...d })}${doc.run(rest, { size: 18, ...d })}`, { line: 11, after: 2.8 });
      for (const s of m.skills) lab2(s.title, s.items.join(', '));
      if (m.interests.length) lab2(lab.interests, m.interests.join(', '));
    },
  };
  for (const key of ordered(st, SECTIONS.B.main)) MAIN[key](); // eslint-disable-line security/detect-object-injection -- clés fixes
}

function letter(doc, m) {
  const t = doc.t;
  doc.p(doc.run(m.name, { bold: true, size: 28, color: t.accent }), { after: 20 });
  for (const c of m.contact) doc.p(c.link ? doc.hyper(c.text, c.link, { size: 19 }) : doc.run(c.text, { size: 19, color: t.muted }), { after: 0 });
  doc.p('', { after: 200 });
  for (const r of m.recipient) doc.p(doc.run(r, { bold: r === m.recipient[0] }), { indent: 5200, after: 0 });
  doc.p('', { after: 120 });
  doc.p(doc.run(m.dateLine), { align: 'right', after: 240 });
  doc.p(`${doc.run(`${m.subjectLabel}${m.colon || ' : '}`, { bold: true })}${doc.run(m.subject, { bold: true })}`, { after: 240 });
  doc.p(doc.run(m.salutation), { after: 160 });
  for (const para of m.paragraphs) doc.p(doc.run(para), { align: 'both', after: 160 });
  doc.p(doc.run(m.closing), { after: 360 });
  doc.p(doc.run(m.signature, { bold: true }), { align: 'right', after: 0 });
}

function stylesXml(t, k) {
  const size = Math.round(t.size * k);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${t.body}" w:hAnsi="${t.body}" w:cs="${t.body}" w:eastAsia="${t.body}"/><w:color w:val="1D1D1F"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="${t.accent}"/><w:u w:val="none"/></w:rPr></w:style>
</w:styles>`;
}

function numberingXml(t) {
  const abs = (id, glyph, left) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${glyph}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="260"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:color w:val="${t.accent}"/></w:rPr></w:lvl></w:abstractNum>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abs(0, '•', 360)}${abs(1, '–', 2760)}<w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="182" w:hanging="160"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:color w:val="${DARK}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num></w:numbering>`;
}

export function renderDocx(model, { title, gabarit, date = new Date(), scale = 1 }) {
  const theme = model.kind === 'letter' ? THEMES.L : THEMES[gabarit] || THEMES.A;
  const doc = new Doc(theme, scale);
  const margin = marginAt(scale) * 20;
  // Marges de page : celles des modèles (A : bande collée au bord gauche).
  const pgMar = model.kind === 'letter' ? { top: margin, right: margin, bottom: margin, left: margin }
    : gabarit === 'B' ? { top: 624, right: 850, bottom: 850, left: 850 } : { top: 284, right: 456, bottom: 400, left: 0 };
  const m = model.kind === 'cv' && model.photo ? { ...model, photo: { ...model.photo, buffer: readPhoto(model.photo.id) } } : model;
  if (m.kind === 'letter') letter(doc, m);
  else if (gabarit === 'B') cvB(doc, m);
  else cvA(doc, m);
  const lang = model.lang === 'en' ? 'en-GB' : 'fr-FR';
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
<w:body>${doc.body.join('')}<w:sectPr><w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}"/><w:pgMar w:top="${pgMar.top}" w:right="${pgMar.right}" w:bottom="${pgMar.bottom}" w:left="${pgMar.left}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`.replace('<w:lang w:val="fr-FR"/>', `<w:lang w:val="${lang}"/>`);
  const iso = date.toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${doc.photo ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ''}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml(theme, scale).replace('<w:lang w:val="fr-FR"/>', `<w:lang w:val="${lang}"/>`) },
    { name: 'word/numbering.xml', data: numberingXml(theme) },
    { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${doc.photo ? '<Relationship Id="rIdPhoto" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo.jpg"/>' : ''}${doc.rels.map((r) => `<Relationship Id="${r.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(r.url)}" TargetMode="External"/>`).join('')}</Relationships>` },
    ...(doc.photo ? [{ name: 'word/media/photo.jpg', data: doc.photo, store: true }] : []),
    { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>${esc(model.name)}</dc:creator><dc:language>${lang}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>` },
    { name: 'docProps/app.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>titisite</Application></Properties>` },
  ];
  return zipBuffers(files, { date });
}

// Texte d'un .docx (paragraphes, tabulations) — pour vérifier un fichier
// produit ou reçu sans dépendre d'un outil externe.
export function docxText(documentXml) {
  return String(documentXml)
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}
