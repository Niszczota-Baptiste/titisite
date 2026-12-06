import crypto from 'node:crypto';

// Erreur métier → réponse contrôlée (code + champ), jamais de détail interne.
export class VieError extends Error {
  constructor(code, status = 422, extra = {}) {
    super(code);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export const nowSec = () => Math.floor(Date.now() / 1000);
export const uuid = () => crypto.randomUUID();
export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export function parseJson(text, fallback) {
  try { return JSON.parse(text); } catch { return fallback; }
}

// Texte non fiable venu d'une annonce ou de l'automatisation : chaîne bornée,
// caractères de contrôle retirés (sauf retour à la ligne), espaces normalisés.
export function cleanStr(v, max = 500, { multiline = false } = {}) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  let s = String(v);
  s = s.replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ');
  s = multiline ? s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : s.replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.length > max ? s.slice(0, max) : s;
}

export function cleanList(v, maxItems = 30, maxLen = 400) {
  if (!Array.isArray(v)) return [];
  return v.map((x) => cleanStr(x, maxLen)).filter(Boolean).slice(0, maxItems);
}

export function cleanDate(v) {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (Number.isNaN(d.getTime()) || d.getUTCMonth() !== +m[2] - 1) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function cleanInt(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const i = Math.round(n);
  return i < min || i > max ? null : i;
}

// ASCII pour un nom de fichier : accents retirés, reste remplacé par « - »,
// longueur bornée. Jamais `\w` seul : on dé-accentue d'abord.
export function asciiSlug(v, max = 32) {
  const s = String(v || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[œŒ]/g, 'oe').replace(/[æÆ]/g, 'ae').replace(/ß/g, 'ss')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (s.slice(0, max).replace(/-+$/g, '')) || 'NC';
}

// Ensemble WinAnsi (Windows-1252) : ce que les polices standard du PDF savent
// dessiner. Un caractère hors de cet ensemble est refusé à la validation au
// lieu de sortir en carré vide dans le PDF.
const CP1252_EXTRA = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']);
export function unsupportedChars(text) {
  const bad = new Set();
  for (const ch of String(text || '')) {
    const c = ch.codePointAt(0);
    if (c === 10 || c === 9) continue;
    if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255) || CP1252_EXTRA.has(ch)) continue;
    // Espaces fines et insécables étroites : remplacées au rendu.
    if (c === 0x202F || c === 0x2009 || c === 0x2011) continue;
    bad.add(ch);
  }
  return [...bad];
}
