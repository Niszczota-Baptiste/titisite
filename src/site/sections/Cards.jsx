// Les grandes cartes en haut de « Mon parcours » et de « Ce que je crée » :
// une porte par section, cochée dans l'admin (Sections du site → Grande carte).
// Elles suivent l'ordre et la visibilité des sections de la page.
import { Icon, SECTION_ICONS } from '../Icon';
import { sectionTitle } from '../labels';
import { sectionPath } from '../routes';
import { useSite } from '../SiteContext';
import { SPOKEN } from '../strings';
import { countText } from './common';

const CARD_TEXT = {
  projects: 'pillarDev', ecriture: 'pillarWrite', music: 'pillarMusic', photos: 'cardPhotos', current: 'cardCurrent',
  about: 'cardAbout', experience: 'cardExperience', education: 'cardEducation', certifications: 'cardCertifications',
};

const isDiploma = (c) => c && c.kind === 'diplome';

// Petit compteur en haut à droite de chaque carte
function cardCount(id, { t, lang, data, worlds }) {
  const n = (k) => (Array.isArray(data[k]) ? data[k].length : 0);
  switch (id) {
    case 'projects': return countText(t, lang, n('projects'), 'nProject', 'nProjects');
    case 'ecriture': {
      if (!worlds || !worlds.length) return '';
      const books = worlds.reduce((s, w) => s + (w.bookCount ?? (w.entries || []).length), 0);
      return countText(t, lang, books, 'nBook', 'nBooks');
    }
    case 'music': return `${n('tracks')} ${t('metaTracks').toLowerCase()}`;
    case 'photos': return n('photos') ? countText(t, lang, n('photos'), 'nPhoto', 'nPhotos') : '';
    case 'current': {
      const c = (data.currently || [])[0];
      return c && Number.isFinite(Number(c.progress)) ? `${Math.round(Number(c.progress))} %` : '';
    }
    case 'about': return countText(t, lang, SPOKEN.length, 'nLang', 'nLangs');
    case 'experience': return countText(t, lang, n('experience'), 'nJob', 'nJobs');
    case 'education': return countText(t, lang, n('education'), 'nEdu', 'nEdus');
    case 'certifications': {
      const list = data.certifications || [];
      const d = list.filter(isDiploma).length;
      const c = list.length - d;
      return [
        d ? countText(t, lang, d, 'nDiploma', 'nDiplomas') : '',
        c ? countText(t, lang, c, 'nCert', 'nCerts') : '',
      ].filter(Boolean).join(' · ');
    }
    default: return '';
  }
}

export function PageCards({ page }) {
  const ctx = useSite();
  const { t, pageCards, goSection } = ctx;
  const ids = (pageCards?.[page] || []).filter((id) => CARD_TEXT[id]);
  // Une seule carte ne mène nulle part de plus que la section juste en dessous.
  if (ids.length < 2) return null;
  const cols = ids.length <= 4 ? ids.length : ids.length === 5 ? 6 : ids.length === 6 ? 3 : 4;
  return (
    <nav className={`bn-pillars bn-pillars--${page}${ids.length >= 4 ? ' is-dense' : ''}${ids.length === 5 ? ' is-5' : ''}`} style={{ '--cols': cols }}
      aria-label={t(page === 'profil' ? 'cardsProfil' : 'pillars')}>
      {ids.map((id) => (
        <a key={id} href={sectionPath(page, id)} className={`bn-pillar bn-pillar--${id}`}
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            goSection(id, page);
          }}>
          <span className="bn-pillar-top">
            <span className="bn-door-ic"><Icon name={SECTION_ICONS[id]} size={19} /></span>
            <span className="bn-pillar-count">{cardCount(id, ctx)}</span>
          </span>
          <span className="bn-pillar-title">{sectionTitle(t, id, ctx.data)}</span>
          <span className="bn-pillar-text">{t(CARD_TEXT[id])}</span>
          <span className="bn-pillar-go" aria-hidden="true"><Icon name="arrow" size={18} /></span>
        </a>
      ))}
    </nav>
  );
}
