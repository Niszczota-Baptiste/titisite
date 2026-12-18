// « Écriture » : les univers et leurs livres. Même gabarit que le lecteur de
// musique (un panneau « à la une » puis la liste), pour que l'écriture prenne
// autant de place que la musique dans « Ce que je crée ».
import { useEffect, useState } from 'react';
import { hexToRgb } from '../../components/writing/tokens';
import { Icon } from '../Icon';
import { useSite } from '../SiteContext';
import { ACCENT } from '../strings';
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

function BookRow({ world, book }) {
  const { t } = useSite();
  const to = `/projets/ecriture/${world.slug}/${book.slug}`;
  return (
    <li>
      <SiteLink to={to} className="bn-book">
        <span className="bn-book-ic" aria-hidden="true"><Icon name={book.childCount > 0 ? 'feather' : 'book'} size={16} /></span>
        <span className="bn-book-b">
          <span className="bn-book-t">{book.title}{book.titleKr && <small lang="ko">{book.titleKr}</small>}</span>
          {book.subtitle && <span className="bn-book-s">{book.subtitle}</span>}
        </span>
        <span className="bn-book-meta">
          {book.track && <span className="bn-badge bn-badge--soft" title={t('soundtrack')}><Icon name="note" size={11} /></span>}
          {book.type && <span className="bn-badge bn-badge--soft">{book.type}</span>}
          <StatusBadge status={book.status} />
        </span>
        <span className="bn-book-go" aria-hidden="true"><Icon name="arrow" size={16} /></span>
      </SiteLink>
    </li>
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

  return (
    <section id="ecriture" className="bn-sec" aria-labelledby="h-ecriture">
      <SectionHead id="h-ecriture" title={t('ecriture')} sub={t('ecritureSub')} />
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
                  <SiteLink to={worldPath} className="bn-btn bn-btn--accent bn-btn--sm">{t('enterWorld')}<Icon name="arrow" size={15} /></SiteLink>
                  {books[0] && (
                    <SiteLink to={`${worldPath}/${books[0].slug}`} className="bn-btn bn-btn--ghost bn-btn--sm">
                      <Icon name="book" size={15} />{t('read')} · {books[0].title}
                    </SiteLink>
                  )}
                </div>
              </div>
              <Cover world={w} to={worldPath} />
            </div>
            {books.length > 0 && (
              <ol className="bn-books" aria-label={`${t('books')} — ${w.title}`}>
                {books.map((b) => <BookRow key={b.id || b.slug} world={w} book={b} />)}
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
