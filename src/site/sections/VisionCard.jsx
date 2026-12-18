// La carte « Ma vision » : la citation, puis l'explication qui se déplie
// dessous. Purement présentationnelle (texte d'UNE langue + design) : la
// section Écriture la nourrit avec le document enregistré, l'admin
// (Écriture → Ma vision) avec son brouillon, pour un aperçu fidèle.
import { Fragment, useEffect, useId, useState } from 'react';
import { frTypo } from '../SiteContext';
import { Icon } from '../Icon';

const SITE_ACCENT = '#c9a8e8';

function rgbOf(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}
const toward = (c, t, k) => c.map((v, i) => Math.round(v + (t[i] - v) * k));
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const luminance = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

// Variables d'accent de la carte : la couleur choisie (ou celle du site),
// avec une encre lisible sur le fond — assombrie sur papier ou en plein jour,
// éclaircie la nuit si elle est trop sombre.
function accentVars(design, theme) {
  const custom = rgbOf(design.accent);
  if (!custom && design.surface !== 'papier') return undefined;
  const base = custom || rgbOf(SITE_ACCENT);
  let ink = base;
  if (design.surface === 'papier') ink = toward(base, [0, 0, 0], luminance(base) > 0.5 ? 0.55 : 0.3);
  else if (theme === 'day') ink = toward(base, [0, 0, 0], 0.35);
  else if (luminance(base) < 0.42) ink = toward(base, [255, 255, 255], 0.35);
  return {
    '--accent-rgb': base.join(', '),
    '--accent-ink': hex(ink),
    '--accent-ink-rgb': ink.join(', '),
  };
}

// Emblèmes (64 × 64, tracés à l'encre d'accent). `is-dash` : pointillé,
// `is-faint` : trait estompé, `is-fill` : pastille pleine.
const EMBLEMS = {
  chemin: (
    <>
      <path className="is-dash" d="M6 58 C 22 52, 30 44, 26 36 S 30 20, 46 14" />
      <circle className="is-fill" cx="50" cy="12" r="4" />
      <path className="is-faint" d="M2 40 L14 30 L22 36 L34 24 L46 34 L56 28 L62 32" />
    </>
  ),
  plume: (
    <>
      <path d="M52 5 C 38 11, 25 26, 17 49" />
      <path d="M52 5 C 55 19, 45 33, 25 41" />
      <path className="is-faint" d="M52 5 C 41 8, 28 20, 22 38" />
      <path className="is-faint" d="M44 14 L33 26 M40 21 L29 31" />
      <circle className="is-fill" cx="16" cy="51" r="2.6" />
      <path className="is-dash" d="M6 59 C 18 54, 28 60, 40 56 S 54 54, 60 57" />
    </>
  ),
  livre: (
    <>
      <path d="M32 20 C 24 15, 14 15, 7 18 L7 50 C 14 47, 24 47, 32 52 Z" />
      <path d="M32 20 C 40 15, 50 15, 57 18 L57 50 C 50 47, 40 47, 32 52 Z" />
      <path className="is-faint" d="M12 26 C 17 24, 22 24, 27 26 M12 32 C 17 30, 22 30, 27 32 M12 38 C 17 36, 22 36, 27 38" />
      <path className="is-faint" d="M37 26 C 42 24, 47 24, 52 26 M37 32 C 42 30, 47 30, 52 32" />
      <path className="is-dash" d="M32 14 C 30 10, 34 7, 33 3" />
      <circle className="is-fill" cx="44" cy="40" r="2.6" />
    </>
  ),
  boussole: (
    <>
      <circle className="is-dash" cx="32" cy="32" r="25" />
      <path className="is-faint" d="M32 3 L32 9 M32 55 L32 61 M3 32 L9 32 M55 32 L61 32" />
      <path d="M32 11 L37.5 32 L32 53 L26.5 32 Z" />
      <path className="is-faint" d="M17 17 L29 29 M47 47 L35 35 M47 17 L35 29 M17 47 L29 35" />
      <circle className="is-fill" cx="32" cy="32" r="3.2" />
    </>
  ),
  horizon: (
    <>
      <path d="M3 42 L61 42" />
      <path d="M17 42 A 15 15 0 0 1 47 42" />
      <path className="is-faint" d="M32 12 L32 19 M13 20 L18 25 M51 20 L46 25 M6 32 L12 33.5 M58 32 L52 33.5" />
      <path className="is-dash" d="M11 50 L53 50" />
      <path className="is-faint" d="M19 56 L45 56" />
      <circle className="is-fill" cx="32" cy="35" r="3" />
    </>
  ),
};

export function VisionEmblem({ name }) {
  const shape = EMBLEMS[name];
  if (!shape) return null;
  return (
    <svg className="bn-wv-path" viewBox="0 0 64 64" aria-hidden="true" focusable="false">{shape}</svg>
  );
}

// `text` : textes d'une langue (forme de vision.js#defaultVisionText),
// `design` : forme de vision.js#VISION_DEFAULT_DESIGN.
export function VisionCard({ text, design, lang = 'fr', theme = 'night', ready = true }) {
  const fx = (s) => (lang === 'fr' && s ? frTypo(s) : s || '');
  const full = design.mode !== 'quote';
  const [open, setOpen] = useState(!!design.defaultOpen);
  useEffect(() => { setOpen(!!design.defaultOpen); }, [design.defaultOpen]);
  const id = useId();
  const isOpen = full && open;
  const steps = (text.steps || []).filter((s) => s.k || s.t || s.p);
  const cycle = (text.cycle || []).filter(Boolean);
  const showTitle = design.showTitle && text.title;
  const showIntro = design.showIntro && text.intro;
  const showCycle = design.showCycle && cycle.length > 0;
  const showOutro = design.showOutro && text.outro;

  const cls = [
    'bn-wv', 'glass',
    `bn-wv--${design.surface}`,
    design.align === 'centre' && 'bn-wv--centre',
    design.quoteSize === 'grand' && 'bn-wv--grand',
    design.emblem === 'aucun' && 'bn-wv--noemblem',
    !full && 'bn-wv--quote',
    isOpen && 'is-open',
  ].filter(Boolean).join(' ');

  return (
    <div className={cls} style={accentVars(design, theme)} data-ready={ready ? 'true' : 'false'}>
      <div className="bn-wv-head">
        <VisionEmblem name={design.emblem} />
        <div className="bn-wv-q">
          <p className="bn-kicker">{fx(text.kicker)}</p>
          <blockquote><p>{fx(text.quote)}</p></blockquote>
          {text.signature && <p className="bn-wv-sign">— {fx(text.signature)}</p>}
        </div>
        {full && (
          <button type="button" className="bn-btn bn-btn--ghost bn-btn--sm bn-wv-toggle" aria-expanded={isOpen} aria-controls={id}
            onClick={() => setOpen((o) => !o)}>
            {fx(isOpen ? text.close : text.open)}<Icon name="chevronDown" size={15} className="bn-wv-chev" />
          </button>
        )}
      </div>
      {full && (
        <div id={id} className="bn-wv-body" role="region" aria-label={fx(text.title || text.kicker)}>
          <div className="bn-wv-inner">
            <div className="bn-wv-pad">
              {showTitle && <h3 className="bn-wv-title">{fx(text.title)}</h3>}
              {showIntro && <p className="bn-wv-intro">{fx(text.intro)}</p>}
              {steps.length > 0 && (
                <ol className={`bn-wv-steps bn-wv-steps--${design.steps}${design.showNumbers ? '' : ' bn-wv-steps--nonum'}`}>
                  {steps.map((s, i) => (
                    <li key={i}>
                      {design.showNumbers && <span className="bn-wv-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>}
                      {s.k && <p className="bn-wv-k">{fx(s.k)}</p>}
                      {s.t && <h4 className="bn-wv-t">{fx(s.t)}</h4>}
                      {s.p && <p className="bn-wv-p">{fx(s.p)}</p>}
                    </li>
                  ))}
                </ol>
              )}
              {showCycle && (
                <div className="bn-wv-cycle">
                  {text.cycleLabel && <p className="bn-kicker">{fx(text.cycleLabel)}</p>}
                  <ol>
                    {cycle.map((c, i) => (
                      <Fragment key={i}>
                        <li>{fx(c)}</li>
                        {i < cycle.length - 1 && <Icon name="arrow" size={14} className="bn-wv-arrow" />}
                      </Fragment>
                    ))}
                    <Icon name="arrow" size={14} className="bn-wv-arrow bn-wv-loop" />
                  </ol>
                </div>
              )}
              {showOutro && <p className="bn-wv-outro">{fx(text.outro)}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
