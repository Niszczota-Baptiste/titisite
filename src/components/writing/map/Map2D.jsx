import { useEffect, useMemo, useRef } from 'react';
import { BUILDING_GLYPH } from './glyphs';
import { themeOf } from './paper';
import { paintParchment } from './parchment';
import { Glyph, PlaceCard } from './PaperUI';
import { buildWorld } from './terrain';

// 2D map, generated from the exact same world grids as the 3D view
// (terrain.js and relief.js are three-free, so this mode never loads the 3D
// chunk). The public map is drawn like a map in a book, in the map's chosen
// style — European parchment or Korean hanji (parchment.js, paper.js); the
// admin brush editor keeps the per-cell painter (paintWorld) for precise
// editing. Zones are crisp DOM buttons on top — each one an ink drawing of
// its building (glyphs.js) — clickable, hoverable, accessible.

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

export function Map2D({
  map, zones, hoveredId, selectedId, dimmedIds, onHover, onSelect,
}) {
  const canvas = useRef(null);
  const world = useMemo(() => buildWorld(map.terrain, map.biome, zones), [map.terrain, map.biome, zones]);
  const th = themeOf(world.terrain);

  useEffect(() => {
    if (canvas.current) paintParchment(canvas.current, world, { px: 16, zones });
  }, [world, zones]);

  // World x/z → percentage position inside the square canvas box.
  const G = world.grid;
  const pos = (x, z) => ({ left: `${((x + G / 2) / G) * 100}%`, top: `${((z + G / 2) / G) * 100}%` });

  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px 0' }}>
      {/* La feuille posée sur le bureau */}
      <div style={{ position: 'relative', height: '100%', aspectRatio: '1', maxWidth: '100%' }}>
        <canvas
          ref={canvas}
          aria-hidden
          style={{
            width: '100%', height: '100%', display: 'block', borderRadius: th.key === 'coree' ? 1 : 3,
            boxShadow: '0 2px 3px rgba(0,0,0,0.35), 0 26px 60px -18px rgba(0,0,0,0.75)',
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
                position: 'absolute', ...pos(z.x, z.z), transform: 'translate(-50%, -40px)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: th.key === 'coree' ? 5 : 1,
                background: 'none', border: 'none', cursor: dimmed ? 'default' : 'pointer',
                opacity: dimmed ? 0.3 : 1, padding: 2, transition: 'opacity 0.25s',
                zIndex: lit ? 3 : 1,
              }}
            >
              <Glyph th={th} name={BUILDING_GLYPH[z.building] || 'tour'} lit={lit} size={44} />
              <span style={th.ui.label(lit, 13.5)}>{z.title}</span>
            </button>
          );
        })}

        {/* Quick preview of the hovered zone, same content as the 3D card */}
        {hoveredId != null && selectedId == null && (() => {
          const z = zones.find((x) => x.id === hoveredId);
          if (!z || dimmedIds.has(z.id)) return null;
          return <PlaceCard th={th} zone={z} style={{ position: 'absolute', ...pos(z.x, z.z), transform: 'translate(-50%, calc(-100% - 48px))', zIndex: 5 }} />;
        })()}
      </div>
    </div>
  );
}
