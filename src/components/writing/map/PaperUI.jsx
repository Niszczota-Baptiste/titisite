import { glyph } from './glyphs';

// Petites pièces d'interface des cartes, dessinées selon la charte (`th`,
// voir paper.js#mapTheme) : la fiche d'aperçu d'un lieu et le dessin à
// l'encre d'un bâtiment ou d'un repère.

// Fiche d'aperçu d'un lieu au survol — la même en 2D, sur l'atlas et dans
// la scène 3D.
export function PlaceCard({ th, zone, hint, style }) {
  const ui = th.ui;
  return (
    <div style={{ ...ui.card, width: 230, padding: '11px 14px 12px', textAlign: 'left', pointerEvents: 'none', ...style }}>
      {zone.category && (
        <p style={{ fontFamily: ui.serif, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: ui.rubric, margin: '0 0 3px' }}>{zone.category}</p>
      )}
      <p style={{ fontFamily: ui.serif, fontSize: 16, fontWeight: 700, color: ui.ink, margin: 0, lineHeight: 1.2 }}>{zone.title}</p>
      {zone.description && (
        <p style={{
          fontFamily: ui.serif, fontStyle: ui.italic ? 'italic' : 'normal', fontSize: 12.5, lineHeight: 1.45, color: ui.inkSoft,
          margin: '5px 0 0', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        }}>{zone.description}</p>
      )}
      {zone.stats && (zone.stats.chapters > 0 || zone.stats.readingMin > 0) && (
        <p style={{ fontFamily: ui.serif, fontSize: 11, color: ui.inkSoft, margin: '6px 0 0' }}>
          {zone.stats.chapters > 0 && `${zone.stats.chapters} chapitre${zone.stats.chapters > 1 ? 's' : ''}`}
          {zone.stats.chapters > 0 && zone.stats.readingMin > 0 && ' · '}
          {zone.stats.readingMin > 0 && `${zone.stats.readingMin} min de lecture`}
        </p>
      )}
      {hint && <p style={{ fontFamily: ui.serif, fontStyle: ui.italic ? 'italic' : 'normal', fontSize: 11, color: ui.rubric, margin: '6px 0 0' }}>{hint}</p>}
    </div>
  );
}

// Dessin d'un lieu (cadre 100×100, sol en bas) : lavis puis encre ; l'encre
// passe au rouge quand le lieu est survolé ou choisi. Un halo de papier le
// détache du relief dessiné dessous.
export function Glyph({ th, name, lit = false, size = 44, style }) {
  const g = glyph(name, th);
  const ui = th.ui;
  return (
    <svg
      viewBox="0 0 100 100" width={size} height={size} aria-hidden focusable="false"
      style={{
        display: 'block', overflow: 'visible',
        filter: `drop-shadow(0 0 1.2px ${ui.paper}) drop-shadow(0 0 2.5px ${ui.paper})`,
        transition: 'transform 0.18s', transform: lit ? 'scale(1.1)' : 'none', transformOrigin: '50% 90%',
        ...style,
      }}
    >
      {g.fills.map((f, i) => <path key={i} d={f.d} fill={f.color} fillOpacity={f.a} />)}
      <path d={g.ink} fill={lit ? ui.rubric : ui.ink} />
      {g.paperInk && <path d={g.paperInk} fill={ui.paper} />}
    </svg>
  );
}
