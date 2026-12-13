import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { BAD, Btn, Notice, OK, WARN, errText, fmtTs } from './ui';
import { addBullet, addSkill, cheapestCuts } from './editing';
import { compareDocs, diffWords, takeSlot } from './diff';

// Aides à la retouche. Tout est DÉTERMINISTE : le site n'appelle aucun modèle.
//   - coupes les moins chères : mesurées sur la mise en page du serveur ;
//   - mot-clé absent : où le profil le prouve, et l'ajout en un clic ;
//   - comparer deux versions, mot à mot, et reprendre un texte.

// Libellé lisible d'une source de l'aperçu (`exp:<ref>:1` → « Puce 2 — Titre »).
export function keyLabel(k, profile, lang) {
  const title = (list, ref) => {
    const f = list.find((x) => x.id === ref);
    return f ? (lang === 'en' ? f.title_en || f.title_fr : f.title_fr || f.title_en) : ref;
  };
  const fixed = { headline: 'Accroche', subtitle: 'Sous-titre', summary: 'Résumé', subject: 'Objet', salutation: 'Formule d\'appel', closing: 'Formule de politesse', interests: 'Centres d\'intérêt' };
  if (fixed[k]) return fixed[k]; // eslint-disable-line security/detect-object-injection -- table fixe
  const [head, ...rest] = k.split(':');
  if (head === 'exp') {
    const j = Number(rest.pop());
    return `Puce ${j + 1} — ${title(profile.experiences, rest.join(':'))}`;
  }
  if (head === 'edu') return `Formation — ${title(profile.education, rest.join(':'))}`;
  if (head === 'skills') return `Compétences, groupe ${Number(rest[0]) + 1}`;
  if (head === 'para') return `Paragraphe ${Number(rest[0]) + 1}`;
  if (head === 'interest') return 'Centre d\'intérêt';
  return k;
}

// ── Coupes ──────────────────────────────────────────────────────────────────

export function CutsPanel({ layout, profile, lang, onPick }) {
  const fit = layout?.fit;
  if (!fit || !layout.blocks) return null;
  const shrunk = fit.fits && fit.scale < 1 && !fit.fixed;
  if (fit.fits && !shrunk) return null;
  const cuts = cheapestCuts(layout.blocks, 5);
  if (!cuts.length) return null;
  return (
    <div className="vie-card" style={{ gap: 6 }}>
      <strong className="vie-small">
        {fit.fits
          ? `Texte resserré à ${Math.round(fit.scale * 100)} % pour tenir. Pour revenir à la taille normale, les coupes les moins chères :`
          : `Il manque environ ${fit.overflow_lines} ligne${fit.overflow_lines > 1 ? 's' : ''}. Les coupes les moins chères :`}
      </strong>
      <ul className="vie-cuts">
        {cuts.map((b) => (
          <li key={b.k}>
            <span style={{ minWidth: 0 }}>
              {keyLabel(b.k, profile, lang)}
              <span className="vie-muted"> — {b.lines} lignes, la dernière : {b.last_chars} car. ; −{b.last_chars} car. = −1 ligne</span>
            </span>
            <button type="button" className="vie-mini" aria-label={`Modifier sur la page : ${keyLabel(b.k, profile, lang)}`} onClick={() => onPick(b.k)}>Modifier</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Mots-clés : preuves dans le profil ──────────────────────────────────────

const PROOF_KIND = { experience: 'Expérience', education: 'Formation', skill: 'Compétence', certification: 'Certification' };

export function KeywordAids({ coverage, profile, lang, value, setValue }) {
  const [done, setDone] = useState(null);
  const ev = coverage?.evidence || [];
  if (!ev.length) return null;
  const entryTitle = (p) => {
    const list = p.kind === 'experience' ? profile.experiences : profile.education;
    const f = list.find((x) => x.id === p.ref);
    return f ? `${lang === 'en' ? f.title_en || f.title_fr : f.title_fr || f.title_en} · ${f.org}` : p.org;
  };
  const apply = (next, msg) => { setValue(() => next); setDone(msg); };
  return (
    <div className="vie-card" style={{ gap: 8 }}>
      <strong className="vie-small">Mots-clés absents du texte : ce que ton profil en dit</strong>
      {ev.map((e) => (
        <div key={e.keyword} className="vie-ev">
          <span className="vie-chip">{e.keyword}</span>
          {!e.in_profile && <span className="vie-small" style={{ color: WARN }}>Absent du profil : ne l&apos;ajoute pas si tu ne l&apos;as pas fait.</span>}
          {e.proofs.map((p, i) => (
            <div key={i} className="vie-ev-proof">
              <span className="vie-small" style={{ minWidth: 0 }}>
                <span className="vie-muted">{PROOF_KIND[p.kind]}{p.kind === 'experience' || p.kind === 'education' ? ` (${entryTitle(p)})` : p.kind === 'skill' ? ` (groupe « ${lang === 'en' ? p.group_en || p.group : p.group} »)` : ''} : </span>
                « {p.text} »
              </span>
              {(p.kind === 'experience' || p.kind === 'education') && (
                <button type="button" className="vie-mini" onClick={() => apply(addBullet(value, p.kind === 'experience' ? 'experiences' : 'education', p.ref, p.text),
                  `Ajouté comme puce (${entryTitle(p)}) dans ce document${lang === 'en' ? ' — le fait du profil est peut-être en français : traduis-le' : ''}. Raccourcis-le si besoin, directement sur la page.`)}>Ajouter comme puce</button>
              )}
              {p.kind === 'skill' && (
                <button type="button" className="vie-mini" onClick={() => apply(addSkill(value, p, lang, p.text), `« ${p.text} » ajouté aux compétences de ce document.`)}>Ajouter aux compétences</button>
              )}
            </div>
          ))}
        </div>
      ))}
      {done && <span className="vie-small" style={{ color: OK }} role="status">{done}</span>}
    </div>
  );
}

// ── Comparer deux versions ──────────────────────────────────────────────────

const SOURCE = { runner: 'veille', owner: 'corrigée à la main' };

function slotLabel(row, profile, lang) {
  const fixed = { headline: 'Accroche', subtitle: 'Sous-titre', summary: 'Résumé', skills: 'Compétences', interests: 'Centres d\'intérêt', style: 'Style', subject: 'Objet', salutation: 'Formule d\'appel', paragraphs: 'Paragraphes', closing: 'Formule de politesse' };
  if (fixed[row.id]) return fixed[row.id]; // eslint-disable-line security/detect-object-injection -- table fixe
  const list = row.id.startsWith('exp:') ? profile.experiences : profile.education;
  const f = list.find((x) => x.id === row.ref);
  const t = f ? `${lang === 'en' ? f.title_en || f.title_fr : f.title_fr || f.title_en} · ${f.org}` : row.ref;
  return `${row.id.startsWith('exp:') ? 'Expérience' : 'Formation'} — ${t}`;
}

function Diff({ a, b }) {
  return (
    <p className="vie-diff">
      {diffWords(a, b).map((part, i) => {
        const text = part.words.join(' ').replace(/ ?\n ?/g, '\n');
        if (part.op === 'eq') return <span key={i}>{text}</span>;
        if (part.op === 'del') return <del key={i}>{text}</del>;
        return <ins key={i}>{text}</ins>;
      }).flatMap((x, i) => (i ? [' ', x] : [x]))}
    </p>
  );
}

export function ComparePanel({ versions, currentId, kind, docKey, value, getDoc, profile, lang, styleText, onTake }) {
  const others = (versions || []).filter((v) => v.id !== currentId);
  const [pick, setPick] = useState(others[0]?.id || '');
  const [cache, setCache] = useState({});
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (!pick || cache[pick]) return undefined; // eslint-disable-line security/detect-object-injection -- identifiant de version
    let live = true;
    api.vie.editor(pick).then((s) => live && setCache((c) => ({ ...c, [pick]: s.content }))).catch((e) => live && setErr(errText(e)));
    return () => { live = false; };
  }, [pick, cache]);
  if (!others.length) return <p className="vie-small vie-muted" style={{ margin: 0 }}>Pas d&apos;autre version de cette offre à comparer.</p>;
  const meta = others.find((v) => v.id === pick);
  const otherContent = cache[pick]; // eslint-disable-line security/detect-object-injection -- identifiant de version
  const other = otherContent ? getDoc(otherContent, docKey) || {} : null;
  const rows = other ? compareDocs(kind, value, other, { styleText: kind === 'cv' ? styleText : undefined }).filter((r) => !r.same) : [];
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <label className="vie-field">
        <span>Comparer avec</span>
        <select className="vie-select" value={pick} onChange={(e) => { setPick(e.target.value); setErr(null); }}>
          {others.map((v) => <option key={v.id} value={v.id}>v{v.version} · {SOURCE[v.source] || v.source} · {fmtTs(v.created_at)}</option>)}
        </select>
      </label>
      {err && <Notice tone="bad">{err}</Notice>}
      {!other && !err && <p className="vie-small vie-muted" style={{ margin: 0 }}>Chargement…</p>}
      {other && (
        <>
          <p className="vie-small vie-muted" style={{ margin: 0 }}>
            <del>barré</del> : seulement dans la version ouverte · <ins>souligné</ins> : seulement dans la v{meta?.version}.
          </p>
          {!rows.length && <p className="vie-small" style={{ margin: 0, color: OK }}>Ce document est identique dans les deux versions.</p>}
          {rows.map((r) => (
            <div key={r.id} className="vie-card" style={{ gap: 6 }}>
              <div className="vie-row" style={{ justifyContent: 'space-between' }}>
                <strong className="vie-small">{slotLabel(r, profile, lang)}</strong>
                <button type="button" className="vie-mini" onClick={() => onTake(takeSlot(kind, value, other, r.id))}>
                  {r.inB ? `Reprendre le texte de la v${meta?.version}` : 'Retirer, comme la v' + meta?.version}
                </button>
              </div>
              {!r.inA && <span className="vie-small" style={{ color: WARN }}>Absente de la version ouverte.</span>}
              {!r.inB && <span className="vie-small" style={{ color: BAD }}>Absente de la v{meta?.version}.</span>}
              <Diff a={r.a} b={r.b} />
            </div>
          ))}
          {rows.length > 1 && <div><Btn onClick={() => onTake(structuredClone(other))}>Reprendre tout ce document de la v{meta?.version}</Btn></div>}
        </>
      )}
    </div>
  );
}
