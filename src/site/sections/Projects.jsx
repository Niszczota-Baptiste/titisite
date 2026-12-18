// « Développement » : les projets de code (applications, outils, expériences).
import { useEffect, useRef, useState } from 'react';
import { trackEvent } from '../../api/client';
import { Icon } from '../Icon';
import { useSite } from '../SiteContext';
import { SectionHead, SiteLink, countText } from './common';

function ProjectCard({ p, open, onToggle, highlight }) {
  const { t, tx, reduced } = useSite();
  const ref = useRef(null);
  useEffect(() => {
    if (!highlight) return undefined;
    const id = setTimeout(() => { if (ref.current) ref.current.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' }); }, 90);
    return () => clearTimeout(id);
  }, [highlight, reduced]);
  const detailsId = `pd-${p.id}`;
  const hasDetails = p.problem || p.solution || p.impact;
  const internal = p.demoMode === 'internal';
  const external = p.demoMode !== 'internal' && p.demoUrl;
  const tags = Array.isArray(p.tags) ? p.tags : [];
  return (
    <article ref={ref} className={`bn-card${highlight ? ' is-hl' : ''}`} aria-labelledby={`pt-${p.id}`}>
      <div className="bn-code" style={{ background: p.color || '#0a0d1e' }} aria-hidden="true">
        <span className="bn-code-c">// {p.type}</span>
        <span>{'{'}</span>
        <span>&nbsp;&nbsp;<i>title</i>: &quot;{p.title}&quot;</span>
        <span>&nbsp;&nbsp;<i>stack</i>: [{tags.slice(0, 2).join(', ')}]</span>
        <span>{'}'}</span>
        {p.wip && <em className="bn-code-wip">{t('wip')}</em>}
      </div>
      <h3 id={`pt-${p.id}`} className="bn-card-title">{p.title}</h3>
      <p className="bn-card-desc">{tx(p.desc)}</p>
      {tags.length > 0 && <ul className="bn-tags">{tags.map((x) => <li key={x}>{x}</li>)}</ul>}
      {hasDetails && (
        <>
          <button type="button" className="bn-more" aria-expanded={open} aria-controls={detailsId} onClick={onToggle}>
            <Icon name="chevron" size={14} className="bn-more-ic" />{open ? t('impactClose') : t('impactOpen')}
          </button>
          <div id={detailsId} className={`bn-details${open ? ' is-open' : ''}`} inert={open ? undefined : ''}>
            <div>
              {[['problem', p.problem], ['solution', p.solution], ['impact', p.impact]].filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="bn-detail"><p className="bn-detail-k">{t(k)}</p><p className="bn-detail-v">{tx(v)}</p></div>
              ))}
            </div>
          </div>
        </>
      )}
      {(internal || external || p.codeUrl) && (
        <div className="bn-card-links">
          {internal && (
            <SiteLink to={`/projects/${p.id}`} className="bn-btn bn-btn--ghost bn-btn--sm" onClick={() => trackEvent('project_view', p.title)}>
              {t('details')}<Icon name="arrow" size={14} />
            </SiteLink>
          )}
          {external && (
            <a className="bn-btn bn-btn--ghost bn-btn--sm" href={p.demoUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent('link_click', `demo:${p.title}`)}>
              {t('demo')}<Icon name="external" size={14} />
            </a>
          )}
          {p.codeUrl && (
            <a className="bn-btn bn-btn--ghost bn-btn--sm" href={p.codeUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent('link_click', `code:${p.title}`)}>
              {t('code')}<Icon name="external" size={14} />
            </a>
          )}
        </div>
      )}
    </article>
  );
}

export function ProjectsSection() {
  const { t, lang, data, focusProject, setFocusProject } = useSite();
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState({});
  const items = data.projects || [];
  const keys = ['all', 'web', 'mobile', 'experimental'];
  const labels = t('filters');
  // N'affiche que les filtres qui ont au moins un projet
  const present = keys.filter((k) => k === 'all' || items.some((p) => p.type === k));
  const vis = filter === 'all' ? items : items.filter((p) => p.type === filter);
  useEffect(() => {
    if (focusProject == null) return undefined;
    setFilter('all');
    setOpen((o) => ({ ...o, [focusProject]: true }));
    const id = setTimeout(() => setFocusProject(null), 4600);
    return () => clearTimeout(id);
  }, [focusProject, setFocusProject]);
  return (
    <section id="projects" className="bn-sec" aria-labelledby="h-proj">
      <SectionHead id="h-proj" title={t('projects')} sub={t('projectsSub')} />
      <div className="bn-filterbar">
        {present.length > 2 ? (
          <div className="bn-filters" role="group" aria-label={t('projects')}>
            {present.map((k) => (
              <button key={k} type="button" className="bn-fpill" aria-pressed={filter === k} onClick={() => setFilter(k)}>{labels[keys.indexOf(k)]}</button>
            ))}
          </div>
        ) : <span />}
        <span className="bn-count">{countText(t, lang, vis.length, 'nProject', 'nProjects')}</span>
      </div>
      <div className="bn-cards">
        {vis.map((p) => (
          <ProjectCard key={p.id} p={p} open={!!open[p.id]} highlight={focusProject === p.id}
            onToggle={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))} />
        ))}
      </div>
    </section>
  );
}
