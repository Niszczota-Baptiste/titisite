// Relief lissé — la même surface pour la carte 3D et la carte 2D.
//
// Les grilles de terrain.js restent en cases (hauteurs entières 0..12, un
// biome par case) : c'est le modèle que l'éditeur peint. Ce module en tire un
// champ continu, échantillonné `res` fois par case, puis adouci : plus de
// marches ni de pixels, des collines, des rives en pente douce et des
// transitions de biomes fondues. Les plateaux sous les zones restent plats
// pour que les bâtiments y reposent exactement. Pas de three.js ici : la
// carte 2D n'en charge jamais le paquet.

import { MAX_H } from './terrain';

const SAND = '#d9c48c';
const BED = '#b9a678';
const PATH = '#a89a80';

const rgbCache = new Map();
export function hexRgb(hex) {
  let c = rgbCache.get(hex);
  if (!c) {
    const n = parseInt(String(hex || '#808080').slice(1, 7), 16) || 0;
    c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    rgbCache.set(hex, c);
  }
  return c;
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Flou de boîte séparable (fenêtre glissante, O(n²) quel que soit le rayon),
// bords recopiés. Deux passes donnent un noyau proche d'une gaussienne.
function boxBlur(a, n, r, tmp) {
  if (r < 1) return a;
  const w = 2 * r + 1;
  for (let y = 0; y < n; y++) {
    const row = y * n;
    let s = a[row] * (r + 1);
    for (let k = 1; k <= r; k++) s += a[row + Math.min(n - 1, k)];
    for (let x = 0; x < n; x++) {
      tmp[row + x] = s / w;
      s += a[row + Math.min(n - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < n; x++) {
    let s = tmp[x] * (r + 1);
    for (let k = 1; k <= r; k++) s += tmp[Math.min(n - 1, k) * n + x];
    for (let y = 0; y < n; y++) {
      a[y * n + x] = s / w;
      s += tmp[Math.min(n - 1, y + r + 1) * n + x] - tmp[Math.max(0, y - r) * n + x];
    }
  }
  return a;
}

function blur(a, n, r, passes = 2) {
  const tmp = new Float32Array(n * n);
  for (let p = 0; p < passes; p++) boxBlur(a, n, r, tmp);
  return a;
}

// Résolution conseillée : assez fine pour des courbes douces, sans dépasser
// ~`budget` échantillons par côté.
export function reliefRes(grid, budget = 192) {
  return Math.max(1, Math.min(4, Math.floor(budget / grid)));
}

// Champ de hauteur lissé. Échantillon (u, v) = centre d'une sous-case :
// x = (u + 0.5) / res - grid / 2.
// `smooth` : rayon du flou en cases (0.85 pour les cartes locales ; plus
// large pour les atlas, où une case vaut 16 blocs et le bruit du générateur
// dessinerait sinon des terrasses).
export function reliefField(world, { res = reliefRes(world.grid), zones = [], smooth = 0.85, passes = 2 } = {}) {
  const { grid, height } = world;
  const R = res;
  const n = grid * R;
  const h = new Float32Array(n * n);
  for (let v = 0; v < n; v++) {
    const row = Math.floor(v / R) * grid;
    for (let u = 0; u < n; u++) h[v * n + u] = height[row + Math.floor(u / R)];
  }
  blur(h, n, Math.max(1, Math.round(R * smooth)), passes);

  // Plateaux des zones : plats sous le bâtiment, raccord en douceur autour.
  const toWorld = (u) => (u + 0.5) / R - grid / 2;
  for (const z of zones) {
    const base = world.heightAt(z.x, z.z);
    const r0 = 2.2 * (z.scale || 1);
    const r1 = r0 + 1.8;
    const u0 = Math.max(0, Math.floor((z.x - r1 + grid / 2) * R));
    const u1 = Math.min(n - 1, Math.ceil((z.x + r1 + grid / 2) * R));
    const v0 = Math.max(0, Math.floor((z.z - r1 + grid / 2) * R));
    const v1 = Math.min(n - 1, Math.ceil((z.z + r1 + grid / 2) * R));
    for (let v = v0; v <= v1; v++) {
      for (let u = u0; u <= u1; u++) {
        const d = Math.hypot(toWorld(u) - z.x, toWorld(v) - z.z);
        if (d >= r1) continue;
        const k = 1 - smoothstep(r0, r1, d);
        const i = v * n + u;
        h[i] += (base - h[i]) * k;
      }
    }
  }

  // Hauteur bilinéaire en coordonnées monde (décor, marqueurs).
  const at = (x, z) => {
    const fu = Math.min(n - 1, Math.max(0, (x + grid / 2) * R - 0.5));
    const fv = Math.min(n - 1, Math.max(0, (z + grid / 2) * R - 0.5));
    const u = Math.min(n - 2, Math.floor(fu)); const v = Math.min(n - 2, Math.floor(fv));
    const tu = fu - u; const tv = fv - v;
    const a = h[v * n + u]; const b = h[v * n + u + 1];
    const c = h[(v + 1) * n + u]; const d = h[(v + 1) * n + u + 1];
    return (a * (1 - tu) + b * tu) * (1 - tv) + (c * (1 - tu) + d * tu) * tv;
  };
  return { R, n, grid, h, at, toWorld, waterLevel: world.waterLevel };
}

// Couleurs sRGB (0..1, 3 par échantillon) : biome de la case, sable des
// rives, chemins, fondus entre eux ; roche sur les pentes raides, creux un
// peu plus sombres. Sous l'eau : le fond sableux (vu à travers l'eau en 3D).
export function reliefColors(world, field) {
  const { grid, biome, beach, path, terrain, waterLevel: W } = world;
  const { R, n, h } = field;
  const r = new Float32Array(n * n); const g = new Float32Array(n * n); const b = new Float32Array(n * n);
  const sr = new Float32Array(n * n); const sg = new Float32Array(n * n); const sb = new Float32Array(n * n);
  const pathMask = new Float32Array(n * n);
  const sand = hexRgb(SAND); const bed = hexRgb(BED); const pathC = hexRgb(PATH);
  for (let v = 0; v < n; v++) {
    for (let u = 0; u < n; u++) {
      const k = Math.floor(v / R) * grid + Math.floor(u / R);
      const i = v * n + u;
      const bi = terrain.biomes[biome[k]] || terrain.biomes.plaines;
      let c = hexRgb(bi.top);
      if (world.height[k] < W) c = bed;
      else if (beach[k]) c = sand;
      const side = hexRgb(bi.side || bi.top);
      r[i] = c[0]; g[i] = c[1]; b[i] = c[2];
      sr[i] = side[0]; sg[i] = side[1]; sb[i] = side[2];
      pathMask[i] = path[k] ? 1 : 0;
    }
  }
  const cr = Math.max(1, Math.round(R * 0.6));
  blur(r, n, cr); blur(g, n, cr); blur(b, n, cr);
  blur(sr, n, cr, 1); blur(sg, n, cr, 1); blur(sb, n, cr, 1);
  blur(pathMask, n, Math.max(1, Math.round(R * 0.4)), 1);
  // Creux : écart à une moyenne large (vallées et pieds de falaise plus sombres).
  const wide = blur(Float32Array.from(h), n, Math.max(2, R * 3), 2);

  const out = new Float32Array(n * n * 3);
  for (let v = 0; v < n; v++) {
    for (let u = 0; u < n; u++) {
      const i = v * n + u;
      const hl = h[i];
      const gx = (h[v * n + Math.min(n - 1, u + 1)] - h[v * n + Math.max(0, u - 1)]) * R / 2;
      const gz = (h[Math.min(n - 1, v + 1) * n + u] - h[Math.max(0, v - 1) * n + u]) * R / 2;
      const slope = Math.hypot(gx, gz);
      let cr0 = r[i]; let cg0 = g[i]; let cb0 = b[i];
      if (hl >= W - 0.05) {
        // Pente raide → roche / terre du biome.
        const rock = smoothstep(0.7, 1.7, slope) * 0.75;
        cr0 += (sr[i] - cr0) * rock; cg0 += (sg[i] - cg0) * rock; cb0 += (sb[i] - cb0) * rock;
        // Liseré de sable mouillé juste au-dessus de l'eau.
        const shore = (1 - smoothstep(W, W + 0.45, hl)) * 0.7;
        cr0 += (sand[0] - cr0) * shore; cg0 += (sand[1] - cg0) * shore; cb0 += (sand[2] - cb0) * shore;
        // Chemins fondus dans le sol.
        const p = Math.min(1, pathMask[i] * 1.6) * 0.85;
        cr0 += (pathC[0] - cr0) * p; cg0 += (pathC[1] - cg0) * p; cb0 += (pathC[2] - cb0) * p;
        // Un peu de lumière en altitude, un peu d'ombre dans les creux.
        const lift = 1 + Math.min(0.08, Math.max(0, hl - W) / MAX_H * 0.16);
        const cavity = 1 - Math.min(0.2, Math.max(0, wide[i] - hl) * 0.11);
        const f = lift * cavity;
        cr0 *= f; cg0 *= f; cb0 *= f;
      }
      out[i * 3] = Math.min(1, cr0); out[i * 3 + 1] = Math.min(1, cg0); out[i * 3 + 2] = Math.min(1, cb0);
    }
  }
  return out;
}

// Distance à la côte, en cases, pour chaque échantillon d'eau (0 sur terre).
// Chanfrein 8-voisins à deux passes, amorcé à la position sous-échantillon
// où le relief coupe le niveau de l'eau — les lignes d'écho qui suivent les
// rivages (2D et 3D) en sont les courbes de niveau.
export function coastDistance(field) {
  const { n, R, h, waterLevel: W } = field;
  const d = new Float32Array(n * n).fill(1e9);
  for (let v = 0; v < n; v++) {
    for (let u = 0; u < n; u++) {
      const i = v * n + u;
      const hw = h[i];
      if (hw >= W) { d[i] = 0; continue; }
      const seed = (j) => {
        const hl = h[j];
        if (hl < W) return;
        const t = (W - hw) / Math.max(1e-6, hl - hw);
        if (t < d[i]) d[i] = t;
      };
      if (u > 0) seed(i - 1);
      if (u < n - 1) seed(i + 1);
      if (v > 0) seed(i - n);
      if (v < n - 1) seed(i + n);
    }
  }
  const D = Math.SQRT2;
  for (let v = 0; v < n; v++) {
    for (let u = 0; u < n; u++) {
      const i = v * n + u;
      let m = d[i];
      if (u > 0) m = Math.min(m, d[i - 1] + 1);
      if (v > 0) {
        m = Math.min(m, d[i - n] + 1);
        if (u > 0) m = Math.min(m, d[i - n - 1] + D);
        if (u < n - 1) m = Math.min(m, d[i - n + 1] + D);
      }
      d[i] = m;
    }
  }
  for (let v = n - 1; v >= 0; v--) {
    for (let u = n - 1; u >= 0; u--) {
      const i = v * n + u;
      let m = d[i];
      if (u < n - 1) m = Math.min(m, d[i + 1] + 1);
      if (v < n - 1) {
        m = Math.min(m, d[i + n] + 1);
        if (u < n - 1) m = Math.min(m, d[i + n + 1] + D);
        if (u > 0) m = Math.min(m, d[i + n - 1] + D);
      }
      d[i] = m;
    }
  }
  for (let i = 0; i < n * n; i++) d[i] = Math.min(d[i], n) / R;
  return blur(d, n, 1, 1);
}

// Part d'eau dans un large voisinage (0..1) : la haute mer s'y distingue des
// rivières et des étangs, qui ne reçoivent pas de lignes d'écho.
export function openWater(field, radiusCells = 2.2) {
  const { n, R, h, waterLevel: W } = field;
  const m = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) m[i] = h[i] < W ? 1 : 0;
  return blur(m, n, Math.max(1, Math.round(R * radiusCells)), 2);
}
