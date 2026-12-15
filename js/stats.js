import { EXERCISES, EXERCISE_LIST, getDayByKey } from './data.js';
import { computeGlobalStats, getExerciseHistory } from './storage.js';
import { getExerciseImageSrc, getImageCacheStatus } from './imageCache.js';

function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function formatLongDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  });
}

function buildEvolutionSvg(history, selectedIdx) {
  if (history.length === 0) {
    return `<div class="chart-empty">Enregistre ta première séance avec cet exercice pour voir ta courbe de progression.</div>`;
  }

  const W = 340;
  const H = 164;
  const padL = 32;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const totals = history.map((h) => h.total);
  const rawMin = Math.min(...totals);
  const rawMax = Math.max(...totals);
  const span = Math.max(4, rawMax - rawMin);
  const minVal = Math.max(0, Math.floor(rawMin - span * 0.25));
  const maxVal = Math.ceil(rawMax + span * 0.25);
  const range = Math.max(1, maxVal - minVal);

  const pts = history.map((entry, idx) => {
    const x = history.length === 1
      ? padL + plotW * 0.5
      : padL + (idx / (history.length - 1)) * plotW;
    const y = padT + plotH - ((entry.total - minVal) / range) * plotH;
    return { x, y, entry, idx };
  });

  // 3 horizontal reference grid lines
  const gridVals = [minVal, Math.round((minVal + maxVal) / 2), maxVal];
  const gridMarkup = gridVals.map((val) => {
    const y = padT + plotH - ((val - minVal) / range) * plotH;
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"
        stroke="rgba(255,255,255,0.07)" stroke-dasharray="3 4" />
      <text x="${padL - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end"
        fill="#677089" font-size="10" font-family="ui-monospace, monospace">${val}</text>
    `;
  }).join('');

  // Smooth path & area fill
  let linePath = '';
  let areaPath = '';
  if (pts.length >= 2) {
    linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const baseY = padT + plotH;
    areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
  }

  // X-axis date labels (first, middle if >=3, last)
  const labelIndices = new Set([0, pts.length - 1]);
  if (pts.length >= 4) labelIndices.add(Math.floor((pts.length - 1) / 2));
  const xLabels = [...labelIndices].map((i) => {
    const p = pts[i];
    return `<text x="${p.x.toFixed(1)}" y="${H - 6}" text-anchor="middle"
      fill="#677089" font-size="10" font-family="ui-monospace, monospace">${formatShortDate(p.entry.date)}</text>`;
  }).join('');

  // Interactive data points
  const activeIdx = Math.min(Math.max(0, selectedIdx), pts.length - 1);
  const pointsMarkup = pts.map((p) => {
    const isSel = p.idx === activeIdx;
    return `
      <g class="chart-point" data-point-idx="${p.idx}" style="cursor:pointer;">
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="14" fill="transparent" />
        ${isSel ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="8.5" fill="rgba(245,184,65,0.25)" />` : ''}
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 5 : 3.6}"
          fill="${isSel ? '#FFE28A' : '#F5B841'}" stroke="#141722" stroke-width="2" />
      </g>
    `;
  }).join('');

  const selEntry = pts[activeIdx].entry;
  const selDay = getDayByKey(selEntry.dayKey);
  const setsText = selEntry.sets.join(' · ');

  return `
    <div class="chart-wrap">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Graphique de progression">
        <defs>
          <linearGradient id="goldAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#F5B841" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#F5B841" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        ${gridMarkup}
        ${areaPath ? `<path d="${areaPath}" fill="url(#goldAreaGrad)" />` : ''}
        ${linePath ? `<path d="${linePath}" fill="none" stroke="#F5B841" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${xLabels}
        ${pointsMarkup}
      </svg>
    </div>
    <div class="chart-point-detail">
      <span><strong>${formatLongDate(selEntry.date)}</strong> (${selDay.shortLabel})</span>
      <span>Séries : <strong>${setsText}</strong> · <strong style="color:var(--gold-light)">${selEntry.total} reps</strong></span>
    </div>
  `;
}

export function renderStatsView({
  rootEl,
  state,
  selectedExerciseId,
  selectedPointIdx,
  onSelectExercise,
  onSelectPoint,
  onExportJson,
  onImportJsonClick,
  onRefreshCache
}) {
  const stats = computeGlobalStats(state);
  const activeExId = EXERCISES[selectedExerciseId] ? selectedExerciseId : EXERCISE_LIST[0].id;
  const activeEx = EXERCISES[activeExId];
  const exHist = getExerciseHistory(state, activeExId);
  const exStat = stats.perExercise.find((item) => item.exercise.id === activeExId);
  const pointIdx = selectedPointIdx == null ? Math.max(0, exHist.length - 1) : selectedPointIdx;

  const cacheStatus = getImageCacheStatus();
  const netGainLabel = stats.netGainSinceStart > 0
    ? `+${stats.netGainSinceStart}`
    : `${stats.netGainSinceStart}`;

  const chipsHtml = EXERCISE_LIST.map((ex) => {
    const isAct = ex.id === activeExId;
    return `
      <button type="button" class="ex-chip ${isAct ? 'active' : ''}" data-select-ex="${ex.id}">
        <img src="${getExerciseImageSrc(ex)}" data-ex-id="${ex.id}" alt="" />
        <span>${ex.name}</span>
      </button>
    `;
  }).join('');

  const exDeltaLabel = exStat && exStat.sessionsCount >= 2
    ? (exStat.gainReps >= 0 ? `+${exStat.gainReps} reps (${exStat.gainPct >= 0 ? '+' : ''}${exStat.gainPct}%)` : `${exStat.gainReps} reps`)
    : (exStat && exStat.sessionsCount === 1 ? `Base : ${exStat.firstTotal} reps` : 'Aucune séance');

  const gainsRowsHtml = stats.perExercise.map((item) => {
    const hasData = item.sessionsCount > 0;
    const sub = !hasData
      ? 'Pas encore enregistré'
      : item.sessionsCount === 1
        ? `1 séance · ${item.firstTotal} reps`
        : `${item.firstTotal} → ${item.lastTotal} reps · PR ${item.bestTotal}`;
    const badgeClass = item.gainReps > 0 ? 'up' : 'flat';
    const badgeText = !hasData
      ? '—'
      : item.sessionsCount === 1
        ? `${item.firstTotal} reps`
        : `${item.gainReps >= 0 ? '+' : ''}${item.gainReps} (${item.gainPct >= 0 ? '+' : ''}${item.gainPct}%)`;

    return `
      <div class="gain-row" data-select-ex="${item.exercise.id}" style="cursor:pointer;">
        <div class="gain-row-left">
          <img class="gain-row-thumb" src="${getExerciseImageSrc(item.exercise)}" data-ex-id="${item.exercise.id}" alt="" />
          <div style="min-width:0;">
            <div class="gain-row-name">${item.exercise.name}</div>
            <div class="gain-row-sub">${sub}</div>
          </div>
        </div>
        <span class="gain-badge ${badgeClass}">${badgeText}</span>
      </div>
    `;
  }).join('');

  const recentSessions = [...state.sessions].reverse().slice(0, 20);
  const historyHtml = recentSessions.length === 0
    ? `<div class="chart-empty">Ton historique de séances apparaîtra ici dès la première séance terminée.</div>`
    : recentSessions.map((sess) => {
        const day = getDayByKey(sess.dayKey);
        const totalReps = Number.isFinite(sess.totalReps)
          ? sess.totalReps
          : Object.values(sess.exercises || {}).reduce((a, arr) => a + arr.reduce((x, y) => x + y, 0), 0);
        const lines = Object.entries(sess.exercises || {}).map(([exId, sets]) => {
          const ex = EXERCISES[exId];
          const sum = sets.reduce((a, b) => a + b, 0);
          return `
            <div class="history-ex-line">
              <span>${ex ? ex.name : exId}</span>
              <strong>${sets.join(' · ')} (${sum})</strong>
            </div>
          `;
        }).join('');
        return `
          <details class="history-item">
            <summary>
              <div>
                <div class="history-date">${day.label} · ${formatLongDate(sess.date)}</div>
                <div class="history-meta">${Object.keys(sess.exercises || {}).length} exos · +${sess.coinsEarned || 0} pièces</div>
              </div>
              <span class="history-reps-pill">${totalReps} reps</span>
            </summary>
            <div class="history-body">${lines}</div>
          </details>
        `;
      }).join('');

  rootEl.innerHTML = `
    <div class="stats-section">
      <div>
        <h1 class="stats-heading">Progression & Gains</h1>
        <p class="stats-sub">Suivi 100 % local sur ton appareil</p>
      </div>

      <!-- KPI Grid -->
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Séances</div>
          <div class="kpi-value">${stats.totalSessions}</div>
          <div class="kpi-hint">${stats.totalRepsAllTime} reps cumulées</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Gains nets</div>
          <div class="kpi-value emerald">${netGainLabel}</div>
          <div class="kpi-hint">reps vs 1re séance</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Pièces d'or</div>
          <div class="kpi-value gold">${stats.coins}</div>
          <div class="kpi-hint">récompenses cumulées</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Régularité</div>
          <div class="kpi-value">${stats.weeklyStreak} <span style="font-size:0.9rem;color:var(--text-secondary)">sem.</span></div>
          <div class="kpi-hint">streak hebdomadaire</div>
        </div>
      </div>

      <!-- Evolution Chart Panel -->
      <div class="panel-card">
        <div class="panel-title-row">
          <h2 class="panel-title">Évolution par exercice</h2>
          <span class="gain-badge ${exStat && exStat.gainReps > 0 ? 'up' : 'flat'}">${exDeltaLabel}</span>
        </div>
        <div class="exercise-picker">${chipsHtml}</div>
        <div class="chart-header">
          <div class="chart-ex-info">
            <img class="chart-ex-thumb" src="${getExerciseImageSrc(activeEx)}" data-ex-id="${activeEx.id}" alt="${activeEx.name}" />
            <div>
              <div class="chart-ex-name">${activeEx.name}</div>
              <div class="chart-ex-pr">${exStat && exStat.bestTotal ? `Record PR : ${exStat.bestTotal} reps` : activeEx.muscle}</div>
            </div>
          </div>
        </div>
        ${buildEvolutionSvg(exHist, pointIdx)}
      </div>

      <!-- Gains Breakdown Across All 12 Exercises -->
      <div class="panel-card">
        <div class="panel-title-row">
          <h2 class="panel-title">Bilan des 12 exercices</h2>
          <span style="font-size:0.74rem;color:var(--text-muted)">Début → Actuel</span>
        </div>
        <div class="gains-list">${gainsRowsHtml}</div>
      </div>

      <!-- Session History -->
      <div class="panel-card">
        <div class="panel-title-row">
          <h2 class="panel-title">Historique des séances</h2>
          <span style="font-size:0.74rem;color:var(--text-muted)">${stats.totalSessions} total</span>
        </div>
        <div class="history-list">${historyHtml}</div>
      </div>

      <!-- Offline Cache & Backup -->
      <div class="panel-card">
        <div class="panel-title-row">
          <h2 class="panel-title">Mode Hors-Ligne & Sauvegarde</h2>
          <span style="font-family:var(--font-mono);font-size:0.72rem;color:var(--text-muted)">v2.1</span>
        </div>
        <div class="cache-status-row ${cacheStatus.isComplete ? '' : 'syncing'}">
          <span>
            ${cacheStatus.isComplete
              ? `✓ ${cacheStatus.cachedCount}/${cacheStatus.totalCount} images en localStorage (${cacheStatus.approxKB} Ko)`
              : `⟳ Cache local : ${cacheStatus.cachedCount}/${cacheStatus.totalCount} images`}
          </span>
          ${cacheStatus.isComplete ? '<strong>Prêt offline</strong>' : '<button type="button" id="btn-sync-cache" style="text-decoration:underline;font-weight:800;">Sync</button>'}
        </div>
        <div class="backup-actions">
          <button type="button" class="btn-secondary" id="btn-export-json">↓ Exporter JSON</button>
          <button type="button" class="btn-secondary" id="btn-import-json">↑ Importer JSON</button>
        </div>
      </div>
    </div>
  `;

  // Wire interactions
  rootEl.querySelectorAll('[data-select-ex]').forEach((el) => {
    el.addEventListener('click', () => {
      onSelectExercise(el.getAttribute('data-select-ex'));
    });
  });

  rootEl.querySelectorAll('[data-point-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      onSelectPoint(Number(el.getAttribute('data-point-idx')));
    });
  });

  const exportBtn = rootEl.querySelector('#btn-export-json');
  if (exportBtn) exportBtn.addEventListener('click', onExportJson);

  const importBtn = rootEl.querySelector('#btn-import-json');
  if (importBtn) importBtn.addEventListener('click', onImportJsonClick);

  const syncBtn = rootEl.querySelector('#btn-sync-cache');
  if (syncBtn) syncBtn.addEventListener('click', onRefreshCache);
}
