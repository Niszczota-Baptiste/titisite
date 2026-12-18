// Carte 2D « de livre » : le monde dessiné à l'encre sur un parchemin.
//
// Même relief que la 3D (relief.js), rendu comme une carte de roman :
// papier vieilli aux bords brûlés, lavis d'aquarelle par biome, estompage
// sépia, côtes à l'encre doublées de lignes d'écho, montagnes, collines,
// arbres et marais dessinés en symboles, routes en pointillés, voyages à
// l'encre rouge, cadre gradué et rose des vents. Aucun three.js ici.

import { mulberry32 } from './presets';
import { coastDistance, openWater, reliefColors, reliefField, reliefRes } from './relief';
import { BURNT, INK, PAPER, PAPER_DARK, RUBRIC, SERIF, css, pigment, pigmentHex, seaWash } from './paper';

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
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Bruit de valeur (taches et fibres du papier).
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
  arbre: 'feuillu', bouleau: 'feuillu', cerisier: 'feuillu', jungle: 'feuillu',
  sapin: 'sapin', acacia: 'acacia', palmier: 'palmier', bambou: 'bambou', champignon: 'champignon',
};
// Couleur du feuillage (avant le filtre aquarelle) : le cerisier reste rose.
const FOLIAGE = {
  arbre: '#4e8a45', bouleau: '#9cc46a', cerisier: '#eaa6c6', jungle: '#3d8a3a',
  sapin: '#3c6b4c', acacia: '#8aa040', champignon: '#b8363a', bambou: '#6fae5c',
};

export function paintParchment(canvas, world, { px = 16, zones = null, routes = true, frame = true } = {}) {
  const { grid, waterLevel: W, biome, terrain, path, decorBoost } = world;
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
  for (let v = 0; v < n; v++) {
    for (let u = 0; u < n; u++) {
      const i = v * n + u;
      const p = pigment([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]]);
      pr[i] = p[0]; pg[i] = p[1]; pb[i] = p[2];
      const gx = (h[v * n + Math.min(n - 1, u + 1)] - h[v * n + Math.max(0, u - 1)]) * R / 2;
      const gz = (h[Math.min(n - 1, v + 1) * n + u] - h[Math.max(0, v - 1) * n + u]) * R / 2;
      grad[i] = Math.hypot(gx, gz);
      const nl = Math.hypot(gx * E, 1, gz * E);
      const dot = Math.max(0, (-gx * E * L[0] + L[1] - gz * E * L[2]) / (nl * ll));
      const r = dot / (L[1] / ll);
      shade[i] = Math.min(1.07, Math.max(0.7, 1 + (r - 1) * 0.5));
    }
  }
  const dist = coastDistance(field);
  const open = openWater(field, atlas ? 4 : 2.2);
  const sea = seaWash(terrain.waterColor);

  // ── Raster : papier, lavis, côtes, échos, courbes ──
  const img = ctx.createImageData(S, S);
  const D = img.data;
  const k = R / P;
  const sp = atlas ? Math.max(3.5, S / 170) : Math.max(4.5, P * 0.42); // écart des lignes d'écho
  const lw = atlas ? 0.45 : 0.55;
  const cw = atlas ? 0.85 : 1.15;
  const margin = frame ? Math.round(S * 0.012) : 0;
  const band = frame ? Math.max(4, Math.round(S * 0.011)) : 0;
  const inner = margin + band;
  const f1 = 5 / S; const f2 = 19 / S;
  const echoA = [0.5, 0.34, 0.2];
  for (let y = 0; y < S; y++) {
    const fv = Math.min(n - 1, Math.max(0, (y + 0.5) * k - 0.5));
    const v0 = Math.min(n - 2, Math.floor(fv)); const tv = fv - v0;
    for (let x = 0; x < S; x++) {
      const n1 = vnoise(x * f1, y * f1, 11); const n2 = vnoise(x * f2, y * f2, 23);
      const grain = hash2(x, y, 5);
      const pd = sstep(0.48, 1, n1 * 0.6 + n2 * 0.4) * 0.5 + (grain - 0.5) * 0.05;
      let col = mix(PAPER, PAPER_DARK, pd);

      const inside = !frame || (x >= inner && y >= inner && x < S - inner && y < S - inner);
      if (inside) {
        const fu = Math.min(n - 1, Math.max(0, (x + 0.5) * k - 0.5));
        const u0 = Math.min(n - 2, Math.floor(fu)); const tu = fu - u0;
        const i0 = v0 * n + u0;
        const w00 = (1 - tu) * (1 - tv); const w10 = tu * (1 - tv); const w01 = (1 - tu) * tv; const w11 = tu * tv;
        const hh = bl(h, i0, n, w00, w10, w01, w11);
        const gpx = bl(grad, i0, n, w00, w10, w01, w11) / P;
        if (hh >= W) {
          const a = 0.6;
          const s = bl(shade, i0, n, w00, w10, w01, w11);
          col = [
            col[0] * (1 - a + a * bl(pr, i0, n, w00, w10, w01, w11)) * s,
            col[1] * (1 - a + a * bl(pg, i0, n, w00, w10, w01, w11)) * s,
            col[2] * (1 - a + a * bl(pb, i0, n, w00, w10, w01, w11)) * s ** 1.15, // ombres plus chaudes
          ];
          // Courbes de niveau aux demi-unités (jamais sur les replats).
          if (R >= 2 && hh > W + 0.8 && gpx > 1e-4) {
            const f = hh + 0.5 - Math.floor(hh + 0.5);
            const line = (1 - sstep(0.45, 1.35, Math.min(f, 1 - f) / gpx)) * 0.2;
            col = mix(col, INK, line);
          }
        } else {
          const dpx = bl(dist, i0, n, w00, w10, w01, w11) * P;
          const op = sstep(0.5, 0.85, bl(open, i0, n, w00, w10, w01, w11));
          const wash = 0.18 + 0.4 * (1 - sstep(0, sp * 4, dpx));
          col = [col[0] * (1 - wash + wash * sea[0]), col[1] * (1 - wash + wash * sea[1]), col[2] * (1 - wash + wash * sea[2])];
          if (op > 0) {
            let line = 0;
            for (let e = 1; e <= 3; e++) {
              line += (1 - sstep(lw - 0.5, lw + 0.6, Math.abs(dpx - e * sp))) * echoA[e - 1];
            }
            col = mix(col, INK, Math.min(0.7, line * op));
          }
        }
        // Trait de côte, à l'encre.
        if (gpx > 1e-4) {
          const cl = 1 - sstep(cw - 0.6, cw + 0.6, Math.abs(hh - W) / gpx);
          if (cl > 0) col = mix(col, INK, cl * 0.88);
        }
      }

      // Bords brûlés et vieillis.
      const e = Math.min(x, y, S - 1 - x, S - 1 - y) / S;
      const burn = 1 - sstep(0, 0.055, e + (n2 - 0.5) * 0.03);
      col = mix(col, BURNT, burn * 0.6);
      const age = 1 - (1 - sstep(0, 0.22, e)) * 0.09;
      const o = (y * S + x) * 4;
      D[o] = col[0] * age * 255; D[o + 1] = col[1] * age * 255; D[o + 2] = col[2] * age * 255; D[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // ── Couche vectorielle ──
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const ink = css(INK);
  const G = atlas ? Math.min(13, Math.max(8, S / 85)) : Math.min(22, Math.max(10, P * 1.25));
  const LW = atlas ? 0.9 : Math.max(1, G / 12);
  const toPx = ([x, z]) => [(x + grid / 2) * P, (z + grid / 2) * P];
  const hAtPx = (x, y) => field.at(x / P - grid / 2, y / P - grid / 2);

  // Territoires : lavis léger et frontière en tirets-points.
  if (zones) {
    for (const z of zones) {
      const t = z.territory;
      if (!t || !Array.isArray(t.points) || t.points.length < 3) continue;
      const tint = pigmentHex(t.color || '#8c2e1f', { sat: 0.7, soft: 0.1 });
      ctx.beginPath();
      t.points.forEach((pt, j) => (j ? ctx.lineTo(...toPx(pt)) : ctx.moveTo(...toPx(pt))));
      ctx.closePath();
      ctx.fillStyle = css(tint, 0.13);
      ctx.fill();
      ctx.strokeStyle = css(mix(tint, INK, 0.45), 0.85);
      ctx.lineWidth = LW * 1.4;
      ctx.setLineDash([G * 0.55, G * 0.22, G * 0.08, G * 0.22]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Symboles : candidats sur une grille jitterée, dessinés du nord au sud
  // pour que les plus proches recouvrent les plus lointains.
  const rng = mulberry32((terrain.seed || 7) * 7 + 13);
  const avoid = (zones || []).map((z) => {
    const [zx, zy] = toPx([z.x, z.z]);
    return [zx, zy, atlas ? 14 : 2.5 * (z.scale || 1) * P];
  });
  const glyphs = [];
  const step = G * 0.62;
  const lim = inner + G * 0.9;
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
      if (avoid.some(([ax, ay, ar]) => Math.hypot(ax - x, ay - y) < ar)) continue;
      const bk = biome[c];
      const b = terrain.biomes[bk] || terrain.biomes.plaines;
      if ((MOUNTAINOUS.has(bk) && e >= 2.2) || e >= 6.5) {
        if (r < 0.32) glyphs.push({ t: 'mont', x, y, s: G * (1.05 + Math.min(1.1, Math.max(0, e - 2) * 0.1)), snow: e >= 7.5 || SNOWY.has(bk), skew: rng() - 0.5 });
        continue;
      }
      if (HILLY.has(bk) && e >= 1.5) {
        if (r < 0.26) glyphs.push({ t: 'colline', x, y, s: G });
        continue;
      }
      const dens = Math.min(0.95, (b.density || 0) * 3.2 + (decorBoost[c] || 0) * 3);
      const tree = TREES[b.decor];
      if (tree) {
        if (r < dens) {
          const leaf = b.decor === 'cerisier' ? FOLIAGE.cerisier : mixHex(FOLIAGE[b.decor] || b.top, b.top, 0.35);
          glyphs.push({ t: tree, x, y, s: G * (0.85 + rng() * 0.3), fill: pigmentHex(leaf, { sat: 0.7, soft: 0.05 }) });
        }
        continue;
      }
      if (b.decor === 'cactus' || bk === 'desert') { if (r < 0.3) glyphs.push({ t: 'dune', x, y, s: G }); continue; }
      if (b.decor === 'roseau') { if (r < dens + 0.1) glyphs.push({ t: 'marais', x, y, s: G }); continue; }
      if (b.decor === 'rocher') { if (r < dens * 2) glyphs.push({ t: 'rocher', x, y, s: G }); continue; }
      if (b.decor === 'pic_glace') { if (r < dens * 2.5) glyphs.push({ t: 'pic', x, y, s: G }); continue; }
      if (b.decor === 'herbe' || b.decor === 'fleurs') { if (r < 0.025 + dens * 0.6) glyphs.push({ t: 'herbe', x, y, s: G }); }
    }
  }
  glyphs.sort((a, b) => a.y - b.y);
  const paperLight = css(mix(PAPER, [1, 1, 1], 0.25));
  const shadeFill = css(INK, 0.16);
  for (const g of glyphs) drawGlyph(ctx, g, { ink, LW, paperLight, shadeFill, rng });

  // Routes : pointillés à l'encre ; un pont = un double trait sur l'eau.
  if (routes) {
    for (const r of world.routes) {
      if (r.points.length < 2) continue;
      const pts = r.points.map(toPx);
      if (r.style === 'route') {
        for (let j = 1; j < pts.length; j++) {
          const [ax, ay] = pts[j - 1]; const [bx, by] = pts[j];
          const wet = hAtPx((ax + bx) / 2, (ay + by) / 2) < W;
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
          if (wet) {
            ctx.setLineDash([]);
            ctx.strokeStyle = ink; ctx.lineWidth = LW * 3.4; ctx.stroke();
            ctx.strokeStyle = paperLight; ctx.lineWidth = LW * 1.7; ctx.stroke();
          } else {
            ctx.setLineDash([G * 0.32, G * 0.26]);
            ctx.strokeStyle = css(INK, 0.75); ctx.lineWidth = LW * 1.15; ctx.stroke();
          }
        }
        ctx.setLineDash([]);
      } else {
        // Voyage / lien : trait rouge pointillé, comme tracé à la plume.
        ctx.beginPath();
        ctx.moveTo(...pts[0]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(...pts[j]);
        ctx.setLineDash([LW * 0.5, LW * 4]);
        ctx.strokeStyle = css(RUBRIC, 0.85); ctx.lineWidth = LW * 2.2; ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  if (frame) drawFrame(ctx, S, margin, band, LW);
  drawCompass(ctx, S, inner, atlas, field, P, grid, W);
}

function drawGlyph(ctx, g, { ink, LW, paperLight, shadeFill, rng }) {
  const { x, y, s } = g;
  ctx.strokeStyle = ink;
  ctx.lineWidth = LW;
  switch (g.t) {
    case 'mont': {
      const w = s * 0.78; const hg = s * 0.95;
      const px = x + g.skew * s * 0.22; const py = y - hg;
      const mid = x + g.skew * s * 0.08 + w * 0.12;
      ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x - w * 0.45, y - hg * 0.5); ctx.lineTo(px, py); ctx.lineTo(x + w, y); ctx.closePath();
      ctx.fillStyle = paperLight; ctx.fill();
      // Versant à l'ombre + hachures.
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x + w, y); ctx.lineTo(mid, y); ctx.closePath();
      ctx.fillStyle = shadeFill; ctx.fill();
      ctx.lineWidth = LW * 0.7;
      for (let t = 0.22; t < 0.95; t += 0.16) {
        const hx = px + (x + w - px) * t; const hy = py + (y - py) * t;
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - s * 0.12, hy + s * 0.22 * (1 - t * 0.6)); ctx.stroke();
      }
      if (g.snow) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - (px - (x - w * 0.45)) * 0.45, py + hg * 0.28);
        ctx.lineTo(px - s * 0.06, py + hg * 0.2);
        ctx.lineTo(px + s * 0.04, py + hg * 0.3);
        ctx.lineTo(px + (x + w - px) * 0.3, py + hg * 0.3);
        ctx.closePath();
        ctx.fillStyle = 'rgba(250,247,238,0.95)'; ctx.fill();
      }
      ctx.lineWidth = LW * 1.15;
      ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x - w * 0.45, y - hg * 0.5); ctx.lineTo(px, py); ctx.lineTo(x + w, y); ctx.stroke();
      ctx.lineWidth = LW * 0.8;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(mid, y - hg * 0.12); ctx.stroke();
      break;
    }
    case 'colline': {
      ctx.beginPath(); ctx.moveTo(x - s * 0.62, y); ctx.quadraticCurveTo(x, y - s * 0.78, x + s * 0.62, y);
      ctx.fillStyle = paperLight; ctx.fill(); ctx.stroke();
      ctx.lineWidth = LW * 0.7;
      for (let t = 0; t < 3; t++) {
        const hx = x + s * (0.12 + t * 0.14);
        ctx.beginPath(); ctx.moveTo(hx, y - s * (0.3 - t * 0.08)); ctx.lineTo(hx - s * 0.06, y - s * 0.04); ctx.stroke();
      }
      break;
    }
    case 'feuillu': {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 0.34); ctx.stroke();
      const cx = x; const cy = y - s * 0.6; const r = s * 0.33;
      ctx.beginPath();
      for (let k = 0; k <= 7; k++) {
        const a = (k / 7) * Math.PI * 2 - Math.PI / 2;
        const rr = r * (k % 2 ? 0.9 : 1.04);
        const ax = cx + Math.cos(a) * rr; const ay = cy + Math.sin(a) * rr * 0.92;
        if (k === 0) ctx.moveTo(ax, ay);
        else {
          const am = a - Math.PI / 7;
          ctx.quadraticCurveTo(cx + Math.cos(am) * r * 1.22, cy + Math.sin(am) * r * 1.12, ax, ay);
        }
      }
      ctx.closePath();
      ctx.fillStyle = css(g.fill, 0.92); ctx.fill();
      ctx.save(); ctx.clip();
      ctx.beginPath(); ctx.arc(cx + r * 0.55, cy + r * 0.45, r * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = shadeFill; ctx.fill();
      ctx.restore();
      ctx.stroke();
      break;
    }
    case 'sapin': {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 0.2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x - s * 0.3, y - s * 0.18); ctx.lineTo(x + s * 0.3, y - s * 0.18); ctx.closePath();
      ctx.fillStyle = css(g.fill, 0.95); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.3, y - s * 0.18); ctx.lineTo(x, y - s * 0.18); ctx.closePath();
      ctx.fillStyle = shadeFill; ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x - s * 0.3, y - s * 0.18); ctx.lineTo(x + s * 0.3, y - s * 0.18); ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'acacia': {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + s * 0.05, y - s * 0.35, x - s * 0.04, y - s * 0.55); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(x - s * 0.04, y - s * 0.62, s * 0.46, s * 0.15, 0, 0, Math.PI * 2);
      ctx.fillStyle = css(g.fill, 0.92); ctx.fill(); ctx.stroke();
      break;
    }
    case 'palmier': {
      const tx = x + s * 0.14; const ty = y - s * 0.78;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + s * 0.18, y - s * 0.38, tx, ty); ctx.stroke();
      for (const a of [-2.6, -2.0, -1.3, -0.7, -0.1]) {
        const ex = tx + Math.cos(a) * s * 0.42; const ey = ty + Math.sin(a) * s * 0.25 + s * 0.14;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + Math.cos(a) * s * 0.25, ty + Math.sin(a) * s * 0.35, ex, ey); ctx.stroke();
      }
      break;
    }
    case 'bambou': {
      for (let k = -1; k <= 1; k++) {
        const bx = x + k * s * 0.14; const hh = s * (0.75 + (k === 0 ? 0.2 : 0));
        ctx.beginPath(); ctx.moveTo(bx, y); ctx.lineTo(bx, y - hh); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx - s * 0.04, y - hh * 0.5); ctx.lineTo(bx + s * 0.04, y - hh * 0.5); ctx.stroke();
      }
      break;
    }
    case 'champignon': {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 0.4); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(x, y - s * 0.42, s * 0.3, s * 0.2, 0, Math.PI, 0); ctx.closePath();
      ctx.fillStyle = css(g.fill, 0.9); ctx.fill(); ctx.stroke();
      break;
    }
    case 'dune': {
      ctx.fillStyle = css(INK, 0.5);
      for (let k = 0; k < 6; k++) {
        ctx.beginPath(); ctx.arc(x + (rng() - 0.5) * s * 0.9, y + (rng() - 0.5) * s * 0.45, LW * 0.55, 0, Math.PI * 2); ctx.fill();
      }
      if (rng() < 0.35) {
        ctx.lineWidth = LW * 0.8;
        ctx.beginPath(); ctx.moveTo(x - s * 0.4, y); ctx.quadraticCurveTo(x - s * 0.05, y - s * 0.28, x + s * 0.4, y); ctx.stroke();
      }
      break;
    }
    case 'marais': {
      ctx.lineWidth = LW * 0.8;
      for (const [dx, dy] of [[-0.18, -0.36], [0, -0.48], [0.18, -0.36]]) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx * s, y + dy * s); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(x - s * 0.32, y + s * 0.06); ctx.lineTo(x + s * 0.32, y + s * 0.06); ctx.stroke();
      break;
    }
    case 'rocher': {
      ctx.beginPath();
      ctx.moveTo(x - s * 0.22, y); ctx.lineTo(x - s * 0.18, y - s * 0.16); ctx.lineTo(x - s * 0.02, y - s * 0.26);
      ctx.lineTo(x + s * 0.18, y - s * 0.14); ctx.lineTo(x + s * 0.22, y); ctx.closePath();
      ctx.fillStyle = paperLight; ctx.fill(); ctx.stroke();
      break;
    }
    case 'pic': {
      ctx.beginPath(); ctx.moveTo(x - s * 0.12, y); ctx.lineTo(x, y - s * 0.7); ctx.lineTo(x + s * 0.12, y); ctx.closePath();
      ctx.fillStyle = 'rgba(236,242,246,0.95)'; ctx.fill(); ctx.stroke();
      break;
    }
    case 'herbe': {
      ctx.strokeStyle = css(INK, 0.45);
      ctx.lineWidth = LW * 0.75;
      ctx.beginPath(); ctx.moveTo(x - s * 0.08, y); ctx.lineTo(x - s * 0.14, y - s * 0.18);
      ctx.moveTo(x, y); ctx.lineTo(x + s * 0.02, y - s * 0.22);
      ctx.moveTo(x + s * 0.08, y); ctx.lineTo(x + s * 0.15, y - s * 0.16);
      ctx.stroke();
      break;
    }
    default:
  }
}

// Cadre gradué : filet épais, bande alternée encre / papier, filet fin.
function drawFrame(ctx, S, m, band, LW) {
  const ink = css(INK);
  const seg = (S - 2 * m) / 24;
  ctx.fillStyle = css(INK, 0.82);
  for (let k = 0; k < 24; k += 2) {
    const a = m + k * seg;
    ctx.fillRect(a, m, seg, band);
    ctx.fillRect(a, S - m - band, seg, band);
    ctx.fillRect(m, a, band, seg);
    ctx.fillRect(S - m - band, a, band, seg);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = LW * 1.8;
  ctx.strokeRect(m, m, S - 2 * m, S - 2 * m);
  ctx.lineWidth = LW * 0.9;
  ctx.strokeRect(m + band, m + band, S - 2 * (m + band), S - 2 * (m + band));
  ctx.lineWidth = LW * 0.6;
  ctx.strokeRect(m + band + LW * 3, m + band + LW * 3, S - 2 * (m + band + LW * 3), S - 2 * (m + band + LW * 3));
}

// Rose des vents, posée dans le coin le plus marin.
function drawCompass(ctx, S, inner, atlas, field, P, grid, W) {
  const r = S * (atlas ? 0.05 : 0.058);
  const off = inner + r * 1.35;
  const corners = [[off, off], [S - off, off], [off, S - off], [S - off, S - off]];
  let best = corners[3]; let bestWet = -1;
  for (const [cx, cy] of corners) {
    let wet = 0;
    for (let k = 0; k < 25; k++) {
      const x = cx + ((k % 5) - 2) * r * 0.5; const y = cy + (Math.floor(k / 5) - 2) * r * 0.5;
      if (field.at(x / P - grid / 2, y / P - grid / 2) < W) wet++;
    }
    if (wet > bestWet) { bestWet = wet; best = [cx, cy]; }
  }
  const [cx, cy] = best;
  const ink = css(INK);
  const paper = css(mix(PAPER, [1, 1, 1], 0.3));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineWidth = Math.max(0.8, r * 0.025);
  ctx.strokeStyle = ink;
  ctx.fillStyle = css(PAPER, 0.75);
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
  ctx.beginPath(); ctx.arc(0, 0, r * 0.06, 0, Math.PI * 2); ctx.fillStyle = css(RUBRIC); ctx.fill();
  ctx.fillStyle = ink;
  ctx.font = `italic 700 ${Math.round(r * 0.42)}px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('N', 0, -r * 1.06);
  ctx.restore();
}
