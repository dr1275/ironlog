// views/analytics.js
import * as store from '../store.js';
import { colorHex } from '../store.js';
import { todayKey, addDays, formatDateShort, escapeHtml, round1 } from '../utils/helpers.js';
import { setTitle, setTopbarAction, navigate } from '../router.js';
import { drawTrendChart } from '../components/chart.js';
import { icons } from '../icons.js';

export async function renderList(container) {
  setTitle('Analytics');
  setTopbarAction('');
  const categories = await store.listCategories();

  if (categories.length === 0) {
    container.innerHTML = `<div class="empty-state"><p>Set up categories and exercises in Settings, then log a few workouts to see trends here.</p></div>`;
    return;
  }

  const sections = [];
  for (const cat of categories) {
    if (cat.hasExercises) {
      const exercises = await store.listExercises(cat.id);
      if (exercises.length === 0) continue;
      const rows = [];
      for (const ex of exercises) {
        const stats = await store.getExerciseStats(ex.id);
        const sessionCount = stats.sets.length ? new Set(stats.sets.map((s) => s.entryId)).size : 0;
        const sub = !stats.hasHistory
          ? 'No sessions logged yet'
          : stats.maxWeight != null
            ? `PR ${stats.maxWeight}kg · ${sessionCount} session${sessionCount === 1 ? '' : 's'}`
            : `PR ${stats.maxReps} reps · ${sessionCount} session${sessionCount === 1 ? '' : 's'}`;
        rows.push(`
          <button type="button" class="category-row" style="width:100%; text-align:left; background:none; border:none; border-top:1px solid var(--border);" data-goto="#/analytics/${ex.id}">
            <span class="swatch-sm" style="background:${colorHex(cat.color)}"></span>
            <span class="meta"><span class="name">${escapeHtml(ex.name)}</span><span class="sub">${sub}</span></span>
            <span class="icon-btn">${icons.chevronRight}</span>
          </button>`);
      }
      sections.push(`
        <div class="section">
          <div class="section-head"><h2>${escapeHtml(cat.name)}</h2></div>
          <div class="card" style="padding:0 16px;">${rows.join('')}</div>
        </div>`);
    } else {
      const entries = await store.listEntriesInRange('2000-01-01', '2100-01-01');
      const catEntries = entries.filter((e) => e.categoryId === cat.id && e.completedAt);
      const last30 = catEntries.filter((e) => e.date >= addDays(todayKey(), -30));
      const totalMinutes30 = round1(last30.reduce((s, e) => s + (e.durationMinutes || 0), 0));
      sections.push(`
        <div class="section">
          <div class="section-head"><h2>${escapeHtml(cat.name)}</h2></div>
          <div class="card">
            <div class="stat-grid">
              <div class="stat-box"><div class="num">${catEntries.length}</div><div class="lbl">All-time sessions</div></div>
              <div class="stat-box"><div class="num">${last30.length}</div><div class="lbl">Last 30 days</div></div>
              <div class="stat-box"><div class="num">${totalMinutes30}</div><div class="lbl">Minutes (30d)</div></div>
            </div>
          </div>
        </div>`);
    }
  }

  container.innerHTML = sections.join('') || `<div class="empty-state"><p>Add exercises to your categories in Settings to start tracking trends.</p></div>`;
  container.querySelectorAll('[data-goto]').forEach((btn) => btn.addEventListener('click', () => navigate(btn.dataset.goto)));
}

export async function renderExercise(container, { exerciseId }) {
  const exercise = await store.getExercise(exerciseId);
  if (!exercise) {
    container.innerHTML = `<div class="empty-state"><p>This exercise no longer exists.</p></div>`;
    return;
  }
  const category = await store.getCategory(exercise.categoryId);
  setTitle(exercise.name);
  setTopbarAction(icons.chevronLeft, () => navigate('#/analytics'));

  const [stats, history] = await Promise.all([store.getExerciseStats(exerciseId), store.fullExerciseHistory(exerciseId)]);
  const today = todayKey();
  const vol7 = await store.volumeSince(exerciseId, addDays(today, -7));
  const vol30 = await store.volumeSince(exerciseId, addDays(today, -30));
  const lastVol = history.length ? history[history.length - 1].volume : 0;

  if (history.length === 0) {
    container.innerHTML = `
      <div style="display:flex; align-items:center; gap:8px; margin-bottom:14px;">
        <span class="dot" style="background:${colorHex((category || {}).color)}"></span>
        <span class="hint">${escapeHtml((category || {}).name || '')}</span>
      </div>
      <div class="empty-state">
        <div class="icon">${icons.dumbbell}</div>
        <p>No sessions logged for this exercise yet. Once you complete a workout that includes it, trends and PRs will show up here.</p>
      </div>`;
    return;
  }

  container.innerHTML = `
    <div style="display:flex; align-items:center; gap:8px; margin-bottom:14px;">
      <span class="dot" style="background:${colorHex((category || {}).color)}"></span>
      <span class="hint">${escapeHtml((category || {}).name || '')} · ${exercise.trackWeight ? 'Weighted' : 'Bodyweight'}</span>
    </div>

    <div class="stat-grid">
      <div class="stat-box"><div class="num">${lastVol}</div><div class="lbl">This workout</div></div>
      <div class="stat-box"><div class="num">${vol7}</div><div class="lbl">Last 7 days</div></div>
      <div class="stat-box"><div class="num">${vol30}</div><div class="lbl">Last 30 days</div></div>
    </div>

    <div class="card" style="margin-top:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="badge badge-pr">${icons.trophy} ${stats.maxWeight != null ? `${stats.maxWeight}kg PR` : `${stats.maxReps} reps PR`}</span>
        <div class="segmented" style="width:150px;">
          <button type="button" class="active" data-mode="weight">${exercise.trackWeight ? 'Weight' : 'Reps'}</button>
          <button type="button" data-mode="volume">Volume</button>
        </div>
      </div>
      <div style="margin-top:14px; height:200px;"><canvas class="chart-canvas" id="trend-canvas"></canvas></div>
    </div>

    <div class="section">
      <div class="section-head"><h2>History</h2></div>
      <div id="history-list"></div>
    </div>
  `;

  const labels = history.map((h) => formatDateShort(h.date));
  const topVals = history.map((h) => {
    const top = h.sets.reduce((best, s) => {
      if (s.reps == null) return best;
      if (!best) return s;
      if (s.weightKg != null && best.weightKg != null) return s.weightKg > best.weightKg ? s : best;
      return s.reps > best.reps ? s : best;
    }, null);
    return top ? (top.weightKg != null ? top.weightKg : top.reps) : 0;
  });
  const volVals = history.map((h) => h.volume);

  async function drawMode(mode) {
    const canvas = container.querySelector('#trend-canvas');
    if (mode === 'weight') {
      await drawTrendChart(canvas, { labels, values: topVals, color: colorHex((category || {}).color), valueSuffix: exercise.trackWeight ? 'kg' : ' reps' });
    } else {
      await drawTrendChart(canvas, { labels, values: volVals, color: '#5B8DBE', valueSuffix: 'kg vol' });
    }
  }
  drawMode('weight');
  container.querySelectorAll('.segmented button').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.segmented button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      drawMode(btn.dataset.mode);
    });
  });

  const histEl = container.querySelector('#history-list');
  histEl.innerHTML = [...history]
    .reverse()
    .map((h) => {
      const setsText = h.sets.map((s) => (s.reps == null ? null : s.weightKg != null ? `${s.weightKg}×${s.reps}` : `${s.reps}`)).filter(Boolean).join(', ');
      return `
      <div class="card" style="padding:12px 16px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-weight:600; font-size:13.5px;">${formatDateShort(h.date)}</span>
          <span style="display:flex; align-items:center; gap:6px;">
            ${h.isPR ? `<span class="pr-medal" style="width:16px;height:16px;">${icons.trophy}</span>` : ''}
            <span class="hint">${h.volume}kg vol</span>
          </span>
        </div>
        <div style="font-family:var(--font-mono); font-size:13px; margin-top:4px; color:var(--ink-muted);">${escapeHtml(setsText)}</div>
        ${h.notes ? `<div class="notes-preview">${escapeHtml(h.notes)}</div>` : ''}
      </div>`;
    })
    .join('');
}
