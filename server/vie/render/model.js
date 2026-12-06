// Modèle de document commun aux rendus Word et PDF.
//
// Les FAITS (employeur, intitulé, dates, diplôme, école, niveaux de langue,
// coordonnées) viennent UNIQUEMENT du profil validé et de l'offre ; le contenu
// adapté par l'automatisation n'apporte que l'accroche, le résumé, l'ordre,
// les puces reformulées et les paragraphes de lettre. Les coordonnées sont
// injectées ici, jamais envoyées au modèle.

export const GABARITS = {
  model_a: { id: 'A', version: 1, label: 'Modèle A — une colonne' },
  model_b: { id: 'B', version: 1, label: 'Modèle B — deux colonnes' },
  standard: { id: 'L', version: 1, label: 'Lettre standard' },
};

const L = {
  fr: {
    profile: 'Profil', experience: 'Expérience professionnelle', education: 'Formation', skills: 'Compétences',
    languages: 'Langues', interests: 'Centres d\'intérêt', contact: 'Contact', present: 'aujourd\'hui',
    months: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
    short: { profile: 'Profil', experience: 'Expérience', education: 'Formation', skills: 'Compétences', languages: 'Langues', interests: 'Intérêts' },
    reference: 'Réf.', object: 'Objet', place: (city, date) => `${city ? `${city}, le ` : 'Le '}${date}`,
    longMonths: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  },
  en: {
    profile: 'Profile', experience: 'Professional experience', education: 'Education', skills: 'Skills',
    languages: 'Languages', interests: 'Interests', contact: 'Contact', present: 'present',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    short: { profile: 'Profile', experience: 'Experience', education: 'Education', skills: 'Skills', languages: 'Languages', interests: 'Interests' },
    reference: 'Ref.', object: 'Subject', place: (city, date) => `${city ? `${city}, ` : ''}${date}`,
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

// CV : sections ordonnées ; le gabarit B en déplace certaines dans la colonne
// latérale.
export function buildCvModel({ profile, content, lang, variant }) {
  const lab = labels(lang);
  const exps = new Map((profile.experiences || []).map((e) => [e.id, e]));
  const edus = new Map((profile.education || []).map((e) => [e.id, e]));
  const experience = (content.experiences || []).map((x) => {
    const e = exps.get(x.ref);
    return {
      heading: pick(e, 'title', lang),
      sub: [e.employer, e.location].filter(Boolean).join(' · '),
      meta: period(e.start, e.end, lang),
      bullets: x.bullets || [],
    };
  });
  const education = (content.education || []).map((x) => {
    const e = edus.get(x.ref);
    return {
      heading: pick(e, 'degree', lang),
      sub: [e.school, e.location].filter(Boolean).join(' · '),
      meta: period(e.start, e.end, lang),
      bullets: x.bullets || [],
    };
  });
  const langs = (profile.languages || []).map((l) => ({
    text: `${pick(l, 'label', lang) || l.code} — ${l.level || ''}${l.evidence ? ` (${l.evidence})` : ''}`.replace(/ — $/, ''),
  }));
  const skills = (content.skills || []).map((g) => ({ title: g.group, items: g.items }));
  const interests = (content.interests || []).filter(Boolean);
  return {
    kind: 'cv', variant, lang,
    name: fullName(profile),
    headline: content.headline || '',
    contact: contactLines(profile),
    summary: content.summary || '',
    labels: lab,
    experience, education, skills, languages: langs, interests,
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
