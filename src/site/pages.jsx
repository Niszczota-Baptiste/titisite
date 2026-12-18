// Les trois pages du site public : Accueil, Mon parcours, Ce que je crée.
import { useEffect } from 'react';
import { Icon } from './Icon';
import { useSite } from './SiteContext';
import { ContactBtn, NextDoor, PageHead } from './sections/common';
import { ContactSection } from './sections/Contact';
import { PageCards } from './sections/Cards';
import { CurrentSection, PhotosSection } from './sections/Creations';
import { EcritureSection } from './sections/Ecriture';
import { Hero, VisionSection } from './sections/Home';
import { MusicSection } from './sections/Music';
import { AboutSection, CertificationsSection, EducationSection, ExperienceSection } from './sections/Profil';
import { ProjectsSection } from './sections/Projects';

const SECTIONS = {
  vision: VisionSection, contact: ContactSection,
  about: AboutSection, experience: ExperienceSection, education: EducationSection, certifications: CertificationsSection,
  projects: ProjectsSection, ecriture: EcritureSection, music: MusicSection, photos: PhotosSection, current: CurrentSection,
};

// Suit la section visible et la reflète dans la barre
function useScrollSpy(ids) {
  const { setSection } = useSite();
  const key = ids.join(',');
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return undefined;
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    const seen = {};
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { seen[e.target.id] = e.isIntersecting; });
      const active = ids.find((id) => seen[id]);
      if (active) setSection(active);
    }, { rootMargin: '-38% 0px -58% 0px', threshold: 0 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [key]); // eslint-disable-line
}

function renderSections(ids) {
  return ids.map((id) => {
    const C = SECTIONS[id];
    return C ? <C key={id} /> : null;
  });
}

export function HomePage() {
  const { pageSections } = useSite();
  const ids = pageSections.home;
  useScrollSpy(ids);
  return (
    <>
      <Hero />
      <div className="bn-wrap bn-home">{renderSections(ids)}</div>
    </>
  );
}

export function ProfilPage() {
  const { t, pageSections } = useSite();
  const ids = pageSections.profil;
  useScrollSpy(ids);
  return (
    <div className="bn-wrap bn-page">
      <PageHead title={t('profil')} sub={t('profilSub')}><ContactBtn /></PageHead>
      <PageCards page="profil" />
      {renderSections(ids)}
      <NextDoor to="creations" />
    </div>
  );
}

export function CreationsPage() {
  const { t, pageSections } = useSite();
  const ids = pageSections.creations;
  useScrollSpy(ids);
  return (
    <div className="bn-wrap bn-page">
      <PageHead title={t('creations')} sub={t('creationsSub')}><ContactBtn /></PageHead>
      <PageCards page="creations" />
      {renderSections(ids)}
      <NextDoor to="profil" />
    </div>
  );
}

export function NotFoundPage() {
  const { t, go } = useSite();
  return (
    <div className="bn-wrap bn-page bn-404">
      <h1 className="bn-h1">{t('notFound')}</h1>
      <div><button type="button" className="bn-btn bn-btn--solid" onClick={() => go('/')}><Icon name="home" size={16} />{t('backHome')}</button></div>
    </div>
  );
}
