// Diplômes & certifications (page « Mon parcours »). Se remplit via l'admin
// (onglet « Diplômes & certifs »). Champs d'une entrée :
//   kind         'diplome' | 'certification' | 'langue'
//   title        { fr, en, ko }   intitulé
//   issuer       organisme ou école qui délivre
//   date         date d'obtention, texte libre (« 2024 », « juin 2025 »)
//   expires      fin de validité, texte libre (vide = sans limite)
//   score        niveau ou note (« TOPIK 4 », « C1 », « 945 / 990 »)
//   credentialId numéro du certificat
//   url          lien de vérification (http/https)
//   image        logo ou badge (/api/images/<uuid>)
//   desc         { fr, en, ko }   une phrase de contexte (facultatif)
// Liste vide = la section et sa grande carte ne s'affichent pas.
export const certifications = [];
