import zlib from 'node:zlib';
import PDFDocument from 'pdfkit';

// Rendu PDF des CV (gabarits A et B) et des lettres — texte réel (sélectionnable
// et extractible), liens cliquables, A4, sauts de page gérés. Polices standard
// du PDF (Helvetica / Times) en codage WinAnsi : accents français, « », €, œ,
// apostrophe typographique. Les caractères hors de cet ensemble sont refusés
// en amont (validation de la génération) au lieu de sortir en carrés vides.

const THEMES = {
  A: { body: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', head: 'Helvetica-Bold', accent: '#1F3A68', muted: '#5A6270', size: 10 },
  B: { body: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', head: 'Times-Bold', headItalic: 'Times-Italic', accent: '#0F6E6E', muted: '#5F6B6B', size: 10 },
  L: { body: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique', head: 'Helvetica-Bold', accent: '#1F3A68', muted: '#5A6270', size: 10.5 },
};
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const INK = '#1D1D1F';
// Resserrement progressif pour tenir sur une page : corps 10 → 8,5 pt,
// marges 1,8 → 1,5 cm. En dessous, le texte devient pénible à lire : on
// refuse plutôt que de rapetisser encore.
export const SCALES = [1, 0.96, 0.92, 0.88, 0.85];
export const marginAt = (k) => Math.max(42, Math.round(51 * k));
const clean = (s) => String(s ?? '').replace(/[  ]/g, ' ').replace(/‑/g, '-');

// Contexte de mise en page : document, thème, échelle, et relevé facultatif
// de ce qui est dessiné (pour l'aperçu à l'écran, identique au PDF).
function context(doc, t, k, rec) {
  const M = marginAt(k);
  const z = (n) => n * k;
  const rule = (x1, x2, y, color, w) => {
    doc.moveTo(x1, y).lineTo(x2, y).lineWidth(w).strokeColor(color).stroke();
    if (rec) rec.rules.push({ p: rec.page(), x1, x2, y, c: color, w });
  };
  return { doc, t, k, z, M, W: PAGE_W - 2 * M, rule };
}

function ensureSpace(c, needed) {
  const { doc } = c;
  if (doc.y + needed > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

// Segments sur une ligne, repliés ENTRE les segments seulement (positions
// calculées à la main) : un lien reste cliquable, « Korean — Beginner » ne se
// coupe pas en deux.
function inline(c, segs, x, width, sep, { size = 8.5, color, sepColor } = {}) {
  const { doc, t, z } = c;
  doc.font(t.body).fontSize(z(size));
  const sepW = doc.widthOfString(sep);
  const lineH = doc.currentLineHeight(true);
  let cx = x;
  let y = doc.y;
  segs.forEach((sg, i) => {
    const txt = clean(sg.text);
    const w = doc.widthOfString(txt);
    if (i && cx + sepW + w > x + width) { cx = x; y += lineH; }
    else if (i) { doc.fillColor(sepColor || t.muted).text(sep, cx, y, { lineBreak: false }); cx += sepW; }
    doc.fillColor(sg.link ? t.accent : color || t.muted).text(txt, cx, y, { lineBreak: false });
    if (sg.link) doc.link(cx, y, w, lineH, sg.link);
    cx += w;
  });
  doc.x = x;
  doc.y = y + lineH;
}

const contactLine = (c, contact, x, width, sep) => inline(c, contact, x, width, sep);

function bullets(c, items, x, width, glyph = '•') {
  const { doc, t, z } = c;
  doc.font(t.body).fontSize(z(t.size)).fillColor(INK);
  for (const b of items) {
    const h = doc.heightOfString(clean(b), { width: width - z(11) });
    ensureSpace(c, Math.min(h, z(26)));
    const y = doc.y;
    doc.fillColor(t.accent).text(glyph, x, y, { width: z(10) });
    doc.fillColor(INK).text(clean(b), x + z(11), y, { width: width - z(11), lineGap: z(0.8) });
    doc.moveDown(0.1);
  }
}

function entryHead(c, e, x, width) {
  const { doc, t, z } = c;
  ensureSpace(c, z(40));
  const y = doc.y;
  doc.font(t.body).fontSize(z(8.5));
  const metaW = e.meta ? doc.widthOfString(clean(e.meta)) + 4 : 0;
  doc.font(t.bold).fontSize(z(t.size + 0.5)).fillColor(INK).text(clean(e.heading), x, y, { width: width - metaW - 8 });
  const yAfter = doc.y;
  if (e.meta) doc.font(t.body).fontSize(z(8.5)).fillColor(t.muted).text(clean(e.meta), x, y + z(1), { width, align: 'right' });
  doc.y = Math.max(yAfter, doc.y);
  if (e.sub) doc.font(t.italic).fontSize(z(9.3)).fillColor(t.muted).text(clean(e.sub), x, doc.y, { width });
  doc.moveDown(0.12);
}

function skillLines(c, m, x, width) {
  const { doc, t, z } = c;
  for (const s of m.skills) {
    doc.font(t.bold).fontSize(z(t.size)).fillColor(INK).text(`${clean(s.title)}${m.labels.colon}`, x, doc.y, { width, continued: true });
    doc.font(t.body).text(clean(s.items.join(', ')), { lineGap: z(0.8) });
    doc.moveDown(0.1);
  }
}

function cvA(c, m) {
  const { doc, t, z, M, W } = c;
  doc.font(t.bold).fontSize(z(22)).fillColor(t.accent).text(clean(m.name), M, M, { width: W });
  if (m.headline) doc.font(t.body).fontSize(z(12)).fillColor(t.muted).text(clean(m.headline), { width: W });
  doc.moveDown(0.25);
  contactLine(c, m.contact, M, W, '  ·  ');
  doc.moveDown(0.35);
  const section = (title) => {
    ensureSpace(c, z(52));
    doc.moveDown(0.45);
    doc.font(t.bold).fontSize(z(10.5)).fillColor(t.accent).text(clean(title).toUpperCase(), M, doc.y, { width: W, characterSpacing: z(0.6) });
    const y = doc.y + z(1);
    c.rule(M, M + W, y, t.accent, 0.7);
    doc.y = y + z(4);
  };
  const entries = (list) => list.forEach((e, i) => { if (i) doc.moveDown(0.3); entryHead(c, e, M, W); bullets(c, e.bullets, M + z(3), W - z(3)); });
  if (m.summary) { section(m.labels.profile); doc.font(t.body).fontSize(z(t.size)).fillColor(INK).text(clean(m.summary), M, doc.y, { width: W, lineGap: z(1.2) }); }
  if (m.experience.length) { section(m.labels.experience); entries(m.experience); }
  if (m.education.length) { section(m.labels.education); entries(m.education); }
  if (m.skills.length) { section(m.labels.skills); skillLines(c, m, M, W); }
  if (m.languages.length) { section(m.labels.languages); inline(c, m.languages, M, W, '   ·   ', { size: t.size, color: INK, sepColor: t.accent }); }
  if (m.interests.length) { section(m.labels.interests); doc.font(t.body).fontSize(z(t.size)).fillColor(INK).text(clean(m.interests.join(' · ')), M, doc.y, { width: W }); }
}

function cvB(c, m) {
  const { doc, t, z, M, W } = c;
  const SIDE = z(118);
  const X = M + SIDE;
  const CW = W - SIDE;
  const lab = m.labels.short;
  doc.font(t.head).fontSize(z(21)).fillColor(t.accent).text(clean(m.name), M, M, { width: W });
  if (m.headline) doc.font(t.headItalic).fontSize(z(12)).fillColor(INK).text(clean(m.headline), { width: W });
  doc.moveDown(0.25);
  contactLine(c, m.contact, M, W, '   |   ');
  const y0 = doc.y + z(3);
  c.rule(M, M + W, y0, t.accent, 0.8);
  doc.y = y0 + z(6);
  const label = (title) => {
    ensureSpace(c, z(44));
    doc.moveDown(0.5);
    const y = doc.y;
    doc.font(t.head).fontSize(z(10)).fillColor(t.accent).text(clean(title), M, y, { width: SIDE - z(10) });
    doc.y = y;
  };
  const entries = (title, list) => {
    if (!list.length) return;
    label(title);
    list.forEach((e, i) => { if (i) doc.moveDown(0.3); entryHead(c, e, X, CW); bullets(c, e.bullets, X + z(1), CW - z(1), '–'); });
  };
  if (m.summary) { label(lab.profile); doc.font(t.body).fontSize(z(t.size)).fillColor(INK).text(clean(m.summary), X, doc.y, { width: CW, lineGap: z(1.2) }); }
  entries(lab.experience, m.experience);
  entries(lab.education, m.education);
  if (m.skills.length) { label(lab.skills); skillLines(c, m, X, CW); }
  if (m.languages.length) {
    label(lab.languages);
    for (const l of m.languages) {
      doc.font(t.bold).fontSize(z(t.size)).fillColor(INK).text(clean(l.name), X, doc.y, { width: CW, continued: Boolean(l.level) });
      if (l.level) doc.font(t.body).fillColor(INK).text(` — ${clean(l.level)}`);
      doc.moveDown(0.05);
    }
  }
  if (m.interests.length) { label(lab.interests); doc.font(t.body).fontSize(z(t.size)).fillColor(INK).text(clean(m.interests.join(' · ')), X, doc.y, { width: CW }); }
}

function letter(c, m) {
  const { doc, t, z, M, W } = c;
  doc.font(t.bold).fontSize(z(14)).fillColor(t.accent).text(clean(m.name), M, M, { width: W });
  for (const ct of m.contact) doc.font(t.body).fontSize(z(9.5)).fillColor(ct.link ? t.accent : t.muted).text(clean(ct.text), M, doc.y, { width: W, link: ct.link || null, underline: false });
  doc.moveDown(1.2);
  const RX = M + W * 0.55;
  m.recipient.forEach((r, i) => doc.font(i ? t.body : t.bold).fontSize(z(t.size)).fillColor(INK).text(clean(r), RX, doc.y, { width: W * 0.45 }));
  doc.moveDown(1);
  doc.font(t.body).fontSize(z(t.size)).fillColor(INK).text(clean(m.dateLine), M, doc.y, { width: W, align: 'right' });
  doc.moveDown(1.2);
  doc.font(t.bold).text(`${clean(m.subjectLabel)}${m.colon || ' : '}${clean(m.subject)}`, M, doc.y, { width: W });
  doc.moveDown(1);
  doc.font(t.body).text(clean(m.salutation), M, doc.y, { width: W });
  doc.moveDown(0.7);
  for (const p of m.paragraphs) { doc.text(clean(p), M, doc.y, { width: W, align: 'justify', lineGap: z(2) }); doc.moveDown(0.7); }
  doc.text(clean(m.closing), M, doc.y, { width: W, lineGap: z(2) });
  doc.moveDown(2);
  doc.font(t.bold).text(clean(m.signature), M, doc.y, { width: W, align: 'right' });
}

// Relevé de ce que pdfkit dessine réellement (fragments de ligne déjà coupés
// et alignés) : l'aperçu à l'écran rejoue ces positions, il ne recalcule rien.
function instrument(doc) {
  let page = 0;
  let color = INK;
  const rec = { items: [], rules: [], page: () => page };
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
        f: font.name, s: size, c: color, j: align === 'justify' ? options.lineWidth : 0, ls: options.characterSpacing || 0,
      });
    }
    return frag(text, x, y, options);
  };
  return rec;
}

function newDoc(model, k, { title, date } = {}) {
  const M = marginAt(k);
  return new PDFDocument({
    size: 'A4', margins: { top: M, bottom: M, left: M, right: M },
    info: { Title: title || '', Author: model.name, Creator: 'titisite', CreationDate: date || new Date(0), ModDate: date || new Date(0) },
    lang: model.lang === 'en' ? 'en-GB' : 'fr-FR', displayTitle: true, bufferPages: false, autoFirstPage: true,
  });
}

function draw(doc, model, gabarit, k, rec) {
  const t = THEMES[gabarit] || THEMES.A;
  const c = context(doc, t, k, rec);
  if (model.kind === 'letter') letter(c, model);
  else if (gabarit === 'B') cvB(c, model);
  else cvA(c, model);
  return c;
}

// Mise en page à blanc (aucun octet produit) : nombre de pages, hauteur
// atteinte, et relevé pour l'aperçu.
function dryRun(model, gabarit, k) {
  const doc = newDoc(model, k);
  const rec = instrument(doc);
  const c = draw(doc, model, gabarit, k, rec);
  const pages = rec.page() + 1;
  const usable = PAGE_H - 2 * c.M;
  const overflow = pages > 1 ? (pages - 2) * usable + (doc.y - c.M) : 0;
  const lineH = c.z((THEMES[gabarit] || THEMES.A).size) * 1.25;
  return { pages, rec, overflowLines: Math.ceil(overflow / lineH) };
}

// Ajustement sur une page : plus grande échelle qui tient. Sinon, ce qui
// dépasse à la plus petite, en lignes — c'est ce qu'il faut couper.
export function fitPage(model, gabarit) {
  let last = null;
  for (const k of SCALES) {
    last = { k, ...dryRun(model, gabarit, k) };
    if (last.pages <= 1) return { fits: true, scale: k, pages: 1, overflow_lines: 0, rec: last.rec };
  }
  return { fits: false, scale: last.k, pages: last.pages, overflow_lines: last.overflowLines, rec: last.rec };
}

// Aperçu : relevé de la mise en page RETENUE, page par page.
export function layoutPreview(model, gabarit) {
  const f = fitPage(model, gabarit);
  const pages = Array.from({ length: f.pages }, (_, p) => ({
    items: f.rec.items.filter((i) => i.p === p).map(({ p: _p, ...i }) => i),
    rules: f.rec.rules.filter((r) => r.p === p).map(({ p: _p, ...r }) => r),
  }));
  return { size: { w: PAGE_W, h: PAGE_H }, fit: { fits: f.fits, scale: f.scale, pages: f.pages, overflow_lines: f.overflow_lines }, pages };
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
