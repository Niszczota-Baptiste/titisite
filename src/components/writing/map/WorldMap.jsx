import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { themeOf } from './paper';
import { Map2D } from './Map2D';
import { MapHud, zoneMatches } from './MapHud';
import { ZonePanel } from './ZonePanel';

// three.js + fiber + drei live in this chunk only — loaded when the 3D mode
// actually scrolls into view, never as part of the main bundle. The 2D mode
// (Map2D) is pure canvas/DOM and ships with the page.
const MapScene = lazy(() => import('./Scene'));

const MODE_KEY = 'titisite-map-mode';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Heuristic render quality: small screens and low-core devices get fewer
// decor, smaller shadow maps and a capped devicePixelRatio.
function detectQuality(isMobile) {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  return isMobile || cores <= 4 ? 'low' : 'high';
}

// Public world map of a writing project. `map` is the `{ biome, terrain,
// zones }` payload of /api/ecriture/:project; characters/glossary feed the
// Markdown tokens inside zone contents.
export function WritingWorldMap({ map, accent, characters = [], glossary = [], onNavigate }) {
  const isMobile = useIsMobile(720);
  const container = useRef(null);
  const [visible, setVisible] = useState(false);
  const [hoveredId, setHoveredId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  // La page en plein jour par défaut ; la bougie est un choix du lecteur.
  const [dayMode, setDayMode] = useState(true);
  const [mode, setModeState] = useState(() => {
    try { return localStorage.getItem(MODE_KEY) === '2d' ? '2d' : '3d'; } catch { return '3d'; }
  });
  const setMode = (m) => {
    setModeState(m);
    try { localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ }
  };

  const zones = map.zones;
  // Charte de la carte (européenne ou coréenne), choisie dans l'admin.
  const th = themeOf(map.terrain);

  // Lazy mount: the WebGL context (and the three.js chunk) only spin up when
  // the map approaches the viewport.
  useEffect(() => {
    if (visible || !container.current || typeof IntersectionObserver === 'undefined') {
      if (!visible && typeof IntersectionObserver === 'undefined') setVisible(true);
      return undefined;
    }
    const obs = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) setVisible(true); },
      { rootMargin: '300px' },
    );
    obs.observe(container.current);
    return () => obs.disconnect();
  }, [visible]);

  const dimmedIds = useMemo(() => {
    if (!search.trim() && !category) return new Set();
    return new Set(zones.filter((z) => !zoneMatches(z, search, category)).map((z) => z.id));
  }, [zones, search, category]);

  const matching = zones.length - dimmedIds.size;
  const selected = selectedId != null ? zones.find((z) => z.id === selectedId) : null;
  const quality = useMemo(() => detectQuality(isMobile), [isMobile]);

  return (
    <div
      ref={container}
      role="region"
      aria-label="Carte interactive du monde"
      style={{
        position: 'relative', overflow: 'hidden', borderRadius: 14,
        height: isMobile ? 'min(74vh, 560px)' : 'clamp(440px, 64vh, 700px)',
        border: `1px solid ${th.ui.deskEdge}`,
        background: th.ui.desk,
        boxShadow: '0 24px 80px rgba(0,0,0,0.5)',
      }}
    >
      {mode === '3d' && visible && (
        <Suspense fallback={<Loading th={th} />}>
          <MapScene
            zones={zones}
            biomeKey={map.biome}
            terrain={map.terrain}
            accent={accent}
            quality={quality}
            intro={!prefersReducedMotion()}
            dayMode={dayMode}
            hoveredId={hoveredId}
            selectedId={selectedId}
            dimmedIds={dimmedIds}
            onHover={setHoveredId}
            onSelect={setSelectedId}
          />
        </Suspense>
      )}
      {mode === '3d' && !visible && <Loading th={th} />}
      {mode === '2d' && (
        <Map2D
          map={map}
          zones={zones}
          hoveredId={hoveredId}
          selectedId={selectedId}
          dimmedIds={dimmedIds}
          onHover={setHoveredId}
          onSelect={setSelectedId}
        />
      )}

      <MapHud
        th={th}
        zones={zones}
        matching={matching}
        search={search}
        setSearch={setSearch}
        category={category}
        setCategory={setCategory}
        compact={isMobile}
        mode={mode}
        setMode={setMode}
        dayMode={dayMode}
        setDayMode={setDayMode}
      />

      {selected && (
        <ZonePanel
          th={th}
          zone={selected}
          characters={characters}
          glossary={glossary}
          onClose={() => setSelectedId(null)}
          onNavigate={onNavigate}
        />
      )}

      {/* Screen-reader / keyboard fallback: every zone reachable without WebGL */}
      <nav aria-label="Zones de la carte" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>
        <ul>
          {zones.map((z) => (
            <li key={z.id}>
              <button type="button" onClick={() => setSelectedId(z.id)}>{z.title}{z.category ? ` (${z.category})` : ''}</button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function Loading({ th }) {
  const { paper, serif, loading } = th.ui;
  return (
    <div style={{
      position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', gap: 12,
    }}>
      <div style={{
        width: 34, height: 34, borderRadius: '50%',
        border: `2px solid ${paper}2e`, borderTopColor: paper,
        animation: 'wmap-spin 0.9s linear infinite',
      }} />
      <style>{'@keyframes wmap-spin { to { transform: rotate(360deg); } }'}</style>
      <p style={{ fontFamily: serif, fontStyle: 'italic', fontSize: 13, color: paper, opacity: 0.7 }}>
        {loading}
      </p>
    </div>
  );
}
