import { Comments } from './Comments';
import { HomeShell } from './ProjectLayout';
import { ACC, card, muted } from './shared';

export function DiscussionPage() {
  return (
    <HomeShell crumbs={<span className="bn-app-crumb" aria-current="page">Discussion</span>}>
      <div style={{ maxWidth: 780, margin: '0 auto', paddingTop: 8 }}>
        <h1 style={{
          fontFamily: "'Space Grotesk',sans-serif", fontSize: 26, fontWeight: 700,
          color: '#ede8f8', letterSpacing: '-0.5px', marginBottom: 6,
        }}>Discussion d'équipe</h1>
        <p style={{ ...muted, fontSize: 14, marginBottom: 22 }}>
          Fil général — pour les sujets qui ne rentrent pas dans un projet particulier.
        </p>

        <div style={{ ...card, padding: 20 }}>
          <Comments targetType="discussion" targetId={0} />
        </div>
      </div>
    </HomeShell>
  );
}
