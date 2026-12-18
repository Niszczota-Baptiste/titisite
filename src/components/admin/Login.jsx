import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../site/Icon';
import { useSite } from '../../site/SiteContext';
import { ACC, ACC_RGB, Button, Field, Input } from './ui';

// Dans le cadre de l'espace connecté (<AppFrame bare>), la carte prend l'habit
// v5 ; ailleurs (Playlist, V.I.E., Atelier d'auteur) elle garde le sien.
export function Login({ onSuccess, title = 'Admin', subtitle = 'Authentification requise.' }) {
  const app = useSite()?.app;
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      await login(email, password);
      onSuccess?.();
    } catch (ex) {
      if (ex.status === 401) setErr('Identifiants invalides.');
      else setErr('Serveur injoignable.');
    } finally {
      setLoading(false);
    }
  };

  if (app) {
    return (
      <div className="bn-app-login">
        <form onSubmit={submit} className="bn-app-msg-card" style={{ width: 'min(420px, 100%)' }}>
          <p className="bn-kicker" style={{ marginBottom: 12 }}>Espace connecté</p>
          <h1 className="bn-app-msg-t"><span className="bn-h-line" aria-hidden="true" />{title}</h1>
          <p className="bn-app-msg-d" style={{ marginBottom: 22 }}>{subtitle}</p>
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus required />
          </Field>
          <Field label="Mot de passe">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </Field>
          {err && <p role="alert" style={{ color: '#ff8a9b', fontSize: 13, marginBottom: 14 }}>{err}</p>}
          <button type="submit" disabled={loading} className="bn-btn bn-btn--solid" style={{ width: '100%', marginTop: 4 }}>
            {loading ? '…' : <>Se connecter<Icon name="arrow" size={16} /></>}
          </button>
          <p style={{ marginTop: 18, textAlign: 'center', fontSize: 13 }}>
            <Link to="/" style={{ color: 'var(--accent-ink)', textDecoration: 'none' }}>← Retour au site</Link>
          </p>
        </form>
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh', background: '#050511',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 24,
    }}>
      <form onSubmit={submit} style={{
        width: '100%', maxWidth: 380, background: 'rgba(14,9,28,0.72)',
        border: `1px solid rgba(${ACC_RGB},0.3)`, borderRadius: 16, padding: 32,
        boxShadow: `0 24px 64px rgba(0,0,0,0.5), 0 0 80px rgba(${ACC_RGB},0.05)`,
        backdropFilter: 'blur(20px)',
      }}>
        <h1 style={{
          fontFamily: "'Space Grotesk',sans-serif", fontSize: 20, fontWeight: 700,
          color: '#ede8f8', marginBottom: 6, letterSpacing: '-0.3px',
        }}>
          {title}
        </h1>
        <p style={{
          fontFamily: "'Inter',sans-serif", fontSize: 13,
          color: 'rgba(180,170,200,0.6)', marginBottom: 24,
        }}>
          {subtitle}
        </p>

        <Field label="Email">
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
        </Field>

        <Field label="Mot de passe">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </Field>

        {err && (
          <p style={{
            color: '#ff8a9b', fontSize: 12, fontFamily: "'Inter',sans-serif",
            marginBottom: 14,
          }}>
            {err}
          </p>
        )}

        <Button type="submit" disabled={loading} style={{ width: '100%', padding: '11px' }}>
          {loading ? '…' : 'Se connecter'}
        </Button>

        <p style={{
          marginTop: 20, fontSize: 11, color: 'rgba(120,110,140,0.6)',
          fontFamily: "'Inter',sans-serif", textAlign: 'center',
        }}>
          <a href="/" style={{ color: ACC, textDecoration: 'none' }}>← Retour au site</a>
        </p>
      </form>
    </div>
  );
}
