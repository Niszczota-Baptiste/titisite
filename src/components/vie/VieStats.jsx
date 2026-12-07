import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Notice, Panel, errText } from './ui';

// Statistiques de TOUTES les offres importées par la veille (retenues ou non),
// Japon, Corée du Sud et ensemble. Calculées par le serveur (`GET
// /api/vie/stats`) : la page ne recompte rien.

const COLUMNS = [['JP', 'Japon'], ['KR', 'Corée du Sud'], ['total', 'Total']];

// Trois blocs : le volume, l'état ACTUEL (chaque offre dans une seule ligne,
// la somme fait le total), puis les étapes franchies par mes candidatures.
const pct = (v) => (v === null ? '—' : `${v} %`);
const GROUPS = [
  ['Offres', [
    ['Offres trouvées', (b) => b.total, true],
    ['dont retenues par la veille', (b) => b.retenues],
  ]],
  ['Où elles en sont', [
    ['À traiter', (b) => b.etat.a_traiter],
    ['À examiner (non retenues)', (b) => b.etat.a_examiner],
    ['Pas intéressantes', (b) => b.etat.refusees_par_moi],
    ['Expirées sans suite', (b) => b.etat.expirees_sans_suite],
    ['CV envoyé, en attente', (b) => b.etat.en_attente],
    ['Entretien en cours', (b) => b.etat.entretien],
    ['Proposition reçue', (b) => b.etat.proposition],
    ['Refus de l\'entreprise', (b) => b.etat.refus_entreprise],
    ['Désistement', (b) => b.etat.desistement],
  ]],
  ['Mes candidatures', [
    ['CV envoyés', (b) => b.envoyees, true],
    ['Réponses reçues', (b) => b.reponses],
    ['Entretiens obtenus', (b) => b.entretiens, true],
    ['Taux de réponse', (b) => pct(b.taux.reponse)],
    ['Taux d\'entretien', (b) => pct(b.taux.entretien)],
  ]],
];

export function VieStats() {
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let live = true;
    api.vie.stats().then((r) => live && setS(r)).catch((e) => live && setError(errText(e)));
    return () => { live = false; };
  }, []);

  if (error) return <Notice tone="bad" role="alert">{error}</Notice>;
  if (!s) return <p className="vie-muted">Chargement…</p>;
  const col = (k) => (k === 'total' ? s.total : s.pays[k]); // eslint-disable-line security/detect-object-injection -- clés fixes
  return (
    <Panel title="Statistiques" id="stats">
      <div className="vie-scroll">
        <table className="vie-table">
          <thead>
            <tr>
              <th scope="col"><span className="vie-sr">Indicateur</span></th>
              {COLUMNS.map(([k, label]) => <th key={k} scope="col" style={{ textAlign: 'right' }}>{label}</th>)}
            </tr>
          </thead>
          {GROUPS.map(([title, rows]) => (
            <tbody key={title}>
              <tr>
                <th scope="colgroup" colSpan={COLUMNS.length + 1} style={{ paddingTop: 14 }}>{title}</th>
              </tr>
              {rows.map(([label, read, strong]) => (
                <tr key={label}>
                  <th scope="row" style={{ fontWeight: strong ? 700 : 500, textTransform: 'none', letterSpacing: 0, color: 'inherit', fontSize: 13 }}>{label}</th>
                  {COLUMNS.map(([k]) => (
                    <td key={k} style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: strong ? 700 : 400 }}>{read(col(k))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className="vie-small vie-muted" style={{ marginBottom: 0, marginTop: 12 }}>
        « Où elles en sont » : chaque offre une seule fois, la somme fait le total. « Mes candidatures » : des étapes
        franchies — une candidature refusée après un entretien compte dans les entretiens. Une réponse = un entretien,
        un refus ou une proposition.
      </p>
    </Panel>
  );
}
