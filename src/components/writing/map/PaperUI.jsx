import { INK_CSS, INK_SOFT, RUBRIC_CSS, SERIF, card } from './paper';

// Fiche d'aperçu d'un lieu au survol, sur papier — la même en 2D, sur
// l'atlas et dans la scène 3D.
export function PlaceCard({ zone, hint, style }) {
  return (
    <div style={{ ...card, width: 230, padding: '11px 14px 12px', textAlign: 'left', pointerEvents: 'none', ...style }}>
      {zone.category && (
        <p style={{ fontFamily: SERIF, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: RUBRIC_CSS, margin: '0 0 3px' }}>{zone.category}</p>
      )}
      <p style={{ fontFamily: SERIF, fontSize: 16, fontWeight: 700, color: INK_CSS, margin: 0, lineHeight: 1.2 }}>{zone.title}</p>
      {zone.description && (
        <p style={{
          fontFamily: SERIF, fontStyle: 'italic', fontSize: 12.5, lineHeight: 1.45, color: INK_SOFT,
          margin: '5px 0 0', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        }}>{zone.description}</p>
      )}
      {zone.stats && (zone.stats.chapters > 0 || zone.stats.readingMin > 0) && (
        <p style={{ fontFamily: SERIF, fontSize: 11, color: INK_SOFT, margin: '6px 0 0' }}>
          {zone.stats.chapters > 0 && `${zone.stats.chapters} chapitre${zone.stats.chapters > 1 ? 's' : ''}`}
          {zone.stats.chapters > 0 && zone.stats.readingMin > 0 && ' · '}
          {zone.stats.readingMin > 0 && `${zone.stats.readingMin} min de lecture`}
        </p>
      )}
      {hint && <p style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 11, color: RUBRIC_CSS, margin: '6px 0 0' }}>{hint}</p>}
    </div>
  );
}
