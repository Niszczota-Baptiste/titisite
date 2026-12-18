import { Router } from 'express';
import { requireAuth, requireRole } from '../auth.js';
import { db } from '../db.js';
import { DEFAULT_PUBLIC_SECTIONS, normalizeSections } from '../settings/sections.js';
import { normalizeVision } from '../settings/vision.js';

export const settingsRouter = Router();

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
