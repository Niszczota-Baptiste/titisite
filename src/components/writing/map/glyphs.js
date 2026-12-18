// Dessins des lieux sur les cartes 2D : chaque bâtiment ou repère est un
// petit dessin à l'encre (cadre 100×100, sol à y = 90), tracé à la plume
// biseautée (charte européenne) ou au pinceau (charte coréenne) par
// brush.js, puis rehaussé de lavis légèrement décalés du trait — comme une
// gravure coloriée à la main. Le même dessin sert à la carte locale (selon
// le bâtiment de la zone) et à l'atlas (selon le type de marqueur).
// Données pures : le rendu SVG est dans PaperUI.jsx#Glyph.

import { blob, outline, quad, toD } from './brush';
import { css, mix } from './paper';

// Bâtiment de zone → dessin (le même dans les deux chartes : c'est le
// bâtiment de la 3D) ; marqueur d'atlas → dessin, propre à chaque charte.
export const BUILDING_GLYPH = {
  pagode: 'pagode', hanok: 'hanok', pavillon: 'pavillon', porte: 'porte',
  tour: 'tour', maison: 'maison', donjon: 'donjon', temple: 'temple',
  cristal: 'cristal', arbre: 'arbre', ruine: 'ruine', phare: 'phare',
  tente: 'tente', monolithe: 'monolithe',
};
const MARKER_GLYPH = {
  europe: {
    royaume: 'couronne', capitale: 'donjon', cite: 'ville', village: 'maison',
    forteresse: 'tour', temple: 'temple', port: 'ancre', ruine: 'ruine', antre: 'antre',
    montagne: 'montagne', foret: 'foret', ile: 'ile', personnage: 'personnage', livre: 'livre', lieu: 'lieu',
  },
  coree: {
    royaume: 'sceau', capitale: 'palais', cite: 'ville', village: 'hanok',
    forteresse: 'porte', temple: 'pagode', port: 'bateau', ruine: 'ruine', antre: 'antre',
    montagne: 'montagne', foret: 'foret', ile: 'ile', personnage: 'personnage', livre: 'livre', lieu: 'lieu',
  },
};
export const markerGlyph = (style, marker) => (MARKER_GLYPH[style] || MARKER_GLYPH.europe)[marker] || 'lieu';

// ── Petits outils de dessin ─────────────────────────────────────────────
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
// Porte en plein cintre : montants, arc, montants.
function arch(x0, x1, yb, yt) {
  const r = (x1 - x0) / 2; const cx = x0 + r; const cy = yt + r;
  const pts = [[x0, yb]];
  for (let k = 0; k <= 8; k++) {
    const a = Math.PI + (k / 8) * Math.PI;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  pts.push([x1, yb]);
  return pts;
}
// Créneaux le long d'un faîte de mur.
function crenels(x0, x1, y, h, n) {
  const pts = [];
  const step = (x1 - x0) / (n * 2 - 1);
  for (let k = 0; k < n * 2 - 1; k++) {
    const a = x0 + k * step; const top = k % 2 === 0 ? y - h : y;
    pts.push([a, top], [a + step, top]);
    if (k < n * 2 - 2) pts.push([a + step, k % 2 === 0 ? y : y - h]);
  }
  return pts;
}
// Cercle (contour).
function ring(cx, cy, r, n = 24) {
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Math.PI * 2 - Math.PI / 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

// Bâtisseur d'un dessin : lavis (polygones), traits, taches.
function builder(k) {
  const ops = [];
  const b = {
    k,
    fill(pts, key, a = 0.85) { ops.push({ t: 'f', pts, key, a }); },
    solid(pts, key, a = 1) { ops.push({ t: 'f', pts, key, a, exact: true }); },
    line(pts, w = 4, o = {}) { ops.push({ t: 's', pts, w, o }); },
    // Chaque arête est un trait séparé : la plume se relève aux angles.
    edges(pts, w = 4, closed = true) {
      const n = pts.length;
      for (let i = 0; i < (closed ? n : n - 1); i++) ops.push({ t: 's', pts: [pts[i], pts[(i + 1) % n]], w, o: { smooth: 0 } });
    },
    dot(x, y, r, key = 'ink') { ops.push({ t: 'd', x, y, r, key }); },
    // Ombre propre : hachures (plume) ou lavis d'encre (pinceau).
    shade(pts) {
      if (k === 'coree') { ops.push({ t: 'f', pts, key: 'ink', a: 0.14, exact: true }); return; }
      const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs); const x1 = Math.max(...xs); const y0 = Math.min(...ys); const y1 = Math.max(...ys);
      for (let y = y0 + 4; y < y1 - 1; y += 5.5) ops.push({ t: 's', pts: [[x0 + 1, y + 2.5], [x1 - 0.5, y - 0.5]], w: 1.5, o: { smooth: 0 } });
    },
    // Toit à pans droits (charte européenne).
    gable(x0, x1, apexX, apexY, y, key = 'roof') {
      b.fill([[x0, y], [apexX, apexY], [x1, y]], key);
      b.line([[x0, y], [apexX, apexY], [x1, y]], 4.2, { smooth: 0 });
      b.line([[x0, y], [x1, y]], 2.6, { smooth: 0 });
    },
    // Toit coréen : avant-toit qui se creuse et se relève aux pointes,
    // versants concaves, faîtage aux extrémités retroussées.
    hipRoof(cx, y, half, h, lift, key = 'roof') {
      const L = [cx - half, y - lift]; const R = [cx + half, y - lift];
      const rl = [cx - half * 0.48, y - h]; const rr = [cx + half * 0.48, y - h];
      const eave = quad(L, [cx, y + lift * 0.7], R, 14);
      const right = quad(R, [cx + half * 0.6, y - h * 0.3], rr, 6);
      const left = quad(rl, [cx - half * 0.6, y - h * 0.3], L, 6);
      const ridge = [[rl[0] - 2.5, rl[1] - 2.2], rl, rr, [rr[0] + 2.5, rr[1] - 2.2]];
      b.fill([...eave, ...right.slice(1), ...left], key);
      b.line(eave, 4.8, { smooth: 1 });
      b.line(right, 2.4, { smooth: 1 });
      b.line(left, 2.4, { smooth: 1 });
      b.line(ridge, 3.8, { smooth: 1 });
      // Rangs de tuiles.
      for (let t = 0.25; t < 0.8; t += 0.18) {
        const a = quad(L, [cx, y + lift * 0.7], R, 14);
        const yy = y - h * t;
        b.line(a.map(([px, py]) => [cx + (px - cx) * (1 - t * 0.48), py - (y - yy)]).slice(2, -2), 1.2, { smooth: 1 });
      }
    },
    // Toit selon la charte : pans droits en Europe, retroussé en Corée.
    roof(x0, x1, y, h, key = 'roof') {
      if (k === 'coree') b.hipRoof((x0 + x1) / 2, y, (x1 - x0) / 2 + 3, h * 0.75, 3.5, key);
      else b.gable(x0, x1, (x0 + x1) / 2, y - h, y, key);
    },
    ground(x0 = 22, x1 = 78) { b.line([[x0, 90], [x1, 90.4]], 2.6, { smooth: 0 }); },
  };
  return { b, ops };
}

// ── Les dessins ─────────────────────────────────────────────────────────
const DESIGNS = {
  tour(b) {
    b.fill(rect(39, 40, 61, 90), 'stone');
    b.shade(rect(54, 42, 61, 89));
    b.line([[39, 40], [39, 90]], 4.4, { smooth: 0 });
    b.line([[61, 40], [61, 90]], 4.4, { smooth: 0 });
    b.line([[39, 63], [61, 63]], 1.3, { smooth: 0 });
    b.line([[39, 77], [61, 77]], 1.3, { smooth: 0 });
    b.roof(35, 65, 40, 28);
    b.line([[50, b.k === 'coree' ? 20 : 12], [50, 3]], 2.2, { smooth: 0 });
    b.solid([[50, 3], [62, 6], [50, 9.5]], 'rubric', 0.95);
    b.line([[50, 50], [50, 58]], 3.2, { smooth: 0 });
    const door = arch(45, 55, 90, 79);
    b.solid(door, 'ink', 0.55);
    b.line(door, 2.4, { smooth: 0 });
    b.ground(30, 70);
  },
  donjon(b) {
    b.fill(rect(35, 40, 65, 90), 'stone');
    b.fill(rect(19, 50, 34, 90), 'stone');
    b.fill(rect(66, 50, 81, 90), 'stone');
    b.shade(rect(58, 42, 65, 89));
    b.shade(rect(76, 52, 81, 89));
    b.line(crenels(35, 65, 40, 5, 4), 3, { smooth: 0 });
    for (const x of [35, 65, 19, 34, 66, 81]) b.line([[x, x === 35 || x === 65 ? 36 : 50], [x, 90]], 4, { smooth: 0 });
    b.roof(16, 37, 50, 22);
    b.roof(63, 84, 50, 22);
    b.line([[50, 35], [50, 14]], 2.2, { smooth: 0 });
    b.solid([[50, 14], [63, 17.5], [50, 21]], 'rubric', 0.95);
    const door = arch(44, 56, 90, 74);
    b.solid(door, 'ink', 0.55);
    b.line(door, 2.6, { smooth: 0 });
    b.line([[26.5, 62], [26.5, 69]], 2.6, { smooth: 0 });
    b.line([[73.5, 62], [73.5, 69]], 2.6, { smooth: 0 });
    b.ground(12, 88);
  },
  maison(b) {
    b.fill(rect(22, 60, 56, 90), 'wall');
    b.fill(rect(58, 70, 80, 90), 'wall');
    b.shade(rect(49, 62, 56, 89));
    b.edges([[22, 60], [22, 90]], 4, false);
    b.edges([[56, 60], [56, 90]], 4, false);
    b.edges([[80, 70], [80, 90]], 3.6, false);
    b.roof(17, 61, 61, 26);
    b.roof(55, 84, 71, 17);
    b.solid(rect(33, 74, 41, 90), 'ink', 0.6);
    b.edges(rect(33, 74, 41, 90), 2.2);
    b.dot(48, 70, 2.2);
    b.dot(69, 79, 2);
    if (b.k !== 'coree') b.edges(rect(45, 39, 50, 49), 2.4);
    b.ground(14, 86);
  },
  temple(b) {
    b.fill(rect(18, 82, 82, 90), 'stone');
    b.fill([[16, 44], [50, 25], [84, 44]], 'stone');
    b.fill(rect(22, 44, 78, 50), 'stone');
    b.line([[16, 44], [50, 25], [84, 44]], 4.2, { smooth: 0 });
    b.edges([[16, 44], [84, 44]], 3, false);
    b.edges([[20, 50], [80, 50]], 3, false);
    for (const x of [28, 42, 58, 72]) {
      b.fill(rect(x - 3, 50, x + 3, 82), 'wall', 0.9);
      b.line([[x - 3, 51], [x - 3, 82]], 2.4, { smooth: 0 });
      b.line([[x + 3, 51], [x + 3, 82]], 2.4, { smooth: 0 });
    }
    b.edges([[18, 82], [82, 82]], 3, false);
    b.edges([[14, 86], [86, 86]], 2.4, false);
    b.ground(10, 90);
    b.dot(50, 37.5, 2.6, 'rubric');
  },
  phare(b) {
    const body = [[41, 90], [44.5, 40], [55.5, 40], [59, 90]];
    b.fill(body, 'wall', 0.95);
    b.solid([[43.4, 56], [56.6, 56], [57.2, 64], [42.8, 64]], 'rubric', 0.75);
    b.solid([[42.3, 72], [57.7, 72], [58.3, 80], [41.7, 80]], 'rubric', 0.75);
    b.line([[41, 90], [44.5, 40]], 4.2, { smooth: 0 });
    b.line([[59, 90], [55.5, 40]], 4.2, { smooth: 0 });
    b.edges([[39, 40], [61, 40]], 3, false);
    b.fill(rect(45, 30, 55, 40), 'lamp', 0.95);
    b.edges(rect(45, 30, 55, 40), 2.4);
    b.solid([[42, 30.5], [50, 21], [58, 30.5]], 'ink', 0.9);
    for (const [dx, dy] of [[-22, -6], [22, -6], [-20, 6], [20, 6]]) {
      b.line([[50 + dx * 0.36, 35 + dy * 0.3], [50 + dx, 35 + dy]], 1.8, { smooth: 0 });
    }
    b.line(quad([24, 90], [33, 80], [42, 90], 6), 2.6);
    b.line(quad([58, 90], [68, 82], [78, 90], 6), 2.6);
  },
  ruine(b) {
    const wall = [[20, 90], [20, 52], [26, 47], [30, 55], [37, 49], [42, 58], [46, 56], [46, 90]];
    const wall2 = [[54, 90], [54, 62], [60, 58], [64, 66], [70, 60], [76, 68], [76, 90]];
    b.fill(wall, 'stone');
    b.fill(wall2, 'stone');
    b.line(wall, 3.6, { smooth: 0 });
    b.line(wall2, 3.6, { smooth: 0 });
    const win = arch(28, 38, 76, 62);
    b.solid(win, 'ink', 0.5);
    b.line(win, 2.2, { smooth: 0 });
    b.line([[54, 72], [76, 72]], 1.4, { smooth: 0 });
    b.edges(rect(80, 84, 88, 90), 2.2);
    b.edges(rect(47, 86, 53, 90), 2);
    b.ground(12, 90);
  },
  tente(b) {
    b.fill([[22, 90], [50, 38], [78, 90]], 'sail');
    b.solid([[50, 90], [50, 58], [61, 90]], 'ink', 0.5);
    b.line([[22, 90], [50, 38], [78, 90]], 4.2, { smooth: 0 });
    b.line([[50, 38], [50, 90]], 1.8, { smooth: 0 });
    b.line([[36, 64], [33, 90]], 1.4, { smooth: 0 });
    b.line([[50, 38], [50, 26]], 2.2, { smooth: 0 });
    b.solid([[50, 26], [61, 29], [50, 32]], 'rubric', 0.95);
    b.ground(14, 86);
  },
  cristal(b) {
    const mid = [[44, 90], [42, 46], [50, 22], [58, 46], [56, 90]];
    const l = [[30, 90], [24, 62], [29, 50], [37, 60], [40, 90]];
    const r = [[60, 90], [64, 58], [72, 48], [77, 60], [71, 90]];
    for (const p of [l, r, mid]) b.fill(p, 'crystal', 0.8);
    for (const p of [l, r, mid]) b.line(p, 3.4, { smooth: 0 });
    b.line([[50, 22], [50, 90]], 1.4, { smooth: 0 });
    b.line([[29, 50], [33, 90]], 1.2, { smooth: 0 });
    b.line([[72, 48], [67, 90]], 1.2, { smooth: 0 });
    b.ground(16, 84);
  },
  arbre(b) {
    const crown = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = 30 * (i % 2 ? 0.86 : 1);
      crown.push([50 + Math.cos(a) * r, 40 + Math.sin(a) * r * 0.78]);
    }
    b.fill(crown, 'green', 0.8);
    b.shade([[56, 34], [78, 42], [70, 60], [54, 58]]);
    b.line(crown, 3.4, { smooth: 2 });
    b.fill([[45, 90], [47, 58], [53, 58], [56, 90]], 'wood', 0.9);
    b.line([[43, 90], [46, 72], [47, 58]], 3.6, { smooth: 1 });
    b.line([[57, 90], [54, 72], [53, 58]], 3.6, { smooth: 1 });
    b.line([[49, 60], [40, 48]], 2.2, { smooth: 0 });
    b.line([[52, 60], [62, 46]], 2.2, { smooth: 0 });
    b.ground(26, 74);
  },
  monolithe(b) {
    const slab = [[40, 90], [41, 28], [51, 20], [60, 30], [58, 90]];
    b.fill(slab, 'stone');
    b.shade([[53, 26], [60, 30], [58, 89], [53, 89]]);
    b.line(slab, 4, { smooth: 0 });
    for (const [x, y] of [[47, 40], [50, 52], [46, 64], [51, 74]]) b.line([[x, y], [x + 4, y + 4]], 1.8, { smooth: 0 });
    b.edges([[26, 90], [28, 84], [34, 84], [35, 90]], 2.4, false);
    b.edges([[64, 90], [66, 86], [72, 87], [73, 90]], 2.2, false);
    b.ground(18, 82);
  },
  pagode(b) {
    b.fill(rect(36, 76, 64, 90), 'wood', 0.85);
    b.edges(rect(36, 76, 64, 90), 3);
    b.solid(rect(46, 80, 54, 90), 'ink', 0.55);
    b.hipRoof(50, 76, 27, 9, 4, 'tile');
    b.fill(rect(39, 60, 61, 67), 'wood', 0.85);
    b.edges([[39, 60], [39, 67]], 2.6, false);
    b.edges([[61, 60], [61, 67]], 2.6, false);
    b.hipRoof(50, 60, 22, 8, 3.6, 'tile');
    b.fill(rect(42, 45, 58, 52), 'wood', 0.85);
    b.edges([[42, 45], [42, 52]], 2.4, false);
    b.edges([[58, 45], [58, 52]], 2.4, false);
    b.hipRoof(50, 45, 18, 8, 3.2, 'tile');
    b.line([[50, 37], [50, 16]], 2.6, { smooth: 0 });
    for (const y of [32, 27, 22]) b.dot(50, y, 2.4);
    b.ground(16, 84);
  },
  hanok(b) {
    b.fill(rect(16, 82, 84, 90), 'stone');
    b.edges(rect(16, 82, 84, 90), 2.6);
    b.fill(rect(23, 62, 77, 82), 'wall', 0.95);
    for (const x of [24, 41, 59, 76]) {
      b.solid(rect(x - 1.6, 62, x + 1.6, 82), 'wood', 0.9);
      b.line([[x, 62], [x, 82]], 2.2, { smooth: 0 });
    }
    for (const x0 of [27, 45, 63]) {
      b.edges(rect(x0, 66, x0 + 10, 79), 1.4);
      b.line([[x0 + 5, 66], [x0 + 5, 79]], 1, { smooth: 0 });
      b.line([[x0, 72.5], [x0 + 10, 72.5]], 1, { smooth: 0 });
    }
    b.hipRoof(50, 63, 37, 17, 6);
    b.ground(10, 90);
  },
  pavillon(b) {
    b.fill(rect(28, 84, 72, 90), 'stone');
    b.edges(rect(28, 84, 72, 90), 2.4);
    for (const x of [33, 45, 55, 67]) {
      b.solid(rect(x - 1.8, 55, x + 1.8, 84), 'wood', 0.9);
      b.line([[x, 56], [x, 84]], 2.4, { smooth: 0 });
    }
    b.line([[31, 76], [69, 76]], 2, { smooth: 0 });
    b.line([[31, 72], [69, 72]], 1.4, { smooth: 0 });
    for (const x of [37, 41, 59, 63]) b.line([[x, 72], [x, 76]], 1.1, { smooth: 0 });
    b.hipRoof(50, 56, 31, 17, 7, 'tile');
    b.line([[50, 39], [50, 32]], 2.4, { smooth: 0 });
    b.dot(50, 31, 2.6);
    b.ground(16, 84);
  },
  porte(b) {
    b.fill(rect(20, 62, 80, 90), 'stone');
    b.shade(rect(70, 63, 80, 89));
    b.edges([[20, 62], [20, 90]], 4, false);
    b.edges([[80, 62], [80, 90]], 4, false);
    b.edges([[20, 62], [80, 62]], 3, false);
    for (const y of [70, 78]) b.line([[20, y], [42, y]], 1.2, { smooth: 0 });
    for (const y of [70, 78]) b.line([[58, y], [80, y]], 1.2, { smooth: 0 });
    const door = arch(42, 58, 90, 70);
    b.solid(door, 'ink', 0.6);
    b.line(door, 3, { smooth: 0 });
    b.fill(rect(30, 49, 70, 62), 'wood', 0.85);
    for (const x of [32, 44, 56, 68]) b.line([[x, 50], [x, 62]], 1.8, { smooth: 0 });
    if (b.k === 'coree') {
      b.hipRoof(50, 50, 32, 14, 5.5);
    } else {
      b.gable(26, 74, 50, 32, 50);
    }
    b.ground(12, 88);
  },
  palais(b) {
    b.fill(rect(12, 80, 88, 90), 'stone');
    b.edges(rect(12, 80, 88, 90), 2.6);
    b.edges([[42, 90], [58, 90], [56, 84], [44, 84]], 1.6);
    b.fill(rect(22, 64, 78, 80), 'wall', 0.95);
    for (const x of [23, 36, 50, 64, 77]) {
      b.solid(rect(x - 1.5, 64, x + 1.5, 80), 'wood', 0.9);
      b.line([[x, 64], [x, 80]], 2, { smooth: 0 });
    }
    b.hipRoof(50, 64, 40, 10, 6);
    b.fill(rect(32, 46, 68, 54), 'wood', 0.8);
    b.edges([[32, 46], [32, 54]], 2.2, false);
    b.edges([[68, 46], [68, 54]], 2.2, false);
    b.hipRoof(50, 46, 31, 16, 6);
    b.ground(6, 94);
  },
  ville(b) {
    const cor = b.k === 'coree';
    // Toits derrière le rempart.
    if (cor) {
      b.hipRoof(36, 60, 13, 9, 2.5);
      b.hipRoof(62, 56, 15, 11, 3);
    } else {
      b.gable(26, 46, 36, 46, 64);
      b.gable(52, 70, 61, 44, 62);
      b.fill(rect(46.5, 36, 51.5, 66), 'stone');
      b.line([[46.5, 36], [49, 18], [51.5, 36]], 3, { smooth: 0 });
      b.edges([[46.5, 36], [46.5, 66]], 2.4, false);
      b.edges([[51.5, 36], [51.5, 66]], 2.4, false);
    }
    b.fill(rect(14, 68, 86, 90), 'stone');
    b.shade(rect(76, 70, 86, 89));
    b.line(crenels(14, 86, 68, 4, 7), 2.6, { smooth: 0 });
    b.edges([[14, 64], [14, 90]], 3.6, false);
    b.edges([[86, 64], [86, 90]], 3.6, false);
    const door = arch(44, 56, 90, 76);
    b.solid(door, 'ink', 0.6);
    b.line(door, 2.6, { smooth: 0 });
    if (cor) b.hipRoof(50, 70, 11, 7, 2.5);
    b.ground(8, 92);
  },
  couronne(b) {
    const pts = [[26, 70], [24, 38], [37, 54], [50, 30], [63, 54], [76, 38], [74, 70]];
    b.fill([...pts], 'gold', 0.9);
    b.line(pts, 3.8, { smooth: 0 });
    b.fill(rect(25, 70, 75, 80), 'gold', 0.95);
    b.edges(rect(25, 70, 75, 80), 3.2);
    for (const [x, y] of [[24, 36], [50, 28], [76, 36]]) b.dot(x, y, 3.2, 'rubric');
    for (const x of [36, 50, 64]) b.dot(x, 75, 2.6, 'rubric');
  },
  sceau(b) {
    // Sceau royal au cinabre, gravé du caractère 山 (montagne).
    b.solid(rect(24, 28, 76, 80), 'rubric', 0.92);
    b.edges(rect(24, 28, 76, 80), 3);
    b.line([[34, 70], [66, 70]], 4.6, { smooth: 0, paper: true });
    b.line([[34, 50], [34, 70]], 4.6, { smooth: 0, paper: true });
    b.line([[50, 38], [50, 70]], 4.6, { smooth: 0, paper: true });
    b.line([[66, 50], [66, 70]], 4.6, { smooth: 0, paper: true });
  },
  ancre(b) {
    b.line(ring(50, 20, 6, 18), 3, { smooth: 0 });
    b.line([[50, 26], [50, 82]], 4.6, { smooth: 0 });
    b.line([[36, 34], [64, 34]], 3.6, { smooth: 0 });
    b.line(quad([24, 62], [28, 86], [50, 84], 10), 4.2);
    b.line(quad([76, 62], [72, 86], [50, 84], 10), 4.2);
    b.solid([[20, 66], [24, 56], [30, 64]], 'ink', 0.9);
    b.solid([[80, 66], [76, 56], [70, 64]], 'ink', 0.9);
    b.line(quad([44, 24], [30, 30], [38, 44], 6), 1.6);
  },
  bateau(b) {
    const hull = [[18, 72], [82, 72], [74, 84], [28, 84]];
    b.fill(hull, 'wood', 0.85);
    b.line(quad([16, 68], [50, 80], [84, 66], 12), 3.8);
    b.line(quad([27, 84], [50, 88], [74, 84], 8), 3.2);
    b.line([[48, 74], [48, 16]], 3, { smooth: 0 });
    const sail = [[50, 20], [74, 26], [72, 64], [50, 64]];
    b.fill(sail, 'sail', 0.9);
    b.line(sail, 2.6, { smooth: 0 });
    for (const y of [31, 40, 49, 58]) b.line([[50, y], [73.2, y + 1]], 1.3, { smooth: 0 });
    b.line(quad([10, 92], [22, 88], [34, 92], 6), 1.8);
    b.line(quad([62, 93], [76, 89], [90, 93], 6), 1.8);
  },
  antre(b) {
    const rock = [...quad([10, 90], [22, 40], [50, 32], 10), ...quad([50, 32], [80, 36], [90, 90], 10).slice(1)];
    b.fill(rock, 'stone');
    b.line(rock, 3.8, { smooth: 1 });
    const mouth = [...quad([34, 90], [36, 58], [50, 56], 8), ...quad([50, 56], [64, 58], [66, 90], 8).slice(1)];
    b.solid(mouth, 'ink', 0.82);
    for (const x of [42, 50, 58]) b.solid([[x - 2.5, 60], [x + 2.5, 60], [x, 67]], 'stone', 1);
    b.line([[66, 46], [72, 54]], 1.6, { smooth: 0 });
    b.line([[26, 58], [30, 66]], 1.6, { smooth: 0 });
    b.ground(4, 96);
  },
  montagne(b) {
    const cor = b.k === 'coree';
    const peaks = [[[14, 90], [36, 34], [58, 90]], [[40, 90], [64, 22], [88, 90]]];
    for (const p of peaks) {
      if (cor) {
        const [a, t, c] = p;
        const left = quad(a, [t[0] - 8, t[1] + 6], t, 10);
        const right = quad(t, [t[0] + 8, t[1] + 6], c, 10);
        b.fill([...left, ...right.slice(1)], 'malachite', 0.75);
        b.fill([...quad([t[0] - 9, t[1] + 20], [t[0] - 4, t[1] + 2], t, 6), ...quad(t, [t[0] + 4, t[1] + 2], [t[0] + 9, t[1] + 20], 6).slice(1)], 'azurite', 0.75);
        b.line(left, 5, { smooth: 1 });
        b.line(right, 4, { smooth: 1 });
        b.dot(t[0] - 4, t[1] + 6, 2.4);
        b.dot(t[0] + 5, t[1] + 9, 2);
      } else {
        b.fill(p, 'wall', 0.9);
        b.shade([[p[1][0], p[1][1] + 2], [p[2][0] - 3, 89], [p[1][0] + 2, 89]]);
        b.line(p, 4.2, { smooth: 0 });
      }
    }
    if (!cor) b.solid([[64, 22], [58, 36], [63, 33], [67, 37], [70, 34]], 'wall', 1);
    b.ground(8, 92);
  },
  foret(b) {
    const cor = b.k === 'coree';
    const trees = [[30, 90, 0.85], [70, 90, 0.9], [50, 92, 1.05]];
    for (const [x, y, s] of trees) {
      if (cor) {
        b.line([[x, y], [x - 2 * s, y - 18 * s], [x + 2 * s, y - 34 * s]], 3.4 * s, { smooth: 1 });
        for (const [dx, dy, r] of [[-9, -30, 8], [7, -40, 7], [-3, -50, 6], [9, -26, 6]]) {
          b.fill(blob(x + dx * s, y + dy * s, r * s, x + dx, 1.8, -0.15), 'malachite', 0.85);
          b.line(quad([x + (dx - r) * s, y + dy * s], [x + dx * s, y + (dy - r * 0.9) * s], [x + (dx + r) * s, y + dy * s], 6), 2.4 * s);
        }
      } else {
        b.line([[x, y], [x, y - 22 * s]], 3 * s, { smooth: 0 });
        const crown = [];
        for (let i = 0; i <= 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          crown.push([x + Math.cos(a) * 15 * s * (i % 2 ? 0.85 : 1), y - 38 * s + Math.sin(a) * 15 * s]);
        }
        b.fill(crown, 'green', 0.85);
        b.line(crown, 3 * s, { smooth: 2 });
      }
    }
  },
  ile(b) {
    const land = blob(50, 70, 24, 3, 1.55);
    b.fill(land, 'sand', 0.9);
    b.line([...land, land[0]], 3.4, { smooth: 2 });
    b.line(quad([48, 70], [52, 50], [58, 36], 8), 3);
    for (const a of [-2.5, -1.8, -1.1, -0.4]) b.line(quad([58, 36], [58 + Math.cos(a) * 10, 32 + Math.sin(a) * 8], [58 + Math.cos(a) * 18, 38 + Math.sin(a) * 6], 6), 2.4);
    b.line(quad([8, 92], [20, 88], [32, 92], 6), 1.8);
    b.line(quad([66, 94], [80, 90], [94, 94], 6), 1.8);
  },
  personnage(b) {
    const cloak = [[50, 30], [38, 44], [32, 90], [68, 90], [62, 44]];
    b.fill(cloak, b.k === 'coree' ? 'azurite' : 'roof', 0.75);
    b.line([[50, 30], [38, 44], [32, 90]], 3.8, { smooth: 1 });
    b.line([[50, 30], [62, 44], [68, 90]], 3.8, { smooth: 1 });
    b.line(ring(50, 30, 8, 16), 3, { smooth: 0 });
    b.solid(blob(50, 31, 5, 2), 'ink', 0.5);
    b.line([[74, 22], [72, 92]], 2.8, { smooth: 0 });
    b.ground(22, 80);
  },
  livre(b) {
    const lp = [...quad([50, 36], [32, 28], [14, 36], 8), [14, 78], ...quad([14, 78], [32, 70], [50, 78], 8).slice(1)];
    const rp = [...quad([50, 36], [68, 28], [86, 36], 8), [86, 78], ...quad([86, 78], [68, 70], [50, 78], 8).slice(1)];
    b.fill(lp, 'wall', 0.95);
    b.fill(rp, 'wall', 0.95);
    b.line(lp, 3, { smooth: 0 });
    b.line(rp, 3, { smooth: 0 });
    b.line([[50, 36], [50, 78]], 2.6, { smooth: 0 });
    for (let k = 0; k < 4; k++) {
      b.line(quad([20, 44 + k * 7], [32, 39 + k * 7], [44, 44 + k * 7], 6), 1.2);
      b.line(quad([56, 44 + k * 7], [68, 39 + k * 7], [80, 44 + k * 7], 6), 1.2);
    }
  },
  lieu(b) {
    b.fill(ring(50, 56, 20), 'wall', 0.9);
    b.line(ring(50, 56, 20), 3.6, { smooth: 0 });
    if (b.k === 'coree') {
      b.line(ring(50, 56, 14), 2, { smooth: 0 });
      b.solid(ring(50, 56, 7, 16), 'rubric', 0.9);
    } else {
      b.dot(50, 56, 5);
      b.line([[50, 30], [50, 20]], 2, { smooth: 0 });
    }
  },
};

const FILL_KEYS = (pal) => ({
  wall: pal.wall, roof: pal.roof, stone: pal.stone, wood: pal.wood, ink: pal.ink, rubric: pal.rubric,
  sail: mix(pal.wall, pal.paperDark, 0.35),
  green: pal.malachite || [0.5, 0.64, 0.42],
  malachite: pal.malachite || [0.5, 0.64, 0.42],
  azurite: pal.azurite || [0.42, 0.5, 0.6],
  tile: pal.malachite ? mix(pal.malachite, pal.ink, 0.12) : [0.42, 0.58, 0.46], // tuiles vertes des pagodes
  gold: [0.86, 0.68, 0.3],
  lamp: [0.96, 0.78, 0.38],
  crystal: [0.66, 0.74, 0.9],
  sand: [0.88, 0.8, 0.6],
});

// Oriente un polygone dans le sens direct (union correcte en `nonzero`).
function ccw(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i]; const [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return a < 0 ? poly.slice().reverse() : poly;
}

const cache = new Map();
/**
 * Dessin prêt à rendre : `{ fills: [{ d, color, a }], ink, paperInk }`
 * (chemins SVG, couleurs CSS). Mis en cache par (dessin, charte).
 */
export function glyph(name, th) {
  const key = `${name}|${th.key}`;
  if (cache.has(key)) return cache.get(key);
  const design = DESIGNS[name] || DESIGNS.lieu;
  const { b, ops } = builder(th.key);
  design(b);
  const kind = th.key === 'coree' ? 'brush' : 'pen';
  const off = th.key === 'coree' ? [0.7, 0.5] : [1.4, 0.9];
  const colors = FILL_KEYS(th.pal);
  const fills = [];
  let ink = '';
  let paperInk = '';
  let seed = 1;
  for (const op of ops) {
    seed += 1;
    if (op.t === 'f') {
      const [dx, dy] = op.exact ? [0, 0] : off;
      fills.push({ d: toD(op.pts.map(([x, y]) => [x + dx, y + dy])), color: css(colors[op.key] || colors.wall), a: op.a });
    } else if (op.t === 'd') {
      const d = toD(ccw(blob(op.x, op.y, op.r, seed)));
      if (op.key === 'ink') ink += d;
      else fills.push({ d, color: css(colors[op.key] || colors.ink), a: 0.95 });
    } else {
      const poly = outline(op.pts, {
        w: op.w * (kind === 'brush' ? 1.12 : 1), kind, seed, smooth: op.o.smooth ?? 1,
        taperIn: op.o.smooth === 0 && kind === 'pen' ? 0.04 : undefined,
        taperOut: op.o.smooth === 0 && kind === 'pen' ? 0.06 : undefined,
      });
      if (poly.length < 3) continue;
      const d = toD(ccw(poly));
      if (op.o.paper) paperInk += d;
      else ink += d;
    }
  }
  const out = { fills, ink, paperInk };
  cache.set(key, out);
  return out;
}
