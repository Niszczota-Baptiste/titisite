// Site public (logique du portfolio v5) : trois pages — Accueil, « Mon parcours »
// (/parcours) et « Ce que je crée » (/creations) — dont chaque section a sa propre
// adresse (/creations/music, /parcours/experience, /contact…).
//
// Le contenu vient de la base (useContent, /api/ecriture) ; la visibilité et
// l'ordre des sections viennent de l'admin (« Sections du site »).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { api } from '../api/client';
import { useContent } from '../hooks/useContent';
import { usePageMeta } from '../hooks/usePageMeta';
import { Dialogs, Footer, Header, PageIntro, useSearchShortcut } from '../site/Chrome';
import { Atmosphere } from '../site/fx';
import { CreationsPage, HomePage, NotFoundPage, ProfilPage } from '../site/pages';
import { LEGACY_HASH, PAGES, pageCards as cardsOf, pageOfSection, parseRoute, sectionPath, visibleSections } from '../site/routes';
import { SiteProvider, useSite } from '../site/SiteContext';
import { ACCENT } from '../site/strings';

const MAX_WORLDS = 6;
const SCROLL_KEY = 'bn_scroll';
const INTRO_PAGES = new Set(['profil', 'creations']);

function readScrolls() {
  try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) || '{}') || {}; } catch { return {}; }
}
function saveScroll(key, y) {
  try {
    const all = readScrolls();
    delete all[key];
    all[key] = Math.round(y);
    const keys = Object.keys(all);
    keys.slice(0, Math.max(0, keys.length - 40)).forEach((k) => { delete all[k]; });
    sessionStorage.setItem(SCROLL_KEY, JSON.stringify(all));
  } catch { /* ignore */ }
}

function scrollToId(id, smooth) {
  const el = id && document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  return true;
}

// Univers d'écriture publiés, avec leurs livres (pour la section « Écriture »)
function useWorlds() {
  const [worlds, setWorlds] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    api.ecriture.list()
      .then((list) => {
        if (!alive) return;
        const cards = Array.isArray(list) ? list : [];
        setWorlds(cards);
        setLoading(false);
        cards.slice(0, MAX_WORLDS).forEach((w) => {
          api.ecriture.project(w.slug)
            .then((d) => {
              if (!alive || !d) return;
              // Le texte des fiches n'est pas utile ici : on ne garde que les cartes.
              const entries = (d.entries || []).map(({ content, ...rest }) => rest); // eslint-disable-line no-unused-vars
              const charCount = (d.characters || []).length;
              setWorlds((prev) => prev.map((x) => (x.slug === w.slug ? { ...x, entries, charCount } : x)));
            })
            .catch(() => {});
        });
      })
      .catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  return { worlds, loading };
}

export default function Public() {
  const loc = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const route = parseRoute(loc.pathname);
  const { page } = route;
  const { data, loaded } = useContent();
  const { worlds, loading: worldsLoading } = useWorlds();

  // ── Anciennes adresses (page unique) → nouvelles ─────────────────────────
  const legacyTarget = (() => {
    const params = new URLSearchParams(loc.search);
    if (params.get('vue') === 'ecriture') return '/creations/ecriture';
    // L'ancien bandeau « En ce moment » de l'accueil vit dans « Ce que je crée ».
    if (loc.pathname.replace(/\/+$/, '') === '/now') return '/creations/current';
    const h = (loc.hash || '').slice(1);
    if (page === 'home' && h && LEGACY_HASH[h]) return LEGACY_HASH[h];
    if (route.alias) return PAGES[page].path + (route.section ? `/${route.section}` : '');
    return null;
  })();
  useLayoutEffect(() => {
    if (legacyTarget) navigate(legacyTarget, { replace: true });
  }, [legacyTarget, navigate]);

  // ── Sections visibles (réglages admin) ───────────────────────────────────
  const [adminSections, setAdminSections] = useState(null);
  useEffect(() => {
    api.publicSections()
      .then((r) => { if (Array.isArray(r?.sections) && r.sections.length) setAdminSections(r.sections); })
      .catch(() => {});
  }, []);
  // Une section sans contenu (aucun diplôme saisi, rien « en cours ») n'apparaît
  // ni dans la page, ni dans la barre, ni en grande carte.
  const noCerts = !(data.certifications || []).length;
  const noCurrent = !(data.currently || []).length;
  const pageSections = useMemo(() => {
    const vis = visibleSections(adminSections);
    const empty = new Set([noCerts && 'certifications', noCurrent && 'current'].filter(Boolean));
    Object.keys(vis).forEach((p) => { vis[p] = vis[p].filter((id) => !empty.has(id)); });
    return vis;
  }, [adminSections, noCerts, noCurrent]);
  // Grandes cartes en haut de Mon parcours / Ce que je crée (cochées dans l'admin)
  const pageCards = useMemo(() => cardsOf(adminSections, pageSections), [adminSections, pageSections]);

  // ── État de navigation ───────────────────────────────────────────────────
  const [section, setSection] = useState(route.section);
  const [focusProject, setFocusProject] = useState(null);
  const [focusTrack, setFocusTrack] = useState(null);
  const [intro, setIntro] = useState(null);
  const prefsRef = useRef({ reduced: false, paused: false });
  const pageRef = useRef(page);
  pageRef.current = page;
  const pathRef = useRef(loc.pathname);
  pathRef.current = loc.pathname;
  const smoothNext = useRef(false);

  useEffect(() => { setSection(route.section); }, [loc.key]); // eslint-disable-line

  const go = useCallback((path, opts = {}) => {
    const target = parseRoute(String(path).split(/[?#]/)[0]).page;
    const { reduced, paused } = prefsRef.current;
    const withIntro = INTRO_PAGES.has(target) && target !== pageRef.current && !reduced && !paused && !opts.noIntro;
    if (withIntro) {
      setIntro({ page: target, path, key: Date.now() });
      return;
    }
    smoothNext.current = false;
    navigate(path, { replace: !!opts.replace });
  }, [navigate]);

  const goSection = useCallback((id, hint) => {
    const p = hint || pageOfSection(id);
    const path = sectionPath(p, id);
    if (p === pageRef.current) {
      if (pathRef.current === path) { scrollToId(id, !prefsRef.current.reduced); setSection(id); return; }
      smoothNext.current = !prefsRef.current.reduced;
      navigate(path);
      return;
    }
    go(path);
  }, [go, navigate]);

  // ── Défilement : section visée, haut de page ou position mémorisée ───────
  // La première entrée d'un chargement a toujours la clé « default » : on y joint
  // l'adresse, sinon ouvrir une autre page reprendrait la position de la précédente.
  const scrollKey = `${loc.key}|${loc.pathname}`;
  const first = useRef(true);
  const restore = useRef({ y: null, id: null, until: 0 });
  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }, []);
  useLayoutEffect(() => {
    if (legacyTarget) return;
    const saved = readScrolls()[scrollKey];
    const until = Date.now() + 2500;
    if ((navType === 'POP' || first.current) && saved != null && saved > 0) {
      restore.current = { y: saved, id: null, until };
      window.scrollTo(0, saved);
    } else if (route.section) {
      restore.current = { y: null, id: route.section, until };
      const smooth = smoothNext.current;
      smoothNext.current = false;
      requestAnimationFrame(() => scrollToId(route.section, smooth));
    } else {
      restore.current = { y: null, id: null, until: 0 };
      window.scrollTo(0, 0);
      if (!first.current) {
        const h = document.querySelector('#bn-main h1');
        if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
      }
    }
    first.current = false;
  }, [loc.key]); // eslint-disable-line

  // Le contenu arrive après coup et décale la page : on revise la cible.
  useEffect(() => {
    const r = restore.current;
    if (Date.now() > r.until) return;
    if (r.y != null) window.scrollTo(0, r.y);
    else if (r.id) scrollToId(r.id, false);
  }, [loaded, worldsLoading, worlds, adminSections]);
  useEffect(() => {
    const stop = () => { restore.current.until = 0; };
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchmove', stop, { passive: true });
    window.addEventListener('keydown', stop);
    return () => {
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchmove', stop);
      window.removeEventListener('keydown', stop);
    };
  }, []);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; saveScroll(scrollKey, window.scrollY); });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [scrollKey]);

  const searchData = useMemo(() => ({ projects: data.projects, tracks: data.tracks, worlds }), [data.projects, data.tracks, worlds]);

  const routing = useMemo(() => ({
    page, section, setSection, go, goSection, pageSections, pageCards, data, worlds, worldsLoading, searchData,
    focusProject, setFocusProject, focusTrack, setFocusTrack,
  }), [page, section, go, goSection, pageSections, pageCards, data, worlds, worldsLoading, searchData, focusProject, focusTrack]);

  return (
    <SiteProvider routing={routing}>
      <PublicInner
        prefsRef={prefsRef}
        intro={intro}
        onIntroCovered={() => { if (intro) { smoothNext.current = false; navigate(intro.path); } }}
        onIntroDone={() => setIntro(null)}
      />
    </SiteProvider>
  );
}

const PAGE_COMPONENTS = { home: HomePage, profil: ProfilPage, creations: CreationsPage, notfound: NotFoundPage };

function PublicInner({ prefsRef, intro, onIntroCovered, onIntroDone }) {
  const { t, page, section, theme, reduced, paused } = useSite();
  prefsRef.current = { reduced, paused };
  useSearchShortcut();
  const meta = {
    home: [undefined, undefined],
    profil: [t('profil'), t('hireText')],
    creations: [t('creations'), t('createText')],
    notfound: [t('notFound'), undefined],
  }[page] || [undefined, undefined];
  usePageMeta(meta[0], meta[1]);

  const Page = PAGE_COMPONENTS[page] || NotFoundPage;
  const mood = page === 'home' ? 'home' : page === 'notfound' ? 'notfound' : (section || page);
  return (
    <>
      <a href="#bn-main" className="bn-skip" onClick={(e) => { e.preventDefault(); document.getElementById('bn-main')?.focus(); }}>{t('skip')}</a>
      <Atmosphere theme={theme} accentRgb={ACCENT.rgb} mood={mood} still={reduced} paused={paused} />
      <div className="bn-grain" aria-hidden="true" />
      <div className="bn-shell">
        <Header />
        <main id="bn-main" tabIndex={-1} className={`bn-main${page === 'home' ? ' bn-main--home' : ''}`}>
          <Page key={page} />
        </main>
        <Footer />
      </div>
      <Dialogs />
      {intro && <PageIntro key={intro.key} intro={intro} onCovered={onIntroCovered} onDone={onIntroDone} />}
    </>
  );
}
