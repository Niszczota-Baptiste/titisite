// Cadre v5 de l'espace connecté : tableau de bord admin, espaces de projet et
// outils (quêtes, lore, items, salle des coffres, escaliers). Même atmosphère et
// même barre vitrée que le site public, toujours de nuit et en français.
//
// Il monte un SiteProvider en mode `app` : `html.bn-app` recale la typographie
// de base et active les jetons `--app-*` (app.css) que lisent les briques
// partagées (admin/ui.jsx, project/shared.jsx). Hors de ce cadre, ces jetons
// n'existent pas et les briques gardent leur ancien habit (Playlist, V.I.E.…).
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Dialog, IconBtn } from './Chrome';
import { Atmosphere } from './fx';
import { Icon } from './Icon';
import { SiteProvider, useSite, useWidth } from './SiteContext';
import { ACCENT } from './strings';
import './app.css';

// Les trois espaces, en pastilles comme Accueil / Mon parcours / Ce que je crée.
const AREAS = [
  { key: 'site', label: 'Site', to: '/', icon: 'globe' },
  { key: 'project', label: 'Projets', to: '/project', icon: 'grid', need: 'member' },
  { key: 'admin', label: 'Admin', to: '/admin', icon: 'shield', need: 'admin' },
];

/**
 * @param area     espace courant ('project' | 'admin' | null) — sa pastille est marquée
 * @param label    sous-titre du logo (« espace admin », « Quêtes »…)
 * @param home     cible du logo
 * @param crumbs   nœud posé après un chevron (sélecteur de projet, nom de l'outil…)
 * @param links    raccourcis [{ to, label, icon, tone }] — passent dans le menu quand la place manque
 * @param actions  boutons propres à la page (notifications…)
 * @param tabs     onglets [{ key, label, to | href | onClick, current, badge, group, groupLabel, end }]
 *                 (groupLabel : petit intitulé posé devant le premier onglet du groupe)
 * @param accentRgb teinte de l'atmosphère (or pour les quêtes, vert pour le lore…)
 * @param width    largeur maximale du contenu (`full` : pleine largeur, sans marges)
 * @param bare     sans navigation (écran de connexion, chargement)
 */
export function AppFrame({ children, ...props }) {
  const outer = useSite();
  // Un cadre dans un cadre doublerait la barre et retirerait `bn-site` en se
  // démontant : le cadre intérieur s'efface.
  if (outer?.app) return children;
  return (
    <SiteProvider app forceTheme="night">
      <AppInner {...props}>{children}</AppInner>
    </SiteProvider>
  );
}

function AppInner({
  children, area = null, label = 'espace connecté', home, crumbs, links = [], actions, tabs,
  accentRgb, width = 1180, bare = false, mood = 'app',
}) {
  const { reduced, paused } = useSite();
  const { user, logout, isAdmin, isMember } = useAuth();
  const w = useWidth();
  const [menu, setMenu] = useState(false);
  const mobile = w < 900;
  const areas = AREAS.filter((a) => !a.need || (a.need === 'admin' ? isAdmin : isMember));
  // Place laissée aux raccourcis : la barre moins le logo, les espaces, le fil
  // d'Ariane, l'utilisateur et les boutons (largeurs mesurées sur la barre).
  const room = w - 760 - (crumbs ? 240 : 0) - (actions ? 46 : 0);
  const linksWidth = links.reduce((n, l) => n + l.label.length * 7.6 + 50, 0);
  const showLinks = !mobile && links.length > 0 && room >= linksWidth;
  const showUser = !mobile && w >= 1100;
  const needMenu = !bare && user && (mobile || (links.length > 0 && !showLinks));
  const homeTo = home || (isMember ? '/project' : '/');
  const full = width === 'full';

  return (
    <>
      <a href="#bn-main" className="bn-skip" onClick={(e) => { e.preventDefault(); document.getElementById('bn-main')?.focus(); }}>Aller au contenu</a>
      <Atmosphere theme="night" accentRgb={accentRgb || ACCENT.rgb} mood={mood} still={reduced} paused={paused} />
      <div className="bn-grain" aria-hidden="true" />
      <div className="bn-shell bn-app-shell">
        <header className="bn-app-top">
          <div className="bn-app-bar glass">
            <Link to={homeTo} className="bn-logo bn-app-logo" aria-label={`Baptiste — ${label}`}>
              <span className="bn-logo-text" aria-hidden="true">
                <span className="bn-logo-name">Baptiste<b>.</b></span>
                <span className="bn-logo-sub">{label}</span>
              </span>
            </Link>
            {!bare && user && !mobile && (
              <>
                <span className="bn-vsep" aria-hidden="true" />
                <nav className="bn-group bn-app-areas" aria-label="Espaces">
                  {areas.map((a) => (
                    <Link key={a.key} to={a.to} className="bn-pill bn-pill--sm" aria-current={area === a.key ? 'page' : undefined}>
                      <Icon name={a.icon} size={15} /><span>{a.label}</span>
                    </Link>
                  ))}
                </nav>
              </>
            )}
            {!bare && crumbs && (
              <div className="bn-app-crumbs">
                {!mobile && <Icon name="chevron" size={16} className="bn-crumb-chev" />}
                {crumbs}
              </div>
            )}
            {!bare && user && (
              <div className="bn-hright">
                {showLinks && links.map((l) => <AppLink key={l.to} link={l} />)}
                {actions}
                {showUser && <UserChip user={user} />}
                {!mobile && <IconBtn icon="logout" label="Se déconnecter" onClick={logout} />}
                {needMenu && <IconBtn icon="menu" label="Menu" expanded={menu} onClick={() => setMenu(true)} />}
              </div>
            )}
          </div>
        </header>
        {!bare && tabs && tabs.length > 0 && <AppTabs tabs={tabs} />}
        <main id="bn-main" tabIndex={-1} className={`bn-app-main${full ? ' is-full' : ''}`} style={full ? undefined : { '--app-w': `${width}px` }}>
          {children}
        </main>
      </div>
      {menu && (
        <AppMenu onClose={() => setMenu(false)} areas={areas} area={area} links={links} user={user} logout={logout} />
      )}
    </>
  );
}

function AppLink({ link, onClick, big }) {
  const { pathname } = useLocation();
  const here = pathname === link.to.split('?')[0];
  const style = link.tone ? { '--tone': link.tone } : undefined;
  return (
    <Link to={link.to} onClick={onClick} style={style} aria-current={here ? 'page' : undefined}
      className={big ? `bn-mm-link${link.tone ? ' is-toned' : ''}` : `bn-pill bn-pill--sm bn-app-link${link.tone ? ' is-toned' : ''}`}>
      {link.icon && <Icon name={link.icon} size={big ? 18 : 15} />}<span>{link.label}</span>
    </Link>
  );
}

function UserChip({ user }) {
  return (
    <span className="bn-app-user" title={user.email}>
      <Icon name="user" size={15} />
      <span className="bn-app-user-n">{user.name || user.email}</span>
      <em className={user.role === 'admin' ? 'is-admin' : undefined}>{user.role}</em>
    </span>
  );
}

// Menu en feuille (mobile, ou quand les raccourcis ne tiennent plus dans la barre).
function AppMenu({ onClose, areas, area, links, user, logout }) {
  return (
    <Dialog onClose={onClose} labelledBy="bn-app-mm-t" className="bn-dlg--sheet" align="top">
      <div className="bn-dlg-head">
        <h2 id="bn-app-mm-t" className="bn-dlg-title">Menu</h2>
        <IconBtn icon="close" label="Fermer" onClick={onClose} />
      </div>
      <nav className="bn-mm-nav" aria-label="Espaces">
        {areas.map((a) => (
          <Link key={a.key} to={a.to} className="bn-mm-link" aria-current={area === a.key ? 'page' : undefined} onClick={onClose}>
            <Icon name={a.icon} size={18} />{a.label}
          </Link>
        ))}
        {links.length > 0 && <span className="bn-app-mm-sep" aria-hidden="true" />}
        {links.map((l) => <AppLink key={l.to} link={l} big onClick={onClose} />)}
      </nav>
      <div className="bn-mm-ctrl bn-app-mm-user">
        <UserChip user={user} />
        <button type="button" className="bn-chipbtn" onClick={() => { onClose(); logout(); }}>
          <Icon name="logout" size={15} />Se déconnecter
        </button>
      </div>
    </Dialog>
  );
}

// Onglets de l'espace (admin, projet) : même soulignement que les sections du site.
function AppTabs({ tabs }) {
  const ref = useRef(null);
  const [edges, setEdges] = useState('');
  const currentKey = tabs.find((t) => t.current)?.key;
  // Fondu sur le bord qui cache encore des onglets.
  useEffect(() => {
    const c = ref.current; if (!c) return undefined;
    const upd = () => {
      const l = c.scrollLeft > 2;
      const r = c.scrollLeft + c.clientWidth < c.scrollWidth - 2;
      setEdges(`${l ? ' is-l' : ''}${r ? ' is-r' : ''}`);
    };
    upd();
    c.addEventListener('scroll', upd, { passive: true });
    window.addEventListener('resize', upd);
    return () => { c.removeEventListener('scroll', upd); window.removeEventListener('resize', upd); };
  }, [tabs.length]);
  // Garde l'onglet courant visible dans la bande qui défile (mobile), sans
  // jamais faire défiler la page elle-même.
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const el = c.querySelector('[aria-current]'); if (!el) return;
    const left = el.offsetLeft - c.offsetLeft;
    if (left < c.scrollLeft || left + el.offsetWidth > c.scrollLeft + c.clientWidth) {
      c.scrollLeft = Math.max(0, left - (c.clientWidth - el.offsetWidth) / 2);
    }
  });
  return (
    <div className="bn-app-tabs glass">
      <nav ref={ref} className={`bn-app-tabs-in${edges}`} aria-label="Onglets" data-current={currentKey}>
        {tabs.map((t, i) => {
          const sep = i > 0 && t.group && t.group !== tabs[i - 1].group;
          const body = (
            <>
              <span>{t.label}</span>
              {t.badge > 0 && <span className="bn-app-badge">{t.badge > 99 ? '99+' : t.badge}</span>}
            </>
          );
          let el;
          if (t.to && t.current !== undefined) {
            el = <Link to={t.to} className="bn-tab" aria-current={t.current ? 'page' : undefined}>{body}</Link>;
          } else if (t.to) {
            el = <NavLink to={t.to} end={t.end} className="bn-tab">{body}</NavLink>;
          } else if (t.href) {
            el = <Link to={t.href} className="bn-tab bn-tab--out">{body}<Icon name="external" size={13} /></Link>;
          } else {
            el = <button type="button" className="bn-tab" aria-current={t.current ? 'page' : undefined} onClick={t.onClick}>{body}</button>;
          }
          return (
            <Fragment key={t.key || t.to || t.href}>
              {sep && <span className="bn-app-tabsep" aria-hidden="true" />}
              {t.groupLabel && (i === 0 || t.group !== tabs[i - 1].group) && <span className="bn-app-tabgroup">{t.groupLabel}</span>}
              {el}
            </Fragment>
          );
        })}
      </nav>
    </div>
  );
}

// Élément du fil d'Ariane (page courante, ou lien quand `to` est donné).
export function AppCrumb({ to, children }) {
  if (to) return <Link to={to} className="bn-app-crumb">{children}</Link>;
  return <span className="bn-app-crumb" aria-current="page">{children}</span>;
}

// Carte centrée pour les écrans d'attente, de refus ou d'erreur.
export function AppMessage({ title, children, tone }) {
  return (
    <div className="bn-app-msg">
      <div className={`bn-app-msg-card${tone ? ` is-${tone}` : ''}`}>
        {title && <h1 className="bn-app-msg-t"><span className="bn-h-line" aria-hidden="true" />{title}</h1>}
        {children && <div className="bn-app-msg-d">{children}</div>}
      </div>
    </div>
  );
}

// Écran d'attente avant que la session soit connue.
export function AppLoading({ label = 'Chargement…' }) {
  return (
    <AppFrame bare>
      <div className="bn-app-loading" role="status"><span className="bn-live" aria-hidden="true" />{label}</div>
    </AppFrame>
  );
}
