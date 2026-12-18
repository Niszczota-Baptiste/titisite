// « Ma vision », dépliée sous la citation dans la section Écriture.
// Ces textes sont les VALEURS PAR DÉFAUT : l'admin les remplace depuis
// Écriture → Ma vision (document `writing_vision` de site_settings, normalisé
// par server/settings/vision.js). Chaque langue a la même forme (titre, intro,
// étapes, le cycle, la conclusion).
import { UI, VISION_QUOTE } from './strings';

export const VISION_LANGS = ['fr', 'en', 'ko'];

// Miroir de server/settings/vision.js#VISION_DEFAULT_DESIGN.
export const VISION_DEFAULT_DESIGN = {
  mode: 'full',
  defaultOpen: false,
  emblem: 'chemin',
  accent: '',
  surface: 'verre',
  align: 'gauche',
  quoteSize: 'normal',
  steps: 'grille',
  showNumbers: true,
  showTitle: true,
  showIntro: true,
  showCycle: true,
  showOutro: true,
};

// Choix proposés dans l'admin (valeurs = server/settings/vision.js#VISION_ENUMS).
export const VISION_CHOICES = {
  mode: [
    { value: 'full', label: 'Citation + explication dépliable' },
    { value: 'quote', label: 'Citation seule (aperçu masqué)' },
  ],
  emblem: [
    { value: 'chemin', label: 'Chemin et montagnes' },
    { value: 'plume', label: 'Plume' },
    { value: 'livre', label: 'Livre ouvert' },
    { value: 'boussole', label: 'Boussole' },
    { value: 'horizon', label: 'Soleil sur l’horizon' },
    { value: 'aucun', label: 'Aucun' },
  ],
  surface: [
    { value: 'verre', label: 'Verre (comme le reste du site)' },
    { value: 'lueur', label: 'Lueur (teinte d’accent plus présente)' },
    { value: 'papier', label: 'Papier (feuille claire, encre sombre)' },
  ],
  align: [
    { value: 'gauche', label: 'Emblème à gauche' },
    { value: 'centre', label: 'Centrée' },
  ],
  quoteSize: [
    { value: 'normal', label: 'Normale' },
    { value: 'grand', label: 'Grande' },
  ],
  steps: [
    { value: 'grille', label: 'Grille (2 colonnes)' },
    { value: 'liste', label: 'Liste (1 colonne)' },
    { value: 'frise', label: 'Frise (chemin vertical)' },
  ],
};

export const WRITING_VISION = {
  fr: {
    title: 'Une direction, pas une destination',
    intro: 'Mes livres partent d’une phrase. Voici ce qu’elle veut dire pour moi.',
    steps: [
      {
        k: 'La perfection',
        t: 'Se connaître entièrement',
        p: 'Pour moi, le bonheur passe par la connaissance de soi : comprendre mes émotions, mes réactions, ma manière d’être au monde. Mais cette connaissance ne sera jamais complète, puisque chaque nouvelle expérience révèle une part de moi que j’ignorais. La perfection est un horizon de connaissance, pas un état de supériorité.',
      },
      {
        k: 'La direction',
        t: 'Un chemin qui me transforme',
        p: 'J’avance grâce à mes réflexions, mes réussites, mes erreurs et mes créations. Et chaque expérience change un peu celui qui la vit : dès que je me comprends mieux, je suis déjà un peu quelqu’un d’autre, qu’il faut de nouveau apprendre à connaître. C’est pour cela que la route ne s’arrête pas.',
      },
      {
        k: 'Les paysages',
        t: 'Ce que les autres apportent',
        p: 'Je ne peux pas me connaître seul. Une musique, un livre, une pensée ou une rencontre me montrent une façon de voir que je n’aurais jamais trouvée moi-même. Ces paysages existent sans moi, et c’est ce qui les rend beaux : on peut faire le même trajet au milieu des montagnes ou le long d’une décharge, ce n’est pas le même voyage.',
      },
      {
        k: 'Le chemin',
        t: 'Ce que je laisse derrière moi',
        p: 'Quand on parle de paysage, on parle souvent d’un chemin. Mes univers sont le mien : ils montrent les sources d’inspiration que j’ai suivies, pas seulement l’endroit où elles m’ont mené. Quelqu’un pourra reprendre ce chemin, découvrir un paysage que j’ai manqué, contourner un obstacle que je n’ai pas su franchir, ou tracer une autre route à partir de mon début. Ce ne serait pas un échec : ce serait la plus belle des réussites.',
      },
    ],
    cycleLabel: 'Le cycle',
    cycle: ['Ce que les autres ont créé', 'Ce que je comprends', 'Ce que je crée', 'Ce que d’autres découvriront'],
    outro: 'Je ne cherche pas à atteindre le bout du chemin. Je veux être de ceux qui permettent à d’autres de continuer à avancer. Comme la dernière page d’un livre : l’histoire se termine, mais les idées qu’elle a fait naître continuent.',
  },
  en: {
    title: 'A direction, not a destination',
    intro: 'My books start from one sentence. Here is what it means to me.',
    steps: [
      {
        k: 'Perfection',
        t: 'Knowing myself fully',
        p: 'To me, happiness comes through knowing myself: understanding my emotions, my reactions, my way of being in the world. But that knowledge will never be complete, since every new experience reveals a part of me I didn’t know. Perfection is a horizon of knowledge, not a state of superiority.',
      },
      {
        k: 'Direction',
        t: 'A path that changes me',
        p: 'I move forward through my thoughts, my successes, my mistakes and my creations. And every experience slightly changes the one who lives it: as soon as I understand myself better, I am already someone a little different, whom I have to get to know again. That is why the road never ends.',
      },
      {
        k: 'Landscapes',
        t: 'What others bring',
        p: 'I can’t know myself alone. A piece of music, a book, a thought or an encounter shows me a way of seeing I would never have found on my own. These landscapes exist without me, and that is what makes them beautiful: you can walk the same distance through mountains or along a landfill — it is not the same journey.',
      },
      {
        k: 'The path',
        t: 'What I leave behind',
        p: 'When we talk about landscapes, we often talk about a path. My universes are mine: they show the sources of inspiration I followed, not only where they led me. Someone may take up this path, find a landscape I missed, get around an obstacle I couldn’t cross, or draw another road from where I started. That wouldn’t be a failure — it would be the finest success.',
      },
    ],
    cycleLabel: 'The cycle',
    cycle: ['What others created', 'What I understand', 'What I create', 'What others will discover'],
    outro: 'I’m not trying to reach the end of the path. I want to be one of those who help others keep moving. Like the last page of a book: the story ends, but the ideas it gave birth to carry on.',
  },
  ko: {
    title: '목적지가 아닌 방향',
    intro: '제 책들은 한 문장에서 시작합니다. 그 문장이 저에게 어떤 의미인지 적어 봅니다.',
    steps: [
      {
        k: '완벽',
        t: '나를 온전히 아는 것',
        p: '저에게 행복은 나 자신을 아는 데서 옵니다. 내 감정과 반응, 세상을 대하는 방식을 이해하는 것이죠. 하지만 그 앎은 결코 완성되지 않습니다. 새로운 경험마다 몰랐던 나의 모습이 드러나기 때문입니다. 완벽은 앎의 지평선이지, 우월함의 상태가 아닙니다.',
      },
      {
        k: '방향',
        t: '나를 바꾸는 길',
        p: '저는 생각과 성공, 실수, 그리고 창작을 통해 나아갑니다. 모든 경험은 그것을 겪는 사람을 조금씩 바꿉니다. 나를 조금 더 이해하는 순간, 저는 이미 조금 다른 사람이 되어 있고, 그 사람을 다시 알아가야 합니다. 그래서 이 길은 끝나지 않습니다.',
      },
      {
        k: '풍경',
        t: '다른 사람들이 주는 것',
        p: '저는 혼자서는 나를 알 수 없습니다. 음악 한 곡, 책 한 권, 하나의 생각이나 만남이 제가 혼자서는 결코 찾지 못했을 시선을 보여 줍니다. 이 풍경들은 저와 상관없이 존재하고, 그래서 아름답습니다. 같은 거리를 걸어도 산 사이를 걷는 것과 쓰레기장 옆을 걷는 것은 같은 여행이 아닙니다.',
      },
      {
        k: '길',
        t: '내가 남기는 것',
        p: '풍경을 이야기할 때 우리는 흔히 길을 이야기합니다. 제 세계관들은 저의 길입니다. 그 길은 제가 어디에 도착했는지뿐 아니라, 제가 따라온 영감의 원천들을 보여 줍니다. 누군가 이 길을 이어받아 제가 놓친 풍경을 발견하거나, 제가 넘지 못한 장애물을 돌아가거나, 제 출발점에서 새로운 길을 낼 수도 있겠지요. 그것은 실패가 아니라 가장 아름다운 성공일 것입니다.',
      },
    ],
    cycleLabel: '순환',
    cycle: ['다른 이들이 만든 것', '내가 이해한 것', '내가 만드는 것', '다른 이들이 발견할 것'],
    outro: '저는 길의 끝에 닿으려는 것이 아닙니다. 다른 사람들이 계속 나아갈 수 있도록 돕는 사람 중 하나가 되고 싶습니다. 책의 마지막 페이지처럼, 이야기는 끝나도 그 이야기가 낳은 생각들은 계속됩니다.',
  },
};

// Texte complet d'une langue, tel que le site l'affiche sans réglage.
export function defaultVisionText(lang) {
  const v = WRITING_VISION[lang] || WRITING_VISION.fr;
  const ui = UI[lang] || UI.fr;
  return {
    kicker: ui.myVision,
    quote: VISION_QUOTE[lang] || VISION_QUOTE.fr,
    signature: '',
    open: ui.readVision,
    close: ui.visionClose,
    title: v.title,
    intro: v.intro,
    steps: v.steps.map((x) => ({ ...x })),
    cycleLabel: v.cycleLabel,
    cycle: [...v.cycle],
    outro: v.outro,
  };
}

// Document complet (design + trois langues) : point de départ de l'éditeur.
export function defaultVisionDoc() {
  return {
    design: { ...VISION_DEFAULT_DESIGN },
    text: Object.fromEntries(VISION_LANGS.map((l) => [l, defaultVisionText(l)])),
  };
}

// Complète un document enregistré (éventuellement partiel ou absent) :
// une langue absente prend le texte par défaut ; dans une langue présente,
// un champ vide masque l'élément, sauf la citation, l'intitulé et les
// boutons, qui reprennent le défaut.
export function fillVisionDoc(doc) {
  const base = defaultVisionDoc();
  if (!doc || typeof doc !== 'object') return base;
  const design = { ...base.design, ...(doc.design || {}) };
  const text = {};
  for (const l of VISION_LANGS) {
    const d = base.text[l];
    const s = doc.text && doc.text[l];
    if (!s) { text[l] = d; continue; }
    text[l] = {
      ...d,
      ...s,
      kicker: s.kicker || d.kicker,
      quote: s.quote || d.quote,
      open: s.open || d.open,
      close: s.close || d.close,
      steps: Array.isArray(s.steps) ? s.steps : d.steps,
      cycle: Array.isArray(s.cycle) ? s.cycle : d.cycle,
    };
  }
  return { design, text };
}
