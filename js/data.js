export const EXERCISES = {
  'tractions': {
    id: 'tractions',
    name: 'Tractions',
    muscle: 'Dos · Grand dorsal',
    repRange: '6–10 reps',
    image: './assets/exercises/tractions.webp'
  },
  'chest-press': {
    id: 'chest-press',
    name: 'Chest press',
    muscle: 'Pectoraux',
    repRange: '8–12 reps',
    image: './assets/exercises/chest-press.webp'
  },
  'seated-cable-rows': {
    id: 'seated-cable-rows',
    name: 'Seated cable rows',
    muscle: 'Dos · Épaisseur',
    repRange: '10–12 reps',
    image: './assets/exercises/seated-cable-rows.webp'
  },
  'leaning-lateral-raise': {
    id: 'leaning-lateral-raise',
    name: 'Leaning lateral raise',
    muscle: 'Épaules · Latéral',
    repRange: '12–15 reps',
    image: './assets/exercises/leaning-lateral-raise.webp'
  },
  'pushdown-straight-bar': {
    id: 'pushdown-straight-bar',
    name: 'Pushdown straight bar',
    muscle: 'Triceps',
    repRange: '10–15 reps',
    image: './assets/exercises/pushdown-straight-bar.webp'
  },
  'vertical-leg-press': {
    id: 'vertical-leg-press',
    name: 'Vertical leg press',
    muscle: 'Quadriceps · Jambes',
    repRange: '10–15 reps',
    image: './assets/exercises/vertical-leg-press.webp'
  },
  'romanian-deadlift': {
    id: 'romanian-deadlift',
    name: 'Soulevé de terre roumain',
    muscle: 'Ischios · Chaîne post.',
    repRange: '8–12 reps',
    image: './assets/exercises/romanian-deadlift.webp'
  },
  'cable-curl': {
    id: 'cable-curl',
    name: 'Cable curl',
    muscle: 'Biceps',
    repRange: '10–15 reps',
    image: './assets/exercises/cable-curl.webp'
  },
  'hip-thrust': {
    id: 'hip-thrust',
    name: 'Hip thrust haltères',
    muscle: 'Fessiers',
    repRange: '10–15 reps',
    image: './assets/exercises/hip-thrust.webp'
  },
  'face-pull': {
    id: 'face-pull',
    name: 'Face pull',
    muscle: 'Arrière d\'épaules',
    repRange: '15–20 reps',
    image: './assets/exercises/face-pull.webp'
  },
  'cable-overhead-extension': {
    id: 'cable-overhead-extension',
    name: 'Cable overhead extension',
    muscle: 'Triceps · Chef long',
    repRange: '12–15 reps',
    image: './assets/exercises/cable-overhead-extension.webp'
  },
  'brachialis-curl': {
    id: 'brachialis-curl',
    name: 'Brachialis curl',
    muscle: 'Brachial · Avant-bras',
    repRange: '10–15 reps',
    image: './assets/exercises/brachialis-curl.webp'
  }
};

export const EXERCISE_LIST = Object.values(EXERCISES);

export const PROGRAM_DAYS = [
  {
    key: 'lundi',
    shortLabel: 'Lun',
    label: 'Lundi',
    subtitle: 'Haut du corps · Push / Pull A',
    jsDay: 1,
    exercises: [
      'tractions',
      'chest-press',
      'seated-cable-rows',
      'leaning-lateral-raise',
      'pushdown-straight-bar'
    ]
  },
  {
    key: 'mardi',
    shortLabel: 'Mar',
    label: 'Mardi',
    subtitle: 'Bas du corps & Bras A',
    jsDay: 2,
    exercises: [
      'vertical-leg-press',
      'romanian-deadlift',
      'cable-curl',
      'hip-thrust',
      'face-pull'
    ]
  },
  {
    key: 'jeudi',
    shortLabel: 'Jeu',
    label: 'Jeudi',
    subtitle: 'Haut du corps · Push / Pull B',
    jsDay: 4,
    exercises: [
      'tractions',
      'chest-press',
      'seated-cable-rows',
      'leaning-lateral-raise',
      'cable-overhead-extension'
    ]
  },
  {
    key: 'vendredi',
    shortLabel: 'Ven',
    label: 'Vendredi',
    subtitle: 'Bas du corps & Bras B',
    jsDay: 5,
    exercises: [
      'vertical-leg-press',
      'romanian-deadlift',
      'brachialis-curl',
      'hip-thrust',
      'face-pull'
    ]
  }
];

export function getDayByKey(key) {
  return PROGRAM_DAYS.find((d) => d.key === key) || PROGRAM_DAYS[0];
}

/**
 * Picks today's workout day if Mon/Tue/Thu/Fri, otherwise the next upcoming workout day.
 */
export function getDefaultDayKey(now = new Date()) {
  const dow = now.getDay(); // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  if (dow === 1) return 'lundi';
  if (dow === 2) return 'mardi';
  if (dow === 3 || dow === 4) return 'jeudi';
  if (dow === 5) return 'vendredi';
  return 'lundi';
}
