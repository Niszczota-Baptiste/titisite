import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { boxOf, columnOf, inOrder, moveSection, readTarget, setHidden, writeTarget } from './editing';
import { SECTION_LABEL } from './StylePanel';

// Édition sur la page : un clic sur un texte de l'aperçu pose un champ
// EXACTEMENT sur sa zone (mêmes position et largeur, police à l'échelle) ; un
// clic sur un titre de section, un en-tête d'expérience ou une donnée du
// profil ouvre un petit menu. Le serveur redessine la page 600 ms après la
// dernière frappe : c'est toujours SA mise en page qu'on voit.

const CSS_FONT = {
  Helvetica: ['Helvetica, Arial, sans-serif', 400, 'normal'],
  'Helvetica-Bold': ['Helvetica, Arial, sans-serif', 700, 'normal'],
  'Helvetica-Oblique': ['Helvetica, Arial, sans-serif', 400, 'italic'],
  'Times-Roman': ['"Times New Roman", Times, serif', 400, 'normal'],
  'Times-Bold': ['"Times New Roman", Times, serif', 700, 'normal'],
};

// Libellé d'une zone pour un lecteur d'écran.
export function hitLabel(k) {
  const [head, rest] = [k.split(':')[0], k.slice(k.indexOf(':') + 1)];
  if (head === 'section') return `Section ${SECTION_LABEL[rest] || rest} : ordre, masquer`; // eslint-disable-line security/detect-object-injection -- clés du gabarit
  if (head === 'profile') return 'Donnée du profil';
  if (head === 'exphead' || head === 'eduhead') return 'En-tête venu du profil';
  return 'Modifier ce texte';
}

// Échelle de la page à l'écran (pixels par point PDF), suivie au redimensionnement.
function useScale(ref, w) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const page = ref.current?.parentElement;
    if (!page) return undefined;
    const measure = () => setScale(page.clientWidth / w || 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(page);
    return () => ro.disconnect();
  }, [ref, w]);
  return scale;
}

const at = (r, geom) => ({ left: `${(r.x / geom.w) * 100}%`, top: `${(r.y / geom.H) * 100}%`, width: `${(r.w / geom.w) * 100}%` });

function maxFor(t, tpl, kind) {
  if (kind === 'letter') return { subject: 240, salutation: 120, closing: 300, paragraph: tpl.paragraphs?.chars }[t.slot] || null;
  const s = tpl.slots;
  if (t.slot === 'bullet') return s.bullets.chars;
  if (t.slot === 'education') return s.bullets.education_chars;
  return s[t.slot]?.max || null; // eslint-disable-line security/detect-object-injection -- emplacement connu
}

function InPlaceText({ spot, rect, geom, ctx, onClose }) {
  const t = spot.target;
  const [text, setText] = useState(() => readTarget(ctx.value, t));
  const ref = useRef(null);
  const wrap = useRef(null);
  const scale = useScale(wrap, geom.w);
  const [family, weight, style] = CSS_FONT[rect.f] || CSS_FONT.Helvetica;
  const size = Math.max(12, (rect.s || 9) * scale);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, rect.h * scale + 6)}px`;
  }, [text, scale, rect.h]);
  const multiline = t.type === 'lines' || t.multiline;
  const max = maxFor(t, ctx.tpl, ctx.kind);
  const n = t.type === 'lines' ? Math.max(0, ...text.split('\n').map((l) => l.trim().length)) : t.type === 'items' ? text.split(',').filter((s) => s.trim()).length : text.trim().length;
  const over = max && n > (t.type === 'items' ? ctx.tpl.slots.skills.items : max);
  const block = ctx.blocks?.get(t.key);
  return (
    <div ref={wrap} className="vie-inplace" style={at(rect, geom)} data-right={((geom.w - rect.x) * scale < 250 && rect.x > geom.w * 0.25) || undefined}>
      <div className="vie-inplace-bar">
        <strong>{t.label}</strong>
        {max ? <span className="vie-count" data-over={Boolean(over)}>{t.type === 'items' ? `${n}/${ctx.tpl.slots.skills.items}` : t.type === 'lines' ? `ligne la plus longue ${n}/${max}` : `${n}/${max}`}</span> : null}
        {block && block.lines > 1 && <span>{block.lines} lignes, la dernière : {block.last_chars} car.</span>}
        <span className="vie-muted">{multiline ? 'Ctrl+Entrée' : 'Entrée'} ou Échap : fermer</span>
      </div>
      <textarea
        ref={ref} className="vie-inplace-input" value={text} aria-label={t.label} spellCheck lang={ctx.lang}
        style={{ fontFamily: family, fontWeight: weight, fontStyle: style, fontSize: `${size}px`, lineHeight: 1.22 }}
        onChange={(e) => { setText(e.target.value); ctx.setValue((v) => writeTarget(v, t, e.target.value)); }}
        onBlur={() => onClose(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); onClose(true); }
          if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); onClose(true); }
        }}
      />
    </div>
  );
}

function Menu({ rect, geom, onClose, label, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const out = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(false); };
    const key = (e) => { if (e.key === 'Escape') onClose(true); };
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', key);
    ref.current?.querySelector('button, input, select, a')?.focus({ preventScroll: true });
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', key); };
  }, [onClose]);
  // Sous la zone ; calé à droite quand la zone est dans la moitié droite.
  const top = `${((rect.y + rect.h + 4) / geom.H) * 100}%`;
  const pos = rect.x > geom.w * 0.55
    ? { top, right: `${(1 - (rect.x + rect.w) / geom.w) * 100}%` }
    : { top, left: `${(rect.x / geom.w) * 100}%` };
  return (
    <div ref={ref} className="vie-inmenu" role="dialog" aria-label={label} style={pos}>
      {children}
    </div>
  );
}

function SectionMenu({ k, ctx }) {
  const { style, desc, setStyle } = ctx;
  const column = columnOf(desc.sections, k);
  const list = column ? inOrder(style, column) : [];
  const i = list.indexOf(k);
  const label = SECTION_LABEL[k] || k; // eslint-disable-line security/detect-object-injection -- clés du gabarit
  const parts = k === 'langSkills' ? ['languages', 'skills', 'interests'] : desc.sections.hideable.includes(k) ? [k] : [];
  return (
    <>
      <strong>{label}</strong>
      {column && (
        <div className="vie-row">
          <button type="button" className="vie-mini" disabled={i <= 0} onClick={() => setStyle(moveSection(style, k, -1, column))}>↑ Monter</button>
          <button type="button" className="vie-mini" disabled={i < 0 || i >= list.length - 1} onClick={() => setStyle(moveSection(style, k, 1, column))}>↓ Descendre</button>
        </div>
      )}
      {parts.map((p) => (
        <label key={p} className="vie-check">
          <input type="checkbox" checked={style.hidden.includes(p)} onChange={(e) => setStyle(setHidden(style, p, e.target.checked))} />
          Masquer {parts.length > 1 ? `« ${SECTION_LABEL[p]} »` : 'cette section'}{/* eslint-disable-line security/detect-object-injection */}
        </label>
      ))}
      {!parts.length && <span className="vie-small vie-muted">Cette section ne se masque pas.</span>}
      {ctx.both && <span className="vie-small vie-muted">Appliqué aussi à l&apos;autre langue (case du panneau Style).</span>}
    </>
  );
}

const PROFILE_NOTE = {
  identity: 'Nom, nationalité et date de naissance viennent du profil.',
  contact: 'Adresse, téléphone, courriel, liens et permis viennent du profil.',
  languages: 'Langues et niveaux viennent du profil (la note privée n\'est jamais imprimée).',
  engagements: 'Les engagements viennent du profil.',
  photo: 'La photo vient du profil.',
};

function EntryMenu({ t, ctx }) {
  const facts = t.list === 'experiences' ? ctx.profile.experiences : ctx.profile.education;
  const f = facts.find((x) => x.id === t.ref);
  const title = f ? (ctx.lang === 'en' ? f.title_en || f.title_fr : f.title_fr || f.title_en) : t.ref;
  return (
    <>
      <strong>{title}{f?.org ? <span className="vie-muted" style={{ fontWeight: 400 }}> · {f.org}</span> : null}</strong>
      <span className="vie-small vie-muted">Intitulé, établissement, lieu et dates viennent du profil : ils se corrigent dans Réglages → Profil. L&apos;ordre (le plus récent d&apos;abord) est imposé.</span>
      <div className="vie-row">
        <button type="button" className="vie-mini" onClick={() => { ctx.setValue((v) => ({ ...v, [t.list]: (v[t.list] || []).filter((x) => x.ref !== t.ref) })); ctx.close(); }}>Retirer de ce CV</button>
        <a className="vie-mini vie-link" href="/vie/reglages" target="_blank" rel="noopener noreferrer">Ouvrir le profil ↗</a>
      </div>
    </>
  );
}

function ProfileMenu({ what, ctx }) {
  return (
    <>
      <span className="vie-small">{PROFILE_NOTE[what] || 'Vient du profil.'}{/* eslint-disable-line security/detect-object-injection */}</span>
      {what === 'photo' && (
        <label className="vie-check">
          <input type="checkbox" checked={ctx.style.photo} onChange={(e) => ctx.setStyle({ ...ctx.style, photo: e.target.checked })} />
          Imprimer la photo
        </label>
      )}
      <a className="vie-mini vie-link" href="/vie/reglages" target="_blank" rel="noopener noreferrer">Ouvrir Réglages → Profil ↗</a>
    </>
  );
}

// Le calque posé sur une page de l'aperçu pour la zone choisie.
export function PageOverlay({ spot, boxes, geom, ctx, onClose }) {
  // La zone suit la mise en page à jour (le texte peut gagner une ligne) ;
  // si elle a disparu (section masquée, texte vidé), on garde celle du clic.
  const rect = boxOf(boxes, spot.key) || spot.rect;
  if (!rect) return null;
  const t = spot.target;
  if (t.type === 'text' || t.type === 'lines' || t.type === 'items') {
    return <InPlaceText key={spot.key + spot.n} spot={spot} rect={rect} geom={geom} ctx={ctx} onClose={onClose} />;
  }
  const label = t.type === 'section' ? 'Section' : t.type === 'entry' ? 'En-tête' : t.type === 'profile' ? 'Profil' : 'Centres d\'intérêt';
  return (
    <Menu rect={rect} geom={geom} onClose={onClose} label={label}>
      {t.type === 'section' && <SectionMenu k={t.section} ctx={ctx} />}
      {t.type === 'entry' && <EntryMenu t={t} ctx={ctx} />}
      {t.type === 'profile' && <ProfileMenu what={t.what} ctx={ctx} />}
      {(t.type === 'interest' || t.type === 'field') && (
        <>
          <strong>Centres d&apos;intérêt</strong>
          {ctx.renderInterests()}
        </>
      )}
    </Menu>
  );
}
