// Contexte du site public : langue, thème jour/nuit, pause des animations,
// traductions, dialogues. Monté par la page publique ET par les sous-pages
// (écriture, photos, détail d'un projet) pour qu'elles partagent le même habit.
//
// Les jetons CSS du site (site.css) sont posés sous `html.bn-site` : la classe
// n'existe que tant qu'une page du site est montée, si bien que l'admin et les
// espaces de travail gardent leur propre thème.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { i18n } from '../data/i18n';
import { UI } from './strings';
import './site.css';

const Ctx = createContext(null);
export const useSite = () => useContext(Ctx);

function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }

export function frTypo(s) {
  return String(s).replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
}

// Français tant que le visiteur n'a pas choisi (comme l'ancien site) : le contenu
// (univers, morceaux, textes) est d'abord écrit en français.
function detectLang() {
  const saved = lsGet('portfolio_lang');
  return saved && UI[saved] ? saved : 'fr';
}

function useOsReducedMotion() {
  const q = '(prefers-reduced-motion: reduce)';
  const [r, setR] = useState(() => { try { return window.matchMedia(q).matches; } catch { return false; } });
  useEffect(() => {
    let m;
    try { m = window.matchMedia(q); } catch { return undefined; }
    const f = (e) => setR(e.matches);
    if (m.addEventListener) m.addEventListener('change', f); else m.addListener(f);
    return () => { if (m.removeEventListener) m.removeEventListener('change', f); else m.removeListener(f); };
  }, []);
  return r;
}

export function useWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const f = () => setW(window.innerWidth);
    window.addEventListener('resize', f, { passive: true });
    return () => window.removeEventListener('resize', f);
  }, []);
  return w;
}

// `routing` : ce que la page publique ajoute (page courante, sections, navigation…).
// `forceTheme` : les pages encore dessinées pour la nuit (lecteur, détail projet) l'imposent.
// `app` : espace connecté (admin, projets, outils) — ajoute `html.bn-app`, qui
// recale la typographie de base et donne aux briques partagées leur habit v5.
// Cet espace est en français seulement : la langue choisie sur le site n'y change rien.
export function SiteProvider({ children, routing, forceTheme, app = false }) {
  const [langPref, setLang] = useState(detectLang);
  const lang = app ? 'fr' : langPref;
  const [themePref, setTheme] = useState(() => (lsGet('portfolio_mode') === 'light' ? 'day' : 'night'));
  const [paused, setPaused] = useState(() => lsGet('bn_paused') === '1');
  const [dialog, setDialog] = useState(null);
  const [egg, setEgg] = useState(false);
  const reduced = useOsReducedMotion();
  const theme = forceTheme || themePref;

  useEffect(() => lsSet('portfolio_lang', langPref), [langPref]);
  useEffect(() => lsSet('portfolio_mode', themePref === 'day' ? 'light' : 'dark'), [themePref]);
  useEffect(() => lsSet('bn_paused', paused ? '1' : '0'), [paused]);

  useEffect(() => {
    const el = document.documentElement;
    el.classList.add('bn-site');
    // L'ancien thème clair posait ses jetons sur <body> : ils masqueraient les nôtres.
    document.body.classList.remove('mode-light');
    if (app) el.classList.add('bn-app');
    return () => {
      el.classList.remove('bn-site', 'bn-app', 'bn-cursor-on');
      ['data-theme', 'data-motion', 'data-paused'].forEach((a) => el.removeAttribute(a));
      el.setAttribute('lang', 'fr');
    };
  }, [app]);

  useEffect(() => {
    const el = document.documentElement;
    el.setAttribute('data-theme', theme);
    el.setAttribute('data-motion', reduced ? 'reduced' : 'full');
    el.setAttribute('data-paused', paused ? 'true' : 'false');
    el.setAttribute('lang', lang);
    const meta = document.head.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'day' ? '#f3eefb' : '#070616');
  }, [theme, reduced, paused, lang]);

  const t = useCallback((k, vars) => {
    let s = UI[lang] && UI[lang][k];
    if (s == null) s = UI.fr[k];
    if (s == null) return k;
    if (Array.isArray(s)) return s;
    if (vars) Object.keys(vars).forEach((v) => { s = s.split(`{${v}}`).join(vars[v]); });
    return lang === 'fr' ? frTypo(s) : s;
  }, [lang]);

  const tx = useCallback((o) => {
    if (o == null) return '';
    if (typeof o === 'string') return lang === 'fr' ? frTypo(o) : o;
    const s = o[lang] != null ? o[lang] : (o.fr != null ? o.fr : (o.en || ''));
    return lang === 'fr' ? frTypo(s) : s;
  }, [lang]);

  // Bio, état d'esprit, traits : textes édités à la main dans src/data/i18n.js
  const about = (i18n[lang] || i18n.fr).about;

  const value = useMemo(() => ({
    app, lang, setLang, theme, setTheme, themeLocked: !!forceTheme, paused, setPaused, reduced, t, tx, about,
    dialog, openDialog: setDialog, closeDialog: () => setDialog(null), egg, setEgg,
    ...(routing || {}),
  }), [app, lang, theme, forceTheme, paused, reduced, t, tx, about, dialog, egg, routing]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
