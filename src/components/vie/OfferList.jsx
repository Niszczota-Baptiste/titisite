import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import {
  AVAILABILITY, Badge, COUNTRY, MUTED, Notice, OK, STATE, WARN, daysUntil, errText, fmtDate, fmtTs,
} from './ui';

// Liste des offres : en-tête de la dernière veille, compteur « à envoyer »,
// filtres, cartes. L'ordre : échéance la plus proche d'abord (serveur).

const FILTERS = [
  ['a-traiter', 'À traiter'],
  ['prets', 'Dossiers prêts'],
  ['interessantes', 'Intéressantes'],
  ['envoyees', 'Envoyées'],
  ['archivees', 'Archivées'],
];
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

function OfferCard({ o }) {
  const av = AVAILABILITY[o.availability] || AVAILABILITY.unverified;
  const st = STATE[o.tracking?.state] || STATE.new;
  const left = daysUntil(o.dates?.deadline);
  const urgent = left !== null && left >= 0 && left <= 7;
  return (
    <article className="vie-panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="vie-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <h2 className="vie-h2" style={{ margin: 0, fontSize: 16 }}>
          <Link to={`/vie/${o.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{o.title}</Link>
        </h2>
        {o.tracking?.favorite && <span aria-label="Favori" title="Favori" style={{ color: WARN }}>★</span>}
      </div>
      <div className="vie-small">{o.company?.name} · {o.city || 'Ville non précisée'}, {COUNTRY[o.country] || o.country}</div>
      <div className="vie-row">
        <Badge color={st.color}>{st.label}</Badge>
        <Badge color={av.color}>{av.label}</Badge>
        <Badge color={o.score?.blocking?.length ? WARN : MUTED} title="Compatibilité avec le profil validé">
          {o.score?.label || '—'}{o.score?.blocking?.length ? ' · bloquant' : ''}
        </Badge>
      </div>
      <div className="vie-small vie-muted">
        Échéance : <span style={{ color: urgent ? WARN : undefined }}>{o.dates?.deadline ? `${fmtDate(o.dates.deadline)}${left !== null && left >= 0 ? ` (J-${left})` : ''}` : 'Non précisée'}</span>
        {o.reference ? ` · Réf. ${o.reference}` : ''}
      </div>
      <div className="vie-small" style={{ color: o.documents?.state === 'ready' ? OK : MUTED }}>{o.documents?.label}</div>
      <div><Link to={`/vie/${o.id}`} className="vie-small">Ouvrir le dossier →</Link></div>
    </article>
  );
}

export function OfferList() {
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.some(([k]) => k === params.get('filtre')) ? params.get('filtre') : 'a-traiter';
  const country = ['JP', 'KR'].includes(params.get('pays')) ? params.get('pays') : '';
  const [q, setQ] = useState(params.get('q') || '');
  const [ov, setOv] = useState(null);
  const [offers, setOffers] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const [o, l] = await Promise.all([api.vie.overview(), api.vie.offers({ filtre: filter, pays: country, q: params.get('q') || '' })]);
      setOv(o);
      setOffers(l.offers);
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
            {k === 'envoyees' && c ? ` (${c.applied})` : ''}
          </button>
        ))}
      </div>
      <div className="vie-row">
        <label className="vie-field" style={{ flex: '1 1 200px' }}>
          <span>Recherche</span>
          <input className="vie-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Poste, entreprise, ville, référence" />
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
        {(offers || []).map((o) => <OfferCard key={o.id} o={o} />)}
      </div>
    </div>
  );
}
