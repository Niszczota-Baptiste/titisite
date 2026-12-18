import { useEffect, useRef } from 'react';
import { renderMarkdown } from '../markdown';

const fmtEpoch = (s) => new Date(s * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// Detail side panel of the selected zone. Plain DOM overlaid on the canvas;
// Markdown goes through the in-house XSS-safe renderer, so [[perso:…]] and
// {{kr:…}} tokens work on the map too.
export function ZonePanel({ th, zone, characters, glossary, onClose, onNavigate }) {
  const panel = useRef(null);
  const ui = th.ui;
  const { serif: SERIF, ink: INK_CSS, inkSoft: INK_SOFT, paper: PAPER_CSS, rubric: RUBRIC_CSS } = ui;
  const ital = ui.italic ? 'italic' : 'normal';

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [zone.id, onClose]);

  const open = () => {
    if (!zone.link) return;
    if (zone.link.startsWith('/')) onNavigate(zone.link);
    else window.open(zone.link, '_blank', 'noopener');
  };

  const meta = { fontFamily: SERIF, fontSize: 12, color: INK_SOFT };

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-label={`Détail de la zone ${zone.title}`}
      style={{
        position: 'absolute', top: 0, right: 0, bottom: 0, zIndex: 30,
        width: 'min(390px, 100%)', overflowY: 'auto', outline: 'none',
        background: ui.panelBg,
        borderLeft: `1px solid ${ui.line}`,
        boxShadow: '-18px 0 40px rgba(20,12,5,0.45)',
        color: INK_CSS,
        animation: 'wmap-slide-in 0.32s cubic-bezier(0.22,1,0.36,1)',
      }}
    >
      <style>{'@keyframes wmap-slide-in { from { transform: translateX(40px); opacity: 0; } to { transform: none; opacity: 1; } }'}</style>
      <button type="button"
        onClick={onClose}
        aria-label="Fermer le panneau"
        style={{
          position: 'absolute', top: 12, right: 12, zIndex: 2, width: 30, height: 30,
          background: PAPER_CSS, border: `1px solid ${ui.line}`, borderRadius: ui.cartouche ? 2 : '50%',
          color: INK_CSS, cursor: 'pointer', fontSize: 14, lineHeight: 1,
        }}
      >✕</button>

      {zone.coverImage && (
        <div style={{ padding: '18px 22px 0' }}>
          <img
            src={zone.coverImage} alt="" loading="lazy"
            style={{
              width: '100%', height: 160, objectFit: 'cover', display: 'block',
              border: `1px solid ${ui.line}`, padding: 4, background: PAPER_CSS,
              filter: ui.imgFilter,
            }}
          />
        </div>
      )}

      <div style={{ padding: '22px 24px 30px' }}>
        {zone.category && (
          <p style={{ fontFamily: SERIF, fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: RUBRIC_CSS, marginBottom: 6 }}>
            {zone.category}
          </p>
        )}
        <h3 style={{ fontFamily: SERIF, fontSize: 27, fontWeight: 700, color: INK_CSS, letterSpacing: '-0.3px', lineHeight: 1.15, marginBottom: 4 }}>
          {zone.title}
        </h3>
        {zone.subtitle && (
          <p style={{ fontFamily: SERIF, fontStyle: ital, fontSize: 15, color: INK_SOFT, marginBottom: 10 }}>{zone.subtitle}</p>
        )}
        <div aria-hidden style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0 14px', color: ui.line }}>
          <span style={{ flex: 1, height: 1, background: 'currentColor' }} />
          <span style={{ fontFamily: SERIF, fontSize: 12, color: ui.cartouche ? RUBRIC_CSS : 'inherit' }}>{ui.divider}</span>
          <span style={{ flex: 1, height: 1, background: 'currentColor' }} />
        </div>
        {(zone.date || zone.stats?.updatedAt) && (
          <p style={{ ...meta, fontStyle: ital, marginBottom: 12 }}>
            {zone.date || `Mis à jour le ${fmtEpoch(zone.stats.updatedAt)}`}
          </p>
        )}

        {zone.tags.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {zone.tags.map((t) => (
              <span key={t} style={{ ...meta, fontStyle: ital, color: INK_CSS, border: `1px solid ${ui.line}`, borderRadius: ui.radius, padding: '2px 8px' }}>{t}</span>
            ))}
          </div>
        )}

        {zone.stats && (zone.stats.chapters > 0 || zone.stats.words > 0) && (
          <p style={{ ...meta, marginBottom: 16 }}>
            {[
              zone.stats.chapters > 0 && `${zone.stats.chapters} chapitre${zone.stats.chapters > 1 ? 's' : ''}`,
              zone.stats.words > 0 && `${zone.stats.words.toLocaleString('fr-FR')} mots`,
              zone.stats.readingMin > 0 && `≈ ${zone.stats.readingMin} min de lecture`,
            ].filter(Boolean).join(' · ')}
          </p>
        )}

        {zone.description && (
          <p style={{ fontFamily: SERIF, fontSize: 15, lineHeight: 1.7, color: INK_CSS, marginBottom: 14 }}>
            {zone.description}
          </p>
        )}

        {zone.content && (
          <div style={{ fontFamily: SERIF, fontSize: 15, lineHeight: 1.7, color: INK_CSS, marginBottom: 18 }}>
            {renderMarkdown(zone.content, { accent: RUBRIC_CSS, ink: INK_CSS, characters, glossary })}
          </div>
        )}

        {zone.link && (
          <button type="button"
            onClick={open}
            style={{
              width: '100%', background: INK_CSS, border: `1px solid ${INK_CSS}`,
              color: PAPER_CSS, borderRadius: ui.radius, padding: '11px 16px', cursor: 'pointer',
              fontFamily: SERIF, fontStyle: ital, fontSize: 15, transition: 'background 0.2s',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = RUBRIC_CSS; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = INK_CSS; }}
          >
            {zone.link.startsWith('/') ? 'Explorer ce lieu →' : 'Ouvrir le lien ↗'}
          </button>
        )}
      </div>
    </aside>
  );
}
