import { resumeRendering } from './generation.js';
import { startNotifier, stopNotifier } from './notify.js';
import { startReminders, stopReminders } from './reminder.js';
import { purgeIdempotency } from './runner.js';

// Démarrage / arrêt des tâches de fond du module, appelés par server/index.js.
export function startVie() {
  purgeIdempotency();
  const n = resumeRendering();
  if (n) console.log(`[vie] ${n} document(s) à rendre repris.`);
  startNotifier();
  startReminders();
}

export function stopVie() {
  stopNotifier();
  stopReminders();
}
