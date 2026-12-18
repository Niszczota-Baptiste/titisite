import { SubHeader } from '../../site/Chrome';
import { useSite } from '../../site/SiteContext';
import { PdpKeyframes } from '../project/detail/Ambient';

// Chrome of the writing space. The site frame (atmosphere, bar, footer, search)
// is mounted once by src/pages/Ecriture.jsx around every writing route, so the
// shell only adds the keyframes some writing components still rely on.
export function ReaderShell({ children }) {
  return (
    <div style={{ position: 'relative', color: '#ede8f8' }}>
      <PdpKeyframes />
      {children}
    </div>
  );
}

// Bar of a writing page: Accueil › Ce que je crée › Écriture › … › current page.
// `crumbs` = [{ label, to? }, …] after « Écriture » (the last one is the page).
// `right` lands in the bar's action slot (reader settings, table of contents…).
export function ReaderNav({ crumbs = [], right }) {
  const { t } = useSite();
  const head = crumbs.length ? [{ label: t('ecriture'), to: '/projets/ecriture' }] : [{ label: t('ecriture'), to: '/creations/ecriture' }, { label: t('allWorlds') }];
  return <SubHeader crumbs={head.concat(crumbs)} extra={right} />;
}

export function NotFound({ label, onBack, backLabel }) {
  return (
    <div style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
      <p style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-3)', fontSize: 14 }}>404 — {label}</p>
      <button type="button" className="bn-btn bn-btn--ghost bn-btn--sm" onClick={onBack}>
        {backLabel || '← retour'}
      </button>
    </div>
  );
}

export const loadingStyle = { minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-mono)', color: 'var(--text-3)' };
