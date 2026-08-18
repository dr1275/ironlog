// views/dashboard.js
import * as store from '../store.js';
import { todayKey, addDays, formatDateShort } from '../utils/helpers.js';
import { setTitle } from '../router.js';
import { entryCard, wireGotoButtons, topSet } from './shared.js';
import { icons } from '../icons.js';

async function trendSnippet(exerciseId, beforeDateKey) {
  const history = await store.fullExerciseHistory(exerciseId);
  const past = history.filter((h) => h.date < beforeDateKey);
  if (past.length === 0) return null;
  const last = past[past.length - 1];
  const prev = past[past.length - 2];
  const lastTop = topSet(last.sets);
  let trend = null;
  if (prev) {
    const prevTop = topSet(prev.sets);
    if (lastTop.weightKg != null && prevTop.weightKg != null) {
      trend = lastTop.weightKg > prevTop.weightKg ? 'up' : lastTop.weightKg < prevTop.weightKg ? 'down' : 'flat';
    } else if (lastTop.weightKg == null && prevTop.weightKg == null) {
      trend = lastTop.reps > prevTop.reps ? 'up' : lastTop.reps < prevTop.reps ? 'down' : 'flat';
    }
  }
  const topText = lastTop.weightKg != null ? `${lastTop.weightKg}kg × ${lastTop.reps}` : `${lastTop.reps} reps`;
  return { date: last.date, topText, trend, isPR: last.isPR };
}

const trendIcon = {
  up: `<span style="color:var(--moss)">${icons.arrowUp}</span>`,
  down: `<span style="color:var(--rust)">${icons.arrowDown}</span>`,
  flat: `<span style="color:var(--ink-faint)">${icons.minus}</span>`,
};

export async function render(container) {
  setTitle('Dashboard');
  const today = todayKey();
  const tomorrow = addDays(today, 1);
  const rangeStart = addDays(today, -4);

  const categories = await store.listCategories();

  if (categories.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="icon">${icons.dumbbell}</div>
        <p>No categories yet. Head to Settings to set up your muscle groups and activities first.</p>
        <button type="button" class="btn btn-primary" style="margin-top:14px;" id="go-settings">Set up categories</button>
      </div>`;
    container.querySelector('#go-settings').addEventListener('click', () => (location.hash = '#/settings'));
    return;
  }

  const exercises = [];
  for (const c of categories) exercises.push(...(await store.listExercises(c.id)));

  const [todayEntries, tomorrowEntries, recentEntries] = await Promise.all([
    store.listEntriesByDate(today),
    store.listEntriesByDate(tomorrow),
    store.listEntriesInRange(rangeStart, today),
  ]);

  const catById = new Map(categories.map((c) => [c.id, c]));
  const exById = new Map(exercises.map((e) => [e.id, e]));

  const past5 = recentEntries.filter((e) => e.completedAt && e.date < today);
  const doneToday = recentEntries.filter((e) => e.completedAt && e.date === today);

  container.innerHTML = `
    <div class="section">
      <div class="section-head"><h2>Today · ${formatDateShort(today)}</h2></div>
      <div id="today-list"></div>
    </div>

    <div class="section" id="today-trends-section" style="display:none;">
      <div class="section-head"><h2>Where you left off</h2></div>
      <div class="card" id="today-trends"></div>
    </div>

    <div class="section">
      <div class="section-head"><h2>Last 5 days</h2><a href="#/schedule">Full calendar →</a></div>
      <div id="recent-list"></div>
    </div>

    <div class="section">
      <div class="section-head"><h2>Tomorrow · ${formatDateShort(tomorrow)}</h2></div>
      <div id="tomorrow-list"></div>
    </div>
  `;

  // ---- Today ----
  const todayListEl = container.querySelector('#today-list');
  if (todayEntries.length === 0) {
    todayListEl.innerHTML = `
      <div class="card" style="text-align:center;">
        <p class="hint">Nothing scheduled today.</p>
        <button type="button" class="btn btn-primary btn-block" style="margin-top:10px;" data-goto="#/day/${today}">Plan today's workout</button>
      </div>`;
  } else {
    todayListEl.innerHTML = todayEntries.map((e) => entryCard(e, catById.get(e.categoryId), exById).html).join('');
  }

  // ---- Quick analytics for today's planned exercises ----
  const exIdsToday = [...new Set(todayEntries.flatMap((e) => e.plannedExerciseIds || []))];
  if (exIdsToday.length > 0) {
    const rows = [];
    for (const exId of exIdsToday) {
      const ex = exById.get(exId);
      if (!ex) continue;
      const snip = await trendSnippet(exId, today);
      rows.push(`
        <div class="trend-row">
          <span class="name">${ex.name}${snip && snip.isPR ? ` <span class="pr-medal" style="width:15px;height:15px;">${icons.trophy}</span>` : ''}</span>
          <span class="detail">${snip ? `${snip.topText} ${trendIcon[snip.trend] || ''}` : 'First time'}</span>
        </div>
      `);
    }
    if (rows.length > 0) {
      container.querySelector('#today-trends-section').style.display = '';
      container.querySelector('#today-trends').innerHTML = rows.join('');
    }
  }

  // ---- Last 5 days ----
  const recentListEl = container.querySelector('#recent-list');
  const allRecent = [...past5, ...doneToday].sort((a, b) => (a.date < b.date ? 1 : -1));
  if (allRecent.length === 0) {
    recentListEl.innerHTML = `<div class="empty-state"><p>No completed workouts in the last 5 days yet.</p></div>`;
  } else {
    recentListEl.innerHTML = allRecent
      .map((e) => {
        const cat = catById.get(e.categoryId);
        if (!cat) return '';
        return entryCard(e, cat, exById).html;
      })
      .join('');
  }

  // ---- Tomorrow ----
  const tomorrowListEl = container.querySelector('#tomorrow-list');
  if (tomorrowEntries.length === 0) {
    tomorrowListEl.innerHTML = `
      <div class="card" style="text-align:center;">
        <p class="hint">Nothing planned yet.</p>
        <button type="button" class="btn btn-secondary btn-block" style="margin-top:10px;" data-goto="#/day/${tomorrow}">Plan tomorrow</button>
      </div>`;
  } else {
    tomorrowListEl.innerHTML = tomorrowEntries.map((e) => entryCard(e, catById.get(e.categoryId), exById).html).join('');
  }

  wireGotoButtons(container, (route) => (location.hash = route));
}
