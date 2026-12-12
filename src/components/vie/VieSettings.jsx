import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import {
  BAD, Badge, Btn, MUTED, Notice, OK, Panel, WARN, errText, fmtTs,
} from './ui';
import { ProfileForm } from './ProfileForm';

// Réglages : notifications et rappel, appareils, profil de référence, modèles
// d'origine, préférences, accès de service, formats, diagnostics.

function useLoad(fn) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    try { setData(await fn()); setError(null); } catch (e) { setError(errText(e)); }
  }, [fn]);
  useEffect(() => { load(); }, [load]);
  return [data, load, error];
}

function Check({ label, checked, onChange, hint }) {
  return (
    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', padding: '4px 0' }}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18 }} />
      <span>{label}{hint && <span className="vie-small vie-muted" style={{ display: 'block' }}>{hint}</span>}</span>
    </label>
  );
}

const EVENT_STATUS = { pending: 'en attente', sent: 'publiée', merged: 'regroupée', cancelled: 'annulée (plus pertinente)', suppressed: 'désactivée', expired: 'expirée' };
const DELIVERY = { sent: 'remise au service push', no_target: 'relevé périodique', retry: 'nouvel essai prévu', failed: 'échec', invalid_target: 'jeton push invalide', polled: 'relevée', queued: 'en file', cancelled: 'annulée', expired: 'expirée' };
const RUN_STATUS = { running: 'en cours', completed: 'terminée', partial: 'partielle', failed: 'en échec' };
const RENDER = { pending: 'à rendre', ready: 'prêts', failed: 'en échec' };

const TZ = ['Europe/Paris', 'Asia/Tokyo', 'Asia/Seoul', 'Europe/London', 'America/New_York', 'UTC'];

function NotificationSettings() {
  const fn = useCallback(() => api.vie.settings(), []);
  const [data, load, error] = useLoad(fn);
  const [msg, setMsg] = useState(null);
  const s = data?.settings;
  const save = async (patch) => {
    try { await api.vie.saveSettings(patch); setMsg({ tone: 'ok', text: 'Enregistré.' }); await load(); } catch (e) { setMsg({ tone: 'bad', text: errText(e) }); }
  };
  if (!s) return <Panel title="Notifications et rappel" id="notif">{error ? <Notice tone="bad">{error}</Notice> : '…'}</Panel>;
  const r = data.reminder;
  return (
    <Panel title="Notifications et rappel" id="notif">
      <Check label="Me prévenir dès qu'une offre est retenue" checked={s.notify_new} onChange={(v) => save({ notify_new: v })} hint="Une seule alerte par offre ; les arrivées d'une même veille sont regroupées." />
      <Check label="Rappel du soir des candidatures à envoyer" checked={s.reminder_enabled} onChange={(v) => save({ reminder_enabled: v })} hint="Un seul message par jour, recompté juste avant l'envoi, envoyé dans les 2 h suivant l'heure choisie." />
      <div className="vie-row" style={{ margin: '8px 0' }}>
        <label className="vie-field">
          <span>Heure</span>
          <input className="vie-input" type="time" value={s.reminder_time} onChange={(e) => e.target.value && save({ reminder_time: e.target.value })} />
        </label>
        <label className="vie-field">
          <span>Fuseau</span>
          <select className="vie-select" value={s.reminder_tz} onChange={(e) => save({ reminder_tz: e.target.value })}>
            {[...new Set([s.reminder_tz, ...TZ])].map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </label>
      </div>
      <p className="vie-small vie-muted" style={{ margin: '0 0 8px' }}>
        {r?.next_at ? `Prochain rappel possible : ${fmtTs(r.next_at)}.` : 'Rappel désactivé.'}
        {r?.today ? ` Aujourd'hui : ${({ sent: 'envoyé', queued: 'en file', none: 'rien à rappeler', cancelled: 'annulé (plus rien à envoyer)', missed: 'manqué (serveur arrêté pendant la fenêtre d\'envoi)', expired: 'expiré' })[r.today.status] || r.today.status}.` : ''}
      </p>
      <Check label="Détail de l'offre dans la notification" checked={s.lockscreen_detail} onChange={(v) => save({ lockscreen_detail: v })} hint="Désactivé : texte générique. Sur l'écran verrouillé, le téléphone n'affiche jamais que « Mes V.I.E. »." />
      <Check label="Mode migration (import silencieux)" checked={s.import_mode === 'migration'} onChange={(v) => save({ import_mode: v ? 'migration' : 'normal' })} hint="Pour reprendre d'anciennes offres sans déclencher d'alertes. À désactiver ensuite." />
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
    </Panel>
  );
}

function Devices({ access, reload }) {
  const [code, setCode] = useState(null);
  const [msg, setMsg] = useState(null);
  const devices = (access?.devices || []).filter((d) => !d.revoked_at);
  const run = async (fn, ok) => {
    try { const r = await fn(); if (ok) setMsg({ tone: 'ok', text: ok }); await reload(); return r; } catch (e) { setMsg({ tone: 'bad', text: errText(e) }); return null; }
  };
  return (
    <Panel title="Téléphone (Mon Focus)" id="devices">
      <p className="vie-small" style={{ marginTop: 0 }}>
        Service de notification du serveur : <strong>{access?.push?.provider === 'none' ? 'aucun (relevé périodique seulement)' : access?.push?.provider}</strong>.
        {' '}Sans service push, le téléphone relève les nouveautés à intervalles réguliers : les alertes peuvent arriver avec du retard.
      </p>
      <div className="vie-row">
        <Btn variant="primary" onClick={async () => { const r = await run(() => api.vie.pairingCode()); if (r) setCode(r); }}>Associer un téléphone</Btn>
      </div>
      {code && (
        <div style={{ marginTop: 10 }}>
          <p className="vie-small" style={{ margin: '0 0 6px' }}>Dans Mon Focus → Mes V.I.E. → Associer, saisis ce code (valable 10 minutes, une seule fois) :</p>
          <div className="vie-code" style={{ fontSize: 22, letterSpacing: 3, textAlign: 'center' }} aria-live="polite">{code.code}</div>
          <p className="vie-small vie-muted">Expire à {fmtTs(code.expires_at)}.</p>
        </div>
      )}
      {devices.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {devices.map((d) => (
            <li key={d.id} className="vie-row" style={{ justifyContent: 'space-between', borderTop: '1px solid rgba(80,50,130,0.2)', paddingTop: 8 }}>
              <span>
                <strong>{d.name || 'Téléphone'}</strong> <span className="vie-small vie-muted">v{d.app_version || '?'} · vu {fmtTs(d.last_seen_at)}</span>
                <br />
                <Badge color={d.push_state === 'active' ? OK : (d.push_state === 'invalid' ? BAD : MUTED)}>{({ active: 'Push actif', none: 'Relevé périodique', invalid: 'Jeton push invalide', replaced: 'Remplacé' })[d.push_state] || d.push_state}</Badge>
              </span>
              <span className="vie-row">
                <Btn onClick={() => run(() => api.vie.testDevice(d.id), 'Notification de test envoyée. Elle peut mettre un moment à arriver.')}>Tester</Btn>
                <Btn variant="danger" onClick={() => window.confirm('Dissocier ce téléphone ? Il perdra tout accès.') && run(() => api.vie.revokeDevice(d.id), 'Téléphone dissocié.')}>Dissocier</Btn>
              </span>
            </li>
          ))}
        </ul>
      )}
      {msg && <div style={{ marginTop: 10 }}><Notice tone={msg.tone} role="status">{msg.text}</Notice></div>}
    </Panel>
  );
}

function Credentials({ access, reload }) {
  const [token, setToken] = useState(null);
  const [msg, setMsg] = useState(null);
  const creds = (access?.credentials || []).filter((c) => !c.revoked_at);
  const create = async (kind) => {
    const name = kind === 'runner' ? 'Veille Claude' : 'Mac — Pages';
    try { setToken(await api.vie.createCredential(kind, name)); await reload(); } catch (e) { setMsg(errText(e)); }
  };
  return (
    <Panel title="Accès de service" id="acces">
      <p className="vie-small" style={{ marginTop: 0 }}>
        La veille Claude et le convertisseur Pages utilisent chacun un jeton dédié, limité à ce module et révocable.
        Ils ne peuvent ni marquer une candidature envoyée, ni lire mes coordonnées.
      </p>
      <div className="vie-row">
        <Btn onClick={() => create('runner')}>Nouveau jeton « veille »</Btn>
        <Btn onClick={() => create('converter')}>Nouveau jeton « convertisseur Pages »</Btn>
      </div>
      {token && (
        <div style={{ marginTop: 10 }}>
          <Notice tone="warn">Copie ce jeton maintenant : il ne sera plus jamais affiché. Range-le dans la configuration de l&apos;outil, jamais dans un dépôt.</Notice>
          <div className="vie-code" style={{ marginTop: 6 }}>{token.token}</div>
          <Btn onClick={() => setToken(null)}>C&apos;est copié</Btn>
        </div>
      )}
      <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }}>
        {creds.map((c) => (
          <li key={c.id} className="vie-row" style={{ justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid rgba(80,50,130,0.2)' }}>
            <span>{c.name || c.kind} <span className="vie-small vie-muted">({c.kind === 'runner' ? 'veille' : 'Pages'}) · utilisé {c.last_used_at ? fmtTs(c.last_used_at) : 'jamais'}</span></span>
            <Btn variant="danger" onClick={async () => { if (window.confirm('Révoquer ce jeton ? L\'outil perdra l\'accès immédiatement.')) { await api.vie.revokeCredential(c.id); await reload(); } }}>Révoquer</Btn>
          </li>
        ))}
      </ul>
      {msg && <Notice tone="bad">{msg}</Notice>}
    </Panel>
  );
}

// Une langue saisie en texte libre (« courant (TOEIC 940) ») arrive avec ce
// que le serveur en a compris : le formulaire part de là, en clair.
function forForm(src) {
  if (!src?.data) return null;
  const facts = src.language_facts || [];
  return {
    ...src.data,
    languages: (src.data.languages || []).map((l, i) => ({
      ...l,
      cefr: l.cefr || facts[i]?.cefr || undefined,
      exam: l.exam || facts[i]?.exam || undefined,
      show_cefr: typeof l.show_cefr === 'boolean' ? l.show_cefr : Boolean(facts[i]?.show_cefr),
    })),
  };
}

function ProfileSection() {
  const fn = useCallback(() => api.vie.profile(), []);
  const [data, load, error] = useLoad(fn);
  const [form, setForm] = useState(null);
  const [json, setJson] = useState('');
  const [divs, setDivs] = useState([]);
  const [msg, setMsg] = useState(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const src = data?.draft || data?.validated;
    if (src) { const f = forForm(src); setForm(f); setJson(JSON.stringify(f, null, 2)); setDivs(data?.draft?.divergences || []); setDirty(false); }
  }, [data]);
  const v = data?.validated;
  const d = data?.draft;
  const change = (next) => { setForm(next); setJson(JSON.stringify(next, null, 2)); setDirty(true); };
  const applyJson = () => {
    try { const parsed = JSON.parse(json); setForm(parsed); setDirty(true); setMsg({ tone: 'ok', text: 'JSON appliqué au formulaire (pas encore enregistré).' }); } catch { setMsg({ tone: 'bad', text: 'JSON invalide.' }); }
  };
  const saveDraft = async () => {
    try {
      const r = await api.vie.saveDraft({ data: form, divergences: divs });
      setMsg({ tone: 'ok', text: `Brouillon v${r.draft_version} enregistré. Valide-le pour qu'il serve aux documents et au score.` });
      await load();
    } catch (e) {
      const field = e.body?.field ? ` (${e.body.field})` : '';
      setMsg({ tone: 'bad', text: `${errText(e)}${field}` });
    }
  };
  const validate = async () => {
    try { await api.vie.validateProfile(d.version); setMsg({ tone: 'ok', text: `Profil v${d.version} validé : les prochains documents l'utiliseront.` }); await load(); } catch (e) { setMsg({ tone: 'bad', text: errText(e) }); }
  };
  return (
    <Panel title="Profil de référence" id="profil">
      {error && <Notice tone="bad">{error}</Notice>}
      <p className="vie-small" style={{ marginTop: 0 }}>
        Seule source des faits (employeurs, intitulés, dates, diplômes, niveaux de langue). Aucune donnée de santé ou d&apos;un autre espace privé n&apos;y entre.
        {v ? ` Version validée : v${v.version} (${fmtTs(v.validated_at, { time: false })}).` : ' Aucune version validée.'}
        {d ? ` Brouillon en cours : v${d.version} (${d.source === 'runner' ? 'proposé par la veille' : 'modifié par moi'}).` : ''}
      </p>
      {divs.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
          <h3 className="vie-h3">Divergences entre mes anciens CV</h3>
          {divs.map((x, i) => (
            <div key={x.field} className="vie-panel" style={{ padding: 10 }}>
              <div className="vie-small"><strong>{x.field}</strong> : {(x.values || []).map((y) => `${y.source} → ${y.value}`).join(' · ')}</div>
              <label className="vie-field" style={{ marginTop: 6 }}>
                <span>Résolution (valeur retenue et pourquoi)</span>
                <input className="vie-input" value={x.resolution || ''} onChange={(e) => { setDivs(divs.map((y, j) => (j === i ? { ...y, resolution: e.target.value } : y))); setDirty(true); }} />
              </label>
            </div>
          ))}
        </div>
      )}
      {form ? <ProfileForm value={form} onChange={change} /> : !error && <p className="vie-muted">Chargement…</p>}
      <details style={{ marginTop: 12 }}>
        <summary className="vie-small" style={{ cursor: 'pointer' }}>Avancé : le profil en JSON</summary>
        <p className="vie-small vie-muted">Le formulaire l&apos;écrit pour moi ; inutile d&apos;y toucher. Modifié ici, il faut l&apos;appliquer au formulaire.</p>
        <textarea className="vie-textarea" style={{ minHeight: 260, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12.5 }} value={json} onChange={(e) => setJson(e.target.value)} aria-label="Profil au format JSON" spellCheck={false} />
        <Btn onClick={applyJson}>Appliquer au formulaire</Btn>
      </details>
      <div className="vie-row vie-sticky" style={{ marginTop: 10, paddingBottom: 6 }}>
        <Btn variant={dirty ? 'primary' : 'ghost'} onClick={saveDraft} disabled={!form}>Enregistrer le brouillon</Btn>
        {d && <Btn variant={dirty ? 'ghost' : 'primary'} onClick={validate} disabled={dirty || divs.some((x) => !x.resolution)} title={dirty ? 'Enregistre d\'abord le brouillon' : undefined}>Valider la v{d.version}</Btn>}
        {dirty && <span className="vie-small" style={{ color: WARN }}>Modifications non enregistrées</span>}
      </div>
      {msg && <div style={{ marginTop: 10 }}><Notice tone={msg.tone} role="status">{msg.text}</Notice></div>}
    </Panel>
  );
}

const SLOTS = [['model_a', 'CV modèle A'], ['model_b', 'CV modèle B'], ['letter', 'Lettre de référence']];

function Templates() {
  const fn = useCallback(() => api.vie.templates(), []);
  const [data, load] = useLoad(fn);
  const [msg, setMsg] = useState(null);
  const upload = async (slot, file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try { await api.vie.uploadTemplate(slot, fd); setMsg({ tone: 'ok', text: 'Original enregistré (nouvelle version, l\'ancienne est gardée).' }); await load(); } catch (e) { setMsg({ tone: 'bad', text: errText(e) }); }
  };
  return (
    <Panel title="Modèles d'origine" id="modeles">
      <p className="vie-small" style={{ marginTop: 0 }}>Mes deux CV et ma lettre d&apos;origine, gardés tels quels (jamais modifiés). La veille les lit pour proposer le profil ; les documents adaptés sont rendus dans les gabarits A (une colonne) et B (deux colonnes).</p>
      {SLOTS.map(([slot, label]) => {
        const cur = data?.current?.[slot];
        return (
          <div key={slot} className="vie-row" style={{ justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid rgba(80,50,130,0.2)' }}>
            <span>
              <strong>{label}</strong><br />
              <span className="vie-small vie-muted">{cur ? `${cur.original_name} · v${cur.version} · ${fmtTs(cur.created_at, { time: false })}` : 'Aucun fichier'}</span>
            </span>
            <span className="vie-row">
              {cur && <a className="vie-small" href={api.vie.templateUrl(cur.id)}>Télécharger</a>}
              <label className="vie-btn vie-btn-ghost" style={{ display: 'inline-flex', alignItems: 'center' }}>
                Déposer
                <input type="file" accept=".docx,.pdf,.pages,.txt" className="vie-sr" onChange={(e) => upload(slot, e.target.files?.[0])} />
              </label>
            </span>
          </div>
        );
      })}
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
    </Panel>
  );
}

function Preferences() {
  const fn = useCallback(() => api.vie.settings(), []);
  const [data, load] = useLoad(fn);
  const [p, setP] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (data) setP(data.settings.preferences); }, [data]);
  if (!p) return null;
  const save = async () => {
    try {
      await api.vie.saveSettings({ preferences: { ...p, domains: typeof p.domains === 'string' ? p.domains.split(',').map((x) => x.trim()).filter(Boolean) : p.domains } });
      setMsg({ tone: 'ok', text: 'Préférences enregistrées.' }); await load();
    } catch (e) { setMsg({ tone: 'bad', text: errText(e) }); }
  };
  return (
    <Panel title="Préférences de recherche" id="prefs">
      <p className="vie-small" style={{ marginTop: 0 }}>Lues par la veille à chaque passage. Elle reste seule à chercher : le site ne fait aucune recherche.</p>
      <div className="vie-row">
        {['JP', 'KR'].map((c) => (
          <label key={c} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={p.countries.includes(c)} onChange={(e) => setP({ ...p, countries: e.target.checked ? [...new Set([...p.countries, c])] : p.countries.filter((x) => x !== c) })} />
            {c === 'JP' ? 'Japon' : 'Corée du Sud'}
          </label>
        ))}
      </div>
      <div className="vie-grid2" style={{ marginTop: 8 }}>
        <label className="vie-field"><span>Domaines (séparés par des virgules)</span><input className="vie-input" value={Array.isArray(p.domains) ? p.domains.join(', ') : p.domains} onChange={(e) => setP({ ...p, domains: e.target.value })} /></label>
        <label className="vie-field"><span>Disponibilité</span><input className="vie-input" value={p.availability} onChange={(e) => setP({ ...p, availability: e.target.value })} /></label>
        <label className="vie-field"><span>Score minimal (0–100)</span><input className="vie-input" type="number" min="0" max="100" value={p.min_score ?? ''} onChange={(e) => setP({ ...p, min_score: e.target.value === '' ? null : Number(e.target.value) })} /></label>
      </div>
      <label className="vie-field" style={{ marginTop: 8 }}><span>Éligibilité V.I.E. (vérifiée séparément)</span><textarea className="vie-textarea" value={p.eligibility_note} onChange={(e) => setP({ ...p, eligibility_note: e.target.value })} /></label>
      <div style={{ marginTop: 8 }}><Btn variant="primary" onClick={save}>Enregistrer</Btn></div>
      {msg && <div style={{ marginTop: 8 }}><Notice tone={msg.tone} role="status">{msg.text}</Notice></div>}
    </Panel>
  );
}

function Diagnostics() {
  const fn = useCallback(() => api.vie.diagnostics(), []);
  const [d, load, error] = useLoad(fn);
  if (error) return <Panel title="Formats et diagnostics" id="diag"><Notice tone="bad">{error}</Notice></Panel>;
  if (!d) return null;
  const pages = d.pages;
  return (
    <Panel title="Formats et diagnostics" id="diag" actions={<Btn onClick={load}>Actualiser</Btn>}>
      <h3 className="vie-h3" style={{ marginTop: 0 }}>Formats</h3>
      <ul className="vie-small" style={{ margin: 0, paddingLeft: 18 }}>
        <li><span style={{ color: OK }}>Word (.docx)</span> et <span style={{ color: OK }}>PDF</span> : rendus par le serveur, vérifiés à la relecture (texte sélectionnable, liens actifs). Le .docx s&apos;ouvre aussi dans Pages.</li>
        <li>
          Pages natif (.pages) : {pages.configured
            ? <span style={{ color: OK }}>convertisseur « {pages.name} » configuré, vu {pages.last_seen_at ? fmtTs(pages.last_seen_at) : 'jamais'}</span>
            : <span style={{ color: WARN }}>non configuré</span>}
          {' '}— produit uniquement par Pages sur mon Mac (voir docs/vie.md). En attente : {(pages.counts.waiting_converter || 0) + (pages.counts.converting || 0)}, prêts : {pages.counts.ready || 0}, échecs : {pages.counts.failed || 0}.
        </li>
      </ul>
      <h3 className="vie-h3">Rendu</h3>
      <p className="vie-small" style={{ margin: 0 }}>Word/PDF : {Object.entries(d.render_queue).map(([k, n]) => `${n} ${RENDER[k] || k}`).join(' · ') || 'aucun document'}</p>
      {d.render_failures.length > 0 && <p className="vie-small" style={{ color: BAD }}>Derniers échecs : {d.render_failures.map((f) => `${f.kind} ${f.variant} ${f.lang} ${f.format}`).join(' ; ')}</p>}
      <h3 className="vie-h3">Veille</h3>
      <ul className="vie-small" style={{ margin: 0, paddingLeft: 18 }}>
        {d.runs.length ? d.runs.map((r) => <li key={r.id}>{fmtTs(r.started_at)} — {RUN_STATUS[r.status] || r.status}{r.coverage?.retained !== undefined ? `, ${r.coverage.retained} retenue(s)` : ''}{r.message ? ` — ${r.message}` : ''}</li>) : <li>Aucun passage reçu.</li>}
      </ul>
      <h3 className="vie-h3">Notifications (14 derniers jours)</h3>
      <p className="vie-small" style={{ margin: 0 }}>
        Service : {d.notifications.provider}{d.notifications.provider_error ? ` (configuration illisible)` : ''} · livraisons : {d.notifications.deliveries.map((x) => `${x.n} ${DELIVERY[x.status] || x.status}`).join(' · ') || 'aucune'}
      </p>
      <div className="vie-scroll" style={{ marginTop: 6 }}>
        <table className="vie-table">
          <thead><tr><th scope="col">Événement</th><th scope="col">État</th><th scope="col">Téléphone</th></tr></thead>
          <tbody>
            {d.notifications.last.map((e, i) => (
              <tr key={i}>
                <td>{({ new_offer: 'Nouvelle offre', evening_reminder: 'Rappel du soir', documents_ready: 'Documents prêts', test: 'Test' })[e.type] || e.type}<br /><span className="vie-muted">{fmtTs(e.created_at)}</span></td>
                <td>{EVENT_STATUS[e.status] || e.status}</td>
                <td>{e.delivery ? (DELIVERY[e.delivery] || e.delivery) : '—'}{e.displayed_at ? ', affichée' : (e.received_at ? ', reçue' : '')}{e.error ? <span style={{ color: BAD }}> ({e.error})</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="vie-small vie-muted">« reçue » et « affichée » ne sont connues que si le téléphone les a signalées.</p>
    </Panel>
  );
}

export function VieSettings() {
  const fn = useCallback(() => api.vie.access(), []);
  const [access, reload] = useLoad(fn);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <NotificationSettings />
      <Devices access={access} reload={reload} />
      <ProfileSection />
      <Templates />
      <Preferences />
      <Credentials access={access} reload={reload} />
      <Diagnostics />
    </div>
  );
}
