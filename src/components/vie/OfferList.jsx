import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import {
  AVAILABILITY, Badge, Btn, COUNTRY, MUTED, Notice, OK, STATE, ScoreRing, WARN, daysUntil, errText, fmtDate, fmtTs, isMuted,
  reviewReason, scoreRef, toneOf,
} from './ui';
import { VieStats } from './VieStats';

// Liste des offres : en-tête de la dernière veille, compteur « à envoyer »,
// filtres, cartes. L'ordre : échéance la plus proche d'abord (serveur).
//
// « À traiter » montre aussi, en dessous et SANS couleur, les offres que la
// veille n'a pas retenues : je les vérifie, puis je les reprends
// (« Intéressante ») ou je les écarte (« Pas intéressante »).

const FILTERS = [
  ['a-traiter', 'À traiter'],
  ['prets', 'Dossiers prêts'],
  ['interessantes', 'Intéressantes'],
  ['candidatures', 'Candidatures'],
  ['refusees', 'Pas intéressantes'],
  ['toutes', 'Toutes'],
  ['stats', 'Statistiques'],
];
// Anciens noms, encore présents dans des liens déjà envoyés.
const ALIASES = { envoyees: 'candidatures', archivees: 'refusees' };
const RUN = { running: 'en cours', completed: 'terminée', partial: 'partielle', failed: 'en échec' };

function RunHeader({ ov }) {
  const run = ov?.last_run;
  if (!run) return <p className="vie-muted vie-small" style={{ margin: 0 }}>Aucune veille reçue pour l&apos;instant.</p>;
  const cov = run.coverage || {};
  const partial = run.status === 'partial' || run.status === 'failed' || (cov.failed || []).length > 0;
  return (
    <div className="vie-small" style={{ lineHeight: 1.6 }}>
      <span>Dernière veille : {fmtTs(run.finished_at || run.started_at)} — {RUN[run.status] || run.status}</span>
      {Number.isInteger(cov.retained) && <span className="vie-muted"> · {cov.retained} retenue{cov.retained > 1 ? 's' : ''}{Number.isInteger(cov.found) ? ` sur ${cov.found}` : ''}</span>}
      {partial && (
        <div style={{ color: WARN }}>
          Couverture partielle{(cov.failed || []).length ? ` : ${cov.failed.join(', ')} non consulté${cov.failed.length > 1 ? 's' : ''}` : ''}.
        </div>
      )}
    </div>
  );
}

function QuickActions({ o, onChange }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const st = o.tracking?.state;
  const act = async (body) => {
    setBusy(true); setErr(null);
    try {
      await api.vie.track(o.id, { ...body, expected_version: o.tracking.version });
      await onChange();
    } catch (e) { setErr(errText(e)); setBusy(false); }
  };
  if (st !== 'new' && st !== 'declined') return null;
  if (st === 'new' && o.retained) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="vie-row">
        {st === 'new' && <Btn disabled={busy} onClick={() => act({ action: 'favorite', value: true })}>☆ Intéressante</Btn>}
        {st === 'new' && <Btn disabled={busy} onClick={() => act({ action: 'decline' })}>Pas intéressante</Btn>}
        {st === 'declined' && <Btn disabled={busy} onClick={() => act({ action: 'restore' })}>Remettre à traiter</Btn>}
      </div>
      {err && <Notice tone="bad" role="alert">{err}</Notice>}
    </div>
  );
}

function OfferCard({ o, onChange }) {
  const muted = isMuted(o);
  const tone = (c) => (muted ? MUTED : c);
  const av = AVAILABILITY[o.availability] || AVAILABILITY.unverified;
  const st = STATE[o.tracking?.state] || STATE.new;
  const left = daysUntil(o.dates?.deadline);
  const urgent = !muted && left !== null && left >= 0 && left <= 7;
  const stateLabel = !o.retained && o.tracking?.state === 'new' ? 'Non retenue' : st.label;
  const fit = toneOf(scoreRef(o.score));
  const facts = [
    o.duration?.months ? `${o.duration.months} mois` : null,
    o.dates?.start ? `début ${fmtDate(o.dates.start)}` : null,
  ].filter(Boolean);
  return (
    <article className="vie-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10, ...(muted ? { opacity: 0.78, background: 'rgba(14,9,28,0.4)' } : {}) }}>
      <div className="vie-card-head">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="vie-kicker">{COUNTRY[o.country] || o.country} · {o.city || 'ville non précisée'}</div>
          <h2 className="vie-h2" style={{ margin: '3px 0 2px', fontSize: 16, lineHeight: 1.3 }}>
            <Link to={`/vie/${o.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{o.title}</Link>
            {o.tracking?.favorite && <span aria-label="Favori" title="Favori" style={{ color: tone(WARN), marginLeft: 6 }}>★</span>}
          </h2>
          <div className="vie-small" style={{ color: 'rgba(232,228,248,0.85)' }}>{o.company?.name}</div>
        </div>
        <Link to={`/vie/${o.id}#score`} style={{ textDecoration: 'none', textAlign: 'center' }} title={`Compatibilité : ${fit.label.toLowerCase()}`}>
          <ScoreRing score={o.score} size="sm" muted={muted} />
        </Link>
      </div>
      <div className="vie-row">
        <Badge color={tone(st.color)}>{stateLabel}</Badge>
        <Badge color={tone(av.color)}>{av.label}</Badge>
        {o.score?.blocking?.length > 0 && <Badge color={tone(WARN)}>Bloquant</Badge>}
      </div>
      {!o.retained && o.tracking?.state === 'new' && <div className="vie-small vie-muted">{reviewReason(o)}</div>}
      <div className="vie-small vie-muted">
        Échéance : <span style={{ color: urgent ? WARN : undefined, fontWeight: urgent ? 600 : undefined }}>{o.dates?.deadline ? `${fmtDate(o.dates.deadline)}${left !== null && left >= 0 ? ` (J-${left})` : ''}` : 'non précisée'}</span>
        {facts.length ? ` · ${facts.join(' · ')}` : ''}
      </div>
      {o.tracking?.applied_at && <div className="vie-small vie-muted">CV envoyé le {fmtTs(o.tracking.applied_at, { time: false })}</div>}
      {!muted && <div className="vie-small" style={{ color: o.documents?.state === 'ready' ? OK : MUTED }}>{o.documents?.label}</div>}
      <QuickActions o={o} onChange={onChange} />
      <div className="vie-small" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <Link to={`/vie/${o.id}`}>Ouvrir le dossier →</Link>
        {o.reference && <span className="vie-muted">Réf. {o.reference}</span>}
      </div>
    </article>
  );
}

export function OfferList() {
  const [params, setParams] = useSearchParams();
  const asked = ALIASES[params.get('filtre')] || params.get('filtre');
  const filter = FILTERS.some(([k]) => k === asked) ? asked : 'a-traiter';
  const country = ['JP', 'KR'].includes(params.get('pays')) ? params.get('pays') : '';
  const bestFirst = params.get('tri') === 'compatibilite';
  const [q, setQ] = useState(params.get('q') || '');
  const [ov, setOv] = useState(null);
  const [offers, setOffers] = useState(null);
  const [review, setReview] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const query = { pays: country, q: params.get('q') || '' };
      const [o, l, r] = await Promise.all([
        api.vie.overview(),
        filter === 'stats' ? null : api.vie.offers({ ...query, filtre: filter }),
        filter === 'a-traiter' ? api.vie.offers({ ...query, filtre: 'a-examiner' }) : null,
      ]);
      setOv(o);
      setOffers(l ? l.offers : null);
      setReview(r ? r.offers : null);
      setError(null);
    } catch (e) { setError(errText(e)); }
  }, [filter, country, params]);
  useEffect(() => { load(); }, [load]);

  const setParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    const t = setTimeout(() => { if ((params.get('q') || '') !== q) setParam('q', q.trim()); }, 300);
    return () => clearTimeout(t);
  }, [q]); // seule la saisie relance la recherche

  // Tri par compatibilité : le serveur rend l'ordre par échéance, on ne fait
  // que réordonner ce qui est affiché (une fourchette compte pour son milieu).
  const byFit = useCallback((list) => (bestFirst && list
    ? [...list].sort((a, b) => (scoreRef(b.score) ?? -1) - (scoreRef(a.score) ?? -1))
    : list), [bestFirst]);
  const shown = useMemo(() => byFit(offers), [byFit, offers]);
  const shownReview = useMemo(() => byFit(review), [byFit, review]);

  const c = ov?.counts;
  const headline = useMemo(() => {
    if (!c) return null;
    if (!c.to_apply) return 'Aucune candidature à envoyer.';
    return `${c.to_apply} candidature${c.to_apply > 1 ? 's' : ''} à envoyer`;
  }, [c]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="vie-panel" aria-live="polite">
        <div className="vie-row" style={{ justifyContent: 'space-between' }}>
          <strong style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: 18 }}>{headline || '…'}</strong>
          {c && c.to_apply > 0 && (
            <span className="vie-small vie-muted">
              {[`${c.ready} prête${c.ready > 1 ? 's' : ''}`, c.preparing ? `${c.preparing} en préparation` : null, c.without_documents ? `${c.without_documents} sans dossier` : null].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
        {c && c.to_review > 0 && (
          <div className="vie-small vie-muted" style={{ marginTop: 4 }}>
            {c.to_review} offre{c.to_review > 1 ? 's' : ''} non retenue{c.to_review > 1 ? 's' : ''} par la veille à vérifier
          </div>
        )}
        <div style={{ marginTop: 8 }}><RunHeader ov={ov} /></div>
        {ov && ov.profile?.validated_version === null && (
          <div style={{ marginTop: 10 }}><Notice tone="warn">Profil de référence non validé : le score et les documents l&apos;attendent. <Link to="/vie/reglages#profil">Le valider</Link></Notice></div>
        )}
      </section>

      <div className="vie-tabs" role="toolbar" aria-label="Filtrer les offres">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" className="vie-tab" aria-pressed={filter === k} onClick={() => setParam('filtre', k === 'a-traiter' ? '' : k)}>
            {label}
            {k === 'a-traiter' && c ? ` (${c.to_apply})` : ''}
            {k === 'candidatures' && c ? ` (${c.applied})` : ''}
          </button>
        ))}
      </div>
      {filter === 'stats' ? <VieStats /> : (
        <>
          <div className="vie-row">
            <label className="vie-field" style={{ flex: '1 1 200px' }}>
              <span>Recherche</span>
              <input className="vie-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Poste, entreprise, ville, référence" />
            </label>
            <label className="vie-field" style={{ flex: '0 1 160px' }}>
              <span>Trier par</span>
              <select className="vie-select" value={bestFirst ? 'compatibilite' : ''} onChange={(e) => setParam('tri', e.target.value)}>
                <option value="">Échéance</option>
                <option value="compatibilite">Compatibilité</option>
              </select>
            </label>
            <label className="vie-field" style={{ flex: '0 1 160px' }}>
              <span>Pays</span>
              <select className="vie-select" value={country} onChange={(e) => setParam('pays', e.target.value)}>
                <option value="">Japon et Corée</option>
                <option value="JP">Japon</option>
                <option value="KR">Corée du Sud</option>
              </select>
            </label>
          </div>

          {error && <Notice tone="bad" role="alert">{error}</Notice>}
          {offers && !offers.length && <p className="vie-muted" style={{ textAlign: 'center', padding: 24 }}>Aucune offre dans cette vue.</p>}
          <div className="vie-cards">
            {(shown || []).map((o) => <OfferCard key={o.id} o={o} onChange={load} />)}
          </div>
          {shownReview && shownReview.length > 0 && (
            <section aria-labelledby="vie-review-h" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
              <h2 id="vie-review-h" className="vie-h2" style={{ margin: 0, color: MUTED }}>À examiner — non retenues par la veille ({shownReview.length})</h2>
              <p className="vie-small vie-muted" style={{ margin: 0 }}>
                Toutes les autres offres trouvées au Japon et en Corée. « Intéressante » la fait passer dans À traiter (la veille préparera son dossier) ; « Pas intéressante » l&apos;écarte.
              </p>
              <div className="vie-cards">
                {shownReview.map((o) => <OfferCard key={o.id} o={o} onChange={load} />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
