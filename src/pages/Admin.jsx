import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Dashboard } from '../components/admin/Dashboard';
import { Login } from '../components/admin/Login';
import { AppFrame, AppLoading, AppMessage } from '../site/AppFrame';

export default function Admin() {
  const { user, loading, isAdmin } = useAuth();

  useEffect(() => { document.body.style.cursor = ''; }, []);

  if (loading) return <AppLoading />;
  if (!user) {
    return (
      <AppFrame bare label="espace admin">
        <Login title="Admin" subtitle="Espace d'édition du portfolio." />
      </AppFrame>
    );
  }

  // Dashboard réservé aux admins — l'onglet « Cockpit » compris (les membres,
  // même avec can_view_quests, n'y ont plus accès).
  if (!isAdmin) {
    return (
      <AppFrame label="espace admin">
        <AppMessage title="Accès refusé">
          <p>Ton compte n&apos;a pas les droits admin.</p>
          <p style={{ marginTop: 14 }}><Link to="/project">→ Espace projet</Link></p>
        </AppMessage>
      </AppFrame>
    );
  }

  return <Dashboard />;
}
