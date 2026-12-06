#!/usr/bin/env node
// Convertisseur Pages natif pour Mes V.I.E. — à lancer sur MON Mac, avec Pages.
//
// Il prend les .docx prêts sur le site, les fait ouvrir et ENREGISTRER par
// Pages, puis renvoie le vrai document .pages. Il ne renomme jamais un .docx :
// le site vérifie le paquet reçu (Index/Document.iwa) et refuse un faux.
// Aucun service en ligne, aucun compte iCloud n'est utilisé.
//
// Configuration :
//   VIE_BASE_URL=https://baptiste-niszczota.com
//   Jeton « convertisseur » (Réglages → Accès de service), au choix :
//     - dans le trousseau macOS (recommandé) :
//         security add-generic-password -a "$USER" -s titisite-vie-converter -w 'vie_cvt_…'
//     - ou VIE_CONVERTER_TOKEN dans l'environnement.
//
// Lancement :
//   node scripts/vie-pages-converter.mjs            (une passe, pour launchd)
//   node scripts/vie-pages-converter.mjs --loop     (passe toutes les 5 min)
//   node scripts/vie-pages-converter.mjs --check    (vérifie la configuration)
//
// Procédure complète et agent launchd : docs/vie.md#pages.

import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readZip, zipBuffers } from '../server/vie/render/zip.js';

const run = promisify(execFile);
const log = (m) => process.stdout.write(`[${new Date().toISOString()}] ${m}\n`);

// Script JXA passé à osascript : les chemins arrivent en ARGUMENTS, jamais
// insérés dans le texte du script (aucune injection possible par un nom).
const JXA = `
function run(argv) {
  var pages = Application('Pages');
  var doc = pages.open(Path(argv[0]));
  try {
    doc.save({ in: Path(argv[1]) });
  } finally {
    doc.close({ saving: 'no' });
  }
  return 'ok';
}
`;

async function token() {
  if (process.env.VIE_CONVERTER_TOKEN) return process.env.VIE_CONVERTER_TOKEN.trim();
  try {
    const { stdout } = await run('/usr/bin/security', ['find-generic-password', '-s', 'titisite-vie-converter', '-w']);
    return stdout.trim();
  } catch {
    return '';
  }
}

function base() {
  let u;
  try { u = new URL(process.env.VIE_BASE_URL || ''); } catch { throw new Error('VIE_BASE_URL manquante ou invalide'); }
  if (u.protocol !== 'https:' && u.hostname !== 'localhost') throw new Error('VIE_BASE_URL doit être en https');
  return u.origin;
}

async function api(cfg, method, p, { body, raw, headers = {} } = {}) {
  const res = await fetch(`${cfg.base}/api/vie/converter${p}`, {
    method,
    headers: { authorization: `Bearer ${cfg.token}`, ...(body && !Buffer.isBuffer(body) ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : (Buffer.isBuffer(body) ? body : JSON.stringify(body)),
    signal: AbortSignal.timeout(120_000),
  });
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`${method} ${p} → ${res.status} ${data.error || ''}`), { status: res.status });
  return data;
}

// Pages enregistre soit un fichier unique (archive), soit un paquet (dossier).
// Un paquet est zippé tel quel : c'est exactement le format « fichier unique ».
function packageBytes(p) {
  const st = fs.statSync(p);
  if (st.isFile()) return fs.readFileSync(p);
  const entries = [];
  const walk = (dir, rel) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const r = rel ? `${rel}/${name}` : name;
      if (fs.statSync(full).isDirectory()) walk(full, r);
      else entries.push({ name: r, data: fs.readFileSync(full), store: true });
    }
  };
  walk(p, '');
  return zipBuffers(entries);
}

function looksLikePages(buf) {
  try {
    const z = readZip(buf, { maxEntries: 5000, maxTotal: 400 * 1024 * 1024, maxRatio: 400 });
    return !z.has('word/document.xml') && (z.has('Index/Document.iwa') || z.has('Index.zip'));
  } catch {
    return false;
  }
}

async function convertOne(cfg, job, tmp) {
  const src = path.join(tmp, `${job.job_id}.docx`);
  const dst = path.join(tmp, `${job.job_id}.pages`);
  const res = await api(cfg, 'GET', `/jobs/${job.job_id}/source`, { raw: true });
  if (!res.ok) throw new Error(`source ${res.status}`);
  const docx = Buffer.from(await res.arrayBuffer());
  if (crypto.createHash('sha256').update(docx).digest('hex') !== job.source_sha256) throw new Error('empreinte du .docx inattendue');
  fs.writeFileSync(src, docx, { mode: 0o600 });
  await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', JXA, src, dst], { timeout: 180_000 });
  const pages = packageBytes(dst);
  if (!looksLikePages(pages)) throw new Error('Pages n\'a pas produit un document .pages');
  const sha = crypto.createHash('sha256').update(pages).digest('hex');
  await api(cfg, 'PUT', `/jobs/${job.job_id}/result`, { body: pages, headers: { 'content-type': 'application/octet-stream', 'x-content-sha256': sha } });
  log(`prêt : ${job.file_name}`);
}

async function pass(cfg) {
  const { jobs } = await api(cfg, 'POST', '/jobs/claim', { body: { max: 4 } });
  if (!jobs.length) { log('rien à convertir'); return; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vie-pages-'));
  try {
    for (const job of jobs) {
      try {
        await convertOne(cfg, job, tmp);
      } catch (e) {
        log(`échec : ${job.file_name} — ${e.message}`);
        await api(cfg, 'POST', `/jobs/${job.job_id}/fail`, { body: { reason: String(e.message).slice(0, 100) } }).catch(() => {});
      }
    }
  } finally {
    // Les CV ne restent pas sur le disque du Mac après la conversion.
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (process.platform !== 'darwin' && !args.has('--check')) throw new Error('ce convertisseur ne tourne que sur macOS, avec Pages installé');
  const cfg = { base: base(), token: await token() };
  if (!cfg.token.startsWith('vie_cvt_')) throw new Error('jeton « convertisseur » introuvable (trousseau ou VIE_CONVERTER_TOKEN)');
  if (args.has('--check')) {
    // Simple ping : ne réserve aucune tâche.
    const r = await api(cfg, 'GET', '/ping').catch((e) => ({ error: e.message }));
    log(r.error ? `connexion refusée : ${r.error}` : 'connexion au site : OK');
    if (process.platform === 'darwin') {
      const ok = fs.existsSync('/Applications/Pages.app');
      log(ok ? 'Pages : installé' : 'Pages : introuvable dans /Applications');
    }
    return;
  }
  if (!args.has('--loop')) { await pass(cfg); return; }
  for (;;) {
    await pass(cfg).catch((e) => log(`passe interrompue : ${e.message}`));
    await new Promise((r) => setTimeout(r, 5 * 60_000));
  }
}

main().catch((e) => { process.stderr.write(`vie-pages-converter : ${e.message}\n`); process.exit(1); });
