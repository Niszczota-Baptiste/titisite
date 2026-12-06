#!/usr/bin/env node
// Client de la veille V.I.E. → site (contrat vie-runner/1, docs/vie.md).
//
// Ce script NE CHERCHE RIEN et n'appelle aucun modèle : la recherche
// quotidienne reste celle de la veille Claude existante. Il ne fait que
// transmettre au site ce qu'elle a retenu, avec un jeton de service dédié.
//
//   VIE_BASE_URL=https://baptiste-niszczota.com
//   VIE_RUNNER_TOKEN=vie_run_…            (ou VIE_RUNNER_TOKEN_FILE=/chemin)
//
//   node scripts/vie-runner.mjs context                       → JSON (profil validé sans coordonnées, offres connues)
//   node scripts/vie-runner.mjs original <id> <fichier>       → télécharge un original (lecture)
//   node scripts/vie-runner.mjs run-start [couverture.json]   → affiche run_id
//   node scripts/vie-runner.mjs import <offres.json> [--run <run_id>]
//   node scripts/vie-runner.mjs check <offer_id> <open|closed|expired|unverified|failed>
//   node scripts/vie-runner.mjs generate <offer_id> <contenu.json>
//   node scripts/vie-runner.mjs profile-draft <profil.json>
//   node scripts/vie-runner.mjs run-finish <run_id> <completed|partial|failed> [couverture.json]
//
// Chaque écriture porte une clé d'idempotence dérivée de son contenu : relancer
// le script après une coupure ne crée ni doublon ni seconde notification.
// Le jeton n'est jamais affiché ni écrit dans un journal.

import crypto from 'node:crypto';
import fs from 'node:fs';

function fail(msg, code = 1) {
  process.stderr.write(`vie-runner : ${msg}\n`);
  process.exit(code);
}

function config() {
  const base = process.env.VIE_BASE_URL || '';
  let u;
  try { u = new URL(base); } catch { fail('VIE_BASE_URL manquante ou invalide.'); }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !local) fail('VIE_BASE_URL doit être en https.');
  let token = process.env.VIE_RUNNER_TOKEN || '';
  if (!token && process.env.VIE_RUNNER_TOKEN_FILE) token = fs.readFileSync(process.env.VIE_RUNNER_TOKEN_FILE, 'utf8').trim();
  if (!token.startsWith('vie_run_')) fail('Jeton de veille manquant (VIE_RUNNER_TOKEN ou VIE_RUNNER_TOKEN_FILE).');
  return { base: u.origin, token };
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fail(`lecture de ${file} impossible (${e.message}).`);
  }
}

const keyFor = (...parts) => `cli-${crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 48)}`;

async function call(cfg, method, path, body, { idem, raw = false } = {}) {
  const headers = { authorization: `Bearer ${cfg.token}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (idem) headers['idempotency-key'] = idem;
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(`${cfg.base}/api/vie/runner${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
      if (res.status >= 500 || res.status === 429) throw Object.assign(new Error(`HTTP ${res.status}`), { retry: true });
      if (raw) return res;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return fail(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`, 2);
      return data;
    } catch (e) {
      lastErr = e;
      if (e.retry === false) break;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  return fail(`${method} ${path} : ${lastErr?.message}`, 3);
}

const out = (v) => process.stdout.write(`${JSON.stringify(v, null, 2)}\n`);

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h') {
    process.stdout.write(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
    return;
  }
  const cfg = config();
  switch (cmd) {
    case 'context':
      return out(await call(cfg, 'GET', '/context'));
    case 'original': {
      const [id, file] = args;
      if (!/^\d+$/.test(id || '') || !file) fail('usage : original <id> <fichier>');
      const res = await call(cfg, 'GET', `/templates/${id}/file`, undefined, { raw: true });
      if (!res.ok) fail(`original ${id} → ${res.status}`, 2);
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()), { mode: 0o600 });
      return out({ saved: file });
    }
    case 'run-start': {
      const coverage = args[0] ? readJson(args[0]) : {};
      return out(await call(cfg, 'POST', '/runs', { coverage }, { idem: keyFor('run', new Date().toISOString().slice(0, 13), coverage) }));
    }
    case 'run-finish': {
      const [runId, status, covFile] = args;
      if (!runId || !status) fail('usage : run-finish <run_id> <completed|partial|failed> [couverture.json]');
      const coverage = covFile ? readJson(covFile) : {};
      return out(await call(cfg, 'PATCH', `/runs/${encodeURIComponent(runId)}`, { status, coverage }, { idem: keyFor('finish', runId, status, coverage) }));
    }
    case 'import': {
      const file = args[0];
      const runIdx = args.indexOf('--run');
      const runId = runIdx >= 0 ? args[runIdx + 1] : undefined;
      if (!file) fail('usage : import <offres.json> [--run <run_id>]');
      const data = readJson(file);
      const list = Array.isArray(data) ? data : [data];
      const results = [];
      for (const offer of list) {
        const body = runId ? { ...offer, run_id: runId } : offer;
        // Clé = contenu de l'offre : un rejeu exact est reconnu ; une offre
        // mise à jour passe (le serveur la reconnaît à sa référence).
        results.push(await call(cfg, 'POST', '/offers', body, { idem: keyFor('offer', offer) }));
      }
      return out(results);
    }
    case 'check': {
      const [offerId, state] = args;
      if (!offerId || !state) fail('usage : check <offer_id> <open|closed|expired|unverified|failed>');
      const body = state === 'failed' ? { check_ok: false } : { check_ok: true, availability: state };
      const day = new Date().toISOString().slice(0, 10);
      return out(await call(cfg, 'POST', `/offers/${encodeURIComponent(offerId)}/check`, { ...body, consulted_at: new Date().toISOString() }, { idem: keyFor('check', offerId, state, day) }));
    }
    case 'generate': {
      const [offerId, file] = args;
      if (!offerId || !file) fail('usage : generate <offer_id> <contenu.json>');
      const content = readJson(file);
      return out(await call(cfg, 'POST', `/offers/${encodeURIComponent(offerId)}/generations`, content, { idem: keyFor('gen', offerId, content) }));
    }
    case 'profile-draft': {
      const data = readJson(args[0] || fail('usage : profile-draft <profil.json>'));
      const body = data.data ? data : { data };
      return out(await call(cfg, 'PUT', '/profile-draft', body, { idem: keyFor('profile', body) }));
    }
    default:
      return fail(`commande inconnue : ${cmd} (voir --help)`);
  }
}

main();
