const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Does a zone match the current search/category filters?
export function zoneMatches(zone, search, category) {
  if (category && zone.category !== category) return false;
  if (!search.trim()) return true;
  const hay = norm([zone.title, zone.subtitle, zone.description, zone.category, ...(zone.tags || [])].join(' '));
  return norm(search).split(/\s+/).every((w) => hay.includes(w));
}

// Search + category filters + view toggles (2D/3D, day/night) + contextual
// stats, overlaid on the map — small paper slips, like notes pinned on it.
export function MapHud({
  th, zones, matching, search, setSearch, category, setCategory, compact,
  mode, setMode, dayMode, setDayMode,
}) {
  const { chip, inkSoft, rubric, line, night } = th.ui;
  const categories = [...new Set(zones.map((z) => z.category).filter(Boolean))];
  const totalMin = zones.reduce((n, z) => n + (z.stats?.readingMin || 0), 0);
  const note = { ...chip(false), cursor: 'default', fontSize: 12, padding: '4px 10px', pointerEvents: 'none' };

  return (
    <>
      <div style={{
        position: 'absolute', top: 14, left: 14, zIndex: 20,
        display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 'calc(100% - 28px)',
      }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Chercher un lieu…"
          aria-label="Rechercher une zone sur la carte"
          className="bn-map-search"
          style={{
            ...chip(false), cursor: 'text', width: compact ? 180 : 230, fontSize: 13.5,
            padding: '8px 12px', outline: 'none',
          }}
          onFocus={(e) => { e.target.style.borderColor = rubric; }}
          onBlur={(e) => { e.target.style.borderColor = line; }}
        />
        {categories.length > 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxWidth: 360 }}>
            {categories.map((c) => {
              const on = category === c;
              return (
                <button type="button"
                  key={c}
                  onClick={() => setCategory(on ? '' : c)}
                  aria-pressed={on}
                  style={{ ...chip(on), fontSize: 12, padding: '3px 10px' }}
                >{c}</button>
              );
            })}
          </div>
        )}
        {(search || category) && (
          <p style={{ ...note, width: 'fit-content', margin: 0 }}>
            {matching} / {zones.length} lieu{zones.length > 1 ? 'x' : ''}
          </p>
        )}
      </div>

      <div style={{ position: 'absolute', top: 14, right: 14, zIndex: 20, display: 'flex', gap: 6 }}>
        <div style={{ display: 'flex', boxShadow: chip().boxShadow, borderRadius: th.ui.radius }}>
          {[['3d', 'Relief'], ['2d', 'Carte']].map(([m, label], i) => (
            <button type="button"
              key={m}
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              style={{
                ...chip(mode === m), boxShadow: 'none', fontSize: 13, padding: '6px 13px',
                borderRadius: i ? `0 ${th.ui.radius}px ${th.ui.radius}px 0` : `${th.ui.radius}px 0 0 ${th.ui.radius}px`, marginLeft: i ? -1 : 0,
              }}
            >{label}</button>
          ))}
        </div>
        {mode === '3d' && (
          <button type="button"
            onClick={() => setDayMode(!dayMode)}
            aria-pressed={dayMode}
            aria-label={dayMode ? 'Passer en mode nuit' : 'Passer en mode jour'}
            title={dayMode ? night.on : night.off}
            style={{ ...chip(false), fontStyle: 'normal', fontSize: 14, width: 34, padding: 0 }}
          >{dayMode ? '☾' : '☀'}</button>
        )}
      </div>

      {!compact && (
        <div style={{ ...note, position: 'absolute', bottom: 14, left: 14, zIndex: 20 }}>
          {zones.length} lieu{zones.length > 1 ? 'x' : ''}{totalMin > 0 ? ` · ≈ ${totalMin} min de lecture` : ''}
        </div>
      )}

      {mode === '3d' && (
        <div style={{ ...note, position: 'absolute', bottom: 14, right: 14, zIndex: 20, fontSize: 11.5, color: inkSoft }}>
          {compact ? 'glisser · pincer pour zoomer' : 'glisser pour tourner · molette pour zoomer'}
        </div>
      )}
    </>
  );
}
