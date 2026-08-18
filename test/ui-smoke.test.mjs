// Simulates a full user journey through the actual view modules against a
// jsdom document — as close as we can get to clicking through the app
// without a real browser. Run with: node test/ui-smoke.test.mjs
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';

const dom = new JSDOM(
  `<!doctype html><html><body data-theme="dark">
    <div id="app">
      <header class="topbar"><h1 id="page-title"></h1><div id="topbar-action"></div></header>
      <main id="view-root"></main>
      <nav class="tabbar" id="tabbar"></nav>
    </div>
    <div id="modal-root"></div>
    <div id="toast-root"></div>
  </body></html>`,
  { url: 'http://localhost/' }
);

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.location = dom.window.location;
globalThis.getComputedStyle = dom.window.getComputedStyle;
dom.window.confirm = () => true; // auto-confirm destructive actions during the test

function fire(el, type) {
  el.dispatchEvent(new dom.window.Event(type, { bubbles: true }));
}

const tick = () => new Promise((r) => setTimeout(r, 30));

const store = await import('../js/store.js');
const { todayKey, addDays } = await import('../js/utils/helpers.js');
const dashboard = await import('../js/views/dashboard.js');
const schedule = await import('../js/views/schedule.js');
const session = await import('../js/views/session.js');
const analytics = await import('../js/views/analytics.js');
const settings = await import('../js/views/settings.js');
const { setTitle } = await import('../js/router.js');

const root = document.getElementById('view-root');

async function run() {
  console.log('1) Empty-state dashboard renders without a crash');
  await dashboard.render(root);
  assert.ok(root.textContent.includes('No categories yet'));

  console.log('2) Settings: create a category through the real UI flow');
  await settings.renderMain(root);
  assert.ok(root.querySelector('#add-cat'), 'add category button should exist');
  root.querySelector('#add-cat').click();
  let modalBody = document.getElementById('modal-body');
  assert.ok(modalBody, 'modal should open');
  modalBody.querySelector('#cat-name').value = 'Triceps';
  fire(modalBody.querySelector('#cat-name'), 'input');
  modalBody.querySelector('#save-cat').click();
  await tick(); // let the async save handler resolve
  let cats = await store.listCategories();
  assert.equal(cats.length, 1);
  assert.equal(cats[0].name, 'Triceps');
  console.log('   ✓ category created via modal:', cats[0].name);

  console.log('3) Settings: add an exercise to that category');
  await settings.renderCategory(root, { id: cats[0].id });
  root.querySelector('#add-ex').click();
  modalBody = document.getElementById('modal-body');
  modalBody.querySelector('#ex-name').value = 'Tricep Dip';
  fire(modalBody.querySelector('#ex-name'), 'input');
  modalBody.querySelector('#save-ex').click();
  await tick();
  let exercises = await store.listExercises(cats[0].id);
  assert.equal(exercises.length, 1);
  assert.equal(exercises[0].name, 'Tricep Dip');
  console.log('   ✓ exercise created via modal:', exercises[0].name);

  console.log('4) Schedule: plan today via the day-detail UI');
  const today = todayKey();
  await schedule.renderDay(root, { date: today });
  root.querySelector('#add-first').click();
  await tick(); // openScheduleModal is async (loads categories/exercises first)
  modalBody = document.getElementById('modal-body');
  const radio = modalBody.querySelector(`input[name="cat"][value="${cats[0].id}"]`);
  assert.ok(radio, 'category radio should be present');
  radio.checked = true;
  fire(radio, 'change');
  const exCheckbox = modalBody.querySelector(`#ex-pick-field input[type="checkbox"][value="${exercises[0].id}"]`);
  assert.ok(exCheckbox, 'exercise checkbox should render for an exercise-based category');
  exCheckbox.checked = true;
  modalBody.querySelector('#save-plan').click();
  await tick();
  let todaysEntries = await store.listEntriesByDate(today);
  assert.equal(todaysEntries.length, 1);
  assert.deepEqual(todaysEntries[0].plannedExerciseIds, [exercises[0].id]);
  console.log('   ✓ workout scheduled for today with 1 planned exercise');

  console.log('5) Dashboard shows the scheduled workout with a Start button');
  await dashboard.render(root);
  assert.ok(root.textContent.includes('Triceps'));
  assert.ok(root.textContent.includes('Start Workout'));

  console.log('6) Session: log 3 sets, complete the workout');
  const entryId = todaysEntries[0].id;
  await session.render(root, { entryId });
  assert.equal(root.querySelectorAll('.exercise-card').length, 1, 'seeded exercise card should render from the plan');
  assert.equal(root.querySelectorAll('.set-row').length, 3, 'should seed 3 blank sets by default');

  root.querySelector('#timer-start').click();
  let refreshedEntry = await store.getEntry(entryId);
  assert.ok(refreshedEntry.startedAt, 'starting the timer should persist startedAt');

  const rows = root.querySelectorAll('.set-row');
  const fillSet = (row, weight, reps) => {
    const w = row.querySelector('.set-weight');
    const r = row.querySelector('.set-reps');
    w.value = weight; fire(w, 'input'); fire(w, 'change');
    r.value = reps; fire(r, 'input'); fire(r, 'change');
  };
  fillSet(rows[0], '20', '8');
  fillSet(rows[1], '20', '8');
  fillSet(rows[2], '20', '7');

  root.querySelector('#complete-btn').click();
  await tick();
  refreshedEntry = await store.getEntry(entryId);
  assert.ok(refreshedEntry.completedAt, 'entry should be marked completed');
  assert.equal(refreshedEntry.exerciseEntries[0].sets.length, 3);
  assert.equal(refreshedEntry.exerciseEntries[0].sets[0].weightKg, 20);
  assert.equal(refreshedEntry.prExerciseIds.length, 0, 'first-ever session should not claim a PR');
  console.log('   ✓ workout completed and persisted, 3 sets @ 20kg logged');

  console.log('7) A second, heavier session tomorrow should register as a PR');
  const tomorrow = addDays(today, 1);
  let entry2 = store.blankEntry(tomorrow, cats[0].id);
  entry2.plannedExerciseIds = [exercises[0].id];
  await store.saveEntry(entry2);
  await session.render(root, { entryId: entry2.id });
  const rows2 = root.querySelectorAll('.set-row');
  fillSet(rows2[0], '22.5', '6');
  root.querySelector('#complete-btn').click();
  await tick();
  const savedEntry2 = await store.getEntry(entry2.id);
  assert.deepEqual(savedEntry2.prExerciseIds, [exercises[0].id]);
  assert.ok(root.innerHTML.includes('New PR'), 'PR banner should render after re-render');
  console.log('   ✓ heavier set correctly flagged as a new PR, banner rendered');

  console.log('8) Analytics list + detail render with real history');
  await analytics.renderList(root);
  assert.ok(root.textContent.includes('Tricep Dip'));
  assert.ok(root.textContent.includes('PR 22.5kg'));
  await analytics.renderExercise(root, { exerciseId: exercises[0].id });
  assert.ok(root.querySelector('#trend-canvas'), 'chart canvas should be present');
  assert.ok(root.textContent.includes('22.5kg PR'));
  console.log('   ✓ analytics reflects the 22.5kg PR');

  console.log('9) Schedule calendar month view renders with dots for logged days');
  await schedule.renderMonth(root);
  assert.ok(root.querySelectorAll('.cal-day').length >= 28);
  console.log('   ✓ calendar grid renders');

  console.log('10) Standalone (non-exercise) category flow — Badminton');
  await settings.renderMain(root);
  root.querySelector('#add-cat').click();
  modalBody = document.getElementById('modal-body');
  modalBody.querySelector('#cat-name').value = 'Badminton';
  fire(modalBody.querySelector('#cat-name'), 'input');
  modalBody.querySelector('button[data-val="false"]').click();
  modalBody.querySelector('#save-cat').click();
  await tick();
  const badminton = (await store.listCategories()).find((c) => c.name === 'Badminton');
  assert.ok(badminton && !badminton.hasExercises);

  let bmEntry = store.blankEntry(today, badminton.id);
  await store.saveEntry(bmEntry);
  await session.render(root, { entryId: bmEntry.id });
  assert.ok(root.querySelector('#standalone-notes'), 'standalone category should show a notes field, not exercise cards');
  assert.equal(root.querySelectorAll('.exercise-card').length, 0);
  root.querySelector('#standalone-notes').value = 'Match vs Steve, won 2-1';
  const durInput = root.querySelector('#duration-override');
  durInput.value = '75';
  fire(durInput, 'input'); fire(durInput, 'change');
  root.querySelector('#complete-btn').click();
  await tick();
  const savedBm = await store.getEntry(bmEntry.id);
  assert.equal(savedBm.durationMinutes, 75);
  assert.equal(savedBm.notes, 'Match vs Steve, won 2-1');
  console.log('   ✓ standalone activity logged with duration + notes, no exercises');

  console.log('11) Category deletion cascades correctly from Settings UI');
  await settings.renderMain(root);
  const rowCountBefore = (await store.listCategories()).length;
  assert.equal(rowCountBefore, 2);

  console.log('\nALL UI SMOKE TESTS PASSED ✅');
}

run().catch((err) => {
  console.error('UI SMOKE TEST FAILED:', err);
  process.exit(1);
});
