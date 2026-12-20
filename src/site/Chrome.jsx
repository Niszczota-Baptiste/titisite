// Habillage commun du site public (portfolio v5) : barre du haut, menu mobile,
// recherche Ctrl K, ouverture animée des pages, pied de page et easter egg.
//
// En haut de page : barre flottante (Accueil › Mon parcours | Ce que je crée).
// Dès qu'on descend : une barre pleine largeur prend le relais avec les sections
// de la page et la progression de lecture. Les sous-pages (écriture, photos,
// détail d'un projet) gardent la barre pleine largeur en permanence.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { flattenBooks } from '../components/writing/tree';
import { decomposeHangul, scrambleLike } from './fx';
import { Icon, SECTION_ICONS } from './Icon';
import { sectionTitle } from './labels';
import { PAGES, PAGE_ICONS, contactPage, sectionLabelKey, sectionPath } from './routes';
import { useSite, useWidth } from './SiteContext';
import { LANGS, PAGE_WORDS, UI } from './strings';

function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

// Nom d'une section, accordé au nombre d'éléments (« Expériences », « Formation »…)
export function useSectionLabel() {
  const { t, data } = useSite();
  return (id) => sectionTitle(t, sectionLabelKey(id), data);
}

function sectionsOf(ctx, p) {
  return (ctx.pageSections && ctx.pageSections[p]) || PAGES[p]?.sections || [];
}

// ── Petits éléments ────────────────────────────────────────────────────────

function NavPill({ href, icon, current, small, iconOnly, onClick, children }) {
  return (
    <a href={href} className={`bn-pill${small ? ' bn-pill--sm' : ''}${iconOnly ? ' bn-pill--icon' : ''}`} aria-current={current || undefined}
      aria-label={iconOnly ? children : undefined} title={iconOnly ? children : undefined}
      onClick={(e) => { e.preventDefault(); onClick(); }}>
      {icon && <Icon name={icon} size={16} />}{!iconOnly && <span>{children}</span>}
    </a>
  );
}

export function IconBtn({ icon, label, onClick, pressed, expanded, disabled, className, size = 18 }) {
  return (
    <button type="button" className={`bn-ibtn ${className || ''}`} aria-label={label} title={label} onClick={onClick}
      aria-pressed={pressed == null ? undefined : !!pressed} aria-expanded={expanded == null ? undefined : !!expanded} disabled={disabled}>
      <Icon name={icon} size={size} />
    </button>
  );
}

export function Seg({ value, options, onChange, label }) {
  return (
    <div className="bn-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" aria-pressed={value === o.v} title={o.title} aria-label={o.aria} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

// Langue, dans la barre : un bouton compact (globe + code) qui ouvre un petit
// menu vitré. Le menu est porté dans <body> : la barre flottante coupe ce qui
// dépasse d'elle (overflow: hidden).
function LangMenu() {
  const { lang, setLang, t } = useSite();
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const menu = useRef(null);
  const open = !!pos;
  const cur = LANGS.find((l) => l.code === lang) || LANGS[0];
  const close = (refocus) => { setPos(null); if (refocus) btn.current?.focus({ preventScroll: true }); };
  const toggle = () => {
    if (open) { close(); return; }
    const r = btn.current.getBoundingClientRect();
    setPos({ top: Math.round(r.bottom + 8), right: Math.round(window.innerWidth - r.right) });
  };
  useEffect(() => {
    if (!open) return undefined;
    const items = () => Array.from(menu.current?.querySelectorAll('[role="menuitemradio"]') || []);
    const raf = requestAnimationFrame(() => {
      const list = items();
      (list.find((el) => el.getAttribute('aria-checked') === 'true') || list[0])?.focus({ preventScroll: true });
    });
    const onDown = (e) => {
      if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (e.key === 'Tab') { close(); return; }
      const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      const list = items();
      const k = list.indexOf(document.activeElement);
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1
        : (k + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      list[n]?.focus({ preventScroll: true });
    };
    const onAway = () => close();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onAway);
    window.addEventListener('scroll', onAway, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onAway);
      window.removeEventListener('scroll', onAway);
    };
  }, [open]); // eslint-disable-line
  return (
    <>
      <button ref={btn} type="button" className="bn-langbtn" aria-haspopup="menu" aria-expanded={open}
        aria-label={`${t('language')} : ${cur.native}`} title={t('language')} onClick={toggle}>
        <Icon name="globe" size={16} className="bn-langbtn-globe" />
        <span>{cur.label}</span>
        <Icon name="chevronDown" size={14} className="bn-langbtn-chev" />
      </button>
      {open && createPortal(
        <div ref={menu} role="menu" aria-label={t('language')} className="bn-langmenu glass" style={{ top: pos.top, right: pos.right }}>
          {LANGS.map((l) => (
            <button key={l.code} type="button" role="menuitemradio" aria-checked={l.code === lang} className="bn-langopt"
              onClick={() => { setLang(l.code); close(true); }}>
              <span className="bn-langopt-code">{l.label}</span>
              <span className="bn-langopt-name" lang={l.code}>{l.native}</span>
              <Icon name="check" size={16} className="bn-langopt-check" />
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

// Langue, dans le menu mobile : commande segmentée au curseur glissant.
function LangSeg() {
  const { lang, setLang, t } = useSite();
  const i = Math.max(0, LANGS.findIndex((l) => l.code === lang));
  return (
    <div className="bn-langseg" role="radiogroup" aria-label={t('language')} style={{ '--i': i, '--n': LANGS.length }}>
      <span className="bn-langseg-thumb" aria-hidden="true" />
      {LANGS.map((l) => (
        <button key={l.code} type="button" role="radio" aria-checked={l.code === lang} className="bn-langseg-opt"
          lang={l.code} onClick={() => setLang(l.code)}>{l.native}</button>
      ))}
    </div>
  );
}

function ScrollLine() {
  const ref = useRef(null);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      if (ref.current) ref.current.style.transform = `scaleX(${Math.min(1, window.scrollY / max)})`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);
  return <span className="bn-scrollline" aria-hidden="true"><i ref={ref} /></span>;
}

// Vrai dès qu'on a quitté le haut de la page (avec un écart pour éviter le clignotement)
function useScrolled(on, off) {
  const [scrolled, setScrolled] = useState(() => (window.scrollY || 0) > on);
  useEffect(() => {
    let raf = 0;
    const check = () => { raf = 0; const y = window.scrollY || 0; setScrolled((prev) => (prev ? y > off : y > on)); };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [on, off]);
  return scrolled;
}

// ── Navigation ─────────────────────────────────────────────────────────────

// Sur l'accueil : Accueil + les deux moitiés ; ailleurs : Accueil › [Mon parcours | Ce que je crée]
function PageNav({ compact }) {
  const { t, page, go, reduced, sub } = useSite();
  const to = (p) => () => {
    if (p === page && !sub) window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    else go(PAGES[p].path);
  };
  if (page === 'home' || page === 'notfound') {
    return (
      <>
        <NavPill href="/" icon="home" current={page === 'home' ? 'page' : null} onClick={to('home')}>{t('home')}</NavPill>
        <NavPill href={PAGES.profil.path} onClick={to('profil')}>{t('profil')}</NavPill>
        <NavPill href={PAGES.creations.path} onClick={to('creations')}>{t('creations')}</NavPill>
      </>
    );
  }
  return (
    <>
      <NavPill href="/" icon="home" iconOnly={compact} onClick={to('home')}>{t('home')}</NavPill>
      <Icon name="chevron" size={16} className="bn-crumb-chev" />
      <div className="bn-group">
        {['profil', 'creations'].map((p) => (
          <NavPill key={p} href={PAGES[p].path} small current={page === p ? 'page' : null} onClick={to(p)}>{t(p)}</NavPill>
        ))}
      </div>
    </>
  );
}

// Les sections de la page, qui suivent le défilement (barre pleine largeur)
function SectionTabs() {
  const ctx = useSite();
  const { t, page, section, goSection } = ctx;
  const label = useSectionLabel();
  const ids = sectionsOf(ctx, page);
  if (!ids.length || page === 'home') return null;
  return (
    <nav className="bn-tabs" aria-label={t('sections')}>
      {ids.map((id) => (
        <a key={id} href={sectionPath(page, id)} className="bn-tab" aria-current={section === id ? 'location' : undefined}
          onClick={(e) => { e.preventDefault(); goSection(id, page); }}>{label(id)}</a>
      ))}
    </nav>
  );
}

function HeaderActions({ bar, w, mobile, menuOpen, onMenu, extra }) {
  const ctx = useSite();
  const { t, page, theme, setTheme, themeLocked, paused, setPaused, reduced, openDialog, goSection } = ctx;
  const showPause = !mobile && w >= (bar ? 1400 : 1180);
  const showLang = !mobile && (!bar || w >= 1180);
  const ctaIcon = w < 1100;
  const cPage = contactPage(page, ctx.pageSections);
  return (
    <div className="bn-hright">
      {extra}
      {showPause && <IconBtn icon={paused ? 'play' : 'pause'} label={t('motionPause')} pressed={paused} onClick={() => setPaused(!paused)} disabled={reduced} />}
      {!mobile && !themeLocked && <IconBtn icon={theme === 'day' ? 'moon' : 'sun'} label={theme === 'day' ? t('toNight') : t('toDay')} onClick={() => setTheme(theme === 'day' ? 'night' : 'day')} />}
      {showLang && <LangMenu />}
      <IconBtn icon="search" label={t('searchHint')} onClick={() => openDialog({ type: 'palette' })} />
      {!mobile && (
        <a href={sectionPath(cPage, 'contact')} className={`bn-btn bn-btn--solid bn-btn--sm bn-hcta${ctaIcon ? ' is-icon' : ''}`}
          aria-label={ctaIcon ? t('cta2') : undefined} title={ctaIcon ? t('cta2') : undefined}
          onClick={(e) => { e.preventDefault(); goSection('contact', cPage); }}>
          <Icon name="mail" size={15} />{!ctaIcon && <span>{t('cta2')}</span>}
        </a>
      )}
      {mobile && <IconBtn icon="menu" label={t('menu')} expanded={menuOpen} onClick={onMenu} />}
    </div>
  );
}

function Logo({ bar, onClick }) {
  const { t } = useSite();
  if (bar) {
    return (
      <a href="/" className="bn-bar-logo" aria-label={`Baptiste Niszczota, ${t('home')}`} onClick={onClick}>
        <span aria-hidden="true">Baptiste<b>.</b></span>
      </a>
    );
  }
  return (
    <a href="/" className="bn-logo" aria-label={`Baptiste Niszczota, ${t('home')}`} onClick={onClick}>
      <span className="bn-logo-text" aria-hidden="true"><span className="bn-logo-name">Baptiste<b>.</b></span><span className="bn-logo-sub">{t('siteLabel')}</span></span>
    </a>
  );
}

export function Header() {
  const { t, page, section, go, reduced } = useSite();
  const label = useSectionLabel();
  const w = useWidth();
  const [menuOpen, setMenuOpen] = useState(false);
  const scrolled = useScrolled(90, 40);
  const mobile = w < 900;
  const toHome = (e) => {
    e.preventDefault();
    if (page === 'home') window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    else go('/');
  };
  const here = page === 'home' || page === 'notfound'
    ? (section ? label(section) : t('home'))
    : t(page) + (section ? ` · ${label(section)}` : '');
  const actions = (bar) => <HeaderActions bar={bar} w={w} mobile={mobile} menuOpen={menuOpen} onMenu={() => setMenuOpen(true)} />;
  return (
    <header className="bn-top">
      <div className={`bn-header glass${scrolled ? ' is-away' : ''}`} inert={scrolled ? '' : undefined}>
        <Logo onClick={toHome} />
        {!mobile && <span className="bn-vsep" aria-hidden="true" />}
        {!mobile && <nav className="bn-crumbs" aria-label={t('breadcrumb')}><PageNav /></nav>}
        {actions(false)}
      </div>
      <div className={`bn-bar glass${scrolled ? ' is-in' : ''}`} inert={scrolled ? undefined : ''}>
        <div className="bn-bar-in">
          <Logo bar onClick={toHome} />
          {!mobile && <nav className="bn-crumbs" aria-label={t('breadcrumb')}><PageNav compact /></nav>}
          {!mobile && <SectionTabs />}
          {mobile && <p className="bn-bar-here">{here}</p>}
          {actions(true)}
        </div>
        <ScrollLine />
      </div>
      {mobile && menuOpen && <MobileMenu onClose={() => setMenuOpen(false)} />}
    </header>
  );
}

// Barre des sous-pages : Accueil › Mon parcours | Ce que je crée › … › page courante
export function SubHeader({ crumbs = [], extra }) {
  const { t, go } = useSite();
  const w = useWidth();
  const [menuOpen, setMenuOpen] = useState(false);
  const mobile = w < 900;
  const last = crumbs[crumbs.length - 1];
  const parents = crumbs.slice(0, -1);
  return (
    <header className="bn-top">
      <div className="bn-bar bn-bar--sub glass">
        <div className="bn-bar-in">
          <Logo bar onClick={(e) => { e.preventDefault(); go('/'); }} />
          {!mobile && (
            <nav className="bn-crumbs" aria-label={t('breadcrumb')} style={{ minWidth: 0, flexShrink: 1 }}>
              <PageNav compact />
              {parents.map((c) => (
                <Fragment key={c.to || c.label}>
                  <Icon name="chevron" size={16} className="bn-crumb-chev" />
                  <NavPill href={c.to} small onClick={() => go(c.to)}>{c.label}</NavPill>
                </Fragment>
              ))}
              {last && <><Icon name="chevron" size={16} className="bn-crumb-chev" /><span className="bn-crumb-cur" aria-current="page">{last.label}</span></>}
            </nav>
          )}
          {mobile && (
            <>
              {parents.length > 0 && (
                <IconBtn icon="back" label={`${t('back')} — ${parents[parents.length - 1].label}`} className="bn-ibtn--ghost" onClick={() => go(parents[parents.length - 1].to)} />
              )}
              <p className="bn-bar-here">{last ? last.label : t('creations')}</p>
            </>
          )}
          <HeaderActions bar w={w} mobile={mobile} menuOpen={menuOpen} onMenu={() => setMenuOpen(true)} extra={extra && <span className="bn-bar-extra">{extra}</span>} />
        </div>
        <ScrollLine />
      </div>
      {mobile && menuOpen && <MobileMenu onClose={() => setMenuOpen(false)} />}
    </header>
  );
}

function MobileMenu({ onClose }) {
  const ctx = useSite();
  const { t, go, goSection, page, section, theme, setTheme, themeLocked, paused, setPaused, reduced } = ctx;
  const label = useSectionLabel();
  const act = (fn) => (e) => { e.preventDefault(); onClose(); fn(); };
  return (
    <Dialog onClose={onClose} labelledBy="bn-mm-t" className="bn-dlg--sheet" align="top">
      <DlgHead id="bn-mm-t" title={t('menu')} onClose={onClose} />
      <nav className="bn-mm-nav" aria-label={t('menu')}>
        {['home', 'profil', 'creations'].map((p) => (
          <Fragment key={p}>
            <a href={PAGES[p].path} className="bn-mm-link" aria-current={page === p ? 'page' : undefined} onClick={act(() => go(PAGES[p].path))}>
              <Icon name={PAGE_ICONS[p]} size={18} />{t(p)}
            </a>
            {sectionsOf(ctx, p).map((id) => (
              <a key={id} href={sectionPath(p, id)} className="bn-mm-link is-sub" aria-current={page === p && section === id ? 'location' : undefined} onClick={act(() => goSection(id, p))}>
                <Icon name={SECTION_ICONS[id]} size={16} />{label(id)}
              </a>
            ))}
          </Fragment>
        ))}
      </nav>
      <div className="bn-mm-ctrl">
        <LangSeg />
        {!themeLocked && (
          <Seg value={theme} onChange={setTheme} label={t('theme')} options={[
            { v: 'day', label: <Icon name="sun" size={15} />, title: t('toDay'), aria: t('toDay') },
            { v: 'night', label: <Icon name="moon" size={15} />, title: t('toNight'), aria: t('toNight') },
          ]} />
        )}
        {!reduced && (
          <button type="button" className="bn-chipbtn" aria-pressed={paused} onClick={() => setPaused(!paused)}>
            <Icon name={paused ? 'play' : 'pause'} size={15} />{t('motionPause')}
          </button>
        )}
      </div>
    </Dialog>
  );
}

// ── Dialogues ──────────────────────────────────────────────────────────────

export function Dialog({ onClose, labelledBy, className, align, children }) {
  const panel = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement;
    const p = panel.current;
    const list = () => Array.from(p.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select,[tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.getClientRects().length > 0);
    const first = p.querySelector('[data-autofocus]') || list()[0];
    try { (first || p).focus({ preventScroll: true }); } catch { /* ignore */ }
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRef.current(); return; }
      if (e.key === 'Tab') {
        const f = list(); if (!f.length) return;
        const a = f[0]; const z = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === a || !p.contains(document.activeElement))) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && (document.activeElement === z || !p.contains(document.activeElement))) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const ov = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = ov;
      if (prev && prev.focus && document.contains(prev)) { try { prev.focus({ preventScroll: true }); } catch { /* ignore */ } }
    };
  }, []);
  return createPortal(
    <div className={`bn-dlg-root${align ? ` bn-dlg-root--${align}` : ''}`}>
      <div className="bn-dlg-overlay" aria-hidden="true" onClick={() => closeRef.current()} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1} className={`bn-dlg glass ${className || ''}`}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function DlgHead({ id, title, onClose }) {
  const { t } = useSite();
  return (
    <div className="bn-dlg-head">
      <h2 id={id} className="bn-dlg-title">{title}</h2>
      <IconBtn icon="close" label={t('close')} onClick={onClose} />
    </div>
  );
}

// Raccourcis clavier globaux : Ctrl/⌘ K et « / » ouvrent la recherche
export function useSearchShortcut() {
  const { dialog, openDialog } = useSite();
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target && e.target.tagName) || '';
      const typing = /INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        openDialog(dialog && dialog.type === 'palette' ? null : { type: 'palette' });
      } else if (e.key === '/' && !typing && !dialog) {
        e.preventDefault();
        openDialog({ type: 'palette' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, openDialog]);
}

export function Dialogs() {
  const { dialog, closeDialog, egg, setEgg } = useSite();
  return (
    <>
      {dialog && dialog.type === 'palette' && <Palette onClose={closeDialog} />}
      {egg && <EasterEgg onClose={() => setEgg(false)} />}
    </>
  );
}

// ── Recherche (Ctrl K) ─────────────────────────────────────────────────────

function buildResults(q, ctx) {
  const { t, go, goSection, setFocusProject, setFocusTrack, searchData = {} } = ctx;
  const nq = norm(q.trim());
  const has = (arr) => !nq || arr.some((s) => norm(s).includes(nq));
  const all = (k) => LANGS.map((l) => UI[l.code][k]);
  const groups = [];
  const pages = ['home', 'profil', 'creations'].filter((k) => has(all(k)));
  if (pages.length) {
    groups.push({ key: 'pages', label: t('pages'), items: pages.map((k) => ({ key: `p${k}`, title: t(k), meta: PAGES[k].path, icon: PAGE_ICONS[k], run: () => go(PAGES[k].path) })) });
  }
  if (nq) {
    const secs = [];
    Object.keys(PAGES).forEach((pg) => sectionsOf(ctx, pg).forEach((id) => { if (has(all(sectionLabelKey(id)))) secs.push({ pg, id }); }));
    if (secs.length) {
      groups.push({ key: 'sections', label: t('sections'), items: secs.map((x) => ({ key: `s${x.pg}${x.id}`, title: sectionTitle(t, sectionLabelKey(x.id), ctx.data), meta: t(x.pg), icon: SECTION_ICONS[x.id], run: () => goSection(x.id, x.pg) })) });
    }
  }
  const projects = searchData.projects || [];
  const projs = projects.filter((p) => !nq || has([p.title, p.type].concat(p.tags || [], Object.values(p.desc || {}))));
  if (projs.length) {
    groups.push({ key: 'projects', label: t('projects'), items: projs.slice(0, nq ? 6 : 4).map((p) => ({ key: `j${p.id}`, title: p.title, meta: p.type, icon: 'code', run: () => { goSection('projects', 'creations'); if (setFocusProject) setFocusProject(p.id); } })) });
  }
  const worlds = searchData.worlds || [];
  const texts = [];
  worlds.forEach((w) => {
    if (has([w.title, w.titleKr, w.subtitle].concat(w.tags || []))) texts.push({ key: `w${w.slug}`, title: w.title, meta: t('worldLabel'), icon: 'feather', run: () => go(`/projets/ecriture/${w.slug}`) });
    // Les tomes d'une saga sont cherchables aussi (« livre 1 » mène droit au texte).
    flattenBooks(w.entries, 3).forEach(({ entry: b }) => {
      if (nq && has([b.title, b.titleKr, b.subtitle, b.type])) texts.push({ key: `b${w.slug}/${b.slug}`, title: b.title, meta: w.title, icon: 'book', run: () => go(`/projets/ecriture/${w.slug}/${b.slug}`) });
    });
  });
  if (texts.length) groups.push({ key: 'ecriture', label: t('ecriture'), items: texts.slice(0, nq ? 8 : 3) });
  if (nq) {
    const trs = (searchData.tracks || []).map((tr, i) => ({ tr, i })).filter((x) => has([x.tr.title, x.tr.genre]));
    if (trs.length) {
      groups.push({ key: 'tracks', label: t('tracks'), items: trs.map((x) => ({ key: `tr${x.i}`, title: x.tr.title, meta: x.tr.duration || x.tr.genre, icon: 'note', run: () => { goSection('music', 'creations'); if (setFocusTrack) setFocusTrack(x.i); } })) });
    }
  }
  return groups;
}

function Palette({ onClose }) {
  const ctx = useSite();
  const { t, lang } = ctx;
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const groups = useMemo(() => buildResults(q, ctx), [q, lang, ctx.page, ctx.searchData]); // eslint-disable-line
  const flat = [];
  groups.forEach((g) => g.items.forEach((it) => flat.push(it)));
  const run = (it) => { onClose(); setTimeout(it.run, 0); };
  useEffect(() => {
    const el = document.getElementById(`pal-${sel}`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [sel]);
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(flat.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && flat[sel]) { e.preventDefault(); run(flat[sel]); }
  };
  let idx = -1;
  return (
    <Dialog onClose={onClose} labelledBy="bn-pal-t" className="bn-dlg--palette" align="top">
      <h2 id="bn-pal-t" className="sr-only">{t('search')}</h2>
      <div className="bn-pal-in">
        <Icon name="search" size={18} />
        <input data-autofocus type="text" role="combobox" aria-expanded="true" aria-controls="bn-pal-list" aria-autocomplete="list"
          aria-activedescendant={flat[sel] ? `pal-${sel}` : undefined} aria-label={t('search')} placeholder={t('palettePlaceholder')}
          value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} onKeyDown={onKey} autoComplete="off" spellCheck="false" />
        <kbd className="bn-kbd">Esc</kbd>
      </div>
      <div className="bn-pal-list" id="bn-pal-list" role="listbox" aria-label={t('search')}>
        {flat.length === 0 && <p className="bn-empty">{t('paletteEmpty', { q })}</p>}
        {groups.map((g) => (
          <div key={g.key} role="group" aria-labelledby={`palg-${g.key}`}>
            <p className="bn-pal-g" id={`palg-${g.key}`}>{g.label}</p>
            {g.items.map((it) => {
              idx += 1;
              const my = idx;
              return (
                <div key={it.key} id={`pal-${my}`} role="option" aria-selected={my === sel} className={`bn-pal-it${my === sel ? ' is-sel' : ''}`}
                  onMouseMove={() => { if (sel !== my) setSel(my); }} onClick={() => run(it)}>
                  <span className="bn-pal-ic"><Icon name={it.icon} size={15} /></span>
                  <span className="bn-pal-tt">{it.title}</span>
                  <span className="bn-pal-meta">{it.meta}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="bn-pal-hint">{t('paletteHint')}</p>
    </Dialog>
  );
}

// ── Pied de page ───────────────────────────────────────────────────────────

export function Footer() {
  const { t, setEgg } = useSite();
  const [clicks, setClicks] = useState(0);
  const onEgg = () => { const n = clicks + 1; if (n >= 3) { setEgg(true); setClicks(0); } else setClicks(n); };
  return (
    <footer className="bn-footer">
      <div className="bn-wrap bn-footer-in">
        <p className="bn-foot-copy">© {new Date().getFullYear()} Baptiste Niszczota — {t('rights')}</p>
        <button type="button" className="bn-egg" lang="ko" aria-label="한" title="클릭하세요 :)" onClick={onEgg}>한</button>
      </div>
    </footer>
  );
}

// ── Ouverture de « Mon parcours » et « Ce que je crée » ────────────────────
// Le nom de la page se décode à travers les quatre langues (FR · EN · KO · ES),
// la page se met en place derrière, puis le rideau se lève. Clic ou Échap pour passer.

const INTRO_LANGS = ['fr', 'en', 'ko', 'es'];

export function PageIntro({ intro, onCovered, onDone }) {
  const { lang } = useSite();
  const rootRef = useRef(null);
  const wordRef = useRef(null);
  const langsRef = useRef(null);
  const cb = useRef({ onCovered, onDone });
  cb.current = { onCovered, onDone };
  const skipRef = useRef(() => {});
  const order = INTRO_LANGS.filter((l) => l !== lang).concat(INTRO_LANGS.includes(lang) ? [lang] : []);

  useEffect(() => {
    const words = PAGE_WORDS[intro.page];
    const IN = 200; const STEP = 300; const LAST = 520; const OUT = 560; const DECODE = 0.6;
    const starts = order.map((_, i) => IN + i * STEP);
    const end = IN + (order.length - 1) * STEP + LAST;
    const root = rootRef.current;
    let raf = 0; let covered = false; let out = false; let lastPaint = 0; let timer = 0;
    const t0 = performance.now();

    const cover = () => { if (!covered) { covered = true; cb.current.onCovered(); } };
    const finish = () => {
      if (out) return;
      out = true; cover();
      cancelAnimationFrame(raf);
      const w = words[lang] || words.fr;
      if (wordRef.current) { wordRef.current.textContent = w; wordRef.current.lang = lang; }
      if (root) root.classList.add('is-out');
      timer = setTimeout(() => cb.current.onDone(), OUT);
    };
    skipRef.current = finish;

    const paint = (i, p) => {
      const chars = Array.from(words[order[i]]);
      const n = p * chars.length;
      if (wordRef.current) {
        wordRef.current.textContent = chars.map((ch, j) => (n >= j + 1 ? ch : scrambleLike(ch))).join('');
        wordRef.current.lang = order[i];
      }
      if (langsRef.current) {
        Array.from(langsRef.current.children).forEach((el, k) => {
          el.className = k === i ? 'is-on' : k < i ? 'is-done' : '';
        });
      }
    };
    const tick = (now) => {
      if (out) return;
      const tt = now - t0;
      if (tt >= IN) cover();
      if (tt >= end) { finish(); return; }
      let i = 0;
      while (i < order.length - 1 && tt >= starts[i + 1]) i++;
      const dur = i === order.length - 1 ? LAST : STEP;
      const p = Math.min(1, Math.max(0, (tt - starts[i]) / (dur * DECODE)));
      if (now - lastPaint > 42 || p >= 1) { lastPaint = now; paint(i, p); }
      raf = requestAnimationFrame(tick);
    };
    paint(0, 0);
    requestAnimationFrame(() => { if (root) root.classList.add('is-in'); });
    raf = requestAnimationFrame(tick);
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); finish(); } };
    window.addEventListener('keydown', onKey);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); window.removeEventListener('keydown', onKey); };
  }, []); // eslint-disable-line

  return createPortal(
    <div ref={rootRef} className="bn-intro" aria-hidden="true" onClick={() => skipRef.current()}>
      <div className="bn-intro-in">
        <p ref={wordRef} className="bn-intro-word" />
        <p ref={langsRef} className="bn-intro-langs">{order.map((l) => <span key={l}>{l.toUpperCase()}</span>)}</p>
      </div>
    </div>,
    document.body,
  );
}

// ── Easter egg : 한 ────────────────────────────────────────────────────────

function EasterEgg({ onClose }) {
  const { t, lang } = useSite();
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const a = setTimeout(() => setStage(1), 300);
    const b = setTimeout(() => setStage(2), 1300);
    const c = setTimeout(() => setStage(3), 2600);
    return () => { clearTimeout(a); clearTimeout(b); clearTimeout(c); };
  }, []);
  const jamo = decomposeHangul('한')[0].parts;
  return (
    <Dialog onClose={onClose} labelledBy="bn-egg-t" className="bn-eggdlg" align="full">
      <div className="bn-egg-stage" onClick={onClose}>
        {[220, 360, 520, 720].map((sz, i) => <span key={sz} className={`bn-egg-ring${i % 2 ? ' is-ccw' : ''}`} style={{ width: sz, height: sz }} aria-hidden="true" />)}
        <h2 id="bn-egg-t" className={`bn-egg-han${stage >= 1 ? ' is-on' : ''}${stage >= 2 ? ' is-small' : ''}`} lang="ko">한</h2>
        {stage >= 2 && (
          <p className="bn-egg-jamo" aria-hidden="true">
            {jamo.map((j, i) => <span key={i} style={{ animationDelay: `${i * 0.12}s` }}><b lang="ko">{j.j}</b><small>{j.r}</small></span>)}
          </p>
        )}
        {stage >= 3 && (
          <div className="bn-egg-poem">
            <p lang="ko">코드와 음악은<br />같은 언어를 말한다</p>
            {lang !== 'ko' && <p className="bn-egg-tr">{t('eggPoem')}</p>}
            <p className="bn-egg-sign" lang="ko">— 바티스트</p>
          </div>
        )}
      </div>
      <button type="button" className="bn-btn bn-btn--ghost bn-btn--sm bn-egg-close" onClick={onClose}>{t('eggClose')}</button>
    </Dialog>
  );
}
