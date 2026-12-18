import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../../api/client';
import { useConfirm } from '../../../../ui/ConfirmProvider';
import { useToast } from '../../../../ui/ToastProvider';
import { VisionCard, VisionEmblem } from '../../../../site/sections/VisionCard';
import { setVisionCache } from '../../../../site/useVision';
import {
  VISION_CHOICES, VISION_LANGS, defaultVisionDoc, defaultVisionText, fillVisionDoc,
} from '../../../../site/vision';
import { useIsMobile } from '../../../../hooks/useIsMobile';
import { ACC, ACC_RGB, Button, CheckboxField, Field, Input, Textarea, box } from '../../ui';
import { SelectField, addBtn, blockLabel, blockStyle, removeBtn } from './widgets';

const LANG_LABEL = { fr: 'Français', en: 'English', ko: '한국어' };
const MAX_ITEMS = 8;
const hint = { fontFamily: "'Inter',sans-serif", fontSize: 12, color: 'rgba(180,170,200,0.65)', lineHeight: 1.55, margin: '-6px 0 12px' };

// Écriture → Ma vision : tout le contenu de la carte « Ma vision » de la
// section Écriture — son design, ses textes en trois langues — avec l'aperçu
// réel de la carte (le composant du site, nourri par le brouillon).
// Enregistré dans site_settings (`writing_vision`), normalisé par le serveur.
export function VisionEditor() {
  const toast = useToast();
  const confirm = useConfirm();
  const narrow = useIsMobile(980);
  const [doc, setDoc] = useState(null);
  const [savedJson, setSavedJson] = useState('');
  const [lang, setLang] = useState('fr');
  const [saving, setSaving] = useState(false);
  const [stored, setStored] = useState(false); // un document est-il enregistré ?

  useEffect(() => {
    api.writingVision()
      .then((r) => {
        const d = fillVisionDoc(r && r.vision);
        setDoc(d); setSavedJson(JSON.stringify(d)); setStored(!!(r && r.vision));
      })
      .catch((e) => { toast.error(`Chargement impossible : ${e.message}`); const d = defaultVisionDoc(); setDoc(d); setSavedJson(JSON.stringify(d)); });
  }, []); // eslint-disable-line

  const dirty = useMemo(() => doc && JSON.stringify(doc) !== savedJson, [doc, savedJson]);

  // Une modification non enregistrée n'est pas perdue en fermant l'onglet.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!doc) return <p style={{ color: 'rgba(180,170,200,0.5)', fontFamily: "'Inter',sans-serif" }}>Chargement…</p>;

  const d = doc.design;
  const tx = doc.text[lang];
  const setDesign = (patch) => setDoc((o) => ({ ...o, design: { ...o.design, ...patch } }));
  const setText = (patch) => setDoc((o) => ({ ...o, text: { ...o.text, [lang]: { ...o.text[lang], ...patch } } }));
  const quoteOnly = d.mode === 'quote';

  const save = async () => {
    setSaving(true);
    try {
      const r = await api.setWritingVision(doc);
      const next = fillVisionDoc(r.vision);
      setDoc(next); setSavedJson(JSON.stringify(next)); setStored(true);
      setVisionCache(r.vision);
      toast.success('Ma vision enregistrée — visible sur le site');
    } catch (e) { toast.error(`Échec : ${e.message}`); } finally { setSaving(false); }
  };

  const resetAll = async () => {
    const ok = await confirm({
      title: 'Revenir à la vision d’origine',
      message: 'Le design et les textes des trois langues reprennent leur version d’origine. Tes modifications enregistrées seront effacées.',
      confirmLabel: 'Revenir à l’origine', danger: true,
    });
    if (!ok) return;
    try {
      await api.resetWritingVision();
      const base = defaultVisionDoc();
      setDoc(base); setSavedJson(JSON.stringify(base)); setStored(false);
      setVisionCache(null);
      toast.success('Vision d’origine rétablie');
    } catch (e) { toast.error(`Échec : ${e.message}`); }
  };

  const resetLang = () => setText(defaultVisionText(lang));
  const copyFromFr = () => setText(JSON.parse(JSON.stringify(doc.text.fr)));

  const preview = (
    <div style={{ position: narrow ? 'static' : 'sticky', top: 132 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <span style={blockLabel}>Aperçu — {LANG_LABEL[lang]}</span>
        <span style={{ fontFamily: "'Inter',sans-serif", fontSize: 11.5, color: 'rgba(180,170,200,0.6)' }}>
          {quoteOnly ? 'Citation seule : le bouton et l’explication sont masqués' : 'Clique sur le bouton pour déplier'}
        </span>
      </div>
      <div>
        <VisionCard text={tx} design={d} lang={lang} theme="night" />
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 6, flexWrap: 'wrap' }}>
        <h2 style={{ fontFamily: "'Space Grotesk',sans-serif", fontSize: 22, fontWeight: 700, color: '#ede8f8' }}>Ma vision</h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: "'Inter',sans-serif", fontSize: 12, color: dirty ? '#f0c27a' : 'rgba(154,212,174,0.85)' }}>
            {dirty ? '● Modifications non enregistrées' : (stored ? '✓ Enregistré' : 'Version d’origine')}
          </span>
          {stored && <Button variant="ghost" onClick={resetAll} disabled={saving}>Revenir à l’origine</Button>}
          <Button variant="ghost" onClick={() => setDoc(JSON.parse(savedJson))} disabled={!dirty || saving}>Annuler</Button>
          <Button onClick={save} disabled={!dirty || saving}>{saving ? '…' : 'Enregistrer'}</Button>
        </div>
      </div>
      <p style={{ ...hint, margin: '0 0 18px' }}>
        La carte « Ma vision » de la section Écriture (page « Ce que je crée »). La citation est aussi celle de l’accueil et de « Mon parcours ».
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(0, 430px) minmax(0, 1fr)', gap: 22, alignItems: 'start' }}>
        {narrow && preview}
        <div>
          {/* ── Affichage ── */}
          <div style={blockStyle}>
            <span style={blockLabel}>Affichage</span>
            <Choice options={VISION_CHOICES.mode} value={d.mode} onChange={(mode) => setDesign({ mode })} />
            <div style={{ height: 10 }} />
            {!quoteOnly && <CheckboxField label="Explication dépliée à l’ouverture de la page" value={d.defaultOpen} onChange={(v) => setDesign({ defaultOpen: v })} />}
            {quoteOnly && <p style={{ ...hint, margin: 0 }}>Seule la citation est affichée. Les textes de l’explication restent gardés ici : repasse en « Citation + explication » pour les remontrer.</p>}
          </div>

          {/* ── Design ── */}
          <div style={blockStyle}>
            <span style={blockLabel}>Design de la carte</span>
            <Field label="Emblème">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                {VISION_CHOICES.emblem.map((e) => (
                  <button key={e.value} type="button" onClick={() => setDesign({ emblem: e.value })} aria-pressed={d.emblem === e.value}
                    style={{
                      display: 'grid', justifyItems: 'center', gap: 4, padding: '10px 6px 8px', borderRadius: 10, cursor: 'pointer',
                      background: d.emblem === e.value ? `rgba(${ACC_RGB},0.14)` : 'rgba(14,8,32,0.5)',
                      border: `1px solid ${d.emblem === e.value ? ACC : 'rgba(80,50,130,0.28)'}`,
                      color: '#ede8f8', fontFamily: "'Inter',sans-serif", fontSize: 11.5, lineHeight: 1.25,
                    }}>
                    <span style={{ width: 40, height: 40, display: 'grid', placeItems: 'center' }}>
                      {e.value === 'aucun'
                        ? <span style={{ fontSize: 20, color: 'rgba(180,170,200,0.5)' }}>∅</span>
                        : <span style={{ transform: 'scale(0.62)', transformOrigin: 'center' }}><VisionEmblem name={e.value} /></span>}
                    </span>
                    {e.label}
                  </button>
                ))}
              </div>
            </Field>
            <SelectField label="Fond" value={d.surface} onChange={(surface) => setDesign({ surface })} options={VISION_CHOICES.surface} />
            <Field label="Couleur d’accent">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input type="color" value={d.accent || ACC} onChange={(e) => setDesign({ accent: e.target.value })}
                  aria-label="Couleur d’accent" style={{ width: 44, height: 36, padding: 0, border: '1px solid rgba(80,50,130,0.35)', borderRadius: 8, background: 'none', cursor: 'pointer' }} />
                {['#c9a8e8', '#e8b86a', '#7fc8b0', '#e88f8f', '#8fb4e8'].map((c) => (
                  <button key={c} type="button" onClick={() => setDesign({ accent: c === ACC ? '' : c })} aria-label={`Couleur ${c}`}
                    style={{ width: 24, height: 24, borderRadius: 6, background: c, cursor: 'pointer', border: (d.accent || ACC) === c ? '2px solid #fff' : '1px solid rgba(255,255,255,0.2)' }} />
                ))}
                <Button variant="ghost" onClick={() => setDesign({ accent: '' })} disabled={!d.accent} style={{ padding: '6px 10px', fontSize: 12 }}>Couleur du site</Button>
              </div>
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <SelectField label="Disposition" value={d.align} onChange={(align) => setDesign({ align })} options={VISION_CHOICES.align} />
              <SelectField label="Taille de la citation" value={d.quoteSize} onChange={(quoteSize) => setDesign({ quoteSize })} options={VISION_CHOICES.quoteSize} />
            </div>
            <SelectField label="Présentation des étapes" value={d.steps} onChange={(steps) => setDesign({ steps })} options={VISION_CHOICES.steps} />
            <span style={{ ...blockLabel, marginTop: 4 }}>Éléments de l’explication</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 10 }}>
              <CheckboxField label="Titre" value={d.showTitle} onChange={(v) => setDesign({ showTitle: v })} />
              <CheckboxField label="Introduction" value={d.showIntro} onChange={(v) => setDesign({ showIntro: v })} />
              <CheckboxField label="Numéros des étapes" value={d.showNumbers} onChange={(v) => setDesign({ showNumbers: v })} />
              <CheckboxField label="Le cycle" value={d.showCycle} onChange={(v) => setDesign({ showCycle: v })} />
              <CheckboxField label="Conclusion" value={d.showOutro} onChange={(v) => setDesign({ showOutro: v })} />
            </div>
          </div>

          {/* ── Textes ── */}
          <div style={blockStyle}>
            <span style={blockLabel}>Textes</span>
            <div role="group" aria-label="Langue" style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
              {VISION_LANGS.map((l) => (
                <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l}
                  style={{
                    padding: '7px 14px', borderRadius: 999, cursor: 'pointer', fontFamily: "'Inter',sans-serif", fontSize: 12.5, fontWeight: 600,
                    background: lang === l ? ACC : 'transparent', color: lang === l ? '#160d28' : '#ede8f8',
                    border: `1px solid ${lang === l ? ACC : 'rgba(80,50,130,0.35)'}`,
                  }}>{LANG_LABEL[l]}</button>
              ))}
              <span style={{ flex: 1 }} />
              {lang !== 'fr' && <Button variant="ghost" onClick={copyFromFr} style={{ padding: '6px 10px', fontSize: 12 }}>Copier le français</Button>}
              <Button variant="ghost" onClick={resetLang} style={{ padding: '6px 10px', fontSize: 12 }}>Texte d’origine</Button>
            </div>

            <Field label="Citation"><Textarea rows={3} value={tx.quote} onChange={(e) => setText({ quote: e.target.value })} /></Field>
            <p style={hint}>Aussi affichée sur l’accueil et dans « Mon parcours ». Vide = la citation d’origine.</p>
            <Field label="Signature (facultative)"><Input value={tx.signature} placeholder="ex. Baptiste Niszczota" onChange={(e) => setText({ signature: e.target.value })} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: quoteOnly ? '1fr' : '1fr 1fr 1fr', gap: 8 }}>
              <Field label="Intitulé"><Input value={tx.kicker} onChange={(e) => setText({ kicker: e.target.value })} /></Field>
              {!quoteOnly && <Field label="Bouton « ouvrir »"><Input value={tx.open} onChange={(e) => setText({ open: e.target.value })} /></Field>}
              {!quoteOnly && <Field label="Bouton « refermer »"><Input value={tx.close} onChange={(e) => setText({ close: e.target.value })} /></Field>}
            </div>

            <div style={{ opacity: quoteOnly ? 0.55 : 1 }}>
              {quoteOnly && <p style={hint}>Explication masquée sur le site (citation seule) — tu peux la préparer quand même.</p>}
              <Field label="Titre de l’explication"><Input value={tx.title} onChange={(e) => setText({ title: e.target.value })} /></Field>
              <Field label="Introduction"><Textarea rows={2} value={tx.intro} onChange={(e) => setText({ intro: e.target.value })} /></Field>

              <span style={{ ...blockLabel, marginTop: 6 }}>Étapes ({tx.steps.length}/{MAX_ITEMS})</span>
              {tx.steps.map((s, i) => (
                <div key={i} style={{ ...box, padding: 12, marginBottom: 8 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontFamily: 'monospace', fontSize: 11, color: ACC }}>{String(i + 1).padStart(2, '0')}</span>
                    <span style={{ flex: 1 }} />
                    <Mini onClick={() => setText({ steps: move(tx.steps, i, i - 1) })} disabled={i === 0} label="Monter">↑</Mini>
                    <Mini onClick={() => setText({ steps: move(tx.steps, i, i + 1) })} disabled={i === tx.steps.length - 1} label="Descendre">↓</Mini>
                    <button type="button" style={{ ...removeBtn, lineHeight: '28px' }} aria-label="Supprimer l’étape"
                      onClick={() => setText({ steps: tx.steps.filter((_, j) => j !== i) })}>×</button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 8 }}>
                    <Input value={s.k} placeholder="Étiquette (ex. La direction)" onChange={(e) => setText({ steps: edit(tx.steps, i, { k: e.target.value }) })} />
                    <Input value={s.t} placeholder="Titre" onChange={(e) => setText({ steps: edit(tx.steps, i, { t: e.target.value }) })} />
                  </div>
                  <div style={{ height: 8 }} />
                  <Textarea rows={4} value={s.p} placeholder="Texte de l’étape" onChange={(e) => setText({ steps: edit(tx.steps, i, { p: e.target.value }) })} />
                </div>
              ))}
              {tx.steps.length < MAX_ITEMS && (
                <button type="button" style={{ ...addBtn, marginBottom: 16 }} onClick={() => setText({ steps: [...tx.steps, { k: '', t: '', p: '' }] })}>+ Ajouter une étape</button>
              )}

              <Field label="Intitulé du cycle"><Input value={tx.cycleLabel} onChange={(e) => setText({ cycleLabel: e.target.value })} /></Field>
              <span style={blockLabel}>Étapes du cycle ({tx.cycle.length}/{MAX_ITEMS}) — la dernière revient à la première</span>
              {tx.cycle.map((c, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
                  <Input value={c} onChange={(e) => setText({ cycle: tx.cycle.map((x, j) => (j === i ? e.target.value : x)) })} />
                  <Mini onClick={() => setText({ cycle: move(tx.cycle, i, i - 1) })} disabled={i === 0} label="Monter">↑</Mini>
                  <Mini onClick={() => setText({ cycle: move(tx.cycle, i, i + 1) })} disabled={i === tx.cycle.length - 1} label="Descendre">↓</Mini>
                  <button type="button" style={removeBtn} aria-label="Retirer" onClick={() => setText({ cycle: tx.cycle.filter((_, j) => j !== i) })}>×</button>
                </div>
              ))}
              {tx.cycle.length < MAX_ITEMS && (
                <button type="button" style={{ ...addBtn, marginBottom: 16 }} onClick={() => setText({ cycle: [...tx.cycle, ''] })}>+ Ajouter au cycle</button>
              )}

              <Field label="Conclusion"><Textarea rows={3} value={tx.outro} onChange={(e) => setText({ outro: e.target.value })} /></Field>
              <p style={{ ...hint, margin: 0 }}>Un champ vide masque l’élément sur le site (sauf la citation, l’intitulé et les boutons, qui reprennent le texte d’origine).</p>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 8 }}>
            <Button variant="ghost" onClick={() => setDoc(JSON.parse(savedJson))} disabled={!dirty || saving}>Annuler</Button>
            <Button onClick={save} disabled={!dirty || saving}>{saving ? '…' : 'Enregistrer'}</Button>
          </div>
        </div>
        {!narrow && preview}
      </div>
    </div>
  );
}

// Bouton à choix exclusifs (mode d'affichage).
function Choice({ options, value, onChange }) {
  return (
    <div role="radiogroup" style={{ display: 'grid', gap: 6 }}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          style={{
            textAlign: 'left', padding: '10px 12px', borderRadius: 10, cursor: 'pointer',
            fontFamily: "'Inter',sans-serif", fontSize: 13, color: '#ede8f8',
            background: value === o.value ? `rgba(${ACC_RGB},0.14)` : 'rgba(14,8,32,0.5)',
            border: `1px solid ${value === o.value ? ACC : 'rgba(80,50,130,0.28)'}`,
          }}>
          <span style={{ display: 'inline-block', width: 14, height: 14, borderRadius: '50%', marginRight: 10, verticalAlign: -2,
            border: `2px solid ${value === o.value ? ACC : 'rgba(180,170,200,0.5)'}`, background: value === o.value ? `radial-gradient(circle, ${ACC} 45%, transparent 50%)` : 'none' }} />
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Mini({ children, label, ...rest }) {
  return (
    <button type="button" aria-label={label} {...rest}
      style={{ width: 28, height: 28, borderRadius: 6, background: 'transparent', border: '1px solid rgba(80,50,130,0.28)', color: 'rgba(232,228,248,0.75)', cursor: rest.disabled ? 'default' : 'pointer', opacity: rest.disabled ? 0.35 : 1 }}>
      {children}
    </button>
  );
}

const move = (list, from, to) => {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
};
const edit = (list, i, patch) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
