import Layer from 'express/lib/router/layer.js';

// Express 4 ignore la promesse que renvoie un gestionnaire `async` : une
// exception levée dedans devient une promesse rejetée NON GÉRÉE, et Node 22
// arrête alors le processus. Une seule requête mal formée (un e-mail qui n'est
// pas une chaîne, par exemple) suffisait à faire tomber tout le site.
//
// On fait suivre ces rejets à `next(err)`, exactement comme Express traite une
// exception synchrone : la requête reçoit la réponse 500 générique du
// gestionnaire d'erreurs final, le serveur continue. (Express 5 fait la même
// chose nativement ; ce module disparaîtra avec la migration.)
//
// Importé une fois, en tête de server/index.js. Idempotent.

const PATCHED = Symbol.for('titisite.asyncErrors');

function forward(result, next) {
  if (result && typeof result.then === 'function' && typeof result.catch === 'function') {
    result.catch((err) => next(err ?? new Error('rejected_without_reason')));
  }
}

// eslint-disable-next-line security/detect-object-injection -- clé Symbol fixe
if (!Layer.prototype[PATCHED]) {
  Layer.prototype.handle_request = function handle(req, res, next) {
    const fn = this.handle;
    if (fn.length > 3) return next();
    try {
      forward(fn(req, res, next), next);
    } catch (err) {
      next(err);
    }
    return undefined;
  };

  Layer.prototype.handle_error = function handleError(error, req, res, next) {
    const fn = this.handle;
    if (fn.length !== 4) return next(error);
    try {
      forward(fn(error, req, res, next), next);
    } catch (err) {
      next(err);
    }
    return undefined;
  };

  Object.defineProperty(Layer.prototype, PATCHED, { value: true });
}
