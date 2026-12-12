// Modèle de document commun aux rendus Word et PDF.
//
// Les FAITS (employeur, intitulé, dates, diplôme, école, niveaux de langue,
// coordonnées) viennent UNIQUEMENT du profil validé et de l'offre ; le contenu
// adapté par l'automatisation n'apporte que l'accroche, le résumé, l'ordre,
// les puces reformulées et les paragraphes de lettre. Les coordonnées sont
// injectées ici, jamais envoyées au modèle.
//
// Tout ce qui vient du profil sort dans la langue du document : niveaux de
// langue traduits (jamais la note privée `evidence`), groupes de compétences et
// centres d'intérêt par leur libellé EN quand le profil l'a, lieux EN. Les
// expériences et formations sont triées ici, plus récente d'abord.

import { languageLine } from '../languages.js';
import { CV_TEMPLATES, LETTER_TEMPLATE } from './templates.js';

export const GABARITS = {
  model_a: { id: 'A', version: CV_TEMPLATES.model_a.version, label: CV_TEMPLATES.model_a.label },
  model_b: { id: 'B', version: CV_TEMPLATES.model_b.version, label: CV_TEMPLATES.model_b.label },
  standard: { id: 'L', version: LETTER_TEMPLATE.version, label: LETTER_TEMPLATE.label },
};

const L = {
  fr: {
    profile: 'Profil', experience: 'Expérience professionnelle', education: 'Formation', skills: 'Compétences',
    languages: 'Langues', interests: 'Centres d\'intérêt', contact: 'Contact', present: 'aujourd\'hui',
    months: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
    short: { profile: 'Profil', experience: 'Expérience', education: 'Formation', skills: 'Compétences', languages: 'Langues', interests: 'Intérêts' },
    reference: 'Réf.', object: 'Objet', colon: ' : ', place: (city, date) => `${city ? `${city}, le ` : 'Le '}${date}`,
    longMonths: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  },
  en: {
    profile: 'Profile', experience: 'Professional experience', education: 'Education', skills: 'Skills',
    languages: 'Languages', interests: 'Interests', contact: 'Contact', present: 'present',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    short: { profile: 'Profile', experience: 'Experience', education: 'Education', skills: 'Skills', languages: 'Languages', interests: 'Interests' },
    reference: 'Ref.', object: 'Subject', colon: ': ', place: (city, date) => `${city ? `${city}, ` : ''}${date}`,
    longMonths: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  },
};
export const COUNTRY_NAMES = { JP: { fr: 'Japon', en: 'Japan' }, KR: { fr: 'Corée du Sud', en: 'South Korea' } };

export function labels(lang) { return lang === 'en' ? L.en : L.fr; }

function fmtYm(v, lang) {
  if (!v) return null;
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(String(v)); // eslint-disable-line security/detect-unsafe-regex -- ancré, longueurs fixes : linéaire
  if (!m) return null;
  if (!m[2]) return m[1];
  return `${labels(lang).months[Number(m[2]) - 1]} ${m[1]}`;
}

export function period(start, end, lang) {
  const a = fmtYm(start, lang);
  const b = end ? fmtYm(end, lang) : labels(lang).present;
  if (!a) return b && end ? b : '';
  return `${a} – ${b}`;
}

export function longDate(iso, lang) {
  const [y, m, d] = iso.split('-').map(Number);
  const lab = labels(lang);
  return lang === 'en' ? `${lab.longMonths[m - 1]} ${d}, ${y}` : `${d === 1 ? '1er' : d} ${lab.longMonths[m - 1]} ${y}`;
}

const pick = (obj, base, lang) => obj?.[`${base}_${lang}`] || obj?.[base] || obj?.[`${base}_${lang === 'en' ? 'fr' : 'en'}`] || '';

export function fullName(profile) {
  const id = profile.identity || {};
  return [id.first_name, id.last_name].filter(Boolean).join(' ').trim();
}

export function contactLines(profile) {
  const c = profile.contact || {};
  const lines = [];
  if (c.email) lines.push({ text: c.email, link: `mailto:${c.email}` });
  if (c.phone) lines.push({ text: c.phone });
  if (c.city) lines.push({ text: c.city });
  for (const l of c.links || []) if (l?.url) lines.push({ text: l.label || l.url, link: l.url });
  return lines;
}

const fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// Clé de tri d'une date « AAAA » ou « AAAA-MM » ; sans fin = en cours.
function ymKey(v, edge) {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(String(v || '')); // eslint-disable-line security/detect-unsafe-regex -- ancré, longueurs fixes
  if (!m) return edge === 'end' ? '9999-12' : '0000-00';
  return `${m[1]}-${m[2] || (edge === 'end' ? '12' : '01')}`;
}

// Plus récente d'abord : fin la plus tardive (en cours en tête), puis début.
export function byRecency(a, b) {
  return ymKey(b.end, 'end').localeCompare(ymKey(a.end, 'end')) || ymKey(b.start, 'start').localeCompare(ymKey(a.start, 'start'));
}

// Groupe de compétences du profil désigné par son nom FR ou EN.
export function profileGroup(profile, name) {
  const f = fold(name);
  return (profile.skills || []).find((g) => [g.group, g.group_en].some((x) => x && fold(x) === f)) || null;
}

export function groupTitle(profile, name, lang) {
  const g = profileGroup(profile, name);
  if (!g) return name;
  if (lang !== 'en') return g.group;
  return g.group_en || name;
}

const asInterest = (x) => (typeof x === 'string' ? { label_fr: x, label_en: null } : x || {});
export function profileInterest(profile, ref) {
  const f = fold(ref);
  return (profile.interests || []).map(asInterest).find((i) => [i.label_fr, i.label_en].some((x) => x && fold(x) === f)) || null;
}

// Libellé d'un centre d'intérêt du contenu ({ ref, label } ou chaîne).
export function interestLabel(profile, item, lang) {
  const it = typeof item === 'string' ? { ref: item, label: null } : item || {};
  if (it.label) return it.label;
  const p = profileInterest(profile, it.ref);
  if (!p) return it.ref || '';
  return (lang === 'en' ? p.label_en : p.label_fr) || it.ref;
}

// CV : sections ordonnées ; le gabarit B en déplace certaines dans la colonne
// latérale. Une référence inconnue est ignorée ici (la validation la refuse) :
// l'aperçu d'un contenu en cours de modification ne doit pas planter.
export function buildCvModel({ profile, content, lang, variant }) {
  const lab = labels(lang);
  const exps = new Map((profile.experiences || []).map((e) => [e.id, e]));
  const edus = new Map((profile.education || []).map((e) => [e.id, e]));
  const place = (e) => (lang === 'en' && e.location_en) || e.location;
  const entry = (src, x, title) => ({
    ref: x.ref,
    heading: pick(src, title, lang),
    sub: [src.employer || src.school, place(src)].filter(Boolean).join(' · '),
    meta: period(src.start, src.end, lang),
    bullets: x.bullets || [],
    start: src.start, end: src.end,
  });
  const experience = (content.experiences || []).filter((x) => exps.has(x.ref))
    .map((x) => entry(exps.get(x.ref), x, 'title')).sort(byRecency);
  const education = (content.education || []).filter((x) => edus.has(x.ref))
    .map((x) => entry(edus.get(x.ref), x, 'degree')).sort(byRecency);
  const languages = (profile.languages || []).map((l) => languageLine(l, lang))
    .map((l, i) => ({ ...l, i })).sort((a, b) => b.rank - a.rank || a.i - b.i)
    .map(({ name, level, text }) => ({ name, level, text }));
  const skills = (content.skills || []).map((g) => ({ title: groupTitle(profile, g.group, lang), items: g.items }));
  const interests = (content.interests || []).map((i) => interestLabel(profile, i, lang)).filter(Boolean);
  return {
    kind: 'cv', variant, lang,
    name: fullName(profile),
    headline: content.headline || '',
    contact: contactLines(profile),
    summary: content.summary || '',
    labels: lab,
    experience, education, skills, languages, interests,
  };
}

export function buildLetterModel({ profile, content, offer, lang, dateIso }) {
  const lab = labels(lang);
  const country = COUNTRY_NAMES[offer.country]?.[lang] || '';
  const recipient = [offer.company?.name, [offer.city, country].filter(Boolean).join(', ')].filter(Boolean);
  const ref = offer.reference ? `${lab.reference} ${offer.reference}` : '';
  return {
    kind: 'letter', variant: 'standard', lang,
    name: fullName(profile),
    contact: contactLines(profile),
    recipient,
    dateLine: lab.place(profile.contact?.city || '', longDate(dateIso, lang)),
    subject: [content.subject, ref].filter(Boolean).join(' — '),
    subjectLabel: lab.object,
    colon: lab.colon,
    salutation: content.salutation || '',
    paragraphs: content.paragraphs || [],
    closing: content.closing || '',
    signature: fullName(profile),
  };
}

// Texte brut d'un modèle : sert à la validation (le texte extrait du fichier
// rendu doit le contenir) et aux tests.
export function modelText(m) {
  if (m.kind === 'letter') {
    return [m.name, ...m.contact.map((c) => c.text), ...m.recipient, m.dateLine, m.subject, m.salutation, ...m.paragraphs, m.closing, m.signature].join('\n');
  }
  return [m.name, m.headline, ...m.contact.map((c) => c.text), m.summary,
    ...m.experience.flatMap((e) => [e.heading, e.sub, e.meta, ...e.bullets]),
    ...m.education.flatMap((e) => [e.heading, e.sub, e.meta, ...e.bullets]),
    ...m.skills.flatMap((s) => [s.title, ...s.items]), ...m.languages.map((l) => l.text), ...m.interests].join('\n');
}
