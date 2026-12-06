import { lazy, Suspense, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Login } from '../components/admin/Login';
import { usePageMeta } from '../hooks/usePageMeta';

// Mes V.I.E. (/vie) — espace privé de candidatures.
//
// Ce garde n'est qu'un confort d'affichage : la sécurité est côté serveur
// (session + rôle admin + users.can_vie sur chaque route /api/vie/*). Un compte
// sans le droit ne télécharge même pas le code de l'espace.

const VieApp = lazy(() => import('../components/vie/VieApp'));

function Splash({ children }) {
  return (
    <div style={{
      minHeight: '100vh', background: '#050511', color: '#ede8f8', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', gap: 12, fontFamily: "'Inter',sans-serif", padding: 20, textAlign: 'center',
    }}>
      {children}
    </div>
  );
}

export default function Vie() {
  const { user, loading } = useAuth();
  usePageMeta('Mes V.I.E.');

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow, noarchive';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  if (loading) return <Splash><span style={{ color: 'rgba(180,170,200,0.6)', fontSize: 13 }}>Chargement…</span></Splash>;
  if (!user) return <Login title="Mes V.I.E." subtitle="Espace privé. Connecte-toi pour continuer." />;
  if (!user.canVie) {
    return (
      <Splash>
        <h1 style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: 22, fontWeight: 700 }}>Accès refusé</h1>
        <p style={{ color: 'rgba(180,170,200,0.6)', fontSize: 13 }}>Cet espace est privé.</p>
        <Link to="/" style={{ color: '#c9a8e8', fontSize: 13, textDecoration: 'none' }}>← Retour au site</Link>
      </Splash>
    );
  }
  return (
    <Suspense fallback={<Splash><span style={{ color: 'rgba(180,170,200,0.6)', fontSize: 13 }}>Ouverture…</span></Splash>}>
      <VieApp />
    </Suspense>
  );
}
