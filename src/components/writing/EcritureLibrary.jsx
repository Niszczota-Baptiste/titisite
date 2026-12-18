import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { usePageMeta } from '../../hooks/usePageMeta';
import { WritingLibrary } from './WritingLibrary';
import { ReaderNav, ReaderShell } from './shell';

// Index of writing projects (universes). Each card opens its project landing.
export function EcritureLibrary() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  usePageMeta('Espace écriture', 'Mes univers de jeu de rôle — chacun avec ses livres, ses personnages et son lexique.');

  useEffect(() => {
    let alive = true;
    api.ecriture.list().then(
      (p) => { if (alive) { setProjects(Array.isArray(p) ? p : []); setLoading(false); } },
      () => { if (alive) { setProjects([]); setLoading(false); } },
    );
    return () => { alive = false; };
  }, []);

  return (
    <ReaderShell>
      <ReaderNav />
      <div className="bn-wrap" style={{ paddingBottom: 120 }}>
        <header className="bn-subhead" style={{ marginBottom: 40 }}>
          <p className="bn-kicker" style={{ paddingLeft: 40, marginBottom: 12 }}>Worldbuilding</p>
          <h1 className="bn-h1"><span className="bn-h-line" aria-hidden="true" />Espace écriture</h1>
          <p className="bn-subhead-sub">Mes univers de jeu de rôle — chacun avec ses livres, ses personnages et son lexique.</p>
        </header>
        <WritingLibrary works={projects} loading={loading} emptyHint="Les univers arrivent bientôt." />
      </div>
    </ReaderShell>
  );
}
