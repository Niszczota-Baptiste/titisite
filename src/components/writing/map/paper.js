// Charte « carte de livre » : les cartes de l'espace Écriture sont dessinées
// comme dans un roman — parchemin, encre brune, lavis d'aquarelle. Ce module
// porte la palette (partagée par le peintre 2D, la scène 3D et les
// surcouches DOM) et les styles des étiquettes, sans three.js.

import { hexRgb } from './relief';

// Couleurs sRGB 0..1.
export const PAPER = [0.925, 0.871, 0.757];       // #ecdec1
export const PAPER_DARK = [0.78, 0.67, 0.49];
export const BURNT = [0.42, 0.29, 0.16];
export const INK = [0.23, 0.16, 0.1];             // #3b2919
export const RUBRIC = [0.55, 0.18, 0.12];         // encre rouge des enluminures
export const SEA_WASH = [0.56, 0.66, 0.66];

export const toHex = ([r, g, b]) => `#${[r, g, b].map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join('')}`;
export const css = ([r, g, b], a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;

// Pigment d'aquarelle tiré d'une couleur de biome : désaturé, adouci vers le
// papier — un vert « Minecraft » devient un vert sauge de carte ancienne.
export function pigment(c, { sat = 0.55, soft = 0.22 } = {}) {
  const g = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  const out = [0, 1, 2].map((k) => g + (c[k] - g) * sat);
  return out.map((x, k) => x + (PAPER[k] - x) * soft);
}
export const pigmentHex = (hex, opts) => pigment(hexRgb(hex), opts);

// Lavis de mer : la couleur d'eau du terrain si elle est fixée, passée au
// même filtre, sinon un gris-vert d'encre délavée.
export function seaWash(waterHex) {
  if (!waterHex) return SEA_WASH;
  return pigment(hexRgb(waterHex), { sat: 0.45, soft: 0.35 });
}

// Ambiances de la scène 3D : la page en plein jour, ou à la bougie.
export const PAPER_AMBIANCES = {
  jour: {
    paper: '#e9dabb', ink: '#4a3522', wash: '#9fb0a8',
    sun: '#fff1d6', sunIntensity: 3.1, hemi: 1.6, hemiSky: '#fff4e0', hemiGround: '#8a7456', fill: 0.7,
  },
  nuit: {
    paper: '#2e241a', ink: '#a88c62', wash: '#3f4a48',
    sun: '#ffc98a', sunIntensity: 2.2, hemi: 0.9, hemiSky: '#c9a777', hemiGround: '#2a1f15', fill: 0.35,
  },
};

// ── Surcouches DOM (recherche, bascules, étiquettes, fiches) ────────────
// Le bureau sous la feuille.
export const DESK = 'radial-gradient(ellipse at 50% 38%, #3b2d1f 0%, #261c13 60%, #18110b 100%)';
export const DESK_EDGE = 'rgba(214,190,146,0.22)';
export const SERIF = "Georgia, 'Iowan Old Style', 'Palatino Linotype', serif";
export const INK_CSS = '#3b2919';
export const INK_SOFT = 'rgba(59,41,25,0.62)';
export const RUBRIC_CSS = '#8c2e1f';
export const PAPER_CSS = '#efe3c8';
export const HALO = '0 0 2px #efe3c8, 0 0 3px #efe3c8, 0 0 6px rgba(239,227,200,0.9)';

export const chip = (on = false) => ({
  fontFamily: SERIF, fontSize: 12.5, fontStyle: 'italic', cursor: 'pointer',
  background: on ? '#3b2919' : 'rgba(241,231,208,0.94)',
  color: on ? '#f1e7d0' : INK_CSS,
  border: '1px solid rgba(59,41,25,0.45)', borderRadius: 4,
  boxShadow: '0 2px 8px rgba(40,26,12,0.25)',
});

export const card = {
  background: 'linear-gradient(180deg, #f4ead4, #eadbb9)',
  border: '1px solid rgba(59,41,25,0.45)', borderRadius: 4,
  boxShadow: '0 1px 0 rgba(255,255,255,0.4) inset, 0 14px 34px rgba(30,18,8,0.35)',
  color: INK_CSS,
};

// Repère d'un lieu : un cercle d'encre pointé, rouge quand il est choisi.
export function pinStyle(lit, selected) {
  const s = lit ? 13 : 10;
  return {
    width: s, height: s, borderRadius: '50%', boxSizing: 'border-box',
    background: selected ? RUBRIC_CSS : PAPER_CSS,
    border: `2px solid ${selected ? RUBRIC_CSS : INK_CSS}`,
    boxShadow: `0 0 0 ${lit ? 3 : 2}px rgba(239,227,200,0.85)`,
    transition: 'all 0.15s',
  };
}

export const labelStyle = (lit, size = 13) => ({
  fontFamily: SERIF, fontStyle: 'italic', fontSize: size, whiteSpace: 'nowrap',
  color: lit ? RUBRIC_CSS : INK_CSS, textShadow: HALO, letterSpacing: '0.02em',
});
