// views/session.js — the screen used both to log a workout in real time and
// to review/edit one after the fact.
import * as store from '../store.js';
import { formatDateLong, formatDuration, escapeHtml, round1 } from '../utils/helpers.js';
import { setTitle, setTopbarAction, navigate } from '../router.js';
import { mountTimer } from '../components/timer.js';
import { openSheet } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { icons } from '../icons.js';

function blankSets(count = 3) {
  return Array.from({ length: count }, () => ({ weightKg: null, reps: null }));
}

export async function render(container, { entryId }) {
  const entry = await store.getEntry(entryId);
  if (!entry) {
    container.innerHTML = `<div class="empty-state"><p>This workout log couldn't be found — it may have been deleted.</p></div>`;
    return;
  }
  const category = await store.getCategory(entry.categoryId);
  if (!category) {
    container.innerHTML = `<div class="empty-state"><p>The category for this log no longer exists.</p></div>`;
    return;
  }
  const allExercises = category.hasExercises ? await store.listExercises(category.id) : [];
  const exById = new Map(allExercises.map((e) => [e.id, e]));

  setTitle(category.name);
  setTopbarAction(icons.trash, async () => {
    if (!confirm('Delete this workout log? This cannot be undone.')) return;
    await store.deleteEntry(entry.id);
    showToast('Deleted');
    navigate('#/schedule');
  });

  // Seed working data from the plan the first time this screen opens.
  if (category.hasExercises && entry.exerciseEntries.length === 0 && entry.plannedExerciseIds.length > 0) {
    entry.exerciseEntries = entry.plannedExerciseIds.filter((id) => exById.has(id)).map((id) => ({ exerciseId: id, sets: blankSets(3), notes: '' }));
  }

  let manualDurationTouched = entry.durationOverridden;
  let timerCtl = null;

  async function persist() {
    await store.saveEntry(entry);
  }

  function currentStats() {
    let totalSets = 0;
    let totalVolume = 0;
    for (const ee of entry.exerciseEntries) {
      for (const s of ee.sets) {
        if (s.reps == null) continue;
        totalSets++;
        totalVolume += (s.weightKg || 0) * s.reps;
      }
    }
    return { totalSets, totalVolume: round1(totalVolume) };
  }

  function exerciseCardHtml(ee, idx) {
    const ex = exById.get(ee.exerciseId);
    const name = ex ? ex.name : 'Deleted exercise';
    const trackWeight = ex ? ex.trackWeight : true;
    const rows = ee.sets
      .map(
        (s, si) => `
      <div class="set-row" data-ex="${idx}" data-set="${si}">
        <span class="set-num">${si + 1}</span>
        ${trackWeight ? `<input type="number" inputmode="decimal" step="0.5" min="0" placeholder="kg" class="set-weight" value="${s.weightKg ?? ''}">` : `<span></span>`}
        <input type="number" inputmode="numeric" min="0" placeholder="reps" class="set-reps" value="${s.reps ?? ''}">
        <button type="button" class="remove" data-remove-set aria-label="Remove set">${icons.close}</button>
      </div>`
      )
      .join('');
    return `
      <div class="card exercise-card" data-idx="${idx}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <h3 style="font-size:15px;">${escapeHtml(name)}</h3>
          <button type="button" class="icon-btn" data-remove-exercise aria-label="Remove exercise">${icons.trash}</button>
        </div>
        <div style="margin-top:10px;">${rows}</div>
        <button type="button" class="link-btn" data-add-set>+ Add set</button>
        <textarea class="notes-input" data-notes rows="1" placeholder="Notes on this exercise (optional)" style="width:100%; margin-top:8px; font-size:13px;">${escapeHtml(ee.notes || '')}</textarea>
      </div>`;
  }

  function renderExerciseList() {
    const el = container.querySelector('#exercise-list');
    if (!el) return;
    if (entry.exerciseEntries.length === 0) {
      el.innerHTML = `<div class="empty-state"><p>No exercises added yet.</p></div>`;
    } else {
      el.innerHTML = entry.exerciseEntries.map(exerciseCardHtml).join('');
      wireExerciseCards();
    }
    const statsEl = container.querySelector('#live-stats');
    if (statsEl) {
      const { totalSets, totalVolume } = currentStats();
      statsEl.innerHTML = `
        <div class="stat-box"><div class="num">${totalSets}</div><div class="lbl">Sets logged</div></div>
        <div class="stat-box"><div class="num">${totalVolume}</div><div class="lbl">Volume (kg)</div></div>
        <div class="stat-box"><div class="num">${entry.exerciseEntries.length}</div><div class="lbl">Exercises</div></div>
      `;
    }
  }

  function wireExerciseCards() {
    container.querySelectorAll('.exercise-card').forEach((card) => {
      const idx = Number(card.dataset.idx);
      card.querySelectorAll('.set-weight').forEach((inp) => {
        inp.addEventListener('input', () => {
          const si = Number(inp.closest('.set-row').dataset.set);
          entry.exerciseEntries[idx].sets[si].weightKg = inp.value === '' ? null : Number(inp.value);
        });
        inp.addEventListener('change', persist);
      });
      card.querySelectorAll('.set-reps').forEach((inp) => {
        inp.addEventListener('input', () => {
          const si = Number(inp.closest('.set-row').dataset.set);
          entry.exerciseEntries[idx].sets[si].reps = inp.value === '' ? null : Number(inp.value);
        });
        inp.addEventListener('change', () => {
          persist();
          renderExerciseList();
        });
      });
      card.querySelector('[data-notes]').addEventListener('change', (e) => {
        entry.exerciseEntries[idx].notes = e.target.value;
        persist();
      });
      card.querySelector('[data-add-set]').addEventListener('click', () => {
        entry.exerciseEntries[idx].sets.push({ weightKg: null, reps: null });
        persist();
        renderExerciseList();
      });
      card.querySelector('[data-remove-exercise]').addEventListener('click', () => {
        entry.exerciseEntries.splice(idx, 1);
        persist();
        renderExerciseList();
      });
      card.querySelectorAll('[data-remove-set]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const si = Number(btn.closest('.set-row').dataset.set);
          entry.exerciseEntries[idx].sets.splice(si, 1);
          persist();
          renderExerciseList();
        });
      });
    });
  }

  async function openAddExercise() {
    const already = new Set(entry.exerciseEntries.map((e) => e.exerciseId));
    const available = allExercises.filter((e) => !already.has(e.id));
    if (available.length === 0) {
      showToast('All exercises from this category are already added');
      return;
    }
    openSheet('Add exercise', `<div class="exercise-picker" id="add-ex-list">${available.map((e) => `<label style="cursor:pointer;"><input type="checkbox" value="${e.id}"> ${escapeHtml(e.name)}</label>`).join('')}</div><button type="button" class="btn btn-primary btn-block" style="margin-top:12px;" id="confirm-add">Add selected</button>`, {
      onMount: (body, close) => {
        body.querySelector('#confirm-add').addEventListener('click', () => {
          const picked = [...body.querySelectorAll('input:checked')].map((cb) => cb.value);
          picked.forEach((id) => entry.exerciseEntries.push({ exerciseId: id, sets: blankSets(3), notes: '' }));
          persist();
          renderExerciseList();
          close();
        });
      },
    });
  }

  const isCompleted = !!entry.completedAt;

  container.innerHTML = `
    <p class="hint">${formatDateLong(entry.date)}</p>
    <div id="pr-banner-slot"></div>
    <div class="card" id="timer-card"></div>

    ${
      category.hasExercises
        ? `
      <div class="section">
        <div class="stat-grid" id="live-stats"></div>
      </div>
      <div class="section">
        <div class="section-head"><h2>Exercises</h2></div>
        <div id="exercise-list"></div>
        <button type="button" class="btn btn-secondary btn-block" style="margin-top:10px;" id="add-exercise">+ Add exercise</button>
      </div>`
        : `
      <div class="section">
        <div class="section-head"><h2>Session</h2></div>
        <div class="card">
          <div class="field">
            <label>Notes</label>
            <textarea id="standalone-notes" rows="3" placeholder="e.g. Match vs. a friend, won 2–1">${escapeHtml(entry.notes || '')}</textarea>
          </div>
        </div>
      </div>`
    }

    <div class="section">
      <div class="section-head"><h2>Duration</h2></div>
      <div class="card">
        <div class="field" style="margin-bottom:8px;">
          <label>Minutes (auto-tracked — override any time)</label>
          <input type="number" id="duration-override" min="0" placeholder="Auto from timer" value="${entry.durationMinutes != null ? entry.durationMinutes : ''}">
        </div>
      </div>
    </div>

    ${
      category.hasExercises
        ? `
    <div class="section">
      <div class="section-head"><h2>Session notes</h2></div>
      <div class="card">
        <textarea id="entry-notes" rows="2" placeholder="Optional">${escapeHtml(entry.notes || '')}</textarea>
      </div>
    </div>`
        : ''
    }

    <div class="section">
      <button type="button" class="btn btn-primary btn-block" id="complete-btn" style="font-size:16px; padding:14px;">
        ${isCompleted ? 'Save Changes' : 'Complete Workout'}
      </button>
    </div>
  `;

  if (entry.prExerciseIds && entry.prExerciseIds.length > 0) {
    const names = entry.prExerciseIds.map((id) => (exById.get(id) || { name: 'Exercise' }).name);
    container.querySelector('#pr-banner-slot').innerHTML = `
      <div class="pr-banner">
        <span class="pr-medal">${icons.trophy}</span>
        <span class="text">New PR: ${names.map(escapeHtml).join(', ')}</span>
      </div>`;
  }

  timerCtl = mountTimer(container.querySelector('#timer-card'), entry, { onChange: persist });
  renderExerciseList();

  const durationInput = container.querySelector('#duration-override');
  durationInput.addEventListener('input', () => {
    manualDurationTouched = true;
    entry.durationOverridden = true;
  });
  durationInput.addEventListener('change', () => {
    entry.durationMinutes = durationInput.value === '' ? null : Number(durationInput.value);
    if (durationInput.value === '') entry.durationOverridden = false;
    persist();
  });

  const addExBtn = container.querySelector('#add-exercise');
  if (addExBtn) addExBtn.addEventListener('click', openAddExercise);

  container.querySelector('#complete-btn').addEventListener('click', async () => {
    if (!category.hasExercises) {
      entry.notes = container.querySelector('#standalone-notes').value.trim();
    } else {
      const notesEl = container.querySelector('#entry-notes');
      if (notesEl) entry.notes = notesEl.value.trim();
    }

    if (!manualDurationTouched) {
      const computed = timerCtl.elapsedMinutes();
      if (computed > 0) entry.durationMinutes = computed;
    }

    if (!entry.startedAt) entry.startedAt = Date.now() - (entry.durationMinutes || 0) * 60000;
    entry.completedAt = Date.now();

    entry.prExerciseIds = await store.detectPRs(entry);
    await store.saveEntry(entry);

    if (entry.prExerciseIds.length > 0) {
      showToast(`New PR! ${entry.prExerciseIds.length} record${entry.prExerciseIds.length > 1 ? 's' : ''} broken 🏆`);
    } else {
      showToast('Workout saved');
    }
    render(container, { entryId });
  });
}
