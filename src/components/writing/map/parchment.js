// Carte 2D « de livre » : le monde dessiné à la main, dans la charte de la
// carte (paper.js) —
//
//  - européenne : parchemin vieilli aux bords brûlés, lavis d'aquarelle,
//    estompage sépia, côtes et courbes de niveau à la plume (trait plein et
//    délié), lignes d'écho en mer, montagnes hachurées, arbres, routes en
//    tirets de plume, voyages à l'encre rouge, cadre gradué, rose des vents ;
//  - coréenne : papier hanji fibreux, lavis bleu-vert qui monte avec le
//    relief, côtes au pinceau, mer de vagues parallèles, pics au pinceau
//    ponctués de points de mousse, pins et feuillages en touches d'encre,
//    routes jalonnées de bornes, montage de soie et sceau au cinabre.
//
// Même relief que la 3D (relief.js). Tous les traits sont calligraphiques
// (brush.js). Aucun three.js ici.

import { mulberry32 } from './presets';
import { coastDistance, openWater, reliefColors, reliefField, reliefRes } from './relief';
import { css, mix, pigmentHex, seaWash, themeOf, themePigment } from './paper';
import { blob, chaikin, dashes, fillPoly, outline, quad, resample, ticks } from './brush';

const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Lecture bilinéaire d'un champ n×n (poids précalculés par pixel).
const bl = (a, i, n, w00, w10, w01, w11) => a[i] * w00 + a[i + 1] * w10 + a[i + n] * w01 + a[i + n + 1] * w11;
const mixHex = (a, b, t) => {
  const pa = parseInt(a.slice(1, 7), 16); const pb = parseInt(b.slice(1, 7), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

// Bruit de valeur (taches et fibres du papier, respiration des traits).
function hash2(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x); const yi = Math.floor(y);
  const xf = x - xi; const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf); const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed); const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed); const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const MOUNTAINOUS = new Set(['montagne', 'pics_geles', 'badlands', 'basalte', 'volcan', 'neant']);
const HILLY = new Set(['collines', 'toundra']);
const SNOWY = new Set(['pics_geles', 'neige', 'taiga_enneigee']);
const TREES = {
  europe: {
    arbre: 'feuillu', bouleau: 'feuillu', cerisier: 'feuillu', jungle: 'feuillu',
    sapin: 'sapin', acacia: 'acacia', palmier: 'palmier', bambou: 'bambou', champignon: 'champignon',
  },
  coree: {
    arbre: 'feuillu', bouleau: 'feuillu', cerisier: 'cerisier', jungle: 'feuillu',
    sapin: 'pin', acacia: 'pin', palmier: 'palmier', bambou: 'bambou', champignon: 'champignon',
  },
};
// Couleur du feuillage (avant le filtre aquarelle) : le cerisier reste rose.
const FOLIAGE = {
  arbre: '#4e8a45', bouleau: '#9cc46a', cerisier: '#eaa6c6', jungle: '#3d8a3a',
  sapin: '#3c6b4c', acacia: '#8aa040', champignon: '#b8363a', bambou: '#6fae5c',
};

export function paintParchment(canvas, world, {
  px = 16, zones = null, routes = true, frame = true, th = themeOf(world.terrain),
} = {}) {
  const { grid, waterLevel: W, biome, terrain, path, decorBoost } = world;
  const cor = th.key === 'coree';
  const pal = th.pal;
  const atlas = grid > 160;
  const field = atlas
    ? reliefField(world, { res: reliefRes(grid, 1024), smooth: 1.8, passes: 3 })
    : reliefField(world, { res: reliefRes(grid, 256), zones: zones || [] });
  const { n, R, h } = field;
  const P = Math.max(px, R); // pixels par case
  const S = grid * P;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');

  // ── Champs par échantillon ──
  const rgb = reliefColors(world, field);
  const pr = new Float32Array(n * n); const pg = new Float32Array(n * n); const pb = new Float32Array(n * n);
  const shade = new Float32Array(n * n); const grad = new Float32Array(n * n);
  const L = [-0.62, 0.62, -0.48];
  const ll = Math.hypot(...L);
  const E = atlas ? 0.9 : 1.4;
  const shadeK = cor ? 0.32 : 0.5;
  for (let v = 0; v < n; v++) {
    for (let u = 0; u < n; u++) {
      const i = v * n + u;
      let p = themePigment(th, [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]]);
      if (cor) {
        // Lavis bleu-vert qui monte avec le relief : malachite puis azurite.
        const e = h[i] - W;
        p = mix(p, pal.malachite, sstep(1.2, 5, e) * 0.34);
        p = mix(p, pal.azurite, sstep(5, 9.5, e) * 0.34);
      }
      pr[i] = p[0]; pg[i] = p[1]; pb[i] = p[2];
      const gx = (h[v * n + Math.min(n - 1, u + 1)] - h[v * n + Math.max(0, u - 1)]) * R / 2;
      const gz = (h[Math.min(n - 1, v + 1) * n + u] - h[Math.max(0, v - 1) * n + u]) * R / 2;
      grad[i] = Math.hypot(gx, gz);
      const nl = Math.hypot(gx * E, 1, gz * E);
      const dot = Math.max(0, (-gx * E * L[0] + L[1] - gz * E * L[2]) / (nl * ll));
      const r = dot / (L[1] / ll);
      shade[i] = Math.min(1.07, Math.max(0.7, 1 + (r - 1) * shadeK));
    }
  }
  const dist = coastDistance(field);
  const open = openWater(field, atlas ? 4 : 2.2);
  const sea = seaWash(th, terrain.waterColor);
  const INK = pal.ink;
  const waveInk = cor ? mix(INK, pal.azurite, 0.55) : INK;

  // ── Raster : papier, lavis, côtes, échos ou vagues, courbes ──
  const img = ctx.createImageData(S, S);
  const D = img.data;
  const k = R / P;
  const sp = atlas ? Math.max(3.5, S / 170) : Math.max(4.5, P * 0.42); // écart des lignes d'écho
  const lw = atlas ? 0.45 : 0.55;
  const cw = (atlas ? 0.85 : 1.15) * (cor ? 1.45 : 1);
  // Cadre : bande graduée (Europe) ou montage de soie (Corée).
  const margin = frame ? (cor ? 0 : Math.round(S * 0.012)) : 0;
  const band = frame ? (cor ? Math.max(6, Math.round(S * 0.034)) : Math.max(4, Math.round(S * 0.011))) : 0;
  const inner = margin + band;
  const f1 = 5 / S; const f2 = 19 / S;
  const fc = 1 / (P * (atlas ? 6 : 1.7)); // respiration du trait de côte
  const fg = 1 / (P * (atlas ? 5 : 1.3)); // lacunes des courbes de niveau
  // Vagues : lignes parallèles ondulées, par bancs.
  const spW = atlas ? Math.max(4, S / 150) : Math.max(5.5, P * 0.48);
  const amp = spW * 0.3;
  const kx = (Math.PI * 2) / (spW * 2.2);
  const echoA = [0.5, 0.34, 0.2];
  for (let y = 0; y < S; y++) {
    const fv = Math.min(n - 1, Math.max(0, (y + 0.5) * k - 0.5));
    const v0 = Math.min(n - 2, Math.floor(fv)); const tv = fv - v0;
    for (let x = 0; x < S; x++) {
      const n1 = vnoise(x * f1, y * f1, 11); const n2 = vnoise(x * f2, y * f2, 23);
      const grain = hash2(x, y, 5);
      const pd = cor
        ? sstep(0.5, 1, n1 * 0.6 + n2 * 0.4) * 0.22 + (grain - 0.5) * 0.035
        : sstep(0.48, 1, n1 * 0.6 + n2 * 0.4) * 0.5 + (grain - 0.5) * 0.05;
      let col = mix(pal.paper, pal.paperDark, pd);

      const inside = !frame || (x >= inner && y >= inner && x < S - inner && y < S - inner);
      if (inside) {
        const fu = Math.min(n - 1, Math.max(0, (x + 0.5) * k - 0.5));
        const u0 = Math.min(n - 2, Math.floor(fu)); const tu = fu - u0;
        const i0 = v0 * n + u0;
        const w00 = (1 - tu) * (1 - tv); const w10 = tu * (1 - tv); const w01 = (1 - tu) * tv; const w11 = tu * tv;
        const hh = bl(h, i0, n, w00, w10, w01, w11);
        const gpx = bl(grad, i0, n, w00, w10, w01, w11) / P;
        if (hh >= W) {
          const a = cor ? 0.55 : 0.6;
          const s = bl(shade, i0, n, w00, w10, w01, w11);
          col = [
            col[0] * (1 - a + a * bl(pr, i0, n, w00, w10, w01, w11)) * s,
            col[1] * (1 - a + a * bl(pg, i0, n, w00, w10, w01, w11)) * s,
            col[2] * (1 - a + a * bl(pb, i0, n, w00, w10, w01, w11)) * (cor ? s : s ** 1.15), // ombres plus chaudes en Europe
          ];
          // Courbes de niveau à la plume, avec les lacunes d'un tracé à la main.
          if (!cor && R >= 2 && hh > W + 0.8 && gpx > 1e-4) {
            const f = hh + 0.5 - Math.floor(hh + 0.5);
            const gate = sstep(0.28, 0.42, vnoise(x * fg, y * fg, 41));
            const line = (1 - sstep(0.45, 1.35, Math.min(f, 1 - f) / gpx)) * 0.22 * gate;
            col = mix(col, INK, line);
          }
        } else {
          const dpx = bl(dist, i0, n, w00, w10, w01, w11) * P;
          const op = sstep(0.5, 0.85, bl(open, i0, n, w00, w10, w01, w11));
          const wash = cor ? 0.26 + 0.42 * (1 - sstep(0, sp * 3, dpx)) : 0.18 + 0.4 * (1 - sstep(0, sp * 4, dpx));
          col = [col[0] * (1 - wash + wash * sea[0]), col[1] * (1 - wash + wash * sea[1]), col[2] * (1 - wash + wash * sea[2])];
          if (op > 0) {
            if (cor) {
              // Bancs de vagues : lignes ondulées parallèles, loin des rives.
              const wy = y + amp * Math.sin(x * kx + 0.8 * Math.sin(y * 0.031));
              const fr = wy / spW;
              const d = Math.abs(fr - Math.round(fr)) * spW;
              const lineW = 1 - sstep(lw * 0.9 - 0.4, lw * 0.9 + 0.6, d);
              const bank = sstep(0.4, 0.6, vnoise(x / (spW * 7), y / (spW * 3.2), 77));
              const far = sstep(sp * 1.3, sp * 3.2, dpx);
              col = mix(col, waveInk, lineW * bank * far * op * 0.55);
            } else {
              let line = 0;
              for (let e = 1; e <= 3; e++) {
                line += (1 - sstep(lw - 0.5, lw + 0.6, Math.abs(dpx - e * sp))) * echoA[e - 1];
              }
              col = mix(col, INK, Math.min(0.7, line * op));
            }
          }
        }
        // Trait de côte, plein et délié.
        if (gpx > 1e-4) {
          const cwl = cw * (cor ? 0.5 + 1.0 * vnoise(x * fc, y * fc, 51) : 0.62 + 0.76 * vnoise(x * fc, y * fc, 51));
          const cl = 1 - sstep(cwl - 0.6, cwl + 0.6, Math.abs(hh - W) / gpx);
          if (cl > 0) col = mix(col, INK, cl * (cor ? 0.92 : 0.88));
        }
      }

      const e = Math.min(x, y, S - 1 - x, S - 1 - y) / S;
      if (!cor) {
        // Bords brûlés et vieillis.
        const burn = 1 - sstep(0, 0.055, e + (n2 - 0.5) * 0.03);
        col = mix(col, pal.burnt, burn * 0.6);
      }
      const age = 1 - (1 - sstep(0, 0.22, e)) * (cor ? 0.04 : 0.09);
      const o = (y * S + x) * 4;
      D[o] = col[0] * age * 255; D[o + 1] = col[1] * age * 255; D[o + 2] = col[2] * age * 255; D[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // ── Couche vectorielle ──
  const G = atlas ? Math.min(13, Math.max(8, S / 85)) : Math.min(22, Math.max(10, P * 1.25));
  const LW = atlas ? 0.9 : Math.max(1, G / 12);
  const toPx = ([x, z]) => [(x + grid / 2) * P, (z + grid / 2) * P];
  const hAtPx = (x, y) => field.at(x / P - grid / 2, y / P - grid / 2);
  const rng = mulberry32((terrain.seed || 7) * 7 + 13);
  const kind = cor ? 'brush' : 'pen';
  let seedN = 1;
  // Un trait calligraphique (plume ou pinceau selon la charte).
  const ink = (pts, w, o = {}) => fillPoly(ctx, outline(pts, { w, kind, seed: seedN++, smooth: 1, ...o }));
  const pen = { ctx, ink, LW, rng, th, cor };

  // Fibres du hanji, prises dans le papier.
  if (cor) {
    ctx.fillStyle = css(mix(pal.paperDark, INK, 0.25), 0.22);
    const N = Math.round((S * S) / 3600);
    for (let f = 0; f < N; f++) {
      const x = rng() * S; const y = rng() * S; const a = rng() * Math.PI; const l = G * (0.8 + rng() * 1.6);
      ink(quad([x, y], [x + Math.cos(a + 0.5) * l * 0.5, y + Math.sin(a + 0.5) * l * 0.5], [x + Math.cos(a) * l, y + Math.sin(a) * l], 5), LW * 0.45, { kind: 'brush' });
    }
  }

  // Territoires : lavis léger et frontière (tirets-points à la plume, ou
  // tirets de pinceau au cinabre).
  if (zones) {
    for (const z of zones) {
      const t = z.territory;
      if (!t || !Array.isArray(t.points) || t.points.length < 3) continue;
      const tint = pigmentHex(t.color || (cor ? '#b0281b' : '#8c2e1f'), { sat: 0.7, soft: 0.1, paper: pal.paper });
      const pts = t.points.map(toPx);
      const ringPts = chaikin([...pts, pts[0]], 1);
      ctx.fillStyle = css(tint, 0.13);
      fillPoly(ctx, ringPts);
      ctx.fillStyle = css(mix(tint, INK, 0.45), 0.85);
      for (const d of dashes(ringPts, G * (cor ? 0.7 : 0.55), G * (cor ? 0.32 : 0.28))) ink(d, LW * (cor ? 1.7 : 1.5), { smooth: 0 });
    }
  }

  // Symboles : candidats sur une grille jitterée, dessinés du nord au sud
  // pour que les plus proches recouvrent les plus lointains.
  // Le graveur épargne la place du dessin et du nom de chaque lieu (carte
  // locale : le symbole au-dessus du point, le nom juste dessous).
  const avoid = (zones || []).flatMap((z) => {
    const [zx, zy] = toPx([z.x, z.z]);
    if (atlas) return [[zx, zy, 14, 14]];
    const len = String(z.title || '').length;
    return [[zx, zy - 2.2 * P, 2.7 * P, 2.7 * P], [zx, zy + 1.3 * P, (1.4 + 0.36 * len) * P, 1.4 * P]];
  });
  const glyphs = [];
  const step = G * (atlas ? 0.7 : 0.62);
  const lim = inner + G * 0.9;
  const treeKinds = TREES[th.key] || TREES.europe;
  for (let gy = step / 2; gy < S; gy += step) {
    for (let gx = step / 2; gx < S; gx += step) {
      const x = gx + (rng() - 0.5) * step * 0.8;
      const y = gy + (rng() - 0.5) * step * 0.8;
      const r = rng();
      if (x < lim || y < lim + G || x > S - lim || y > S - lim) continue;
      const ci = Math.floor(x / P); const cj = Math.floor(y / P);
      if (ci < 0 || cj < 0 || ci >= grid || cj >= grid) continue;
      const c = cj * grid + ci;
      const e = hAtPx(x, y) - W;
      if (e < 0.4 || path[c]) continue;
      if (avoid.some(([ax, ay, rx, ry]) => ((ax - x) / rx) ** 2 + ((ay - y) / ry) ** 2 < 1)) continue;
      const bk = biome[c];
      const b = terrain.biomes[bk] || terrain.biomes.plaines;
      if ((MOUNTAINOUS.has(bk) && e >= 2.2) || e >= 6.5) {
        if (r < (cor ? 0.26 : 0.32)) glyphs.push({ t: 'mont', x, y, s: G * (1.05 + Math.min(1.1, Math.max(0, e - 2) * 0.1)) * (cor ? 1.15 : 1), snow: e >= 7.5 || SNOWY.has(bk), skew: rng() - 0.5 });
        continue;
      }
      if (HILLY.has(bk) && e >= 1.5) {
        if (r < 0.26) glyphs.push({ t: 'colline', x, y, s: G });
        continue;
      }
      const dens = Math.min(0.95, (b.density || 0) * 3.2 + (decorBoost[c] || 0) * 3);
      const tree = treeKinds[b.decor];
      if (tree) {
        if (r < dens * (cor ? 0.8 : 1)) {
          const leaf = b.decor === 'cerisier' ? FOLIAGE.cerisier : mixHex(FOLIAGE[b.decor] || b.top, b.top, 0.35);
          glyphs.push({ t: tree, x, y, s: G * (0.85 + rng() * 0.3), fill: pigmentHex(leaf, { sat: 0.7, soft: 0.05, paper: pal.paper }) });
        }
        continue;
      }
      if (b.decor === 'cactus' || bk === 'desert') { if (r < 0.3) glyphs.push({ t: 'dune', x, y, s: G }); continue; }
      if (b.decor === 'roseau') { if (r < dens + 0.1) glyphs.push({ t: 'marais', x, y, s: G }); continue; }
      if (b.decor === 'rocher') { if (r < dens * 2) glyphs.push({ t: 'rocher', x, y, s: G }); continue; }
      if (b.decor === 'pic_glace') { if (r < dens * 2.5) glyphs.push({ t: 'pic', x, y, s: G }); continue; }
      if (b.decor === 'herbe' || b.decor === 'fleurs') { if (r < (cor ? 0.012 : 0.025) + dens * (cor ? 0.35 : 0.6)) glyphs.push({ t: 'herbe', x, y, s: G }); }
    }
  }
  glyphs.sort((a, b) => a.y - b.y);
  const draw = cor ? drawGlyphCoree : drawGlyphEurope;
  for (const g of glyphs) draw(g, pen);

  // Routes, chemins et voyages.
  if (routes) {
    const lines = [
      ...world.routes.filter((r) => r.points.length > 1),
      ...(terrain.paths || []).filter((p) => p.points.length > 1).map((p) => ({ style: 'route', points: p.points })),
    ];
    for (const r of lines) {
      const pts = chaikin(r.points.map(toPx), 2);
      if (r.style === 'route') drawRoad(pts, pen, { G, hAtPx, W });
      else {
        // Voyage / lien : à l'encre rouge, en virgules de plume ou en tirets
        // de pinceau au cinabre.
        ctx.fillStyle = css(pal.rubric, 0.88);
        if (cor) for (const d of dashes(pts, G * 0.5, G * 0.32)) ink(d, LW * 2, { smooth: 0 });
        else for (const d of dashes(pts, LW * 2.2, LW * 3.4)) ink(d, LW * 2.6, { smooth: 0, taperIn: 0.05, taperOut: 0.6 });
      }
    }
  }

  if (frame) {
    if (cor) drawMount(ctx, S, band, LW, pal);
    else drawFrame(ctx, S, margin, band, LW, INK);
  }
  const corner = emptyCorner(S, inner, atlas, field, P, grid, W);
  if (cor) drawSeal(ctx, corner, S, atlas, pal, LW);
  else drawCompass(ctx, corner, S, atlas, pal, th.ui.serif);
}

// Une route : tirets de plume (Europe) ou trait de pinceau jalonné de
// bornes, comme les cartes coréennes (une borne tous les dix ri). Sur l'eau,
// un pont : double trait à planches, ou arche de pinceau.
function drawRoad(pts, { ctx, ink, LW, th, cor }, { G, hAtPx, W }) {
  const P = resample(pts, Math.max(1, G * 0.15));
  const runs = [];
  for (const p of P) {
    const wet = hAtPx(p[0], p[1]) < W;
    const last = runs[runs.length - 1];
    if (last && last.wet === wet) last.pts.push(p);
    else runs.push({ wet, pts: last ? [last.pts[last.pts.length - 1], p] : [p] });
  }
  const pal = th.pal;
  for (const run of runs) {
    if (run.pts.length < 2) continue;
    if (run.wet) {
      const a = run.pts[0]; const b = run.pts[run.pts.length - 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1) continue;
      const nx = -(b[1] - a[1]) / len; const ny = (b[0] - a[0]) / len;
      ctx.fillStyle = css(pal.ink, 0.9);
      if (cor) {
        // Pont en arche : deux courbes de pinceau et quelques piles.
        const lift = Math.min(G * 0.9, len * 0.22);
        const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - lift];
        ink(quad(a, c, b, 12), LW * 2.4);
        ink(quad([a[0], a[1] + LW * 2.6], [c[0], c[1] + LW * 4], [b[0], b[1] + LW * 2.6], 12), LW * 1.3);
        for (const t of [0.3, 0.5, 0.7]) {
          const x = a[0] + (b[0] - a[0]) * t; const y = a[1] + (b[1] - a[1]) * t - lift * 4 * t * (1 - t) * 0.95;
          ink([[x, y], [x, y + LW * 3.2]], LW * 1.1, { smooth: 0 });
        }
      } else {
        const off = LW * 1.7;
        ctx.fillStyle = css(pal.paper, 0.95);
        ctx.beginPath();
        ctx.moveTo(a[0] + nx * off, a[1] + ny * off); ctx.lineTo(b[0] + nx * off, b[1] + ny * off);
        ctx.lineTo(b[0] - nx * off, b[1] - ny * off); ctx.lineTo(a[0] - nx * off, a[1] - ny * off);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = css(pal.ink, 0.9);
        ink([[a[0] + nx * off, a[1] + ny * off], [b[0] + nx * off, b[1] + ny * off]], LW * 1.6, { smooth: 0 });
        ink([[a[0] - nx * off, a[1] - ny * off], [b[0] - nx * off, b[1] - ny * off]], LW * 1.6, { smooth: 0 });
        for (const [s0, s1] of ticks([a, b], LW * 2.6, off * 0.9)) ink([s0, s1], LW * 0.7, { smooth: 0 });
      }
      continue;
    }
    if (cor) {
      ctx.fillStyle = css(pal.ink, 0.84);
      ink(run.pts, LW * 2.3, { smooth: 0, taperIn: 0.04, taperOut: 0.06, min: 0.4 });
      for (const [s0, s1] of ticks(run.pts, G * 1.5, LW * 2.1)) ink([s0, s1], LW * 1.1, { smooth: 0 });
    } else {
      ctx.fillStyle = css(pal.ink, 0.8);
      for (const d of dashes(run.pts, G * 0.75, G * 0.3)) ink(d, LW * 2.1, { smooth: 0 });
    }
  }
}

// ── Symboles de la charte européenne : plume biseautée, hachures ────────
function drawGlyphEurope(g, { ctx, ink, LW, rng, th }) {
  const { x, y, s } = g;
  const pal = th.pal;
  const inkC = css(pal.ink);
  const paperLight = css(mix(pal.paper, [1, 1, 1], 0.25));
  const shadeFill = css(pal.ink, 0.16);
  const fill = (pts, color) => { ctx.fillStyle = color; fillPoly(ctx, pts); };
  ctx.fillStyle = inkC;
  switch (g.t) {
    case 'mont': {
      const w = s * 0.78; const hg = s * 0.95;
      const px = x + g.skew * s * 0.22; const py = y - hg;
      const mid = x + g.skew * s * 0.08 + w * 0.12;
      const shape = [[x - w, y], [x - w * 0.45, y - hg * 0.5], [px, py], [x + w, y]];
      fill(shape, paperLight);
      fill([[px, py], [x + w, y], [mid, y]], shadeFill);
      ctx.fillStyle = inkC;
      for (let t = 0.22; t < 0.95; t += 0.16) {
        const hx = px + (x + w - px) * t; const hy = py + (y - py) * t;
        ink([[hx, hy], [hx - s * 0.12, hy + s * 0.22 * (1 - t * 0.6)]], LW * 1.1, { smooth: 0 });
      }
      if (g.snow) {
        fill([
          [px, py], [px - (px - (x - w * 0.45)) * 0.45, py + hg * 0.28], [px - s * 0.06, py + hg * 0.2],
          [px + s * 0.04, py + hg * 0.3], [px + (x + w - px) * 0.3, py + hg * 0.3],
        ], 'rgba(250,247,238,0.95)');
        ctx.fillStyle = inkC;
      }
      ink(shape, LW * 2.1, { smooth: 0 });
      ink([[px, py], [mid, y - hg * 0.12]], LW * 1.2, { smooth: 0 });
      break;
    }
    case 'colline': {
      const arc = quad([x - s * 0.62, y], [x, y - s * 0.78], [x + s * 0.62, y], 10);
      fill(arc, paperLight);
      ctx.fillStyle = inkC;
      ink(arc, LW * 1.8);
      for (let t = 0; t < 3; t++) {
        const hx = x + s * (0.12 + t * 0.14);
        ink([[hx, y - s * (0.3 - t * 0.08)], [hx - s * 0.06, y - s * 0.04]], LW, { smooth: 0 });
      }
      break;
    }
    case 'feuillu': {
      ink([[x, y], [x, y - s * 0.36]], LW * 1.6, { smooth: 0 });
      const cx = x; const cy = y - s * 0.6; const r = s * 0.33;
      const crown = [];
      for (let kk = 0; kk <= 7; kk++) {
        const a = (kk / 7) * Math.PI * 2 - Math.PI / 2;
        const rr = r * (kk % 2 ? 0.9 : 1.04);
        if (kk) {
          const am = a - Math.PI / 7;
          crown.push(...quad(crown[crown.length - 1], [cx + Math.cos(am) * r * 1.22, cy + Math.sin(am) * r * 1.12], [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.92], 4).slice(1));
        } else crown.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.92]);
      }
      fill(crown, css(g.fill, 0.92));
      ctx.save();
      ctx.beginPath(); crown.forEach(([a, b], j) => (j ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.clip();
      ctx.beginPath(); ctx.arc(cx + r * 0.55, cy + r * 0.45, r * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = shadeFill; ctx.fill();
      ctx.restore();
      ctx.fillStyle = inkC;
      ink(crown, LW * 1.4, { smooth: 0 });
      break;
    }
    case 'sapin': {
      ink([[x, y], [x, y - s * 0.22]], LW * 1.5, { smooth: 0 });
      const tri = [[x, y - s], [x - s * 0.3, y - s * 0.18], [x + s * 0.3, y - s * 0.18]];
      fill(tri, css(g.fill, 0.95));
      fill([[x, y - s], [x + s * 0.3, y - s * 0.18], [x, y - s * 0.18]], shadeFill);
      ctx.fillStyle = inkC;
      ink([tri[1], tri[0], tri[2]], LW * 1.6, { smooth: 0 });
      ink([tri[1], tri[2]], LW * 1.1, { smooth: 0 });
      break;
    }
    case 'acacia': {
      ink(quad([x, y], [x + s * 0.05, y - s * 0.35], [x - s * 0.04, y - s * 0.55], 6), LW * 1.5);
      const top = [];
      for (let kk = 0; kk <= 14; kk++) {
        const a = (kk / 14) * Math.PI * 2;
        top.push([x - s * 0.04 + Math.cos(a) * s * 0.46, y - s * 0.62 + Math.sin(a) * s * 0.15]);
      }
      fill(top, css(g.fill, 0.92));
      ctx.fillStyle = inkC;
      ink(top, LW * 1.3, { smooth: 0 });
      break;
    }
    case 'palmier': palmTree(g, ink, LW); break;
    case 'bambou': {
      for (let kk = -1; kk <= 1; kk++) {
        const bx = x + kk * s * 0.14; const hh = s * (0.75 + (kk === 0 ? 0.2 : 0));
        ink([[bx, y], [bx, y - hh]], LW * 1.3, { smooth: 0 });
        ink([[bx - s * 0.05, y - hh * 0.5], [bx + s * 0.05, y - hh * 0.5]], LW, { smooth: 0 });
      }
      break;
    }
    case 'champignon': {
      ink([[x, y], [x, y - s * 0.4]], LW * 1.4, { smooth: 0 });
      const cap = [];
      for (let kk = 0; kk <= 10; kk++) {
        const a = Math.PI + (kk / 10) * Math.PI;
        cap.push([x + Math.cos(a) * s * 0.3, y - s * 0.42 + Math.sin(a) * s * 0.2]);
      }
      fill(cap, css(g.fill, 0.9));
      ctx.fillStyle = inkC;
      ink([...cap, cap[0]], LW * 1.3, { smooth: 0 });
      break;
    }
    case 'dune': {
      ctx.fillStyle = css(pal.ink, 0.5);
      for (let kk = 0; kk < 6; kk++) {
        ctx.beginPath(); ctx.arc(x + (rng() - 0.5) * s * 0.9, y + (rng() - 0.5) * s * 0.45, LW * 0.55, 0, Math.PI * 2); ctx.fill();
      }
      if (rng() < 0.35) {
        ctx.fillStyle = inkC;
        ink(quad([x - s * 0.4, y], [x - s * 0.05, y - s * 0.28], [x + s * 0.4, y], 8), LW * 1.1);
      }
      break;
    }
    case 'marais': {
      for (const [dx, dy] of [[-0.18, -0.36], [0, -0.48], [0.18, -0.36]]) ink([[x, y], [x + dx * s, y + dy * s]], LW, { smooth: 0 });
      ink([[x - s * 0.32, y + s * 0.06], [x + s * 0.32, y + s * 0.06]], LW, { smooth: 0 });
      break;
    }
    case 'rocher': {
      const rock = [[x - s * 0.22, y], [x - s * 0.18, y - s * 0.16], [x - s * 0.02, y - s * 0.26], [x + s * 0.18, y - s * 0.14], [x + s * 0.22, y]];
      fill(rock, paperLight);
      ctx.fillStyle = inkC;
      ink([...rock, rock[0]], LW * 1.3, { smooth: 0 });
      break;
    }
    case 'pic': {
      const tri = [[x - s * 0.12, y], [x, y - s * 0.7], [x + s * 0.12, y]];
      fill(tri, 'rgba(236,242,246,0.95)');
      ctx.fillStyle = inkC;
      ink(tri, LW * 1.3, { smooth: 0 });
      break;
    }
    case 'herbe': {
      ctx.fillStyle = css(pal.ink, 0.45);
      ink([[x - s * 0.08, y], [x - s * 0.14, y - s * 0.18]], LW * 0.9, { smooth: 0 });
      ink([[x, y], [x + s * 0.02, y - s * 0.22]], LW * 0.9, { smooth: 0 });
      ink([[x + s * 0.08, y], [x + s * 0.15, y - s * 0.16]], LW * 0.9, { smooth: 0 });
      break;
    }
    default:
  }
}

function palmTree({ x, y, s }, ink, LW) {
  const tx = x + s * 0.14; const ty = y - s * 0.78;
  ink(quad([x, y], [x + s * 0.18, y - s * 0.38], [tx, ty], 8), LW * 1.5);
  for (const a of [-2.6, -2.0, -1.3, -0.7, -0.1]) {
    const ex = tx + Math.cos(a) * s * 0.42; const ey = ty + Math.sin(a) * s * 0.25 + s * 0.14;
    ink(quad([tx, ty], [tx + Math.cos(a) * s * 0.25, ty + Math.sin(a) * s * 0.35], [ex, ey], 6), LW * 1.3);
  }
}

// ── Symboles de la charte coréenne : pinceau, points de mousse ──────────
function drawGlyphCoree(g, { ctx, ink, LW, rng, th }) {
  const { x, y, s } = g;
  const pal = th.pal;
  const inkC = css(pal.ink, 0.92);
  const leafInk = css(mix(pal.ink, pal.malachite, 0.4), 0.88);
  const fill = (pts, color) => { ctx.fillStyle = color; fillPoly(ctx, pts); };
  const moss = (mx, my, r) => fill(blob(mx, my, r, Math.floor(mx * 7 + my), 1.25, rng() * 3), inkC);
  switch (g.t) {
    case 'mont': {
      // Pic en pousse de bambou : lavis d'azurite au sommet, de malachite
      // au pied, contour gauche appuyé, droit plus léger, rides, mousse.
      const w = s * 0.62; const hg = s * 1.05;
      const px = x + g.skew * s * 0.18; const py = y - hg;
      const left = quad([px, py], [x - w * 0.82, y - hg * 0.62], [x - w, y], 10);
      const right = quad([px, py], [x + w * 0.82, y - hg * 0.62], [x + w, y], 10);
      const shape = [...left, ...right.slice().reverse()];
      const grd = ctx.createLinearGradient(0, py, 0, y);
      grd.addColorStop(0, css(g.snow ? mix(pal.paper, [1, 1, 1], 0.4) : pal.azurite, 0.85));
      grd.addColorStop(g.snow ? 0.3 : 0.45, css(pal.malachite, 0.7));
      grd.addColorStop(1, css(pal.paper, 0.15));
      fill(shape, grd);
      ctx.fillStyle = inkC;
      ink(left, LW * 2.7, { taperOut: 0.55 });
      ink(right, LW * 1.7, { taperOut: 0.6 });
      for (const t of [0.35, 0.6]) {
        const sx = px + (x - w * 0.3 - px) * t + s * 0.05; const sy = py + (y - py) * t * 0.7;
        ink([[sx, sy], [sx - s * 0.06, sy + s * 0.24]], LW * 1.2, { smooth: 0 });
      }
      moss(px - s * 0.12, py + hg * 0.18, LW * 1.15);
      moss(px + s * 0.1, py + hg * 0.26, LW * 0.95);
      if (rng() < 0.5) moss(px - s * 0.28, py + hg * 0.42, LW * 0.9);
      break;
    }
    case 'colline': {
      const arc = quad([x - s * 0.66, y], [x, y - s * 0.74], [x + s * 0.66, y], 10);
      fill(arc, css(pal.malachite, 0.42));
      ctx.fillStyle = inkC;
      ink(arc, LW * 2, { taperOut: 0.5 });
      moss(x - s * 0.1, y - s * 0.34, LW);
      moss(x + s * 0.16, y - s * 0.3, LW * 0.85);
      break;
    }
    case 'feuillu':
    case 'cerisier': {
      // Feuillage en touches d'encre (méthode des points) sur un lavis.
      const bend = (rng() - 0.5) * s * 0.18;
      ctx.fillStyle = inkC;
      ink(quad([x, y], [x + bend, y - s * 0.3], [x - bend * 0.5, y - s * 0.55], 6), LW * 1.7);
      const cx = x; const cy = y - s * 0.66;
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = css(g.t === 'cerisier' ? g.fill : pal.malachite, g.t === 'cerisier' ? 0.45 : 0.3); ctx.fill();
      const dots = 7 + Math.floor(rng() * 3);
      for (let kk = 0; kk < dots; kk++) {
        const a = rng() * Math.PI * 2; const rr = s * 0.26 * Math.sqrt(rng());
        const color = g.t === 'cerisier' ? css(g.fill, 0.95) : leafInk;
        fill(blob(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.85, s * (0.07 + rng() * 0.05), kk + Math.floor(x), 1.5, rng() * 3), color);
      }
      if (g.t === 'cerisier') for (let kk = 0; kk < 3; kk++) moss(cx + (rng() - 0.5) * s * 0.4, cy + (rng() - 0.5) * s * 0.3, LW * 0.55);
      break;
    }
    case 'pin': {
      // Pin coréen : tronc tordu, étages d'aiguilles en nappes plates.
      const lean = (rng() - 0.5) * s * 0.3;
      const trunk = quad([x, y], [x - lean, y - s * 0.45], [x + lean * 0.6, y - s * 0.9], 8);
      ctx.fillStyle = inkC;
      ink(trunk, LW * 1.9, { taperOut: 0.25 });
      for (const [t, wv] of [[0.9, 0.24], [0.66, 0.32], [0.45, 0.26]]) {
        const [tx, ty] = trunk[Math.round(t * (trunk.length - 1))];
        const side = rng() < 0.5 ? -1 : 1;
        const cxp = tx + side * s * 0.08;
        ink([[tx, ty], [cxp, ty - s * 0.02]], LW * 1.1, { smooth: 0 });
        fill(blob(cxp, ty - s * 0.05, s * wv * 0.42, Math.floor(tx * 3 + t * 10), 2.3, (rng() - 0.5) * 0.2), leafInk);
      }
      break;
    }
    case 'bambou': {
      ctx.fillStyle = inkC;
      for (let kk = 0; kk < 2; kk++) {
        const bx = x + (kk ? s * 0.12 : -s * 0.06); const hh = s * (kk ? 0.8 : 1);
        ink([[bx, y], [bx + s * 0.02, y - hh]], LW * 1.1, { smooth: 0, kind: 'pen', min: 0.9 });
        for (const t of [0.35, 0.65]) ink([[bx - s * 0.03, y - hh * t], [bx + s * 0.04, y - hh * t]], LW * 0.9, { smooth: 0 });
        for (let l = 0; l < 3; l++) {
          const ly = y - hh * (0.55 + l * 0.15); const dir = (l + kk) % 2 ? 1 : -1;
          ink([[bx, ly], [bx + dir * s * 0.16, ly + s * 0.08], [bx + dir * s * 0.3, ly + s * 0.2]], LW * 2, { taperIn: 0.1, taperOut: 0.7 });
        }
      }
      break;
    }
    case 'herbe': {
      ctx.fillStyle = css(pal.ink, 0.5);
      for (const [dx, cx2, cy2] of [[-0.25, -0.1, -0.35], [0.05, 0.12, -0.45], [0.28, 0.18, -0.2]]) {
        ink(quad([x, y], [x + cx2 * s, y + cy2 * s], [x + dx * s * 1.3, y - s * 0.32], 6), LW * 1.2, { taperOut: 0.7 });
      }
      break;
    }
    case 'marais': {
      ctx.fillStyle = inkC;
      for (const dx of [-0.14, 0, 0.12]) ink([[x + dx * s, y], [x + dx * s * 1.3, y - s * (0.45 + dx)]], LW * 1.2, { taperOut: 0.6 });
      ctx.fillStyle = css(pal.ink, 0.55);
      ink([[x - s * 0.34, y + s * 0.05], [x - s * 0.08, y + s * 0.05]], LW * 0.9, { smooth: 0 });
      ink([[x + s * 0.02, y + s * 0.09], [x + s * 0.3, y + s * 0.09]], LW * 0.9, { smooth: 0 });
      break;
    }
    case 'rocher': {
      const rock = blob(x, y - s * 0.18, s * 0.2, Math.floor(x + y), 1.3, -0.2);
      fill(rock, css(pal.stone, 0.75));
      ctx.fillStyle = inkC;
      ink([...rock, rock[0]], LW * 1.5, { taperOut: 0.2 });
      moss(x + s * 0.04, y - s * 0.2, LW * 0.8);
      break;
    }
    case 'pic': {
      const tri = [[x - s * 0.12, y], [x, y - s * 0.7], [x + s * 0.12, y]];
      fill(tri, css(mix(pal.paper, [1, 1, 1], 0.5), 0.95));
      ctx.fillStyle = inkC;
      ink(tri, LW * 1.5, { smooth: 0 });
      break;
    }
    case 'dune': {
      ctx.fillStyle = css(pal.ochre, 0.5);
      for (let kk = 0; kk < 5; kk++) {
        ctx.beginPath(); ctx.arc(x + (rng() - 0.5) * s * 0.9, y + (rng() - 0.5) * s * 0.45, LW * 0.6, 0, Math.PI * 2); ctx.fill();
      }
      if (rng() < 0.4) {
        ctx.fillStyle = inkC;
        ink(quad([x - s * 0.45, y], [x - s * 0.05, y - s * 0.3], [x + s * 0.45, y], 8), LW * 1.3, { taperOut: 0.6 });
      }
      break;
    }
    case 'palmier': ctx.fillStyle = inkC; palmTree(g, ink, LW); break;
    case 'champignon':
    case 'sapin':
    case 'acacia':
      drawGlyphEurope(g, { ctx, ink, LW, rng, th });
      break;
    default:
  }
}

// Cadre gradué : filet épais, bande alternée encre / papier, filet fin.
function drawFrame(ctx, S, m, band, LW, INK) {
  const seg = (S - 2 * m) / 24;
  ctx.fillStyle = css(INK, 0.82);
  for (let kk = 0; kk < 24; kk += 2) {
    const a = m + kk * seg;
    ctx.fillRect(a, m, seg, band);
    ctx.fillRect(a, S - m - band, seg, band);
    ctx.fillRect(m, a, band, seg);
    ctx.fillRect(S - m - band, a, band, seg);
  }
  ctx.strokeStyle = css(INK);
  ctx.lineWidth = LW * 1.8;
  ctx.strokeRect(m, m, S - 2 * m, S - 2 * m);
  ctx.lineWidth = LW * 0.9;
  ctx.strokeRect(m + band, m + band, S - 2 * (m + band), S - 2 * (m + band));
  ctx.lineWidth = LW * 0.6;
  ctx.strokeRect(m + band + LW * 3, m + band + LW * 3, S - 2 * (m + band + LW * 3), S - 2 * (m + band + LW * 3));
}

// Montage de rouleau : soie céladon tissée, liseré doré, filet d'encre.
function drawMount(ctx, S, band, LW, pal) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, S, S);
  ctx.rect(band, band, S - 2 * band, S - 2 * band);
  ctx.clip('evenodd');
  ctx.fillStyle = css(pal.silk);
  ctx.fillRect(0, 0, S, S);
  // Bandes « ciel » et « terre » un peu plus soutenues, comme un montage.
  ctx.fillStyle = css(mix(pal.silk, pal.ink, 0.12));
  ctx.fillRect(0, 0, S, band * 0.42);
  ctx.fillRect(0, S - band * 0.42, S, band * 0.42);
  // Tissage en losanges.
  ctx.strokeStyle = css(mix(pal.silk, [1, 1, 1], 0.4), 0.5);
  ctx.lineWidth = Math.max(0.5, LW * 0.45);
  const st = Math.max(5, band / 3);
  ctx.beginPath();
  for (let d = -S; d < S * 2; d += st) {
    ctx.moveTo(d, 0); ctx.lineTo(d + S, S);
    ctx.moveTo(d, S); ctx.lineTo(d + S, 0);
  }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = css([0.78, 0.64, 0.34], 0.9);
  ctx.lineWidth = LW * 0.9;
  ctx.strokeRect(band * 0.62, band * 0.62, S - band * 1.24, S - band * 1.24);
  ctx.strokeStyle = css(pal.ink, 0.9);
  ctx.lineWidth = LW * 1.6;
  ctx.strokeRect(band, band, S - 2 * band, S - 2 * band);
}

// Le coin le plus marin (ou le plus vide) de la feuille.
function emptyCorner(S, inner, atlas, field, P, grid, W) {
  const r = S * (atlas ? 0.05 : 0.058);
  const off = inner + r * 1.35;
  const corners = [[off, off], [S - off, off], [off, S - off], [S - off, S - off]];
  let best = corners[3]; let bestWet = -1;
  for (const [cx, cy] of corners) {
    let wet = 0;
    for (let kk = 0; kk < 25; kk++) {
      const x = cx + ((kk % 5) - 2) * r * 0.5; const y = cy + (Math.floor(kk / 5) - 2) * r * 0.5;
      if (field.at(x / P - grid / 2, y / P - grid / 2) < W) wet++;
    }
    if (wet > bestWet) { bestWet = wet; best = [cx, cy]; }
  }
  return best;
}

// Rose des vents.
function drawCompass(ctx, [cx, cy], S, atlas, pal, serif) {
  const r = S * (atlas ? 0.05 : 0.058);
  const ink = css(pal.ink);
  const paper = css(mix(pal.paper, [1, 1, 1], 0.3));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineWidth = Math.max(0.8, r * 0.025);
  ctx.strokeStyle = ink;
  ctx.fillStyle = css(pal.paper, 0.75);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2); ctx.stroke();
  const point = (a, len, wid) => {
    const tx = Math.cos(a) * len; const ty = Math.sin(a) * len;
    const lx = Math.cos(a - Math.PI / 2) * wid; const ly = Math.sin(a - Math.PI / 2) * wid;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(tx, ty); ctx.lineTo(lx, ly); ctx.closePath();
    ctx.fillStyle = ink; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(tx, ty); ctx.lineTo(-lx, -ly); ctx.closePath();
    ctx.fillStyle = paper; ctx.fill(); ctx.stroke();
  };
  for (let q = 0; q < 4; q++) point(-Math.PI / 4 + q * (Math.PI / 2), r * 0.52, r * 0.09);
  for (let q = 0; q < 4; q++) point(-Math.PI / 2 + q * (Math.PI / 2), r, r * 0.14);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.06, 0, Math.PI * 2); ctx.fillStyle = css(pal.rubric); ctx.fill();
  ctx.fillStyle = ink;
  ctx.font = `italic 700 ${Math.round(r * 0.42)}px ${serif}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('N', 0, -r * 1.06);
  ctx.restore();
}

// Sceau au cinabre, gravé du caractère 山 (montagne), un peu de travers,
// l'encre inégale comme un vrai tampon.
function drawSeal(ctx, [cx, cy], S, atlas, pal, LW) {
  const a = S * (atlas ? 0.045 : 0.05);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.035);
  ctx.fillStyle = css(pal.rubric, 0.88);
  ctx.beginPath();
  const corner = a * 0.08;
  ctx.moveTo(-a + corner, -a); ctx.lineTo(a - corner, -a); ctx.quadraticCurveTo(a, -a, a, -a + corner);
  ctx.lineTo(a, a - corner); ctx.quadraticCurveTo(a, a, a - corner, a);
  ctx.lineTo(-a + corner, a); ctx.quadraticCurveTo(-a, a, -a, a - corner);
  ctx.lineTo(-a, -a + corner); ctx.quadraticCurveTo(-a, -a, -a + corner, -a);
  ctx.fill();
  const carve = css(mix(pal.paper, [1, 1, 1], 0.2), 0.95);
  ctx.fillStyle = carve;
  const w = a * 0.17;
  const stroke = (pts) => fillPoly(ctx, outline(pts, { w, kind: 'pen', smooth: 0, min: 0.85, taperIn: 0.02, taperOut: 0.02 }));
  stroke([[-a * 0.62, a * 0.55], [a * 0.62, a * 0.55]]);
  stroke([[-a * 0.58, -a * 0.18], [-a * 0.58, a * 0.6]]);
  stroke([[0, -a * 0.68], [0, a * 0.6]]);
  stroke([[a * 0.58, -a * 0.18], [a * 0.58, a * 0.6]]);
  ctx.lineWidth = Math.max(0.8, LW * 1.1);
  ctx.strokeStyle = carve;
  ctx.strokeRect(-a * 0.82, -a * 0.82, a * 1.64, a * 1.64);
  // Manques d'encre du tampon.
  const rng = mulberry32(Math.round(cx * 3 + cy));
  for (let kk = 0; kk < 26; kk++) {
    ctx.fillStyle = css(pal.paper, 0.25 + rng() * 0.4);
    ctx.beginPath(); ctx.arc((rng() - 0.5) * a * 2, (rng() - 0.5) * a * 2, a * (0.02 + rng() * 0.05), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
