import { useMemo, useState } from 'react';
import { WritingCard } from './WritingCard';

// Grid of writing works (site classes `bn-wgrid`), with a genre/tag filter in
// the same pills as the « Développement » filter. Data is fetched by the parent.
export function WritingLibrary({ works = [], loading = false, emptyHint, cardTo }) {
  const [genre, setGenre] = useState('all');

  // Distinct genres across all works, in order of first appearance.
  const genres = useMemo(() => {
    const seen = [];
    works.forEach((w) => (w.tags || []).forEach((t) => { if (!seen.includes(t)) seen.push(t); }));
    return seen;
  }, [works]);

  const visible = genre === 'all' ? works : works.filter((w) => (w.tags || []).includes(genre));

  if (loading) return <p className="bn-muted" style={{ padding: '20px 0' }}>Chargement…</p>;
  if (!works.length) {
    return <p className="bn-photos-empty">{emptyHint || 'Aucun texte publié pour le moment.'}</p>;
  }

  return (
    <div>
      {genres.length >= 2 && (
        <div className="bn-filters" role="group" aria-label="Genres" style={{ marginBottom: 24 }}>
          <button type="button" className="bn-fpill" aria-pressed={genre === 'all'} onClick={() => setGenre('all')}>Tous</button>
          {genres.map((g) => (
            <button type="button" key={g} className="bn-fpill" aria-pressed={genre === g} onClick={() => setGenre(g)}>{g}</button>
          ))}
        </div>
      )}
      <div className="bn-wgrid">
        {visible.map((w, i) => (
          <div key={w.id} style={{ animationDelay: `${Math.min(i * 0.06, 0.4)}s`, display: 'flex' }}>
            <WritingCard work={w} to={cardTo ? cardTo(w) : undefined} />
          </div>
        ))}
      </div>
      {visible.length === 0 && <p className="bn-muted bn-center" style={{ padding: '24px 0' }}>Aucun texte dans ce genre.</p>}
    </div>
  );
}
