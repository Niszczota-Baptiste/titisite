import { useNavigate } from 'react-router-dom';
import { trackClick } from '../../api/client';
import { Icon } from '../../site/Icon';
import { hexToRgb } from './tokens';

const STATUS_BADGE = {
  wip:       { label: 'En écriture', cls: 'bn-badge--wip' },
  termine:   { label: 'Terminé', cls: 'bn-badge--done' },
  brouillon: { label: 'Brouillon', cls: 'bn-badge--soft' },
};

// A library card for a universe or a book (site classes `bn-wcard*`, tinted by
// the work's own accent through `--wc`). A real link: middle-click and
// « open in a new tab » work. `to` overrides the navigation target.
export function WritingCard({ work, to }) {
  const navigate = useNavigate();
  const rgb = hexToRgb(work.accentColor) || '201,168,232';
  const badge = STATUS_BADGE[work.status];
  const dest = to || `/projets/ecriture/${work.slug}`;

  return (
    <a
      href={dest}
      className="bn-wcard"
      style={{ '--wc': rgb }}
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        trackClick(dest, 'writing_nav');
        navigate(dest);
      }}
    >
      <div className="bn-wcard-cover">
        {work.coverImage
          ? <img src={work.coverImage} alt="" loading="lazy" decoding="async" />
          : work.titleKr && <span className="bn-wcard-mark" lang="ko" aria-hidden="true">{work.titleKr}</span>}
        {work.type && <span className="bn-wcard-type">{work.type}</span>}
        {badge && <span className={`bn-wcard-status bn-badge ${badge.cls}`}>{badge.label}</span>}
      </div>
      <div className="bn-wcard-b">
        <h3 className="bn-wcard-t">
          {work.title}
          {work.titleKr && <small lang="ko">{work.titleKr}</small>}
        </h3>
        {work.subtitle && <p className="bn-wcard-sub">{work.subtitle}</p>}
        {!!(work.tags || []).length && (
          <ul className="bn-tags">{work.tags.map((tag) => <li key={tag}>{tag}</li>)}</ul>
        )}
        <span className="bn-wcard-go">
          {work.bookCount != null ? `${work.bookCount} livre${work.bookCount > 1 ? 's' : ''} · ` : ''}Lire<Icon name="arrow" size={14} />
        </span>
      </div>
    </a>
  );
}
