// « Ce que je crée » : les photographies et le projet en cours (les grandes
// cartes en tête de page sont dans Cards.jsx).
import { useState } from 'react';
import { PhotoCarousel } from '../../components/photos/PhotoCarousel';
import { PhotoGrid } from '../../components/photos/PhotoGrid';
import { PhotoLightbox } from '../../components/photos/shared';
import { i18n } from '../../data/i18n';
import { Icon } from '../Icon';
import { sectionTitle } from '../labels';
import { useSite } from '../SiteContext';
import { ACCENT } from '../strings';
import { Dots, ProgressRing, SectionHead, SiteLink } from './common';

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
      <SectionHead id="h-photos" title={sectionTitle(t, 'photos', data)} sub={t('photosSub')} />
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
