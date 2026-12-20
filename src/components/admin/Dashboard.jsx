import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { AppFrame } from '../../site/AppFrame';
import { ACC_RGB } from './ui';
import { AnalyticsEditor } from './editors/AnalyticsEditor';
import { CertificationsEditor } from './editors/CertificationsEditor';
import { CockpitEditor } from './editors/CockpitEditor';
import { CurrentlyEditor } from './editors/CurrentlyEditor';
import { EducationEditor } from './editors/EducationEditor';
import { ExperienceEditor } from './editors/ExperienceEditor';
import { MessagesEditor } from './editors/MessagesEditor';
import { MinecraftAdminEditor } from './editors/minecraft/MinecraftAdminEditor';
import { PhotosEditor } from './editors/PhotosEditor';
import { ProjectsEditor } from './editors/ProjectsEditor';
import { PublicSectionsEditor } from './editors/PublicSectionsEditor';
import { SystemEditor } from './editors/SystemEditor';
import { TracksEditor } from './editors/TracksEditor';
import { WritingEditor } from './editors/writing/WritingEditor';
import { UsersEditor } from './editors/UsersEditor';
import { WorkspacesEditor } from './editors/WorkspacesEditor';

// Onglets groupés : les réglages du site, puis le contenu dans l'ordre des deux
// pages publiques (« Mon parcours » : Expérience → Formation → Diplômes ;
// « Ce que je crée » : Développement → Écriture → Musique → Photos → En cours),
// le suivi, puis l'équipe et les outils. `groupLabel` titre le groupe dans la
// rangée d'onglets. Chaque onglet a son adresse (/admin/<clé>).
const PARCOURS = { group: 'parcours', groupLabel: 'Mon parcours' };
const CREATIONS = { group: 'creations', groupLabel: 'Ce que je crée' };
const ADMIN_TABS = [
  { key: 'public',     label: 'Sections du site',       group: 'site',  Editor: PublicSectionsEditor },
  { key: 'experience', label: 'Expérience',             ...PARCOURS,  Editor: ExperienceEditor },
  { key: 'education',  label: 'Formation',              ...PARCOURS,  Editor: EducationEditor },
  { key: 'certifications', label: 'Diplômes & certifs', ...PARCOURS,  Editor: CertificationsEditor },
  { key: 'projects',   label: 'Développement',          ...CREATIONS, Editor: ProjectsEditor },
  { key: 'writing',    label: 'Écriture',               ...CREATIONS, Editor: WritingEditor },
  { key: 'tracks',     label: 'Musique',                ...CREATIONS, Editor: TracksEditor },
  { key: 'photos',     label: 'Photographies',          ...CREATIONS, Editor: PhotosEditor },
  { key: 'currently',  label: 'En cours',               ...CREATIONS, Editor: CurrentlyEditor },
  { key: 'analytics',  label: 'Fréquentation',          group: 'suivi', Editor: AnalyticsEditor },
  { key: 'messages',   label: 'Messages',               group: 'suivi', Editor: MessagesEditor },
  { key: 'workspaces', label: 'Projets d\'équipe',      group: 'outils', Editor: WorkspacesEditor },
  { key: 'minecraft',  label: 'Coffres & Shops',        group: 'outils', Editor: MinecraftAdminEditor },
  { key: 'users',      label: 'Utilisateurs',           group: 'outils', Editor: UsersEditor },
  { key: 'system',     label: 'Serveur',                group: 'outils', Editor: SystemEditor },
];

// Réglages perso du cockpit MF : réservé aux admins (comme tout le dashboard —
// Admin.jsx bloque les non-admins avant même de monter ce composant).
const COCKPIT_TAB = { key: 'cockpit', label: 'Cockpit', group: 'outils', Editor: CockpitEditor };

const TABS = [...ADMIN_TABS, COCKPIT_TAB];
const DEFAULT_TAB = 'public';

export function Dashboard() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const key = pathname.split('/')[2] || DEFAULT_TAB;
  const activeTab = TABS.find((t) => t.key === key);
  if (!activeTab) return <Navigate to="/admin" replace />;
  const ActiveEditor = activeTab.Editor;

  // Raccourcis vers les modules qui vivent hors du dashboard.
  const links = [];
  // Atelier d'auteur : espace d'écriture privé, réservé au compte
  // propriétaire (le serveur refuse tout autre compte, admin compris).
  if (user?.canAuthor) links.push({ to: '/auteur', label: 'Atelier d\'auteur', icon: 'feather', tone: ACC_RGB });
  // Mes V.I.E. : candidatures privées, même règle (compte propriétaire seulement).
  if (user?.canVie) links.push({ to: '/vie', label: 'Mes V.I.E.', icon: 'briefcase', tone: '232,184,106' });
  // Accès direct à la carte de la salle d'enquête, sans passer par un projet.
  if (user?.canViewLore) links.push({ to: '/lore?tab=carte', label: 'Lore — carte', icon: 'location', tone: '123,227,168' });

  const tabs = TABS.map((t) => ({
    key: t.key, label: t.label, group: t.group, groupLabel: t.groupLabel,
    to: t.key === DEFAULT_TAB ? '/admin' : `/admin/${t.key}`,
    current: t.key === key,
  }));

  return (
    <AppFrame area="admin" label="espace admin" home="/admin" links={links} tabs={tabs} width={1040}>
      <ActiveEditor key={activeTab.key} />
    </AppFrame>
  );
}
