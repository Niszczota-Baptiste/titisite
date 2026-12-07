import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';

// Durcissements transverses : une exception dans un gestionnaire async ne doit
// pas arrêter le processus, un corps de requête mal typé ne doit pas lever, et
// /logout ne doit blocklister qu'un jeton réellement signé par le site.

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hardening-'));
process.env.DB_PATH = path.join(dir, 'data.sqlite');
// Tiré à chaque exécution : aucune chaîne qu'un détecteur de secrets prendrait
// pour une vraie clé, et aucun secret de test figé dans le dépôt.
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

await import('../server/asyncErrors.js');
const { db, migrate } = await import('../server/db.js');
migrate();
const { revokeRequestToken } = await import('../server/auth.js');
const { findByEmail } = await import('../server/users.js');

describe('gestionnaires async (Express 4)', () => {
  let server;
  let base;
  before(async () => {
    const app = express();
    app.get('/boom', async () => { throw new Error('boom'); });
    app.get('/later', async () => { await new Promise((r) => setTimeout(r, 5)); throw new TypeError('later'); });
    app.get('/ok', async (_req, res) => { res.json({ ok: true }); });
    app.use(async (err, _req, res, _next) => {
      if (err.message === 'later') throw new Error('handler failed too');
      res.status(500).json({ error: 'internal_error' });
    });
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => new Promise((r) => server.close(r)));

  it('une exception devient une 500, le processus continue', async () => {
    const seen = [];
    const onRejection = (e) => seen.push(e);
    process.on('unhandledRejection', onRejection);
    try {
      const r = await fetch(`${base}/boom`);
      assert.equal(r.status, 500);
      assert.deepEqual(await r.json(), { error: 'internal_error' });
      // Même après un await, et même si le gestionnaire d'erreurs échoue à son tour.
      assert.equal((await fetch(`${base}/later`)).status, 500);
      assert.equal((await fetch(`${base}/ok`)).status, 200);
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(seen, [], 'aucune promesse rejetée non gérée');
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });
});

describe('entrées mal typées', () => {
  it('findByEmail ignore ce qui n\'est pas une chaîne', () => {
    for (const v of [1, ['a@b.c'], { $ne: null }, true, null, undefined, '']) assert.equal(findByEmail(v), null);
  });
});

describe('/logout et la liste de révocation', () => {
  const count = () => db.prepare(`SELECT COUNT(*) AS n FROM revoked_tokens`).get().n;
  const req = (token) => ({ cookies: {}, headers: { authorization: `Bearer ${token}` } });

  it('un jeton forgé ou expiré n\'écrit rien', () => {
    const before0 = count();
    const forged = jwt.sign({ sub: 1 }, crypto.randomBytes(32).toString('hex'), { algorithm: 'HS256', expiresIn: '3650d', jwtid: 'forged-jti' });
    revokeRequestToken(req(forged));
    const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 1, jti: 'x', exp: 4102444800 })).toString('base64url')}.`;
    revokeRequestToken(req(unsigned));
    const expired = jwt.sign({ sub: 1, exp: Math.floor(Date.now() / 1000) - 10 }, process.env.JWT_SECRET, { algorithm: 'HS256', jwtid: 'old' });
    revokeRequestToken(req(expired));
    assert.equal(count(), before0);
  });

  it('un vrai jeton du site est bien révoqué', () => {
    const before0 = count();
    const real = jwt.sign({ sub: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1d', jwtid: 'real-jti' });
    revokeRequestToken(req(real));
    assert.equal(count(), before0 + 1);
    assert.ok(db.prepare(`SELECT 1 FROM revoked_tokens WHERE jti = 'real-jti'`).get());
  });
});
