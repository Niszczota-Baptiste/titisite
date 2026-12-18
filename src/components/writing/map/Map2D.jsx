import { useEffect, useMemo, useRef } from 'react';
import { hexToRgb } from '../tokens';
import { hexRgb, reliefColors, reliefField, reliefRes, waterTints } from './relief';
import { buildWorld } from './terrain';

// 2D map, generated from the exact same world grids as the 3D view
// (terrain.js and relief.js are three-free, so this mode never loads the 3D
// chunk). The public map is a smooth shaded relief (paintRelief); the admin
// brush editor keeps the per-cell painter (paintWorld) for precise editing.
// Zones are crisp DOM buttons on top — clickable, hoverable, accessible.

const shadeHex = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.min(255, Math.max(0, Math.round(v * f)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
};

// CSS color of one terrain cell (shared by the full and partial painters).
function cellColor(world, i, j) {
  const { grid, height, biome, beach, path, bridge, waterLevel, terrain } = world;
  const idx = j * grid + i;
  const h = height[idx];
  if (h < waterLevel) {
    // Depth-shaded water; bridges drawn as planks.
    if (bridge[idx]) return '#8a6844';
    return shadeHex(terrain.waterColor || '#1d4e6e', h > 0 ? 0.95 : 0.7);
  }
  const b = terrain.biomes[biome[idx]] || terrain.biomes.plaines;
  let base = b.top;
  if (beach[idx]) base = '#d8c084';
  if (path[idx]) base = '#9c8f7a';
  // NW relief shading, the classic in-game map trick.
  const hNW = (i < 1 || j < 1) ? 0 : height[(j - 1) * grid + (i - 1)];
  const rel = h - hNW;
  const f = (0.95 + ((i * 7 + j * 13) % 5) * 0.02) * (rel > 0 ? 1.12 : rel < 0 ? 0.82 : 1);
  return shadeHex(base, f);
}

// Repaint just a cell rectangle on an already-painted canvas — the brush
// editor calls this per stroke instead of redrawing the whole world.
export function paintWorldRegion(canvas, world, { px = 1, i0 = 0, j0 = 0, i1 = 0, j1 = 0 } = {}) {
  const ctx = canvas.getContext('2d');
  const G = world.grid;
  for (let j = Math.max(0, j0); j <= Math.min(G - 1, j1); j++) {
    for (let i = Math.max(0, i0); i <= Math.min(G - 1, i1); i++) {
      ctx.fillStyle = cellColor(world, i, j);
      ctx.fillRect(i * px, j * px, px, px);
    }
  }
}

export function paintWorld(canvas, world, accent, { routes = true, px = 6, zones = null } = {}) {
  canvas.width = world.grid * px;
  canvas.height = world.grid * px;
  const ctx = canvas.getContext('2d');
  const { grid } = world;

  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      ctx.fillStyle = cellColor(world, i, j);
      ctx.fillRect(i * px, j * px, px, px);
    }
  }

  const toPx = ([x, z]) => [(x + grid / 2) * px, (z + grid / 2) * px];

  // Territories: tinted area + dashed border, owned by a POI (capital/city).
  if (zones) {
    for (const z of zones) {
      const t = z.territory;
      if (!t || !Array.isArray(t.points) || t.points.length < 3) continue;
      const color = t.color || accent;
      ctx.beginPath();
      t.points.forEach((pt, i) => (i ? ctx.lineTo(...toPx(pt)) : ctx.moveTo(...toPx(pt))));
      ctx.closePath();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, px * 0.6);
      ctx.setLineDash([px * 2, px * 1.4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }

  if (!routes) return;

  // Luminous 'arc' connections, dashed polylines through their waypoints.
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  for (const r of world.routes) {
    if (r.style !== 'arc' || r.points.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(...toPx(r.points[0]));
    for (let k = 1; k < r.points.length; k++) ctx.lineTo(...toPx(r.points[k]));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Shaded relief, the public 2D style: smoothed heights (relief.js), soft
// hillshade lit from the north-west, contour lines, water shaded by depth
// with a foam line on the shore, a light vignette. Painted once at the relief
// resolution, then upscaled with smoothing — no pixels.
export function paintRelief(canvas, world, accent, { routes = true, px = 8, zones = null, res } = {}) {
  const { grid, waterLevel: W, bridge } = world;
  // Atlas (grandes cartes-mondes) : relief plus fondu, estompage plus doux,
  // pas de plateaux sous les lieux (aucun bâtiment n'y repose).
  const atlas = grid > 160;
  const field = atlas
    ? reliefField(world, { res: res || reliefRes(grid, 1024), smooth: 1.8, passes: 3 })
    : reliefField(world, { res: res || reliefRes(grid, 256), zones: zones || [] });
  const colors = reliefColors(world, field);
  const { n, R, h } = field;
  const tint = waterTints(world.terrain.waterColor || '#2a6a95');
  const plank = hexRgb('#8a6844');

  const img = new ImageData(n, n);
  const d = img.data;
  const L = [-0.62, 0.62, -0.48];
  const ll = Math.hypot(...L);
  const E = atlas ? 0.9 : 1.5; // vertical exaggeration of the hillshade
  for (let v = 0; v < n; v++) {
    for (let u = 0; u < n; u++) {
      const i = v * n + u;
      const hl = h[i];
      let c0 = colors[i * 3]; let c1 = colors[i * 3 + 1]; let c2 = colors[i * 3 + 2];
      const depth = W - hl;
      const onBridge = depth > 0 && bridge[Math.floor(v / R) * grid + Math.floor(u / R)];
      // Rive anticrénelée : terre et eau calculées toutes deux près du bord,
      // puis fondues (a = part d'eau) — plus de contour en escalier.
      const a = onBridge ? 0 : sstep(-0.1, 0.1, depth);
      let l0 = c0; let l1 = c1; let l2 = c2;
      if (onBridge) {
        [l0, l1, l2] = plank;
      } else if (a < 1) {
        const hr = h[v * n + Math.min(n - 1, u + 1)]; const hlft = h[v * n + Math.max(0, u - 1)];
        const hd = h[Math.min(n - 1, v + 1) * n + u]; const hu = h[Math.max(0, v - 1) * n + u];
        const gx = (hr - hlft) * R / 2 * E; const gz = (hd - hu) * R / 2 * E;
        const nl = Math.hypot(gx, 1, gz);
        const dot = Math.max(0, (-gx * L[0] + L[1] - gz * L[2]) / (nl * ll));
        // Estompage atténué sur la grève : pas d'anneau sombre autour des côtes.
        const shade = 1 + (Math.min(1.25, 0.55 + 0.45 * (dot / (L[1] / ll)) ** 1.1) - 1) * sstep(W - 0.1, W + 0.7, hl);
        l0 *= shade; l1 *= shade; l2 *= shade;
        // Courbes de niveau, anticrénelées : distance au niveau le plus proche
        // rapportée à la pente. Niveaux aux demi-unités : les replats (hauteurs
        // entières des cases) n'en portent jamais, seules les pentes.
        if (R >= 2 && hl > W + 0.8) {
          const f = hl + 0.5 - Math.floor(hl + 0.5);
          const dist = Math.min(f, 1 - f);
          const grad = Math.hypot(hr - hlft, hd - hu) / 2;
          if (grad > 0.004) {
            const line = (1 - sstep(0.4, 1.5, dist / grad)) * 0.17;
            l0 *= 1 - line; l1 *= 1 - line; l2 *= 1 - line * 0.9;
          }
        }
      }
      if (a > 0) {
        const dd = Math.max(0, depth);
        const k = sstep(0, 2.6, dd);
        const see = 0.45 * (1 - Math.min(1, dd / 0.9)); // fond visible près du bord
        let w0 = (tint.shallow[0] + (tint.deep[0] - tint.shallow[0]) * k) * (1 - see) + c0 * see;
        let w1 = (tint.shallow[1] + (tint.deep[1] - tint.shallow[1]) * k) * (1 - see) + c1 * see;
        let w2 = (tint.shallow[2] + (tint.deep[2] - tint.shallow[2]) * k) * (1 - see) + c2 * see;
        const foam = (1 - sstep(0, 0.5, dd)) * 0.55;
        w0 += (tint.foam[0] - w0) * foam; w1 += (tint.foam[1] - w1) * foam; w2 += (tint.foam[2] - w2) * foam;
        l0 += (w0 - l0) * a; l1 += (w1 - l1) * a; l2 += (w2 - l2) * a;
      }
      c0 = l0; c1 = l1; c2 = l2;
      d[i * 4] = Math.min(255, c0 * 255);
      d[i * 4 + 1] = Math.min(255, c1 * 255);
      d[i * 4 + 2] = Math.min(255, c2 * 255);
      d[i * 4 + 3] = 255;
    }
  }

  const P = Math.max(px, R);
  const S = grid * P;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const src = document.createElement('canvas');
  src.width = n; src.height = n;
  src.getContext('2d').putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, S, S);

  // Vignette douce : le regard reste au centre de la carte.
  const vg = ctx.createRadialGradient(S / 2, S / 2, S * 0.32, S / 2, S / 2, S * 0.74);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(4,8,20,0.38)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, S, S);

  const toPx = ([x, z]) => [(x + grid / 2) * P, (z + grid / 2) * P];
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (zones) {
    for (const z of zones) {
      const t = z.territory;
      if (!t || !Array.isArray(t.points) || t.points.length < 3) continue;
      const color = t.color || accent;
      ctx.beginPath();
      t.points.forEach((pt, k) => (k ? ctx.lineTo(...toPx(pt)) : ctx.moveTo(...toPx(pt))));
      ctx.closePath();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, P * 0.35);
      ctx.setLineDash([P * 1.6, P * 1.2]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }
  if (!routes) return;
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = Math.max(1.5, P * 0.28);
  ctx.setLineDash([P * 0.9, P * 0.8]);
  for (const r of world.routes) {
    if (r.style !== 'arc' || r.points.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(...toPx(r.points[0]));
    for (let k = 1; k < r.points.length; k++) ctx.lineTo(...toPx(r.points[k]));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

export function Map2D({
  map, zones, accent, hoveredId, selectedId, dimmedIds, onHover, onSelect,
}) {
  const canvas = useRef(null);
  const rgb = hexToRgb(accent) || '201,168,232';
  const world = useMemo(() => buildWorld(map.terrain, map.biome, zones), [map.terrain, map.biome, zones]);

  useEffect(() => {
    if (canvas.current) paintRelief(canvas.current, world, accent, { px: 12, zones });
  }, [world, accent, zones]);

  // World x/z → percentage position inside the square canvas box.
  const G = world.grid;
  const pos = (x, z) => ({ left: `${((x + G / 2) / G) * 100}%`, top: `${((z + G / 2) / G) * 100}%` });

  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'relative', height: '100%', aspectRatio: '1', maxWidth: '100%' }}>
        <canvas
          ref={canvas}
          aria-hidden
          style={{
            width: '100%', height: '100%', display: 'block', borderRadius: 16,
            boxShadow: '0 30px 60px -30px rgba(0,0,0,0.7)',
          }}
        />
        {zones.map((z) => {
          const dimmed = dimmedIds.has(z.id);
          const lit = hoveredId === z.id || selectedId === z.id;
          return (
            <button type="button"
              key={z.id}
              onClick={() => onSelect(z.id)}
              onMouseEnter={() => !dimmed && onHover(z.id)}
              onMouseLeave={() => onHover(null)}
              aria-label={`${z.title}${z.category ? ` (${z.category})` : ''}`}
              style={{
                position: 'absolute', ...pos(z.x, z.z), transform: 'translate(-50%, -50%)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                background: 'none', border: 'none', cursor: dimmed ? 'default' : 'pointer',
                opacity: dimmed ? 0.3 : 1, padding: 4, transition: 'opacity 0.25s',
              }}
            >
              <span style={{
                width: lit ? 15 : 11, height: lit ? 15 : 11, transform: 'rotate(45deg)',
                background: selectedId === z.id ? accent : 'rgba(11,6,32,0.9)',
                border: `2px solid ${accent}`, borderRadius: 2,
                boxShadow: lit ? `0 0 12px rgba(${rgb},0.9)` : `0 0 6px rgba(0,0,0,0.6)`,
                transition: 'all 0.15s',
              }} />
              <span style={{
                fontFamily: "'Space Mono',monospace", fontSize: 10, whiteSpace: 'nowrap',
                color: lit ? accent : '#ede8f8', background: 'rgba(8,5,20,0.75)',
                border: `1px solid rgba(${rgb},${lit ? 0.55 : 0.18})`,
                borderRadius: 6, padding: '1px 6px',
                textShadow: '0 1px 6px rgba(0,0,0,0.9)',
              }}>{z.title}</span>
            </button>
          );
        })}

        {/* Quick preview of the hovered zone, same content as the 3D card */}
        {hoveredId != null && selectedId == null && (() => {
          const z = zones.find((x) => x.id === hoveredId);
          if (!z || dimmedIds.has(z.id)) return null;
          return (
            <div style={{
              position: 'absolute', ...pos(z.x, z.z), transform: 'translate(-50%, -130%)',
              width: 220, pointerEvents: 'none', zIndex: 5,
              background: 'rgba(11,6,32,0.94)', border: `1px solid rgba(${rgb},0.45)`,
              borderRadius: 12, padding: '11px 13px', boxShadow: '0 18px 48px rgba(0,0,0,0.6)', textAlign: 'left',
            }}>
              {z.category && <p style={{ fontFamily: "'Space Mono',monospace", fontSize: 9, letterSpacing: '1.5px', textTransform: 'uppercase', color: `rgba(${rgb},0.85)`, margin: '0 0 4px' }}>{z.category}</p>}
              <p style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: 14, fontWeight: 700, color: '#ede8f8', margin: 0 }}>{z.title}</p>
              {z.description && (
                <p style={{ fontFamily: "'Inter',sans-serif", fontSize: 11.5, lineHeight: 1.5, color: 'rgba(200,192,216,0.85)', margin: '5px 0 0', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{z.description}</p>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
