import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import {
  BAD, Badge, Btn, MUTED, Notice, OK, WARN, errText, fmtTs,
} from './ui';
import {
  boxOf, bulletKey, hitGroups, liveIndex, sameStyle, shortLastLine, styleOf, targetOf,
} from './editing';
import { PageOverlay, hitLabel } from './PageEdit.jsx';
import { StylePanel, styleText } from './StylePanel.jsx';
import { ComparePanel, CutsPanel, KeywordAids } from './Aids.jsx';

// Éditeur d'une version de documents : un champ par EMPLACEMENT du gabarit
// (accroche, résumé, puces par expérience…), les faits du profil en lecture
// seule à côté, et l'aperçu de la page telle que le PDF la dessinera.
//
// L'aperçu ne recalcule rien : le serveur renvoie le relevé de sa mise en page
// PDF (positions, polices, tailles) et on le rejoue en SVG. Chaque texte y
// porte sa SOURCE : un clic dessus le modifie sur place (PageEdit.jsx). Le
// style (couleur, sections, taille) voyage dans le contenu de chaque CV.
// Enregistrer crée une NOUVELLE version, « à vérifier » : la veille la relira.

export const DOCS = [
  ['cv.model_a.fr', 'CV A · FR'], ['cv.model_a.en', 'CV A · EN'], ['cv.model_b.fr', 'CV B · FR'], ['cv.model_b.en', 'CV B · EN'],
  ['letter.fr', 'Lettre FR'], ['letter.en', 'Lettre EN'],
];
const DOC_LABEL = Object.fromEntries(DOCS);
// Le même CV dans l'autre langue (le style peut s'y appliquer aussi).
const otherLang = (key) => key.replace(/\.(fr|en)$/, (_, l) => (l === 'fr' ? '.en' : '.fr'));

export const CODE_TEXT = {
  placeholder: 'Texte à remplacer (crochets, XXX, TODO…)',
  forbidden_term: 'Terme interdit par mon profil',
  unverified_number: 'Chiffre absent du profil et de l\'annonce : vérifie-le',
  unknown_ref: 'Entrée absente du profil',
  unknown_skill: 'Compétence absente du profil',
  unknown_interest: 'Centre d\'intérêt absent du profil',
  no_experience: 'Aucune expérience',
  untranslated: 'Resté en français dans le CV anglais : donne le libellé anglais (ici ou dans le profil)',
  profile_untranslated: 'Pas de version anglaise dans le profil : omis du CV anglais (Réglages → Profil)',
  too_many_entries: 'Plus d\'entrées que le gabarit n\'en prévoit',
  too_many_bullets: 'Plus de puces que le gabarit n\'en prévoit',
  bullet_too_long: 'Puce plus longue que prévu',
  text_too_long: 'Texte plus long que prévu',
  too_many_groups: 'Trop de groupes de compétences',
  too_many_items: 'Trop de compétences dans un groupe',
  too_many_paragraphs: 'Trop de paragraphes',
  too_long: 'Ne tient pas sur une page : raccourcis',
  letter_too_short: 'Lettre trop courte (2 paragraphes au moins)',
  letter_incomplete: 'Formule d\'appel ou de politesse manquante',
  letter_missing_company: 'Le nom de l\'entreprise n\'apparaît pas',
  letter_missing_reference: 'La référence de l\'offre n\'apparaît pas',
  letter_missing_title: 'L\'intitulé du poste n\'apparaît pas',
  unsupported_characters: 'Caractères impossibles à imprimer',
  fr_en_mismatch: 'Les versions FR et EN ne citent pas les mêmes expériences',
  models_differ: 'Les modèles A et B ne citent pas les mêmes expériences',
  missing_content: 'Document manquant',
};

// « cv.model_a.en.experiences[0].bullets[1] » → « CV A · EN — expérience 1, puce 2 ».
export function whereText(where) {
  const w = String(where || '');
  const doc = DOCS.find(([k]) => w === k || w.startsWith(`${k}.`))?.[0];
  const rest = doc ? w.slice(doc.length + 1) : w;
  const parts = [];
  const exp = /experiences\[(\d+)\]/.exec(rest);
  const edu = /education\[(\d+)\]/.exec(rest);
  const bul = /bullets\[(\d+)\]/.exec(rest);
  if (exp) parts.push(`expérience ${Number(exp[1]) + 1}`);
  if (edu) parts.push(`formation ${Number(edu[1]) + 1}`);
  if (bul) parts.push(`puce ${Number(bul[1]) + 1}`);
  if (!exp && !edu) {
    const f = { headline: 'accroche', subtitle: 'sous-titre', summary: 'résumé', skills: 'compétences', interests: 'centres d\'intérêt', experiences: 'expériences', education: 'formation' };
    const key = Object.keys(f).find((k) => rest.startsWith(k));
    if (key) parts.push(f[key]);
  }
  return [doc ? DOC_LABEL[doc] : (w === 'cv' ? 'CV' : w), parts.join(', ')].filter(Boolean).join(' — ');
}
export const msgText = (m) => `${CODE_TEXT[m.code] || m.code}${m.detail ? ` (${m.detail})` : ''}`;

export function Messages({ errors = [], warnings = [], withWhere = true }) {
  if (!errors.length && !warnings.length) return null;
  return (
    <ul className="vie-msgs">
      {errors.map((m, i) => <li key={`e${i}`} style={{ color: BAD }}>{withWhere && m.where ? <strong>{whereText(m.where)} : </strong> : null}{msgText(m)}</li>)}
      {warnings.map((m, i) => <li key={`w${i}`} style={{ color: WARN }}>{withWhere && m.where ? <strong>{whereText(m.where)} : </strong> : null}{msgText(m)}</li>)}
    </ul>
  );
}

// ── Contenu : lecture / écriture d'un document ──────────────────────────────

function getDoc(content, key) {
  const [k, a, b] = key.split('.');
  return k === 'cv' ? content?.cv?.[a]?.[b] : content?.letter?.[a];
}
function setDoc(content, key, value) {
  const [k, a, b] = key.split('.');
  if (k === 'cv') return { ...content, cv: { ...content.cv, [a]: { ...content.cv?.[a], [b]: value } } };
  return { ...content, letter: { ...content.letter, [a]: value } };
}
const move = (list, i, d) => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};
const itemRef = (x) => (typeof x === 'string' ? x : x?.ref || '');

// ── Aperçu fidèle ───────────────────────────────────────────────────────────

const FONTS = {
  Helvetica: ['Helvetica, Arial, sans-serif', 400, 'normal'],
  'Helvetica-Bold': ['Helvetica, Arial, sans-serif', 700, 'normal'],
  'Helvetica-Oblique': ['Helvetica, Arial, sans-serif', 400, 'italic'],
  'Helvetica-BoldOblique': ['Helvetica, Arial, sans-serif', 700, 'italic'],
  'Times-Roman': ['"Times New Roman", Times, serif', 400, 'normal'],
  'Times-Bold': ['"Times New Roman", Times, serif', 700, 'normal'],
  'Times-Italic': ['"Times New Roman", Times, serif', 400, 'italic'],
};

// `onPick(key, page, rect)` : rend les textes cliquables (édition sur la page) ;
// `overlay(page, geom)` : le calque d'édition posé sur la page.
export function PagePreview({ layout, label, onPick, active, overlay }) {
  const { w, h } = layout.size;
  // Un CV qui ne tient pas : la page s'allonge pour montrer ce qui dépasse,
  // sous un trait rouge à la hauteur du bas de la page.
  const over = layout.fit && !layout.fit.fits ? layout.fit.overflow_to : null;
  return layout.pages.map((pg, i) => {
    const H = over && i === 0 ? Math.max(h, over + 14) : h;
    return (
      <div className="vie-page" key={i} data-editable={onPick ? true : undefined}>
        <svg viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`${label} — page ${i + 1} sur ${layout.pages.length}`}>
          <rect width={w} height={h} fill="#fff" />
          {H > h && <rect y={h} width={w} height={H - h} fill="#FBE3E1" />}
          {(pg.rects || []).map((r, j) => <rect key={`b${j}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.c} />)}
          {(pg.images || []).map((im, j) => (
            <image key={`p${j}`} href={api.vie.photoUrl(im.id)} x={im.x} y={im.y} width={im.w} height={im.h} preserveAspectRatio="xMidYMid slice" />
          ))}
          {pg.rules.map((r, j) => <line key={`r${j}`} x1={r.x1} x2={r.x2} y1={r.y} y2={r.y} stroke={r.c} strokeWidth={r.w} />)}
          {pg.items.map((it, j) => {
            const [family, weight, style] = FONTS[it.f] || FONTS.Helvetica;
            const txt = it.t.replace(/\s+$/, '');
            const len = it.j || it.w;
            return (
              <text
                key={j} x={it.x} y={it.y} fontFamily={family} fontWeight={weight} fontStyle={style} fontSize={it.s} fill={it.c}
                textLength={len > 0 ? len : undefined} lengthAdjust={it.j ? 'spacing' : 'spacingAndGlyphs'}
                letterSpacing={it.ls || undefined} style={{ whiteSpace: 'pre' }}
              >{txt}</text>
            );
          })}
          {H > h && (
            <>
              <line x1={0} x2={w} y1={h} y2={h} stroke={BAD} strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={w - 8} y={h - 4} textAnchor="end" fontFamily="Helvetica, Arial, sans-serif" fontSize={9} fill={BAD}>bas de la page</text>
            </>
          )}
          {onPick && hitGroups(pg.boxes).map(([k, list]) => {
            const pick = () => {
              const xs = list.map((b) => b.x);
              const ys = list.map((b) => b.y);
              const x = Math.min(...xs);
              const y = Math.min(...ys);
              const r = Math.max(...list.map((b) => b.x + b.w));
              const bt = Math.max(...list.map((b) => b.y + b.h));
              onPick(k, i, { x, y, w: r - x, h: bt - y, s: list.find((b) => b.s)?.s, f: list.find((b) => b.f)?.f });
            };
            return (
              <g key={k} className="vie-hit" data-k={k} data-active={active === k || undefined} role="button" tabIndex={0} aria-label={hitLabel(k)}
                onClick={pick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}>
                {list.map((b, j) => <rect key={j} x={b.x - 1.5} y={b.y - 1} width={b.w + 3} height={b.h + 2} rx={2} />)}
              </g>
            );
          })}
        </svg>
        {overlay?.(i, { w, H })}
      </div>
    );
  });
}

function FitLine({ fit }) {
  if (!fit) return null;
  const lines = `${fit.overflow_lines} ligne${fit.overflow_lines > 1 ? 's' : ''}`;
  if (!fit.fits && fit.fixed) return <Notice tone="bad" role="status">Ne tient pas sur une page à la taille fixée ({Math.round(fit.scale * 100)} %) : environ {lines} de trop. Repasse la taille en Auto ou raccourcis.</Notice>;
  if (!fit.fits) return <Notice tone="bad" role="status">Ne tient pas sur une page : environ {lines} de trop à la plus petite taille. Retire une puce ou raccourcis le résumé.</Notice>;
  if (fit.fixed) return <p className="vie-small" style={{ margin: 0, color: OK }}>Tient sur une page, taille fixée à {Math.round(fit.scale * 100)} %.</p>;
  return <p className="vie-small" style={{ margin: 0, color: OK }}>Tient sur une page{fit.scale < 1 ? ` (texte resserré à ${Math.round(fit.scale * 100)} %)` : ''}.</p>;
}

// Une dernière ligne presque vide : la coupe la moins chère.
function LineHint({ block }) {
  if (!shortLastLine(block)) return null;
  return (
    <span className="vie-small" style={{ color: WARN, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
      {block.lines} lignes, la dernière n&apos;a que {block.last_chars} caractère{block.last_chars > 1 ? 's' : ''} : en retirer {block.last_chars} fait gagner une ligne.
    </span>
  );
}

// ── Champs ──────────────────────────────────────────────────────────────────

function Counted({ label, value, max, onChange, multiline, rows = 3, hint, block }) {
  const n = (value || '').length;
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <label className="vie-field">
      <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        {label}
        {max ? <span className="vie-count" data-over={n > max}>{n}/{max}</span> : null}
      </span>
      <Tag className={multiline ? 'vie-textarea' : 'vie-input'} value={value || ''} rows={multiline ? rows : undefined}
        style={multiline ? { minHeight: rows * 22 } : undefined} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="vie-small vie-muted" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>{hint}</span>}
      <LineHint block={block} />
    </label>
  );
}

// `blockOf(i)` : mesure à l'impression de l'élément i (ou rien).
function Bullets({ list, max, chars, onChange, label = 'Puce', blockOf }) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {list.map((b, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6, alignItems: 'start' }}>
          <Counted label={`${label} ${i + 1}`} value={b} max={chars} multiline rows={2} block={blockOf?.(i)} onChange={(v) => onChange(list.map((x, j) => (j === i ? v : x)))} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 18 }}>
            <button type="button" className="vie-mini" aria-label={`Monter la ${label.toLowerCase()} ${i + 1}`} disabled={!i} onClick={() => onChange(move(list, i, -1))}>↑</button>
            <button type="button" className="vie-mini" aria-label={`Descendre la ${label.toLowerCase()} ${i + 1}`} disabled={i === list.length - 1} onClick={() => onChange(move(list, i, 1))}>↓</button>
            <button type="button" className="vie-mini" aria-label={`Retirer la ${label.toLowerCase()} ${i + 1}`} onClick={() => onChange(list.filter((_, j) => j !== i))}>✕</button>
          </div>
        </div>
      ))}
      <div className="vie-row">
        <button type="button" className="vie-mini" onClick={() => onChange([...list, ''])}>+ {label.toLowerCase()}</button>
        {max ? <span className="vie-count" data-over={list.length > max}>{list.length}/{max} prévue{max > 1 ? 's' : ''} par le gabarit</span> : null}
      </div>
    </div>
  );
}

const recencyKey = (v, edge) => {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(String(v || '')); // eslint-disable-line security/detect-unsafe-regex -- ancré, longueurs fixes
  if (!m) return edge === 'end' ? '9999-12' : '0000-00';
  return `${m[1]}-${m[2] || (edge === 'end' ? '12' : '01')}`;
};
const byRecency = (a, b) => recencyKey(b?.end, 'end').localeCompare(recencyKey(a?.end, 'end')) || recencyKey(b?.start, 'start').localeCompare(recencyKey(a?.start, 'start'));

function Entries({ title, kind, list, facts, lang, max, perEntry, chars, onChange, blocks }) {
  const byId = new Map(facts.map((f) => [f.id, f]));
  // Affichées dans l'ordre du CV (plus récente d'abord), quel que soit l'ordre
  // du contenu : c'est le site qui ordonne.
  const shown = list.map((x, i) => ({ x, i, f: byId.get(x.ref) })).sort((a, b) => byRecency(a.f, b.f));
  const unused = facts.filter((f) => !list.some((x) => x.ref === f.id));
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="vie-row" style={{ justifyContent: 'space-between' }}>
        <h3 className="vie-h3" style={{ margin: 0 }}>{title}</h3>
        <span className="vie-count" data-over={list.length > max}>{list.length}/{max}</span>
      </div>
      {shown.map(({ x, i, f }) => (
        <div className="vie-card" key={x.ref || i}>
          <div className="vie-card-head">
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 14 }}>{f ? (lang === 'en' ? f.title_en || f.title_fr : f.title_fr || f.title_en) : `Entrée inconnue (${x.ref})`}</strong>
              <div className="vie-small vie-muted">{f ? `${f.org} · ${lang === 'en' ? f.period_en : f.period_fr}` : 'Absente du profil : retire-la.'}</div>
            </div>
            <button type="button" className="vie-mini" onClick={() => onChange(list.filter((_, j) => j !== i))}>Retirer</button>
          </div>
          {f?.facts?.length > 0 && (
            <details>
              <summary className="vie-small" style={{ cursor: 'pointer', color: MUTED }}>Faits du profil ({f.facts.length})</summary>
              <ul className="vie-small vie-muted" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{f.facts.map((t) => <li key={t}>{t}</li>)}</ul>
            </details>
          )}
          <Bullets list={x.bullets || []} max={perEntry} chars={chars} onChange={(bullets) => onChange(list.map((y, j) => (j === i ? { ...y, bullets } : y)))}
            blockOf={kind === 'experience' ? (j) => blocks?.get(bulletKey(x.ref, x.bullets, j)) : undefined} />
          {kind === 'education' && <LineHint block={blocks?.get(`edu:${x.ref}`)} />}
        </div>
      ))}
      {unused.length > 0 && (
        <label className="vie-field">
          <span>Ajouter depuis le profil</span>
          <select className="vie-select" value="" onChange={(e) => e.target.value && onChange([...list, { ref: e.target.value, bullets: [] }])}>
            <option value="">—</option>
            {unused.map((f) => <option key={f.id} value={f.id}>{(lang === 'en' ? f.title_en || f.title_fr : f.title_fr || f.title_en)} · {f.org}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

function Skills({ list, profile, lang, slots, onChange }) {
  const names = [...new Set(profile.skills.flatMap((g) => [g.group, g.group_en]).filter(Boolean))];
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="vie-row" style={{ justifyContent: 'space-between' }}>
        <h3 className="vie-h3" style={{ margin: 0 }}>Compétences</h3>
        <span className="vie-count" data-over={list.length > slots.max}>{list.length}/{slots.max} groupes</span>
      </div>
      <datalist id="vie-skill-groups">{names.map((n) => <option key={n} value={n} />)}</datalist>
      {list.map((g, i) => {
        const pg = profile.skills.find((x) => [x.group, x.group_en].filter(Boolean).map((s) => s.toLowerCase()).includes(String(g.group || '').toLowerCase()));
        const shownTitle = lang === 'en' && pg ? (pg.group_en || g.group) : (pg ? pg.group : g.group);
        const items = (g.items || []).map(itemRef);
        return (
          <div className="vie-card" key={i}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6, alignItems: 'end' }}>
              <label className="vie-field">
                <span>Groupe</span>
                <input className="vie-input" list="vie-skill-groups" value={g.group || ''} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, group: e.target.value } : x)))} />
              </label>
              <button type="button" className="vie-mini" onClick={() => onChange(list.filter((_, j) => j !== i))}>Retirer</button>
            </div>
            {pg && <span className="vie-small vie-muted">Imprimé : « {shownTitle} »{lang === 'en' && !pg.group_en ? ' — pas de nom anglais dans le profil : écris-le ici en anglais, ou ajoute-le au profil.' : ''}</span>}
            <label className="vie-field">
              <span style={{ display: 'flex', justifyContent: 'space-between' }}>Compétences (séparées par des virgules) <span className="vie-count" data-over={items.length > slots.items}>{items.length}/{slots.items}</span></span>
              <input className="vie-input" value={items.join(', ')} onChange={(e) => {
                const refs = e.target.value.split(',').map((s) => s.trim());
                const old = new Map((g.items || []).map((x) => [itemRef(x), x]));
                onChange(list.map((x, j) => (j === i ? { ...x, items: refs.map((r) => old.get(r) || r) } : x)));
              }} onBlur={() => onChange(list.map((x, j) => (j === i ? { ...x, items: (x.items || []).filter((y) => itemRef(y)) } : x)))} />
            </label>
          </div>
        );
      })}
      <div><button type="button" className="vie-mini" onClick={() => onChange([...list, { group: '', items: [] }])}>+ groupe</button></div>
    </div>
  );
}

function Interests({ list, profile, lang, max, onChange }) {
  const norm = list.map((x) => (typeof x === 'string' ? { ref: x, label: null } : { ref: x?.ref || '', label: x?.label || null }));
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="vie-row" style={{ justifyContent: 'space-between' }}>
        <h3 className="vie-h3" style={{ margin: 0 }}>Centres d&apos;intérêt</h3>
        <span className="vie-count" data-over={norm.length > max}>{norm.length}/{max}</span>
      </div>
      {norm.map((it, i) => {
        const p = profile.interests.find((x) => [x.label_fr, x.label_en].includes(it.ref));
        return (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: lang === 'en' ? '1fr 1fr auto' : '1fr auto', gap: 6, alignItems: 'end' }}>
            <label className="vie-field">
              <span>Du profil</span>
              <select className="vie-select" value={it.ref} onChange={(e) => onChange(norm.map((x, j) => (j === i ? { ...x, ref: e.target.value } : x)))}>
                {!p && <option value={it.ref}>{it.ref || '—'}</option>}
                {profile.interests.map((x) => <option key={x.label_fr} value={x.label_fr}>{x.label_fr}</option>)}
              </select>
            </label>
            {lang === 'en' && (
              <label className="vie-field">
                <span>Libellé anglais</span>
                <input className="vie-input" value={it.label || ''} placeholder={p?.label_en || 'à écrire en anglais'} onChange={(e) => onChange(norm.map((x, j) => (j === i ? { ...x, label: e.target.value || null } : x)))} />
              </label>
            )}
            <button type="button" className="vie-mini" onClick={() => onChange(norm.filter((_, j) => j !== i))}>✕</button>
          </div>
        );
      })}
      {profile.interests.length > 0 && <div><button type="button" className="vie-mini" onClick={() => onChange([...norm, { ref: profile.interests[0].label_fr, label: null }])}>+ centre d&apos;intérêt</button></div>}
    </div>
  );
}

function CvFields({ value, onChange, profile, tpl, lang, blocks }) {
  const s = tpl.slots;
  const set = (k) => (v) => onChange({ ...value, [k]: v });
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Counted label="Accroche (intitulé visé)" value={value.headline} max={s.headline.max} onChange={set('headline')} hint={s.headline.hint} block={blocks?.get('headline')} />
      {s.subtitle && <Counted label="Sous-titre (technologies)" value={value.subtitle} max={s.subtitle.max} onChange={set('subtitle')} hint={s.subtitle.hint} block={blocks?.get('subtitle')} />}
      <Counted label="Résumé" value={value.summary} max={s.summary.max} multiline rows={4} onChange={set('summary')} hint={s.summary.hint} block={blocks?.get('summary')} />
      <Entries title="Expériences" kind="experience" list={value.experiences || []} facts={profile.experiences} lang={lang} max={s.experiences.max}
        perEntry={s.bullets.per_experience} chars={s.bullets.chars} onChange={set('experiences')} blocks={blocks} />
      <Entries title="Formation" kind="education" list={value.education || []} facts={profile.education} lang={lang} max={s.education.max}
        perEntry={s.bullets.per_education} chars={s.bullets.education_chars} onChange={set('education')} blocks={blocks} />
      <Skills list={value.skills || []} profile={profile} lang={lang} slots={s.skills} onChange={set('skills')} />
      <div id="vie-field-interests"><Interests list={value.interests || []} profile={profile} lang={lang} max={s.interests.max} onChange={set('interests')} /></div>
      <p className="vie-small vie-muted" style={{ margin: 0 }}>Langues, intitulés, employeurs, dates, coordonnées, photo et engagements viennent du profil : ils se corrigent dans Réglages → Profil.</p>
    </div>
  );
}

function LetterFields({ value, onChange, tpl, blocks }) {
  const set = (k) => (v) => onChange({ ...value, [k]: v });
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <Counted label="Objet" value={value.subject} max={240} onChange={set('subject')} />
      <Counted label="Formule d'appel" value={value.salutation} max={120} onChange={set('salutation')} />
      <Bullets label="Paragraphe" list={value.paragraphs || []} max={tpl.paragraphs.max} chars={tpl.paragraphs.chars} onChange={set('paragraphs')}
        blockOf={(j) => { const n = liveIndex(value.paragraphs, j); return n < 0 ? undefined : blocks?.get(`para:${n}`); }} />
      <Counted label="Formule de politesse" value={value.closing} max={300} multiline rows={2} onChange={set('closing')} />
    </div>
  );
}

// ── Éditeur ─────────────────────────────────────────────────────────────────

export function CvEditor({ offerId, generation, onSaved, onClose }) {
  const [state, setState] = useState(null);
  const [content, setContent] = useState(null);
  const [doc, setDocKey] = useState('cv.model_a.fr');
  const [preview, setPreview] = useState(null);
  const [previewErr, setPreviewErr] = useState(null);
  const [pane, setPane] = useState('edit');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  // Zone de la page en cours de modification : { key, page, rect, target, n }.
  const [spot, setSpot] = useState(null);
  const [both, setBoth] = useState(true);
  const [savingDefault, setSavingDefault] = useState(false);
  const seq = useRef(0);
  const shown = useRef(false);
  const opened = useRef(0);

  useEffect(() => {
    let live = true;
    api.vie.editor(generation.id).then((s) => {
      if (!live) return;
      setState(s);
      setContent(structuredClone(s.content));
    }).catch((e) => live && setResult({ tone: 'bad', text: errText(e) }));
    return () => { live = false; };
  }, [generation.id]);

  const dirty = useMemo(() => state && JSON.stringify(content) !== JSON.stringify(state.content), [state, content]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Aperçu : relu 600 ms après la dernière frappe, la réponse la plus récente
  // seulement.
  useEffect(() => {
    if (!content) return undefined;
    const n = (seq.current += 1);
    const t = setTimeout(async () => {
      try {
        const p = await api.vie.preview(offerId, { doc, content });
        if (n === seq.current) { setPreview(p); setPreviewErr(null); shown.current = true; }
      } catch (e) {
        if (n === seq.current) setPreviewErr(errText(e));
      }
    }, shown.current ? 600 : 0);
    return () => clearTimeout(t);
  }, [offerId, doc, content]);

  // Changer de document ferme la zone ouverte sur la page.
  useEffect(() => { setSpot(null); }, [doc]);

  const save = useCallback(async () => {
    setSaving(true);
    setResult(null);
    try {
      const r = await api.vie.saveVersion(offerId, { base_generation_id: generation.id, content });
      setResult({ tone: 'ok', text: `Version ${r.version} enregistrée, à vérifier : la veille la relira à son prochain passage.`, warnings: r.warnings });
      onSaved?.(r);
    } catch (e) {
      setResult({ tone: 'bad', text: errText(e), errors: e.body?.errors, warnings: e.body?.warnings });
    } finally {
      setSaving(false);
    }
  }, [offerId, generation.id, content, onSaved]);

  // Modifie le document ouvert (fonction de l'ancienne valeur).
  const setValue = useCallback((fn) => setContent((c) => setDoc(c, doc, fn(getDoc(c, doc) || {}))), [doc]);

  const closeSpot = useCallback((refocus) => {
    // Au clavier, le focus revient sur la zone de la page.
    if (refocus && spot) requestAnimationFrame(() => document.querySelector(`.vie-page [data-k="${CSS.escape(spot.key)}"]`)?.focus({ preventScroll: true }));
    setSpot(null);
  }, [spot]);

  if (!state || !content) return result ? <Notice tone={result.tone}>{result.text}</Notice> : <p className="vie-muted">Chargement de l&apos;éditeur…</p>;
  if (!state.profile) return <Notice tone="warn">Valide d&apos;abord une version du profil (Réglages → Profil) : les documents sont rendus avec lui.</Notice>;

  const [kind, variant, lang] = doc.split('.');
  const value = getDoc(content, doc) || {};
  const tpl = kind === 'cv' ? state.templates.cv[variant] : state.templates.letter;
  const profileChanged = state.profile.version !== state.generation.profile_version;
  const desc = kind === 'cv' ? tpl.style : null;
  const style = desc ? styleOf(value.style, desc) : null;
  const defaultStyle = desc ? styleOf(state.default_style?.[variant], desc) : null;
  const layout = preview?.doc === doc ? preview.layout : null;
  const blocks = layout?.blocks ? new Map(layout.blocks.map((b) => [b.k, b])) : null;

  // Le style s'écrit dans ce CV, et dans le même CV de l'autre langue si demandé.
  const setStyle = (next) => setContent((c) => {
    let out = setDoc(c, doc, { ...(getDoc(c, doc) || {}), style: next });
    if (both) out = setDoc(out, otherLang(doc), { ...(getDoc(out, otherLang(doc)) || {}), style: next });
    return out;
  });
  const makeDefault = async () => {
    setSavingDefault(true);
    try {
      const s = await api.vie.saveSettings({ cv_style: { [variant]: style } });
      setState((st) => ({ ...st, default_style: s.settings?.cv_style || { ...st.default_style, [variant]: style } }));
      setResult({ tone: 'ok', text: `Style par défaut du CV ${variant === 'model_b' ? 'B' : 'A'} enregistré : les prochaines versions de la veille le reçoivent.` });
    } catch (e) {
      setResult({ tone: 'bad', text: errText(e) });
    } finally {
      setSavingDefault(false);
    }
  };

  // Clic sur un texte de l'aperçu : la zone est retenue (si elle disparaît de
  // la mise en page suivante, le calque reste là où on a cliqué).
  const pick = (key, page = 0, rect = null) => {
    const target = targetOf(key, value);
    if (!target) return;
    setSpot({ key, page, rect: rect || boxOf(layout?.pages[page]?.boxes, key), target, n: (opened.current += 1) });
    setPane('preview');
  };
  // Depuis la liste des coupes : la zone est cherchée dans la page.
  const pickKey = (key) => {
    const pg = layout?.pages.findIndex((p) => p.boxes.some((b) => b.k === key)) ?? -1;
    if (pg < 0) return;
    pick(key, pg, null);
    requestAnimationFrame(() => document.querySelector(`.vie-page [data-k="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };

  const ctx = {
    value, setValue, kind, lang, tpl, profile: state.profile, blocks, style, desc, setStyle, both,
    close: () => closeSpot(false),
    renderInterests: () => (
      <Interests list={value.interests || []} profile={state.profile} lang={lang} max={tpl.slots.interests.max}
        onChange={(list) => setValue((v) => ({ ...v, interests: list }))} />
    ),
  };
  const overlay = (page, geom) => {
    if (!spot || spot.page !== page || !layout) return null;
    const boxes = layout.pages[page]?.boxes || [];
    return <PageOverlay spot={spot} boxes={boxes} geom={geom} ctx={ctx} onClose={closeSpot} />;
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="vie-tabs" role="tablist" aria-label="Document">
        {DOCS.map(([k, l]) => <button key={k} type="button" role="tab" className="vie-tab" aria-pressed={doc === k} aria-selected={doc === k} onClick={() => setDocKey(k)}>{l}</button>)}
      </div>
      {profileChanged && <Notice tone="info">Cette version a été rendue avec le profil v{state.generation.profile_version} ; l&apos;aperçu et la nouvelle version utilisent le profil v{state.profile.version} (le validé actuel).</Notice>}
      <div className="vie-pane-tabs" role="group" aria-label="Affichage">
        <button type="button" className="vie-tab" aria-pressed={pane === 'edit'} onClick={() => setPane('edit')}>Modifier</button>
        <button type="button" className="vie-tab" aria-pressed={pane === 'preview'} onClick={() => setPane('preview')}>Aperçu{layout && !layout.fit.fits ? ' ⚠' : ''}</button>
      </div>
      <div className="vie-editor">
        <div data-pane="edit" style={{ display: pane === 'edit' ? 'block' : 'none' }}>
          <div style={{ display: 'grid', gap: 14 }}>
            {kind === 'cv' && (
              <StylePanel style={style} desc={desc} variant={variant} lang={lang} both={both} onBoth={setBoth} onChange={setStyle}
                defaultStyle={defaultStyle} isDefault={sameStyle(style, defaultStyle)} onMakeDefault={makeDefault} savingDefault={savingDefault}
                hasPhoto={state.profile.has_photo} fit={layout?.fit} />
            )}
            {kind === 'cv'
              ? <CvFields value={value} profile={state.profile} tpl={tpl} lang={lang} blocks={blocks} onChange={(v) => setContent((c) => setDoc(c, doc, v))} />
              : <LetterFields value={value} tpl={tpl} blocks={blocks} onChange={(v) => setContent((c) => setDoc(c, doc, v))} />}
            <details className="vie-card">
              <summary className="vie-style-sum">Comparer avec une autre version</summary>
              <ComparePanel versions={state.versions} currentId={state.generation.id} kind={kind} docKey={doc} value={value} getDoc={getDoc}
                profile={state.profile} lang={lang} styleText={(st) => styleText(styleOf(st, desc || {}))}
                onTake={(next) => setContent((c) => setDoc(c, doc, next))} />
            </details>
          </div>
        </div>
        <div data-pane="preview" className="vie-editor-preview" style={{ display: pane === 'preview' ? 'block' : 'none' }}>
          <div style={{ display: 'grid', gap: 8 }}>
            {layout && <FitLine fit={layout.fit} />}
            {previewErr && <Notice tone="bad">{previewErr}</Notice>}
            {layout && <CutsPanel layout={layout} profile={state.profile} lang={lang} onPick={pickKey} />}
            {layout && <p className="vie-small vie-muted" style={{ margin: 0 }}>Clique un texte de la page pour le modifier sur place ; un titre de section pour le déplacer ou le masquer.</p>}
            {layout
              ? <PagePreview layout={layout} label={DOC_LABEL[doc]} onPick={pick} active={spot?.key} overlay={overlay} />
              : <p className="vie-muted vie-small">Aperçu en cours…</p>}
            {preview?.doc === doc && (
              <>
                <Messages errors={preview.errors} warnings={preview.warnings} />
                {preview.other_errors > 0 && <p className="vie-small" style={{ color: BAD, margin: 0 }}>{preview.other_errors} erreur{preview.other_errors > 1 ? 's' : ''} dans les autres documents.</p>}
                {preview.coverage && preview.coverage.total > 0 && (
                  <p className="vie-small" style={{ margin: 0 }}>
                    Mots-clés de l&apos;annonce présents : {preview.coverage.found.length}/{preview.coverage.total}
                    {preview.coverage.source === 'derived' && <span className="vie-muted"> (tirés des compétences demandées)</span>}
                  </p>
                )}
                {preview.coverage && <KeywordAids coverage={preview.coverage} profile={state.profile} lang={lang} value={value} setValue={setValue} />}
              </>
            )}
          </div>
        </div>
      </div>
      {/* Seule l'action principale reste collée en bas : sur un téléphone, trois
          boutons collés mangeaient le quart de l'écran. */}
      <div className="vie-row vie-sticky" style={{ paddingBottom: 6 }}>
        <Btn variant="primary" disabled={saving} onClick={save}>{saving ? 'Enregistrement…' : 'Enregistrer une nouvelle version'}</Btn>
        {dirty && <span className="vie-small" style={{ color: WARN }}>Modifications non enregistrées</span>}
      </div>
      <div className="vie-row">
        <Btn disabled={!dirty || saving} onClick={() => setContent(structuredClone(state.content))}>Annuler mes modifications</Btn>
        {onClose && <Btn onClick={() => (!dirty || window.confirm('Fermer sans enregistrer ?')) && onClose()}>Fermer</Btn>}
      </div>
      {result && (
        <div style={{ display: 'grid', gap: 6 }}>
          <Notice tone={result.tone} role="status">{result.text}</Notice>
          <Messages errors={result.errors} warnings={result.warnings} />
        </div>
      )}
    </div>
  );
}

// ── Vérification d'une version ──────────────────────────────────────────────

const VERDICT = { ok: ['Cohérent avec l\'offre', OK], adjust: ['À ajuster', WARN], mismatch: ['Peu adapté à l\'offre', BAD] };
const LEVEL_COLOR = { ok: OK, warn: WARN, bad: BAD };

export function ReviewPanel({ generation, onChange }) {
  const [msg, setMsg] = useState(null);
  const r = generation.review || { state: 'none' };
  const ask = async () => {
    try { await api.vie.requestReview(generation.id); setMsg(null); onChange?.(); } catch (e) { setMsg(errText(e)); }
  };
  const res = r.result;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="vie-row" style={{ justifyContent: 'space-between' }}>
        <h3 className="vie-h3" style={{ margin: 0 }}>Vérification par la veille</h3>
        {r.state === 'requested' && <Badge color={WARN}>À vérifier</Badge>}
        {r.state === 'done' && res && <Badge color={VERDICT[res.verdict]?.[1] || MUTED}>{VERDICT[res.verdict]?.[0] || res.verdict}</Badge>}
      </div>
      {r.state === 'requested' && (
        <p className="vie-small" style={{ margin: 0 }}>
          Préparée, à vérifier : la veille relira cette version à son prochain passage (chaque matin) et dira si elle colle à l&apos;offre et ce qui manque.
          Pour l&apos;avoir tout de suite, lance la tâche planifiée de la veille à la main.
          {r.requested_at ? <span className="vie-muted"> Demandée le {fmtTs(r.requested_at)}.</span> : null}
        </p>
      )}
      {r.state === 'none' && (
        <div className="vie-row">
          <span className="vie-small vie-muted">Pas encore relue.</span>
          <Btn onClick={ask}>Demander une vérification</Btn>
        </div>
      )}
      {r.state === 'done' && res && (
        <>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-line' }}>{res.summary}</p>
          {res.points?.length > 0 && (
            <ul className="vie-msgs">
              {res.points.map((p, i) => <li key={i} style={{ color: LEVEL_COLOR[p.level] || 'inherit' }}>{p.where ? <strong>{whereText(p.where)} : </strong> : null}{p.text}</li>)}
            </ul>
          )}
          {res.missing?.length > 0 && (
            <>
              <h4 className="vie-small" style={{ margin: '4px 0 0', fontWeight: 700 }}>Ce qui me manque pour cette offre</h4>
              <ul className="vie-msgs">{res.missing.map((m) => <li key={m}>{m}</li>)}</ul>
            </>
          )}
          {res.suggestions?.length > 0 && (
            <>
              <h4 className="vie-small" style={{ margin: '4px 0 0', fontWeight: 700 }}>Suggestions</h4>
              <ul className="vie-msgs">{res.suggestions.map((s, i) => <li key={i}>{s.where ? <strong>{whereText(s.where)} : </strong> : null}{s.text}</li>)}</ul>
            </>
          )}
          <div className="vie-row">
            <span className="vie-small vie-muted">Relue le {fmtTs(r.reviewed_at)}.</span>
            <Btn onClick={ask}>Redemander une vérification</Btn>
          </div>
        </>
      )}
      {msg && <Notice tone="bad">{msg}</Notice>}
    </div>
  );
}
