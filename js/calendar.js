import { EXERCISES, getDayByKey } from './data.js';
import { getTodayIso, isSessionComplete } from './storage.js';
import { vibrate } from './fx.js';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatFullFrenchDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  const str = dt.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function createCalendarController({ rootEl, getState }) {
  const now = new Date();
  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth(); // 0..11
  let selectedDateIso = null;

  function buildSessionsByDate(sessions) {
    const map = new Map();
    for (const sess of sessions) {
      if (!sess || !sess.date) continue;
      if (!map.has(sess.date)) map.set(sess.date, []);
      map.get(sess.date).push(sess);
    }
    return map;
  }

  function render() {
    const state = getState();
    const todayIso = getTodayIso();
    const sessionsByDate = buildSessionsByDate(state.sessions || []);

    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // Monday = 0, ..., Sunday = 6
    const startOffset = (firstOfMonth.getDay() + 6) % 7;

    const monthPrefix = `${viewYear}-${pad2(viewMonth + 1)}-`;
    let monthTotalSessions = 0;
    let monthCompleteDays = 0;
    let monthPartialDays = 0;

    // Build calendar cells
    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push('<div class="cal-cell is-empty" aria-hidden="true"></div>');
    }

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const iso = `${monthPrefix}${pad2(dayNum)}`;
      const daySessions = sessionsByDate.get(iso) || [];
      const hasSession = daySessions.length > 0;
      const hasComplete = hasSession && daySessions.some((s) => isSessionComplete(s));
      const isToday = iso === todayIso;
      const isSelected = iso === selectedDateIso;

      if (hasSession) {
        monthTotalSessions += daySessions.length;
        if (hasComplete) monthCompleteDays += 1;
        else monthPartialDays += 1;
      }

      const flameHtml = hasSession
        ? hasComplete
          ? '<span class="cal-flame flame-full" aria-label="Séance complète">🔥</span>'
          : '<span class="cal-flame flame-partial" aria-label="Séance partielle">🔥</span>'
        : '<span class="cal-flame-slot" aria-hidden="true"></span>';

      const classes = [
        'cal-cell',
        isToday ? 'is-today' : '',
        hasSession ? (hasComplete ? 'has-complete' : 'has-partial') : '',
        isSelected ? 'is-selected' : ''
      ].filter(Boolean).join(' ');

      if (hasSession) {
        cells.push(`
          <button
            type="button"
            class="${classes}"
            data-cal-date="${iso}"
            aria-label="${dayNum} ${MONTH_NAMES[viewMonth]} — ${hasComplete ? 'Séance complète' : 'Séance partielle'}"
            aria-pressed="${isSelected}"
          >
            <span class="cal-day-num">${dayNum}</span>
            ${flameHtml}
          </button>
        `);
      } else {
        cells.push(`
          <div class="${classes}">
            <span class="cal-day-num">${dayNum}</span>
            ${flameHtml}
          </div>
        `);
      }
    }

    const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth();

    // Detail panel for selected date
    let detailHtml = '';
    if (selectedDateIso && sessionsByDate.has(selectedDateIso)) {
      const list = sessionsByDate.get(selectedDateIso);
      const cardsHtml = list.map((sess) => {
        const day = getDayByKey(sess.dayKey);
        const complete = isSessionComplete(sess);
        const totalReps = Number.isFinite(sess.totalReps)
          ? sess.totalReps
          : Object.values(sess.exercises || {}).reduce((a, arr) => a + arr.reduce((x, y) => x + y, 0), 0);
        const exLines = Object.entries(sess.exercises || {}).map(([exId, sets]) => {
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
          <div class="cal-detail-session">
            <div class="cal-detail-top">
              <div>
                <div class="cal-detail-day">${day.label}</div>
                <div class="cal-detail-meta">${Object.keys(sess.exercises || {}).length} exos · ${totalReps} reps</div>
              </div>
              <span class="cal-status-badge ${complete ? 'complete' : 'partial'}">
                ${complete ? '🔥 Complète' : '<span class="flame-partial-inline">🔥</span> Partielle'}
              </span>
            </div>
            <div class="cal-detail-lines">${exLines}</div>
          </div>
        `;
      }).join('');

      detailHtml = `
        <div class="panel-card cal-detail-card">
          <div class="panel-title-row">
            <h2 class="panel-title">${formatFullFrenchDate(selectedDateIso)}</h2>
            <button type="button" class="btn-icon-sm" data-cal-action="close-detail" aria-label="Fermer">✕</button>
          </div>
          ${cardsHtml}
        </div>
      `;
    }

    rootEl.innerHTML = `
      <div class="calendar-section">
        <div class="section-header-row">
          <div>
            <h1 class="stats-heading">Calendrier</h1>
            <p class="stats-sub">Tes jours d'entraînement validés</p>
          </div>
          ${!isCurrentMonth ? '<button type="button" class="btn-chip-sm" data-cal-action="today">Aujourd\'hui</button>' : ''}
        </div>

        <div class="cal-month-summary">
          <div class="cal-summary-pill">
            <span class="cal-summary-val">${monthTotalSessions}</span>
            <span class="cal-summary-lbl">Séance${monthTotalSessions > 1 ? 's' : ''} ce mois</span>
          </div>
          <div class="cal-summary-pill complete">
            <span class="cal-summary-val">🔥 ${monthCompleteDays}</span>
            <span class="cal-summary-lbl">Complète${monthCompleteDays > 1 ? 's' : ''}</span>
          </div>
          <div class="cal-summary-pill partial">
            <span class="cal-summary-val"><span class="flame-partial-inline">🔥</span> ${monthPartialDays}</span>
            <span class="cal-summary-lbl">Partielle${monthPartialDays > 1 ? 's' : ''}</span>
          </div>
        </div>

        <div class="panel-card cal-card">
          <div class="cal-nav">
            <button type="button" class="cal-nav-btn" data-cal-action="prev" aria-label="Mois précédent">‹</button>
            <h2 class="cal-month-title">${MONTH_NAMES[viewMonth]} ${viewYear}</h2>
            <button type="button" class="cal-nav-btn" data-cal-action="next" aria-label="Mois suivant">›</button>
          </div>

          <div class="cal-weekdays" aria-hidden="true">
            ${WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}
          </div>

          <div class="cal-grid">
            ${cells.join('')}
          </div>

          <div class="cal-legend">
            <span class="cal-legend-item"><span class="cal-legend-flame-full">🔥</span> Séance complète</span>
            <span class="cal-legend-item"><span class="flame-partial-inline">🔥</span> Séance partielle</span>
          </div>
        </div>

        ${detailHtml}
      </div>
    `;
  }

  rootEl.addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-cal-action]');
    if (actionBtn) {
      const act = actionBtn.getAttribute('data-cal-action');
      vibrate(8);
      if (act === 'prev') {
        viewMonth -= 1;
        if (viewMonth < 0) {
          viewMonth = 11;
          viewYear -= 1;
        }
        selectedDateIso = null;
        render();
      } else if (act === 'next') {
        viewMonth += 1;
        if (viewMonth > 11) {
          viewMonth = 0;
          viewYear += 1;
        }
        selectedDateIso = null;
        render();
      } else if (act === 'today') {
        const cur = new Date();
        viewYear = cur.getFullYear();
        viewMonth = cur.getMonth();
        selectedDateIso = null;
        render();
      } else if (act === 'close-detail') {
        selectedDateIso = null;
        render();
      }
      return;
    }

    const dateBtn = e.target.closest('[data-cal-date]');
    if (dateBtn) {
      vibrate(10);
      const iso = dateBtn.getAttribute('data-cal-date');
      selectedDateIso = selectedDateIso === iso ? null : iso;
      render();
    }
  });

  return { render };
}
