// Plume et pinceau : un trait calligraphique n'est pas une ligne d'épaisseur
// constante mais un polygone dont la largeur varie le long du tracé.
//
//  - `pen`   (charte européenne) : plume à bec biseauté tenue à ~40° — le
//    trait s'affine quand il suit le bec et s'épaissit en travers, comme une
//    écriture de copiste ; légère attaque et légère fin.
//  - `brush` (charte coréenne) : pinceau — appui marqué au départ, corps qui
//    respire, fin effilée en « queue » ; le bord tremble un peu.
//
// Le même polygone sert au canevas (parchment.js) et aux dessins SVG des
// bâtiments (glyphs.js) : `outline()` rend des points, `toD()` un chemin SVG.
// Pas de three.js ni de DOM ici.

const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Lissage de Chaikin : les angles d'un tracé deviennent des courbes.
export function chaikin(pts, iter = 2) {
  let p = pts;
  for (let k = 0; k < iter && p.length > 2; k++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i]; const [bx, by] = p[i + 1];
      out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

// Rééchantillonne un tracé à pas constant.
export function resample(pts, step) {
  if (pts.length < 2) return pts.slice();
  const out = [pts[0]];
  let [ax, ay] = pts[0];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [bx, by] = pts[i];
    let seg = Math.hypot(bx - ax, by - ay);
    while (carry + seg >= step && seg > 0) {
      const t = (step - carry) / seg;
      ax += (bx - ax) * t; ay += (by - ay) * t;
      out.push([ax, ay]);
      seg = Math.hypot(bx - ax, by - ay);
      carry = 0;
    }
    carry += seg;
    ax = bx; ay = by;
  }
  const last = pts[pts.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(last[0] - prev[0], last[1] - prev[1]) > step * 0.25) out.push(last);
  else out[out.length - 1] = last;
  return out;
}

export function length(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

// Petit bruit 1D déterministe (respiration du pinceau, tremblé de la main).
function wave(s, seed) {
  return Math.sin(s * 0.9 + seed * 1.7) * 0.5 + Math.sin(s * 2.3 + seed * 4.1) * 0.3 + Math.sin(s * 5.1 + seed * 2.9) * 0.2;
}

const NIB = -0.7; // angle du bec (radians, y vers le bas) : ~40° vers le haut-droit

/**
 * Contour d'un trait calligraphique.
 * @param pts   tracé [[x,y]…]
 * @param o.w   largeur maximale
 * @param o.kind 'pen' | 'brush'
 * @param o.seed graine du tremblé
 * @param o.smooth itérations de Chaikin (0 = garder les angles)
 * @param o.taperIn / o.taperOut part du tracé consacrée à l'attaque / à la fin
 * @param o.min  largeur minimale relative (plume : le trait le plus fin)
 */
export function outline(pts, {
  w = 2, kind = 'pen', seed = 1, smooth = 1, taperIn, taperOut, min, wobble = 0,
} = {}) {
  if (!pts || pts.length < 2) return [];
  const src = smooth ? chaikin(pts, smooth) : pts;
  const L = length(src);
  if (L < 1e-3) return [];
  const step = Math.max(0.35, Math.min(w * 0.45, L / 6));
  const P = resample(src, step);
  const n = P.length;
  if (n < 2) return [];
  const brush = kind === 'brush';
  const tIn = taperIn ?? (brush ? 0.12 : 0.07);
  const tOut = taperOut ?? (brush ? 0.32 : 0.12);
  const lo = min ?? (brush ? 0.08 : 0.3);
  const left = []; const right = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const t = s / L;
    const a = P[Math.max(0, i - 1)]; const b = P[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0]; let dy = b[1] - a[1];
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl; dy /= dl;
    let width;
    if (brush) {
      // Appui au départ, corps qui respire, queue effilée.
      const press = 0.62 + 0.5 * sstep(0, tIn, t) - 0.22 * sstep(tIn, tIn + 0.25, t);
      const tail = 1 - sstep(1 - tOut, 1, t) * (1 - lo);
      width = w * press * tail * (1 + 0.14 * wave(s / Math.max(1, w), seed));
    } else {
      const theta = Math.atan2(dy, dx);
      const nib = lo + (1 - lo) * Math.abs(Math.sin(theta - NIB));
      const ends = Math.min(sstep(0, tIn, t) * 0.55 + 0.45, 1 - sstep(1 - tOut, 1, t) * 0.55);
      width = w * nib * ends * (1 + 0.06 * wave(s / Math.max(1, w), seed));
    }
    const half = Math.max(0.12, width / 2);
    const j = wobble ? wobble * w * wave(s * 0.6 / Math.max(1, w), seed + 3) : 0;
    const cx = P[i][0] - dy * j; const cy = P[i][1] + dx * j;
    left.push([cx - dy * half, cy + dx * half]);
    right.push([cx + dy * half, cy - dx * half]);
  }
  return left.concat(right.reverse());
}

// Tache d'encre irrégulière (points de mousse, feuillages, sceaux).
export function blob(x, y, r, seed = 1, stretch = 1, angle = 0) {
  const pts = [];
  const N = 9;
  const ca = Math.cos(angle); const sa = Math.sin(angle);
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    const rr = r * (0.82 + 0.3 * (0.5 + 0.5 * Math.sin(seed * 12.9898 + k * 78.233)));
    const px = Math.cos(a) * rr * stretch; const py = Math.sin(a) * rr;
    pts.push([x + px * ca - py * sa, y + px * sa + py * ca]);
  }
  return pts;
}

// Découpe un tracé en tirets [[pts]…] (le premier commence plein).
export function dashes(pts, dash, gap) {
  const P = resample(pts, Math.max(0.5, Math.min(dash, gap) / 4));
  const out = [];
  let cur = [P[0]];
  let on = true;
  let acc = 0;
  for (let i = 1; i < P.length; i++) {
    acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (on) cur.push(P[i]);
    if (acc >= (on ? dash : gap)) {
      if (on && cur.length > 1) out.push(cur);
      on = !on;
      acc = 0;
      cur = [P[i]];
    }
  }
  if (on && cur.length > 1) out.push(cur);
  return out;
}

// Petits traits perpendiculaires à intervalle régulier (bornes de route).
export function ticks(pts, every, len) {
  const P = resample(pts, every);
  const out = [];
  for (let i = 1; i < P.length - 1; i++) {
    const [ax, ay] = P[i - 1]; const [bx, by] = P[i + 1];
    const dl = Math.hypot(bx - ax, by - ay) || 1;
    const nx = -(by - ay) / dl; const ny = (bx - ax) / dl;
    const [x, y] = P[i];
    out.push([[x - nx * len, y - ny * len], [x + nx * len, y + ny * len]]);
  }
  return out;
}

// Chemin SVG d'un polygone (aussi accepté par `new Path2D()`).
export function toD(poly) {
  if (!poly.length) return '';
  let d = `M${poly[0][0].toFixed(2)} ${poly[0][1].toFixed(2)}`;
  for (let i = 1; i < poly.length; i++) d += `L${poly[i][0].toFixed(2)} ${poly[i][1].toFixed(2)}`;
  return `${d}Z`;
}

// Remplit un polygone sur un contexte 2D.
export function fillPoly(ctx, poly) {
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  ctx.closePath();
  ctx.fill();
}

// Échantillonne une courbe de Bézier quadratique.
export function quad(p0, c, p1, n = 10) {
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n; const u = 1 - t;
    out.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]);
  }
  return out;
}
