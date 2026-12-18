// Cadre des sous-pages publiques (espace écriture, galerie photo, détail d'un
// projet) : même atmosphère, même barre et même pied de page que le site,
// avec un fil d'Ariane Accueil › Ce que je crée › … posé par <SubHeader>.
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialogs, Footer, useSearchShortcut } from './Chrome';
import { Atmosphere, CursorFX } from './fx';
import { pageOfSection, sectionPath } from './routes';
import { SiteProvider, useSite } from './SiteContext';
import { ACCENT } from './strings';

function FrameInner({ children, mood }) {
  const { theme, reduced, paused, t } = useSite();
  useSearchShortcut();
  return (
    <>
      <a href="#bn-main" className="bn-skip" onClick={(e) => { e.preventDefault(); document.getElementById('bn-main')?.focus(); }}>{t('skip')}</a>
      <Atmosphere theme={theme} accentRgb={ACCENT.rgb} mood={mood} still={reduced} paused={paused} />
      <div className="bn-grain" aria-hidden="true" />
      <CursorFX enabled={!reduced} accentRgb={theme === 'day' ? ACCENT.inkRgb : ACCENT.rgb} />
      <div className="bn-shell">
        <main id="bn-main" tabIndex={-1} className="bn-main bn-main--sub">{children}</main>
        <Footer />
      </div>
      <Dialogs />
    </>
  );
}

// `page` : la moitié du site dont dépend la sous-page (pour la barre).
// `forceTheme` : 'night' pour les pages encore dessinées pour la nuit.
export function SiteFrame({ children, page = 'creations', forceTheme, mood = 'sub', searchData }) {
  const navigate = useNavigate();
  const routing = useMemo(() => ({
    sub: true,
    page,
    section: null,
    setSection: () => {},
    go: (path) => navigate(path),
    goSection: (id, p) => navigate(sectionPath(p || pageOfSection(id), id)),
    searchData,
  }), [page, navigate, searchData]);
  return (
    <SiteProvider routing={routing} forceTheme={forceTheme}>
      <FrameInner mood={mood}>{children}</FrameInner>
    </SiteProvider>
  );
}
