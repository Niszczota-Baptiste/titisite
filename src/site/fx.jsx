// Effets du site public (portfolio v5) : pluie de mots multilingue en couverture,
// atmosphère de lumières par section, curseur créatif. Tout se met en pause
// quand l'onglet est caché, quand l'utilisateur coupe les animations, ou
// quand le système demande moins de mouvement.
import { useEffect, useRef } from 'react';
import { LEXICON } from './strings';

const MONO = "'Space Mono', 'Noto Sans KR', ui-monospace, monospace";

export const HANGUL_POOL = '가나다라마바사아자차카타파하꿈빛별밤길집숲산강봄눈말글음악마음바다바람노래시간세상친구도시여행미래희망자유평온함께단어언어서울';
export const LATIN_LOWER = 'abcdefghijklmnopqrstuvwxyzéèêàçñüíóú';
export const LATIN_UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÉÈÀÇÑÜ';
const CODE_POOL = '{}[]<>/=;:+*#&|_~$';
const DIGITS = '0123456789';

function pickChar(s) { return s[Math.floor(Math.random() * s.length)]; }
function rainGlyph() {
  const r = Math.random();
  if (r < 0.34) return pickChar(HANGUL_POOL);
  if (r < 0.66) return pickChar(LATIN_LOWER);
  if (r < 0.88) return pickChar(CODE_POOL);
  return pickChar(DIGITS);
}
export function isHangulSyllable(ch) { const c = ch.charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3; }
export function scrambleLike(ch) {
  if (ch === ' ' || /[.,!?¿¡'’-]/.test(ch)) return ch;
  if (isHangulSyllable(ch)) return pickChar(HANGUL_POOL);
  if (ch !== ch.toLowerCase()) return pickChar(LATIN_UPPER);
  return pickChar(LATIN_LOWER);
}

// ── Hangul : décomposition en jamo (initiale, voyelle, finale) ─────────────
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const CHO_R = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const JUNG_R = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JONG_R = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];

export function decomposeHangul(str) {
  return Array.from(str || '').map((ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c < 0 || c > 11171) return { ch, hangul: false };
    const cho = Math.floor(c / 588);
    const jung = Math.floor((c % 588) / 28);
    const jong = c % 28;
    const parts = [
      { j: CHO[cho], r: CHO_R[cho], role: 'initial' },
      { j: JUNG[jung], r: JUNG_R[jung], role: 'vowel' },
    ];
    if (jong) parts.push({ j: JONG[jong], r: JONG_R[jong], role: 'final' });
    return { ch, hangul: true, parts, roman: CHO_R[cho] + JUNG_R[jung] + JONG_R[jong] };
  });
}

function preloadCanvasFonts() {
  try {
    if (!document.fonts) return Promise.resolve();
    const text = LEXICON.map((w) => w.fr + w.en + w.ko + w.es).join('') + HANGUL_POOL + LATIN_UPPER + LATIN_LOWER;
    return Promise.all([
      document.fonts.load("400 14px 'Space Mono'", text + CODE_POOL + DIGITS),
      document.fonts.load("400 14px 'Noto Sans KR'", text),
    ]).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

// ── Pluie de mots (couverture de l'accueil) ────────────────────────────────
// Dans la pluie de glyphes (hangul, latin accentué, symboles), certaines
// gouttes écrivent de vrais mots en FR · EN · KO · ES.
export function WordRain({ theme, accentRgb, inkRgb, still, paused }) {
  const ref = useRef(null);
  const st = useRef({});
  const redrawRef = useRef(null);
  st.current = { theme, accentRgb, inkRgb, still, paused };

  useEffect(() => {
    const cv = ref.current; if (!cv) return undefined;
    const ctx = cv.getContext('2d'); if (!ctx) return undefined;
    const LANGS = ['fr', 'en', 'ko', 'es'];
    const P_WORD = 0.26;
    let W = 1; let H = 1; let cell = 19; let cols = []; let raf = 0; let last = 0;
    let visible = true; let docVisible = !document.hidden;

    function pickWord() {
      for (let k = 0; k < 6; k++) {
        const it = LEXICON[Math.floor(Math.random() * LEXICON.length)];
        const text = it && it[LANGS[Math.floor(Math.random() * LANGS.length)]];
        if (!text) continue;
        const chars = Array.from(text);
        if (chars.length <= Math.max(3, Math.floor(H / cell) - 2)) return chars;
      }
      return null;
    }
    function makeCol(i, initial) {
      const word = Math.random() < P_WORD ? pickWord() : null;
      if (word) {
        const len = word.length;
        return {
          x: i * cell + cell / 2, word: true, len,
          y: initial ? Math.random() * (H / cell + len) : -Math.random() * 3,
          v: 2.2 + Math.random() * 2.6,
          g: word.slice().reverse(),
          on: Math.random() < (initial ? 0.62 : 0.8), wait: Math.random() * 3,
        };
      }
      const len = 5 + Math.floor(Math.random() * 15);
      return {
        x: i * cell + cell / 2, word: false, len,
        y: initial ? Math.random() * (H / cell + len) : -Math.random() * 6,
        v: 3.5 + Math.random() * 9,
        g: Array.from({ length: len }, rainGlyph),
        on: Math.random() < (initial ? 0.56 : 0.66), wait: Math.random() * 4,
      };
    }
    function size() {
      const host = cv.parentElement; if (!host) return;
      const r = host.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = `${W}px`; cv.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cell = W < 700 ? 16 : 19;
      const n = Math.ceil(W / cell);
      cols = [];
      for (let i = 0; i < n; i++) cols.push(makeCol(i, true));
    }
    function drawRain(dt, animate) {
      const s = st.current; const night = s.theme !== 'day';
      const rgb = night ? s.accentRgb : s.inkRgb;
      const headStyle = night ? 'rgb(255,255,255)' : 'rgb(27,20,48)';
      const tailStyle = `rgb(${rgb})`;
      const wordStyle = night ? 'rgb(236,226,255)' : 'rgb(72,38,128)';
      ctx.font = `${cell - 5}px ${MONO}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tail = night ? 0.4 : 0.3;
      let cur = '';
      for (let i = 0; i < cols.length; i++) {
        const col = cols[i];
        if (animate) {
          if (!col.on) { col.wait -= dt; if (col.wait <= 0) { col.on = true; col.y = -1; } continue; }
          col.y += col.v * dt;
          if ((col.y - col.len) * cell > H) { cols[i] = makeCol(i, false); continue; }
          if (!col.word && Math.random() < 0.08) col.g[Math.floor(Math.random() * col.len)] = rainGlyph();
        } else if (!col.on) continue;
        for (let k = 0; k < col.len; k++) {
          const gy = (col.y - k) * cell;
          if (gy < -cell || gy > H + cell) continue;
          let style; let a;
          if (k === 0) { style = headStyle; a = night ? 0.74 : 0.52; }
          else if (col.word) { style = wordStyle; a = (night ? 0.52 : 0.46) * (1 - (0.4 * k) / col.len); }
          else { style = tailStyle; a = (1 - k / col.len) * tail; }
          if (style !== cur) { ctx.fillStyle = style; cur = style; }
          ctx.globalAlpha = a;
          ctx.fillText(col.g[k], col.x, gy);
        }
      }
      ctx.globalAlpha = 1;
    }
    function drawStill() { ctx.clearRect(0, 0, W, H); drawRain(0, false); }
    redrawRef.current = drawStill;

    function tick(ts) {
      raf = requestAnimationFrame(tick);
      const s = st.current;
      if (s.still || s.paused || !visible || !docVisible) { last = ts; return; }
      const dtMs = Math.min(64, ts - (last || ts)); last = ts;
      ctx.clearRect(0, 0, W, H);
      drawRain(dtMs / 1000, true);
    }

    size();
    if (st.current.still || st.current.paused) drawStill();
    raf = requestAnimationFrame(tick);

    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es[0].isIntersecting; }, { threshold: 0 }) : null;
    if (io) io.observe(cv);
    const onVis = () => { docVisible = !document.hidden; };
    document.addEventListener('visibilitychange', onVis);
    let ro = null;
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(() => { size(); if (st.current.still || st.current.paused) drawStill(); });
      ro.observe(cv.parentElement);
    }
    preloadCanvasFonts().then(() => { if (st.current.still || st.current.paused) drawStill(); });

    return () => {
      cancelAnimationFrame(raf);
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    if ((still || paused) && redrawRef.current) redrawRef.current();
  }, [still, paused, theme, accentRgb, inkRgb]);

  return <canvas ref={ref} className="bn-rain" aria-hidden="true" />;
}

// ── Atmosphère (toutes les pages) ─────────────────────────────────────────
// Ambiance par section : intensité, vitesse de dérive, pulsation.
const MOODS = {
  home: { int: 1, dft: 1 }, profil: { int: 0.8, dft: 0.5 }, creations: { int: 1.2, dft: 1.05 },
  about: { int: 0.62, dft: 0.28 }, experience: { int: 0.9, dft: 0.8 }, education: { int: 0.8, dft: 0.7 }, contact: { int: 0.88, dft: 0.65 },
  projects: { int: 1.4, dft: 1.15 }, ecriture: { int: 1.05, dft: 0.45 }, music: { int: 0.95, dft: 0.55, pulse: true },
  photos: { int: 0.6, dft: 0.35 }, current: { int: 1.2, dft: 0.85 },
  sub: { int: 0.85, dft: 0.5 }, notfound: { int: 0.6, dft: 0.3 },
  app: { int: 0.85, dft: 0.35 },
};

export function Atmosphere({ theme, accentRgb, mood, still, paused }) {
  const ref = useRef(null);
  const st = useRef({});
  const redrawRef = useRef(null);
  st.current = { theme, accentRgb, mood, still, paused };

  useEffect(() => {
    const cv = ref.current; if (!cv) return undefined;
    const ctx = cv.getContext('2d'); if (!ctx) return undefined;
    const SCALE = 0.5;
    let W = 1; let H = 1; let raf = 0;
    const lerp = { int: 1, dft: 1 };
    const orbs = [
      { bx: 0.74, by: 0.16, r: 0.56, spd: 0.00028, ph: 0, mix: 0 },
      { bx: 0.12, by: 0.66, r: 0.46, spd: 0.00022, ph: 2.1, mix: 1 },
      { bx: 0.52, by: 0.92, r: 0.42, spd: 0.00031, ph: 4.2, mix: 0.5 },
      { bx: 0.9, by: 0.48, r: 0.34, spd: 0.00019, ph: 1.5, mix: 1 },
      { bx: 0.3, by: 0.3, r: 0.3, spd: 0.00025, ph: 3.3, mix: 0.3 },
    ];
    function size() {
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.ceil(W * SCALE); cv.height = Math.ceil(H * SCALE);
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    }
    function draw(ts, animate) {
      const s = st.current; const night = s.theme !== 'day';
      const m = MOODS[s.mood] || MOODS.home;
      const k = animate ? 0.03 : 1;
      lerp.int += (m.int - lerp.int) * k; lerp.dft += (m.dft - lerp.dft) * k;
      ctx.clearRect(0, 0, W, H);
      const ac = String(s.accentRgb || '201,168,232').split(',').map(Number);
      const deep = night ? [70, 46, 200] : [150, 122, 232];
      const pulse = m.pulse && animate ? 1 + 0.05 * Math.sin(ts * 0.007) : 1;
      orbs.forEach((o) => {
        const drift = 0.07 * lerp.dft;
        const x = (o.bx + Math.sin(ts * o.spd + o.ph) * drift) * W;
        const y = (o.by + Math.cos(ts * o.spd * 1.3 + o.ph) * drift) * H;
        const r = o.r * Math.min(W, H) * lerp.int * pulse * 1.25;
        const R = Math.round(ac[0] * (1 - o.mix) + deep[0] * o.mix);
        const G = Math.round(ac[1] * (1 - o.mix) + deep[1] * o.mix);
        const B = Math.round(ac[2] * (1 - o.mix) + deep[2] * o.mix);
        const a = (night ? 0.09 : 0.075) * lerp.int;
        const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r));
        g.addColorStop(0, `rgba(${R},${G},${B},${a})`);
        g.addColorStop(0.45, `rgba(${R},${G},${B},${a * 0.35})`);
        g.addColorStop(1, `rgba(${R},${G},${B},0)`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      });
    }
    redrawRef.current = () => draw(performance.now(), false);
    function tick(ts) {
      raf = requestAnimationFrame(tick);
      const s = st.current;
      if (s.still || s.paused || document.hidden) return;
      draw(ts, true);
    }
    size();
    draw(performance.now(), false);
    raf = requestAnimationFrame(tick);
    const onResize = () => { size(); if (st.current.still || st.current.paused) redrawRef.current(); };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    if ((still || paused) && redrawRef.current) redrawRef.current();
  }, [still, paused, theme, accentRgb, mood]);

  return <canvas ref={ref} className="bn-atmo" aria-hidden="true" />;
}

// ── Curseur créatif (point + traînée) ──────────────────────────────────────
export function CursorFX({ enabled, accentRgb }) {
  let fine = false;
  try { fine = window.matchMedia('(pointer: fine)').matches; } catch { /* ignore */ }
  if (!enabled || !fine) return null;
  return <CursorInner accentRgb={accentRgb} />;
}

function CursorInner({ accentRgb }) {
  const dotRef = useRef(null);
  const trailRef = useRef(null);
  const S = useRef({ mx: -300, my: -300, trail: [], click: false });
  const live = useRef({ accentRgb });
  live.current = { accentRgb };

  useEffect(() => {
    const s = S.current;
    const cv = trailRef.current;
    const ctx = cv && cv.getContext('2d');
    document.documentElement.classList.add('bn-cursor-on');
    function resize() { if (cv) { cv.width = window.innerWidth; cv.height = window.innerHeight; } }
    resize();
    const onMove = (e) => {
      s.mx = e.clientX; s.my = e.clientY;
      s.trail.unshift({ x: e.clientX, y: e.clientY, t: Date.now() });
      if (s.trail.length > 22) s.trail.length = 22;
    };
    const onDown = () => { s.click = true; };
    const onUp = () => { s.click = false; };
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    let raf;
    function tick() {
      const rgb = live.current.accentRgb;
      if (dotRef.current) dotRef.current.style.transform = `translate(${s.mx - 3}px,${s.my - 3}px) scale(${s.click ? 0.5 : 1})`;
      if (ctx && cv) {
        ctx.clearRect(0, 0, cv.width, cv.height);
        const now = Date.now();
        for (let i = 1; i < s.trail.length; i++) {
          const age = (now - s.trail[i].t) / 380;
          const op = Math.max(0, (1 - age) * (1 - i / s.trail.length) * 0.5);
          if (op < 0.005) continue;
          ctx.beginPath();
          ctx.arc(s.trail[i].x, s.trail[i].y, Math.max(0.5, 4.5 * (1 - i / s.trail.length)), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rgb},${op})`;
          ctx.fill();
        }
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      document.documentElement.classList.remove('bn-cursor-on');
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  return (
    <>
      <canvas ref={trailRef} className="bn-cur-trail" aria-hidden="true" />
      <div ref={dotRef} className="bn-cur-dot" aria-hidden="true" />
    </>
  );
}
