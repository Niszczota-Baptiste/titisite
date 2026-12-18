import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { trackClick } from '../../api/client';
import { Icon } from '../../site/Icon';
import { flattenBooks } from './tree';
import { WritingCard } from './WritingCard';

// Les tomes d'une saga, en liens directs sous sa carte (frères du lien de la
// carte : un lien ne peut pas en contenir un autre).
function SubBooks({ entry, to }) {
  const navigate = useNavigate();
  const rows = flattenBooks(entry.children, 1);
  if (!rows.length || !to) return null;
  return (
    <ul className="bn-wsubs">
      {rows.map(({ entry: b, depth }) => {
        const dest = to(b);
        return (
          <li key={b.id || b.slug} style={depth ? { paddingLeft: 16 } : undefined}>
            <a href={dest} onClick={(e) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault(); trackClick(dest, 'writing_nav'); navigate(dest);
            }}>
              <Icon name="book" size={14} />
              <span className="bn-wsubs-t">{b.title}</span>
              {b.chapterCount > 0 && <span className="bn-wsubs-n">{b.chapterCount} ch.</span>}
              <Icon name="arrow" size={13} className="bn-wsubs-go" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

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
          <div key={w.id} className="bn-wcell" style={{ animationDelay: `${Math.min(i * 0.06, 0.4)}s` }}>
            <WritingCard work={w} to={cardTo ? cardTo(w) : undefined} />
            <SubBooks entry={w} to={cardTo} />
          </div>
        ))}
      </div>
      {visible.length === 0 && <p className="bn-muted bn-center" style={{ padding: '24px 0' }}>Aucun texte dans ce genre.</p>}
    </div>
  );
}
