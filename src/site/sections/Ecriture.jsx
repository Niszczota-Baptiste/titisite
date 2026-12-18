// « Écriture » : la vision qui porte les livres (dépliable), puis les univers
// et leurs livres. Même gabarit que le lecteur de musique (un panneau « à la
// une » puis la liste), pour que l'écriture prenne autant de place que la
// musique dans « Ce que je crée ». Les tomes d'une saga sont listés à plat,
// en retrait : on atteint « Livre 1 » sans ouvrir chaque niveau.
import { Fragment, useEffect, useId, useMemo, useState } from 'react';
import { hexToRgb } from '../../components/writing/tokens';
import { firstReadable, flattenBooks, lastRead } from '../../components/writing/tree';
import { Icon } from '../Icon';
import { useSite } from '../SiteContext';
import { ACCENT, VISION_QUOTE } from '../strings';
import { WRITING_VISION } from '../vision';
import { SectionHead, SiteLink, countText } from './common';

const STATUS = {
  wip: { key: 'statusWip', cls: 'bn-badge--wip' },
  termine: { key: 'statusDone', cls: 'bn-badge--done' },
  brouillon: { key: 'statusDraft', cls: 'bn-badge--soft' },
};

function StatusBadge({ status }) {
  const { t } = useSite();
  const s = STATUS[status];
  if (!s) return null;
  return <span className={`bn-badge ${s.cls}`}>{t(s.key)}</span>;
}

function Cover({ world, to }) {
  return (
    <SiteLink to={to} className="bn-lib-cover" aria-hidden="true" tabIndex={-1}>
      {world.coverImage ? (
        <img src={world.coverImage} alt="" loading="lazy" decoding="async" />
      ) : (
        <>
          <span className="bn-lib-mark" lang="ko">{world.titleKr || (world.title || '').slice(0, 1)}</span>
          <span className="bn-lib-lines">{[72, 54, 64].map((w, i) => <i key={i} style={{ width: `${w}%`, opacity: 1 - i * 0.25 }} />)}</span>
        </>
      )}
    </SiteLink>
  );
}

// Une ligne par livre ; les tomes d'une saga sont listés juste en dessous,
// en retrait, avec leur propre lien : « Livre 1 » est à un clic.
function BookRow({ world, book, depth = 0 }) {
  const { t } = useSite();
  const to = `/projets/ecriture/${world.slug}/${book.slug}`;
  return (
    <li style={depth ? { '--depth': depth } : undefined} className={depth ? 'is-sub' : undefined}>
      <SiteLink to={to} className="bn-book">
        <span className="bn-book-ic" aria-hidden="true"><Icon name={book.childCount > 0 ? 'feather' : 'book'} size={16} /></span>
        <span className="bn-book-b">
          <span className="bn-book-t">{book.title}{book.titleKr && <small lang="ko">{book.titleKr}</small>}</span>
          {book.subtitle && <span className="bn-book-s">{book.subtitle}</span>}
        </span>
        <span className="bn-book-meta">
          {book.track && <span className="bn-badge bn-badge--soft" title={t('soundtrack')}><Icon name="note" size={11} /></span>}
          {book.chapterCount > 0 && <span className="bn-book-n">{book.chapterCount} ch.</span>}
          {book.type && <span className="bn-badge bn-badge--soft">{book.type}</span>}
          <StatusBadge status={book.status} />
        </span>
        <span className="bn-book-go" aria-hidden="true"><Icon name="arrow" size={16} /></span>
      </SiteLink>
    </li>
  );
}

// « Ma vision » : la citation, puis l'explication qui se déplie dessous.
function WritingVision() {
  const { t, tx, lang } = useSite();
  const [open, setOpen] = useState(false);
  const id = useId();
  const v = WRITING_VISION[lang] || WRITING_VISION.fr;
  return (
    <div className={`bn-wv glass${open ? ' is-open' : ''}`}>
      <div className="bn-wv-head">
        <svg className="bn-wv-path" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <path d="M6 58 C 22 52, 30 44, 26 36 S 30 20, 46 14" />
          <circle cx="50" cy="12" r="4" />
          <path className="bn-wv-ridge" d="M2 40 L14 30 L22 36 L34 24 L46 34 L56 28 L62 32" />
        </svg>
        <div className="bn-wv-q">
          <p className="bn-kicker">{t('myVision')}</p>
          <blockquote><p>{tx(VISION_QUOTE)}</p></blockquote>
        </div>
        <button type="button" className="bn-btn bn-btn--ghost bn-btn--sm bn-wv-toggle" aria-expanded={open} aria-controls={id}
          onClick={() => setOpen((o) => !o)}>
          {open ? t('visionClose') : t('readVision')}<Icon name="chevronDown" size={15} className="bn-wv-chev" />
        </button>
      </div>
      <div id={id} className="bn-wv-body" role="region" aria-label={v.title}>
        <div className="bn-wv-inner">
          <div className="bn-wv-pad">
            <h3 className="bn-wv-title">{v.title}</h3>
            <p className="bn-wv-intro">{v.intro}</p>
            <ol className="bn-wv-steps">
              {v.steps.map((s, i) => (
                <li key={s.k}>
                  <span className="bn-wv-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                  <p className="bn-wv-k">{s.k}</p>
                  <h4 className="bn-wv-t">{s.t}</h4>
                  <p className="bn-wv-p">{s.p}</p>
                </li>
              ))}
            </ol>
            <div className="bn-wv-cycle">
              <p className="bn-kicker">{v.cycleLabel}</p>
              <ol>
                {v.cycle.map((c, i) => (
                  <Fragment key={c}>
                    <li>{c}</li>
                    {i < v.cycle.length - 1 && <Icon name="arrow" size={14} className="bn-wv-arrow" />}
                  </Fragment>
                ))}
                <Icon name="arrow" size={14} className="bn-wv-arrow bn-wv-loop" />
              </ol>
            </div>
            <p className="bn-wv-outro">{v.outro}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function EcritureSection() {
  const { t, lang, worlds, worldsLoading } = useSite();
  const list = worlds || [];
  const [sel, setSel] = useState(0);
  useEffect(() => { if (sel >= list.length) setSel(0); }, [list.length, sel]);
  const w = list[sel] || null;
  const wRgb = (w && hexToRgb(w.accentColor)) || ACCENT.rgb;
  const books = (w && w.entries) || [];
  const totalBooks = list.reduce((n, x) => n + (x.bookCount ?? (x.entries || []).length), 0);
  const worldPath = w ? `/projets/ecriture/${w.slug}` : '/projets/ecriture';
  const rows = useMemo(() => flattenBooks(books, 2), [books]);
  const start = useMemo(() => firstReadable(books), [books]);
  const resume = useMemo(() => (w ? lastRead(w.slug, books) : null), [w, books]);
  const go = resume || start;

  return (
    <section id="ecriture" className="bn-sec" aria-labelledby="h-ecriture">
      <SectionHead id="h-ecriture" title={t('ecriture')} sub={t('ecritureSub')} />
      <WritingVision />
      <div className="bn-lib glass" style={{ '--wc': wRgb }}>
        {!w ? (
          <p className="bn-lib-empty">{worldsLoading ? t('loading') : t('writingEmpty')}</p>
        ) : (
          <>
            {list.length > 1 && (
              <div className="bn-lib-tabs" role="group" aria-label={t('worlds')}>
                {list.map((x, i) => (
                  <button key={x.slug} type="button" className="bn-fpill" aria-pressed={i === sel} onClick={() => setSel(i)}>{x.title}</button>
                ))}
              </div>
            )}
            <div className="bn-lib-top">
              <div className="bn-lib-info">
                <p className="bn-kicker">{t('worldLabel')}</p>
                <h3 className="bn-lib-title">
                  {w.title}
                  {w.titleKr && <span className="bn-lib-kr" lang="ko">{w.titleKr}</span>}
                </h3>
                {w.subtitle && <p className="bn-lib-sub">{w.subtitle}</p>}
                {w.description && <p className="bn-lib-desc">{w.description}</p>}
                <div className="bn-lib-stats">
                  <span><small>{t('books')}</small><b>{w.bookCount ?? books.length}</b></span>
                  {w.charCount > 0 && <span><small>{t('chars')}</small><b>{w.charCount}</b></span>}
                  {(w.tags || []).length > 0 && <span><small>Genres</small><b>{w.tags.slice(0, 3).join(' · ')}</b></span>}
                </div>
                <div className="bn-lib-actions">
                  {go && (
                    <SiteLink to={`${worldPath}/${go.slug}`} className="bn-btn bn-btn--accent bn-btn--sm">
                      <Icon name="book" size={15} />{t(resume ? 'resumeReading' : 'startReading')} · {go.title}
                    </SiteLink>
                  )}
                  <SiteLink to={worldPath} className={`bn-btn bn-btn--${go ? 'ghost' : 'accent'} bn-btn--sm`}>{t('enterWorld')}<Icon name="arrow" size={15} /></SiteLink>
                </div>
              </div>
              <Cover world={w} to={worldPath} />
            </div>
            {books.length > 0 && (
              <ol className="bn-books" aria-label={`${t('books')} — ${w.title}`}>
                {rows.map(({ entry, depth }) => <BookRow key={entry.id || entry.slug} world={w} book={entry} depth={depth} />)}
              </ol>
            )}
            <div className="bn-lib-foot">
              <span className="bn-count">
                {list.length} {t('worlds').toLowerCase()} · {countText(t, lang, totalBooks, 'nBook', 'nBooks')}
              </span>
              <SiteLink to="/projets/ecriture" className="bn-textlink">{t('allWorlds')}<Icon name="arrow" size={14} /></SiteLink>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
