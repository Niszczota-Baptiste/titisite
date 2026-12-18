// Chartes des cartes de l'espace Écriture : une carte est dessinée comme
// dans un livre, dans l'un de deux styles choisis carte par carte (champ
// `style` du terrain, voir presets.js#MAP_STYLES) :
//
//  - `europe` : le roman européen — parchemin, plume sépia à bec biseauté,
//    lavis d'aquarelle, rubrique à l'encre rouge ;
//  - `coree`  : la carte coréenne ancienne — papier hanji, pinceau à l'encre
//    de suie, lavis bleu-vert (malachite, azurite), sceau au cinabre.
//
// Ce module porte les palettes (partagées par le peintre 2D, la scène 3D et
// les surcouches DOM) et les styles DOM de chaque charte, sans three.js.

import { hexRgb } from './relief';

export const toHex = ([r, g, b]) => `#${[r, g, b].map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join('')}`;
export const css = ([r, g, b], a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ── Palettes (sRGB 0..1) ────────────────────────────────────────────────
const EUROPE = {
  paper: [0.925, 0.871, 0.757], // #ecdec1
  paperDark: [0.78, 0.67, 0.49],
  burnt: [0.42, 0.29, 0.16],
  ink: [0.23, 0.16, 0.1], // #3b2919
  rubric: [0.55, 0.18, 0.12], // encre rouge des enluminures
  sea: [0.56, 0.66, 0.66],
  roof: [0.66, 0.34, 0.22], // tuile lavée
  wall: [0.97, 0.94, 0.86],
  stone: [0.74, 0.68, 0.57],
  wood: [0.55, 0.4, 0.26],
  pigment: { sat: 0.55, soft: 0.22, tint: [1, 1, 1] },
};
const COREE = {
  paper: [0.949, 0.929, 0.875], // hanji #f2ede0
  paperDark: [0.85, 0.81, 0.71],
  burnt: [0.55, 0.5, 0.42],
  ink: [0.12, 0.11, 0.105], // encre de suie
  rubric: [0.74, 0.17, 0.11], // cinabre du sceau
  sea: [0.5, 0.67, 0.73],
  roof: [0.3, 0.36, 0.41], // tuiles giwa gris-bleu
  wall: [0.98, 0.97, 0.93],
  stone: [0.78, 0.76, 0.7],
  wood: [0.72, 0.24, 0.16], // piliers peints (dancheong)
  malachite: [0.31, 0.6, 0.52], // 석록
  azurite: [0.2, 0.38, 0.55], // 석청
  ochre: [0.77, 0.6, 0.31],
  silk: [0.72, 0.78, 0.74], // soie céladon du montage
  pigment: { sat: 0.5, soft: 0.2, tint: [0.93, 1.0, 1.03] },
};

// Pigment d'aquarelle tiré d'une couleur de biome : désaturé, adouci vers
// le papier, légèrement teinté par la charte — un vert « Minecraft » devient
// un vert sauge de carte ancienne (ou un vert de malachite en Corée).
export function pigment(c, { sat = 0.55, soft = 0.22, tint = [1, 1, 1], paper = EUROPE.paper } = {}) {
  const g = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  const out = [0, 1, 2].map((k) => (g + (c[k] - g) * sat) * tint[k]);
  return out.map((x, k) => x + (paper[k] - x) * soft);
}
export const pigmentHex = (hex, opts) => pigment(hexRgb(hex), opts);

// ── Ambiances de la scène 3D ────────────────────────────────────────────
const AMB_EUROPE = {
  jour: {
    paper: '#e9dabb', ink: '#4a3522', wash: '#9fb0a8', outline: '#3b2919',
    sun: '#fff1d6', sunIntensity: 3.1, hemi: 1.6, hemiSky: '#fff4e0', hemiGround: '#8a7456', fill: 0.7, fillColor: '#f3e2c4',
  },
  nuit: {
    paper: '#2e241a', ink: '#a88c62', wash: '#3f4a48', outline: '#1c140d',
    sun: '#ffc98a', sunIntensity: 2.2, hemi: 0.9, hemiSky: '#c9a777', hemiGround: '#2a1f15', fill: 0.35, fillColor: '#f3e2c4',
  },
};
const AMB_COREE = {
  jour: {
    paper: '#efeadb', ink: '#24201e', wash: '#8fb2b8', outline: '#1d1a19',
    sun: '#fff8ea', sunIntensity: 3.0, hemi: 1.65, hemiSky: '#f6f3ea', hemiGround: '#6f7a6e', fill: 0.7, fillColor: '#eef0ea',
  },
  nuit: {
    paper: '#1d2228', ink: '#c3c6bf', wash: '#34505d', outline: '#0b0d10',
    sun: '#c9d6ff', sunIntensity: 2.0, hemi: 0.85, hemiSky: '#8fa3c7', hemiGround: '#151a1f', fill: 0.35, fillColor: '#b9c6e0',
  },
};

// ── Surcouches DOM ──────────────────────────────────────────────────────
// Réserve de papier autour d'un nom, comme le graveur qui épargne la
// gravure sous la lettre : un anneau net de papier + un fondu doux.
const knockout = (c) => [
  [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1],
].map(([x, y]) => `${x}px ${y}px 0 ${c}`).concat([`0 0 5px ${c}`, `0 0 9px ${c}`]).join(', ');

function makeUI(o) {
  const chip = (on = false) => ({
    fontFamily: o.serif, fontSize: 12.5, fontStyle: o.italic ? 'italic' : 'normal', cursor: 'pointer',
    letterSpacing: o.italic ? 'normal' : '0.03em',
    background: on ? o.ink : o.chipBg,
    color: on ? o.paper : o.ink,
    border: `1px solid ${o.line}`, borderRadius: o.radius,
    boxShadow: '0 2px 8px rgba(20,14,8,0.25)',
  });
  const label = (lit, size = 13) => (o.cartouche ? {
    // Cartouche coréen : le nom inscrit dans un petit cadre double.
    fontFamily: o.serif, fontSize: size * 0.92, whiteSpace: 'nowrap', letterSpacing: '0.08em',
    color: lit ? o.paper : o.ink, background: lit ? o.rubric : o.chipBg,
    padding: '1px 7px 2px', borderRadius: 1,
    boxShadow: `0 0 0 1px ${lit ? o.rubric : o.ink}, 0 0 0 3px ${o.paper}, 0 0 0 4px ${o.line}, 0 2px 6px rgba(0,0,0,0.18)`,
  } : {
    fontFamily: o.serif, fontStyle: 'italic', fontSize: size, whiteSpace: 'nowrap',
    color: lit ? o.rubric : o.ink, textShadow: o.halo, letterSpacing: '0.02em',
  });
  // Étiquette posée sur un feuillet (scène 3D) : papier détaché du relief.
  const slip = (lit, size = 14) => (o.cartouche ? label(lit, size) : {
    ...label(lit, size), padding: '2px 10px', textShadow: 'none',
    background: o.chipBg, border: `1px solid ${lit ? o.rubric : o.line}`,
    borderRadius: 3, boxShadow: '0 3px 10px rgba(40,26,12,0.3)',
  });
  // Nom géographique en texte seul (chaînes de montagnes, fleuves…).
  const place = (lit, size) => ({
    fontFamily: o.serif, fontSize: size, whiteSpace: 'nowrap',
    fontStyle: o.italic ? 'italic' : 'normal', letterSpacing: o.italic ? '0.22em' : '0.32em',
    color: lit ? o.rubric : o.ink, textShadow: o.halo,
  });
  return {
    ...o,
    chip,
    label,
    slip,
    place,
    card: {
      background: o.cardBg, border: `1px solid ${o.line}`, borderRadius: o.radius, color: o.ink,
      boxShadow: o.cartouche
        ? `inset 0 0 0 3px ${o.paper}, inset 0 0 0 4px ${o.line}, 0 14px 34px rgba(8,6,5,0.4)`
        : '0 1px 0 rgba(255,255,255,0.4) inset, 0 14px 34px rgba(30,18,8,0.35)',
    },
  };
}

const UI_EUROPE = makeUI({
  serif: "Georgia, 'Iowan Old Style', 'Palatino Linotype', serif",
  italic: true,
  ink: '#3b2919', inkSoft: 'rgba(59,41,25,0.62)', rubric: '#8c2e1f', paper: '#efe3c8',
  line: 'rgba(59,41,25,0.45)', chipBg: 'rgba(241,231,208,0.94)', radius: 4,
  halo: knockout('#efe3c8'),
  cardBg: 'linear-gradient(180deg, #f4ead4, #eadbb9)',
  panelBg: 'linear-gradient(90deg, #d9c7a1 0, #efe3c8 18px, #f1e6cd 60%, #e9dbbb 100%)',
  desk: 'radial-gradient(ellipse at 50% 38%, #3b2d1f 0%, #261c13 60%, #18110b 100%)',
  deskEdge: 'rgba(214,190,146,0.22)',
  divider: '❦',
  imgFilter: 'sepia(0.25) saturate(0.9)',
  night: { on: 'À la bougie', off: 'En plein jour' },
  loading: 'on déroule la carte…',
});

const UI_COREE = makeUI({
  serif: "'Nanum Myeongjo', 'Noto Serif KR', 'AppleMyungjo', 'Batang', Georgia, serif",
  italic: false,
  cartouche: true,
  ink: '#211d1b', inkSoft: 'rgba(33,29,27,0.62)', rubric: '#b0281b', paper: '#f5f1e5',
  line: 'rgba(33,29,27,0.5)', chipBg: 'rgba(247,243,233,0.95)', radius: 2,
  halo: knockout('#f5f1e5'),
  cardBg: 'linear-gradient(180deg, #f8f5ec, #efe9da)',
  panelBg: 'linear-gradient(90deg, #a9b8b1 0, #bccac3 9px, #f5f1e5 10px, #f7f3e9 60%, #eee8d9 100%)',
  desk: 'radial-gradient(ellipse at 50% 38%, #2d2624 0%, #1c1716 60%, #110e0d 100%)',
  deskEdge: 'rgba(200,205,196,0.2)',
  divider: '◇',
  imgFilter: 'saturate(0.75) contrast(0.95)',
  night: { on: 'Au clair de lune', off: 'En plein jour' },
  loading: 'on déroule le rouleau…',
});

export const THEMES = {
  europe: { key: 'europe', pal: EUROPE, amb: AMB_EUROPE, ui: UI_EUROPE },
  coree: { key: 'coree', pal: COREE, amb: AMB_COREE, ui: UI_COREE },
};
export const mapTheme = (style) => THEMES[style] || THEMES.europe;
export const themeOf = (terrain) => mapTheme(terrain?.style);

// Pigment d'une couleur de biome selon la charte.
export const themePigment = (th, c, extra = {}) => pigment(c, { ...th.pal.pigment, paper: th.pal.paper, ...extra });

// Lavis de mer : la couleur d'eau du terrain si elle est fixée, passée au
// même filtre, sinon le lavis de la charte.
export function seaWash(th, waterHex) {
  if (!waterHex) return th.pal.sea;
  return pigment(hexRgb(waterHex), { sat: 0.45, soft: 0.35, paper: th.pal.paper });
}
