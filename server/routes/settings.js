import { Router } from 'express';
import { requireAuth, requireRole } from '../auth.js';
import { db } from '../db.js';
import { normalizeVision } from '../settings/vision.js';

export const settingsRouter = Router();

// Default section list for the public homepage. "hero" is implicit and always
// rendered first; the rest is reorderable + can be hidden.
export const DEFAULT_PUBLIC_SECTIONS = [
  { id: 'projects',   visible: true },
  { id: 'ecriture',   visible: true },
  { id: 'photos',     visible: true },
  { id: 'music',      visible: true },
  { id: 'about',      visible: true },
  { id: 'education',  visible: true },
  { id: 'experience', visible: true },
  { id: 'current',    visible: true },
  { id: 'contact',    visible: true },
];

const ALLOWED_IDS = new Set(DEFAULT_PUBLIC_SECTIONS.map((s) => s.id));

function readKey(key) {
  const row = db.prepare(`SELECT value FROM site_settings WHERE key = ?`).get(key);
  if (!row) return null;
  try { return JSON.parse(row.value); } catch { return null; }
}

function writeKey(key, value) {
  db.prepare(`
    INSERT INTO site_settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%s','now')
  `).run(key, JSON.stringify(value));
}

function normalizeSections(input) {
  if (!Array.isArray(input)) return null;
  const seen = new Set();
  const out = [];
  for (const s of input) {
    if (!s || typeof s !== 'object') continue;
    const id = String(s.id || '');
    if (!ALLOWED_IDS.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, visible: !!s.visible });
  }
  // A section the stored list doesn't know yet (added to the site after the
  // admin last saved, e.g. « ecriture ») is never dropped: it is inserted right
  // after its predecessor in the default order, with its default visibility.
  DEFAULT_PUBLIC_SECTIONS.forEach((def, i) => {
    if (seen.has(def.id)) return;
    let at = 0;
    for (let k = i - 1; k >= 0; k--) {
      const j = out.findIndex((s) => s.id === DEFAULT_PUBLIC_SECTIONS[k].id);
      if (j !== -1) { at = j + 1; break; }
    }
    out.splice(at, 0, { id: def.id, visible: def.visible });
    seen.add(def.id);
  });
  return out;
}

// Public read: anyone (the public site needs this to render in the right order)
settingsRouter.get('/public-sections', (_req, res) => {
  const stored = readKey('public_sections');
  const sections = normalizeSections(stored) || DEFAULT_PUBLIC_SECTIONS.slice();
  res.json({ sections });
});

// Admin write
settingsRouter.put(
  '/public-sections',
  requireAuth,
  requireRole('admin'),
  (req, res) => {
    const sections = normalizeSections(req.body?.sections);
    if (!sections) return res.status(400).json({ error: 'invalid_sections' });
    writeKey('public_sections', sections);
    res.json({ sections });
  },
);

// « Ma vision » (section Écriture) : design de la carte + textes FR/EN/KO.
// Lecture publique (le site la rend) ; `vision: null` = rien d'enregistré,
// le site garde alors ses textes par défaut.
settingsRouter.get('/writing-vision', (_req, res) => {
  const stored = readKey('writing_vision');
  res.json({ vision: stored ? normalizeVision(stored) : null });
});

settingsRouter.put(
  '/writing-vision',
  requireAuth,
  requireRole('admin'),
  (req, res) => {
    const vision = normalizeVision(req.body?.vision);
    if (!vision) return res.status(400).json({ error: 'invalid_vision' });
    writeKey('writing_vision', vision);
    res.json({ vision });
  },
);

// Revenir aux textes et au design par défaut.
settingsRouter.delete(
  '/writing-vision',
  requireAuth,
  requireRole('admin'),
  (_req, res) => {
    db.prepare(`DELETE FROM site_settings WHERE key = ?`).run('writing_vision');
    res.json({ vision: null });
  },
);
