// Titre d'une section du site, accordé au nombre d'éléments qu'elle montre :
// « Expériences » dès qu'il y en a deux, « Formation » s'il n'y en a qu'une,
// « Diplôme & certifications » pour un diplôme et deux certifications…
// Utilisé partout où le nom d'une section s'affiche (titre, grande carte, barre,
// menu mobile, recherche) pour qu'il soit le même partout.
// `t` = la fonction de traduction du site, `data` = le contenu (useContent).

const isDiploma = (c) => !!c && c.kind === 'diplome';

export function sectionTitle(t, id, data) {
  const d = data || {};
  const n = (k) => (Array.isArray(d[k]) ? d[k].length : 0);
  switch (id) {
    case 'experience': return t(n('experience') > 1 ? 'experienceMany' : 'experience');
    case 'education': return t(n('education') > 1 ? 'educationMany' : 'education');
    // « Photographies » reste le nom du domaine quand la galerie est vide.
    case 'photos': return t(n('photos') === 1 ? 'photosOne' : 'photos');
    case 'certifications': {
      const list = Array.isArray(d.certifications) ? d.certifications : [];
      const dip = list.filter(isDiploma).length;
      const cert = list.length - dip;
      const parts = [];
      if (dip) parts.push(t(dip > 1 ? 'certTDiplN' : 'certTDipl1'));
      if (cert) {
        const c = t(cert > 1 ? 'certTCertN' : 'certTCert1');
        // « Diplôme & certifications » : minuscule après le premier mot
        parts.push(parts.length ? c.charAt(0).toLocaleLowerCase() + c.slice(1) : c);
      }
      return parts.length ? parts.join(t('certTJoin')) : t('certifications');
    }
    default: return t(id);
  }
}
