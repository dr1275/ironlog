import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';

// crypto.randomUUID exists in Node 22, but window doesn't — patch it.
globalThis.window = globalThis;

const store = await import('../js/store.js');
const { toDateKey, addDays, todayKey } = await import('../js/utils/helpers.js');

async function run() {
  console.log('seeding...');
  await store.seedIfEmpty();
  const cats = await store.listCategories();
  assert.equal(cats.length, 8, 'expected 8 seeded categories');
  console.log('  categories:', cats.map((c) => c.name).join(', '));

  const triceps = cats.find((c) => c.name === 'Triceps');
  assert.ok(triceps, 'Triceps category should exist');
  const exercises = await store.listExercises(triceps.id);
  assert.equal(exercises.length, 3);
  const dip = exercises.find((e) => e.name === 'Tricep Dip');
  assert.ok(dip);
  console.log('  exercises in Triceps:', exercises.map((e) => e.name).join(', '));

  // --- Log session 1: 3 sets of Tricep Dip @ 20kg x 8 ---
  const day1 = addDays(todayKey(), -14);
  let entry1 = store.blankEntry(day1, triceps.id);
  entry1.plannedExerciseIds = [dip.id];
  entry1.exerciseEntries = [{ exerciseId: dip.id, sets: [
    { weightKg: 20, reps: 8 },
    { weightKg: 20, reps: 8 },
    { weightKg: 20, reps: 7 },
  ], notes: '' }];
  entry1.startedAt = Date.now() - 3600000;
  entry1.completedAt = Date.now();
  entry1.durationMinutes = 45;
  entry1.prExerciseIds = await store.detectPRs(entry1);
  await store.saveEntry(entry1);
  console.log('  session 1 PRs (should be empty, first time):', entry1.prExerciseIds);
  assert.deepEqual(entry1.prExerciseIds, [], 'first-ever session should not be flagged as a PR');

  // --- Log session 2: heavier top set -> should trigger a PR ---
  const day2 = addDays(todayKey(), -7);
  let entry2 = store.blankEntry(day2, triceps.id);
  entry2.plannedExerciseIds = [dip.id];
  entry2.exerciseEntries = [{ exerciseId: dip.id, sets: [
    { weightKg: 22.5, reps: 6 },
    { weightKg: 20, reps: 8 },
  ], notes: 'felt strong' }];
  entry2.startedAt = Date.now() - 3000000;
  entry2.completedAt = Date.now();
  entry2.durationMinutes = 40;
  entry2.prExerciseIds = await store.detectPRs(entry2);
  await store.saveEntry(entry2);
  console.log('  session 2 PRs (should include Tricep Dip):', entry2.prExerciseIds);
  assert.deepEqual(entry2.prExerciseIds, [dip.id], 'heavier top set should be a new PR');

  // --- Log session 3 today: lighter, should NOT be a PR ---
  const day3 = todayKey();
  let entry3 = store.blankEntry(day3, triceps.id);
  entry3.exerciseEntries = [{ exerciseId: dip.id, sets: [{ weightKg: 21, reps: 6 }], notes: '' }];
  entry3.completedAt = Date.now();
  entry3.durationMinutes = 30;
  entry3.prExerciseIds = await store.detectPRs(entry3);
  await store.saveEntry(entry3);
  console.log('  session 3 PRs (should be empty, lighter than 22.5):', entry3.prExerciseIds);
  assert.deepEqual(entry3.prExerciseIds, []);

  // --- Stats & volume ---
  const stats = await store.getExerciseStats(dip.id);
  console.log('  all-time max weight:', stats.maxWeight, 'expected 22.5');
  assert.equal(stats.maxWeight, 22.5);

  const vol7 = await store.volumeSince(dip.id, addDays(todayKey(), -7));
  console.log('  volume last 7 days (sessions 2+3):', vol7);
  // session2 volume = 22.5*6 + 20*8 = 135+160=295 ; session3 = 21*6=126 ; total 421
  assert.equal(vol7, 421);

  const history = await store.fullExerciseHistory(dip.id);
  assert.equal(history.length, 3);
  assert.equal(history[1].isPR, true);
  assert.equal(history[0].isPR, false);
  console.log('  history isPR flags:', history.map((h) => h.isPR));

  // --- Bodyweight exercise (no weight) PR-by-reps ---
  const back = cats.find((c) => c.name === 'Back');
  const pullup = (await store.listExercises(back.id)).find((e) => e.name === 'Pull-Up');
  await store.saveExercise({ id: pullup.id, categoryId: back.id, name: pullup.name, trackWeight: false });
  let pu1 = store.blankEntry(addDays(todayKey(), -3), back.id);
  pu1.exerciseEntries = [{ exerciseId: pullup.id, sets: [{ weightKg: null, reps: 10 }], notes: '' }];
  pu1.completedAt = Date.now();
  pu1.prExerciseIds = await store.detectPRs(pu1);
  await store.saveEntry(pu1);
  assert.deepEqual(pu1.prExerciseIds, []);

  let pu2 = store.blankEntry(todayKey(), back.id);
  pu2.exerciseEntries = [{ exerciseId: pullup.id, sets: [{ weightKg: null, reps: 12 }], notes: '' }];
  pu2.completedAt = Date.now();
  pu2.prExerciseIds = await store.detectPRs(pu2);
  await store.saveEntry(pu2);
  console.log('  bodyweight PR on higher reps:', pu2.prExerciseIds);
  assert.deepEqual(pu2.prExerciseIds, [pullup.id]);

  // --- Standalone category (no exercises) ---
  const badminton = cats.find((c) => c.name === 'Badminton');
  let bm = store.blankEntry(todayKey(), badminton.id);
  bm.notes = 'Match vs Steve, won 2-1';
  bm.durationMinutes = 75;
  bm.completedAt = Date.now();
  await store.saveEntry(bm);
  const bmEntries = await store.listEntriesByDate(todayKey());
  assert.ok(bmEntries.some((e) => e.id === bm.id));
  console.log('  standalone entry saved OK, entries today:', bmEntries.length);

  // --- Exercise deletion cleans references ---
  await store.deleteExercise(pullup.id);
  const refetched = await store.getEntry(pu2.id);
  assert.equal(refetched.exerciseEntries.length, 0, 'deleted exercise should be stripped from past entries');
  console.log('  exercise delete cleanup OK');

  // --- Category delete cascades ---
  await store.deleteCategory(badminton.id);
  const catsAfter = await store.listCategories();
  assert.ok(!catsAfter.some((c) => c.id === badminton.id));
  const badmintonEntries = await store.listEntriesInRange('2000-01-01', '2100-01-01');
  assert.ok(!badmintonEntries.some((e) => e.categoryId === badminton.id));
  console.log('  category delete cascade OK');

  console.log('\nALL TESTS PASSED');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
