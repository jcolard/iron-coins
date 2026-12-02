const GOALS_STORAGE_KEY = 'ironcoins_goals_v1';

function defaultGoalsState() {
  return {
    version: 1,
    items: []
  };
}

export function loadGoalsState() {
  try {
    const raw = localStorage.getItem(GOALS_STORAGE_KEY);
    if (!raw) return defaultGoalsState();
    const parsed = JSON.parse(raw);
    return {
      version: 1,
      items: Array.isArray(parsed.items) ? parsed.items.filter((g) => g && g.id && g.title) : []
    };
  } catch {
    return defaultGoalsState();
  }
}

export function saveGoalsState(goalsState) {
  try {
    localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(goalsState));
  } catch (err) {
    console.error('Failed saving goals to localStorage:', err);
  }
}

export function replaceGoalsState(candidate) {
  const clean = {
    version: 1,
    items: candidate && Array.isArray(candidate.items)
      ? candidate.items
          .filter((g) => g && typeof g.title === 'string' && g.title.trim())
          .map((g) => ({
            id: String(g.id || `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
            title: g.title.trim(),
            frequency: g.frequency === 'weekly' ? 'weekly' : 'daily',
            coins: Math.max(1, Math.min(9999, Math.floor(Number(g.coins) || 10))),
            createdAt: Number.isFinite(g.createdAt) ? g.createdAt : Date.now(),
            lastCompletedPeriod: typeof g.lastCompletedPeriod === 'string' ? g.lastCompletedPeriod : null
          }))
      : []
  };
  saveGoalsState(clean);
  return clean;
}

/** Local YYYY-MM-DD — resets automatically at 00:00 local time. */
export function getDailyPeriodKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** ISO week YYYY-Www starting Monday 00:00 local time. */
export function getWeeklyPeriodKey(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const week1 = new Date(d.getFullYear(), 0, 4);
  const weekNo = 1 + Math.round(((d - week1) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
  return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getPeriodKeyForFrequency(frequency, now = new Date()) {
  return frequency === 'weekly' ? getWeeklyPeriodKey(now) : getDailyPeriodKey(now);
}

export function isGoalDoneForCurrentPeriod(goal, now = new Date()) {
  if (!goal || !goal.lastCompletedPeriod) return false;
  return goal.lastCompletedPeriod === getPeriodKeyForFrequency(goal.frequency, now);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Self-contained controller for the "Objectifs perso" tab.
 * Strictly isolated from workout logic — only communicates with the shared coin balance & FX canvas.
 */
export function createGoalsController({
  rootEl,
  formModalEl,
  manageModalEl,
  headerCoinPill,
  fx,
  onAdjustCoins,
  onToast
}) {
  let goalsState = loadGoalsState();
  let editingGoalId = null;
  let completedAccordionOpen = false;
  const animatingIds = new Set();

  // Form Modal DOM refs
  const formTitleHeading = formModalEl.querySelector('#goal-modal-title');
  const formEl = formModalEl.querySelector('#goal-form');
  const titleInput = formModalEl.querySelector('#goal-title-input');
  const coinsInput = formModalEl.querySelector('#goal-coins-input');
  const freqButtons = formModalEl.querySelectorAll('[data-goal-freq]');
  const presetButtons = formModalEl.querySelectorAll('[data-coin-preset]');
  const btnSubmit = formModalEl.querySelector('#goal-form-submit');
  const btnDeleteInForm = formModalEl.querySelector('#goal-form-delete');
  const btnCancelForm = formModalEl.querySelector('#goal-form-cancel');

  // Manage Modal DOM refs
  const manageListEl = manageModalEl.querySelector('#manage-goals-list');
  const btnManageAdd = manageModalEl.querySelector('#btn-manage-add-goal');
  const btnManageClose = manageModalEl.querySelector('#btn-manage-close');

  let formFreq = 'daily';

  function setFormFreq(freq) {
    formFreq = freq === 'weekly' ? 'weekly' : 'daily';
    freqButtons.forEach((b) => {
      const active = b.getAttribute('data-goal-freq') === formFreq;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function syncPresetHighlight(val) {
    const num = Number(val);
    presetButtons.forEach((b) => {
      b.classList.toggle('active', Number(b.getAttribute('data-coin-preset')) === num);
    });
  }

  function openFormModal(goalToEdit = null, defaultFreq = 'daily') {
    editingGoalId = goalToEdit ? goalToEdit.id : null;
    formTitleHeading.textContent = goalToEdit ? 'Modifier l\'objectif' : 'Nouvel objectif';
    btnSubmit.textContent = goalToEdit ? 'Enregistrer' : 'Ajouter';
    btnDeleteInForm.hidden = !goalToEdit;

    titleInput.value = goalToEdit ? goalToEdit.title : '';
    const coinsVal = goalToEdit ? goalToEdit.coins : 10;
    coinsInput.value = String(coinsVal);
    setFormFreq(goalToEdit ? goalToEdit.frequency : defaultFreq);
    syncPresetHighlight(coinsVal);

    formModalEl.hidden = false;
    setTimeout(() => titleInput.focus(), 40);
  }

  function closeFormModal() {
    formModalEl.hidden = true;
    editingGoalId = null;
  }

  function openManageModal() {
    renderManageModal();
    manageModalEl.hidden = false;
  }

  function closeManageModal() {
    manageModalEl.hidden = true;
  }

  function renderManageModal() {
    if (goalsState.items.length === 0) {
      manageListEl.innerHTML = `<div class="chart-empty">Aucun objectif créé pour le moment.</div>`;
      return;
    }

    const dailyItems = goalsState.items.filter((g) => g.frequency === 'daily');
    const weeklyItems = goalsState.items.filter((g) => g.frequency === 'weekly');

    const renderGroup = (label, list) => {
      if (list.length === 0) return '';
      const rows = list.map((g) => {
        const done = isGoalDoneForCurrentPeriod(g);
        return `
          <div class="manage-goal-row">
            <div class="manage-goal-info">
              <div class="manage-goal-title">${escapeHtml(g.title)}</div>
              <div class="manage-goal-meta">
                <span class="manage-coin-tag">+${g.coins} pièces</span>
                ${done ? '<span class="manage-done-tag">✓ Validé</span>' : ''}
              </div>
            </div>
            <div class="manage-goal-actions">
              <button type="button" class="btn-icon-sm" data-manage-edit="${g.id}" aria-label="Modifier">✎</button>
              <button type="button" class="btn-icon-sm danger" data-manage-delete="${g.id}" aria-label="Supprimer">✕</button>
            </div>
          </div>
        `;
      }).join('');
      return `
        <div class="manage-group">
          <div class="manage-group-label">${label}</div>
          ${rows}
        </div>
      `;
    };

    manageListEl.innerHTML = renderGroup('Chaque jour', dailyItems) + renderGroup('Chaque semaine', weeklyItems);
  }

  function buildGoalCardHtml(goal) {
    return `
      <article class="goal-card" data-goal-card="${goal.id}">
        <div class="goal-card-main">
          <div class="goal-title-wrap">
            <span class="goal-title">${escapeHtml(goal.title)}</span>
            <span class="goal-strike-line" aria-hidden="true"></span>
          </div>
          <span class="goal-reward-pill" aria-label="${goal.coins} pièces">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <circle cx="12" cy="12" r="10" fill="#F5B841" stroke="#FFE89E" stroke-width="1.4" />
              <path d="M12 7.5l1.1 2.6 2.8.3-2.1 1.8.6 2.8-2.4-1.4-2.4 1.4.6-2.8-2.1-1.8 2.8-.3z" fill="#FFF7D1" />
            </svg>
            <span>+${goal.coins}</span>
          </span>
        </div>
        <button
          type="button"
          class="btn-validate-goal"
          data-action="complete-goal"
          data-goal-id="${goal.id}"
          aria-label="Valider ${escapeHtml(goal.title)} et gagner ${goal.coins} pièces"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </article>
    `;
  }

  function render() {
    const now = new Date();
    const dailyAll = goalsState.items.filter((g) => g.frequency === 'daily');
    const weeklyAll = goalsState.items.filter((g) => g.frequency === 'weekly');

    const dailyActive = dailyAll.filter((g) => !isGoalDoneForCurrentPeriod(g, now));
    const weeklyActive = weeklyAll.filter((g) => !isGoalDoneForCurrentPeriod(g, now));
    const completedAll = goalsState.items.filter((g) => isGoalDoneForCurrentPeriod(g, now));

    const totalRemaining = dailyActive.length + weeklyActive.length;
    const totalGoals = goalsState.items.length;

    const subtitle = totalGoals === 0
      ? 'Crée tes rituels quotidiens et hebdomadaires'
      : totalRemaining === 0
        ? 'Tous tes objectifs en cours sont validés ★'
        : `${totalRemaining} objectif${totalRemaining > 1 ? 's' : ''} à valider`;

    let bodyHtml = '';

    if (totalGoals === 0) {
      bodyHtml = `
        <div class="goals-empty-card">
          <div class="goals-empty-icon" aria-hidden="true">🎯</div>
          <h2>Aucun objectif perso</h2>
          <p>Ajoute tes habitudes quotidiennes ou hebdomadaires, fixe leur récompense en pièces d'or et valide-les pour encaisser.</p>
          <button type="button" class="btn-goal-primary" data-action="open-new-goal">+ Créer mon premier objectif</button>
        </div>
      `;
    } else {
      // Block 1: Aujourd'hui (Daily)
      const dailyContent = dailyAll.length === 0
        ? `<div class="goals-block-empty">Aucun objectif quotidien · <button type="button" class="link-gold" data-action="open-new-goal" data-default-freq="daily">Ajouter</button></div>`
        : dailyActive.length === 0
          ? `<div class="goals-all-done">✓ Tous les objectifs du jour sont bouclés !</div>`
          : `<div class="goals-stack">${dailyActive.map(buildGoalCardHtml).join('')}</div>`;

      // Block 2: Cette semaine (Weekly)
      const weeklyContent = weeklyAll.length === 0
        ? `<div class="goals-block-empty">Aucun objectif hebdomadaire · <button type="button" class="link-gold" data-action="open-new-goal" data-default-freq="weekly">Ajouter</button></div>`
        : weeklyActive.length === 0
          ? `<div class="goals-all-done">✓ Tous les objectifs de la semaine sont bouclés !</div>`
          : `<div class="goals-stack">${weeklyActive.map(buildGoalCardHtml).join('')}</div>`;

      // Discrete collapsed "Terminés" accordion at bottom for accidental-click undo
      let completedHtml = '';
      if (completedAll.length > 0) {
        const doneRows = completedAll.map((g) => `
          <div class="completed-goal-row">
            <div class="completed-goal-left">
              <span class="completed-goal-title">${escapeHtml(g.title)}</span>
              <span class="completed-goal-meta">${g.frequency === 'weekly' ? 'Hebdo' : 'Jour'} · +${g.coins} pièces</span>
            </div>
            <button type="button" class="btn-undo-goal" data-action="undo-goal" data-goal-id="${g.id}">Annuler</button>
          </div>
        `).join('');

        completedHtml = `
          <details class="completed-goals-accordion" id="completed-goals-accordion" ${completedAccordionOpen ? 'open' : ''}>
            <summary>
              <span>Terminés (${completedAll.length})</span>
              <span class="accordion-chevron" aria-hidden="true">▾</span>
            </summary>
            <div class="completed-goals-body">${doneRows}</div>
          </details>
        `;
      }

      bodyHtml = `
        <section class="goals-block" aria-label="Objectifs quotidiens">
          <div class="goals-block-header">
            <div class="goals-block-title-wrap">
              <h2 class="goals-block-title">Aujourd'hui</h2>
              <span class="goals-count-pill ${dailyActive.length === 0 && dailyAll.length > 0 ? 'done' : ''}">${dailyActive.length}</span>
            </div>
            <span class="goals-reset-hint">Reset 00:00</span>
          </div>
          ${dailyContent}
        </section>

        <section class="goals-block" aria-label="Objectifs hebdomadaires">
          <div class="goals-block-header">
            <div class="goals-block-title-wrap">
              <h2 class="goals-block-title">Cette semaine</h2>
              <span class="goals-count-pill ${weeklyActive.length === 0 && weeklyAll.length > 0 ? 'done' : ''}">${weeklyActive.length}</span>
            </div>
            <span class="goals-reset-hint">Reset lundi</span>
          </div>
          ${weeklyContent}
        </section>

        ${completedHtml}
      `;
    }

    rootEl.innerHTML = `
      <div class="goals-section">
        <div class="goals-top-bar">
          <div>
            <h1 class="stats-heading">Objectifs perso</h1>
            <p class="stats-sub">${subtitle}</p>
          </div>
          <div class="goals-top-actions">
            ${totalGoals > 0 ? `<button type="button" class="btn-goal-manage" data-action="open-manage">Gérer</button>` : ''}
            <button type="button" class="btn-goal-add" data-action="open-new-goal">+ Nouveau</button>
          </div>
        </div>
        ${bodyHtml}
      </div>
    `;

    const acc = rootEl.querySelector('#completed-goals-accordion');
    if (acc) {
      acc.addEventListener('toggle', () => {
        completedAccordionOpen = acc.open;
      });
    }
  }

  function completeGoal(goalId, triggerBtn) {
    if (animatingIds.has(goalId)) return;
    const goal = goalsState.items.find((g) => g.id === goalId);
    if (!goal || isGoalDoneForCurrentPeriod(goal)) return;

    animatingIds.add(goalId);
    const cardEl = rootEl.querySelector(`[data-goal-card="${goalId}"]`);

    // 1. Mark persisted state immediately (safe even if user leaves mid-animation)
    goal.lastCompletedPeriod = getPeriodKeyForFrequency(goal.frequency);
    saveGoalsState(goalsState);

    // 2. Credit shared global coins & trigger proportional flying gold coins animation
    onAdjustCoins(goal.coins, false);
    if (cardEl && triggerBtn) {
      cardEl.classList.add('completing');
      fx.spawnGoalRewardCoins(triggerBtn, headerCoinPill, goal.coins, () => {
        onAdjustCoins(0, true); // Bounce header badge when coins land
      });

      // 3. After strikethrough sweep, smoothly vanish the card then re-render
      setTimeout(() => {
        cardEl.style.maxHeight = `${cardEl.offsetHeight}px`;
        void cardEl.offsetHeight;
        cardEl.classList.add('vanishing');
      }, 360);

      setTimeout(() => {
        animatingIds.delete(goalId);
        render();
      }, 720);
    } else {
      animatingIds.delete(goalId);
      onAdjustCoins(0, true);
      render();
    }
  }

  function undoGoal(goalId) {
    const goal = goalsState.items.find((g) => g.id === goalId);
    if (!goal || !isGoalDoneForCurrentPeriod(goal)) return;
    goal.lastCompletedPeriod = null;
    saveGoalsState(goalsState);
    onAdjustCoins(-goal.coins, false);
    render();
    if (typeof onToast === 'function') {
      onToast(`Objectif remis en cours (−${goal.coins} pièces)`);
    }
  }

  function deleteGoal(goalId) {
    goalsState.items = goalsState.items.filter((g) => g.id !== goalId);
    saveGoalsState(goalsState);
    render();
    if (!manageModalEl.hidden) renderManageModal();
    if (typeof onToast === 'function') {
      onToast('Objectif supprimé');
    }
  }

  // ============================================================================
  // Event Listeners
  // ============================================================================
  rootEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    if (action === 'open-new-goal') {
      openFormModal(null, btn.getAttribute('data-default-freq') || 'daily');
    } else if (action === 'open-manage') {
      openManageModal();
    } else if (action === 'complete-goal') {
      completeGoal(btn.getAttribute('data-goal-id'), btn);
    } else if (action === 'undo-goal') {
      undoGoal(btn.getAttribute('data-goal-id'));
    }
  });

  freqButtons.forEach((b) => {
    b.addEventListener('click', () => setFormFreq(b.getAttribute('data-goal-freq')));
  });

  presetButtons.forEach((b) => {
    b.addEventListener('click', () => {
      const val = b.getAttribute('data-coin-preset');
      coinsInput.value = val;
      syncPresetHighlight(val);
    });
  });

  coinsInput.addEventListener('input', () => syncPresetHighlight(coinsInput.value));

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    const coins = Math.max(1, Math.min(9999, Math.floor(Number(coinsInput.value) || 0)));
    if (!title) {
      titleInput.focus();
      return;
    }

    if (editingGoalId) {
      const target = goalsState.items.find((g) => g.id === editingGoalId);
      if (target) {
        const freqChanged = target.frequency !== formFreq;
        target.title = title;
        target.frequency = formFreq;
        target.coins = coins;
        if (freqChanged) target.lastCompletedPeriod = null;
      }
      if (typeof onToast === 'function') onToast('Objectif mis à jour ✓');
    } else {
      goalsState.items.push({
        id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        frequency: formFreq,
        coins,
        createdAt: Date.now(),
        lastCompletedPeriod: null
      });
      if (typeof onToast === 'function') onToast('Objectif ajouté ✓');
    }

    saveGoalsState(goalsState);
    closeFormModal();
    render();
    if (!manageModalEl.hidden) renderManageModal();
  });

  btnDeleteInForm.addEventListener('click', () => {
    if (!editingGoalId) return;
    const id = editingGoalId;
    closeFormModal();
    deleteGoal(id);
  });

  btnCancelForm.addEventListener('click', closeFormModal);
  formModalEl.addEventListener('click', (e) => {
    if (e.target === formModalEl) closeFormModal();
  });

  manageListEl.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-manage-edit]');
    if (editBtn) {
      const goal = goalsState.items.find((g) => g.id === editBtn.getAttribute('data-manage-edit'));
      if (goal) {
        closeManageModal();
        openFormModal(goal);
      }
      return;
    }
    const delBtn = e.target.closest('[data-manage-delete]');
    if (delBtn) {
      deleteGoal(delBtn.getAttribute('data-manage-delete'));
    }
  });

  btnManageAdd.addEventListener('click', () => {
    closeManageModal();
    openFormModal(null, 'daily');
  });
  btnManageClose.addEventListener('click', closeManageModal);
  manageModalEl.addEventListener('click', (e) => {
    if (e.target === manageModalEl) closeManageModal();
  });

  return {
    render,
    getState: () => goalsState,
    setState: (next) => {
      goalsState = replaceGoalsState(next);
      render();
    }
  };
}
