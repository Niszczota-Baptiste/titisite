// Le document « Ma vision » (GET /api/settings/writing-vision), chargé une
// seule fois et partagé : la carte de la section Écriture, la citation de
// l'accueil et celle de « Mon parcours » lisent la même source, si bien
// qu'une citation modifiée dans l'admin change partout.
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { fillVisionDoc } from './vision';

let cache = null;      // document complété (fillVisionDoc), ou null avant réponse
let pending = null;
const subs = new Set();

function publish(doc) {
  cache = fillVisionDoc(doc);
  subs.forEach((f) => f(cache));
}

function load() {
  if (cache || pending) return;
  pending = api.writingVision()
    .then((r) => publish(r && r.vision))
    // Hors ligne ou erreur : les textes par défaut, plutôt qu'une carte vide.
    .catch(() => publish(null))
    .finally(() => { pending = null; });
}

// Renvoie { doc, ready } : `doc` est toujours complet (défauts tant que la
// réponse n'est pas arrivée), `ready` dit si c'est la version enregistrée.
export function useVisionDoc() {
  const [doc, setDoc] = useState(cache);
  useEffect(() => {
    subs.add(setDoc);
    if (cache) setDoc(cache); else load();
    return () => { subs.delete(setDoc); };
  }, []);
  return { doc: doc || fillVisionDoc(null), ready: !!doc };
}

// Après un enregistrement dans l'admin : le site (même onglet) suit aussitôt.
export function setVisionCache(doc) { publish(doc); }

// La citation seule, par langue ({ fr, en, ko }) — pour `tx()`.
export function useVisionQuote() {
  const { doc } = useVisionDoc();
  return Object.fromEntries(Object.entries(doc.text).map(([l, t]) => [l, t.quote]));
}
