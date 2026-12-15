import { EXERCISES, PROGRAM_DAYS, getDayByKey, getDefaultDayKey } from './data.js';
import {
  getTodayIso,
  loadState,
  saveState,
  syncDailyCoins,
  getExerciseNote,
  setExerciseNote,
  getLastPerformance,
  getTargetRepsForSet,
  getOrCreateDayDraft,
  isExerciseComplete,
  countCompletedExercises,
  finishDaySession,
  exportBackupJSON,
  importBackupJSON
} from './storage.js';
import { getExerciseImageSrc, syncImagesToLocalStorage } from './imageCache.js';
import { createFxEngine, vibrate } from './fx.js';
import { initRestTimer } from './timer.js';
import { renderStatsView } from './stats.js';
import { createCalendarController } from './calendar.js';
import { createJournalController } from './journal.js';
import { createRoutineController } from './routine.js';

// ============================================================================
// Daily Coin Motivation Tiers (15, 40, 65, 100+)
// ============================================================================
const DAILY_TIERS = [
  { min: 100, className: 'tier-100', icon: '👑', label: 'PALIER 100+ 👑', name: 'Mythique', next: null, colors: ['#F472B6', '#FFE28A', '#F5B841', '#FFFFFF'] },
  { min: 65,  className: 'tier-65',  icon: '★',  label: 'PALIER 65 ★',   name: 'Or',       next: 100,  colors: ['#FFE28A', '#F5B841', '#FFFFFF'] },
  { min: 40,  className: 'tier-40',  icon: '🔥', label: 'PALIER 40 🔥',  name: 'Cyan',     next: 65,   colors: ['#38BDF8', '#7DD3FC', '#FFFFFF'] },
  { min: 15,  className: 'tier-15',  icon: '⚡', label: 'PALIER 15 ⚡',  name: 'Émeraude', next: 40,   colors: ['#4ADE80', '#22C55E', '#D1FAE5'] },
  { min: 0,   className: 'tier-0',   icon: '☀',  label: 'Démarrage',     name: 'Départ',   next: 15,   colors: ['#9AA3BA', '#FFFFFF'] }
];
const TIER_CLASS_NAMES = DAILY_TIERS.map((t) => t.className);

function getDailyTier(count) {
  for (const tier of DAILY_TIERS) {
    if (count >= tier.min) return tier;
  }
  return DAILY_TIERS[DAILY_TIERS.length - 1];
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================================
// App State & DOM Refs
// ============================================================================
let state = loadState();
let activeTab = 'workout';
let activeDayKey = getDefaultDayKey();
let selectedStatsExerciseId = 'tractions';
let selectedStatsPointIdx = null;
let editingNoteExId = null;
let toastTimer = null;

const headerDailyPill = document.getElementById('header-daily-pill');
const headerDailyIcon = document.getElementById('header-daily-icon');
const headerDailyCount = document.getElementById('header-daily-count');
const headerDailyFill = document.getElementById('header-daily-fill');
const headerCoinPill = document.getElementById('header-coin-pill');
const headerCoinCount = document.getElementById('header-coin-count');

const dayTabsEl = document.getElementById('day-tabs');
const sessionDayTitle = document.getElementById('session-day-title');
const sessionDaySub = document.getElementById('session-day-sub');
const sessionProgressBadge = document.getElementById('session-progress-badge');
const sessionProgressFill = document.getElementById('session-progress-fill');
const exercisesListEl = document.getElementById('exercises-list');
const btnFinishSession = document.getElementById('btn-finish-session');
const btnFinishLabel = document.getElementById('btn-finish-label');
const btnFinishPartial = document.getElementById('btn-finish-partial');

const viewWorkout = document.getElementById('view-workout');
const viewRoutine = document.getElementById('view-routine');
const viewCalendar = document.getElementById('view-calendar');
const viewJournal = document.getElementById('view-journal');
const viewStats = document.getElementById('view-stats');
const routineRoot = document.getElementById('routine-root');
const calendarRoot = document.getElementById('calendar-root');
const journalRoot = document.getElementById('journal-root');
const statsRoot = document.getElementById('stats-root');

const victoryModal = document.getElementById('victory-modal');
const victorySub = document.getElementById('victory-sub');
const victoryGrid = document.getElementById('victory-grid');
const btnVictoryClose = document.getElementById('btn-victory-close');
const toastEl = document.getElementById('app-toast');
const importJsonInput = document.getElementById('import-json-input');

const fx = createFxEngine(document.getElementById('fx-canvas'));

const routineController = createRoutineController({
  rootEl: routineRoot,
  onCelebrate: (kind, rect) => {
    if (kind === 'week') {
      fx.spawnSessionVictoryCelebration();
    } else if (rect) {
      fx.spawnSparks(
        rect.left + rect.width * 0.5,
        rect.top + rect.height * 0.5,
        24,
        ['#38BDF8', '#4ADE80', '#22C55E', '#FFFFFF']
      );
      fx.ensureRunning();
    }
  },
  onToast: (msg, dur) => showToast(msg, dur)
});

const calendarController = createCalendarController({
  rootEl: calendarRoot,
  getState: () => state
});

const journalController = createJournalController({
  rootEl: journalRoot,
  onToast: (msg) => showToast(msg)
});

// ============================================================================
// Helpers
// ============================================================================
function showToast(msg, duration = 2600) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, duration);
}

function triggerPillBump(el) {
  if (!el) return;
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
  clearTimeout(el._bumpTimer);
  el._bumpTimer = setTimeout(() => {
    el.classList.remove('bump');
  }, 180);
}

function updateHeaderCoins(bump = false) {
  if (syncDailyCoins(state)) {
    saveState(state);
  }
  const dailyVal = state.dailyCoins.count;
  const tier = getDailyTier(dailyVal);
  const progressPct = tier.next === null
    ? 100
    : Math.min(100, Math.round(((dailyVal - tier.min) / (tier.next - tier.min)) * 100));

  headerDailyCount.textContent = String(dailyVal);
  headerDailyIcon.textContent = tier.icon;
  headerDailyFill.style.width = `${progressPct}%`;
  headerDailyPill.classList.remove(...TIER_CLASS_NAMES);
  headerDailyPill.classList.add(tier.className);
  headerDailyPill.setAttribute(
    'aria-label',
    `Pièces du jour : ${dailyVal}, palier ${tier.name}`
  );

  headerCoinCount.textContent = String(state.coins);

  if (bump) {
    triggerPillBump(headerCoinPill);
    triggerPillBump(headerDailyPill);
  }
}

headerDailyPill.addEventListener('click', () => {
  vibrate(8);
  syncDailyCoins(state);
  const count = state.dailyCoins.count;
  const tier = getDailyTier(count);
  if (tier.next !== null) {
    const remaining = tier.next - count;
    showToast(`Jour : ${count} coins (${tier.name}) · Plus que ${remaining} avant le palier ${tier.next} !`, 3000);
  } else {
    showToast(`Jour : ${count} coins · Palier max 100+ atteint 👑`, 3000);
  }
});

function wasDayDoneToday(dayKey) {
  const today = getTodayIso();
  return state.sessions.some((s) => s.dayKey === dayKey && s.date === today);
}

// ============================================================================
// Render Day Selector & Session Banner
// ============================================================================
function renderDayTabs() {
  const todayDefault = getDefaultDayKey();
  dayTabsEl.innerHTML = PROGRAM_DAYS.map((day) => {
    const isActive = day.key === activeDayKey;
    const isToday = day.key === todayDefault;
    const doneToday = wasDayDoneToday(day.key);
    return `
      <button
        type="button"
        class="day-tab ${isActive ? 'active' : ''} ${isToday ? 'is-today' : ''} ${doneToday ? 'done-today' : ''}"
        data-day-key="${day.key}"
        aria-pressed="${isActive}"
      >
        <span>${day.shortLabel}</span>
        <span class="day-tab-dot" aria-hidden="true"></span>
      </button>
    `;
  }).join('');
}

function updateSessionProgressUI() {
  const day = getDayByKey(activeDayKey);
  const draft = getOrCreateDayDraft(state, activeDayKey);
  const completedCount = countCompletedExercises(activeDayKey, draft);
  const totalCount = day.exercises.length;
  const pct = Math.round((completedCount / totalCount) * 100);

  sessionDayTitle.textContent = day.label;
  sessionDaySub.textContent = day.subtitle;
  sessionProgressBadge.textContent = `${completedCount} / ${totalCount}`;
  sessionProgressBadge.classList.toggle('complete', completedCount === totalCount);
  sessionProgressFill.style.width = `${pct}%`;
  sessionProgressFill.classList.toggle('complete', completedCount === totalCount);

  // Count whether at least one set anywhere is validated (for optional partial save)
  let anySetDone = false;
  for (const exId of day.exercises) {
    const exDraft = draft.exercises[exId];
    if (exDraft && exDraft.sets.some((s) => s.done)) {
      anySetDone = true;
      break;
    }
  }

  if (completedCount === totalCount) {
    btnFinishSession.disabled = false;
    btnFinishLabel.textContent = 'Terminer & enregistrer la séance';
    btnFinishPartial.hidden = true;
  } else {
    btnFinishSession.disabled = true;
    btnFinishLabel.textContent = `Complète les ${totalCount} exercices (${completedCount}/${totalCount})`;
    btnFinishPartial.hidden = !anySetDone;
  }
}

// ============================================================================
// Render Exercise Cards
// ============================================================================
function buildSetRowHtml(exId, setIdx, setObj, targetReps) {
  const isBonus = setIdx === 3;
  const hasTarget = targetReps !== null && targetReps > 0;
  let thresholdClass = '';
  let floorClass = '';
  let floorLabel = isBonus ? 'bonus' : 'libre';
  let progressPct = 0;

  if (hasTarget) {
    progressPct = Math.min(100, Math.round((setObj.reps / targetReps) * 100));
    if (setObj.reps > targetReps) {
      thresholdClass = 'is-beaten';
      floorClass = 'beaten';
      floorLabel = `+${setObj.reps - targetReps} ★`;
    } else if (setObj.reps === targetReps) {
      thresholdClass = 'is-matched';
      floorClass = 'matched';
      floorLabel = `= ${targetReps} ✓`;
    } else {
      floorLabel = `cible ${targetReps}`;
    }
  }

  return `
    <div class="set-row ${isBonus ? 'is-bonus' : ''} ${setObj.done ? 'is-done' : ''} ${thresholdClass}" data-set-idx="${setIdx}">
      ${hasTarget ? `<div class="set-target-bar" style="width: ${progressPct}%" aria-hidden="true"></div>` : ''}
      <div class="set-meta">
        <div class="set-label-row">
          <span class="set-label">${isBonus ? 'S4 ★' : `S${setIdx + 1}`}</span>
          ${isBonus ? `<button type="button" class="btn-remove-bonus" data-action="remove-set4" data-ex-id="${exId}" aria-label="Retirer la série 4">×</button>` : ''}
        </div>
        <span class="set-floor ${floorClass}">${floorLabel}</span>
      </div>

      <div class="rep-stepper">
        <button
          type="button"
          class="btn-step btn-step-minus"
          data-action="dec-rep"
          data-ex-id="${exId}"
          data-set-idx="${setIdx}"
          ${setObj.reps <= 0 ? 'disabled' : ''}
          aria-label="Retirer une répétition"
        >−</button>

        <div class="rep-value-wrap">
          <span class="rep-value">${setObj.reps}</span>
          <span class="rep-unit">reps</span>
        </div>

        <button
          type="button"
          class="btn-step btn-step-plus"
          data-action="inc-rep"
          data-ex-id="${exId}"
          data-set-idx="${setIdx}"
          aria-label="Ajouter une répétition"
        >+</button>
      </div>

      <button
        type="button"
        class="btn-check-set"
        data-action="toggle-set"
        data-ex-id="${exId}"
        data-set-idx="${setIdx}"
        ${setObj.reps <= 0 && !setObj.done ? 'disabled' : ''}
        aria-pressed="${setObj.done}"
        aria-label="${setObj.done ? 'Série validée' : 'Valider la série'}"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>
  `;
}

function buildExerciseNoteHtml(exId) {
  const note = getExerciseNote(state, exId);
  if (editingNoteExId === exId) {
    return `
      <div class="exercise-note-edit" data-note-editor="${exId}">
        <input
          type="text"
          class="exercise-note-input"
          data-note-input="${exId}"
          value="${escapeHtml(note)}"
          maxlength="140"
          placeholder="Ex : 20 kg · siège 3 · prise neutre"
          aria-label="Note pour cet exercice"
        />
        <button
          type="button"
          class="btn-note-save"
          data-action="save-note"
          data-ex-id="${exId}"
          aria-label="Enregistrer la note"
        >✓</button>
      </div>
    `;
  }

  return `
    <button
      type="button"
      class="exercise-note-display ${note ? 'has-note' : ''}"
      data-action="edit-note"
      data-ex-id="${exId}"
      aria-label="${note ? `Modifier la note : ${escapeHtml(note)}` : 'Ajouter une note'}"
    >
      <span class="exercise-note-text">${note ? escapeHtml(note) : '+ Ajouter une note (poids, réglage...)'}</span>
      <span class="exercise-note-edit-icon" aria-hidden="true">✎</span>
    </button>
  `;
}

function buildExerciseCardHtml(exId, orderIndex, draft) {
  const ex = EXERCISES[exId];
  const exDraft = draft.exercises[exId];
  const lastPerf = getLastPerformance(state, exId);
  const complete = isExerciseComplete(exDraft);
  const hasBonusDone = exDraft.sets.length === 4 && exDraft.sets[3].done;
  const doneCount = exDraft.sets.filter((s) => s.done).length;
  const totalCurrentReps = exDraft.sets.reduce((acc, s) => acc + s.reps, 0);

  const statusText = complete
    ? (hasBonusDone ? '4/4 ★' : '3/3 ✓')
    : `${Math.min(3, doneCount)}/3`;

  let prevBarHtml = '';
  if (lastPerf) {
    const diff = totalCurrentReps - lastPerf.total;
    const diffBadge = diff > 0
      ? `<span class="prev-delta beaten">+${diff} ★</span>`
      : diff === 0
        ? `<span class="prev-delta positive">= ${lastPerf.total} ✓</span>`
        : `<span class="prev-delta neutral">${totalCurrentReps} / ${lastPerf.total}</span>`;
    prevBarHtml = `
      <div class="exercise-prev-bar">
        <span>Dernière fois : <span class="prev-sets-values">${lastPerf.sets.join(' · ')}</span></span>
        ${diffBadge}
      </div>
    `;
  } else {
    prevBarHtml = `
      <div class="exercise-prev-bar">
        <span>Première séance — définis ta base</span>
        <span class="prev-delta neutral">${totalCurrentReps} reps</span>
      </div>
    `;
  }

  const setsHtml = exDraft.sets.map((setObj, idx) => {
    const targetReps = getTargetRepsForSet(state, exId, idx);
    return buildSetRowHtml(exId, idx, setObj, targetReps);
  }).join('');

  const addSet4Btn = exDraft.sets.length < 4
    ? `<button type="button" class="btn-add-set4" data-action="add-set4" data-ex-id="${exId}">+ Série 4 (bonus facultatif)</button>`
    : '';

  const completeRibbon = complete
    ? `<div class="complete-ribbon"><span>✓ 3 séries validées</span><span>${hasBonusDone ? 'Série 4 bonus ★' : 'Série 4 dispo si tu veux'}</span></div>`
    : '';

  return `
    <article
      class="exercise-card ${complete ? 'is-complete' : ''} ${hasBonusDone ? 'has-bonus' : ''}"
      data-exercise-card="${exId}"
    >
      <div class="exercise-media">
        <img src="${getExerciseImageSrc(ex)}" data-ex-id="${ex.id}" alt="${ex.name}" loading="eager" />
        <span class="exercise-order-chip">0${orderIndex + 1}</span>
        <span class="exercise-status-chip">${statusText}</span>
      </div>
      <div class="exercise-body">
        <div class="exercise-header-row">
          <h2 class="exercise-name">${ex.name}</h2>
          <span class="exercise-muscle">${ex.muscle}</span>
        </div>
        ${ex.repRange ? `<div class="exercise-rep-hint">Recommandé : <span>${ex.repRange}</span></div>` : ''}
        ${buildExerciseNoteHtml(exId)}
        ${prevBarHtml}
        <div class="sets-stack">${setsHtml}</div>
        ${addSet4Btn}
        ${completeRibbon}
      </div>
    </article>
  `;
}

function renderWorkoutView() {
  renderDayTabs();
  const day = getDayByKey(activeDayKey);
  const draft = getOrCreateDayDraft(state, activeDayKey);
  saveState(state);

  exercisesListEl.innerHTML = day.exercises
    .map((exId, idx) => buildExerciseCardHtml(exId, idx, draft))
    .join('');

  updateSessionProgressUI();
}

/**
 * Targeted re-render of a single exercise card so scroll position stays rock solid.
 */
function refreshExerciseCard(exId, { celebrate = false, popSetIdx = null, flashSetIdx = null, focusNote = false } = {}) {
  const day = getDayByKey(activeDayKey);
  const orderIndex = day.exercises.indexOf(exId);
  if (orderIndex === -1) return;

  const draft = getOrCreateDayDraft(state, activeDayKey);
  const oldCard = exercisesListEl.querySelector(`[data-exercise-card="${exId}"]`);
  if (!oldCard) return;

  const wrapper = document.createElement('div');
  wrapper.innerHTML = buildExerciseCardHtml(exId, orderIndex, draft);
  const newCard = wrapper.firstElementChild;
  oldCard.replaceWith(newCard);

  if (focusNote) {
    const input = newCard.querySelector(`[data-note-input="${exId}"]`);
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  if (popSetIdx !== null) {
    const valEl = newCard.querySelector(`.set-row[data-set-idx="${popSetIdx}"] .rep-value`);
    if (valEl) {
      valEl.classList.add('pop');
      setTimeout(() => valEl.classList.remove('pop'), 170);
    }
  }

  if (flashSetIdx !== null) {
    const rowEl = newCard.querySelector(`.set-row[data-set-idx="${flashSetIdx}"]`);
    if (rowEl) {
      rowEl.classList.add('flash-validate');
      setTimeout(() => rowEl.classList.remove('flash-validate'), 450);
    }
  }

  if (celebrate) {
    newCard.classList.add('celebrate-pop');
    fx.spawnExerciseCompleteCelebration(newCard, headerCoinPill);
    setTimeout(() => newCard.classList.remove('celebrate-pop'), 600);
  }

  updateSessionProgressUI();
}

function commitExerciseNote(exId, value) {
  setExerciseNote(state, exId, value);
  editingNoteExId = null;
  refreshExerciseCard(exId);
}

// ============================================================================
// Workout Event Delegation
// ============================================================================
dayTabsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-day-key]');
  if (!btn) return;
  const nextDay = btn.getAttribute('data-day-key');
  if (nextDay === activeDayKey) return;
  vibrate(10);
  editingNoteExId = null;
  activeDayKey = nextDay;
  renderWorkoutView();
});

exercisesListEl.addEventListener('keydown', (e) => {
  const input = e.target.closest('[data-note-input]');
  if (!input) return;
  const exId = input.getAttribute('data-note-input');
  if (e.key === 'Enter') {
    e.preventDefault();
    vibrate(10);
    commitExerciseNote(exId, input.value);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    editingNoteExId = null;
    refreshExerciseCard(exId);
  }
});

exercisesListEl.addEventListener('focusout', (e) => {
  const input = e.target.closest('[data-note-input]');
  if (!input) return;
  const exId = input.getAttribute('data-note-input');
  const nextFocus = e.relatedTarget;
  if (nextFocus && nextFocus.matches(`[data-action="save-note"][data-ex-id="${exId}"]`)) {
    return;
  }
  if (editingNoteExId === exId) {
    commitExerciseNote(exId, input.value);
  }
});

exercisesListEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const action = btn.getAttribute('data-action');
  const exId = btn.getAttribute('data-ex-id');

  if (action === 'edit-note') {
    vibrate(8);
    const prevEditing = editingNoteExId;
    editingNoteExId = exId;
    if (prevEditing && prevEditing !== exId) {
      refreshExerciseCard(prevEditing);
    }
    refreshExerciseCard(exId, { focusNote: true });
    return;
  }

  if (action === 'save-note') {
    vibrate(10);
    const input = exercisesListEl.querySelector(`[data-note-input="${exId}"]`);
    commitExerciseNote(exId, input ? input.value : '');
    return;
  }

  const setIdx = Number(btn.getAttribute('data-set-idx'));
  const draft = getOrCreateDayDraft(state, activeDayKey);
  const exDraft = draft.exercises[exId];
  if (!exDraft) return;

  if (action === 'inc-rep') {
    const setObj = exDraft.sets[setIdx];
    if (!setObj) return;

    syncDailyCoins(state);
    const prevDaily = state.dailyCoins.count;
    setObj.reps += 1;
    // Strict rule: 1 rep = 1 coin (both daily & total)
    state.coins += 1;
    state.dailyCoins.count += 1;
    draft.sessionCoinsEarned = (draft.sessionCoinsEarned || 0) + 1;
    draft.updatedAt = Date.now();
    saveState(state);

    // Every rep earns 1 coin + flying coin animation
    fx.spawnRepCoin(btn, headerCoinPill, () => updateHeaderCoins(true));

    // Check daily motivation tier milestone crossing (15, 40, 65, 100)
    const newDaily = state.dailyCoins.count;
    const prevTier = getDailyTier(prevDaily);
    const newTier = getDailyTier(newDaily);
    if (newTier.min > prevTier.min) {
      fx.spawnDailyTierFx(headerDailyPill, newTier.label, newTier.colors);
      showToast(`🎉 ${newTier.label} atteint aujourd'hui !`, 2600);
    }

    // Visual & FX milestone when matching or surpassing the previous session's rep count (no bonus coins)
    const targetReps = getTargetRepsForSet(state, exId, setIdx);
    let flashThreshold = null;
    if (targetReps !== null) {
      if (setObj.reps === targetReps) {
        fx.spawnThresholdReachedFx(btn, 'matched');
        flashThreshold = setIdx;
      } else if (setObj.reps === targetReps + 1) {
        fx.spawnThresholdReachedFx(btn, 'beaten');
        flashThreshold = setIdx;
      }
    }

    refreshExerciseCard(exId, { popSetIdx: setIdx, flashSetIdx: flashThreshold });
    return;
  }

  if (action === 'dec-rep') {
    const setObj = exDraft.sets[setIdx];
    if (!setObj || setObj.reps <= 0) return;
    vibrate(8);
    syncDailyCoins(state);
    setObj.reps -= 1;
    if (setObj.reps === 0 && setObj.done) {
      setObj.done = false;
    }
    // Strict 1 rep = 1 coin (prevent coin farming on decrement)
    state.coins = Math.max(0, state.coins - 1);
    state.dailyCoins.count = Math.max(0, state.dailyCoins.count - 1);
    draft.sessionCoinsEarned = Math.max(0, (draft.sessionCoinsEarned || 0) - 1);
    draft.updatedAt = Date.now();
    saveState(state);

    updateHeaderCoins(false);
    refreshExerciseCard(exId);
    return;
  }

  if (action === 'toggle-set') {
    const setObj = exDraft.sets[setIdx];
    if (!setObj) return;
    if (!setObj.done && setObj.reps <= 0) {
      showToast('Ajoute au moins 1 répétition pour valider la série.');
      return;
    }
    const wasComplete = isExerciseComplete(exDraft);
    setObj.done = !setObj.done;
    draft.updatedAt = Date.now();

    let triggerCompleteCelebration = false;

    if (setObj.done) {
      // Visual & haptic celebrations ONLY (strict rule: 1 rep = 1 coin, zero completion bonus)
      const rowEl = btn.closest('.set-row') || btn;
      const isNowComplete = isExerciseComplete(exDraft);

      if (isNowComplete && !wasComplete && !exDraft.completedAnimPlayed) {
        exDraft.completedAnimPlayed = true;
        triggerCompleteCelebration = true;
      } else {
        fx.spawnSetValidatedBurst(rowEl, headerCoinPill, 4, null);
      }
    } else {
      vibrate(8);
    }

    saveState(state);
    refreshExerciseCard(exId, {
      celebrate: triggerCompleteCelebration,
      flashSetIdx: setObj.done ? setIdx : null
    });
    return;
  }

  if (action === 'add-set4') {
    if (exDraft.sets.length >= 4) return;
    vibrate(14);
    exDraft.sets.push({ reps: 0, done: false });
    draft.updatedAt = Date.now();
    saveState(state);
    refreshExerciseCard(exId);
    return;
  }

  if (action === 'remove-set4') {
    if (exDraft.sets.length < 4) return;
    vibrate(10);
    const removed = exDraft.sets.pop();
    if (removed && removed.reps > 0) {
      syncDailyCoins(state);
      state.coins = Math.max(0, state.coins - removed.reps);
      state.dailyCoins.count = Math.max(0, state.dailyCoins.count - removed.reps);
      draft.sessionCoinsEarned = Math.max(0, (draft.sessionCoinsEarned || 0) - removed.reps);
      updateHeaderCoins(false);
    }
    draft.updatedAt = Date.now();
    saveState(state);
    refreshExerciseCard(exId);
  }
});

// ============================================================================
// Finish Session & Victory Modal
// ============================================================================
function handleFinishSession(isPartial = false) {
  if (isPartial) {
    const ok = window.confirm('Enregistrer cette séance partielle avec les séries déjà validées ?');
    if (!ok) return;
  }

  const summary = finishDaySession(state, activeDayKey, isPartial);
  if (!summary) {
    showToast('Valide au moins une série avant d\'enregistrer.');
    return;
  }

  const day = getDayByKey(activeDayKey);
  const deltaStr = summary.totalDeltaVsPrev > 0
    ? `+${summary.totalDeltaVsPrev}`
    : `${summary.totalDeltaVsPrev}`;

  const badgeTxt = summary.isComplete ? '🔥 Séance complète' : 'Séance partielle';
  victorySub.textContent = `${day.label} · ${badgeTxt} (${summary.exerciseCount} exo${summary.exerciseCount > 1 ? 's' : ''})`;
  victoryGrid.innerHTML = `
    <div class="victory-stat">
      <div class="victory-stat-val">${summary.totalReps}</div>
      <div class="victory-stat-lbl">Reps totales</div>
    </div>
    <div class="victory-stat">
      <div class="victory-stat-val emerald">${deltaStr}</div>
      <div class="victory-stat-lbl">vs séance préc.</div>
    </div>
    <div class="victory-stat">
      <div class="victory-stat-val">+${summary.coinsEarned}</div>
      <div class="victory-stat-lbl">Pièces (1/rep)</div>
    </div>
    <div class="victory-stat">
      <div class="victory-stat-val emerald">${summary.prCount}</div>
      <div class="victory-stat-lbl">Record${summary.prCount > 1 ? 's' : ''} (PR)</div>
    </div>
  `;

  editingNoteExId = null;
  victoryModal.hidden = false;
  fx.spawnSessionVictoryCelebration();
  renderWorkoutView();
}

btnFinishSession.addEventListener('click', () => handleFinishSession(false));
btnFinishPartial.addEventListener('click', () => handleFinishSession(true));
btnVictoryClose.addEventListener('click', () => {
  victoryModal.hidden = true;
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
victoryModal.addEventListener('click', (e) => {
  if (e.target === victoryModal) {
    victoryModal.hidden = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

// ============================================================================
// Stats & Backup Handlers
// ============================================================================
function refreshStats() {
  renderStatsView({
    rootEl: statsRoot,
    state,
    selectedExerciseId: selectedStatsExerciseId,
    selectedPointIdx: selectedStatsPointIdx,
    onSelectExercise: (exId) => {
      selectedStatsExerciseId = exId;
      selectedStatsPointIdx = null;
      refreshStats();
    },
    onSelectPoint: (idx) => {
      selectedStatsPointIdx = idx;
      refreshStats();
    },
    onExportJson: () => {
      const json = exportBackupJSON(state, journalController.getEntries(), routineController.getState());
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ironcoins-backup-${getTodayIso()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Sauvegarde JSON téléchargée ✓');
    },
    onImportJsonClick: () => {
      importJsonInput.value = '';
      importJsonInput.click();
    },
    onRefreshCache: async () => {
      showToast('Synchronisation des images...');
      const status = await syncImagesToLocalStorage(updateDomImagesForExercise);
      refreshStats();
      showToast(status.isComplete ? `${status.totalCount}/${status.totalCount} images en cache local ✓` : `${status.cachedCount}/${status.totalCount} en cache`);
    }
  });
}

importJsonInput.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const restored = importBackupJSON(text);
    state = restored.state;
    if (restored.journal) {
      journalController.setEntries(restored.journal);
    }
    if (restored.routine) {
      routineController.setState(restored.routine);
    }
    updateHeaderCoins(false);
    renderWorkoutView();
    if (activeTab === 'routine') routineController.render();
    if (activeTab === 'calendar') calendarController.render();
    if (activeTab === 'journal') journalController.render();
    if (activeTab === 'stats') refreshStats();
    showToast('Sauvegarde importée avec succès ✓');
  } catch (err) {
    showToast(err.message || 'Impossible d\'importer ce fichier JSON.');
  }
});

// ============================================================================
// Bottom Tab Switching (4 Tabs: Séance · Calendrier · Journal · Stats)
// ============================================================================
document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab');
    if (tab === activeTab) return;
    vibrate(8);
    activeTab = tab;

    document.querySelectorAll('.nav-item[data-tab]').forEach((b) => {
      const isAct = b.getAttribute('data-tab') === tab;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-current', isAct ? 'page' : 'false');
    });

    viewWorkout.hidden = tab !== 'workout';
    viewRoutine.hidden = tab !== 'routine';
    viewCalendar.hidden = tab !== 'calendar';
    viewJournal.hidden = tab !== 'journal';
    viewStats.hidden = tab !== 'stats';

    if (tab === 'routine') {
      routineController.render();
    } else if (tab === 'calendar') {
      calendarController.render();
    } else if (tab === 'journal') {
      journalController.render();
    } else if (tab === 'stats') {
      refreshStats();
    } else {
      renderWorkoutView();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
});

// Auto-reset ephemeral daily counter if app stayed open past midnight
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    if (syncDailyCoins(state)) {
      saveState(state);
      updateHeaderCoins(false);
    }
    if (activeTab === 'routine') {
      routineController.render();
    }
    if (activeTab === 'calendar') {
      calendarController.render();
    }
  }
});

// ============================================================================
// Image LocalStorage Sync & Service Worker Bootstrap
// ============================================================================
function updateDomImagesForExercise(exId, dataUrl) {
  document.querySelectorAll(`img[data-ex-id="${exId}"]`).forEach((img) => {
    if (img.src !== dataUrl) img.src = dataUrl;
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden && navigator.onLine) {
            reg.update().catch(() => {});
          }
        });
      })
      .catch((err) => {
        console.warn('Service worker registration skipped:', err);
      });
  });
}

// ============================================================================
// Boot
// ============================================================================
updateHeaderCoins(false);
renderWorkoutView();

initRestTimer({
  pillEl: document.getElementById('timer-pill'),
  valueEl: document.getElementById('timer-value'),
  ringEl: document.getElementById('timer-ring-progress'),
  stopBtnEl: document.getElementById('timer-stop-btn'),
  onToast: (msg) => showToast(msg, 3200)
});

registerServiceWorker();

// Cache all 12 GitHub-hosted images into localStorage on first online launch
syncImagesToLocalStorage((exId, dataUrl) => {
  updateDomImagesForExercise(exId, dataUrl);
}).then((status) => {
  if (activeTab === 'stats') refreshStats();
  if (status.isComplete) {
    console.info(`IronCoins: ${status.cachedCount}/${status.totalCount} images cached in localStorage (${status.approxKB} KB).`);
  }
});
