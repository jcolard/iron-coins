import { EXERCISE_LIST, getDayByKey } from './data.js';

const STATE_KEY = 'ironcoins_state_v1';

export function getTodayIso(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function defaultState() {
  return {
    version: 1,
    zeroResetMigrated: true,
    coins: 0,
    dailyCoins: {
      date: getTodayIso(),
      count: 0
    },
    exerciseNotes: {},
    sessions: [],
    drafts: {}
  };
}

/**
 * Ensures state.dailyCoins matches today's local date; resets count to 0 at midnight.
 * Returns true if a rollover/reset occurred.
 */
export function syncDailyCoins(state) {
  const today = getTodayIso();
  if (!state.dailyCoins || typeof state.dailyCoins !== 'object') {
    state.dailyCoins = { date: today, count: 0 };
    return true;
  }
  if (state.dailyCoins.date !== today) {
    state.dailyCoins = { date: today, count: 0 };
    return true;
  }
  state.dailyCoins.count = Number.isFinite(state.dailyCoins.count)
    ? Math.max(0, Math.floor(state.dailyCoins.count))
    : 0;
  return false;
}

export function loadState() {
  try {
    // Clean up legacy removed Goals feature storage if present
    try {
      localStorage.removeItem('ironcoins_goals_v1');
    } catch {
      // ignore
    }

    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const today = getTodayIso();
    const rawDaily = parsed.dailyCoins && typeof parsed.dailyCoins === 'object' ? parsed.dailyCoins : null;
    const dailyCoins = rawDaily && rawDaily.date === today
      ? { date: today, count: Number.isFinite(rawDaily.count) ? Math.max(0, Math.floor(rawDaily.count)) : 0 }
      : { date: today, count: 0 };

    const rawNotes = parsed.exerciseNotes && typeof parsed.exerciseNotes === 'object' ? parsed.exerciseNotes : {};
    const exerciseNotes = {};
    for (const [k, v] of Object.entries(rawNotes)) {
      if (typeof v === 'string' && v.trim()) {
        exerciseNotes[k] = v.trim().slice(0, 140);
      }
    }

    const state = {
      version: 1,
      zeroResetMigrated: Boolean(parsed.zeroResetMigrated),
      coins: Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 0,
      dailyCoins,
      exerciseNotes,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {}
    };

    // One-time cleanup of untouched legacy drafts pre-filled by pre-v4 versions
    if (!state.zeroResetMigrated) {
      for (const dayKey of Object.keys(state.drafts)) {
        const draft = state.drafts[dayKey];
        if (!draft || !draft.exercises) continue;
        const hasAnyDoneSet = Object.values(draft.exercises).some(
          (ex) => ex && Array.isArray(ex.sets) && ex.sets.some((s) => s && s.done)
        );
        if (!hasAnyDoneSet) {
          delete state.drafts[dayKey];
        }
      }
      state.zeroResetMigrated = true;
      saveState(state);
    }

    return state;
  } catch (err) {
    console.warn('Failed reading state, resetting:', err);
    return defaultState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Failed saving state to localStorage:', err);
  }
}

export function getExerciseNote(state, exerciseId) {
  if (!state.exerciseNotes || typeof state.exerciseNotes !== 'object') return '';
  return state.exerciseNotes[exerciseId] || '';
}

export function setExerciseNote(state, exerciseId, text) {
  if (!state.exerciseNotes || typeof state.exerciseNotes !== 'object') {
    state.exerciseNotes = {};
  }
  const cleaned = String(text || '').trim().slice(0, 140);
  if (cleaned) {
    state.exerciseNotes[exerciseId] = cleaned;
  } else {
    delete state.exerciseNotes[exerciseId];
  }
  saveState(state);
}

/**
 * Returns the most recent saved performance for a given exercise across ALL days
 * (e.g. Thursday reads Monday's Tractions; Friday reads Tuesday's Vertical leg press).
 */
export function getLastPerformance(state, exerciseId) {
  for (let i = state.sessions.length - 1; i >= 0; i--) {
    const sess = state.sessions[i];
    const repsArr = sess.exercises && sess.exercises[exerciseId];
    if (Array.isArray(repsArr) && repsArr.length > 0) {
      return {
        sets: repsArr.map((n) => Math.max(1, Math.floor(Number(n) || 1))),
        total: repsArr.reduce((acc, n) => acc + (Number(n) || 0), 0),
        date: sess.date,
        dayKey: sess.dayKey
      };
    }
  }
  return null;
}

/**
 * Returns the target reps from the previous session for a given exercise & set index (0..3),
 * or null if no previous performance exists for that set.
 */
export function getTargetRepsForSet(state, exerciseId, setIndex) {
  const last = getLastPerformance(state, exerciseId);
  if (!last || setIndex >= last.sets.length) return null;
  return Math.max(1, last.sets[setIndex]);
}

/**
 * Builds or reconciles a live draft for a workout day.
 * Every fresh set starts at 0 reps; users earn 1 coin per rep from 1 onward.
 */
export function getOrCreateDayDraft(state, dayKey) {
  const day = getDayByKey(dayKey);
  if (!state.drafts[dayKey]) {
    state.drafts[dayKey] = {
      updatedAt: Date.now(),
      sessionCoinsEarned: 0,
      exercises: {}
    };
  }

  const draft = state.drafts[dayKey];
  if (!draft.exercises) draft.exercises = {};
  if (!Number.isFinite(draft.sessionCoinsEarned)) draft.sessionCoinsEarned = 0;

  for (const exId of day.exercises) {
    const existing = draft.exercises[exId];
    if (!existing || !Array.isArray(existing.sets) || existing.sets.length < 3) {
      const sets = [0, 1, 2].map(() => ({
        reps: 0,
        done: false
      }));
      draft.exercises[exId] = {
        sets,
        completedAnimPlayed: false
      };
    } else {
      existing.sets.forEach((s) => {
        s.reps = Math.max(0, Math.floor(Number(s.reps) || 0));
      });
    }
  }

  return draft;
}

export function isExerciseComplete(exDraft) {
  if (!exDraft || !Array.isArray(exDraft.sets) || exDraft.sets.length < 3) return false;
  return exDraft.sets[0].done && exDraft.sets[1].done && exDraft.sets[2].done;
}

export function countCompletedExercises(dayKey, draft) {
  const day = getDayByKey(dayKey);
  let count = 0;
  for (const exId of day.exercises) {
    if (isExerciseComplete(draft.exercises[exId])) count += 1;
  }
  return count;
}

/**
 * Determines whether an archived session is complete (all exercises of the day with >= 3 sets).
 * Backwards-compatible with older sessions that didn't store `isComplete`.
 */
export function isSessionComplete(session) {
  if (!session) return false;
  if (typeof session.isComplete === 'boolean') return session.isComplete;
  const day = getDayByKey(session.dayKey);
  const exMap = session.exercises || {};
  return day.exercises.every((exId) => Array.isArray(exMap[exId]) && exMap[exId].length >= 3);
}

/**
 * Archives the active day draft into state.sessions, clears all drafts, and returns a summary object.
 * Strict coin rule: 1 rep = 1 coin (no completion bonus).
 */
export function finishDaySession(state, dayKey, isPartial = false) {
  const day = getDayByKey(dayKey);
  const draft = getOrCreateDayDraft(state, dayKey);
  const completedCount = countCompletedExercises(dayKey, draft);
  const exercisesPayload = {};
  let totalReps = 0;
  let totalDeltaVsPrev = 0;
  let prCount = 0;

  for (const exId of day.exercises) {
    const exDraft = draft.exercises[exId];
    if (!exDraft) continue;
    const completedSets = exDraft.sets
      .filter((s) => s.done && s.reps > 0)
      .map((s) => Math.max(1, Math.floor(s.reps)));
    if (completedSets.length === 0) continue;

    const prev = getLastPerformance(state, exId);
    const exTotal = completedSets.reduce((a, b) => a + b, 0);
    const prevBest = getExerciseHistory(state, exId).reduce((m, entry) => Math.max(m, entry.total), 0);

    if (prev) {
      totalDeltaVsPrev += exTotal - prev.total;
    }
    if (prevBest > 0 && exTotal > prevBest) {
      prCount += 1;
    }

    exercisesPayload[exId] = completedSets;
    totalReps += exTotal;
  }

  if (Object.keys(exercisesPayload).length === 0) {
    return null;
  }

  const now = new Date();
  const isoDate = getTodayIso(now);
  const isComplete = !isPartial && completedCount === day.exercises.length;
  const session = {
    id: `${now.toISOString()}_${Math.random().toString(36).slice(2, 6)}`,
    dayKey,
    date: isoDate,
    completedAt: now.getTime(),
    isComplete,
    coinsEarned: totalReps,
    totalReps,
    exercises: exercisesPayload
  };

  state.sessions.push(session);
  // Reset all workout drafts so every rep counter starts back at 0 after finishing a session
  state.drafts = {};
  saveState(state);

  return {
    session,
    isComplete,
    totalReps,
    totalDeltaVsPrev,
    prCount,
    coinsEarned: totalReps,
    exerciseCount: Object.keys(exercisesPayload).length
  };
}

/**
 * Returns chronological performance entries for a specific exercise.
 */
export function getExerciseHistory(state, exerciseId) {
  const list = [];
  for (const sess of state.sessions) {
    const sets = sess.exercises && sess.exercises[exerciseId];
    if (Array.isArray(sets) && sets.length > 0) {
      const total = sets.reduce((a, b) => a + (Number(b) || 0), 0);
      const maxSet = Math.max(...sets);
      list.push({
        sessionId: sess.id,
        date: sess.date,
        completedAt: sess.completedAt,
        dayKey: sess.dayKey,
        sets,
        total,
        maxSet
      });
    }
  }
  return list;
}

/**
 * Computes ISO week key (YYYY-Www) to calculate weekly workout streaks.
 */
function getIsoWeekKey(timestamp) {
  const d = new Date(timestamp);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const week1 = new Date(d.getFullYear(), 0, 4);
  const weekNo = 1 + Math.round(((d - week1) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
  return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeGlobalStats(state) {
  const totalSessions = state.sessions.length;
  const totalRepsAllTime = state.sessions.reduce((acc, s) => {
    if (Number.isFinite(s.totalReps)) return acc + s.totalReps;
    const sum = Object.values(s.exercises || {}).reduce(
      (a, sets) => a + sets.reduce((x, y) => x + y, 0),
      0
    );
    return acc + sum;
  }, 0);

  // Sum of net rep gains from first recorded session to latest session across all 12 exercises
  let netGainSinceStart = 0;
  const perExercise = EXERCISE_LIST.map((ex) => {
    const hist = getExerciseHistory(state, ex.id);
    if (hist.length === 0) {
      return {
        exercise: ex,
        sessionsCount: 0,
        firstTotal: null,
        lastTotal: null,
        bestTotal: null,
        gainReps: 0,
        gainPct: 0,
        lastDelta: 0
      };
    }
    const first = hist[0].total;
    const last = hist[hist.length - 1].total;
    const prev = hist.length >= 2 ? hist[hist.length - 2].total : first;
    const best = Math.max(...hist.map((h) => h.total));
    const gainReps = last - first;
    const gainPct = first > 0 ? Math.round((gainReps / first) * 100) : 0;
    if (hist.length >= 2) netGainSinceStart += gainReps;
    return {
      exercise: ex,
      sessionsCount: hist.length,
      firstTotal: first,
      lastTotal: last,
      bestTotal: best,
      gainReps,
      gainPct,
      lastDelta: hist.length >= 2 ? last - prev : 0
    };
  });

  // Consecutive active weeks streak (current or previous week counts as alive)
  let weeklyStreak = 0;
  if (state.sessions.length > 0) {
    const weekSet = new Set(state.sessions.map((s) => getIsoWeekKey(s.completedAt || Date.parse(s.date))));
    let cursor = Date.now();
    let curKey = getIsoWeekKey(cursor);
    if (!weekSet.has(curKey)) {
      cursor -= 7 * 86400000;
      curKey = getIsoWeekKey(cursor);
    }
    while (weekSet.has(curKey)) {
      weeklyStreak += 1;
      cursor -= 7 * 86400000;
      curKey = getIsoWeekKey(cursor);
    }
  }

  return {
    totalSessions,
    totalRepsAllTime,
    coins: state.coins,
    netGainSinceStart,
    weeklyStreak,
    perExercise
  };
}

export function exportBackupJSON(state, journalEntries = null, routineState = null) {
  const payload = {
    app: 'IronCoins',
    exportedAt: new Date().toISOString(),
    state
  };
  if (Array.isArray(journalEntries)) {
    payload.journal = journalEntries;
  }
  if (routineState && typeof routineState === 'object') {
    payload.routine = routineState;
  }
  return JSON.stringify(payload, null, 2);
}

export function importBackupJSON(rawText) {
  const parsed = JSON.parse(rawText);
  const candidate = parsed && parsed.state ? parsed.state : parsed;
  if (!candidate || !Array.isArray(candidate.sessions)) {
    throw new Error('Format de sauvegarde JSON invalide.');
  }
  const today = getTodayIso();
  const rawDaily = candidate.dailyCoins && typeof candidate.dailyCoins === 'object' ? candidate.dailyCoins : null;
  const dailyCoins = rawDaily && rawDaily.date === today
    ? { date: today, count: Number.isFinite(rawDaily.count) ? Math.max(0, Math.floor(rawDaily.count)) : 0 }
    : { date: today, count: 0 };

  const exerciseNotes = candidate.exerciseNotes && typeof candidate.exerciseNotes === 'object'
    ? candidate.exerciseNotes
    : {};

  const clean = {
    version: 1,
    zeroResetMigrated: true,
    coins: Number.isFinite(candidate.coins) ? Math.max(0, Math.floor(candidate.coins)) : 0,
    dailyCoins,
    exerciseNotes,
    sessions: candidate.sessions,
    drafts: candidate.drafts && typeof candidate.drafts === 'object' ? candidate.drafts : {}
  };
  saveState(clean);
  return {
    state: clean,
    journal: Array.isArray(parsed && parsed.journal) ? parsed.journal : null,
    routine: parsed && parsed.routine && typeof parsed.routine === 'object' ? parsed.routine : null
  };
}
