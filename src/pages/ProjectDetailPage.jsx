import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, trackEvent } from '../api/client';
import { PhotoLightbox } from '../components/photos/shared';
import { projects as defaultProjects } from '../data/projects';
import { usePageMeta } from '../hooks/usePageMeta';
import { SubHeader } from '../site/Chrome';
import { Icon } from '../site/Icon';
import { SiteLink } from '../site/sections/common';
import { SiteFrame } from '../site/SiteFrame';
import { useSite } from '../site/SiteContext';
import { ACCENT } from '../site/strings';

// Page d'un projet de développement, pensée comme une vitrine : ce que fait le
// produit, ses chiffres, le besoin auquel il répond, ses écrans, puis l'appel
// à me contacter. Dans le cadre du site public (barre, recherche, pied de
// page) et dans ses deux thèmes.
export default function ProjectDetailPage() {
  return (
    <SiteFrame page="creations" mood="projects">
      <ProjectDetail />
    </SiteFrame>
  );
}

const TYPE_KEY = { web: 'pdTypeWeb', mobile: 'pdTypeMobile', experimental: 'pdTypeExp' };
const ACC = { hex: ACCENT.hex, rgb: ACCENT.rgb };

function techList(project) {
  if (Array.isArray(project.tech) && project.tech.length) return project.tech.filter((x) => x && x.name);
  return (project.tags || []).map((name) => ({ name }));
}

function hostOf(url) {
  try { return new URL(url).host.replace(/^www\./, ''); } catch { return ''; }
}

function DetailBar({ title }) {
  const { t } = useSite();
  return <SubHeader crumbs={[{ label: t('projects'), to: '/creations/projects' }, { label: title }]} />;
}

function ProjectDetail() {
  const { id } = useParams();
  const { t, tx, lang } = useSite();
  const [project, setProject] = useState(null);
  const [all, setAll] = useState([]);
  const [loading, setLoading] = useState(true);
  const [shot, setShot] = useState(-1);

  usePageMeta(project ? project.title : null, project ? (project.tagline || tx(project.desc) || '') : null);

  useEffect(() => {
    let cancelled = false;
    window.scrollTo(0, 0);
    setShot(-1);
    const pick = (rows) => {
      if (cancelled) return;
      const items = rows?.length ? rows : defaultProjects;
      setAll(items);
      setProject(items.find((p) => String(p.id) === String(id)) ?? null);
      setLoading(false);
    };
    api.list('projects').then(pick, () => pick(defaultProjects));
    return () => { cancelled = true; };
  }, [id]);

  if (loading) {
    return (
      <>
        <DetailBar title="…" />
        <p className="bn-muted bn-center" style={{ padding: '22vh 0' }}>{t('loading')}</p>
      </>
    );
  }
  if (!project) {
    return (
      <>
        <DetailBar title="404" />
        <div className="bn-pd-404">
          <p>{t('pdNotFound')}</p>
          <SiteLink to="/creations/projects" className="bn-btn bn-btn--ghost bn-btn--sm">{t('pdBack')}</SiteLink>
        </div>
      </>
    );
  }

  const p = project;
  const pick = (v) => (v && typeof v === 'object' ? (v[lang] || v.fr || '') : (v || ''));
  const desc = pick(p.desc);
  const lead = p.tagline || desc;
  const story = [
    ['pdNeed', pick(p.problem)],
    ['pdSolution', pick(p.solution)],
    ['pdResult', pick(p.impact)],
  ].filter(([, v]) => v);
  const tech = techList(p);
  const metrics = (p.metrics || []).filter((m) => m && (m.value || m.label));
  const highlights = (p.highlights || []).map((h) => (typeof h === 'string' ? h : pick(h))).filter((h) => h && h.trim());
  const screens = (p.screenshots || []).filter(Boolean);
  const mobile = p.type === 'mobile';
  const demoUrl = p.demoMode !== 'internal' && p.demoUrl ? p.demoUrl : '';
  const links = (p.links || []).filter((l) => l && l.url && l.label && l.label.trim());
  const others = all.filter((x) => String(x.id) !== String(id)).slice(0, 3);
  const facts = [
    [t('pdPlatform'), TYPE_KEY[p.type] ? t(TYPE_KEY[p.type]) : p.type],
    [t('pdYear'), p.year],
    [t('pdStatus'), p.status || (p.wip ? t('wip') : '')],
  ].filter(([, v]) => v);

  // Boutons de sortie : démo, code source, liens libres.
  const actions = () => (
    <>
      {demoUrl && (
        <a className="bn-btn bn-btn--accent" href={demoUrl} target="_blank" rel="noopener noreferrer"
          onClick={() => trackEvent('link_click', `demo:${p.title}`)}>
          {t('pdDemo')}<Icon name="external" size={15} />
        </a>
      )}
      {p.codeUrl && (
        <a className="bn-btn bn-btn--ghost" href={p.codeUrl} target="_blank" rel="noopener noreferrer"
          onClick={() => trackEvent('link_click', `code:${p.title}`)}>
          <Icon name="code" size={15} />{t('pdCode')}
        </a>
      )}
      {links.map((l) => (
        <a key={l.url} className="bn-btn bn-btn--ghost" href={l.url} target="_blank" rel="noopener noreferrer">
          {l.label}<Icon name="external" size={14} />
        </a>
      ))}
    </>
  );

  return (
    <>
      <DetailBar title={p.title} />
      <article className="bn-pd" aria-labelledby="pd-title">
        {/* ── Hero ── */}
        <header className="bn-pd-hero bn-wrap">
          <div className="bn-pd-intro">
            <p className="bn-pd-eyebrow">
              <span className="bn-pd-type"><Icon name={mobile ? 'phone' : 'code'} size={14} />{TYPE_KEY[p.type] ? t(TYPE_KEY[p.type]) : p.type}</span>
              {p.wip && <span className="bn-badge bn-badge--wip">{t('wip')}</span>}
              {p.status && !p.wip && <span className="bn-badge bn-badge--soft">{p.status}</span>}
            </p>
            <h1 id="pd-title" className="bn-pd-title">{p.title}</h1>
            {lead && <p className="bn-pd-lead">{lead}</p>}
            <div className="bn-pd-actions">
              {actions()}
              {!demoUrl && !p.codeUrl && !links.length && (
                <SiteLink to="/contact" className="bn-btn bn-btn--accent">{t('pdCtaBtn')}<Icon name="arrow" size={15} /></SiteLink>
              )}
            </div>
            {facts.length > 0 && (
              <dl className="bn-pd-facts">
                {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            )}
          </div>
          <Showcase project={p} screens={screens} demoUrl={demoUrl} onOpen={screens.length ? () => setShot(0) : null} />
        </header>

        {/* ── Chiffres clés ── */}
        {metrics.length > 0 && (
          <section className="bn-wrap bn-pd-sec" aria-label={t('pdFigures')}>
            <ul className="bn-pd-metrics">
              {metrics.map((m, i) => (
                <li key={`${m.label}-${i}`} style={m.color ? { '--mc': m.color } : undefined}>
                  <span className="bn-pd-metric-v">{m.value}</span>
                  <span className="bn-pd-metric-l">{m.label}</span>
                  {m.sub && <span className="bn-pd-metric-s">{m.sub}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ── Présentation + points forts ── */}
        {((p.tagline && desc) || highlights.length > 0) && (
          <section className="bn-wrap bn-pd-sec bn-pd-split" aria-labelledby="pd-overview">
            <div>
              <p className="bn-kicker">{t('pdOverview')}</p>
              <h2 id="pd-overview" className="bn-pd-h2">{p.title}</h2>
              {p.tagline && desc && <p className="bn-pd-text">{desc}</p>}
            </div>
            {highlights.length > 0 && (
              <div>
                <p className="bn-kicker">{t('pdHighlights')}</p>
                <ul className="bn-pd-checks">
                  {highlights.map((h) => <li key={h}><span aria-hidden="true"><Icon name="check" size={14} /></span>{h}</li>)}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* ── Du besoin au résultat ── */}
        {story.length > 0 && (
          <section className="bn-wrap bn-pd-sec" aria-labelledby="pd-story">
            <p className="bn-kicker">{t('pdStory')}</p>
            <h2 id="pd-story" className="sr-only">{t('pdStory')}</h2>
            <ol className="bn-pd-story">
              {story.map(([k, v], i) => (
                <li key={k}>
                  <span className="bn-pd-step">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{t(k)}</h3>
                  <p>{v}</p>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* ── Écrans ── */}
        {screens.length > 0 && (
          <section className="bn-wrap bn-pd-sec" aria-labelledby="pd-gallery">
            <p className="bn-kicker">{t('pdGallery')}</p>
            <h2 id="pd-gallery" className="sr-only">{t('pdGallery')}</h2>
            <div className={`bn-pd-gallery${mobile ? ' is-mobile' : ''}`}>
              {screens.map((url, i) => (
                <button key={url} type="button" className="bn-pd-screen" onClick={() => setShot(i)} aria-label={`${t('pdOpenShot')} ${i + 1}`}>
                  <img src={url} alt="" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* ── Technologies ── */}
        {tech.length > 0 && (
          <section className="bn-wrap bn-pd-sec" aria-labelledby="pd-stack">
            <p className="bn-kicker" id="pd-stack">{t('pdStack')}</p>
            <ul className="bn-pd-stack">
              {tech.map((x) => (
                <li key={x.name}><span style={x.color ? { background: x.color } : undefined} aria-hidden="true" />{x.name}</li>
              ))}
            </ul>
          </section>
        )}

        {/* ── Appel à l'action ── */}
        <section className="bn-wrap bn-pd-sec">
          <div className="bn-pd-cta glass">
            <div>
              <h2 className="bn-pd-cta-t">{t('pdCtaTitle')}</h2>
              <p className="bn-pd-cta-p">{t('pdCtaText')}</p>
            </div>
            <div className="bn-pd-actions">
              <SiteLink to="/contact" className="bn-btn bn-btn--solid">{t('pdCtaBtn')}<Icon name="arrow" size={15} /></SiteLink>
              {actions()}
            </div>
          </div>
        </section>

        {/* ── Autres projets ── */}
        {others.length > 0 && (
          <section className="bn-wrap bn-pd-sec" aria-labelledby="pd-others">
            <div className="bn-pd-others-h">
              <h2 id="pd-others" className="bn-pd-h2">{t('pdOthers')}</h2>
              <SiteLink to="/creations/projects" className="bn-textlink">{t('pdBack')}<Icon name="arrow" size={14} /></SiteLink>
            </div>
            <ul className="bn-pd-others">
              {others.map((o) => (
                <li key={o.id}>
                  <SiteLink to={`/projects/${o.id}`} className="bn-pd-other">
                    <span className="bn-pd-other-k">{TYPE_KEY[o.type] ? t(TYPE_KEY[o.type]) : o.type}</span>
                    <span className="bn-pd-other-t">{o.title}</span>
                    <span className="bn-pd-other-d">{o.tagline || pick(o.desc)}</span>
                    <Icon name="arrow" size={16} className="bn-pd-other-go" />
                  </SiteLink>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>

      {shot >= 0 && screens[shot] && (
        <PhotoLightbox
          photos={screens.map((url, i) => ({ url, alt: `${p.title} — ${i + 1}` }))}
          index={shot}
          setIndex={setShot}
          onClose={() => setShot(-1)}
          acc={ACC}
        />
      )}
    </>
  );
}

// L'aperçu du produit : l'image « hero » dans une fenêtre, sinon la première
// capture dans un téléphone (projet mobile) ou un navigateur, sinon une
// vignette au nom du projet.
function Showcase({ project, screens, demoUrl, onOpen }) {
  const hero = project.pageImageUrl || '';
  const first = screens[0] || '';
  const phone = !hero && first && project.type === 'mobile';
  const img = hero || first;
  const host = hostOf(demoUrl);
  const Wrap = onOpen ? 'button' : 'div';
  const wrapProps = onOpen ? { type: 'button', onClick: onOpen, 'aria-label': project.title } : {};

  if (phone) {
    return (
      <div className="bn-pd-show">
        <Wrap className="bn-pd-phone" {...wrapProps}>
          <img src={img} alt="" decoding="async" />
        </Wrap>
      </div>
    );
  }
  return (
    <div className="bn-pd-show">
      <Wrap className="bn-pd-window" {...wrapProps}>
        <span className="bn-pd-window-bar" aria-hidden="true">
          <i /><i /><i />
          {host && <span className="bn-pd-window-url"><Icon name="lock" size={11} />{host}</span>}
        </span>
        <span className="bn-pd-window-screen">
          {img ? <img src={img} alt="" decoding="async" /> : (
            <span className="bn-pd-ph" aria-hidden="true">
              <span className="bn-pd-ph-mark">{(project.title || '?').slice(0, 1)}</span>
              <span className="bn-pd-ph-t">{project.title}</span>
            </span>
          )}
        </span>
      </Wrap>
    </div>
  );
}
