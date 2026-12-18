import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { firstReadable, flattenBooks, isReadable } from '../src/components/writing/tree.js';

// « Commencer la lecture » et la liste à plat des tomes reposent sur ces
// fonctions : une saga qui ne fait que regrouper ses livres ne se lit pas,
// son premier tome si.
const book = (slug, extra = {}) => ({ slug, title: slug, chapterCount: 0, childCount: 0, children: [], ...extra });

describe('arbre des livres', () => {
  it('une saga sans chapitres renvoie à son premier tome lisible', () => {
    const tome1 = book('livre-1', { chapterCount: 3 });
    const saga = book('saga', { childCount: 2, children: [book('prologue-vide'), tome1], hasContent: true });
    assert.equal(isReadable(saga), false);
    assert.equal(firstReadable([saga]), tome1);
  });

  it('un texte seul (sans chapitres ni tomes) se lit', () => {
    const nouvelle = book('nouvelle', { content: 'Il était une fois.' });
    assert.equal(isReadable(nouvelle), true);
    assert.equal(firstReadable([book('vide'), nouvelle]), nouvelle);
  });

  it('rien à lire → null', () => {
    assert.equal(firstReadable([book('a'), book('b')]), null);
    assert.equal(firstReadable(undefined), null);
  });

  it('aplatit dans l’ordre avec la profondeur, en s’arrêtant à maxDepth', () => {
    const tree = [book('saga', { children: [book('t1', { children: [book('partie')] }), book('t2')] }), book('seul')];
    assert.deepEqual(flattenBooks(tree, 1).map(({ entry, depth }) => `${entry.slug}@${depth}`), ['saga@0', 't1@1', 't2@1', 'seul@0']);
    assert.deepEqual(flattenBooks(tree, 2).map(({ entry }) => entry.slug), ['saga', 't1', 'partie', 't2', 'seul']);
  });
});
