import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { WorkspaceContext } from '../../hooks/useWorkspace';
import { AppFrame, AppMessage } from '../../site/AppFrame';
import { Icon } from '../../site/Icon';
import { ACC } from '../admin/ui';
import { NotificationsButton } from './NotificationsButton';

const BASE_TABS = [
  { to: 'overview',  label: 'Vue d\'ensemble' },
  { to: 'kanban',    label: 'Kanban' },
  { to: 'calendar',  label: 'Calendrier' },
  { to: 'documents', label: 'Documents' },
  { to: 'builds',    label: 'Builds' },
  { to: 'meetings',  label: 'Réunions' },
];

// Pages séparées des projets 100 % Minecraft — chaque outil a son onglet, le
// Résumé (stats + derniers ajouts) sert de page d'accueil.
const MINECRAFT_TABS = [
  { to: 'resume',      label: '📊 Résumé' },
  { to: 'minecraft',   label: '📦 Coffres' },
  { to: 'wanted',      label: '🎯 Wanted' },
  { to: 'carte',       label: '🗺️ Carte' },
  { to: 'villageois',  label: '🧑‍🌾 Villageois' },
  { to: 'schemas',     label: '✏️ Schémas' },
  { to: 'discussions', label: '💬 Discussions' },
  { to: 'builds3d',    label: '🏗️ Builds 3D' },
  { to: 'calculateur', label: '🧮 Calculateur' },
];
export const MINECRAFT_ONLY_TABS = new Set(MINECRAFT_TABS.map((t) => t.to));

function tabsFor(workspace) {
  // Projet 100 % Minecraft : les onglets classiques (Vue d'ensemble → Réunions)
  // disparaissent au profit des pages Minecraft + un lien vers /quetes.
  if (workspace?.minecraftOnly) {
    return [
      ...MINECRAFT_TABS,
      { href: `/quetes?projet=${workspace.slug}`, label: '📜 Quêtes' },
      { href: `/atelier-coffres?projet=${workspace.slug}`, label: '🗝️ Salle des coffres' },
    ];
  }
  const tabs = [...BASE_TABS];
  if (workspace?.isMinecraft) tabs.push({ to: 'minecraft', label: '⛏️ Minecraft' });
  return tabs;
}

// Route d'atterrissage d'un projet (utilisée aussi par le switcher et Home).
export function projectHome(workspace) {
  return `/project/${workspace.slug}/${workspace.minecraftOnly ? 'resume' : 'overview'}`;
}

/**
 * Wraps a workspace-scoped page: loads the workspace by :slug, provides it via
 * context to child tabs, renders a header with a project switcher + tab bar.
 */
export function ProjectLayout() {
  const { slug } = useParams();
  const location = useLocation();
  const [workspace, setWorkspace] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [activity, setActivity] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    setWorkspace(null); setErr(null);
    api.workspaces.get(slug).then(setWorkspace).catch((e) => setErr(e));
  }, [slug]);

  // "Nouveautés" badges: fetch the counts accumulated since the last visit,
  // keep them displayed for this session, then mark the workspace as seen so
  // the next visit only counts newer activity.
  useEffect(() => {
    setActivity(null);
    let alive = true;
    api.ws(slug).activityCount()
      .then((a) => {
        if (!alive) return;
        setActivity(a);
        api.ws(slug).markSeen().catch(() => {});
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [slug]);

  useEffect(() => {
    api.workspaces.list().then(setWorkspaces).catch(() => {});
  }, []);

  if (err) {
    return (
      <Shell>
        <AppMessage title={err.status === 404 ? 'Projet introuvable' : 'Projet inaccessible'} tone="error">
          <p>
            {err.status === 403 && 'Tu n\'as pas accès à ce projet.'}
            {err.status === 404 && 'Ce projet n\'existe pas ou a été renommé.'}
            {![403, 404].includes(err.status) && (err.message || 'Erreur')}
          </p>
          <p style={{ marginTop: 14 }}><Link to="/project">← Retour aux projets</Link></p>
        </AppMessage>
      </Shell>
    );
  }

  if (!workspace) {
    return (
      <Shell>
        <div className="bn-app-loading" role="status"><span className="bn-live" aria-hidden="true" />Chargement…</div>
      </Shell>
    );
  }

  // Projet 100 % Minecraft : toute URL d'un onglet masqué ramène au Résumé
  // (les liens directs vers /kanban, /documents… deviennent inertes).
  const currentTab = location.pathname.split('/')[3] || '';
  if (workspace.minecraftOnly && currentTab && !MINECRAFT_ONLY_TABS.has(currentTab)) {
    return <Navigate to={`/project/${slug}/resume`} replace />;
  }

  const tabs = tabsFor(workspace).map((t) => (t.href
    ? { key: t.href, label: t.label, href: t.href }
    : { key: t.to, label: t.label, to: `/project/${slug}/${t.to}`, badge: badgeFor(t.to, activity) }));

  return (
    <Shell crumbs={<ProjectSwitcher current={workspace} all={workspaces} />} tabs={tabs}>
      <WorkspaceContext.Provider value={{ workspace }}>
        <Outlet />
      </WorkspaceContext.Provider>
    </Shell>
  );
}

// Per-tab "nouveautés" counts (features modified + comments → Kanban,
// new documents → Documents).
function badgeFor(tab, activity) {
  if (!activity) return 0;
  if (tab === 'kanban') return (activity.features || 0) + (activity.comments || 0);
  if (tab === 'documents') return activity.documents || 0;
  return 0;
}

export function ActivityBadge({ count, style }) {
  if (!count) return null;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      minWidth: 16, height: 16, padding: '0 4px', borderRadius: 999,
      background: ACC, color: '#08051a',
      fontFamily: "'Inter',sans-serif", fontSize: 10, fontWeight: 700,
      lineHeight: 1, verticalAlign: 'middle',
      ...style,
    }}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

// Cadre commun des pages de l'espace projet (accueil, discussion, projet) :
// celui de tout l'espace connecté, avec les raccourcis propres aux membres.
export function projectLinks(user) {
  const links = [{ to: '/project/discussion', label: 'Discussion', icon: 'chat' }];
  if (user?.canViewPlaylist) links.push({ to: '/playlist', label: 'Playlist Commune', icon: 'note' });
  if (user?.canViewStairs) links.push({ to: '/stairs', label: 'Escaliers', icon: 'stairs' });
  if (user?.authorShared) links.push({ to: '/auteur', label: 'Livres partagés', icon: 'book' });
  return links;
}

function Shell({ crumbs, breadcrumb, tabs, width, children }) {
  const { user } = useAuth();
  return (
    <AppFrame
      area="project"
      label="espace projet"
      home="/project"
      crumbs={crumbs || breadcrumb}
      links={projectLinks(user)}
      actions={<NotificationsButton icon />}
      tabs={tabs}
      width={width}
    >
      {children}
    </AppFrame>
  );
}

function ProjectSwitcher({ current, all }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const fn = (e) => {
      if (!e.target.closest('[data-project-switcher]')) setOpen(false);
    };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('click', fn);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('click', fn); document.removeEventListener('keydown', key); };
  }, [open]);

  return (
    <span data-project-switcher className="bn-app-switch">
      <button type="button" className="bn-pill bn-pill--sm bn-app-link" aria-expanded={open} aria-haspopup="true"
        title="Changer de projet" onClick={() => setOpen((o) => !o)}>
        <span className="bn-app-switch-dot" style={{ background: current.color }} />
        <span aria-hidden="true">{current.icon}</span>
        <span className="bn-app-switch-name">{current.name}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="bn-app-switch-list">
          {all.filter((w) => w.status === 'active').map((w) => (
            <Link key={w.id} to={projectHome(w)} onClick={() => setOpen(false)}
              aria-current={w.id === current.id ? 'page' : undefined}>
              <span className="bn-app-switch-dot" style={{ background: w.color, width: 6, height: 6 }} />
              <span aria-hidden="true">{w.icon}</span>
              <span className="bn-app-switch-name">{w.name}</span>
            </Link>
          ))}
        </div>
      )}
    </span>
  );
}

export { Shell as HomeShell };
