import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { usePageTracking } from './hooks/usePageTracking';
import { MiniPlayer } from './music/MiniPlayer';
import { MusicPlayerProvider } from './music/MusicPlayerContext';

const Public = lazy(() => import('./pages/Public'));
const Admin = lazy(() => import('./pages/Admin'));
const Project = lazy(() => import('./pages/Project'));
const ProjectDetailPage = lazy(() => import('./pages/ProjectDetailPage'));
const Ecriture = lazy(() => import('./pages/Ecriture'));
const PhotosPage = lazy(() => import('./pages/PhotosPage'));
const Stairs = lazy(() => import('./pages/Stairs'));
const Quetes = lazy(() => import('./pages/Quetes'));
const Items = lazy(() => import('./pages/Items'));
const Lore = lazy(() => import('./pages/Lore'));
const Atelier = lazy(() => import('./pages/Atelier'));
const BuildShare = lazy(() => import('./pages/BuildShare'));
const WorldEditShare = lazy(() => import('./pages/WorldEditShare'));
const Playlist = lazy(() => import('./pages/Playlist'));
const Auteur = lazy(() => import('./pages/Auteur'));
const Vie = lazy(() => import('./pages/Vie'));

function Loading() {
  return <div style={{ minHeight: '100vh', background: '#050511' }} />;
}

// Fires a pageview hit + dwell-time / scroll beacons on every public route
// change. Skipped server-side too for /admin and /project workspaces.
function RouteTracker() {
  usePageTracking();
  return null;
}

export default function App() {
  return (
    <MusicPlayerProvider>
      <Suspense fallback={<Loading />}>
        <RouteTracker />
        <Routes>
          <Route path="/playlist"       element={<Playlist />} />
          <Route path="/admin/*"        element={<Admin />} />
          <Route path="/auteur/*"       element={<Auteur />} />
          <Route path="/vie/*"          element={<Vie />} />
          <Route path="/project/*"      element={<Project />} />
          <Route path="/projects/:id"   element={<ProjectDetailPage />} />
          <Route path="/projets/ecriture/*" element={<Ecriture />} />
          <Route path="/photos"         element={<PhotosPage />} />
          <Route path="/stairs"         element={<Stairs />} />
          <Route path="/quetes/*"       element={<Quetes />} />
          <Route path="/items/*"        element={<Items />} />
          <Route path="/lore/*"         element={<Lore />} />
          <Route path="/atelier-coffres/*" element={<Atelier />} />
          <Route path="/build/:token"   element={<BuildShare />} />
          <Route path="/we/:token"      element={<WorldEditShare />} />
          <Route path="*"               element={<Public />} />
        </Routes>
        <MiniPlayer />
      </Suspense>
    </MusicPlayerProvider>
  );
}
