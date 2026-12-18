// Accueil : la couverture (pluie de mots + les deux portes), la vision posée
// sur son paysage, et ce qui est en chantier en ce moment.
import { useState } from 'react';
import { WordRain } from '../fx';
import { Icon } from '../Icon';
import { PAGES } from '../routes';
import { useSite } from '../SiteContext';
import { ACCENT, VISION_QUOTE } from '../strings';
import { GlitchText, ProgressRing, SiteLink, currentJob, sinceOf } from './common';

function Door({ kind, grow, onHover, onLeave }) {
  const { t, tx, data, worlds } = useSite();
  const hire = kind === 'hire';
  const job = currentJob(data.experience);
  const title = t(hire ? 'hireTitle' : 'createTitle');
  const cta = t(hire ? 'hireCta' : 'createCta');
  const meta = hire
    ? [job && [t('metaRole'), `${tx(job.role)} · ${job.company}`], job && sinceOf(job) && [t('metaSince'), sinceOf(job)]].filter(Boolean)
    : [
      [t('metaProjects'), String((data.projects || []).length)],
      worlds && worlds.length > 0 && [t('metaWorlds'), String(worlds.length)],
      [t('metaTracks'), String((data.tracks || []).length)],
    ].filter(Boolean);
  const path = hire ? PAGES.profil.path : PAGES.creations.path;
  return (
    <SiteLink to={path} className={`bn-door bn-door--${kind}`} style={{ flexGrow: grow }} aria-label={`${title}. ${cta}`}
      onMouseEnter={onHover} onMouseLeave={onLeave} onFocus={onHover} onBlur={onLeave}>
      <span className="bn-door-top">
        <span className="bn-door-ic"><Icon name={hire ? 'route' : 'sparkle'} size={20} /></span>
        <span className="bn-door-title">{title}</span>
      </span>
      <span className="bn-door-text">{t(hire ? 'hireText' : 'createText')}</span>
      <span className="bn-door-meta">
        {meta.map(([k, v]) => <span key={k}><small>{k}</small><b>{v}</b></span>)}
      </span>
      <span className="bn-door-cta">{cta}<Icon name="arrow" size={16} /></span>
    </SiteLink>
  );
}

function Doors() {
  const { t } = useSite();
  const [hover, setHover] = useState(null);
  const split = hover === 'hire' ? [60, 40] : hover === 'create' ? [40, 60] : [50, 50];
  return (
    <div className="bn-doors" style={{ '--a': split[0] }}>
      <Door kind="hire" grow={split[0]} onHover={() => setHover('hire')} onLeave={() => setHover(null)} />
      <span className="bn-split" aria-hidden="true">{split[0]}<i>/</i>{split[1]}</span>
      <span className="sr-only">{t('splitLabel', { a: 50, b: 50 })}</span>
      <Door kind="create" grow={split[1]} onHover={() => setHover('create')} onLeave={() => setHover(null)} />
    </div>
  );
}

export function Hero() {
  const { t, tx, reduced, paused, theme, data } = useSite();
  const job = currentJob(data.experience);
  return (
    <section className="bn-hero" aria-labelledby="bn-hero-t">
      <WordRain theme={theme} accentRgb={ACCENT.rgb} inkRgb={ACCENT.inkRgb} still={reduced} paused={paused} />
      <div className="bn-hero-veil" aria-hidden="true" />
      <div className="bn-hero-in">
        <div className="bn-hero-text">
          <p className="bn-hero-greet">{t('greeting')}</p>
          <h1 id="bn-hero-t" className="bn-hero-name">
            <span>Niszczota</span>
            <span><GlitchText text="Baptiste" /><b className="bn-dot-accent">.</b></span>
          </h1>
          <p className="bn-hero-tagline">{t('tagline')}</p>
          {job && <p className="bn-hero-role">{tx(job.role)} · {job.company}</p>}
        </div>
        <Doors />
      </div>
    </section>
  );
}

// ── Vision : « une direction, pas une destination » ───────────────────────
// La citation est posée sur le paysage : l'horizon (la perfection), le chemin
// pointillé qui y mène, et les crêtes des montagnes (les paysages).

const LAND = (() => {
  const W = 1600; const H = 600; const HZ = 330; const VX = 800;
  function ridge(base, amp, f1, f2, p1, p2, k, vx, vw) {
    const pts = [];
    for (let x = 0; x <= W; x += 10) {
      const valley = 1 - Math.exp(-(((x - vx) / vw) ** 2));
      const a = (1 - Math.abs(Math.sin(x * f1 + p1))) ** k;
      const b = (1 - Math.abs(Math.sin(x * f2 + p2))) ** k;
      pts.push([x, base - amp * (0.12 + 0.88 * valley) * (0.62 * a + 0.38 * b)]);
    }
    const line = `M${pts.map((p) => `${p[0]} ${p[1].toFixed(1)}`).join(' L')}`;
    let top = H;
    pts.forEach((p) => { if (p[1] < top) top = p[1]; });
    return { line, fill: `${line} L${W} ${H} L0 ${H} Z`, top };
  }
  return {
    W, H, HZ, VX,
    layers: [
      ridge(HZ + 2, 150, 0.0062, 0.017, 0.5, 1.4, 1.7, VX, 150),
      ridge(452, 112, 0.0048, 0.014, 2.0, 0.3, 1.55, 780, 190),
      ridge(572, 112, 0.0035, 0.01, 0.8, 2.5, 1.4, 740, 240),
    ],
    trail: `M690 600 C 742 572, 790 548, 774 508 S 736 452, 778 414 S 800 360, ${VX} ${HZ}`,
  };
})();

function Landscape() {
  const L = LAND;
  const ink = { stopColor: 'var(--accent-ink)' };
  return (
    <div className="bn-land" aria-hidden="true">
      <svg viewBox={`0 0 ${L.W} ${L.H}`} preserveAspectRatio="xMidYMax slice" focusable="false">
        <defs>
          <linearGradient id="bn-hz" x1="0" y1="0" x2={L.W} y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={ink} stopOpacity="0" />
            <stop offset={L.VX / L.W} style={ink} stopOpacity=".9" />
            <stop offset="1" style={ink} stopOpacity="0" />
          </linearGradient>
          {L.layers.map((l, i) => (
            <linearGradient key={i} id={`bn-rg${i}`} x1="0" y1={l.top} x2="0" y2={l.top + 150} gradientUnits="userSpaceOnUse">
              <stop offset="0" style={ink} stopOpacity={[0.2, 0.16, 0.13][i]} />
              <stop offset="1" style={ink} stopOpacity="0" />
            </linearGradient>
          ))}
          <radialGradient id="bn-vpg">
            <stop offset="0" style={ink} stopOpacity=".6" />
            <stop offset="1" style={ink} stopOpacity="0" />
          </radialGradient>
        </defs>
        <line x1="0" y1={L.HZ} x2={L.W} y2={L.HZ} stroke="url(#bn-hz)" strokeWidth="1.3" />
        {L.layers.map((l, i) => (
          <g key={i}>
            <path d={l.fill} fill={`url(#bn-rg${i})`} />
            <path d={l.line} className="bn-ridge" style={{ strokeOpacity: [0.42, 0.58, 0.74][i], strokeWidth: [1, 1.25, 1.5][i] }} />
          </g>
        ))}
        <path d={L.trail} className="bn-trail" />
        <circle cx={L.VX} cy={L.HZ} r="34" fill="url(#bn-vpg)" />
        <circle cx={L.VX} cy={L.HZ} r="3.6" className="bn-vp" />
      </svg>
    </div>
  );
}

export function VisionSection() {
  const { t, tx } = useSite();
  return (
    <section id="vision" className="bn-sec bn-visio" aria-labelledby="h-vision">
      <Landscape />
      <h2 id="h-vision" className="bn-kicker">{t('vision')}</h2>
      <figure className="bn-quote">
        <blockquote><p>{tx(VISION_QUOTE)}</p></blockquote>
        <figcaption>— Baptiste Niszczota</figcaption>
      </figure>
    </section>
  );
}

export function NowStrip() {
  const { t, tx, goSection, data } = useSite();
  const c = (data.currently || [])[0];
  if (!c) return null;
  return (
    <section id="now" className="bn-now bn-sec glass" aria-labelledby="bn-now-t">
      <p className="bn-now-k"><span className="bn-live" aria-hidden="true" />{t('nowLabel')}</p>
      <div className="bn-now-b">
        <h2 id="bn-now-t" className="bn-now-title">{c.title}</h2>
        <p className="bn-now-text">{tx(c.desc)}</p>
      </div>
      <ProgressRing value={c.progress} size={58} />
      <a href="/creations/current" className="bn-btn bn-btn--ghost bn-btn--sm" onClick={(e) => { e.preventDefault(); goSection('current', 'creations'); }}>
        {t('seeProject')}<Icon name="arrow" size={15} />
      </a>
    </section>
  );
}
