import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { LANGUAGE_NAMES, LEVEL_OPTIONS, printedLine } from './levels';
import { errText } from './ui';

// Formulaire du profil de référence : il ÉCRIT le JSON du profil, que je n'ai
// plus à toucher. Niveaux de langue par liste fermée (le CV les imprime
// traduits), libellés FR/EN pour ce qui doit sortir en anglais, une ligne par
// fait. Le JSON reste accessible en « avancé », synchronisé.

const ID_RE = /^[a-z0-9-]{1,32}$/i;
const nextId = (list, prefix) => {
  const used = new Set(list.map((x) => x.id));
  let i = list.length + 1;
  while (used.has(`${prefix}-${i}`)) i += 1;
  return `${prefix}-${i}`;
};
const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const csv = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
const YM = /^\d{4}$|^\d{4}-\d{2}$/;

// Photo du CV : envoyée au serveur (recadrée en portrait 3:4, stockage privé) ;
// le profil n'en garde que l'identifiant. Jamais envoyée à la veille.
function PhotoField({ id, onChange }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const pick = async (file) => {
    if (!file) return;
    setBusy(true); setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await api.vie.uploadPhoto(fd);
      onChange({ photo_id: r.photo_id });
    } catch (e) { setMsg(errText(e)); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  return (
    <div className="vie-row" style={{ alignItems: 'flex-start', gap: 12 }}>
      <div style={{ width: 72, height: 96, borderRadius: 4, overflow: 'hidden', background: 'rgba(255,255,255,0.06)', flex: '0 0 auto', display: 'grid', placeItems: 'center' }}>
        {id.photo_id ? <img src={api.vie.photoUrl(id.photo_id)} alt="Photo du CV" width={72} height={96} style={{ objectFit: 'cover', display: 'block' }} /> : <span className="vie-small vie-muted">Aucune</span>}
      </div>
      <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <div className="vie-row">
          <button type="button" className="vie-mini" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Envoi…' : id.photo_id ? 'Changer la photo' : 'Ajouter une photo'}</button>
          {id.photo_id && <button type="button" className="vie-mini" onClick={() => onChange({ photo_id: null })}>Retirer</button>}
        </div>
        {id.photo_id && (
          <label className="vie-small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={id.show_photo !== false} onChange={(e) => onChange({ show_photo: e.target.checked })} /> Imprimer la photo sur les CV
          </label>
        )}
        <span className="vie-small vie-muted">JPEG, PNG ou WebP, 8 Mo au plus. Recadrée en portrait, gardée en privé.</span>
        {msg && <span className="vie-small" role="alert">{msg}</span>}
      </div>
    </div>
  );
}

function Field({ label, children, hint, wide }) {
  return (
    <label className="vie-field" style={wide ? { gridColumn: '1 / -1' } : undefined}>
      <span>{label}</span>
      {children}
      {hint && <span className="vie-small vie-muted" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>{hint}</span>}
    </label>
  );
}

function Text({ value, onChange, ...rest }) {
  return <input className="vie-input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

// Liste éditable de lignes (faits) : la saisie reste libre, on découpe à la
// sortie du champ.
function Lines({ value, onChange, rows = 3 }) {
  const [txt, setTxt] = useState((value || []).join('\n'));
  useEffect(() => { setTxt((value || []).join('\n')); }, [value]);
  return <textarea className="vie-textarea" rows={rows} style={{ minHeight: rows * 22 }} value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={() => onChange(lines(txt))} />;
}

function Csv({ value, onChange, placeholder }) {
  const [txt, setTxt] = useState((value || []).join(', '));
  useEffect(() => { setTxt((value || []).join(', ')); }, [value]);
  return <input className="vie-input" value={txt} placeholder={placeholder} onChange={(e) => setTxt(e.target.value)} onBlur={() => onChange(csv(txt))} />;
}

function Section({ title, children, onAdd, addLabel, hint }) {
  return (
    <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gap: 8, minWidth: 0 }}>
      <legend className="vie-h3" style={{ margin: '6px 0 4px' }}>{title}</legend>
      {hint && <p className="vie-small vie-muted" style={{ margin: 0 }}>{hint}</p>}
      {children}
      {onAdd && <div><button type="button" className="vie-mini" onClick={onAdd}>+ {addLabel}</button></div>}
    </fieldset>
  );
}

function Remove({ onClick, label }) {
  return <button type="button" className="vie-mini" aria-label={label} onClick={onClick}>Retirer</button>;
}

// Langue : préremplie depuis ce que le serveur a compris d'une saisie en texte
// libre (`facts`), puis écrite en clair.
function LanguageRow({ l, fact, onChange, onRemove }) {
  const known = Object.keys(LANGUAGE_NAMES);
  const cefr = l.cefr || fact?.cefr || '';
  const exam = l.exam ?? fact?.exam ?? '';
  const show = typeof l.show_cefr === 'boolean' ? l.show_cefr : (l.cefr ? true : Boolean(fact?.show_cefr));
  const set = (patch) => {
    const next = { ...l, cefr: cefr || undefined, exam: exam || undefined, show_cefr: show, ...patch };
    // Le texte hérité suit le niveau choisi (le score le lit aussi).
    if (patch.cefr !== undefined) next.level = patch.cefr === 'native' ? 'natif' : patch.cefr || l.level;
    onChange(next);
  };
  const entry = { ...l, cefr, exam, show_cefr: show };
  return (
    <div className="vie-card">
      <div className="vie-grid2">
        <Field label="Langue">
          <select className="vie-select" value={known.includes(l.code) ? l.code : 'other'} onChange={(e) => {
            const code = e.target.value === 'other' ? '' : e.target.value;
            const n = LANGUAGE_NAMES[code];
            set({ code, label_fr: n?.fr || l.label_fr, label_en: n?.en || l.label_en });
          }}>
            {known.map((c) => <option key={c} value={c}>{LANGUAGE_NAMES[c].fr}</option>)}
            <option value="other">Autre…</option>
          </select>
        </Field>
        <Field label="Niveau">
          <select className="vie-select" value={cefr} onChange={(e) => set({ cefr: e.target.value || undefined })}>
            <option value="">— à choisir —</option>
            {LEVEL_OPTIONS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </Field>
        {!known.includes(l.code) && (
          <>
            <Field label="Code (ex. vi)"><Text value={l.code} onChange={(v) => set({ code: v.toLowerCase() })} /></Field>
            <Field label="Nom FR / EN">
              <div className="vie-pair">
                <Text value={l.label_fr} onChange={(v) => set({ label_fr: v })} placeholder="Vietnamien" />
                <Text value={l.label_en} onChange={(v) => set({ label_en: v })} placeholder="Vietnamese" />
              </div>
            </Field>
          </>
        )}
        <Field label="Certification (facultatif)" hint="Imprimée telle quelle : « TOEIC 940 », « JLPT N4 »."><Text value={exam} onChange={(v) => set({ exam: v })} placeholder="aucune" /></Field>
        <Field label="Note privée" hint="Pour moi seulement : jamais imprimée ni envoyée dans un CV."><Text value={l.evidence} onChange={(v) => set({ evidence: v })} /></Field>
      </div>
      {cefr && cefr !== 'native' && (
        <label className="vie-small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={show} onChange={(e) => set({ show_cefr: e.target.checked })} /> Afficher le code CECRL ({cefr}) sur le CV
        </label>
      )}
      <div className="vie-row" style={{ justifyContent: 'space-between' }}>
        <span className="vie-small vie-muted">CV : « {printedLine(entry, 'fr')} » · « {printedLine(entry, 'en')} »</span>
        <Remove onClick={onRemove} label="Retirer cette langue" />
      </div>
    </div>
  );
}

function Period({ value, onChange }) {
  const current = value.end === null || value.end === undefined || value.end === '';
  const bad = (v) => v && !YM.test(v);
  return (
    <div className="vie-grid2">
      <Field label="Début (AAAA-MM ou AAAA)"><Text value={value.start} onChange={(v) => onChange({ start: v || null })} inputMode="numeric" placeholder="2023-09" aria-invalid={bad(value.start) || undefined} /></Field>
      <Field label="Fin">
        <div className="vie-pair">
          <Text value={current ? '' : value.end} onChange={(v) => onChange({ end: v || null })} inputMode="numeric" placeholder={current ? 'en cours' : '2024-02'} aria-invalid={bad(value.end) || undefined} />
        </div>
      </Field>
    </div>
  );
}

function EntryCard({ e, kind, onChange, onRemove }) {
  const exp = kind === 'exp';
  const set = (patch) => onChange({ ...e, ...patch });
  return (
    <div className="vie-card">
      <div className="vie-grid2">
        <Field label={exp ? 'Employeur' : 'École'}><Text value={exp ? e.employer : e.school} onChange={(v) => set(exp ? { employer: v } : { school: v })} /></Field>
        <Field label="Lieu" hint="Ville, pays — et sa forme anglaise si elle diffère (Séoul → Seoul)">
          <div className="vie-pair">
            <Text value={e.location} onChange={(v) => set({ location: v })} placeholder="Séoul" />
            <Text value={e.location_en} onChange={(v) => set({ location_en: v || null })} placeholder="Seoul (EN)" />
          </div>
        </Field>
        <Field label={exp ? 'Intitulé (FR)' : 'Diplôme (FR)'}><Text value={exp ? e.title_fr : e.degree_fr} onChange={(v) => set(exp ? { title_fr: v } : { degree_fr: v })} /></Field>
        <Field label={exp ? 'Intitulé (EN)' : 'Diplôme (EN)'}><Text value={exp ? e.title_en : e.degree_en} onChange={(v) => set(exp ? { title_en: v } : { degree_en: v })} /></Field>
      </div>
      <Period value={e} onChange={set} />
      <Field label="Faits (un par ligne)" hint="La seule matière des puces : un chiffre absent d'ici ne peut pas apparaître dans un CV."><Lines value={e.facts} onChange={(v) => set({ facts: v })} rows={exp ? 4 : 2} /></Field>
      <div className="vie-row" style={{ justifyContent: 'space-between' }}>
        <span className="vie-small vie-muted">Identifiant : {e.id}{ID_RE.test(e.id) ? '' : ' (invalide)'}</span>
        <Remove onClick={onRemove} label={exp ? 'Retirer cette expérience' : 'Retirer cette formation'} />
      </div>
    </div>
  );
}

export function ProfileForm({ value, facts = [], onChange }) {
  const p = value || {};
  const set = (patch) => onChange({ ...p, ...patch });
  const list = (k) => p[k] || [];
  const setItem = (k, i, v) => set({ [k]: list(k).map((x, j) => (j === i ? v : x)) });
  const removeItem = (k, i, ask) => (!ask || window.confirm(ask)) && set({ [k]: list(k).filter((_, j) => j !== i) });
  const id = p.identity || {};
  const c = p.contact || {};
  const interests = list('interests').map((x) => (typeof x === 'string' ? { label_fr: x, label_en: null } : x));

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Section title="Identité">
        <div className="vie-grid2">
          <Field label="Prénom"><Text value={id.first_name} onChange={(v) => set({ identity: { ...id, first_name: v } })} /></Field>
          <Field label="Nom"><Text value={id.last_name} onChange={(v) => set({ identity: { ...id, last_name: v } })} /></Field>
          <Field label="Titre (FR)"><Text value={id.headline_fr} onChange={(v) => set({ identity: { ...id, headline_fr: v } })} /></Field>
          <Field label="Titre (EN)"><Text value={id.headline_en} onChange={(v) => set({ identity: { ...id, headline_en: v } })} /></Field>
        </div>
        <PhotoField id={id} onChange={(patch) => set({ identity: { ...id, ...patch } })} />
        <div className="vie-grid2">
          <Field label="Nationalité (FR / EN)" hint="Imprimée telle quelle : « Nationalité française » / « French nationality ».">
            <div className="vie-pair">
              <Text value={id.nationality_fr} onChange={(v) => set({ identity: { ...id, nationality_fr: v } })} placeholder="Nationalité française" />
              <Text value={id.nationality_en} onChange={(v) => set({ identity: { ...id, nationality_en: v } })} placeholder="French nationality" />
            </div>
          </Field>
          <Field label="Date de naissance">
            <div className="vie-pair">
              <Text type="date" value={id.birth_date} onChange={(v) => set({ identity: { ...id, birth_date: v || null } })} />
              <select className="vie-select" aria-label="Accord" value={id.born_fr || 'né'} onChange={(e) => set({ identity: { ...id, born_fr: e.target.value } })}>
                <option value="né">Né le</option>
                <option value="née">Née le</option>
              </select>
            </div>
          </Field>
        </div>
        <label className="vie-small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={id.show_personal === true} onChange={(e) => set({ identity: { ...id, show_personal: e.target.checked } })} />
          Imprimer nationalité et date de naissance (modèle B, sous l&apos;intitulé)
        </label>
      </Section>

      <Section title="Coordonnées" hint="Imprimées en tête de chaque document ; jamais envoyées à la veille.">
        <div className="vie-grid2">
          <Field label="E-mail"><Text type="email" value={c.email} onChange={(v) => set({ contact: { ...c, email: v } })} /></Field>
          <Field label="Téléphone"><Text type="tel" value={c.phone} onChange={(v) => set({ contact: { ...c, phone: v } })} /></Field>
          <Field label="Adresse (rue)"><Text value={c.address} onChange={(v) => set({ contact: { ...c, address: v } })} placeholder="95 avenue de Deauville" /></Field>
          <Field label="Code postal et ville">
            <div className="vie-pair">
              <Text value={c.postcode} onChange={(v) => set({ contact: { ...c, postcode: v } })} placeholder="62520" inputMode="numeric" style={{ flex: '0 0 30%' }} />
              <Text value={c.city} onChange={(v) => set({ contact: { ...c, city: v } })} placeholder="Le Touquet-Paris-Plage, France" />
            </div>
          </Field>
          <Field label="Permis (FR / EN)" hint="Une ligne du modèle A : « Permis B » / « Driving licence (B) ».">
            <div className="vie-pair">
              <Text value={c.license_fr} onChange={(v) => set({ contact: { ...c, license_fr: v } })} placeholder="Permis B" />
              <Text value={c.license_en} onChange={(v) => set({ contact: { ...c, license_en: v } })} placeholder="Driving licence (B)" />
            </div>
          </Field>
        </div>
        <p className="vie-small vie-muted" style={{ margin: 0 }}>Liens : le libellé est imprimé tel quel (« baptiste-niszczota.com », « LinkedIn : Prénom Nom »).</p>
        {(c.links || []).map((l, i) => (
          <div key={i} className="vie-pair">
            <Text value={l.label} placeholder="LinkedIn" onChange={(v) => set({ contact: { ...c, links: c.links.map((x, j) => (j === i ? { ...x, label: v } : x)) } })} />
            <Text value={l.url} placeholder="https://…" onChange={(v) => set({ contact: { ...c, links: c.links.map((x, j) => (j === i ? { ...x, url: v } : x)) } })} />
            <Remove onClick={() => set({ contact: { ...c, links: c.links.filter((_, j) => j !== i) } })} label="Retirer ce lien" />
          </div>
        ))}
        <div><button type="button" className="vie-mini" onClick={() => set({ contact: { ...c, links: [...(c.links || []), { label: '', url: '' }] } })}>+ lien</button></div>
      </Section>

      <Section title="Langues" hint="Le CV imprime le niveau traduit (Courant / Fluent) et la certification ; la note privée reste ici."
        onAdd={() => set({ languages: [...list('languages'), { code: 'en', label_fr: 'Anglais', label_en: 'English', cefr: 'B2', show_cefr: true }] })} addLabel="langue">
        {list('languages').map((l, i) => (
          <LanguageRow key={i} l={l} fact={facts[i]} onChange={(v) => setItem('languages', i, v)} onRemove={() => removeItem('languages', i)} />
        ))}
      </Section>

      <Section title="Expériences" hint="L'ordre ici n'a pas d'importance : les CV les rangent de la plus récente à la plus ancienne."
        onAdd={() => set({ experiences: [...list('experiences'), { id: nextId(list('experiences'), 'exp'), employer: '', title_fr: '', title_en: '', start: null, end: null, location: '', facts: [] }] })} addLabel="expérience">
        {list('experiences').map((e, i) => (
          <EntryCard key={e.id || i} e={e} kind="exp" onChange={(v) => setItem('experiences', i, v)}
            onRemove={() => removeItem('experiences', i, 'Retirer cette expérience ? Les versions de documents qui la citent ne pourront plus être réenregistrées telles quelles.')} />
        ))}
      </Section>

      <Section title="Formation"
        onAdd={() => set({ education: [...list('education'), { id: nextId(list('education'), 'edu'), school: '', degree_fr: '', degree_en: '', start: null, end: null, location: '', facts: [] }] })} addLabel="formation">
        {list('education').map((e, i) => (
          <EntryCard key={e.id || i} e={e} kind="edu" onChange={(v) => setItem('education', i, v)}
            onRemove={() => removeItem('education', i, 'Retirer cette formation ?')} />
        ))}
      </Section>

      <Section title="Compétences" hint="Le nom anglais du groupe est celui du CV anglais ; sans lui, la veille doit l'écrire elle-même."
        onAdd={() => set({ skills: [...list('skills'), { group: '', group_en: '', items: [] }] })} addLabel="groupe">
        {list('skills').map((g, i) => (
          <div key={i} className="vie-card">
            <div className="vie-grid2">
              <Field label="Groupe (FR)"><Text value={g.group} onChange={(v) => setItem('skills', i, { ...g, group: v })} placeholder="Données et BI" /></Field>
              <Field label="Groupe (EN)"><Text value={g.group_en} onChange={(v) => setItem('skills', i, { ...g, group_en: v || null })} placeholder="Data and BI" /></Field>
              <Field label="Compétences (séparées par des virgules)" wide><Csv value={g.items} onChange={(v) => setItem('skills', i, { ...g, items: v })} placeholder="Power BI, SQL, Tableau" /></Field>
            </div>
            <div className="vie-row" style={{ justifyContent: 'flex-end' }}><Remove onClick={() => removeItem('skills', i)} label="Retirer ce groupe" /></div>
          </div>
        ))}
      </Section>

      <Section title="Centres d'intérêt" onAdd={() => set({ interests: [...interests, { label_fr: '', label_en: '' }] })} addLabel="centre d'intérêt">
        {interests.map((x, i) => (
          <div key={i} className="vie-pair">
            <Text value={x.label_fr} placeholder="Course à pied" aria-label={`Centre d'intérêt ${i + 1} (FR)`} onChange={(v) => set({ interests: interests.map((y, j) => (j === i ? { ...y, label_fr: v } : y)) })} />
            <Text value={x.label_en} placeholder="Running" aria-label={`Centre d'intérêt ${i + 1} (EN)`} onChange={(v) => set({ interests: interests.map((y, j) => (j === i ? { ...y, label_en: v || null } : y)) })} />
            <Remove onClick={() => set({ interests: interests.filter((_, j) => j !== i) })} label="Retirer ce centre d'intérêt" />
          </div>
        ))}
      </Section>

      <Section title="Engagements associatifs" hint="Modèle A, dans la bande latérale (les trois premiers). Sans version anglaise, omis du CV anglais."
        onAdd={() => set({ engagements: [...list('engagements'), { id: nextId(list('engagements'), 'eng'), org: '', role_fr: '', role_en: '', description_fr: '', description_en: '' }] })} addLabel="engagement">
        {list('engagements').map((e, i) => (
          <div key={e.id || i} className="vie-card">
            <div className="vie-grid2">
              <Field label="Association"><Text value={e.org} onChange={(v) => setItem('engagements', i, { ...e, org: v })} placeholder="Junia Alumni" /></Field>
              <Field label="Rôle (FR / EN)">
                <div className="vie-pair">
                  <Text value={e.role_fr} onChange={(v) => setItem('engagements', i, { ...e, role_fr: v })} placeholder="Trésorier" />
                  <Text value={e.role_en} onChange={(v) => setItem('engagements', i, { ...e, role_en: v })} placeholder="Treasurer" />
                </div>
              </Field>
              <Field label="Description (FR)" wide><Text value={e.description_fr} onChange={(v) => setItem('engagements', i, { ...e, description_fr: v })} placeholder="Gestion budgétaire et événements de rencontre." /></Field>
              <Field label="Description (EN)" wide><Text value={e.description_en} onChange={(v) => setItem('engagements', i, { ...e, description_en: v })} placeholder="Budget management and networking events." /></Field>
            </div>
            <div className="vie-row" style={{ justifyContent: 'flex-end' }}><Remove onClick={() => removeItem('engagements', i)} label="Retirer cet engagement" /></div>
          </div>
        ))}
      </Section>

      <Section title="Certifications" onAdd={() => set({ certifications: [...list('certifications'), { name: '', score: '', date: null }] })} addLabel="certification">
        {list('certifications').map((x, i) => (
          <div key={i} className="vie-pair">
            <Text value={x.name} placeholder="TOEIC" aria-label="Nom" onChange={(v) => setItem('certifications', i, { ...x, name: v })} />
            <Text value={x.score} placeholder="940" aria-label="Score" onChange={(v) => setItem('certifications', i, { ...x, score: v })} />
            <Text value={x.date} placeholder="2024-05" aria-label="Date" onChange={(v) => setItem('certifications', i, { ...x, date: v || null })} />
            <Remove onClick={() => removeItem('certifications', i)} label="Retirer cette certification" />
          </div>
        ))}
      </Section>

      <Section title="Garde-fous">
        <Field label="Termes interdits (séparés par des virgules)" hint="Jamais écrits dans un document (ancien employeur à taire, etc.)."><Csv value={p.forbidden_terms} onChange={(v) => set({ forbidden_terms: v })} /></Field>
        <Field label="Note d'éligibilité V.I.E." hint="Pour moi : jamais envoyée à la veille ni imprimée.">
          <textarea className="vie-textarea" value={p.eligibility?.note || ''} onChange={(e) => set({ eligibility: { ...(p.eligibility || {}), note: e.target.value } })} />
        </Field>
      </Section>
    </div>
  );
}
