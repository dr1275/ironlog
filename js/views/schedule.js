// views/schedule.js
import * as store from '../store.js';
import { colorHex } from '../store.js';
import { todayKey, formatDateLong, formatDateShort, escapeHtml, toDateKey } from '../utils/helpers.js';
import { setTitle, setTopbarAction, navigate } from '../router.js';
import { entryCard, wireGotoButtons, entryStatus } from './shared.js';
import { openSheet } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { icons } from '../icons.js';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Remembers the last month the user was looking at across visits this session.
let viewYear, viewMonth;
function ensureViewMonth() {
  if (viewYear == null) {
    const now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
  }
}

export async function renderMonth(container) {
  setTitle('Schedule');
  ensureViewMonth();
  const categories = await store.listCategories();
  const catById = new Map(categories.map((c) => [c.id, c]));
  const today = todayKey();

  const first = new Date(viewYear, viewMonth, 1);
  const startOffset = first.getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const gridStartKey = toDateKey(new Date(viewYear, viewMonth, 1 - startOffset));
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const gridEndKey = toDateKey(new Date(viewYear, viewMonth, 1 - startOffset + totalCells - 1));

  const entries = await store.listEntriesInRange(gridStartKey, gridEndKey);
  const entriesByDate = new Map();
  for (const e of entries) {
    if (!entriesByDate.has(e.date)) entriesByDate.set(e.date, []);
    entriesByDate.get(e.date).push(e);
  }

  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    const dayNum = i - startOffset + 1;
    let cellDate, otherMonth;
    if (dayNum < 1) {
      cellDate = new Date(viewYear, viewMonth - 1, daysInPrevMonth + dayNum);
      otherMonth = true;
    } else if (dayNum > daysInMonth) {
      cellDate = new Date(viewYear, viewMonth + 1, dayNum - daysInMonth);
      otherMonth = true;
    } else {
      cellDate = new Date(viewYear, viewMonth, dayNum);
      otherMonth = false;
    }
    const key = toDateKey(cellDate);
    const dayEntries = entriesByDate.get(key) || [];
    const hasCompleted = dayEntries.some((e) => e.completedAt);
    const dots = dayEntries
      .slice(0, 4)
      .map((e) => `<span class="dot" style="background:${colorHex((catById.get(e.categoryId) || {}).color)}"></span>`)
      .join('');
    cells.push(`
      <button type="button" class="cal-day ${otherMonth ? 'other-month' : ''} ${key === today ? 'today' : ''} ${hasCompleted ? 'has-completed' : ''}" data-date="${key}">
        <span>${cellDate.getDate()}</span>
        <span class="dots">${dots}</span>
      </button>
    `);
  }

  setTopbarAction('');
  container.innerHTML = `
    <div class="cal-nav">
      <button type="button" id="cal-prev">${icons.chevronLeft}</button>
      <h2>${MONTH_NAMES[viewMonth]} ${viewYear}</h2>
      <button type="button" id="cal-next">${icons.chevronRight}</button>
    </div>
    <div class="cal-grid">
      ${DOW.map((d) => `<div class="cal-dow">${d}</div>`).join('')}
      ${cells.join('')}
    </div>
    <div class="hint" style="text-align:center; margin-top:14px;">Tap a day to view or plan a workout.</div>
  `;

  container.querySelector('#cal-prev').addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    renderMonth(container);
  });
  container.querySelector('#cal-next').addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderMonth(container);
  });
  container.querySelectorAll('.cal-day[data-date]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(`#/day/${btn.dataset.date}`));
  });
}

export async function renderDay(container, { date }) {
  setTitle(formatDateShort(date));
  const [categories, entries] = await Promise.all([store.listCategories(), store.listEntriesByDate(date)]);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const exercises = [];
  for (const c of categories) exercises.push(...(await store.listExercises(c.id)));
  const exById = new Map(exercises.map((e) => [e.id, e]));

  setTopbarAction(icons.plus, () => openScheduleModal(date, null, () => renderDay(container, { date })));

  container.innerHTML = `
    <p class="hint" style="margin-bottom:14px;">${formatDateLong(date)}</p>
    <div id="day-entries"></div>
  `;
  const list = container.querySelector('#day-entries');

  if (categories.length === 0) {
    list.innerHTML = `<div class="empty-state"><p>Set up categories in Settings before scheduling workouts.</p></div>`;
    return;
  }

  if (entries.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="icon">${icons.clock}</div>
        <p>Nothing scheduled for this day yet.</p>
        <button type="button" class="btn btn-primary" style="margin-top:12px;" id="add-first">Schedule a workout</button>
      </div>`;
    list.querySelector('#add-first').addEventListener('click', () => openScheduleModal(date, null, () => renderDay(container, { date })));
    return;
  }

  list.innerHTML = entries
    .map((e) => {
      const cat = catById.get(e.categoryId);
      if (!cat) return '';
      const { html } = entryCard(e, cat, exById);
      return html;
    })
    .join('');

  wireGotoButtons(list, (route) => navigate(route));

  // Tapping a still-planned card's body (not the action button) opens the edit modal.
  entries.forEach((e) => {
    if (entryStatus(e) !== 'planned') return;
    const cardEl = list.querySelector(`[data-entry-id="${e.id}"]`);
    if (cardEl) {
      cardEl.style.cursor = 'pointer';
      cardEl.addEventListener('click', (evt) => {
        if (evt.target.closest('button')) return;
        openScheduleModal(date, e, () => renderDay(container, { date }));
      });
    }
  });
}

async function openScheduleModal(date, existingEntry, onSaved) {
  const categories = await store.listCategories();
  if (categories.length === 0) {
    showToast('Add a category in Settings first');
    return;
  }
  const exercisesByCategory = new Map();
  for (const c of categories) exercisesByCategory.set(c.id, await store.listExercises(c.id));

  const selectedCatId = existingEntry ? existingEntry.categoryId : categories[0].id;
  const selectedExIds = new Set(existingEntry ? existingEntry.plannedExerciseIds : []);

  const bodyHtml = `
    <div class="field">
      <label>Category</label>
      <div class="exercise-picker" id="cat-pick">
        ${categories
          .map(
            (c) => `
          <label>
            <input type="radio" name="cat" value="${c.id}" ${c.id === selectedCatId ? 'checked' : ''} style="width:18px;height:18px;accent-color:${colorHex(c.color)}">
            <span class="dot" style="background:${colorHex(c.color)}"></span>
            ${escapeHtml(c.name)}
          </label>`
          )
          .join('')}
      </div>
    </div>
    <div class="field" id="ex-pick-field"></div>
    <div class="field">
      <label>Notes</label>
      <textarea id="day-notes" rows="2" placeholder="Optional">${escapeHtml((existingEntry && existingEntry.notes) || '')}</textarea>
    </div>
    <button type="button" class="btn btn-primary btn-block" id="save-plan">${existingEntry ? 'Save changes' : 'Add to schedule'}</button>
    ${existingEntry ? `<button type="button" class="btn btn-danger btn-block" style="margin-top:8px;" id="delete-plan">Remove</button>` : ''}
  `;

  openSheet(existingEntry ? 'Edit plan' : `Plan for ${formatDateShort(date)}`, bodyHtml, {
    onMount: (body, close) => {
      function renderExercisePicker(catId) {
        const cat = categories.find((c) => c.id === catId);
        const field = body.querySelector('#ex-pick-field');
        if (!cat.hasExercises) {
          field.innerHTML = '';
          return;
        }
        const exList = exercisesByCategory.get(catId) || [];
        field.innerHTML = `
          <label>Exercises <span class="hint">(optional — you can also pick these when you start the workout)</span></label>
          <div class="exercise-picker">
            ${
              exList.length === 0
                ? '<p class="hint">No exercises defined for this category yet — add some in Settings.</p>'
                : exList.map((e) => `<label><input type="checkbox" value="${e.id}" ${selectedExIds.has(e.id) ? 'checked' : ''}> ${escapeHtml(e.name)}</label>`).join('')
            }
          </div>`;
      }
      renderExercisePicker(selectedCatId);
      body.querySelectorAll('input[name=cat]').forEach((r) => r.addEventListener('change', () => renderExercisePicker(r.value)));

      body.querySelector('#save-plan').addEventListener('click', async () => {
        const catId = body.querySelector('input[name=cat]:checked').value;
        const checked = [...body.querySelectorAll('#ex-pick-field input[type=checkbox]:checked')].map((cb) => cb.value);
        const entry = existingEntry || store.blankEntry(date, catId);
        entry.categoryId = catId;
        entry.plannedExerciseIds = checked;
        entry.notes = body.querySelector('#day-notes').value.trim();
        await store.saveEntry(entry);
        close();
        showToast('Saved');
        onSaved && onSaved();
      });

      const delBtn = body.querySelector('#delete-plan');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          if (!confirm('Remove this planned workout? This cannot be undone.')) return;
          await store.deleteEntry(existingEntry.id);
          close();
          onSaved && onSaved();
        });
      }
    },
  });
}
