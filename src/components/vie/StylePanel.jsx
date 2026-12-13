import { BAD, Btn, OK, WARN } from './ui';
import { columnOf, contrastWithWhite, inOrder, moveSection, setHidden } from './editing';

// Réglages de style d'un CV : couleur, photo, taille du texte, ordre et
// sections affichées. Le style voyage DANS la version (une version enregistrée
// garde son style) ; le style « par défaut » est celui que reçoivent les
// prochaines versions de la veille, qui ne choisit jamais le style elle-même.
// Toujours une page : une taille fixée qui déborde est refusée.

export const SECTION_LABEL = {
  summary: 'Profil (résumé)', skills: 'Compétences', experience: 'Expériences', education: 'Formation',
  contact: 'Coordonnées', languages: 'Langues', interests: 'Intérêts', engagements: 'Engagements',
  langSkills: 'Langues et compétences',
};
// Modèle B : la section « Langues et compétences » regroupe trois lignes que
// l'on peut masquer une à une.
const B_PARTS = ['languages', 'skills', 'interests'];

const pct = (s) => `${Math.round(s * 100)} %`;
export const fmtRatio = (r) => `${r.toFixed(1).replace('.', ',')}:1`;

export function styleText(style) {
  if (!style) return '';
  return [
    `couleur ${style.accent}`,
    `photo ${style.photo ? 'oui' : 'non'}`,
    `taille ${style.size === 'auto' ? 'auto' : pct(style.size)}`,
    `ordre : ${style.order.map((k) => SECTION_LABEL[k] || k).join(', ')}`, // eslint-disable-line security/detect-object-injection -- clés du gabarit
    style.hidden.length ? `masquées : ${style.hidden.map((k) => SECTION_LABEL[k] || k).join(', ')}` : '', // eslint-disable-line security/detect-object-injection
  ].filter(Boolean).join(' · ');
}

function SectionRow({ k, style, desc, onChange, column, i, n }) {
  const hideable = desc.sections.hideable.includes(k);
  const hidden = style.hidden.includes(k);
  const label = SECTION_LABEL[k] || k; // eslint-disable-line security/detect-object-injection -- clés du gabarit
  return (
    <li className="vie-sec" data-hidden={hidden || undefined}>
      <span className="vie-sec-name">{label}</span>
      {k === 'langSkills' && (
        <span className="vie-row" style={{ gap: 10 }}>
          {B_PARTS.map((p) => (
            <label key={p} className="vie-check">
              <input type="checkbox" checked={!style.hidden.includes(p)} onChange={(e) => onChange(setHidden(style, p, !e.target.checked))} />
              {SECTION_LABEL[p]}{/* eslint-disable-line security/detect-object-injection */}
            </label>
          ))}
        </span>
      )}
      <span className="vie-row" style={{ gap: 4, marginLeft: 'auto' }}>
        {hideable && (
          <label className="vie-check">
            <input type="checkbox" checked={!hidden} onChange={(e) => onChange(setHidden(style, k, !e.target.checked))} />
            affichée
          </label>
        )}
        <button type="button" className="vie-mini" aria-label={`Monter « ${label} »`} disabled={!i} onClick={() => onChange(moveSection(style, k, -1, column))}>↑</button>
        <button type="button" className="vie-mini" aria-label={`Descendre « ${label} »`} disabled={i === n - 1} onClick={() => onChange(moveSection(style, k, 1, column))}>↓</button>
      </span>
    </li>
  );
}

export function StylePanel({
  style, desc, variant, lang, both, onBoth, onChange, defaultStyle, isDefault, onMakeDefault, savingDefault, hasPhoto, fit,
}) {
  const g = variant === 'model_b' ? 'B' : 'A';
  const ratio = contrastWithWhite(style.accent);
  const readable = ratio >= desc.min_contrast;
  const columns = g === 'A'
    ? [['Colonne principale', desc.sections.main], ['Bande latérale', desc.sections.side]]
    : [['Sections', desc.sections.main]];
  const other = lang === 'fr' ? 'EN' : 'FR';
  const sizeTooBig = fit && fit.fixed && !fit.fits;
  return (
    <details className="vie-card vie-style" open>
      <summary className="vie-style-sum">
        <span className="vie-swatch-dot" style={{ background: style.accent }} aria-hidden="true" />
        Style du CV {g}
        <span className="vie-small vie-muted" style={{ fontWeight: 400 }}>{style.size === 'auto' ? 'taille auto' : `taille ${pct(style.size)}`}{style.hidden.length ? ` · ${style.hidden.length} masquée${style.hidden.length > 1 ? 's' : ''}` : ''}</span>
      </summary>

      <fieldset className="vie-fs">
        <legend>Couleur</legend>
        <div className="vie-row" role="group" aria-label="Couleurs proposées">
          {desc.presets.map((p) => (
            <button key={p.id} type="button" className="vie-swatch" style={{ background: p.accent }} title={p.label}
              aria-label={p.label} aria-pressed={style.accent === p.accent} onClick={() => onChange({ ...style, accent: p.accent })} />
          ))}
          <label className="vie-check" title="Autre couleur">
            <input type="color" value={style.accent.toLowerCase()} onChange={(e) => onChange({ ...style, accent: e.target.value.toUpperCase() })} aria-label="Autre couleur" />
            <span className="vie-small vie-muted">{style.accent}</span>
          </label>
        </div>
        <span className="vie-small" style={{ color: readable ? OK : BAD }} role={readable ? undefined : 'alert'}>
          {readable
            ? `Contraste avec le blanc : ${fmtRatio(ratio)} — lisible.`
            : `Trop clair : ${fmtRatio(ratio)}, il faut ${fmtRatio(desc.min_contrast)} au moins (texte blanc sur la bande, texte coloré sur le blanc). La version serait refusée.`}
        </span>
      </fieldset>

      <div className="vie-two" style={{ gap: 10 }}>
        <label className="vie-field">
          <span>Taille du texte</span>
          <select className="vie-select" value={String(style.size)} onChange={(e) => onChange({ ...style, size: e.target.value === 'auto' ? 'auto' : Number(e.target.value) })}>
            <option value="auto">Auto (tient sur une page)</option>
            {desc.scales.map((s) => <option key={s} value={String(s)}>{pct(s)}{s === 1 ? ' (normale)' : ''}</option>)}
          </select>
          {sizeTooBig && <span className="vie-small" style={{ color: BAD, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>À cette taille, le CV ne tient pas sur une page : repasse en Auto ou raccourcis.</span>}
        </label>
        <label className="vie-check" style={{ alignSelf: 'end', paddingBottom: 8 }}>
          <input type="checkbox" checked={style.photo} onChange={(e) => onChange({ ...style, photo: e.target.checked })} />
          Imprimer la photo
          {!hasPhoto && <span className="vie-small vie-muted">(pas de photo dans le profil)</span>}
        </label>
      </div>

      {columns.map(([title, keys]) => {
        const list = inOrder(style, keys);
        const column = columnOf(desc.sections, keys[0]);
        return (
          <fieldset className="vie-fs" key={title}>
            <legend>{title}</legend>
            <ol className="vie-secs">
              {list.map((k, i) => <SectionRow key={k} k={k} i={i} n={list.length} style={style} desc={desc} column={column} onChange={onChange} />)}
            </ol>
          </fieldset>
        );
      })}
      {g === 'A' && <p className="vie-small vie-muted" style={{ margin: 0 }}>Les expériences et les coordonnées ne se masquent pas.</p>}

      <label className="vie-check">
        <input type="checkbox" checked={both} onChange={(e) => onBoth(e.target.checked)} />
        Appliquer aussi au CV {g} · {other}
      </label>
      <div className="vie-row">
        {isDefault
          ? <span className="vie-small" style={{ color: OK }}>C&apos;est ton style par défaut : les prochaines versions de la veille le reçoivent.</span>
          : (
            <>
              <Btn disabled={savingDefault || !readable} onClick={onMakeDefault}>{savingDefault ? 'Enregistrement…' : 'Utiliser comme style par défaut'}</Btn>
              <Btn onClick={() => onChange(defaultStyle)}>Revenir au style par défaut</Btn>
            </>
          )}
        <Btn onClick={() => onChange(desc.default)} disabled={JSON.stringify(style) === JSON.stringify(desc.default)}>Modèle d&apos;origine</Btn>
      </div>
      {!isDefault && <span className="vie-small" style={{ color: WARN }}>Style propre à cette version.</span>}
    </details>
  );
}
