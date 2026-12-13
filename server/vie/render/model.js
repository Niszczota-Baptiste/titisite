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

import { languageLine, languageSentence } from '../languages.js';
import { normalizeStyle } from './style.js';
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
    // Titres des gabarits, mot pour mot ceux de mes deux modèles.
    a: { contact: 'Coordonnées', languages: 'Langues', interests: 'Intérêts', engagements: 'Engagements associatifs', profile: 'Profil', skills: 'Compétences principales', experience: 'Expériences professionnelles', education: 'Formation' },
    b: { profile: 'Profil', experience: 'Expériences professionnelles', education: 'Formation', langSkills: 'Langues et compétences', interests: 'Intérêts' },
    presentA: 'aujourd’hui', presentB: 'à ce jour', sep: ' ; ',
    born: (word, date) => `${word.charAt(0).toUpperCase()}${word.slice(1)} le ${date}`,
  },
  en: {
    profile: 'Profile', experience: 'Professional experience', education: 'Education', skills: 'Skills',
    languages: 'Languages', interests: 'Interests', contact: 'Contact', present: 'present',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    short: { profile: 'Profile', experience: 'Experience', education: 'Education', skills: 'Skills', languages: 'Languages', interests: 'Interests' },
    reference: 'Ref.', object: 'Subject', colon: ': ', place: (city, date) => `${city ? `${city}, ` : ''}${date}`,
    longMonths: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    a: { contact: 'Contact', languages: 'Languages', interests: 'Interests', engagements: 'Volunteering', profile: 'Profile', skills: 'Key skills', experience: 'Professional experience', education: 'Education' },
    b: { profile: 'Profile', experience: 'Professional experience', education: 'Education', langSkills: 'Languages and skills', interests: 'Interests' },
    presentA: 'present', presentB: 'present', sep: '; ',
    born: (_word, date) => `Born ${date}`,
  },
};
export const COUNTRY_NAMES = { JP: { fr: 'Japon', en: 'Japan' }, KR: { fr: 'Corée du Sud', en: 'South Korea' } };

export function labels(lang) { return lang === 'en' ? L.en : L.fr; }

const cap = (x) => (x ? `${x.charAt(0).toUpperCase()}${x.slice(1)}` : x);
function parts(v) {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(String(v || '')); // eslint-disable-line security/detect-unsafe-regex -- ancré, longueurs fixes : linéaire
  return m ? { y: m[1], m: m[2] ? Number(m[2]) : null } : null;
}

// Période, comme dans mes modèles : « Avr. 2026 - aujourd’hui », « Oct. 2025 -
// mars 2026 », « Janv. - sept. 2025 » (même année : une seule fois),
// « 2019 - 2024 ». `present` : mot de la période en cours (gabarit B :
// « à ce jour »).
export function period(start, end, lang, { present } = {}) {
  const lab = labels(lang);
  const mon = (p) => (p.m ? lab.months[p.m - 1] : null);
  const a = parts(start);
  const b = end ? parts(end) : null;
  const fmt = (p) => [mon(p), p.y].filter(Boolean).join(' ');
  if (!a) return b ? cap(fmt(b)) : '';
  if (!end) return `${cap(fmt(a))} - ${present || lab.presentA}`;
  if (!b) return cap(fmt(a));
  if (a.y === b.y && a.m && b.m) return a.m === b.m ? cap(fmt(a)) : `${cap(mon(a))} - ${fmt(b)}`;
  if (a.y === b.y && !a.m && !b.m) return a.y;
  return `${cap(fmt(a))} - ${fmt(b)}`;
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

// Description d'une formation, en un paragraphe comme dans mes modèles : le
// diplôme (fait du profil), puis les puces du contenu. Une puce qui commence
// par une minuscule prolonge le diplôme (« Semestre d'échange : bases de
// données… ») ; sinon elle forme une nouvelle phrase.
function eduText(degree, bullets, lang) {
  const end = (x) => (/[.!?…]$/.test(x) ? x : `${x}.`);
  let out = String(degree || '').trim();
  for (const raw of bullets || []) {
    const b = String(raw || '').trim();
    if (!b) continue;
    if (!out) out = b;
    else if (/^\p{Ll}/u.test(b)) out = `${out.replace(/[.;:]$/, '')}${lang === 'en' ? ': ' : ' : '}${b}`;
    else out = `${end(out)} ${b}`;
  }
  return out ? end(out) : '';
}

const city = (place) => String(place || '').split(',')[0].trim();
const upper = (x) => String(x || '').toLocaleUpperCase('fr-FR');

// Champs imprimés par le site, avec repli sur l'autre langue SEULEMENT pour le
// français : un CV anglais n'imprime pas un libellé resté en français — il
// l'omet, et la validation le signale (`profile_untranslated`).
const inLang = (obj, base, lang) => (lang === 'en' ? obj?.[`${base}_en`] || '' : obj?.[`${base}_fr`] || obj?.[`${base}_en`] || '');

// Ce qui, dans le profil, n'a pas de version anglaise et serait donc omis du
// CV anglais, avec les gabarits qui l'impriment.
export function untranslatedProfile(profile) {
  const out = [];
  const c = profile.contact || {};
  const id = profile.identity || {};
  if (c.license_fr && !c.license_en) out.push({ field: 'contact.license_en', variants: ['model_a', 'model_b'] });
  if (id.show_personal && id.nationality_fr && !id.nationality_en) out.push({ field: 'identity.nationality_en', variants: ['model_b'] });
  for (const e of (profile.engagements || []).slice(0, 3)) {
    if (e.role_fr && !e.role_en) out.push({ field: `engagements.${e.id}.role_en`, variants: ['model_a'] });
    if (e.description_fr && !e.description_en) out.push({ field: `engagements.${e.id}.description_en`, variants: ['model_a'] });
  }
  return out;
}

// CV : tout ce qu'imprime l'un ou l'autre gabarit. Une référence inconnue est
// ignorée ici (la validation la refuse) : l'aperçu d'un contenu en cours de
// modification ne doit pas planter.
export function buildCvModel({ profile, content, lang, variant }) {
  const lab = labels(lang);
  const isB = variant === 'model_b';
  // Style de la version (couleur, ordre, sections masquées, photo, taille). Une
  // section masquée n'est pas dans le modèle : ni imprimée, ni comptée dans les
  // mots-clés présents.
  const style = normalizeStyle(content.style, variant);
  const shown = (key) => !style.hidden.includes(key);
  const id = profile.identity || {};
  const c = profile.contact || {};
  const exps = new Map((profile.experiences || []).map((e) => [e.id, e]));
  const edus = new Map((profile.education || []).map((e) => [e.id, e]));
  const place = (e) => (lang === 'en' && e.location_en) || e.location || '';
  const present = isB ? lab.presentB : lab.presentA;
  const experience = (content.experiences || []).filter((x) => exps.has(x.ref)).map((x) => {
    const src = exps.get(x.ref);
    return {
      ref: x.ref, title: pick(src, 'title', lang), employer: src.employer || '', location: place(src), city: city(place(src)),
      heading: pick(src, 'title', lang), sub: [src.employer, place(src)].filter(Boolean).join(' · '),
      meta: period(src.start, src.end, lang, { present }), bullets: x.bullets || [], start: src.start, end: src.end,
    };
  }).sort(byRecency);
  const education = (content.education || []).filter((x) => edus.has(x.ref)).map((x) => {
    const src = edus.get(x.ref);
    const degree = pick(src, 'degree', lang);
    return {
      ref: x.ref, school: src.school || '', degree, location: place(src), city: city(place(src)),
      heading: degree, sub: [src.school, place(src)].filter(Boolean).join(' · '),
      meta: period(src.start, src.end, lang, { present }), bullets: x.bullets || [],
      description: eduText(degree, x.bullets, lang), start: src.start, end: src.end,
    };
  }).sort(byRecency);
  const ordered = (profile.languages || []).map((l, i) => ({ l, line: languageLine(l, lang), i }))
    .sort((a, b) => b.line.rank - a.line.rank || a.i - b.i);
  const languages = ordered.map(({ line: { name, level, text } }) => ({ name, level, text }));
  const skills = (content.skills || []).map((g) => ({ title: groupTitle(profile, g.group, lang), items: g.items }));
  const interests = (content.interests || []).map((i) => interestLabel(profile, i, lang)).filter(Boolean);
  const engagements = (profile.engagements || []).map((e) => ({
    role: inLang(e, 'role', lang), org: e.org || '', description: inLang(e, 'description', lang),
  })).filter((e) => e.role && e.org).slice(0, 3);
  const cityLine = [c.postcode, c.city].filter(Boolean).join(' ');
  const address = c.address ? [c.address, cityLine].filter(Boolean) : [cityLine].filter(Boolean);
  const born = id.birth_date ? lab.born(id.born_fr || 'né', longDate(id.birth_date, lang)) : '';
  const personal = id.show_personal ? [inLang(id, 'nationality', lang), born].filter(Boolean).join(lab.sep) : '';
  const links = (c.links || []).filter((l) => l?.url).map((l) => ({ text: l.label || l.url, link: l.url }));
  const first = id.first_name || '';
  const last = id.last_name || '';
  const headline = content.headline || '';
  // Les formes réellement imprimées du nom et de l'accroche : la vérification
  // du fichier rendu les cherche dans son texte.
  const verify = isB ? [upper(`${last} ${first}`), headline] : [upper(last), first, upper(headline)];
  return {
    kind: 'cv', variant, lang,
    name: fullName(profile), first_name: first, last_name: last,
    headline, subtitle: isB ? '' : content.subtitle || '',
    photo: id.photo_id && id.show_photo !== false && style.photo ? { id: id.photo_id } : null,
    address, email: c.email || '', phone: c.phone || '', links, license: inLang(c, 'license', lang), personal,
    contact: contactLines(profile),
    summary: content.summary || '',
    labels: lab,
    style,
    experience,
    education: shown('education') ? education : [],
    skills: shown('skills') ? skills : [],
    languages: shown('languages') ? languages : [],
    languageSentence: shown('languages') ? languageSentence(ordered.map((x) => x.l), lang) : '',
    interests: shown('interests') ? interests : [],
    engagements: isB || !shown('engagements') ? [] : engagements,
    verify: verify.filter(Boolean),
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
  return [m.name, ...(m.verify || []), m.headline, m.subtitle, ...m.contact.map((c) => c.text), ...(m.address || []), m.license, m.personal, m.summary,
    ...m.experience.flatMap((e) => [e.heading, e.sub, e.meta, ...e.bullets]),
    ...m.education.flatMap((e) => [e.heading, e.sub, e.meta, e.description]),
    ...m.skills.flatMap((s) => [s.title, ...s.items]), ...m.languages.map((l) => l.text), m.languageSentence, ...m.interests,
    ...(m.engagements || []).flatMap((e) => [e.role, e.org, e.description])].filter(Boolean).join('\n');
}
