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
const M = 51; // 1,8 cm
const INK = '#1D1D1F';
const clean = (s) => String(s ?? '').replace(/[  ]/g, ' ').replace(/‑/g, '-');

function ensureSpace(doc, needed) {
  if (doc.y + needed > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

// Coordonnées sur une ligne (repliée par segment si besoin), positions
// calculées à la main : les liens restent cliquables, sans coupure au milieu.
function contactLine(doc, t, contact, x, width, sep, size = 8.5) {
  doc.font(t.body).fontSize(size);
  const sepW = doc.widthOfString(sep);
  const lineH = doc.currentLineHeight(true);
  let cx = x;
  let y = doc.y;
  contact.forEach((c, i) => {
    const txt = clean(c.text);
    const w = doc.widthOfString(txt);
    if (i && cx + sepW + w > x + width) { cx = x; y += lineH; }
    else if (i) { doc.fillColor(t.muted).text(sep, cx, y, { lineBreak: false }); cx += sepW; }
    doc.fillColor(c.link ? t.accent : t.muted).text(txt, cx, y, { lineBreak: false });
    if (c.link) doc.link(cx, y, w, lineH, c.link);
    cx += w;
  });
  doc.x = x;
  doc.y = y + lineH;
}

function bullets(doc, t, items, x, width, glyph = '•') {
  doc.font(t.body).fontSize(t.size).fillColor(INK);
  for (const b of items) {
    const h = doc.heightOfString(clean(b), { width: width - 12 });
    ensureSpace(doc, Math.min(h, 40));
    const y = doc.y;
    doc.fillColor(t.accent).text(glyph, x, y, { width: 10 });
    doc.fillColor(INK).text(clean(b), x + 12, y, { width: width - 12, lineGap: 1 });
    doc.moveDown(0.15);
  }
}

function entryHead(doc, t, e, x, width) {
  ensureSpace(doc, 46);
  const y = doc.y;
  doc.font(t.body).fontSize(8.5);
  const metaW = e.meta ? doc.widthOfString(clean(e.meta)) + 4 : 0;
  doc.font(t.bold).fontSize(t.size + 0.5).fillColor(INK).text(clean(e.heading), x, y, { width: width - metaW - 8 });
  const yAfter = doc.y;
  if (e.meta) doc.font(t.body).fontSize(8.5).fillColor(t.muted).text(clean(e.meta), x, y + 1, { width, align: 'right' });
  doc.y = Math.max(yAfter, doc.y);
  if (e.sub) doc.font(t.italic).fontSize(9.5).fillColor(t.muted).text(clean(e.sub), x, doc.y, { width });
  doc.moveDown(0.2);
}

function cvA(doc, t, m) {
  const W = doc.page.width - 2 * M;
  doc.font(t.bold).fontSize(22).fillColor(t.accent).text(clean(m.name), M, M, { width: W });
  if (m.headline) doc.font(t.body).fontSize(12).fillColor(t.muted).text(clean(m.headline), { width: W });
  doc.moveDown(0.3);
  contactLine(doc, t, m.contact, M, W, '  ·  ');
  doc.moveDown(0.8);
  const section = (title) => {
    ensureSpace(doc, 60);
    doc.moveDown(0.4);
    doc.font(t.bold).fontSize(10.5).fillColor(t.accent).text(clean(title).toUpperCase(), M, doc.y, { width: W, characterSpacing: 0.6 });
    const y = doc.y + 1;
    doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.7).strokeColor(t.accent).stroke();
    doc.y = y + 5;
  };
  const entries = (list) => { for (const e of list) { entryHead(doc, t, e, M, W); bullets(doc, t, e.bullets, M + 4, W - 4); doc.moveDown(0.3); } };
  if (m.summary) { section(m.labels.profile); doc.font(t.body).fontSize(t.size).fillColor(INK).text(clean(m.summary), M, doc.y, { width: W, lineGap: 1.5 }); }
  if (m.experience.length) { section(m.labels.experience); entries(m.experience); }
  if (m.education.length) { section(m.labels.education); entries(m.education); }
  if (m.skills.length) {
    section(m.labels.skills);
    for (const s of m.skills) {
      doc.font(t.bold).fontSize(t.size).fillColor(INK).text(`${clean(s.title)} : `, M, doc.y, { width: W, continued: true });
      doc.font(t.body).text(clean(s.items.join(', ')));
      doc.moveDown(0.15);
    }
  }
  if (m.languages.length) { section(m.labels.languages); bullets(doc, t, m.languages.map((l) => l.text), M + 4, W - 4); }
  if (m.interests.length) { section(m.labels.interests); doc.font(t.body).fontSize(t.size).fillColor(INK).text(clean(m.interests.join(' · ')), M, doc.y, { width: W }); }
}

function cvB(doc, t, m) {
  const W = doc.page.width - 2 * M;
  const SIDE = 125;
  const X = M + SIDE;
  const CW = W - SIDE;
  const lab = m.labels.short;
  doc.font(t.head).fontSize(21).fillColor(t.accent).text(clean(m.name), M, M, { width: W });
  if (m.headline) doc.font(t.headItalic).fontSize(12).fillColor(INK).text(clean(m.headline), { width: W });
  doc.moveDown(0.3);
  contactLine(doc, t, m.contact, M, W, '   |   ');
  const y0 = doc.y + 4;
  doc.moveTo(M, y0).lineTo(M + W, y0).lineWidth(0.8).strokeColor(t.accent).stroke();
  doc.y = y0 + 10;
  const label = (title) => {
    ensureSpace(doc, 50);
    doc.moveDown(0.5);
    const y = doc.y;
    doc.font(t.head).fontSize(10).fillColor(t.accent).text(clean(title), M, y, { width: SIDE - 12 });
    doc.y = y;
  };
  const entries = (title, list) => {
    if (!list.length) return;
    label(title);
    list.forEach((e, i) => { if (i) doc.moveDown(0.3); entryHead(doc, t, e, X, CW); bullets(doc, t, e.bullets, X + 2, CW - 2, '–'); });
  };
  if (m.summary) { label(lab.profile); doc.font(t.body).fontSize(t.size).fillColor(INK).text(clean(m.summary), X, doc.y, { width: CW, lineGap: 1.5 }); }
  entries(lab.experience, m.experience);
  entries(lab.education, m.education);
  if (m.skills.length) {
    label(lab.skills);
    for (const s of m.skills) {
      doc.font(t.bold).fontSize(t.size).fillColor(INK).text(`${clean(s.title)} : `, X, doc.y, { width: CW, continued: true });
      doc.font(t.body).text(clean(s.items.join(', ')));
      doc.moveDown(0.15);
    }
  }
  if (m.languages.length) {
    label(lab.languages);
    for (const l of m.languages) { doc.font(t.body).fontSize(t.size).fillColor(INK).text(clean(l.text), X, doc.y, { width: CW }); doc.moveDown(0.1); }
  }
  if (m.interests.length) { label(lab.interests); doc.font(t.body).fontSize(t.size).fillColor(INK).text(clean(m.interests.join(' · ')), X, doc.y, { width: CW }); }
}

function letter(doc, t, m) {
  const W = doc.page.width - 2 * M;
  doc.font(t.bold).fontSize(14).fillColor(t.accent).text(clean(m.name), M, M, { width: W });
  for (const c of m.contact) doc.font(t.body).fontSize(9.5).fillColor(c.link ? t.accent : t.muted).text(clean(c.text), M, doc.y, { width: W, link: c.link || null, underline: false });
  doc.moveDown(1.2);
  const RX = M + W * 0.55;
  m.recipient.forEach((r, i) => doc.font(i ? t.body : t.bold).fontSize(t.size).fillColor(INK).text(clean(r), RX, doc.y, { width: W * 0.45 }));
  doc.moveDown(1);
  doc.font(t.body).fontSize(t.size).fillColor(INK).text(clean(m.dateLine), M, doc.y, { width: W, align: 'right' });
  doc.moveDown(1.2);
  doc.font(t.bold).text(`${clean(m.subjectLabel)} : ${clean(m.subject)}`, M, doc.y, { width: W });
  doc.moveDown(1);
  doc.font(t.body).text(clean(m.salutation), M, doc.y, { width: W });
  doc.moveDown(0.7);
  for (const p of m.paragraphs) { doc.text(clean(p), M, doc.y, { width: W, align: 'justify', lineGap: 2 }); doc.moveDown(0.7); }
  doc.text(clean(m.closing), M, doc.y, { width: W, lineGap: 2 });
  doc.moveDown(2);
  doc.font(t.bold).text(clean(m.signature), M, doc.y, { width: W, align: 'right' });
}

export function renderPdf(model, { title, gabarit, date = new Date() }) {
  const t = THEMES[gabarit] || THEMES.A;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4', margins: { top: M, bottom: M, left: M, right: M },
      info: { Title: title, Author: model.name, Creator: 'titisite', CreationDate: date, ModDate: date },
      lang: model.lang === 'en' ? 'en-GB' : 'fr-FR', displayTitle: true, bufferPages: false, autoFirstPage: true,
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      if (model.kind === 'letter') letter(doc, t, model);
      else if (gabarit === 'B') cvB(doc, t, model);
      else cvA(doc, t, model);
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
