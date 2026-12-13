import { getTodayIso } from './storage.js';
import { vibrate } from './fx.js';

const JOURNAL_KEY = 'ironcoins_journal_v1';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatEntryDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  const str = dt.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function loadJournal() {
  try {
    const raw = localStorage.getItem(JOURNAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e) => e && typeof e.text === 'string' && e.text.trim())
      .map((e) => ({
        id: String(e.id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
        date: typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : getTodayIso(),
        createdAt: Number.isFinite(e.createdAt) ? e.createdAt : Date.now(),
        text: e.text.trim().slice(0, 1000)
      }));
  } catch (err) {
    console.warn('Failed reading journal:', err);
    return [];
  }
}

function saveJournal(entries) {
  try {
    localStorage.setItem(JOURNAL_KEY, JSON.stringify(entries));
  } catch (err) {
    console.error('Failed saving journal:', err);
  }
}

export function createJournalController({ rootEl, onToast }) {
  let entries = loadJournal();
  let editingId = null;

  function sortEntries() {
    entries.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function render() {
    sortEntries();
    const editingEntry = editingId ? entries.find((e) => e.id === editingId) : null;
    const formDate = editingEntry ? editingEntry.date : getTodayIso();
    const formText = editingEntry ? editingEntry.text : '';

    const listHtml = entries.length === 0
      ? `<div class="chart-empty">Aucune note pour le moment. Note tes sensations, ton énergie, ton sommeil ou tes ajustements.</div>`
      : entries.map((entry) => {
          const isEditingThis = entry.id === editingId;
          return `
            <article class="journal-entry-card ${isEditingThis ? 'is-editing' : ''}" data-entry-id="${entry.id}">
              <div class="journal-entry-top">
                <span class="journal-entry-date">${formatEntryDate(entry.date)}</span>
                <div class="journal-entry-actions">
                  <button type="button" class="btn-journal-action" data-journal-action="edit" data-entry-id="${entry.id}" aria-label="Modifier">✎</button>
                  <button type="button" class="btn-journal-action danger" data-journal-action="delete" data-entry-id="${entry.id}" aria-label="Supprimer">✕</button>
                </div>
              </div>
              <p class="journal-entry-text">${escapeHtml(entry.text)}</p>
            </article>
          `;
        }).join('');

    rootEl.innerHTML = `
      <div class="journal-section">
        <div>
          <h1 class="stats-heading">Journal</h1>
          <p class="stats-sub">Suivi qualitatif libre · 100 % local</p>
        </div>

        <form class="panel-card journal-form" id="journal-form" autocomplete="off">
          <div class="journal-form-header">
            <span class="panel-title">${editingEntry ? 'Modifier la note' : 'Nouvelle note'}</span>
            <input
              type="date"
              id="journal-date-input"
              class="journal-date-input"
              value="${formDate}"
              required
              aria-label="Date de la note"
            />
          </div>
          <textarea
            id="journal-text-input"
            class="journal-textarea"
            rows="3"
            maxlength="1000"
            placeholder="Sensations, énergie, sommeil, douleur, réglage machine..."
            required
          >${escapeHtml(formText)}</textarea>
          <div class="journal-form-actions">
            ${editingEntry ? '<button type="button" class="btn-secondary" data-journal-action="cancel-edit">Annuler</button>' : ''}
            <button type="submit" class="btn-journal-submit">
              ${editingEntry ? 'Enregistrer' : '+ Ajouter au journal'}
            </button>
          </div>
        </form>

        <div class="journal-list-header">
          <span class="panel-title">Entrées récentes</span>
          <span class="journal-count-badge">${entries.length} note${entries.length > 1 ? 's' : ''}</span>
        </div>

        <div class="journal-list">
          ${listHtml}
        </div>
      </div>
    `;
  }

  rootEl.addEventListener('submit', (e) => {
    const form = e.target.closest('#journal-form');
    if (!form) return;
    e.preventDefault();

    const dateInput = rootEl.querySelector('#journal-date-input');
    const textInput = rootEl.querySelector('#journal-text-input');
    const dateVal = dateInput && dateInput.value ? dateInput.value : getTodayIso();
    const textVal = textInput ? textInput.value.trim() : '';

    if (!textVal) {
      if (onToast) onToast('Écris un commentaire avant d\'enregistrer.');
      return;
    }

    vibrate(14);
    if (editingId) {
      const target = entries.find((item) => item.id === editingId);
      if (target) {
        target.date = dateVal;
        target.text = textVal.slice(0, 1000);
      }
      editingId = null;
      saveJournal(entries);
      render();
      if (onToast) onToast('Note mise à jour ✓');
    } else {
      entries.unshift({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: dateVal,
        createdAt: Date.now(),
        text: textVal.slice(0, 1000)
      });
      saveJournal(entries);
      render();
      if (onToast) onToast('Note ajoutée au journal ✓');
    }
  });

  rootEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-journal-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-journal-action');
    const id = btn.getAttribute('data-entry-id');

    if (action === 'edit') {
      vibrate(8);
      editingId = id;
      render();
      const textarea = rootEl.querySelector('#journal-text-input');
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'cancel-edit') {
      vibrate(8);
      editingId = null;
      render();
    } else if (action === 'delete') {
      const ok = window.confirm('Supprimer cette note du journal ?');
      if (!ok) return;
      vibrate(12);
      entries = entries.filter((item) => item.id !== id);
      if (editingId === id) editingId = null;
      saveJournal(entries);
      render();
      if (onToast) onToast('Note supprimée.');
    }
  });

  return {
    render,
    getEntries: () => [...entries],
    setEntries: (list) => {
      if (!Array.isArray(list)) return;
      entries = list
        .filter((e) => e && typeof e.text === 'string' && e.text.trim())
        .map((e) => ({
          id: String(e.id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
          date: typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : getTodayIso(),
          createdAt: Number.isFinite(e.createdAt) ? e.createdAt : Date.now(),
          text: e.text.trim().slice(0, 1000)
        }));
      editingId = null;
      saveJournal(entries);
    }
  };
}
