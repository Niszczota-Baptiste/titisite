import { ImageUploadField } from '../ImageUploadField';
import { ItemList } from '../ItemList';
import { Field, Input, LocalizedField } from '../ui';

// Diplômes & certifications (page « Mon parcours »). Liste vide = la section et
// sa grande carte ne s'affichent pas sur le site.
const KINDS = [
  { value: 'diplome', label: 'Diplôme' },
  { value: 'certification', label: 'Certification' },
  { value: 'langue', label: 'Niveau de langue' },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label]));

const selectStyle = {
  width: '100%', background: 'var(--app-input, rgba(14,8,32,0.72))',
  border: '1px solid var(--app-line-2, rgba(80,50,130,0.24))', borderRadius: 'var(--app-r-sm, 8px)',
  padding: '10px 12px', color: '#ede8f8',
  fontFamily: "'Inter',sans-serif", fontSize: 13.5, outline: 'none',
};
const hint = { fontFamily: "'Inter',sans-serif", fontSize: 11.5, color: 'rgba(180,170,200,0.55)', marginTop: -4, lineHeight: 1.5 };

const EMPTY = () => ({
  kind: 'certification',
  title: { fr: '', en: '', ko: '' },
  issuer: '',
  date: '',
  expires: '',
  score: '',
  credentialId: '',
  url: '',
  image: '',
  desc: { fr: '', en: '', ko: '' },
});

const badUrl = (u) => !!u && !/^https?:\/\/\S+$/i.test(String(u).trim());

export function CertificationsEditor() {
  return (
    <ItemList
      title="Diplômes & certifications"
      collection="certifications"
      emptyDraft={EMPTY}
      renderPreview={(c) => (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {c.image ? (
            <img src={c.image} alt="" style={{ width: 38, height: 38, borderRadius: 9, objectFit: 'contain', background: '#fff', padding: 3, flexShrink: 0 }} />
          ) : null}
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 2 }}>
              <span style={{ fontFamily: 'monospace', fontSize: 10.5, color: '#c9a8e8', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
                {KIND_LABEL[c.kind] || 'Certification'}
              </span>
              <span style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: 14.5, fontWeight: 600, color: '#ede8f8' }}>
                {c.title?.fr || '—'}
              </span>
              {c.score && (
                <span style={{ fontSize: 10.5, color: '#c9a8e8', border: '1px solid rgba(201,168,232,0.35)', padding: '2px 7px', borderRadius: 10 }}>{c.score}</span>
              )}
            </div>
            <p style={{ fontFamily: "'Inter',sans-serif", fontSize: 12, color: 'rgba(180,170,200,0.6)' }}>
              {[c.issuer, c.date].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
      )}
      renderForm={(d, set) => (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 10 }}>
            <Field label="Type">
              <select value={d.kind || 'certification'} onChange={(e) => set({ ...d, kind: e.target.value })} style={selectStyle}>
                {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </Field>
            <Field label="Organisme / école">
              <Input value={d.issuer || ''} placeholder="ex. Sejong University, ETS, NIIED…" onChange={(e) => set({ ...d, issuer: e.target.value })} />
            </Field>
          </div>
          <LocalizedField label="Intitulé" value={d.title} onChange={(v) => set({ ...d, title: v })} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            <Field label="Obtenu en">
              <Input value={d.date || ''} placeholder="ex. juin 2024" onChange={(e) => set({ ...d, date: e.target.value })} />
            </Field>
            <Field label="Valable jusqu’à">
              <Input value={d.expires || ''} placeholder="vide = sans limite" onChange={(e) => set({ ...d, expires: e.target.value })} />
            </Field>
            <Field label="Niveau / note">
              <Input value={d.score || ''} placeholder="ex. TOPIK 4, C1, 945/990" onChange={(e) => set({ ...d, score: e.target.value })} />
            </Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
            <Field label="N° du certificat">
              <Input value={d.credentialId || ''} onChange={(e) => set({ ...d, credentialId: e.target.value })} />
            </Field>
            <Field label="Lien de vérification">
              <Input value={d.url || ''} placeholder="https://…" onChange={(e) => set({ ...d, url: e.target.value })} />
            </Field>
          </div>
          {badUrl(d.url) && <p style={{ ...hint, color: '#e8a87c' }}>Le lien doit commencer par https:// (sinon il n’est pas affiché sur le site).</p>}
          <LocalizedField label="Contexte (facultatif)" value={d.desc} onChange={(v) => set({ ...d, desc: v })} multiline />
          <div style={{ maxWidth: 220 }}>
            <ImageUploadField label="Logo ou badge (facultatif)" value={d.image || ''} aspect="1/1" onChange={(url) => set({ ...d, image: url })} />
          </div>
        </>
      )}
    />
  );
}
