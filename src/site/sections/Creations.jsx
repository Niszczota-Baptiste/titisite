// « Ce que je crée » : les trois piliers, les photographies et le projet en cours.
import { useState } from 'react';
import { PhotoCarousel } from '../../components/photos/PhotoCarousel';
import { PhotoGrid } from '../../components/photos/PhotoGrid';
import { PhotoLightbox } from '../../components/photos/shared';
import { i18n } from '../../data/i18n';
import { Icon, SECTION_ICONS } from '../Icon';
import { sectionPath } from '../routes';
import { useSite } from '../SiteContext';
import { ACCENT } from '../strings';
import { Dots, ProgressRing, SectionHead, SiteLink, countText } from './common';

const PILLAR_TEXT = { projects: 'pillarDev', ecriture: 'pillarWrite', music: 'pillarMusic' };

// Les trois façons de créer, en portes vers leur section
export function Pillars() {
  const { t, lang, data, worlds, pageSections, goSection } = useSite();
  const ids = (pageSections?.creations || []).filter((id) => PILLAR_TEXT[id]);
  if (ids.length < 2) return null;
  const books = (worlds || []).reduce((n, w) => n + (w.bookCount ?? (w.entries || []).length), 0);
  const count = {
    projects: countText(t, lang, (data.projects || []).length, 'nProject', 'nProjects'),
    ecriture: worlds && worlds.length ? countText(t, lang, books, 'nBook', 'nBooks') : '',
    music: `${(data.tracks || []).length} ${t('metaTracks').toLowerCase()}`,
  };
  return (
    <nav className="bn-pillars" aria-label={t('pillars')}>
      {ids.map((id) => (
        <a key={id} href={sectionPath('creations', id)} className={`bn-pillar bn-pillar--${id}`}
          onClick={(e) => { e.preventDefault(); goSection(id, 'creations'); }}>
          <span className="bn-pillar-top">
            <span className="bn-door-ic"><Icon name={SECTION_ICONS[id]} size={19} /></span>
            <span className="bn-pillar-count">{count[id]}</span>
          </span>
          <span className="bn-pillar-title">{t(id)}</span>
          <span className="bn-pillar-text">{t(PILLAR_TEXT[id])}</span>
          <span className="bn-pillar-go" aria-hidden="true"><Icon name="arrow" size={18} /></span>
        </a>
      ))}
    </nav>
  );
}

const ACC = { hex: ACCENT.hex, rgb: ACCENT.rgb, dim: '#8a60b0' };
const CAROUSEL_MAX = 12;

export function PhotosSection() {
  const { t, lang, data } = useSite();
  const items = data.photos || [];
  const [lightbox, setLightbox] = useState(-1);
  const carousel = items.slice(0, CAROUSEL_MAX);
  const oldT = i18n[lang] || i18n.fr;
  return (
    <section id="photos" className="bn-sec" aria-labelledby="h-photos">
      <SectionHead id="h-photos" title={t('photos')} sub={t('photosSub')} />
      {items.length === 0 ? (
        <p className="bn-photos-empty">{t('photosEmpty')}</p>
      ) : items.length < 3 ? (
        <PhotoGrid items={items} t={oldT} acc={ACC} />
      ) : (
        <>
          <PhotoCarousel photos={carousel} acc={ACC} onOpen={setLightbox} />
          <p className="bn-photos-hint" aria-hidden="true">{t('photosHint')}</p>
        </>
      )}
      {items.length > 0 && (
        <p className="bn-photos-more">
          <SiteLink to="/photos" className="bn-textlink">{t('photosAll')}<Icon name="arrow" size={14} /></SiteLink>
        </p>
      )}
      {lightbox >= 0 && carousel[lightbox] && (
        <PhotoLightbox photos={carousel} index={lightbox} setIndex={setLightbox} onClose={() => setLightbox(-1)} acc={ACC} />
      )}
    </section>
  );
}

export function CurrentSection() {
  const { t, tx, reduced, data } = useSite();
  const c = (data.currently || [])[0];
  if (!c) return null;
  return (
    <section id="current" className="bn-sec" aria-labelledby="h-current">
      <SectionHead id="h-current" title={t('current')} />
      <div className="bn-currently glass">
        <div className="bn-currently-b">
          <p className="bn-currently-k"><span className="bn-live" aria-hidden="true" />{t('inProgress')}<Dots reduced={reduced} /></p>
          <h3 className="bn-currently-t">{c.title}</h3>
          <p className="bn-currently-d">{tx(c.desc)}</p>
          {Array.isArray(c.stack) && <ul className="bn-tags">{c.stack.map((x) => <li key={x}>{x}</li>)}</ul>}
        </div>
        <div className="bn-currently-r">
          <ProgressRing value={c.progress} />
          {c.since && <p className="bn-currently-since">{c.since}</p>}
        </div>
      </div>
    </section>
  );
}
