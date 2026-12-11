import { EXERCISES, PROGRAM_DAYS, getDayByKey, getDefaultDayKey } from './data.js';
import {
  loadState,
  saveState,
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
import { createGoalsController } from './goals.js';

// ============================================================================
// App State & DOM Refs
// ============================================================================
let state = loadState();
let activeTab = 'workout';
let activeDayKey = getDefaultDayKey();
let selectedStatsExerciseId = 'tractions';
let selectedStatsPointIdx = null;
let toastTimer = null;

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
const viewGoals = document.getElementById('view-goals');
const viewStats = document.getElementById('view-stats');
const goalsRoot = document.getElementById('goals-root');
const statsRoot = document.getElementById('stats-root');
const victoryModal = document.getElementById('victory-modal');
const victorySub = document.getElementById('victory-sub');
const victoryGrid = document.getElementById('victory-grid');
const btnVictoryClose = document.getElementById('btn-victory-close');
const toastEl = document.getElementById('app-toast');
const importJsonInput = document.getElementById('import-json-input');

const fx = createFxEngine(document.getElementById('fx-canvas'));

const goalsController = createGoalsController({
  rootEl: goalsRoot,
  formModalEl: document.getElementById('goal-form-modal'),
  manageModalEl: document.getElementById('goal-manage-modal'),
  headerCoinPill,
  fx,
  onAdjustCoins: (delta, bump) => {
    if (delta !== 0) {
      state.coins = Math.max(0, state.coins + delta);
      saveState(state);
    }
    updateHeaderCoins(bump);
  },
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

function updateHeaderCoins(bump = false) {
  headerCoinCount.textContent = String(state.coins);
  if (bump) {
    headerCoinPill.classList.remove('bump');
    // Force reflow for crisp repeated bounces
    void headerCoinPill.offsetWidth;
    headerCoinPill.classList.add('bump');
    clearTimeout(headerCoinPill._bumpTimer);
    headerCoinPill._bumpTimer = setTimeout(() => {
      headerCoinPill.classList.remove('bump');
    }, 180);
  }
}

function getTodayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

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
function refreshExerciseCard(exId, { celebrate = false, popSetIdx = null, flashSetIdx = null } = {}) {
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

// ============================================================================
// Workout Event Delegation
// ============================================================================
dayTabsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-day-key]');
  if (!btn) return;
  const nextDay = btn.getAttribute('data-day-key');
  if (nextDay === activeDayKey) return;
  vibrate(10);
  activeDayKey = nextDay;
  renderWorkoutView();
});

exercisesListEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const action = btn.getAttribute('data-action');
  const exId = btn.getAttribute('data-ex-id');
  const setIdx = Number(btn.getAttribute('data-set-idx'));
  const draft = getOrCreateDayDraft(state, activeDayKey);
  const exDraft = draft.exercises[exId];
  if (!exDraft) return;

  if (action === 'inc-rep') {
    const setObj = exDraft.sets[setIdx];
    if (!setObj) return;
    setObj.reps += 1;
    state.coins += 1;
    draft.sessionCoinsEarned = (draft.sessionCoinsEarned || 0) + 1;
    draft.updatedAt = Date.now();
    saveState(state);

    // Every rep earns credits + flying coin animation, even below previous session's score
    fx.spawnRepCoin(btn, headerCoinPill, () => updateHeaderCoins(true));

    // Visual & FX milestone when matching or surpassing the previous session's rep count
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
    setObj.reps -= 1;
    if (setObj.reps === 0 && setObj.done) {
      setObj.done = false;
    }
    // Prevent coin farming when stepping back down
    state.coins = Math.max(0, state.coins - 1);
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
      // One-time coin reward when validating a set
      if (!setObj.rewarded) {
        setObj.rewarded = true;
        const setBonus = 3;
        state.coins += setBonus;
        draft.sessionCoinsEarned = (draft.sessionCoinsEarned || 0) + setBonus;
      }

      const rowEl = btn.closest('.set-row') || btn;
      const isNowComplete = isExerciseComplete(exDraft);

      if (isNowComplete && !wasComplete && !exDraft.completedAnimPlayed) {
        exDraft.completedAnimPlayed = true;
        state.coins += 10;
        draft.sessionCoinsEarned = (draft.sessionCoinsEarned || 0) + 10;
        triggerCompleteCelebration = true;
      } else {
        fx.spawnSetValidatedBurst(rowEl, headerCoinPill, 4, () => updateHeaderCoins(true));
      }
    } else {
      vibrate(8);
    }

    saveState(state);
    if (triggerCompleteCelebration) {
      updateHeaderCoins(true);
    }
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
    exDraft.sets.pop();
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

  const summary = finishDaySession(state, activeDayKey);
  if (!summary) {
    showToast('Valide au moins une série avant d\'enregistrer.');
    return;
  }

  const day = getDayByKey(activeDayKey);
  const deltaStr = summary.totalDeltaVsPrev > 0
    ? `+${summary.totalDeltaVsPrev}`
    : `${summary.totalDeltaVsPrev}`;

  victorySub.textContent = `${day.label} · ${summary.exerciseCount} exercice${summary.exerciseCount > 1 ? 's' : ''} enregistré${summary.exerciseCount > 1 ? 's' : ''}`;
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
      <div class="victory-stat-lbl">Pièces gagnées</div>
    </div>
    <div class="victory-stat">
      <div class="victory-stat-val emerald">${summary.prCount}</div>
      <div class="victory-stat-lbl">Record${summary.prCount > 1 ? 's' : ''} (PR)</div>
    </div>
  `;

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
      const json = exportBackupJSON(state, goalsController.getState());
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
      showToast(status.isComplete ? '12/12 images en cache local ✓' : `${status.cachedCount}/12 en cache`);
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
    if (restored.goals) {
      goalsController.setState(restored.goals);
    }
    updateHeaderCoins(false);
    renderWorkoutView();
    if (activeTab === 'goals') goalsController.render();
    if (activeTab === 'stats') refreshStats();
    showToast('Sauvegarde importée avec succès ✓');
  } catch (err) {
    showToast(err.message || 'Impossible d\'importer ce fichier JSON.');
  }
});

// ============================================================================
// Bottom Tab Switching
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
    viewGoals.hidden = tab !== 'goals';
    viewStats.hidden = tab !== 'stats';

    if (tab === 'stats') {
      refreshStats();
    } else if (tab === 'goals') {
      goalsController.render();
    } else {
      renderWorkoutView();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
});

// Auto-refresh daily/weekly goal cycles if app stayed open past midnight / Monday
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && activeTab === 'goals') {
    goalsController.render();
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
