import { getCachedImageDataUrl } from './imageCache.js';
import { vibrate } from './fx.js';

export const ROUTINE_STORAGE_KEY = 'ironcoins_routine_v1';

export const ROUTINE_CATEGORIES = [
  {
    id: 'core',
    title: 'Gainage & Abdos',
    subtitle: '2 à 3 mini-blocs / semaine · 8–10 min'
  },
  {
    id: 'mobility',
    title: 'Mobilité ciblée',
    subtitle: '3 à 4 fois / semaine · 5–10 min (idéal après le vélo)'
  }
];

export const ROUTINE_EXERCISES = [
  {
    id: 'plank',
    cacheKey: 'routine_plank',
    category: 'core',
    name: 'Planche frontale',
    dosage: '3 × 45–60 s',
    weeklyTarget: 3,
    image: './assets/routine/plank.webp',
    description:
      'En appui sur les avant-bras et la pointe des pieds, aligne épaules, bassin et talons sans creuser le bas du dos. Contracte les abdos et les fessiers, et respire calmement.'
  },
  {
    id: 'side-plank',
    cacheKey: 'routine_side-plank',
    category: 'core',
    name: 'Planche latérale',
    dosage: '3 × 30–45 s / côté',
    weeklyTarget: 3,
    image: './assets/routine/side-plank.webp',
    description:
      'Allongé sur le côté avec le coude sous l’épaule, décolle le bassin pour former une ligne droite des épaules aux chevilles. Garde les hanches hautes sans basculer vers l’avant, puis change de côté.'
  },
  {
    id: 'dead-bug',
    cacheKey: 'routine_dead-bug',
    category: 'core',
    name: 'Dead bug',
    dosage: '3 × 12–15 reps lentes',
    weeklyTarget: 3,
    image: './assets/routine/dead-bug.webp',
    description:
      'Allongé sur le dos, bras tendus vers le plafond et genoux pliés à 90°, plaque fermement le bas du dos au sol. Étends lentement une jambe en expirant sans jamais décoller les lombaires, puis alterne.'
  },
  {
    id: 'hip-flexor-lunge',
    cacheKey: 'routine_hip-flexor-lunge',
    category: 'mobility',
    name: 'Fente basse (psoas)',
    dosage: '2 × 45 s / côté',
    weeklyTarget: 4,
    image: './assets/routine/hip-flexor-lunge.webp',
    description:
      'Un genou au sol (sur un tapis) et l’autre pied devant à 90°. Contracte le fessier de la jambe arrière et avance légèrement le bassin en gardant le buste droit pour ouvrir l’avant de la hanche.'
  },
  {
    id: 'hip-mobility',
    cacheKey: 'routine_hip-mobility',
    category: 'mobility',
    name: 'Mobilité hanches & bassin',
    dosage: '2 × 45 s / côté',
    weeklyTarget: 4,
    image: './assets/routine/hip-mobility.webp',
    description:
      'Allongé sur le dos, ramène un genou vers la poitrine puis bascule-le doucement de l’autre côté en gardant les épaules proches du sol. Respire profondément pour relâcher les hanches et le bas du dos.'
  },
  {
    id: 'thoracic-opener',
    cacheKey: 'routine_thoracic-opener',
    category: 'mobility',
    name: 'Ouverture thoracique & épaules',
    dosage: '2 × 8–10 passages lents',
    weeklyTarget: 4,
    image: './assets/routine/thoracic-opener.webp',
    description:
      'Debout avec un bâton, une serviette ou un élastique tenu large, passe lentement les bras au-dessus de la tête vers l’arrière sans cambrer le bas du dos pour ouvrir la cage thoracique et les épaules.'
  }
];

/**
 * Returns local ISO date (YYYY-MM-DD) of the Monday starting the current week.
 */
export function getCurrentWeekKey(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = d.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function formatWeekLabel(weekKey) {
  const [y, m, d] = weekKey.split('-').map(Number);
  const start = new Date(y, (m || 1) - 1, d || 1);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

function createEmptyRoutineState(weekKey = getCurrentWeekKey()) {
  return {
    weekKey,
    counts: {}
  };
}

function sanitizeRoutineState(raw) {
  const currentWeek = getCurrentWeekKey();
  if (!raw || typeof raw !== 'object') {
    return createEmptyRoutineState(currentWeek);
  }
  if (raw.weekKey !== currentWeek) {
    return createEmptyRoutineState(currentWeek);
  }
  const counts = {};
  const src = raw.counts && typeof raw.counts === 'object' ? raw.counts : {};
  for (const ex of ROUTINE_EXERCISES) {
    const val = Math.floor(Number(src[ex.id]) || 0);
    counts[ex.id] = Math.max(0, Math.min(ex.weeklyTarget, val));
  }
  return {
    weekKey: currentWeek,
    counts
  };
}

function loadRoutineState() {
  try {
    const raw = localStorage.getItem(ROUTINE_STORAGE_KEY);
    if (!raw) return createEmptyRoutineState();
    return sanitizeRoutineState(JSON.parse(raw));
  } catch {
    return createEmptyRoutineState();
  }
}

function saveRoutineState(routineState) {
  try {
    localStorage.setItem(ROUTINE_STORAGE_KEY, JSON.stringify(routineState));
  } catch (err) {
    console.error('Failed to save routine state:', err);
  }
}

function getRoutineImageSrc(ex) {
  return getCachedImageDataUrl(ex.cacheKey) || ex.image;
}

export function createRoutineController({ rootEl, onCelebrate, onToast }) {
  let routineState = loadRoutineState();

  function syncWeek() {
    const currentWeek = getCurrentWeekKey();
    if (routineState.weekKey !== currentWeek) {
      routineState = createEmptyRoutineState(currentWeek);
      saveRoutineState(routineState);
      return true;
    }
    return false;
  }

  function getWeeklyStats() {
    let totalDone = 0;
    let totalTarget = 0;
    let completedExercises = 0;
    for (const ex of ROUTINE_EXERCISES) {
      const done = Math.min(ex.weeklyTarget, Math.max(0, routineState.counts[ex.id] || 0));
      totalDone += done;
      totalTarget += ex.weeklyTarget;
      if (done >= ex.weeklyTarget) completedExercises += 1;
    }
    const pct = totalTarget > 0 ? Math.round((totalDone / totalTarget) * 100) : 0;
    return { totalDone, totalTarget, pct, completedExercises };
  }

  function buildCardHtml(ex) {
    const done = Math.min(ex.weeklyTarget, Math.max(0, routineState.counts[ex.id] || 0));
    const isComplete = done >= ex.weeklyTarget;
    const segments = Array.from({ length: ex.weeklyTarget }, (_, idx) => {
      const filled = idx < done;
      return `<span class="routine-seg ${filled ? 'filled' : ''}" aria-hidden="true"></span>`;
    }).join('');

    return `
      <article class="routine-card ${isComplete ? 'is-complete' : ''}" data-routine-id="${ex.id}">
        <div class="routine-media">
          <img
            src="${getRoutineImageSrc(ex)}"
            data-ex-id="${ex.cacheKey}"
            alt="${ex.name}"
            loading="lazy"
          />
          <span class="routine-cat-chip ${ex.category}">${ex.category === 'core' ? 'Gainage' : 'Mobilité'}</span>
          <span class="routine-count-chip ${isComplete ? 'complete' : ''}">${done} / ${ex.weeklyTarget}${isComplete ? ' ✓' : ''}</span>
        </div>
        <div class="routine-body">
          <div class="routine-header-row">
            <h3 class="routine-name">${ex.name}</h3>
            <span class="routine-dosage">${ex.dosage}</span>
          </div>
          <p class="routine-desc">${ex.description}</p>
          <div class="routine-progress-row">
            <div class="routine-segments" aria-label="${done} sur ${ex.weeklyTarget} réalisés cette semaine">
              ${segments}
            </div>
            <span class="routine-freq-label">${ex.weeklyTarget}× / sem</span>
          </div>
          <div class="routine-actions">
            <button
              type="button"
              class="btn-routine-undo"
              data-routine-action="dec"
              data-routine-id="${ex.id}"
              ${done <= 0 ? 'disabled' : ''}
              aria-label="Retirer une validation pour ${ex.name}"
            >−</button>
            <button
              type="button"
              class="btn-routine-done ${isComplete ? 'completed' : ''}"
              data-routine-action="inc"
              data-routine-id="${ex.id}"
              ${isComplete ? 'disabled' : ''}
            >
              ${isComplete ? '✓ Objectif semaine atteint' : '✓ Fait (+1)'}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function render() {
    syncWeek();
    const { totalDone, totalTarget, pct } = getWeeklyStats();
    const isWeekComplete = pct >= 100;

    const groupsHtml = ROUTINE_CATEGORIES.map((cat) => {
      const items = ROUTINE_EXERCISES.filter((ex) => ex.category === cat.id);
      return `
        <div class="routine-group">
          <div class="routine-group-head">
            <h2 class="routine-group-title">${cat.title}</h2>
            <p class="routine-group-sub">${cat.subtitle}</p>
          </div>
          <div class="routine-list">
            ${items.map((ex) => buildCardHtml(ex)).join('')}
          </div>
        </div>
      `;
    }).join('');

    rootEl.innerHTML = `
      <div class="routine-section">
        <div class="routine-banner ${isWeekComplete ? 'is-complete' : ''}">
          <div class="routine-banner-top">
            <div>
              <h1 class="routine-banner-title">Routine Hebdo</h1>
              <p class="routine-banner-sub">Semaine du ${formatWeekLabel(routineState.weekKey)} · Hors séance</p>
            </div>
            <div class="routine-pct-badge ${isWeekComplete ? 'complete' : ''}">${pct}%</div>
          </div>
          <div class="routine-bar-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progression hebdomadaire routine">
            <div class="routine-bar-fill ${isWeekComplete ? 'complete' : ''}" style="width: ${pct}%"></div>
          </div>
          <div class="routine-banner-foot">
            <span>${totalDone} / ${totalTarget} exercices validés cette semaine</span>
            <span>Reset auto lundi</span>
          </div>
        </div>

        ${groupsHtml}
      </div>
    `;
  }

  rootEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-routine-action]');
    if (!btn || btn.disabled) return;
    const action = btn.getAttribute('data-routine-action');
    const exId = btn.getAttribute('data-routine-id');
    const ex = ROUTINE_EXERCISES.find((item) => item.id === exId);
    if (!ex) return;

    syncWeek();
    const prevStats = getWeeklyStats();
    const current = routineState.counts[exId] || 0;

    if (action === 'inc') {
      if (current >= ex.weeklyTarget) return;
      routineState.counts[exId] = current + 1;
      saveRoutineState(routineState);
      vibrate([14, 24, 18]);

      const rect = btn.getBoundingClientRect();
      const nextStats = getWeeklyStats();
      const justReachedWeek100 = prevStats.pct < 100 && nextStats.pct >= 100;
      const justCompletedEx = routineState.counts[exId] === ex.weeklyTarget;

      render();

      if (justReachedWeek100) {
        if (typeof onCelebrate === 'function') onCelebrate('week', rect);
        if (typeof onToast === 'function') onToast('Routine semaine à 100% ! Bravo 🎯', 3400);
      } else if (justCompletedEx) {
        if (typeof onCelebrate === 'function') onCelebrate('exercise', rect);
        if (typeof onToast === 'function') onToast(`${ex.name} : objectif semaine atteint ✓`, 2400);
      } else {
        if (typeof onToast === 'function') onToast(`${ex.name} validé (${routineState.counts[exId]}/${ex.weeklyTarget})`, 1800);
      }
    } else if (action === 'dec') {
      if (current <= 0) return;
      routineState.counts[exId] = current - 1;
      saveRoutineState(routineState);
      vibrate(8);
      render();
    }
  });

  return {
    render,
    syncWeek,
    getState: () => {
      syncWeek();
      return routineState;
    },
    setState: (raw) => {
      routineState = sanitizeRoutineState(raw);
      saveRoutineState(routineState);
      render();
    }
  };
}
