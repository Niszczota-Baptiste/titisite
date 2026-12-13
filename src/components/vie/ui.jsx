import { ACC, ACC_RGB } from '../admin/ui';

// Primitives visuelles de Mes V.I.E. — mêmes couleurs et polices que le site
// (fond #050511, accent lavande, Space Grotesk / Inter). Les styles qui
// dépendent de la largeur d'écran sont dans VIE_CSS (classes `vie-`), dès
// 360 px.

export { ACC, ACC_RGB };
export const TEXT = '#ede8f8';
export const MUTED = 'rgba(180,170,200,0.62)';
export const LINE = 'rgba(80,50,130,0.24)';
export const PANEL = 'rgba(14,9,28,0.72)';
export const OK = '#8fe3b0';
export const WARN = '#f3c77a';
export const BAD = '#ff8a9b';

export const VIE_CSS = `
.vie-root { min-height: 100vh; background: radial-gradient(1200px 600px at 10% -10%, rgba(80,40,140,0.18), transparent), #050511; color: ${TEXT}; font-family: 'Inter', sans-serif; }
.vie-wrap { max-width: 1040px; margin: 0 auto; padding: 18px 16px 64px; }
.vie-root a { color: ${ACC}; }
.vie-root :focus-visible { outline: 2px solid ${ACC}; outline-offset: 2px; border-radius: 6px; }
.vie-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
.vie-title { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 24px; letter-spacing: -0.4px; margin: 0; }
.vie-nav { display: flex; gap: 6px; flex-wrap: wrap; }
.vie-nav a { text-decoration: none; padding: 7px 12px; border-radius: 8px; border: 1px solid ${LINE}; color: rgba(232,228,248,0.8); font-size: 13px; font-family: 'Space Grotesk', sans-serif; font-weight: 600; }
.vie-nav a[aria-current="page"] { background: rgba(${ACC_RGB},0.14); border-color: rgba(${ACC_RGB},0.5); color: ${ACC}; }
.vie-panel { background: ${PANEL}; border: 1px solid ${LINE}; border-radius: 12px; padding: 16px; }
.vie-grid2 { display: grid; grid-template-columns: 1fr; gap: 14px; }
.vie-cards { display: grid; grid-template-columns: 1fr; gap: 12px; }
.vie-tabs { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: thin; }
.vie-tab { flex: 0 0 auto; background: transparent; border: 1px solid ${LINE}; color: rgba(232,228,248,0.78); border-radius: 999px; padding: 6px 12px; font-size: 13px; cursor: pointer; font-family: 'Inter', sans-serif; }
.vie-tab[aria-pressed="true"] { background: rgba(${ACC_RGB},0.16); border-color: rgba(${ACC_RGB},0.55); color: ${ACC}; }
.vie-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.vie-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
/* Deux ou trois champs côte à côte qui rétrécissent ensemble (FR | EN) au lieu de déborder. */
.vie-pair { display: flex; gap: 8px; align-items: center; min-width: 0; }
.vie-pair > .vie-input { flex: 1 1 0; width: 0; min-width: 0; }
.vie-field > span { font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: ${MUTED}; font-weight: 600; }
.vie-input, .vie-select, .vie-textarea { background: rgba(14,8,32,0.85); border: 1px solid ${LINE}; border-radius: 8px; color: ${TEXT}; padding: 9px 11px; font-size: 14px; font-family: 'Inter', sans-serif; min-width: 0; }
.vie-textarea { min-height: 90px; resize: vertical; width: 100%; box-sizing: border-box; }
.vie-btn { border: 1px solid transparent; border-radius: 8px; padding: 9px 14px; font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 13.5px; cursor: pointer; min-height: 40px; }
.vie-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.vie-btn-primary { background: ${ACC}; color: #08051a; }
.vie-btn-ghost { background: transparent; color: rgba(232,228,248,0.85); border-color: rgba(80,50,130,0.4); }
.vie-btn-danger { background: transparent; color: ${BAD}; border-color: rgba(255,100,120,0.35); }
.vie-btn-ok { background: ${OK}; color: #06210f; }
.vie-dl { display: grid; grid-template-columns: 1fr; gap: 2px 14px; margin: 0; }
.vie-dl dt { font-size: 11px; letter-spacing: 0.8px; text-transform: uppercase; color: ${MUTED}; font-weight: 600; margin-top: 8px; }
.vie-dl dd { margin: 0; font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
.vie-h2 { font-family: 'Space Grotesk', sans-serif; font-size: 17px; font-weight: 700; margin: 0 0 10px; }
.vie-h3 { font-family: 'Space Grotesk', sans-serif; font-size: 14px; font-weight: 700; margin: 14px 0 6px; color: rgba(232,228,248,0.9); }
.vie-muted { color: ${MUTED}; }
.vie-small { font-size: 12.5px; }
.vie-badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 12px; border: 1px solid currentColor; white-space: nowrap; }
.vie-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.vie-table th, .vie-table td { text-align: left; padding: 6px 8px; border-bottom: 1px solid rgba(80,50,130,0.18); vertical-align: top; }
.vie-table th { color: ${MUTED}; font-weight: 600; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.6px; }
.vie-scroll { overflow-x: auto; }
.vie-sticky { position: sticky; bottom: 0; background: linear-gradient(transparent, #050511 30%); padding-top: 14px; }
.vie-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.vie-code { font-family: ui-monospace, Menlo, monospace; font-size: 13px; background: rgba(0,0,0,0.35); border: 1px solid ${LINE}; border-radius: 8px; padding: 10px; overflow-wrap: anywhere; user-select: all; }
.vie-root a.vie-btn { text-decoration: none; display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box; }
.vie-root a.vie-btn-primary { color: #08051a; }
.vie-root a.vie-btn-ghost { color: rgba(232,228,248,0.9); }
.vie-kicker { font-size: 11.5px; letter-spacing: 1px; text-transform: uppercase; color: ${MUTED}; font-weight: 600; }
.vie-chip { display: inline-block; padding: 3px 9px; border-radius: 999px; background: rgba(${ACC_RGB},0.08); border: 1px solid rgba(${ACC_RGB},0.22); font-size: 12.5px; line-height: 1.4; }
.vie-ring { position: relative; flex: 0 0 auto; }
.vie-ring svg { display: block; transform: rotate(-90deg); }
.vie-ring-txt { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: 'Space Grotesk', sans-serif; line-height: 1; }
.vie-ring-txt strong { font-weight: 700; letter-spacing: -0.5px; white-space: nowrap; }
.vie-ring-txt span { font-size: 11px; color: ${MUTED}; margin-top: 3px; }
.vie-meter { height: 8px; border-radius: 999px; background: rgba(255,255,255,0.07); overflow: hidden; }
.vie-meter > span { display: block; height: 100%; border-radius: inherit; }
.vie-meter-unknown { background: repeating-linear-gradient(45deg, rgba(255,255,255,0.08) 0 5px, transparent 5px 10px); }
.vie-crit { display: grid; gap: 6px; padding: 11px 0; border-bottom: 1px solid rgba(80,50,130,0.18); }
.vie-crit:last-child { border-bottom: none; }
.vie-crit-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
.vie-crit-pts { font-family: 'Space Grotesk', sans-serif; font-weight: 700; white-space: nowrap; }
.vie-hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 14px; align-items: start; }
.vie-hero > .vie-full { grid-column: 1 / -1; }
.vie-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; margin: 0; padding-top: 14px; border-top: 1px solid ${LINE}; }
.vie-facts dt { font-size: 10.5px; letter-spacing: 0.9px; text-transform: uppercase; color: ${MUTED}; font-weight: 600; margin-bottom: 3px; }
.vie-facts dd { margin: 0; font-size: 14.5px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.vie-card-head { display: flex; gap: 12px; align-items: flex-start; justify-content: space-between; }
.vie-lang { display: grid; gap: 4px; padding: 10px 0; border-bottom: 1px solid rgba(80,50,130,0.18); }
.vie-lang:last-child { border-bottom: none; padding-bottom: 0; }
.vie-lang:first-child { padding-top: 0; }
.vie-two { display: grid; grid-template-columns: 1fr; gap: 12px; }
.vie-card { border: 1px solid ${LINE}; border-radius: 10px; padding: 10px 12px; background: rgba(255,255,255,0.02); display: grid; gap: 8px; }
.vie-count { font-size: 11px; color: ${MUTED}; font-variant-numeric: tabular-nums; }
.vie-count[data-over="true"] { color: ${BAD}; font-weight: 600; }
.vie-mini { border: 1px solid ${LINE}; background: transparent; color: rgba(232,228,248,0.8); border-radius: 6px; min-width: 30px; min-height: 30px; padding: 2px 8px; cursor: pointer; font-size: 13px; }
.vie-mini:disabled { opacity: 0.35; cursor: not-allowed; }
.vie-editor { display: grid; grid-template-columns: 1fr; gap: 16px; }
.vie-page { position: relative; background: #fff; border-radius: 4px; box-shadow: 0 10px 30px rgba(0,0,0,0.45); }
.vie-page svg { display: block; width: 100%; height: auto; border-radius: 4px; }
.vie-hit { cursor: text; outline: none; }
.vie-hit rect { fill: transparent; stroke: none; }
.vie-hit:hover rect, .vie-hit:focus-visible rect, .vie-hit[data-active] rect { fill: rgba(63,60,235,0.07); stroke: #3F3CEB; stroke-width: 0.7; stroke-dasharray: 3 2; }
.vie-hit:focus-visible rect { stroke-width: 1.4; stroke-dasharray: none; }
.vie-inplace { position: absolute; z-index: 3; }
.vie-inplace-bar { position: absolute; bottom: 100%; left: -2px; right: auto; margin-bottom: 3px; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; background: #120b26; color: ${TEXT}; border: 1px solid rgba(${ACC_RGB},0.55); border-radius: 6px; padding: 4px 8px; font-size: 11.5px; font-family: 'Inter', sans-serif; min-width: min(220px, 70vw); max-width: min(420px, 88vw); box-sizing: border-box; box-shadow: 0 6px 18px rgba(0,0,0,0.35); }
.vie-inplace[data-right] .vie-inplace-bar { left: auto; right: -2px; }
.vie-inplace-input { display: block; width: calc(100% + 6px); margin: -3px; box-sizing: border-box; resize: none; overflow: hidden; background: #fff; color: #1d1d1f; border: 1.5px solid #3F3CEB; border-radius: 3px; padding: 2px; box-shadow: 0 6px 22px rgba(20,10,60,0.35); }
.vie-inplace-input:focus { outline: 2px solid rgba(63,60,235,0.35); outline-offset: 1px; }
.vie-inmenu { position: absolute; z-index: 3; display: grid; gap: 8px; min-width: min(240px, 80vw); max-width: min(360px, 90vw); box-sizing: border-box; background: #120b26; color: ${TEXT}; border: 1px solid rgba(${ACC_RGB},0.55); border-radius: 10px; padding: 10px 12px; font-size: 13px; box-shadow: 0 10px 28px rgba(0,0,0,0.45); }
.vie-inmenu .vie-field > span { text-transform: none; letter-spacing: 0; }
.vie-root a.vie-link { display: inline-flex; align-items: center; text-decoration: none; color: rgba(232,228,248,0.85); }
.vie-check { display: inline-flex; gap: 6px; align-items: center; font-size: 13px; cursor: pointer; }
.vie-check input { accent-color: ${ACC}; }
.vie-check input[type="color"] { width: 34px; height: 30px; padding: 0; border: 1px solid ${LINE}; border-radius: 6px; background: transparent; cursor: pointer; }
.vie-fs { border: none; margin: 0; padding: 0; display: grid; gap: 6px; min-width: 0; }
.vie-fs > legend { padding: 0; margin-bottom: 4px; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: ${MUTED}; font-weight: 600; }
.vie-secs { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.vie-sec { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 5px 8px; border: 1px solid rgba(80,50,130,0.2); border-radius: 8px; font-size: 13px; }
.vie-sec[data-hidden] .vie-sec-name { text-decoration: line-through; color: ${MUTED}; }
.vie-swatch { width: 30px; height: 30px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.25); cursor: pointer; padding: 0; }
.vie-swatch[aria-pressed="true"] { border-color: #fff; box-shadow: 0 0 0 2px ${ACC}; }
.vie-swatch-dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; vertical-align: -1px; }
.vie-style { gap: 12px; }
.vie-style-sum { cursor: pointer; font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 14px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.vie-cuts { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 12.5px; line-height: 1.45; }
.vie-cuts li { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
.vie-cuts button, .vie-ev-proof button { white-space: nowrap; flex: 0 0 auto; }
.vie-ev { display: grid; gap: 4px; justify-items: start; padding-top: 6px; border-top: 1px solid rgba(80,50,130,0.18); }
.vie-ev-proof { display: flex; gap: 8px; align-items: center; justify-content: space-between; width: 100%; }
.vie-diff { margin: 0; font-size: 13px; line-height: 1.55; white-space: pre-line; overflow-wrap: anywhere; }
.vie-diff del, .vie-msgs del, p del { color: ${BAD}; background: rgba(255,100,120,0.12); text-decoration: line-through; }
.vie-diff ins, p ins { color: ${OK}; background: rgba(120,220,160,0.12); text-decoration: underline; }
.vie-page + .vie-page { margin-top: 12px; outline: 3px solid ${BAD}; }
.vie-msgs { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.5; }
.vie-pane-tabs { display: flex; gap: 6px; }
@media (min-width: 980px) {
  .vie-editor { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
  .vie-editor-preview { position: sticky; top: 12px; max-height: calc(100vh - 24px); overflow-y: auto; overflow-x: visible; padding-top: 30px; margin-top: -30px; }
  .vie-pane-tabs { display: none; }
  .vie-editor [data-pane] { display: block !important; }
}
@media (min-width: 720px) {
  .vie-facts { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  .vie-two { grid-template-columns: 1fr 1fr; }
}
@media (min-width: 720px) {
  .vie-wrap { padding: 28px 24px 80px; }
  .vie-grid2 { grid-template-columns: 1fr 1fr; }
  .vie-cards { grid-template-columns: 1fr 1fr; }
  .vie-dl { grid-template-columns: 180px 1fr; }
  .vie-dl dt { margin-top: 0; padding-top: 6px; }
  .vie-dl dd { padding-top: 4px; }
  .vie-sticky { position: static; background: none; padding-top: 0; }
}
`;

export function Badge({ color = ACC, children, title }) {
  return <span className="vie-badge" style={{ color }} title={title}>{children}</span>;
}

export function Btn({ variant = 'ghost', className = '', ...rest }) {
  return <button type="button" {...rest} className={`vie-btn vie-btn-${variant} ${className}`} />;
}

export function Panel({ title, children, actions, id, as: Tag = 'section' }) {
  return (
    <Tag className="vie-panel" aria-labelledby={title && id ? `${id}-h` : undefined}>
      {(title || actions) && (
        <div className="vie-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          {title && <h2 className="vie-h2" id={id ? `${id}-h` : undefined}>{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </Tag>
  );
}

export function Notice({ tone = 'info', children, role }) {
  const colors = { info: ['rgba(201,168,232,0.08)', 'rgba(201,168,232,0.35)', TEXT], ok: ['rgba(143,227,176,0.08)', 'rgba(143,227,176,0.4)', OK], warn: ['rgba(243,199,122,0.08)', 'rgba(243,199,122,0.4)', WARN], bad: ['rgba(255,100,120,0.08)', 'rgba(255,100,120,0.35)', BAD] };
  const [bg, border, color] = colors[tone] || colors.info;
  return <div role={role} style={{ background: bg, border: `1px solid ${border}`, color, borderRadius: 8, padding: '10px 12px', fontSize: 13.5, lineHeight: 1.45 }}>{children}</div>;
}

// ── Compatibilité ───────────────────────────────────────────────────────────
// Un score est une fourchette tant qu'un critère n'est pas évalué : sa couleur
// se lit au milieu de la fourchette, l'anneau montre le sûr (plein) et le
// possible (pâle).
export function scoreRef(s) {
  if (!s || !Number.isFinite(s.min)) return null;
  return Number.isFinite(s.value) ? s.value : Math.round((s.min + (Number.isFinite(s.max) ? s.max : s.min)) / 2);
}

export function toneOf(pct) {
  if (pct === null || pct === undefined) return { color: MUTED, label: 'Non évaluée' };
  if (pct >= 75) return { color: OK, label: 'Très compatible' };
  if (pct >= 60) return { color: ACC, label: 'Compatible' };
  if (pct >= 45) return { color: WARN, label: 'Partiellement compatible' };
  return { color: BAD, label: 'Peu compatible' };
}

export function ScoreRing({ score, size = 'lg', muted = false }) {
  const { d, w, f } = size === 'lg' ? { d: 112, w: 10, f: 30 } : { d: 64, w: 6, f: 16 };
  const known = Number.isFinite(score?.min);
  const min = known ? score.min : 0;
  const max = known && Number.isFinite(score.max) ? score.max : min;
  const range = known && !Number.isFinite(score.value) && max > min;
  // Grisée (offre non retenue ou écartée) : l'anneau perd sa couleur, pas le
  // chiffre — il reste lisible en blanc.
  const color = muted ? MUTED : toneOf(scoreRef(score)).color;
  const ink = muted ? TEXT : color;
  const r = (d - w) / 2;
  const c = 2 * Math.PI * r;
  const text = !known ? '—' : range ? `${min}–${max}` : String(score.value ?? min);
  const fs = range ? Math.round(f * 0.72) : f;
  return (
    <div className="vie-ring" style={{ width: d, height: d }} role="img" aria-label={`Compatibilité ${known ? `${text} %` : 'non évaluée'}`}>
      <svg width={d} height={d} viewBox={`0 0 ${d} ${d}`} aria-hidden="true">
        <circle cx={d / 2} cy={d / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={w} />
        {range && <circle cx={d / 2} cy={d / 2} r={r} fill="none" stroke={color} strokeOpacity={0.28} strokeWidth={w} strokeDasharray={`${(c * max) / 100} ${c}`} strokeLinecap="round" />}
        {known && min > 0 && <circle cx={d / 2} cy={d / 2} r={r} fill="none" stroke={color} strokeWidth={w} strokeDasharray={`${(c * min) / 100} ${c}`} strokeLinecap="round" />}
      </svg>
      <div className="vie-ring-txt">
        <strong style={{ color: ink, fontSize: fs }}>{text}</strong>
        {known && <span>%</span>}
      </div>
    </div>
  );
}

export function Meter({ value, color }) {
  if (value === null || value === undefined) return <div className="vie-meter vie-meter-unknown" aria-hidden="true" />;
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return <div className="vie-meter" aria-hidden="true"><span style={{ width: `${pct}%`, background: color }} /></div>;
}

export const NS = 'Non précisé';
export const show = (v) => (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) ? NS : v);

export const COUNTRY = { JP: 'Japon', KR: 'Corée du Sud' };
export const AVAILABILITY = {
  open: { label: 'Ouverte', color: OK },
  unverified: { label: 'À vérifier', color: WARN },
  closed: { label: 'Fermée', color: BAD },
  expired: { label: 'Expirée', color: BAD },
};
export const STATE = {
  new: { label: 'À traiter', color: ACC },
  shortlisted: { label: 'Intéressante', color: WARN },
  declined: { label: 'Pas intéressante', color: MUTED },
  applied: { label: 'CV envoyé — en attente', color: OK },
  interview: { label: 'Entretien', color: ACC },
  offered: { label: 'Proposition reçue', color: OK },
  rejected: { label: 'Refus de l\'entreprise', color: BAD },
  withdrawn: { label: 'Désistement', color: MUTED },
};
export const OUTCOMES = ['applied', 'interview', 'offered', 'rejected', 'withdrawn'];

// Une offre que la veille n'a pas retenue et sur laquelle je n'ai rien dit, ou
// que j'ai écartée : affichée sans couleur.
export const isMuted = (o) => o.tracking?.state === 'declined' || (!o.retained && o.tracking?.state === 'new');

// Pourquoi la veille ne l'a pas retenue, en une ligne.
export function reviewReason(o) {
  if (o.score?.blocking?.length) return `Bloquant : ${o.score.blocking[0]}`;
  if (o.availability === 'closed' || o.availability === 'expired') return 'Plus ouverte';
  return `Compatibilité ${o.score?.label || 'non évaluée'}`;
}
export const PROVENANCE = { offer: 'annonce', apply_page: 'page de candidature', company_site: 'site de l\'entreprise', other: 'autre source' };

export function fmtDate(iso) {
  if (!iso) return NS;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y) return NS;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function fmtTs(sec, { time = true } = {}) {
  if (!sec) return NS;
  return new Date(sec * 1000).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) });
}

export function daysUntil(iso) {
  if (!iso) return null;
  const t = Date.parse(`${iso.slice(0, 10)}T23:59:59`);
  return Math.ceil((t - Date.now()) / 86400000);
}

// Codes d'erreur du serveur → phrase qui dit quoi faire.
const ERR = {
  not_authenticated: 'Session expirée : reconnecte-toi.',
  forbidden: 'Cet espace est réservé au propriétaire.',
  csrf_header_missing: 'Requête refusée (protection anti-falsification). Recharge la page.',
  version_conflict: 'Cette offre a changé dans un autre onglet. Recharge pour voir la dernière version.',
  selection_incomplete: 'Une partie de la sélection n\'est pas encore prête.',
  nothing_ready: 'Rien n\'est encore prêt dans cette sélection.',
  no_documents: 'Aucun document n\'a encore été préparé pour cette offre.',
  divergences_unresolved: 'Tranche d\'abord chaque divergence (champ « résolution ») avant de valider.',
  profile_invalid: 'Le profil n\'est pas un objet JSON valide.',
  profile_identity_required: 'Prénom et nom sont obligatoires.',
  invalid_time: 'Heure invalide (format HH:MM).',
  invalid_timezone: 'Fuseau horaire inconnu (ex. Europe/Paris).',
  unsupported_file: 'Format non reconnu : dépose un .docx, .pdf, .pages ou .txt.',
  file_too_large: 'Fichier trop lourd (15 Mo maximum).',
  invalid_snooze: 'Choisis une date future.',
  invalid_applied_on: 'La date d\'envoi ne peut pas être dans le futur.',
  invalid_on: 'La date ne peut pas être dans le futur.',
  not_applied: 'Marque d\'abord la candidature comme envoyée.',
  invalid_state: 'Action impossible dans l\'état actuel de l\'offre : recharge la page.',
  rate_limited: 'Trop de requêtes : réessaie dans une minute.',
  push_provider_unavailable: 'Aucun service de notification n\'est configuré sur le serveur.',
  generation_invalid: 'Version non enregistrée : corrige les erreurs listées.',
  profile_not_validated: 'Valide d\'abord une version du profil (Réglages → Profil).',
  profile_version_mismatch: 'Le profil a changé : recharge la page.',
  profile_experience_incomplete: 'Une expérience n\'a pas d\'employeur ou d\'intitulé.',
  profile_education_incomplete: 'Une formation n\'a pas d\'école ou de diplôme.',
  profile_duplicate_id: 'Deux entrées du profil ont le même identifiant.',
  profile_email_invalid: 'Adresse e-mail invalide.',
  generation_not_found: 'Version introuvable : recharge la page.',
  invalid_document: 'Document inconnu.',
};
export function errText(e) {
  if (!e) return null;
  const code = e.body?.error || e.message;
  return ERR[code] || (e.status >= 500 ? 'Erreur du serveur. Réessaie plus tard.' : `Action impossible (${code}).`);
}
