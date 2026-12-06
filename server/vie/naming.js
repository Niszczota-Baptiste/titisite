import { asciiSlug } from './util.js';

// Noms de fichiers des documents : ASCII, uniques, bornés, lisibles par un
// recruteur. Exemple :
//   Prenom_Nom_CV_ModeleA_Entreprise_Poste_JP_EN_Reference_20261206.docx
// Une nouvelle version d'adaptation ajoute « _v2 », « _v3 »… : un fichier
// déjà envoyé n'est jamais remplacé par un homonyme.

export const MAX_FILE_NAME = 150;
const EXT = { docx: 'docx', pdf: 'pdf', pages: 'pages' };

const part = (v, max) => asciiSlug(v, max);

function ymd(date) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

export function baseName({ profile, offer, kind, variant, lang, version, date }) {
  const who = [part(profile?.identity?.first_name, 20), part(profile?.identity?.last_name, 24)].join('_');
  const what = kind === 'cv'
    ? `CV_Modele${variant === 'model_b' ? 'B' : 'A'}`
    : (lang === 'en' ? 'CoverLetter' : 'Lettre');
  const tail = [
    offer?.country === 'KR' ? 'KR' : 'JP',
    lang === 'en' ? 'EN' : 'FR',
    offer?.reference ? part(offer.reference, 24) : null,
    ymd(date),
    version > 1 ? `v${version}` : null,
  ].filter(Boolean).join('_');
  const company = part(offer?.company?.name, 28);
  // Le poste est la partie la plus longue : c'est elle qui raccourcit pour
  // tenir dans la borne, jamais l'entreprise ni la date.
  const fixed = `${who}_${what}_${company}__${tail}`.length + 6;
  const room = Math.max(8, Math.min(40, MAX_FILE_NAME - fixed));
  const title = part(offer?.title, room);
  return `${who}_${what}_${company}_${title}_${tail}`;
}

export function documentFileName(args) {
  return `${baseName(args)}.${EXT[args.format] || 'bin'}`; // eslint-disable-line security/detect-object-injection -- format contrôlé
}

export function bundleName({ profile, offer, version, date }) {
  const who = [part(profile?.identity?.first_name, 20), part(profile?.identity?.last_name, 24)].join('_');
  const tail = [offer?.country === 'KR' ? 'KR' : 'JP', offer?.reference ? part(offer.reference, 24) : null, ymd(date), version > 1 ? `v${version}` : null]
    .filter(Boolean).join('_');
  return `${who}_Candidature_${part(offer?.company?.name, 28)}_${part(offer?.title, 32)}_${tail}.zip`;
}
