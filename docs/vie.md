# Mes V.I.E. — espace privé de candidatures

Espace **privé** du compte propriétaire, à `/vie`. La veille Claude quotidienne
(Japon, Corée du Sud) y dépose les offres retenues et les documents adaptés ;
Mon Focus prévient le téléphone ; j'y télécharge le dossier et je confirme
l'envoi.

Ce module **ne cherche rien** et n'appelle **aucun modèle**. La recherche
reste celle de la veille existante, qui parle au site par l'API décrite ici.
Il ne postule jamais à ma place.

Contrat machine : [`docs/vie-api.yaml`](vie-api.yaml) (OpenAPI 3.1). Exemples
de charges : `test/fixtures/vie/`.

## Sommaire

1. [Accès](#accès)
2. [Flux](#flux)
3. [Suivi et statistiques](#suivi-et-statistiques)
4. [Contrat de la veille](#contrat-de-la-veille-vie-runner1)
5. [Documents](#documents)
6. [Moteur de CV : gabarits, une page, aperçu](#moteur-de-cv)
7. [Corriger à la main et faire vérifier](#corriger-à-la-main-et-faire-vérifier)
8. [Profil : le formulaire](#profil--le-formulaire)
9. [Pages natif](#pages)
10. [Notifications et Mon Focus](#notifications)
11. [Configuration](#configuration)
12. [Sauvegarde et restauration](#sauvegarde-et-restauration)
13. [Tests et limites](#tests-et-limites)

## Accès

Trois portes, trois jetons, aucune ne passe par une autre :

| Qui | Route | Preuve | Peut |
|---|---|---|---|
| Moi (navigateur) | `/api/vie/*` | cookie de session + rôle `admin` + `users.can_vie` + en-tête `X-Vie-Request: 1` sur les écritures | tout, dont « Candidature envoyée » |
| Veille Claude | `/api/vie/runner/*` | `Bearer vie_run_…` | lire le contexte et les originaux, importer, vérifier, proposer un profil, déposer une adaptation |
| Mac + Pages | `/api/vie/converter/*` | `Bearer vie_cvt_…` | prendre une tâche de conversion, rendre un `.pages` |
| Mon Focus | `/api/vie/mobile/*` | `Bearer vie_dev_…` | résumé, événements, accusés, sa propre cible push, se dissocier |

- `users.can_vie` est **recalculé à chaque démarrage** depuis
  `VIE_OWNER_EMAIL` (défaut `AUTHOR_OWNER_EMAIL`, puis `ADMIN_EMAIL`) et n'est
  accepté par aucune route d'édition des comptes. Un autre administrateur
  reçoit 403 : il n'y a pas d'outrepassement admin.
- Les jetons de service se créent dans **Réglages → Accès de service**. Ils
  sont affichés **une seule fois**, stockés hachés (SHA-256), révocables, et
  liés au compte propriétaire. Un jeton V.I.E. présenté ailleurs sur le site
  est refusé ; un cookie de session présenté au runner aussi.
- La veille ne peut **pas** marquer une candidature envoyée, ni modifier mon
  suivi, ni réadapter une offre envoyée ou écartée (`409 offer_closed`).
- Un appareil s'associe avec un **code court** (8 caractères, 10 min, usage
  unique) généré depuis ma session web, dans Réglages → Appareils.
- Toutes les réponses portent `Cache-Control: private, no-store` et
  `X-Robots-Tag: noindex`. `/vie` est exclu des statistiques de visite, de
  `robots.txt`, du sitemap et du service worker de l'atelier.
- Les fichiers vivent dans `uploads/vie/<propriétaire>/` (jamais `public/`,
  jamais `/api/images`) et ne sortent que par une route gardée, en pièce
  jointe.

## Flux

```
veille ──POST /runner/offers──▶ offre (transaction) ──▶ vie_events (outbox)
                                                            │ après commit
                                         notifieur (10 s) ──┤ regroupe 20 s
                                                            ▼
                                     FCM (données seules) ou relevé /mobile/feed
                                                            ▼
                     Mon Focus ──GET /mobile/events/:id──▶ revérifie ──▶ notification
veille ──POST /runner/offers/:id/generations──▶ 18 documents ──▶ rendu DOCX/PDF
                                                     └──▶ tâches Pages (Mac)
moi ──/vie/:id──▶ télécharge ──▶ « Candidature envoyée » ──▶ plus de rappel
20:00 Europe/Paris ──▶ un rappel par jour s'il reste des candidatures à envoyer
```

- **Première création effective seulement.** La clé de déduplication
  `new_offer:<id>` garantit une seule alerte par offre, même si l'import est
  rejoué. L'alerte part sans attendre les documents.
- **Regroupement.** Les nouvelles offres arrivées dans la fenêtre
  (`VIE_NEW_OFFER_GROUP_SEC`, 20 s par défaut) partent en une notification
  « 3 nouvelles offres V.I.E. ».
- **Import silencieux.** `import_mode: migration` (Réglages) ou `silent: true`
  sur l'offre : l'offre est créée et compte dans « à envoyer », sans alerte.
- **Revérification.** Avant d'afficher, Mon Focus relit l'événement : une
  offre envoyée ou archivée entre-temps, ou un rappel devenu sans objet, n'est
  pas affiché (`relevant: false`).
- **Rappel du soir.** 20:00 Europe/Paris par défaut, réglable (heure, fuseau).
  Fenêtre de deux heures ; une seule occurrence par date locale
  (`vie_reminders`, clé `propriétaire + date`). Le compte est **recalculé au
  moment d'envoyer** : s'il n'y a plus rien, rien ne part. Un serveur arrêté
  toute la fenêtre note l'occurrence « manquée » et n'envoie pas en retard le
  lendemain. Les changements d'heure sont gérés par `Intl`, sans heure
  « locale » stockée en UTC.
- Seule ma confirmation explicite « Candidature envoyée » arrête les rappels
  pour une offre : ni un téléchargement, ni une ouverture.

## Suivi et statistiques

La page montre **toutes** les offres que la veille a importées au Japon et en
Corée, pas seulement celles qu'elle a retenues : « À traiter » liste les
candidatures à envoyer, puis, sans couleur, les offres **non retenues** encore
ouvertes (« À examiner », avec la raison : point bloquant ou compatibilité).
Je les reprends (« Intéressante ») ou je les écarte (« Pas intéressante »).

| État (`vie_tracking.state`) | Affiché | Comment on y arrive |
|---|---|---|
| `new` | À traiter / Non retenue | import |
| `shortlisted` | Intéressante | ☆ ; une offre non retenue passe alors dans « à envoyer » |
| `declined` | Pas intéressante | avant tout envoi (ancien `archived`, migré) |
| `applied` | CV envoyé — en attente | « CV envoyé », date facultative |
| `interview` | Entretien | `set_outcome`, après un envoi |
| `offered` | Proposition reçue | `set_outcome` |
| `rejected` | Refus de l'entreprise | `set_outcome` |
| `withdrawn` | Désistement | `set_outcome` (refuser APRÈS un envoi) |

- « À envoyer » (compteur, résumé du téléphone, rappel du soir) = offre
  retenue par la veille **ou** marquée « Intéressante », encore ouverte
  (`PENDING_SQL`, `offers.js`). Une offre non retenue ne notifie jamais
  d'elle-même.
- Une issue exige un envoi (`409 not_applied`) ; « Pas intéressante » est
  refusé après un envoi (`409 invalid_state`) : c'est un désistement, qui
  reste dans les chiffres. `interview_at` reste posé quand l'issue devient un
  refus ou une proposition : « entretiens obtenus » compte l'étape franchie.
- « Remettre à traiter » efface l'envoi et sa suite (la page demande
  confirmation).
- `GET /api/vie/stats` (session propriétaire) : par pays et au total, le
  volume (`total`, `retenues`), l'état actuel `etat` (chaque offre dans une
  seule case, la somme fait `total`) et les étapes (`envoyees`, `reponses`,
  `entretiens`, `taux`). Des chiffres seulement, aucune offre. Onglet
  « Statistiques » de la page.
- Filtres de liste : `a-traiter`, `a-examiner`, `prets`, `interessantes`,
  `candidatures`, `refusees`, `toutes` ; `envoyees` et `archivees` restent
  acceptés (liens déjà envoyés au téléphone).

## Contrat de la veille (`vie-runner/1`)

Toute écriture exige `Idempotency-Key` (8–100 caractères `[A-Za-z0-9_.:-]`).
Même clé + même corps → réponse d'origine rejouée (`Idempotent-Replayed:
true`) ; même clé + autre corps → `422 idempotency_key_reused`. Les 5xx ne
sont pas mémorisées : réessayer est sûr.

Le client fourni (`scripts/vie-runner.mjs`) dérive la clé du contenu :

```bash
export VIE_BASE_URL=https://baptiste-niszczota.com
export VIE_RUNNER_TOKEN_FILE=~/.config/titisite/vie-runner.token   # chmod 600
node scripts/vie-runner.mjs context > contexte.json
RUN=$(node scripts/vie-runner.mjs run-start | jq -r .run_id)
node scripts/vie-runner.mjs import offres.json --run "$RUN"
node scripts/vie-runner.mjs generate <offer_id> contenu.json
node scripts/vie-runner.mjs run-finish "$RUN" completed couverture.json
```

| Étape | Requête | Notes |
|---|---|---|
| Contexte | `GET /runner/context` | profil **validé** sans coordonnées ni éligibilité, préférences, `import_mode`, originaux (métadonnées), offres connues (`source_key`, `fingerprint`, état `open`/`applied`/`archived`, `wanted` = non retenue mais marquée « Intéressante » : elle reçoit ses documents comme une retenue) |
| Original | `GET /runner/templates/:id/file` | lecture seule |
| Veille | `POST /runner/runs` puis `PATCH /runner/runs/:id` | couverture : `sources`, `consulted`, `failed`, `found`, `retained`, `imported`, `notes` ; statut final `completed`/`partial`/`failed` |
| Offre | `POST /runner/offers` | voir `test/fixtures/vie/offer.json` ; 201 créée, 200 mise à jour |
| Vérification | `POST /runner/offers/:id/check` | `{ check_ok: true, availability }` ou `{ check_ok: false }` : une lecture ratée ne ferme jamais une offre |
| Profil | `PUT /runner/profile-draft` | brouillon + divergences ; **je** le valide sur le site |
| Adaptation | `POST /runner/offers/:id/generations` | voir `test/fixtures/vie/generation.json` ; exige `profile_version` = version validée ; remplit les emplacements de `context.cv_templates` |
| État | `GET /runner/generations/:id` | statut de chaque fichier |
| Relecture | `GET /runner/generations/:id/review-material` puis `POST /runner/generations/:id/review` | pour chaque entrée de `context.reviews` : une version que **j'ai** corrigée et soumise ; l'avis est un texte, jamais une modification |

Règles de l'import :

- `offer.country` ∈ `JP`, `KR` ; `title`, `company.name`, `source.name` et
  (`source.reference` ou un lien d'offre) obligatoires.
- Les liens ne sont gardés que s'ils sont `http(s)` publics : pas d'IP privée,
  de `localhost`, d'identifiants dans l'URL, de `javascript:`, ni de chemin
  interne du site (`422 unsafe_link`).
- `provenance` par champ : `offer`, `apply_page`, `company_site`, `other`.
  Un champ absent s'affiche « Non précisé ».
- Une même offre est reconnue à sa clé de source (`source:référence` ou URL
  normalisée) ; un repost à son empreinte (entreprise, poste, ville, pays).
- Le score est **calculé par le site** (35 technique / 25 missions /
  15 expérience / 15 langues / 10 formation), à partir des `match` 0..1 de
  `evaluation.criteria` et du profil validé. Une langue obligatoire au-dessus
  du niveau déclaré est **bloquante** ; « débutant » n'est jamais un niveau
  professionnel. L'éligibilité V.I.E. est vérifiée à part.
- Niveaux de langue (`score.js#parseLevel`) : un niveau CECRL écrit fait foi.
  Sinon un examen (TOEIC, JLPT, TOPIK) est un **plancher** : côté profil, le
  niveau déclaré l'emporte s'il est plus haut (« courant (TOEIC 940) » = C1),
  côté offre on retient le seuil le plus bas des deux. La ligne « Langues » du
  détail dit ce qui est demandé et ce que le profil démontre.
- Le score est **recalculé à chaque lecture** depuis l'évaluation stockée,
  l'offre et le profil validé du jour (la colonne `score` n'est qu'une trace de
  l'import) : valider une nouvelle version du profil met à jour toutes les
  offres déjà importées.
- Affichage : anneau coloré par palier (≥ 75 très compatible, ≥ 60
  compatible, ≥ 45 partiel, sinon peu compatible ; une fourchette se lit à son
  milieu), une barre par critère, tri « Compatibilité » dans la liste. Une
  offre non retenue ou écartée reste grise, chiffre compris en blanc.

Règles de l'adaptation (refus `422` avec la liste des erreurs) :

- 4 CV (modèles A et B × FR/EN) et 2 lettres (FR/EN), chaque entrée renvoyant
  par `ref` à une expérience, une formation, une compétence ou un centre
  d'intérêt **du profil validé**.
- Aucun chiffre absent du profil ou de l'offre, aucun gabarit
  (`[Entreprise]`, `XXX`, `Lorem`…), aucun terme interdit du profil (anciens
  noms d'entreprise…), aucune coordonnée : le rendu les injecte.
- La lettre nomme l'entreprise, le poste et la référence.
- Les emplacements du gabarit sont respectés (nombre d'entrées, de puces,
  longueur) et chaque document **tient sur une page** (`too_long`, mesuré sur
  le PDF) — voir [Moteur de CV](#moteur-de-cv).
- Dans un document **anglais**, un nom de groupe de compétences ou un centre
  d'intérêt sans forme anglaise est refusé (`untranslated`) : la traduction
  vient du profil (`group_en`, `label_en`) ou de la veille, jamais du français
  imprimé tel quel.

## Documents

Une adaptation = une **version**. Elle produit 18 lignes : 6 contenus
(CV A/B × FR/EN, lettre FR/EN) × 3 formats.

| Format | Produit par | Vérifié par |
|---|---|---|
| Word `.docx` | le site (`render/docx.js`, compatible Word et Pages) | relecture du ZIP et du texte |
| PDF | le site (`pdfkit`, texte sélectionnable, liens actifs) | relecture du texte |
| Pages `.pages` | **le Mac** (Pages lui-même) | paquet `Index/Document.iwa` ; un `.docx` renommé est refusé |

- Noms ASCII uniques, 150 caractères au plus :
  `Baptiste_Niszczota_CV_ModeleA_Entreprise_Poste_JP_EN_Reference_20261206.docx`
  (`_v2`, `_v3` pour les versions suivantes).
- Une nouvelle adaptation **ne remplace jamais** une version déjà envoyée :
  « Candidature envoyée » fige `applied_generation_id`.
- `GET /api/vie/generations/:id/manifest` : matrice, tailles, SHA-256,
  version du profil et des originaux.
- Téléchargement : modèle A/B/les deux, langue FR/EN/les deux, format
  Word/PDF/Pages/tous, contenu CV/lettre/les deux. Un seul fichier → direct ;
  plusieurs → ZIP privé construit à la volée. La lettre n'est pas dupliquée
  quand on demande les deux modèles. Sélection incomplète → `409` avec la
  liste des manquants, et l'interface propose les fichiers prêts
  (`partial=1`).

États affichés : « Word et PDF prêts, Pages en attente » (convertisseur
configuré), « Pages natif : non configuré » (aucun jeton convertisseur actif).

## Moteur de CV

Le site met en page lui-même ; la veille ne fournit que du **contenu dans des
emplacements**. `GET /runner/context` les décrit (`cv_templates`, schéma
`vie-cv-templates/1`, source `server/vie/render/templates.js`) :

Les deux gabarits reproduisent mes deux CV d'origine, mesurés sur leurs PDF :

- **Modèle A — bande latérale** : bande bleue `#3F3CEB` à gauche (photo,
  coordonnées, langues, intérêts, engagements associatifs), colonne principale
  avec le NOM en capitales, le prénom, l'intitulé en capitales et un
  **sous-titre** (les technologies). Pas de résumé dans l'original.
- **Modèle B — dates à gauche** : en-tête photo + « NOM PRÉNOM », lignes
  d'informations, puis sections en capitales soulignées d'un filet, dates en
  italique dans une colonne à gauche, « Langues et compétences » en fin.

| Emplacement | Modèle A | Modèle B | Lettre |
|---|---|---|---|
| Accroche | 90 car. (court conseillé, capitales) | 90 car. | objet |
| Sous-titre | 70 car. | — | — |
| Résumé | 420 car. (facultatif) | 420 car. | — |
| Expériences | 5 au plus, 3 puces chacune, 13 en tout, 160 car. | 5, 3 puces, 11 en tout, 140 car. | — |
| Formations | 3, 2 puces de 120 car. | 3, 1 puce de 110 car. | — |
| Compétences | 4 groupes × 8 | 4 groupes × 8 | — |
| Centres d'intérêt | 4 | 4 (facultatif) | — |
| Paragraphes | — | — | 2 à 5, 900 car. |

Ce que le site remplit seul, à partir du profil validé, et que la veille ne
peut pas écrire : nom, **photo**, coordonnées (adresse, permis, liens),
nationalité et date de naissance (B, seulement si je l'ai demandé),
intitulés, employeurs, lieux, dates, **langues** et engagements associatifs
(A). Conséquences :

- **Ordre antichronologique imposé** : expériences et formations sont triées
  par date de fin (en cours d'abord), puis de début, quel que soit l'ordre du
  contenu (`model.js#byRecency`).
- **Langues traduites** : le profil garde un niveau normalisé (`cefr` :
  `native`, `C2`…`A1`) et une certification (`exam`) ; le modèle A imprime
  « Anglais : Courant, TOEIC 940 » / « English: Fluent, TOEIC 940 », le
  modèle B une phrase « Français natif ; anglais courant (TOEIC 940) ;
  coréen et japonais débutants. » (`languages.js#languageSentence`). Le code CECRL n'apparaît que si je l'ai demandé
  (`show_cefr`) ; la note privée (`evidence`) n'est **jamais** imprimée.
- **Dates comme mes modèles** : « Avr. 2026 - aujourd’hui » (A, « à ce
  jour » sur B), « Janv. - sept. 2025 » dans une même année, « Apr 2026 -
  present » en anglais (`model.js#period`).
- **Profil non traduit** : en anglais, un permis, une nationalité ou un
  engagement sans libellé EN n'est pas imprimé en français ; l'éditeur le
  signale (`profile_untranslated`).
- **Une page** : `pdf.js#fitPage` mesure le document à l'échelle 1, puis
  0,96 / 0,92 / 0,88 / 0,85 (police, interlignes et marges ensemble). Si même
  0,85 déborde, la version est refusée avec le nombre de lignes en trop. Le
  Word reprend la même échelle ; sa mise en page reste celle de Word, donc
  « une page » y est très probable mais seul le PDF est mesuré.
- **Aperçu fidèle** : le moteur enregistre ce qu'il dessine (texte, position,
  police, couleur, filets) et l'interface le rejoue en SVG
  (`layoutPreview`) — il n'y a pas de second calcul de mise en page côté
  navigateur. Ce qui déborde reste visible sous une ligne « bas de la
  page ». Chaque texte dessiné porte sa **source** (`boxes` : `headline`,
  `summary`, `exp:<ref>:<j>` pour la puce j, `edu:<ref>`, `skills:<i>`,
  `interest:<i>`, `para:<i>`, `section:<clé>`, `exphead:<ref>`,
  `profile:contact`…, avec sa zone, sa taille et sa police), et les textes
  modifiables sont **mesurés** (`blocks` : nombre de lignes, caractères et
  remplissage de la dernière). Piège : j compte les puces NON VIDES — le
  serveur retire les vides avant de dessiner.

### Style

Le style d'un CV (`render/style.js`) voyage **dans le contenu** de chaque CV
(`cv.model_a.fr.style`), donc dans la version : une version enregistrée se
rend toujours à l'identique. Sans style (versions plus anciennes), c'est
celui de mes modèles d'origine.

| Réglage | Valeurs | Effet |
|---|---|---|
| `accent` | `#RRGGBB`, contraste avec le blanc ≥ 4,5:1 | A : bande, titres, texte ; B : nom, titres, filets. Trop clair → `low_contrast` (refus) |
| `photo` | oui / non | imprimer la photo du profil |
| `size` | `auto` ou 1 / 0,96 / 0,92 / 0,88 / 0,85 | fixe : imprimée telle quelle, et refusée (`too_long`) si elle déborde |
| `order` | clés de sections | A : ordre dans chaque colonne ; B : ordre des sections |
| `hidden` | A : compétences, formation, langues, intérêts, engagements ; B : formation, langues, compétences, intérêts | ni imprimées, ni dans le Word, ni comptées pour les mots-clés |

La veille **ne choisit jamais le style** : celui qu'elle enverrait est
remplacé par mon style par défaut (`vie_settings.cv_style`,
`generation.js#withDefaultStyles`). Le Word suit la même couleur et le même
ordre.

## Corriger à la main et faire vérifier

Dans le dossier d'une offre, **Documents → Voir et modifier** ouvre l'éditeur :
les champs du gabarit à gauche (compteurs de caractères, puces réordonnables,
faits du profil sous chaque entrée), l'aperçu à droite (onglets « Modifier /
Aperçu » sur téléphone), recalculé ~0,6 s après la frappe
(`POST /api/vie/offers/:id/preview`, rien n'est enregistré).

- **Enregistrer une nouvelle version** (`POST /api/vie/offers/:id/generations`,
  `{ base_generation_id, content }`) crée la version N+1 ; l'ancienne n'est
  jamais modifiée. Les règles de fond restent bloquantes (référence inconnue,
  gabarit, terme interdit, coordonnées, page qui déborde) ; les dépassements
  d'emplacement et les chiffres absents du profil deviennent des
  **avertissements** : c'est moi qui écris.
- Une version modifiée naît **« préparée — à vérifier »** : la veille la
  relit à son passage suivant (chaque matin, ou en lançant la tâche planifiée
  à la main). Elle reçoit l'offre et le contenu — jamais mes coordonnées — et
  rend `{ verdict: ok|adjust|mismatch, summary, points[], missing[],
  suggestions[] }`, affiché sous l'éditeur. Elle **ne modifie rien**.
- Un contrôle automatique accompagne chaque aperçu : mots-clés de l'annonce
  présents ou absents du texte (`review.js#keywordCoverage`). Les mots-clés
  sont **courts** : la veille les donne dans `mission.keywords` ; à défaut,
  le site les tire de `mission.skills` (une compétence courte est gardée
  telle quelle ; d'une phrase, on garde la liste entre parenthèses et les
  noms techniques — « Power BI », « Node.js », « C# »). La correspondance se
  fait par mot entier, accents et casse ignorés : « Java » n'est pas trouvé
  dans « JavaScript ».
- **Redemander une vérification** (`POST /api/vie/generations/:id/review-request`)
  relance la relecture d'une version déjà relue.

### Modifier sur la page

Un clic sur un texte de l'aperçu pose un champ **exactement sur sa zone**
(même position et largeur, police à l'échelle, 12 px au moins) ; le serveur
redessine la page 600 ms après la frappe. Entrée (Ctrl+Entrée pour le
résumé et la formation) ou Échap ferme ; au clavier, chaque zone est un
bouton et le focus y revient. Les sources deviennent :

| Clic sur | Ouvre |
|---|---|
| accroche, sous-titre, résumé, puce, paragraphe, objet… | le champ sur place |
| formation | ses puces, une par ligne (le diplôme vient du profil) |
| ligne de compétences | la liste du groupe, séparée par des virgules |
| intérêt (A) / ligne « Intérêts » (B) | le choix dans le profil |
| titre de section | Monter / Descendre dans sa colonne, Masquer |
| en-tête d'expérience | « vient du profil », Retirer de ce CV |
| nom, coordonnées, langues, photo | « vient du profil » (photo : l'imprimer ou non) |

La correspondance source → endroit du contenu est pure et testée
(`src/components/vie/editing.js#targetOf`, mêmes règles que
`normalizeCv`) ; le calque est `PageEdit.jsx`.

### Style dans l'éditeur

Panneau « Style du CV » au-dessus des champs : couleurs proposées (toutes
lisibles) ou couleur libre avec son contraste en direct, photo, taille,
ordre et sections affichées. Par défaut, le réglage s'applique aussi au même
CV dans l'autre langue. **Utiliser comme style par défaut**
(`PUT /api/vie/settings { cv_style: { model_a: … } }`) : les prochaines
versions de la veille le reçoivent.

### Aides à la retouche

Déterministes : le site n'appelle aucun modèle.

- **Lignes** : sous un champ, quand la dernière ligne imprimée est presque
  vide (« 2 lignes, la dernière n'a que 12 caractères : en retirer 12 fait
  gagner une ligne ») ; et quand le CV déborde ou est resserré, la liste des
  **coupes les moins chères** (`editing.js#cheapestCuts`), chacune ouvrable
  sur la page.
- **Mot-clé absent** : où le profil le prouve (`review.js#keywordEvidence` :
  faits d'expérience ou de formation, compétences, certifications), avec
  « Ajouter comme puce » / « Ajouter aux compétences ». Absent du profil :
  « ne l'ajoute pas si tu ne l'as pas fait ».
- **Comparer avec une autre version** de la même offre : emplacement par
  emplacement, différence mot à mot (`diff.js`), et « Reprendre le texte de
  la vN » pour un emplacement ou tout le document.

## Profil : le formulaire

**Réglages → Profil de référence** est un formulaire : identité (photo,
nationalité FR/EN, date de naissance + « né/née », case « imprimer sur le
modèle B »), coordonnées (adresse, code postal, ville, permis FR/EN, liens
dont le libellé est imprimé tel quel), langues (langue, niveau à choisir, certification, note privée,
case « afficher le code CECRL », ligne imprimée en FR et en EN sous chaque
langue), expériences et formations (lieu et intitulé FR/EN, dates AAAA-MM,
faits un par ligne), compétences (nom du groupe FR **et EN**), centres
d'intérêt FR/EN, engagements associatifs (structure, rôle et description
FR/EN), certifications, garde-fous. Le JSON reste accessible sous
« Avancé », mais il n'y a plus à y toucher. Enregistrer crée un brouillon ;
le valider le rend utilisable par le score et les documents.

**Photo** : `POST /api/vie/profile/photo` (propriétaire seulement) reconnaît
l'image à ses octets (JPEG, PNG, WebP — pas de SVG), la recadre en 3:4
(600 × 800, cadrage sur le visage par `sharp.strategy.attention`), la
réencode en JPEG sans métadonnées et la range sous `uploads/vie/photos/`
(mode 600). Elle est servie par `GET /api/vie/profile/photo/:id` derrière la
garde, `Cache-Control: private, no-store`. La veille ne reçoit ni la photo,
ni la nationalité, ni la date de naissance, ni les coordonnées ; un
brouillon de profil qu'elle propose ne peut pas les effacer
(`profile.js#keepHidden`).

`src/components/vie/levels.js` est le miroir d'affichage de
`server/vie/languages.js` (même tables, même phrase) ; un test vérifie que
l'aperçu du formulaire et le CV impriment la même ligne.

## Pages

Pages n'a pas d'export en ligne de commande et le format n'est pas public :
le seul `.pages` honnête est celui que **Pages enregistre**. Le convertisseur
tourne donc sur mon Mac et n'envoie mes CV à aucun service tiers ni à iCloud.

### Mise en place (une fois)

1. Sur le site : Réglages → Accès de service → « Convertisseur Pages ».
   Copier le jeton affiché (une seule fois).
2. Sur le Mac (Node 22, Pages installé dans `/Applications`) :

   ```bash
   git clone <titisite> ~/titisite && cd ~/titisite && npm ci --omit=dev
   security add-generic-password -a "$USER" -s titisite-vie-converter -w 'vie_cvt_…'
   VIE_BASE_URL=https://baptiste-niszczota.com node scripts/vie-pages-converter.mjs --check
   ```

3. Première conversion à la main, pour accepter l'autorisation macOS
   « Terminal veut contrôler Pages » :

   ```bash
   VIE_BASE_URL=https://baptiste-niszczota.com node scripts/vie-pages-converter.mjs
   ```

4. Agent `launchd` toutes les 10 minutes, session ouverte —
   `~/Library/LaunchAgents/com.baptiste.vie-pages.plist` :

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0"><dict>
     <key>Label</key><string>com.baptiste.vie-pages</string>
     <key>ProgramArguments</key><array>
       <string>/usr/local/bin/node</string>
       <string>/Users/MOI/titisite/scripts/vie-pages-converter.mjs</string>
     </array>
     <key>EnvironmentVariables</key><dict>
       <key>VIE_BASE_URL</key><string>https://baptiste-niszczota.com</string>
     </dict>
     <key>StartInterval</key><integer>600</integer>
     <key>StandardOutPath</key><string>/tmp/vie-pages.log</string>
     <key>StandardErrorPath</key><string>/tmp/vie-pages.log</string>
   </dict></plist>
   ```

   ```bash
   launchctl load ~/Library/LaunchAgents/com.baptiste.vie-pages.plist
   ```

### Fonctionnement

`POST /converter/jobs/claim` réserve au plus 4 tâches pour 10 minutes (bail).
Pour chacune : télécharger le `.docx` dans un dossier temporaire `0700`,
vérifier son SHA-256, `osascript -l JavaScript` ouvre et **enregistre** dans
Pages (les chemins passent en arguments, jamais dans le texte du script),
contrôle du paquet, `PUT /converter/jobs/:id/result` avec
`X-Content-SHA256`. Le dossier temporaire est effacé. Trois échecs → la
version reste « Pages en échec », Word et PDF ne sont pas touchés.

Révoquer le jeton dans les Réglages arrête tout ; la carte repasse à « Pages
natif : non configuré » pour les adaptations suivantes.

> Non testé sur un vrai Mac depuis la session qui l'a écrit : la vérification
> côté serveur (paquet réel accepté, `.docx` renommé refusé, empreinte
> fausse refusée) l'est, le dialogue avec Pages ne l'est pas.

## Notifications

Contrat côté téléphone : `contracts/titisite-vie--mon-focus.md` du dépôt
AndroidApp.

- Charge **données seules**, minimale :
  `{ v: "1", event_id, type, path, created_at, expires_at }`. Ni titre, ni
  entreprise, ni lien de document, ni jeton. Le texte affiché vient de
  `GET /mobile/events/:id`, relu par Mon Focus avec son jeton d'appareil.
- Types visibles : `new_offer`, `evening_reminder`, `test` (priorité haute).
  Silencieux : `documents_ready`, `sync` (priorité normale, `collapse_key`).
- Écran verrouillé : texte **générique** par défaut (« Nouvelle offre
  V.I.E. », « 2 candidatures à envoyer ») ; Réglages → Notifications pour
  afficher le poste.
- Étiquettes stables : `vie_new_offer`, `vie_reminder_<date>` ; Mon Focus
  déduplique par `event_id`.
- **Sans FCM**, rien n'est perdu : les événements restent dans
  `GET /mobile/feed`, que Mon Focus relève périodiquement (WorkManager,
  ~15 min au mieux, selon Android). La réception n'est **jamais instantanée
  garantie** : Android peut retarder les deux chemins (Doze, économiseur).
- Accusés : `received`, `displayed`, `opened`, `dismissed`, `stale` →
  Réglages → Diagnostic.

### Activer FCM

1. Projet Firebase, application Android `fr.monfocus` (et `fr.monfocus.debug`
   si besoin). Le `google-services.json` va côté Mon Focus (voir son
   `docs/INTEGRATIONS.md`).
2. Compte de service avec le rôle « Firebase Cloud Messaging API Admin ».
   Clé JSON **hors du dépôt** : `/etc/titisite/vie-fcm.json`, `chmod 600`,
   propriétaire l'utilisateur du service.
3. `.env` : `VIE_FCM_SERVICE_ACCOUNT_FILE=/etc/titisite/vie-fcm.json`, puis
   redémarrer. Réglages → Diagnostic affiche « FCM configuré ».

Le serveur n'appelle que `https://oauth2.googleapis.com/token` et
`https://fcm.googleapis.com/v1/…` ; un `token_uri` différent dans la clé est
refusé.

## Configuration

| Variable | Défaut | Rôle |
|---|---|---|
| `VIE_OWNER_EMAIL` | `AUTHOR_OWNER_EMAIL`, puis `ADMIN_EMAIL` | seul compte propriétaire |
| `VIE_FCM_SERVICE_ACCOUNT_FILE` | — | clé FCM (sans elle : relevé seulement) |
| `VIE_NEW_OFFER_GROUP_SEC` | `20` | fenêtre de regroupement (0–300) |
| `VIE_NOTIFY_INTERVAL_MS` | `10000` | cadence du notifieur |

Tout le reste se règle dans `/vie/reglages` et vit en base (`vie_settings`).

## Sauvegarde et restauration

`deploy/backup.sh` couvre déjà tout : `data.sqlite` (tables `vie_*`) par
`.backup`, et le dossier `uploads/` entier, donc `uploads/vie/`. Rien à
ajouter. La clé FCM (`/etc/titisite/vie-fcm.json`) n'est **pas** dans la
sauvegarde : la garder à part (gestionnaire de mots de passe) ou en recréer
une dans Firebase.

Restauration :

```bash
pm2 stop titisite
cp sauvegarde/data.sqlite data.sqlite
rsync -a sauvegarde/uploads/ uploads/
pm2 start titisite
```

Au démarrage : migrations additives, reprise des rendus interrompus,
notifieur et rappel relancés. Un rappel dont la fenêtre est passée pendant
l'arrêt est noté « manqué », jamais envoyé en retard. Les jetons (veille,
convertisseur, appareils) survivent à la restauration ; un appareil associé
**après** la sauvegarde devra être réassocié.

## Tests et limites

```bash
node --test test/vie.test.js test/vie-logic.test.js test/vie-cv.test.js test/vie-editing.test.js
```

`test/vie.test.js` démarre un vrai serveur (accès, import, notification,
documents, téléchargements, Pages, mobile, révocations) ;
`test/vie-logic.test.js` teste en mémoire le rappel (heure d'été, fuseau
Asie, redémarrage, fenêtre manquée), le regroupement, le score, les noms et
les liens.

Limites connues :

- Pas de vrai téléphone, de vrai Mac ni de production dans les tests : FCM
  est remplacé par un fournisseur fichier (`VIE_PUSH_PROVIDER=file`), Pages
  par un paquet construit.
- Le rendu DOCX/PDF suit une mise en page fixe par modèle ; mes originaux
  déposés servent de référence à la veille, pas de gabarit au moteur.
- `test/vie-cv.test.js` : langues, tri, libellés anglais, mesure d'une page,
  aperçu (sources, mesures des lignes), échelle du Word, style (couleur,
  sections masquées, ordre, taille fixée, rendu par défaut identique),
  preuves d'un mot-clé, modes de validation, relecture.
- `test/vie-editing.test.js` : la logique du navigateur sans navigateur —
  source de l'aperçu → endroit du contenu (mêmes règles que `normalizeCv`),
  coupes les moins chères, style (parité avec le serveur), ajout d'une
  preuve, différence mot à mot et reprise d'un emplacement.
- L'édition sur la page elle-même (calque, focus, menus) n'est vérifiée que
  par un parcours Playwright lancé à la main, pas en intégration continue.
- La relecture d'une version corrigée attend le passage suivant de la veille :
  rien n'est instantané.
- Le score dépend des `match` fournis par la veille : le site les borne et les
  pondère, il ne lit pas l'annonce lui-même.
