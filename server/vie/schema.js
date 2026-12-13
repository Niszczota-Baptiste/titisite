// Mes V.I.E. — schéma (tables vie_*), appelé à la fin de db.js#migrate.
// Additif et idempotent : CREATE … IF NOT EXISTS + ensureColumn.
//
// Trois identités, trois tables de secrets, jamais mélangées :
//   - le PROPRIÉTAIRE : la session normale du site (cookie), compte admin +
//     users.can_vie (recalculé au boot, cf. access.js) ;
//   - les ACCÈS DE SERVICE (vie_credentials) : l'automatisation Claude
//     (`runner`) et le convertisseur Pages du Mac (`converter`) ;
//   - les APPAREILS (vie_devices) : le téléphone associé, accès délégué limité
//     aux résumés, événements et à sa propre cible push.
// Tous les secrets sont stockés HACHÉS (SHA-256) ; le clair n'est montré
// qu'une fois, à la création.
//
// Toute ligne métier porte owner_id : le module ne sert qu'au propriétaire.

const TS = `INTEGER NOT NULL DEFAULT (strftime('%s','now'))`;

export function migrateVie(db, ensureColumn) {
  ensureColumn('users', 'can_vie', 'INTEGER NOT NULL DEFAULT 0');

  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_settings (
      owner_id          INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      notify_new        INTEGER NOT NULL DEFAULT 1,
      reminder_enabled  INTEGER NOT NULL DEFAULT 1,
      reminder_time     TEXT NOT NULL DEFAULT '20:00',
      reminder_tz       TEXT NOT NULL DEFAULT 'Europe/Paris',
      reminder_customized INTEGER NOT NULL DEFAULT 0,
      lockscreen_detail INTEGER NOT NULL DEFAULT 0,
      preferences       TEXT NOT NULL DEFAULT '{}',
      import_mode       TEXT NOT NULL DEFAULT 'normal',
      updated_at        ${TS}
    );
  `);

  // Profil de référence : une ligne par version. Une seule version validée
  // fait foi (la plus récente validée) ; le brouillon courant est la ligne
  // status='draft' la plus récente.
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_profiles (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      version      INTEGER NOT NULL,
      status       TEXT NOT NULL DEFAULT 'draft',
      data         TEXT NOT NULL,
      divergences  TEXT NOT NULL DEFAULT '[]',
      source       TEXT NOT NULL DEFAULT 'owner',
      validated_at INTEGER,
      created_at   ${TS},
      UNIQUE (owner_id, version)
    );
  `);

  // Originaux des modèles A / B et de la lettre de référence : immuables,
  // versionnés. Un nouvel envoi crée une version, jamais un écrasement.
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_templates (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slot         TEXT NOT NULL,
      version      INTEGER NOT NULL,
      original_name TEXT NOT NULL,
      stored_name  TEXT NOT NULL UNIQUE,
      mime         TEXT NOT NULL,
      size         INTEGER NOT NULL,
      sha256       TEXT NOT NULL,
      note         TEXT NOT NULL DEFAULT '',
      created_at   ${TS},
      UNIQUE (owner_id, slot, version)
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_runs (
      id           TEXT PRIMARY KEY,
      owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      credential_id INTEGER,
      status       TEXT NOT NULL DEFAULT 'running',
      started_at   ${TS},
      finished_at  INTEGER,
      coverage     TEXT NOT NULL DEFAULT '{}',
      message      TEXT NOT NULL DEFAULT ''
    );
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_vie_runs_owner ON vie_runs(owner_id, started_at DESC);`);

  // Offre : clé de source stable (source:référence, sinon URL normalisée) et
  // empreinte de contenu (entreprise + poste + ville + pays) pour reconnaître
  // un repost identique sous une nouvelle référence.
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_offers (
      id            TEXT PRIMARY KEY,
      owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_key    TEXT NOT NULL,
      fingerprint   TEXT NOT NULL,
      country       TEXT NOT NULL DEFAULT '',
      retained      INTEGER NOT NULL DEFAULT 1,
      availability  TEXT NOT NULL DEFAULT 'unverified',
      data          TEXT NOT NULL,
      evaluation    TEXT NOT NULL DEFAULT '{}',
      score         TEXT NOT NULL DEFAULT '{}',
      content_hash  TEXT NOT NULL DEFAULT '',
      revision      INTEGER NOT NULL DEFAULT 1,
      first_run_id  TEXT,
      last_checked_at INTEGER,
      last_check_failed_at INTEGER,
      imported_silently INTEGER NOT NULL DEFAULT 0,
      created_at    ${TS},
      updated_at    ${TS},
      UNIQUE (owner_id, source_key)
    );
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_vie_offers_fp ON vie_offers(owner_id, fingerprint);`);

  // Autres clés de source rattachées à une offre (repost, autre plateforme).
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_offer_aliases (
      owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_key TEXT NOT NULL,
      offer_id   TEXT NOT NULL REFERENCES vie_offers(id) ON DELETE CASCADE,
      created_at ${TS},
      PRIMARY KEY (owner_id, source_key)
    );
  `);

  // Suivi de MA candidature : écrit uniquement par la session du propriétaire.
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_tracking (
      offer_id      TEXT PRIMARY KEY REFERENCES vie_offers(id) ON DELETE CASCADE,
      owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      state         TEXT NOT NULL DEFAULT 'new',
      favorite      INTEGER NOT NULL DEFAULT 0,
      note          TEXT NOT NULL DEFAULT '',
      applied_at    INTEGER,
      applied_generation_id TEXT,
      snoozed_until TEXT,
      version       INTEGER NOT NULL DEFAULT 1,
      updated_at    ${TS}
    );
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_vie_tracking_owner ON vie_tracking(owner_id, state);`);
  // Suite d'une candidature (entretien, issue) et « Pas intéressante », qui
  // remplace l'ancien « Archiver » : mêmes offres, un seul nom.
  // Style par défaut des CV (JSON, normalisé à la lecture : settings.js).
  ensureColumn('vie_settings', 'cv_style', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('vie_tracking', 'interview_at', 'INTEGER');
  ensureColumn('vie_tracking', 'outcome_at', 'INTEGER');
  db.exec(`UPDATE vie_tracking SET state = 'declined' WHERE state = 'archived'`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_generations (
      id               TEXT PRIMARY KEY,
      owner_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      offer_id         TEXT NOT NULL REFERENCES vie_offers(id) ON DELETE CASCADE,
      version          INTEGER NOT NULL,
      profile_version  INTEGER NOT NULL,
      templates        TEXT NOT NULL DEFAULT '{}',
      content          TEXT NOT NULL,
      validation       TEXT NOT NULL DEFAULT '{}',
      status           TEXT NOT NULL DEFAULT 'rendering',
      created_at       ${TS},
      UNIQUE (offer_id, version)
    );
  `);

  // Une version peut venir de la veille ou de moi (modifiée à la main, à
  // partir d'une version précédente). Relecture : « requested » = préparée
  // mais à vérifier, la veille la relit à son prochain passage ; « done » =
  // retour reçu (`review`, JSON). Le site ne relit rien lui-même.
  ensureColumn('vie_generations', 'source', `TEXT NOT NULL DEFAULT 'runner'`);
  ensureColumn('vie_generations', 'base_generation_id', 'TEXT');
  ensureColumn('vie_generations', 'review_state', `TEXT NOT NULL DEFAULT 'none'`);
  ensureColumn('vie_generations', 'review', 'TEXT');
  ensureColumn('vie_generations', 'review_requested_at', 'INTEGER');
  ensureColumn('vie_generations', 'reviewed_at', 'INTEGER');

  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_documents (
      id             TEXT PRIMARY KEY,
      owner_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      generation_id  TEXT NOT NULL REFERENCES vie_generations(id) ON DELETE CASCADE,
      offer_id       TEXT NOT NULL REFERENCES vie_offers(id) ON DELETE CASCADE,
      kind           TEXT NOT NULL,
      variant        TEXT NOT NULL,
      lang           TEXT NOT NULL,
      format         TEXT NOT NULL,
      status         TEXT NOT NULL DEFAULT 'pending',
      file_name      TEXT NOT NULL DEFAULT '',
      stored_name    TEXT,
      size           INTEGER,
      sha256         TEXT,
      validation     TEXT NOT NULL DEFAULT '{}',
      error          TEXT,
      lease_until    INTEGER,
      lease_holder   INTEGER,
      attempts       INTEGER NOT NULL DEFAULT 0,
      created_at     ${TS},
      updated_at     ${TS},
      UNIQUE (generation_id, kind, variant, lang, format)
    );
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_vie_documents_status ON vie_documents(status, format);`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_credentials (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind         TEXT NOT NULL,
      name         TEXT NOT NULL DEFAULT '',
      token_hash   TEXT NOT NULL UNIQUE,
      created_at   ${TS},
      last_used_at INTEGER,
      revoked_at   INTEGER
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_devices (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name           TEXT NOT NULL DEFAULT '',
      platform       TEXT NOT NULL DEFAULT 'android',
      token_hash     TEXT NOT NULL UNIQUE,
      push_provider  TEXT,
      push_token     TEXT,
      push_state     TEXT NOT NULL DEFAULT 'none',
      push_updated_at INTEGER,
      app_version    TEXT NOT NULL DEFAULT '',
      created_at     ${TS},
      last_seen_at   INTEGER,
      revoked_at     INTEGER
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_pairing_codes (
      code_hash   TEXT PRIMARY KEY,
      owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at  INTEGER NOT NULL,
      used_at     INTEGER,
      device_id   INTEGER,
      created_at  ${TS}
    );
  `);

  // Outbox : un événement par fait métier, dédupliqué par dedup_key UNIQUE.
  // Inséré DANS la transaction qui crée l'offre ; envoyé APRÈS le commit par
  // le répartiteur (notify.js).
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_events (
      id          TEXT PRIMARY KEY,
      owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type        TEXT NOT NULL,
      offer_ids   TEXT NOT NULL DEFAULT '[]',
      path        TEXT NOT NULL,
      dedup_key   TEXT NOT NULL UNIQUE,
      status      TEXT NOT NULL DEFAULT 'pending',
      not_before  INTEGER NOT NULL,
      expires_at  INTEGER NOT NULL,
      merged_into TEXT,
      local_date  TEXT,
      attempts    INTEGER NOT NULL DEFAULT 0,
      last_error  TEXT,
      created_at  ${TS},
      sent_at     INTEGER
    );
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_vie_events_pending ON vie_events(status, not_before);`);

  // Une ligne par (événement, appareil) : distingue « créé », « remis au
  // fournisseur », « reçu » et « affiché » quand l'appareil le signale.
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_deliveries (
      event_id     TEXT NOT NULL REFERENCES vie_events(id) ON DELETE CASCADE,
      device_id    INTEGER NOT NULL REFERENCES vie_devices(id) ON DELETE CASCADE,
      status       TEXT NOT NULL DEFAULT 'queued',
      provider_id  TEXT,
      error        TEXT,
      sent_at      INTEGER,
      received_at  INTEGER,
      displayed_at INTEGER,
      outcome      TEXT,
      attempts     INTEGER NOT NULL DEFAULT 0,
      next_attempt_at INTEGER,
      updated_at   ${TS},
      PRIMARY KEY (event_id, device_id)
    );
  `);

  // Une occurrence de rappel par propriétaire et par date LOCALE : la clé
  // primaire rend le rappel du soir unique même après redémarrage ou reprise
  // concurrente.
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_reminders (
      owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      local_date   TEXT NOT NULL,
      scheduled_at INTEGER NOT NULL,
      status       TEXT NOT NULL,
      offer_count  INTEGER NOT NULL DEFAULT 0,
      event_id     TEXT,
      created_at   ${TS},
      PRIMARY KEY (owner_id, local_date)
    );
  `);

  // Idempotence des appels du runner / convertisseur : même clé + même corps
  // → même réponse ; même clé + autre corps → 409.
  db.exec(`
    CREATE TABLE IF NOT EXISTS vie_idempotency (
      credential_id INTEGER NOT NULL,
      idem_key      TEXT NOT NULL,
      route         TEXT NOT NULL,
      request_hash  TEXT NOT NULL,
      status        INTEGER NOT NULL,
      response      TEXT NOT NULL,
      created_at    ${TS},
      PRIMARY KEY (credential_id, idem_key)
    );
  `);
}
