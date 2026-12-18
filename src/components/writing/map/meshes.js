import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { THEMES, pigmentHex } from './paper';
import { chaikin, resample } from './brush';

// Géométries de la carte 3D, fusionnées en aussi peu de maillages que
// possible (couleurs par sommet, un seul matériau) : le relief = 1 appel de
// rendu, toute la végétation = 1, chaque bâtiment = 2. Style « maquette de
// livre » : relief lisse (relief.js), couleurs passées au filtre aquarelle de
// paper.js, arbres et rochers en formes douces cernées d'encre, blocs des
// bâtiments aux arêtes arrondies.

// sRGB (0..1) → linéaire : les couleurs de sommets sont lues en linéaire.
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

class Merger {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.n = 0; }

  // Ajoute une géométrie gabarit transformée par `m`, teinte `color` (THREE.Color, linéaire).
  add(tpl, m, color) {
    const p = tpl.attributes.position; const no = tpl.attributes.normal;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(no, k).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.col.push(color.r, color.g, color.b);
    }
    if (tpl.index) for (let k = 0; k < tpl.index.count; k++) this.idx.push(this.n + tpl.index.getX(k));
    else for (let k = 0; k < p.count; k++) this.idx.push(this.n + k);
    this.n += p.count;
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}

// Couleur d'aquarelle (sRGB → THREE.Color linéaire), selon la charte.
function tonedColor(hex, opts, th = THEMES.europe) {
  const [r, g, b] = pigmentHex(hex, { ...th.pal.pigment, paper: th.pal.paper, ...opts });
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
}

// Contour à l'encre : la coque du maillage, gonflée le long des normales et
// vue de dos — le trait autour des arbres et des bâtiments. Son épaisseur
// varie le long de la surface (`vary`) comme la pression d'une plume ou
// d'un pinceau : pleins et déliés plutôt qu'un liseré de dessin animé.
export function makeInkOutline(thickness, color = '#3b2919', vary = 0.45) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uThick: { value: thickness },
      uVary: { value: vary },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      uniform float uThick; uniform float uVary;
      void main() {
        vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
        float press = 0.5 + 0.5 * sin(wp.x * 3.1 + sin(wp.z * 2.3) * 1.7 + wp.y * 2.6);
        float t = uThick * (1.0 - uVary + 2.0 * uVary * press);
        vec3 transformed = position + normal * t;
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    fog: true,
  });
}

// Gabarits (unitaires), créés une fois.
let TPL = null;
function templates() {
  if (TPL) return TPL;
  const rock = new THREE.DodecahedronGeometry(1, 0);
  rock.computeVertexNormals();
  TPL = {
    sphere: new THREE.SphereGeometry(1, 10, 7),
    cone: new THREE.ConeGeometry(1, 1, 10, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 8, 1),
    taper: new THREE.CylinderGeometry(0.7, 1, 1, 8, 1),
    box: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
    rock,
  };
  return TPL;
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
function mat(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz));
}

// ── Relief ────────────────────────────────────────────────────────────────
// Une grille de sommets n×n aux échantillons du champ lissé ; normales
// douces calculées sur la surface.
export function buildReliefGeometry(field, colors) {
  const { n, h, toWorld } = field;
  const pos = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  for (let v = 0; v < n; v++) {
    const z = toWorld(v);
    for (let u = 0; u < n; u++) {
      const i = v * n + u;
      pos[i * 3] = toWorld(u); pos[i * 3 + 1] = h[i]; pos[i * 3 + 2] = z;
      col[i * 3] = lin(colors[i * 3]); col[i * 3 + 1] = lin(colors[i * 3 + 1]); col[i * 3 + 2] = lin(colors[i * 3 + 2]);
    }
  }
  const quads = (n - 1) * (n - 1);
  const idx = n * n > 65535 ? new Uint32Array(quads * 6) : new Uint16Array(quads * 6);
  let k = 0;
  for (let v = 0; v < n - 1; v++) {
    for (let u = 0; u < n - 1; u++) {
      const a = v * n + u; const b = a + n; const c = a + 1; const d = b + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = c;
      idx[k++] = c; idx[k++] = b; idx[k++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// Distance à la côte (R, en cases / maxD) et part de haute mer (G), lues
// par la mer de papier pour son lavis et ses lignes d'écho.
export function buildCoastTexture(dist, open, n, maxD) {
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = Math.round(Math.min(1, dist[i] / maxD) * 255);
    data[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, open[i])) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// ── Végétation, rochers, ponts ────────────────────────────────────────────
// Placés sur le relief lissé (field.at), même logique de tirage qu'avant :
// densité par biome, jamais sur l'eau, les chemins ou les plateaux des zones.
export function buildDecorGeometry(world, field, zones, rng, quality, th = THEMES.europe) {
  const { grid, height, biome, path, bridge, beach, waterLevel, decorBoost, terrain } = world;
  const T = templates();
  const buf = new Merger();
  const cache = new Map();
  const C = (hex) => { if (!cache.has(hex)) cache.set(hex, tonedColor(hex, { sat: 0.68, soft: 0.1 }, th)); return cache.get(hex); };
  const vary = (hex, amt = 0.08) => {
    const c = C(hex).clone();
    const f = 1 + (rng() - 0.5) * amt * 2;
    return c.multiplyScalar(f);
  };
  const idx = (i, j) => j * grid + i;
  const budget = Math.round((quality === 'low' ? 150 : 360) * (grid / 48) ** 2);

  const blob = (x, y, z, r, sy, hex) => buf.add(T.sphere, mat(x, y, z, r, r * sy, r, 0, rng() * 6.28, 0), vary(hex));
  const trunk = (x, y, z, r, hgt, hex, tilt = 0, dir = 0) => {
    buf.add(T.taper, mat(x + Math.sin(tilt) * hgt * 0.5 * Math.cos(dir), y + hgt / 2, z + Math.sin(tilt) * hgt * 0.5 * Math.sin(dir), r, hgt, r, Math.sin(dir) * tilt, 0, -Math.cos(dir) * tilt), vary(hex, 0.05));
  };
  const cone = (x, y, z, r, hgt, hex) => buf.add(T.cone, mat(x, y + hgt / 2, z, r, hgt, r, 0, rng() * 6.28, 0), vary(hex));

  const KINDS = {
    herbe: (x, y, z) => {
      for (let k = 0; k < 3; k++) {
        buf.add(T.cone, mat(x + (rng() - 0.5) * 0.3, y + 0.15, z + (rng() - 0.5) * 0.3, 0.05, 0.32 + rng() * 0.15, 0.05, (rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.5), vary('#5fae5a'));
      }
    },
    fleurs: (x, y, z) => {
      buf.add(T.cyl, mat(x, y + 0.16, z, 0.025, 0.32, 0.025), C('#4f8a4f'));
      const head = rng();
      blob(x, y + 0.36, z, 0.09, 0.8, head > 0.4 ? '#d24848' : head > 0.2 ? '#ece6d6' : '#e2bc4e');
    },
    arbre: (x, y, z) => {
      const th = 0.9 + rng() * 0.7;
      trunk(x, y, z, 0.13, th + 0.3, '#5a4030');
      blob(x, y + th + 0.65, z, 0.82, 0.86, '#3e7f45');
      blob(x + 0.42, y + th + 0.38, z + 0.15, 0.55, 0.85, '#468b4c');
      blob(x - 0.35, y + th + 0.45, z - 0.25, 0.5, 0.85, '#37703f');
    },
    bouleau: (x, y, z) => {
      const th = 1.3 + rng() * 0.8;
      trunk(x, y, z, 0.09, th + 0.4, '#e8e4d8');
      blob(x, y + th + 0.55, z, 0.6, 1.25, '#7db257');
      blob(x + 0.22, y + th + 0.15, z, 0.42, 1.1, '#88bb62');
    },
    cerisier: (x, y, z) => {
      trunk(x, y, z, 0.13, 1.4, '#4a3328', 0.18, rng() * 6.28);
      blob(x, y + 1.75, z, 0.9, 0.72, '#eca9ca');
      blob(x + 0.5, y + 1.55, z + 0.2, 0.6, 0.75, '#f4c1da');
      blob(x - 0.45, y + 1.6, z - 0.2, 0.55, 0.75, '#e398bd');
    },
    jungle: (x, y, z) => {
      const th = 2.2 + rng() * 1.4;
      trunk(x, y, z, 0.17, th, '#5a4326');
      blob(x, y + th + 0.25, z, 1.15, 0.5, '#2c8a2f');
      blob(x + 0.5, y + th + 0.55, z - 0.3, 0.7, 0.55, '#38993b');
      blob(x - 0.55, y + th * 0.6, z + 0.25, 0.55, 0.45, '#2f8f33');
    },
    acacia: (x, y, z) => {
      const dir = rng() * 6.28;
      trunk(x, y, z, 0.11, 1.5, '#6e4a32', 0.3, dir);
      blob(x + Math.cos(dir) * 0.4, y + 1.55, z + Math.sin(dir) * 0.4, 1.15, 0.26, '#86a240');
    },
    champignon: (x, y, z) => {
      buf.add(T.cyl, mat(x, y + 0.4, z, 0.13, 0.8, 0.13), C('#ddd4c2'));
      blob(x, y + 0.85, z, 0.55, 0.5, rng() > 0.4 ? '#b8363a' : '#9a6e4a');
    },
    pic_glace: (x, y, z) => {
      const th = 1.4 + rng() * 1.8;
      cone(x, y, z, 0.42, th, '#bcd8ee');
      cone(x + 0.35, y, z + 0.15, 0.24, th * 0.55, '#d6eaf8');
    },
    chorus: (x, y, z) => {
      const th = 1.3 + rng() * 1.1;
      buf.add(T.cyl, mat(x, y + th / 2, z, 0.1, th, 0.1), vary('#8a5a9a'));
      buf.add(T.cyl, mat(x + 0.18, y + th * 0.7, z, 0.07, 0.4, 0.07, 0, 0, 1.2), vary('#8a5a9a'));
      blob(x, y + th + 0.12, z, 0.2, 1, '#b48ec4');
    },
    sapin: (x, y, z) => {
      const s = 0.85 + rng() * 0.4;
      trunk(x, y, z, 0.11, 0.6 * s, '#4c382b');
      cone(x, y + 0.45 * s, z, 0.78 * s, 1.15 * s, '#2f5f45');
      cone(x, y + 1.05 * s, z, 0.6 * s, 1.0 * s, '#356b4d');
      cone(x, y + 1.6 * s, z, 0.4 * s, 0.85 * s, '#3d7756');
    },
    cactus: (x, y, z) => {
      buf.add(T.cyl, mat(x, y + 0.65, z, 0.17, 1.3, 0.17), vary('#4f8a52'));
      blob(x, y + 1.3, z, 0.17, 1, '#4f8a52');
      if (rng() > 0.5) {
        buf.add(T.cyl, mat(x + 0.25, y + 0.75, z, 0.1, 0.32, 0.1, 0, 0, 1.57), vary('#4f8a52'));
        buf.add(T.cyl, mat(x + 0.38, y + 0.95, z, 0.1, 0.45, 0.1), vary('#4f8a52'));
        blob(x + 0.38, y + 1.18, z, 0.1, 1, '#4f8a52');
      }
    },
    rocher: (x, y, z) => {
      buf.add(T.rock, mat(x, y + 0.15, z, 0.5 + rng() * 0.2, 0.36 + rng() * 0.15, 0.45 + rng() * 0.2, rng(), rng() * 6.28, rng()), vary('#7c7e86', 0.12));
      if (rng() > 0.4) buf.add(T.rock, mat(x + 0.4, y + 0.08, z - 0.2, 0.25, 0.2, 0.22, rng(), rng() * 6.28, 0), vary('#8d8f97', 0.12));
    },
    roseau: (x, y, z) => {
      for (let k = 0; k < 3; k++) {
        const hh = 0.9 + rng() * 0.5;
        buf.add(T.cyl, mat(x + (rng() - 0.5) * 0.35, y + hh / 2, z + (rng() - 0.5) * 0.35, 0.03, hh, 0.03, (rng() - 0.5) * 0.2, 0, (rng() - 0.5) * 0.2), vary('#728d50'));
      }
    },
    palmier: (x, y, z) => {
      const dir = rng() * 6.28;
      const lean = 0.25;
      trunk(x, y, z, 0.1, 2.2, '#7a5a3c', lean, dir);
      const tx = x + Math.cos(dir) * Math.sin(lean) * 2.2;
      const tz = z + Math.sin(dir) * Math.sin(lean) * 2.2;
      const ty = y + 2.15;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * 6.28 + rng() * 0.3;
        buf.add(T.sphere, mat(tx + Math.cos(a) * 0.55, ty - 0.12, tz + Math.sin(a) * 0.55, 0.75, 0.07, 0.2, 0, -a, -0.35), vary('#4d9152'));
      }
      blob(tx, ty, tz, 0.16, 1, '#6b5034');
    },
    bambou: (x, y, z) => {
      const canes = 2 + Math.floor(rng() * 2);
      for (let c = 0; c < canes; c++) {
        const cx = x + (rng() - 0.5) * 0.7;
        const cz = z + (rng() - 0.5) * 0.7;
        const hh = 1.6 + rng() * 1.6;
        buf.add(T.cyl, mat(cx, y + hh / 2, cz, 0.055, hh, 0.055), vary(rng() > 0.5 ? '#6fae5c' : '#7cba66'));
        buf.add(T.sphere, mat(cx + 0.15, y + hh * 0.75, cz, 0.32, 0.06, 0.12, 0, rng() * 6.28, -0.3), vary('#5fa252'));
        buf.add(T.sphere, mat(cx, y + hh + 0.05, cz, 0.3, 0.07, 0.14, 0, rng() * 6.28, 0.2), vary('#69aa58'));
      }
    },
    none: () => {},
  };

  // Candidats d'abord, puis éclaircis uniformément (une coupe ligne à ligne
  // dénuderait le sud des cartes denses).
  const candidates = [];
  for (let j = 1; j < grid - 1; j += 1) {
    for (let i = 1; i < grid - 1; i += 1) {
      const k = idx(i, j);
      if (height[k] < waterLevel || path[k] || bridge[k] || beach[k]) continue;
      const b = terrain.biomes[biome[k]] || terrain.biomes.plaines;
      const p = Math.min(0.6, (b.density || 0) + decorBoost[k]);
      if (rng() > p) continue;
      const x = i - grid / 2 + 0.5;
      const z = j - grid / 2 + 0.5;
      if (zones.some((zz) => Math.hypot(zz.x - x, zz.z - z) < 3.4 * (zz.scale || 1))) continue;
      candidates.push({ x, z, decor: b.decor });
    }
  }
  const step = Math.max(1, candidates.length / budget);
  for (let c = 0; c < candidates.length; c += step) {
    const cand = candidates[Math.floor(c)];
    const fn = KINDS[cand.decor] || KINDS.herbe;
    const x = cand.x + (rng() - 0.5) * 0.6;
    const z = cand.z + (rng() - 0.5) * 0.6;
    const y = field.at(x, z);
    if (y < waterLevel + 0.05) continue;
    fn(x, y - 0.04, z);
  }

  // Ponts : des planches à fleur d'eau sur les cases de pont.
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      if (!bridge[idx(i, j)]) continue;
      const x = i - grid / 2 + 0.5;
      const z = j - grid / 2 + 0.5;
      buf.add(T.box, mat(x, waterLevel + 0.02, z, 1.02, 0.16, 1.02), vary('#8a6844', 0.06));
    }
  }
  return buf.build();
}

// ── Bâtiments ─────────────────────────────────────────────────────────────
// Une liste de blocs ({x,y,z,w,h,d,color}) fusionnée en un maillage aux
// arêtes arrondies ; les blocs 'accent' (fenêtres, lanternes) à part pour
// leur matériau lumineux.
const boxCache = new Map();
function roundedBox(w, h, d) {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  let g = boxCache.get(key);
  if (!g) {
    const r = Math.min(0.09, Math.min(w, h, d) * 0.3);
    g = new RoundedBoxGeometry(w, h, d, 2, r);
    boxCache.set(key, g);
  }
  return g;
}

export function buildBoxes(boxes, accentHex, th = THEMES.europe) {
  const solid = new Merger();
  const glow = new Merger();
  const cache = new Map();
  const C = (hex, glowing) => {
    const key = `${hex}|${glowing ? 1 : 0}`;
    if (!cache.has(key)) cache.set(key, glowing ? new THREE.Color(hex) : tonedColor(hex, { sat: 0.8, soft: 0.06 }, th));
    return cache.get(key);
  };
  for (const b of boxes) {
    const target = b.color === 'accent' ? glow : solid;
    target.add(roundedBox(b.w, b.h, b.d), mat(b.x, b.y, b.z, 1, 1, 1), b.color === 'accent' ? C(accentHex, true) : C(b.color));
  }
  return { solid: solid.build(), glow: glow.n ? glow.build() : null };
}

// ── Routes à l'encre ──────────────────────────────────────────────────────
// Chaque route est un ruban posé sur le relief lissé : `uv.x` = distance le
// long du tracé (unités monde), `uv.y` = travers (0..1), `aLen` = longueur
// totale. Le matériau (makeRouteMaterial) y peint un coup de plume ou de
// pinceau : bords irréguliers, frottis sec, tirets ou bornes selon la charte.
export function buildRouteGeometry(lines, field, waterY, width) {
  const pos = []; const uv = []; const len = []; const idx = [];
  let base = 0;
  for (const pts0 of lines) {
    if (pts0.length < 2) continue;
    const pts = resample(chaikin(pts0, 2), 0.18);
    if (pts.length < 2) continue;
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)];
      const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / dl; const nz = (b[0] - a[0]) / dl;
      const [x, z] = pts[i];
      for (const side of [-1, 1]) {
        const px = x + nx * width * 0.5 * side; const pz = z + nz * width * 0.5 * side;
        const y = Math.max(field.at(px, pz), waterY + 0.22) + 0.07;
        pos.push(px, y, pz);
        uv.push(s, side < 0 ? 0 : 1);
        len.push(total);
      }
      if (i) {
        const q = base + (i - 1) * 2;
        idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }
    base += pts.length * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aLen', new THREE.Float32BufferAttribute(len, 1));
  geo.setIndex(base > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

export function makeRouteMaterial(color, coree) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uColor: { value: new THREE.Color(color) },
    },
    defines: coree ? { COREE: 1 } : {},
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      attribute float aLen;
      varying vec2 vUv; varying float vLen;
      void main() {
        vUv = uv; vLen = aLen;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uColor;
      varying vec2 vUv; varying float vLen;
      float rHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float rNoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(rHash(i), rHash(i + vec2(1, 0)), f.x), mix(rHash(i + vec2(0, 1)), rHash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float s = vUv.x;
        float across = abs(vUv.y - 0.5) * 2.0;
        float ends = smoothstep(0.0, 0.5, s) * smoothstep(0.0, 0.5, vLen - s);
        float dry = 0.6 + 0.4 * rNoise(vec2(s * 1.4, vUv.y * 11.0));
        float a;
      #ifdef COREE
        // Trait de pinceau continu, au bord qui respire, et une borne
        // (petit trait en travers) à intervalle régulier.
        float edge = 0.42 + 0.14 * rNoise(vec2(s * 2.2, 3.0));
        float body = 1.0 - smoothstep(edge - 0.1, edge, across);
        float tk = abs(fract(s / 1.5) - 0.5) * 1.5;
        float tick = (1.0 - smoothstep(0.035, 0.07, tk)) * (1.0 - smoothstep(0.85, 1.0, across));
        a = max(body * dry, tick * 0.9) * ends;
      #else
        // Tirets de plume : chaque tiret s'effile à ses extrémités.
        float ph = fract(s / 0.8);
        float dash = smoothstep(0.0, 0.1, ph) * (1.0 - smoothstep(0.62, 0.74, ph));
        float edge = (0.55 + 0.35 * dash) * (0.8 + 0.2 * rNoise(vec2(s * 3.0, 7.0)));
        float body = 1.0 - smoothstep(edge - 0.18, edge, across);
        a = body * dry * dash * ends;
      #endif
        if (a < 0.02) discard;
        gl_FragColor = vec4(uColor, a * 0.88);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true,
  });
}
