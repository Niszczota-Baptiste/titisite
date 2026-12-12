import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import {
  AVAILABILITY, BAD, Badge, Btn, COUNTRY, MUTED, Meter, NS, Notice, OK, OUTCOMES, PROVENANCE, Panel, STATE, ScoreRing, WARN, daysUntil,
  errText, fmtDate, fmtTs, isMuted, reviewReason, scoreRef, show, toneOf,
} from './ui';
import { CvEditor, DOCS, Messages, ReviewPanel } from './CvEditor';

// Dossier d'une offre. Ordre pensé pour le téléphone : ce qu'il faut savoir,
// ce qu'il faut faire, les fichiers, puis le détail.

const FORMAT = { docx: 'Word', pdf: 'PDF', pages: 'Pages' };
const KIND = { cv: 'CV', cover_letter: 'Lettre' };
const VARIANT = { model_a: 'Modèle A', model_b: 'Modèle B', standard: '' };
const DOC_STATUS = {
  ready: ['Prêt', OK], pending: ['En préparation', WARN], failed: ['Échec', BAD],
  waiting_converter: ['En attente du Mac', WARN], converting: ['Conversion…', WARN], not_configured: ['Non configuré', MUTED],
};

function Prov({ offer, k }) {
  const p = offer.provenance?.[k];
  return p ? <span className="vie-muted vie-small"> — source : {PROVENANCE[p] || p}</span> : null;
}

function ExtLink({ href, children, className }) {
  if (!href) return NS;
  let host = '';
  try { host = new URL(href).hostname; } catch { return NS; }
  return <a href={href} className={className} target="_blank" rel="noopener noreferrer nofollow">{children || host} ↗</a>;
}

async function download(url, setMsg) {
  setMsg({ tone: 'info', text: 'Préparation du téléchargement…' });
  const res = await fetch(url, { credentials: 'include' });
  if (res.status === 409) {
    const body = await res.json().catch(() => ({}));
    setMsg({ tone: 'warn', text: 'Une partie de la sélection n\'est pas prête.', plan: body.plan });
    return;
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    setMsg({ tone: 'bad', text: errText({ status: res.status, body }) });
    return;
  }
  const cd = res.headers.get('content-disposition') || '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] || 'document';
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  setMsg({ tone: 'ok', text: `Téléchargé : ${name}` });
}

function Choice({ label, value, onChange, options }) {
  return (
    <fieldset style={{ border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
      <legend className="vie-small vie-muted" style={{ marginBottom: 4, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, fontSize: 11 }}>{label}</legend>
      <div className="vie-tabs">
        {options.map(([k, l]) => (
          <button key={k} type="button" className="vie-tab" aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>
        ))}
      </div>
    </fieldset>
  );
}

function Downloads({ offerId, generation, appliedId }) {
  const [sel, setSel] = useState({ model: 'both', lang: 'both', format: 'pdf', content: 'both' });
  const [plan, setPlan] = useState(null);
  const [msg, setMsg] = useState(null);
  const query = { ...sel, generation: generation.id };

  useEffect(() => {
    let live = true;
    api.vie.plan(offerId, query).then((p) => live && setPlan(p)).catch(() => live && setPlan(null));
    return () => { live = false; };
  }, [offerId, generation.id, sel.model, sel.lang, sel.format, sel.content]); // `query` est dérivé de ces valeurs

  const set = (k) => (v) => setSel((s) => ({ ...s, [k]: v }));
  const ready = plan?.ready?.length || 0;
  const missing = plan?.missing || [];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {appliedId === generation.id && <Notice tone="ok">Version envoyée : ces fichiers restent tels quels.</Notice>}
      <div className="vie-grid2">
        <Choice label="Modèle" value={sel.model} onChange={set('model')} options={[['a', 'A'], ['b', 'B'], ['both', 'Les deux']]} />
        <Choice label="Langue" value={sel.lang} onChange={set('lang')} options={[['fr', 'Français'], ['en', 'Anglais'], ['both', 'Les deux']]} />
        <Choice label="Format" value={sel.format} onChange={set('format')} options={[['docx', 'Word'], ['pdf', 'PDF'], ['pages', 'Pages'], ['all', 'Tous']]} />
        <Choice label="Contenu" value={sel.content} onChange={set('content')} options={[['cv', 'CV'], ['letter', 'Lettre'], ['both', 'CV + lettre']]} />
      </div>
      <p className="vie-small" style={{ margin: 0 }} aria-live="polite">
        {plan ? `${ready} fichier${ready > 1 ? 's' : ''} prêt${ready > 1 ? 's' : ''}${missing.length ? `, ${missing.length} manquant${missing.length > 1 ? 's' : ''}` : ''}${ready > 1 ? ' — un ZIP sera créé' : ''}.` : '…'}
      </p>
      {missing.length > 0 && (
        <ul className="vie-small vie-muted" style={{ margin: 0, paddingLeft: 18 }}>
          {missing.slice(0, 8).map((m) => (
            <li key={`${m.kind}${m.variant}${m.lang}${m.format}`}>
              {KIND[m.kind]} {VARIANT[m.variant]} {m.lang.toUpperCase()} {FORMAT[m.format]} : {(DOC_STATUS[m.status] || [m.status])[0]}
            </li>
          ))}
        </ul>
      )}
      <div className="vie-row">
        <Btn variant="primary" disabled={!ready || missing.length > 0} onClick={() => download(api.vie.downloadUrl(offerId, query), setMsg)}>Télécharger</Btn>
        {missing.length > 0 && ready > 0 && (
          <Btn onClick={() => download(api.vie.downloadUrl(offerId, { ...query, partial: '1' }), setMsg)}>Télécharger les {ready} prêts</Btn>
        )}
      </div>
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
    </div>
  );
}

function FileMatrix({ generation }) {
  const docs = generation.documents;
  const rows = [];
  for (const d of docs) {
    const key = `${d.kind}|${d.variant}|${d.lang}`;
    if (!rows.find((r) => r.key === key)) rows.push({ key, kind: d.kind, variant: d.variant, lang: d.lang });
  }
  return (
    <div className="vie-scroll">
      <table className="vie-table">
        <thead><tr><th scope="col">Document</th>{['docx', 'pdf', 'pages'].map((f) => <th key={f} scope="col">{FORMAT[f]}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" style={{ fontWeight: 500, textTransform: 'none', letterSpacing: 0, color: 'inherit', fontSize: 13 }}>{KIND[r.kind]} {VARIANT[r.variant]} — {r.lang.toUpperCase()}</th>
              {['docx', 'pdf', 'pages'].map((f) => {
                const d = docs.find((x) => x.kind === r.kind && x.variant === r.variant && x.lang === r.lang && x.format === f);
                const [label, color] = DOC_STATUS[d?.status] || ['—', MUTED];
                return (
                  <td key={f}>
                    {d?.status === 'ready'
                      ? <button type="button" className="vie-tab" onClick={() => download(api.vie.documentUrl(d.id), () => {})} title={d.file_name}>Télécharger</button>
                      : <span style={{ color }} title={d?.error || undefined}>{label}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Une page par document : la taille n'est mentionnée que si le texte a dû
// être resserré.
function FitSummary({ fit }) {
  if (!fit) return null;
  const tight = DOCS.filter(([k]) => fit[k] && fit[k] < 1);
  return (
    <p className="vie-small vie-muted" style={{ margin: '8px 0 0' }}>
      Chaque document tient sur une page{tight.length ? ` — texte resserré : ${tight.map(([k, l]) => `${l} ${Math.round(fit[k] * 100)} %`).join(', ')}` : ''}.
    </p>
  );
}

// Suite d'une candidature envoyée : un choix, avec une date facultative.
const OUTCOME_CHOICES = [
  ['applied', 'En attente'],
  ['interview', 'Entretien'],
  ['offered', 'Proposition reçue'],
  ['rejected', 'Refus de l\'entreprise'],
  ['withdrawn', 'Je me désiste'],
];
const today = () => new Date().toISOString().slice(0, 10);

function Tracking({ offer, onChange }) {
  const t = offer.tracking;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [appliedOn, setAppliedOn] = useState('');
  const [outcomeOn, setOutcomeOn] = useState('');
  const [note, setNote] = useState(t.note || '');
  useEffect(() => setNote(t.note || ''), [t.note]);

  const act = async (body) => {
    setBusy(true); setErr(null);
    try {
      await api.vie.track(offer.id, { ...body, expected_version: t.version });
      setConfirm(false);
      setOutcomeOn('');
      await onChange();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const st = STATE[t.state] || STATE.new;
  const open = t.state === 'new' || t.state === 'shortlisted';
  const sent = OUTCOMES.includes(t.state);
  const pending = open && (offer.retained || t.state === 'shortlisted');
  const muted = isMuted(offer);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="vie-row">
        <Badge color={muted ? MUTED : st.color}>{!offer.retained && t.state === 'new' ? 'Non retenue par la veille' : st.label}</Badge>
        {t.applied_at && <span className="vie-small">CV envoyé le {fmtTs(t.applied_at, { time: false })}</span>}
        {t.interview_at && <span className="vie-small">· entretien le {fmtTs(t.interview_at, { time: false })}</span>}
        {t.outcome_at && sent && <span className="vie-small">· {st.label.toLowerCase()} le {fmtTs(t.outcome_at, { time: false })}</span>}
        {t.snoozed_until && pending && <span className="vie-small vie-muted">pas de rappel avant le {fmtDate(t.snoozed_until)}</span>}
      </div>
      {!offer.retained && t.state === 'new' && (
        <p className="vie-small vie-muted" style={{ margin: 0 }}>
          {reviewReason(offer)}. « Intéressante » la fait passer dans À traiter : la veille préparera son dossier à son prochain passage.
        </p>
      )}
      {open && !confirm && (
        <div className="vie-row">
          <Btn variant="ok" disabled={busy} onClick={() => setConfirm(true)}>CV envoyé</Btn>
          <Btn disabled={busy} onClick={() => act({ action: 'favorite', value: !t.favorite })}>{t.favorite ? '★ Retirer des intéressantes' : '☆ Intéressante'}</Btn>
          {pending && !t.snoozed_until && <Btn disabled={busy} onClick={() => act({ action: 'snooze', until: 'tomorrow' })}>Plus tard</Btn>}
          {pending && t.snoozed_until && <Btn disabled={busy} onClick={() => act({ action: 'unsnooze' })}>Réactiver le rappel</Btn>}
          <Btn variant="danger" disabled={busy} onClick={() => act({ action: 'decline' })}>Pas intéressante</Btn>
        </div>
      )}
      {confirm && (
        <div className="vie-panel" style={{ borderColor: 'rgba(143,227,176,0.4)' }}>
          <p style={{ marginTop: 0 }}>Confirmer que tu as envoyé ta candidature ? Les rappels s&apos;arrêtent pour cette offre, et les fichiers de la version actuelle sont conservés comme « version envoyée ».</p>
          <label className="vie-field" style={{ maxWidth: 220 }}>
            <span>Date d&apos;envoi (si pas aujourd&apos;hui)</span>
            <input className="vie-input" type="date" value={appliedOn} max={today()} onChange={(e) => setAppliedOn(e.target.value)} />
          </label>
          <div className="vie-row" style={{ marginTop: 10 }}>
            <Btn variant="ok" disabled={busy} onClick={() => act({ action: 'mark_applied', ...(appliedOn ? { applied_on: appliedOn } : {}) })}>Oui, envoyée</Btn>
            <Btn disabled={busy} onClick={() => setConfirm(false)}>Annuler</Btn>
          </div>
        </div>
      )}
      {sent && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <fieldset style={{ border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
            <legend className="vie-small vie-muted" style={{ marginBottom: 4, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, fontSize: 11 }}>Suite de la candidature</legend>
            <div className="vie-tabs" style={{ flexWrap: 'wrap' }}>
              {OUTCOME_CHOICES.map(([k, label]) => (
                <button key={k} type="button" className="vie-tab" aria-pressed={t.state === k} disabled={busy || t.state === k}
                  onClick={() => act({ action: 'set_outcome', outcome: k, ...(outcomeOn && k !== 'applied' ? { on: outcomeOn } : {}) })}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="vie-field" style={{ maxWidth: 220 }}>
            <span>Date (si pas aujourd&apos;hui)</span>
            <input className="vie-input" type="date" value={outcomeOn} max={today()} onChange={(e) => setOutcomeOn(e.target.value)} />
          </label>
        </div>
      )}
      {!open && (
        <div>
          <Btn disabled={busy} onClick={() => {
            // Annuler un envoi efface aussi sa suite : on demande avant.
            if (sent && !window.confirm('Remettre à traiter efface la date d\'envoi et la suite de cette candidature. Continuer ?')) return;
            act({ action: 'restore' });
          }}>{sent ? 'Annuler l\'envoi (remettre à traiter)' : 'Remettre à traiter'}</Btn>
        </div>
      )}
      <label className="vie-field">
        <span>Ma note</span>
        <textarea className="vie-textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
      </label>
      <div><Btn disabled={busy || note === (t.note || '')} onClick={() => act({ action: 'note', note })}>Enregistrer la note</Btn></div>
      {err && <Notice tone="bad" role="alert">{err}</Notice>}
    </div>
  );
}

const LEVEL = ['aucun', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

// Détail du score : une barre par critère, colorée sur la même échelle que
// l'anneau, avec ses points ET son pourcentage — « 12 / 15 » seul ne dit pas
// si c'est bien.
function Score({ s, muted }) {
  if (!s || !Number.isFinite(s.min)) return <p className="vie-muted" style={{ margin: 0 }}>{NS}</p>;
  const tone = toneOf(scoreRef(s));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="vie-row" style={{ gap: 14 }}>
        <ScoreRing score={s} size="sm" muted={muted} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontFamily: "'Space Grotesk',sans-serif", fontWeight: 700, fontSize: 17, color: muted ? undefined : tone.color }}>{tone.label}</div>
          <div className="vie-small vie-muted">
            {s.value === null ? `Entre ${s.min} et ${s.max} % : un critère n'a pas pu être évalué. ` : ''}
            Adéquation avec le {s.basis}{s.profile_version ? ` (v${s.profile_version})` : ''} — pas une probabilité d&apos;embauche.
          </div>
        </div>
      </div>
      {s.blocking?.length > 0 && <Notice tone="warn"><strong>Point bloquant :</strong> {s.blocking.join(' ; ')}</Notice>}
      <div>
        {(s.breakdown || []).map((b) => {
          const pct = b.match === null ? null : Math.round(b.match * 100);
          const color = muted ? MUTED : toneOf(pct).color;
          return (
            <div key={b.criterion} className="vie-crit">
              <div className="vie-crit-head">
                <span style={{ fontWeight: 600 }}>{b.label}</span>
                <span className="vie-crit-pts">
                  {pct === null
                    ? <span className="vie-muted" style={{ fontWeight: 500 }}>non évalué · {b.weight} pts</span>
                    : <><span style={{ color, fontSize: 16 }}>{pct} %</span> <span className="vie-muted vie-small" style={{ fontWeight: 500 }}>· {b.points} / {b.weight} pts</span></>}
                </span>
              </div>
              <Meter value={b.match} color={color} />
              {b.evidence?.length > 0 && <div className="vie-small" style={{ color: 'rgba(232,228,248,0.82)' }}>✓ {b.evidence.join(' ; ')}</div>}
              {b.gaps?.length > 0 && <div className="vie-small" style={{ color: muted ? MUTED : WARN }}>△ Manque : {b.gaps.join(' ; ')}</div>}
            </div>
          );
        })}
      </div>
      {(s.strengths?.length > 0 || s.gaps?.length > 0) && (
        <div className="vie-two">
          {s.strengths?.length > 0 && (
            <div>
              <h3 className="vie-h3" style={{ marginTop: 0, color: muted ? undefined : OK }}>Points forts</h3>
              <ul className="vie-small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>{s.strengths.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          {s.gaps?.length > 0 && (
            <div>
              <h3 className="vie-h3" style={{ marginTop: 0, color: muted ? undefined : WARN }}>Écarts</h3>
              <ul className="vie-small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>{s.gaps.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Le texte d'origine n'est utile que s'il dit plus que le niveau CECRL.
const beyond = (text, level) => Boolean(text) && text.trim().toUpperCase() !== level;

// Langues : ce que l'offre demande, en regard de MON niveau tel que le score
// l'a lu. Sans le second, impossible de comprendre un « 12 / 15 ».
function Languages({ o, muted }) {
  const rows = o.score_detail?.languages || [];
  if (!o.languages?.length) return <p className="vie-muted" style={{ margin: 0 }}>{NS}</p>;
  return (
    <div>
      {o.languages.map((l, i) => {
        const r = rows[i]; // eslint-disable-line security/detect-object-injection -- même ordre que l'offre (languageAssessment)
        const ok = r?.met === true;
        const ko = r?.met === false;
        const color = muted ? MUTED : ok ? OK : ko ? WARN : MUTED;
        return (
          <div key={`${l.language}${i}`} className="vie-lang">
            <div className="vie-row" style={{ justifyContent: 'space-between' }}>
              <strong>{r?.label || l.language}</strong>
              <span className="vie-row" style={{ gap: 6 }}>
                {l.requirement === 'mandatory' && <Badge color={MUTED}>obligatoire</Badge>}
                {l.requirement === 'preferred' && <Badge color={MUTED}>souhaitée</Badge>}
                {r && r.met !== null && <Badge color={color}>{ok ? '✓ niveau atteint' : '△ en dessous'}</Badge>}
              </span>
            </div>
            <div className="vie-small">
              <span className="vie-muted">Demandé :</span>{' '}
              {Number.isInteger(r?.required_level)
                ? <><strong>{LEVEL[r.required_level]}</strong>{beyond(l.level, LEVEL[r.required_level]) ? ` · ${l.level}` : ''}</>
                : l.level || 'niveau non précisé'}
            </div>
            <div className="vie-small">
              <span className="vie-muted">Mon niveau :</span>{' '}
              {Number.isInteger(r?.candidate_level)
                ? <><strong style={{ color }}>{LEVEL[r.candidate_level]}</strong>{beyond(r.candidate, LEVEL[r.candidate_level]) ? ` · ${r.candidate}` : ''}</>
                : <span className="vie-muted">absent du profil validé</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Fact({ label, children, color }) {
  return <div><dt>{label}</dt><dd style={color ? { color } : undefined}>{children}</dd></div>;
}

export function OfferDossier() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [genIdx, setGenIdx] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(null);
  const { hash } = useLocation();

  const load = useCallback(async () => {
    try { setData(await api.vie.offer(id)); setError(null); } catch (e) { setError(e.status === 404 ? 'Offre introuvable.' : errText(e)); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // Arrivée depuis l'anneau d'une carte (« #score ») : le routeur ne fait pas
  // défiler vers une ancre, et le dossier arrive après coup.
  const loaded = Boolean(data);
  useEffect(() => {
    if (loaded && hash === '#score') document.getElementById('score')?.scrollIntoView({ block: 'start' });
  }, [loaded, hash]);
  // Documents en préparation : on relit toutes les 5 s, sans plus.
  useEffect(() => {
    if (!data || data.offer.documents.state !== 'preparing') return undefined;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [data, load]);

  if (error) return <Notice tone="bad" role="alert">{error} <Link to="/vie">Retour à la liste</Link></Notice>;
  if (!data) return <p className="vie-muted">Chargement…</p>;
  const o = data.offer;
  const gens = data.generations;
  const gen = gens[genIdx] || gens[0];
  const av = AVAILABILITY[o.availability] || AVAILABILITY.unverified;
  const left = daysUntil(o.dates?.deadline);
  const muted = isMuted(o);

  return (
    <article style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Link to="/vie" className="vie-small">← Toutes les offres</Link>
      <header className="vie-panel vie-hero">
        <div style={{ minWidth: 0 }}>
          <div className="vie-kicker">{COUNTRY[o.country] || o.country} · {o.city || 'ville non précisée'}</div>
          <h2 className="vie-title" style={{ fontSize: 22, margin: '4px 0 6px', lineHeight: 1.25 }}>{o.title}</h2>
          <p style={{ margin: '0 0 10px' }}>
            <strong>{o.company?.name}</strong>{o.company?.url ? <> · <ExtLink href={o.company.url}>site</ExtLink></> : null}
            <span className="vie-small vie-muted"> · {o.contract?.vie_verified ? 'V.I.E. confirmé par l\'annonce' : 'statut V.I.E. à vérifier'}</span>
          </p>
          <div className="vie-row">
            <Badge color={muted ? MUTED : av.color}>{av.label}</Badge>
            {o.score?.blocking?.length > 0 && <Badge color={muted ? MUTED : WARN}>Point bloquant</Badge>}
          </div>
        </div>
        <a href="#score" style={{ textDecoration: 'none', textAlign: 'center' }} title="Voir le détail du score">
          <ScoreRing score={o.score} size="lg" muted={muted} />
          <div className="vie-small" style={{ marginTop: 4, color: muted ? MUTED : toneOf(scoreRef(o.score)).color, fontWeight: 600 }}>{toneOf(scoreRef(o.score)).label}</div>
        </a>
        <dl className="vie-facts vie-full">
          <Fact label="Échéance" color={!muted && left !== null && left >= 0 && left <= 7 ? WARN : undefined}>
            {o.dates?.deadline ? <>{fmtDate(o.dates.deadline)}{left !== null && left >= 0 ? <span className="vie-muted" style={{ fontWeight: 500 }}> · J-{left}</span> : null}</> : NS}
          </Fact>
          <Fact label="Début">{fmtDate(o.dates?.start)}</Fact>
          <Fact label="Durée">{o.duration?.months ? `${o.duration.months} mois` : NS}</Fact>
          <Fact label="Indemnité">{show(o.conditions?.allowance)}</Fact>
          <Fact label="Télétravail">{show(o.contract?.remote)}</Fact>
        </dl>
        {(o.links?.apply || o.links?.offer) && (
          <div className="vie-row vie-full">
            {o.links?.apply && <ExtLink href={o.links.apply} className="vie-btn vie-btn-primary">Page de candidature</ExtLink>}
            {o.links?.offer && <ExtLink href={o.links.offer} className="vie-btn vie-btn-ghost">Voir l&apos;annonce</ExtLink>}
          </div>
        )}
      </header>

      <Panel title="Ma candidature" id="cand"><Tracking offer={o} onChange={load} /></Panel>

      <div id="score" style={{ scrollMarginTop: 12 }}>
        <Panel title="Compatibilité" id="compat"><Score s={o.score_detail} muted={muted} /></Panel>
      </div>

      <Panel title="Documents" id="docs" actions={gens.length > 1 && (
        <label className="vie-small">
          <span className="vie-sr">Version</span>
          <select className="vie-select" value={genIdx} onChange={(e) => setGenIdx(Number(e.target.value))}>
            {gens.map((g, i) => <option key={g.id} value={i}>Version {g.version}{g.source === 'owner' ? ' · modifiée' : ''}{g.review?.state === 'requested' ? ' · à vérifier' : ''}{o.tracking?.applied_generation_id === g.id ? ' (envoyée)' : ''}</option>)}
          </select>
        </label>
      )}>
        <p className="vie-small" style={{ marginTop: 0, color: o.documents.state === 'ready' ? OK : MUTED }}>{o.documents.label}</p>
        {saved && <div style={{ marginBottom: 10 }}><Notice tone="ok" role="status">{saved}</Notice></div>}
        {gen ? (
          <>
            <div className="vie-row" style={{ marginBottom: 10 }}>
              <Btn variant={editing ? 'ghost' : 'primary'} onClick={() => setEditing((v) => !v)} aria-expanded={editing}>{editing ? 'Fermer l\'éditeur' : 'Voir et modifier'}</Btn>
              <span className="vie-small vie-muted">
                {gen.source === 'owner' ? `Version ${gen.version} modifiée à la main` : `Version ${gen.version} préparée par la veille`} · profil v{gen.profile_version} · {fmtTs(gen.created_at)}
              </span>
            </div>
            {editing && (
              <div className="vie-panel" style={{ marginBottom: 12, padding: 12, background: 'rgba(0,0,0,0.18)' }}>
                <CvEditor
                  key={gen.id} offerId={o.id} generation={gen} onClose={() => setEditing(false)}
                  onSaved={async (r) => { setEditing(false); setSaved(`Version ${r.version} enregistrée, à vérifier : la veille la relira à son prochain passage.`); setGenIdx(0); await load(); }}
                />
              </div>
            )}
            <ReviewPanel generation={gen} onChange={load} />
            <h3 className="vie-h3">Télécharger</h3>
            <Downloads offerId={o.id} generation={gen} appliedId={o.tracking?.applied_generation_id} />
            <h3 className="vie-h3">Fichiers</h3>
            <FileMatrix generation={gen} />
            <FitSummary fit={gen.fit} />
            {gen.warnings?.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <p className="vie-small" style={{ margin: '0 0 4px', color: WARN }}>À relire :</p>
                <Messages warnings={gen.warnings} />
              </div>
            )}
          </>
        ) : (
          <p className="vie-muted">
            {!['new', 'shortlisted'].includes(o.tracking?.state) ? 'Aucun document préparé pour cette offre.'
              : o.retained || o.tracking?.state === 'shortlisted'
                ? 'Aucun document pour l\'instant : la veille les préparera.'
                : 'Pas de documents : la veille n\'en prépare que pour les offres retenues ou marquées « Intéressante ».'}
          </p>
        )}
      </Panel>


      <div className="vie-grid2">
        <Panel title="Mission" id="mission">
          <p style={{ marginTop: 0, whiteSpace: 'pre-line', fontSize: 14.5, lineHeight: 1.55 }}>{show(o.mission?.summary || o.summary_fr)}<Prov offer={o} k="mission" /></p>
          {o.mission?.tasks?.length > 0 && (
            <>
              <h3 className="vie-h3">Ce que je ferais</h3>
              <ul style={{ paddingLeft: 18, margin: 0, fontSize: 14, lineHeight: 1.55 }}>{o.mission.tasks.map((t) => <li key={t}>{t}</li>)}</ul>
            </>
          )}
          {o.mission?.skills?.length > 0 && (
            <>
              <h3 className="vie-h3">Compétences demandées</h3>
              <div className="vie-row" style={{ gap: 6 }}>{o.mission.skills.map((k) => <span key={k} className="vie-chip">{k}</span>)}</div>
            </>
          )}
        </Panel>
        <Panel title="Poste" id="poste">
          <dl className="vie-dl">
            <dt>Type</dt><dd>{show(o.contract?.job_type)}<Prov offer={o} k="contract" /></dd>
            <dt>Domaine</dt><dd>{show(o.contract?.domain)}</dd>
            <dt>Télétravail</dt><dd>{show(o.contract?.remote)}</dd>
            <dt>Publication</dt><dd>{fmtDate(o.dates?.published)}<Prov offer={o} k="dates.published" /></dd>
            <dt>Date limite</dt><dd>{fmtDate(o.dates?.deadline)}<Prov offer={o} k="dates.deadline" /></dd>
            <dt>Début</dt><dd>{fmtDate(o.dates?.start)}<Prov offer={o} k="dates.start" /></dd>
            <dt>Durée</dt><dd>{o.duration?.months ? `${o.duration.months} mois` : NS}<Prov offer={o} k="duration" /></dd>
          </dl>
        </Panel>
        <Panel title="Langues" id="langues"><Languages o={o} muted={muted} /></Panel>
        <Panel title="Profil recherché" id="profil">
          <dl className="vie-dl">
            <dt>Expérience</dt><dd>{show(o.experience?.level)}<Prov offer={o} k="experience" /></dd>
            <dt>Prérequis</dt><dd>{show(o.experience?.prerequisites?.join(' ; '))}</dd>
            <dt>Formation</dt><dd>{show(o.education?.level)}<Prov offer={o} k="education" /></dd>
          </dl>
        </Panel>
        <Panel title="Conditions" id="conditions">
          <dl className="vie-dl">
            <dt>Indemnité</dt><dd>{show(o.conditions?.allowance)}<Prov offer={o} k="conditions" /></dd>
            <dt>Avantages</dt><dd>{show(o.conditions?.benefits?.join(' ; '))}</dd>
            <dt>Réserves</dt><dd>{show(o.conditions?.reserves)}</dd>
          </dl>
        </Panel>
        <Panel title="Vérification" id="verif">
          <dl className="vie-dl">
            <dt>Source</dt><dd>{show(o.source?.name)}</dd>
            <dt>Référence</dt><dd>{show(o.reference)}{o.reposted_as ? <span className="vie-muted vie-small"> (republiée : {o.reposted_as})</span> : null}</dd>
            <dt>Annonce</dt><dd><ExtLink href={o.links?.offer}>Voir l&apos;annonce</ExtLink></dd>
            <dt>État</dt><dd style={{ color: av.color }}>{av.label}{o.availability_source !== o.availability ? ' (échéance passée)' : ''}</dd>
            <dt>Vérifiée le</dt><dd>{o.last_checked_at ? fmtTs(o.last_checked_at) : NS}</dd>
            {o.last_check_failed_at && <><dt>Dernier échec</dt><dd style={{ color: WARN }}>{fmtTs(o.last_check_failed_at)} — la source n&apos;a pas pu être relue</dd></>}
            <dt>Importée le</dt><dd>{fmtTs(o.created_at)}</dd>
          </dl>
        </Panel>
      </div>
    </article>
  );
}
