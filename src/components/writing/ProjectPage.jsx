import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, trackClick } from '../../api/client';
import { usePageMeta } from '../../hooks/usePageMeta';
import { useReveal } from '../../hooks/useReveal';
import { AmbientEffect } from './AmbientEffect';
import { WorldAtlas } from './map/WorldAtlas';
import { WritingWorldMap } from './map/WorldMap';
import { Icon } from '../../site/Icon';
import { firstReadable, lastRead } from './tree';
import { WritingLibrary } from './WritingLibrary';
import { Avatar, hexToRgb } from './tokens';
import { NotFound, ReaderNav, ReaderShell, loadingStyle } from './shell';

// A project landing page (/projets/ecriture/:project): the universe's books +
// its own characters and glossary ("atelier"). Scoped — a new project gets its
// own characters and lexicon.
export function ProjectPage() {
  const { project: slug } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  usePageMeta(project ? project.title : null, project ? (project.subtitle || project.description || '') : null);
  useReveal();
  const goWriting = useCallback((to) => { trackClick(to, 'writing_nav'); navigate(to); }, [navigate]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.ecriture.project(slug).then(
      (p) => { if (alive) { setProject(p); setLoading(false); } },
      () => { if (alive) { setProject(null); setLoading(false); } },
    );
    return () => { alive = false; };
  }, [slug]);

  if (loading) {
    return <ReaderShell><ReaderNav crumbs={[{ label: '…' }]} /><div style={loadingStyle}>Chargement…</div></ReaderShell>;
  }
  if (!project) {
    return <ReaderShell><ReaderNav crumbs={[{ label: '404' }]} /><NotFound label="Univers introuvable" onBack={() => goWriting('/projets/ecriture')} backLabel="← Tous les univers" /></ReaderShell>;
  }

  const acc = project.accentColor || '#c9a8e8';
  const rgb = hexToRgb(acc) || '201,168,232';
  const start = firstReadable(project.entries);
  const resume = lastRead(slug, project.entries);
  const go = resume || start;
  const hasMap = project.worldmaps?.length > 0 || project.map?.zones?.length > 0;
  const jump = (id) => (e) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const goLink = (to) => (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); goWriting(to);
  };

  return (
    <ReaderShell>
      <AmbientEffect effect={project.ambientEffect} accent={acc} />
      <ReaderNav crumbs={[{ label: project.title }]} />
      <div style={{ maxWidth: 1180, margin: '0 auto', padding: 'clamp(40px,7vh,84px) clamp(16px,5vw,56px) 120px' }}>
        <header style={{ marginBottom: 48 }}>
          <p style={{ fontFamily: "'Space Mono',monospace", fontSize: 11, color: `rgba(${rgb},0.75)`, letterSpacing: '2px', textTransform: 'uppercase', marginBottom: 14 }}>
            Univers
          </p>
          <h1 style={{ fontFamily: "'Georgia',serif", fontSize: 'clamp(36px,5.5vw,64px)', fontWeight: 700, color: '#ede8f8', letterSpacing: '-1.5px', lineHeight: 1.05, marginBottom: 12 }}>
            {project.title}
            {project.titleKr && <span style={{ display: 'block', fontSize: '0.42em', color: `rgba(${rgb},0.75)`, fontFamily: "'Noto Sans KR','Inter',sans-serif", marginTop: 10 }}>{project.titleKr}</span>}
          </h1>
          {project.subtitle && <p style={{ fontFamily: "'Inter',sans-serif", fontSize: 16, color: 'rgba(180,170,200,0.75)', lineHeight: 1.7, maxWidth: 620 }}>{project.subtitle}</p>}
          {project.description && <p style={{ fontFamily: "'Inter',sans-serif", fontSize: 14, color: 'rgba(160,150,185,0.7)', lineHeight: 1.8, maxWidth: 620, marginTop: 12, fontStyle: 'italic' }}>{project.description}</p>}
          <nav className="bn-wjump" aria-label="Dans cet univers">
            {go && (
              <a href={`/projets/ecriture/${slug}/${go.slug}`} onClick={goLink(`/projets/ecriture/${slug}/${go.slug}`)} className="bn-btn bn-btn--accent bn-btn--sm" title={go.title}>
                <Icon name="book" size={15} /><span className="bn-lib-go">{resume ? 'Reprendre' : 'Commencer la lecture'} · {go.title}</span>
              </a>
            )}
            {resume && start && start.slug !== resume.slug && (
              <a href={`/projets/ecriture/${slug}/${start.slug}`} onClick={goLink(`/projets/ecriture/${slug}/${start.slug}`)} className="bn-btn bn-btn--ghost bn-btn--sm" title={start.title}>
                <span className="bn-lib-go">Depuis le début · {start.title}</span>
              </a>
            )}
            {go && <span className="bn-wjump-sep" aria-hidden="true" />}
            <a href="#u-livres" onClick={jump('u-livres')} className="bn-fpill">Livres</a>
            {hasMap && <a href="#u-carte" onClick={jump('u-carte')} className="bn-fpill">Carte</a>}
            {!!project.characters.length && <a href="#u-persos" onClick={jump('u-persos')} className="bn-fpill">Personnages</a>}
            {!!project.glossary.length && <a href="#u-lexique" onClick={jump('u-lexique')} className="bn-fpill">Lexique</a>}
          </nav>
        </header>

        <section id="u-livres" style={{ marginBottom: 64, scrollMarginTop: 90 }}>
          <Heading rgb={rgb}>Livres</Heading>
          <WritingLibrary
            works={project.entries}
            accentHex={acc}
            emptyHint="Aucun contenu publié pour le moment."
            cardTo={(b) => `/projets/ecriture/${slug}/${b.slug}`}
          />
        </section>

        {project.worldmaps?.length > 0 ? (
          <section id="u-carte" style={{ marginBottom: 64, scrollMarginTop: 90 }}>
            <Heading rgb={rgb}>Carte du monde</Heading>
            <WorldAtlas
              worldmaps={project.worldmaps}
              accent={acc}
              characters={project.characters}
              glossary={project.glossary}
              onNavigate={goWriting}
            />
          </section>
        ) : project.map?.zones?.length > 0 && (
          // Legacy project-level voxel map (pre « monde → cité » hierarchy).
          <section id="u-carte" style={{ marginBottom: 64, scrollMarginTop: 90 }}>
            <Heading rgb={rgb}>Carte du monde</Heading>
            <WritingWorldMap
              map={project.map}
              accent={acc}
              seed={project.id}
              characters={project.characters}
              glossary={project.glossary}
              onNavigate={goWriting}
            />
          </section>
        )}

        {!!project.characters.length && (
          <>
            <Heading id="u-persos" rgb={rgb} style={{ marginTop: 72 }}>Personnages</Heading>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 14 }}>
              {project.characters.map((c) => (
                <button type="button"
                  key={c.id}
                  onClick={() => goWriting(`/projets/ecriture/${slug}/personnages/${c.slug}`)}
                  style={{ display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', background: 'rgba(14,9,28,0.72)', border: `1px solid rgba(${rgb},0.18)`, borderRadius: 14, padding: 14, cursor: 'pointer', transition: 'all 0.2s' }}
                  onMouseEnter={(e) => { e.currentTarget.style.borderColor = `rgba(${rgb},0.5)`; e.currentTarget.style.transform = 'translateY(-2px)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.borderColor = `rgba(${rgb},0.18)`; e.currentTarget.style.transform = 'none'; }}
                >
                  <Avatar character={c} rgb={rgb} size={48} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontFamily: "'Space Grotesk',sans-serif", fontSize: 15, fontWeight: 700, color: '#ede8f8' }}>{c.name}</span>
                    {c.role && <span style={{ display: 'block', fontFamily: "'Inter',sans-serif", fontSize: 12, color: 'rgba(180,170,200,0.65)' }}>{c.role}</span>}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {!!project.glossary.length && (
          <>
            <Heading id="u-lexique" rgb={rgb} style={{ marginTop: 72 }}>Lexique</Heading>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 12 }}>
              {project.glossary.map((g) => (
                <div key={g.id} style={{ background: 'rgba(14,9,28,0.6)', border: `1px solid rgba(${rgb},0.16)`, borderRadius: 12, padding: '14px 16px' }}>
                  <p style={{ fontFamily: "'Noto Sans KR','Inter',sans-serif", fontSize: 18, fontWeight: 700, color: `rgb(${rgb})`, marginBottom: 2 }}>{g.termKr}</p>
                  <p style={{ fontFamily: "'Inter',sans-serif", fontSize: 13, fontStyle: 'italic', color: 'rgba(214,206,230,0.85)' }}>{g.romanization}</p>
                  {g.meaning && <p style={{ fontFamily: "'Inter',sans-serif", fontSize: 12.5, color: 'rgba(180,170,200,0.7)', marginTop: 4 }}>{g.meaning}</p>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </ReaderShell>
  );
}

function Heading({ id, children, rgb, style }) {
  return (
    <h2 id={id} style={{ scrollMarginTop: 90, fontFamily: "'Space Grotesk',sans-serif", fontSize: 14, fontWeight: 700, color: `rgba(${rgb},0.85)`, letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 20, ...style }}>
      <span style={{ color: `rgba(${rgb},0.4)` }}># </span>{children}
    </h2>
  );
}
