// Arbre des livres d'un univers, tel que /api/ecriture/:project le renvoie
// (chaque entrée porte chapterCount, childCount et ses sous-livres). Sert à
// mener le lecteur droit au texte : « Commencer la lecture » vise le premier
// livre qui a quelque chose à lire, « Reprendre » le dernier ouvert.

// Une entrée se lit si elle a des chapitres, ou un texte sans sous-livres
// (une saga qui ne fait que regrouper ses tomes ne se « lit » pas).
export function isReadable(e) {
  if (!e) return false;
  if ((e.chapterCount || 0) > 0) return true;
  const text = e.hasContent ?? !!(e.content && String(e.content).trim());
  return text && !(e.childCount > 0);
}

// Premier livre lisible, en profondeur d'abord, dans l'ordre de l'auteur.
export function firstReadable(list) {
  for (const e of list || []) {
    if (isReadable(e)) return e;
    const d = firstReadable(e.children);
    if (d) return d;
  }
  return null;
}

// Liste à plat avec la profondeur, pour afficher l'arbre en lignes.
export function flattenBooks(list, maxDepth = 2, depth = 0, out = []) {
  for (const e of list || []) {
    out.push({ entry: e, depth });
    if (depth < maxDepth) flattenBooks(e.children, maxDepth, depth + 1, out);
  }
  return out;
}

// Dernier livre ouvert dans cet univers (position enregistrée par le lecteur
// sous `titisite-reader-pos:<univers>/<livre>`), ou null.
export function lastRead(projectSlug, list) {
  if (typeof localStorage === 'undefined') return null;
  let best = null;
  for (const { entry } of flattenBooks(list, 6)) {
    try {
      const saved = JSON.parse(localStorage.getItem(`titisite-reader-pos:${projectSlug}/${entry.slug}`) || 'null');
      if (saved?.ts && (!best || saved.ts > best.ts)) best = { entry, ts: saved.ts };
    } catch { /* entrée illisible : ignorée */ }
  }
  return best?.entry || null;
}
