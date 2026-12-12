import { marginAt } from './pdf.js';
import { zipBuffers } from './zip.js';

// Rendu Word (.docx) des CV (gabarits A et B) et des lettres.
//
// Construit à la main (WordprocessingML strict et sobre) pour rester lisible
// dans Word ET dans Apple Pages : polices courantes (Arial, Georgia), styles
// de paragraphe, vraies listes à puces, liens hypertexte, sauts de page
// naturels. Aucune zone de texte, aucun objet flottant, aucune ligne de
// tableau géante — Pages ne sait pas couper une ligne de tableau entre deux
// pages : le gabarit B obtient ses deux colonnes par des titres en marge
// (retrait suspendu), qui s'écoulent normalement d'une page à l'autre.
//
// `scale` est l'échelle retenue par l'ajustement PDF sur une page (pdf.js) :
// tailles, espacements et marges suivent, pour que le Word tienne aussi sur
// une page — à la police près, Word mettant en page lui-même.

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/[  ]/g, ' ').replace(/‑/g, '-');

const THEMES = {
  A: { body: 'Arial', head: 'Arial', accent: '1F3A68', muted: '5A6270', size: 20 },
  B: { body: 'Arial', head: 'Georgia', accent: '0F6E6E', muted: '5F6B6B', size: 20 },
  L: { body: 'Arial', head: 'Arial', accent: '1F3A68', muted: '5A6270', size: 22 },
};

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

  run(text, { bold, italic, size, color, font, caps } = {}) {
    const pr = [
      font ? `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>` : '',
      bold ? '<w:b/>' : '', italic ? '<w:i/>' : '', caps ? '<w:caps/>' : '',
      color ? `<w:color w:val="${color}"/>` : '',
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
}

const PAGE = { w: 11906, h: 16838 }; // A4 ; marges selon l'échelle (1,8 cm à 1)
const contentW = (k) => PAGE.w - 2 * marginAt(k) * 20;

function contactRuns(doc, contact, sep = '  ·  ', opts = {}) {
  return contact.map((c, i) => `${i ? doc.run(sep, { color: doc.t.muted, ...opts }) : ''}${c.link ? doc.hyper(c.text, c.link, opts) : doc.run(c.text, { color: doc.t.muted, ...opts })}`).join('');
}

function cvA(doc, m) {
  const t = doc.t;
  doc.p(doc.run(m.name, { bold: true, size: 44, color: t.accent }), { after: 40 });
  if (m.headline) doc.p(doc.run(m.headline, { size: 24, color: t.muted }), { after: 60 });
  doc.p(contactRuns(doc, m.contact, '  ·  ', { size: 18 }), { after: 200 });
  const section = (title) => doc.p(doc.run(title, { bold: true, caps: true, size: 21, color: t.accent }), { before: 200, after: 100, border: t.accent, keepNext: true });
  const entries = (list) => {
    for (const e of list) {
      doc.p(`${doc.run(e.heading, { bold: true })}${e.meta ? doc.run(`\t${e.meta}`, { color: t.muted, size: 18 }) : ''}`,
        { before: 80, after: 20, tabs: [{ align: 'right', pos: contentW(doc.k) }], keepNext: true });
      if (e.sub) doc.p(doc.run(e.sub, { italic: true, color: t.muted, size: 19 }), { after: 40, keepNext: e.bullets.length > 0 });
      for (const b of e.bullets) doc.p(doc.run(b), { numId: 1, after: 30 });
    }
  };
  if (m.summary) { section(m.labels.profile); doc.p(doc.run(m.summary), { after: 60 }); }
  if (m.experience.length) { section(m.labels.experience); entries(m.experience); }
  if (m.education.length) { section(m.labels.education); entries(m.education); }
  if (m.skills.length) {
    section(m.labels.skills);
    for (const s of m.skills) doc.p(`${doc.run(`${s.title}${m.labels.colon}`, { bold: true })}${doc.run(s.items.join(', '))}`, { after: 40 });
  }
  if (m.languages.length) { section(m.labels.languages); doc.p(m.languages.map((l) => doc.run(l.text)).join(doc.run('   ·   ', { color: t.accent })), { after: 40 }); }
  if (m.interests.length) { section(m.labels.interests); doc.p(doc.run(m.interests.join(' · ')), { after: 40 }); }
}

// Gabarit B : bandeau de tête, puis titres de section dans la marge gauche
// (retrait suspendu) et contenu à droite — deux colonnes qui s'écoulent.
function cvB(doc, m) {
  const t = doc.t;
  const SIDE = 2500;
  const lab = m.labels.short;
  doc.p(doc.run(m.name, { bold: true, size: 40, font: t.head, color: t.accent }), { after: 20 });
  if (m.headline) doc.p(doc.run(m.headline, { italic: true, size: 23, font: t.head }), { after: 80 });
  doc.p(contactRuns(doc, m.contact, '   |   ', { size: 18 }), { after: 160, border: t.accent });
  const block = (title, firstRuns, rest = [], opts = {}) => {
    doc.p(`${doc.run(title, { bold: true, size: 19, font: t.head, color: t.accent })}${doc.run('\t')}${firstRuns}`,
      { indent: SIDE, hanging: SIDE, tabs: [{ pos: SIDE }], before: 180, after: 60, keepNext: rest.length > 0, ...opts });
    for (const r of rest) r();
  };
  const entryRuns = (e) => `${doc.run(e.heading, { bold: true })}${e.meta ? doc.run(`  —  ${e.meta}`, { color: t.muted, size: 18 }) : ''}`;
  const entryRest = (e, first) => [
    ...(first ? [] : [() => doc.p(entryRuns(e), { indent: SIDE, before: 100, after: 20, keepNext: true })]),
    ...(e.sub ? [() => doc.p(doc.run(e.sub, { italic: true, color: t.muted, size: 19 }), { indent: SIDE, after: 30, keepNext: e.bullets.length > 0 })] : []),
    ...e.bullets.map((b) => () => doc.p(doc.run(b), { numId: 2, after: 20 })),
  ];
  const entries = (title, list) => {
    if (!list.length) return;
    const [first, ...others] = list;
    block(title, entryRuns(first), [...entryRest(first, true), ...others.flatMap((e) => entryRest(e, false))]);
  };
  if (m.summary) block(lab.profile, doc.run(m.summary));
  entries(lab.experience, m.experience);
  entries(lab.education, m.education);
  if (m.skills.length) {
    const [s0, ...ss] = m.skills;
    const line = (s) => `${doc.run(`${s.title}${m.labels.colon}`, { bold: true })}${doc.run(s.items.join(', '))}`;
    block(lab.skills, line(s0), ss.map((s) => () => doc.p(line(s), { indent: SIDE, after: 40 })));
  }
  if (m.languages.length) {
    const [l0, ...ls] = m.languages;
    const lang = (l) => `${doc.run(l.name, { bold: true })}${l.level ? doc.run(` — ${l.level}`) : ''}`;
    block(lab.languages, lang(l0), ls.map((l) => () => doc.p(lang(l), { indent: SIDE, after: 30 })));
  }
  if (m.interests.length) block(lab.interests, doc.run(m.interests.join(' · ')));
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
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abs(0, '•', 360)}${abs(1, '–', 2760)}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
}

export function renderDocx(model, { title, gabarit, date = new Date(), scale = 1 }) {
  const theme = THEMES[gabarit] || THEMES.A;
  const doc = new Doc(theme, scale);
  const margin = marginAt(scale) * 20;
  if (model.kind === 'letter') letter(doc, model);
  else if (gabarit === 'B') cvB(doc, model);
  else cvA(doc, model);
  const lang = model.lang === 'en' ? 'en-GB' : 'fr-FR';
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>${doc.body.join('')}<w:sectPr><w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`.replace('<w:lang w:val="fr-FR"/>', `<w:lang w:val="${lang}"/>`);
  const iso = date.toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml(theme, scale).replace('<w:lang w:val="fr-FR"/>', `<w:lang w:val="${lang}"/>`) },
    { name: 'word/numbering.xml', data: numberingXml(theme) },
    { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${doc.rels.map((r) => `<Relationship Id="${r.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(r.url)}" TargetMode="External"/>`).join('')}</Relationships>` },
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
