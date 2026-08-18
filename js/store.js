// store.js — domain logic on top of db.js. This is the only module that
// knows the shape of a category / exercise / entry record.

import { db } from './db.js';
import { uid, todayKey, addDays, round1 } from './utils/helpers.js';

export const PALETTE = [
  { key: 'brass', hex: '#C08A3E' },
  { key: 'steel', hex: '#4A7FB5' },
  { key: 'moss', hex: '#4FA876' },
  { key: 'rust', hex: '#C0564A' },
  { key: 'plum', hex: '#8B6BB0' },
  { key: 'teal', hex: '#3E9CA0' },
  { key: 'amber', hex: '#D9A441' },
  { key: 'slate', hex: '#6B7686' },
  { key: 'coral', hex: '#D97757' },
  { key: 'sky', hex: '#5DA8C9' },
];

export function colorHex(key) {
  return (PALETTE.find((p) => p.key === key) || PALETTE[7]).hex;
}

// ---------- Categories ----------

export async function listCategories() {
  const all = await db.getAll('categories');
  return all.sort((a, b) => a.order - b.order);
}

export async function getCategory(id) {
  return db.get('categories', id);
}

export async function saveCategory(partial) {
  const existing = partial.id ? await db.get('categories', partial.id) : null;
  const all = await listCategories();
  const record = {
    id: partial.id || uid(),
    name: partial.name.trim(),
    color: partial.color || PALETTE[all.length % PALETTE.length].key,
    hasExercises: !!partial.hasExercises,
    notes: partial.notes || '',
    order: existing ? existing.order : all.length,
    createdAt: existing ? existing.createdAt : Date.now(),
  };
  await db.put('categories', record);
  return record;
}

export async function reorderCategory(id, direction) {
  const all = await listCategories();
  const idx = all.findIndex((c) => c.id === id);
  const swapWith = idx + direction;
  if (idx < 0 || swapWith < 0 || swapWith >= all.length) return;
  const a = all[idx];
  const b = all[swapWith];
  const tmp = a.order;
  a.order = b.order;
  b.order = tmp;
  await db.put('categories', a);
  await db.put('categories', b);
}

export async function deleteCategory(id) {
  const exercises = await listExercises(id);
  for (const ex of exercises) await db.delete('exercises', ex.id);
  const entries = await db.getAllByIndex('entries', 'categoryId', id);
  for (const e of entries) await db.delete('entries', e.id);
  await db.delete('categories', id);
}

// ---------- Exercises ----------

export async function listExercises(categoryId) {
  const all = await db.getAllByIndex('exercises', 'categoryId', categoryId);
  return all.sort((a, b) => a.order - b.order);
}

export async function getExercise(id) {
  return db.get('exercises', id);
}

export async function saveExercise(partial) {
  const existing = partial.id ? await db.get('exercises', partial.id) : null;
  const siblings = await listExercises(partial.categoryId);
  const record = {
    id: partial.id || uid(),
    categoryId: partial.categoryId,
    name: partial.name.trim(),
    trackWeight: partial.trackWeight !== false,
    notes: partial.notes || '',
    order: existing ? existing.order : siblings.length,
    createdAt: existing ? existing.createdAt : Date.now(),
  };
  await db.put('exercises', record);
  return record;
}

export async function reorderExercise(id, direction) {
  const ex = await getExercise(id);
  const siblings = await listExercises(ex.categoryId);
  const idx = siblings.findIndex((e) => e.id === id);
  const swapWith = idx + direction;
  if (idx < 0 || swapWith < 0 || swapWith >= siblings.length) return;
  const a = siblings[idx];
  const b = siblings[swapWith];
  const tmp = a.order;
  a.order = b.order;
  b.order = tmp;
  await db.put('exercises', a);
  await db.put('exercises', b);
}

export async function deleteExercise(id) {
  await db.delete('exercises', id);
  // Defensive cleanup: strip references from any entries so old logs
  // don't point at a ghost exercise.
  const all = await db.getAll('entries');
  for (const entry of all) {
    let changed = false;
    if (entry.plannedExerciseIds && entry.plannedExerciseIds.includes(id)) {
      entry.plannedExerciseIds = entry.plannedExerciseIds.filter((x) => x !== id);
      changed = true;
    }
    if (entry.exerciseEntries && entry.exerciseEntries.some((e) => e.exerciseId === id)) {
      entry.exerciseEntries = entry.exerciseEntries.filter((e) => e.exerciseId !== id);
      changed = true;
    }
    if (changed) await db.put('entries', entry);
  }
}

// ---------- Entries (scheduled + logged workouts) ----------

export async function listEntriesByDate(date) {
  const all = await db.getAllByIndex('entries', 'date', date);
  return all.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function listEntriesInRange(startKey, endKey) {
  const all = await db.getAll('entries');
  return all
    .filter((e) => e.date >= startKey && e.date <= endKey)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export async function listEntriesForExercise(exerciseId) {
  const all = await db.getAll('entries');
  return all
    .filter((e) => e.completedAt && e.exerciseEntries && e.exerciseEntries.some((x) => x.exerciseId === exerciseId))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export async function getEntry(id) {
  return db.get('entries', id);
}

export function blankEntry(date, categoryId) {
  return {
    id: uid(),
    date,
    categoryId,
    plannedExerciseIds: [],
    startedAt: null,
    completedAt: null,
    durationMinutes: null,
    durationOverridden: false,
    exerciseEntries: [],
    notes: '',
    prExerciseIds: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export async function saveEntry(entry) {
  entry.updatedAt = Date.now();
  await db.put('entries', entry);
  return entry;
}

export async function deleteEntry(id) {
  await db.delete('entries', id);
}

// ---------- Personal records & analytics ----------

// Every set across an exercise's completed history, oldest first.
async function allSetsForExercise(exerciseId, excludingEntryId) {
  const entries = await listEntriesForExercise(exerciseId);
  const out = [];
  for (const entry of entries) {
    if (entry.id === excludingEntryId) continue;
    const ee = entry.exerciseEntries.find((x) => x.exerciseId === exerciseId);
    if (!ee) continue;
    for (const s of ee.sets) {
      if (s.reps == null) continue;
      out.push({ date: entry.date, entryId: entry.id, weightKg: s.weightKg, reps: s.reps });
    }
  }
  return out;
}

export async function getExerciseStats(exerciseId, excludingEntryId) {
  const sets = await allSetsForExercise(exerciseId, excludingEntryId);
  let maxWeight = null;
  let maxWeightSet = null;
  let maxReps = null;
  for (const s of sets) {
    if (s.weightKg != null && (maxWeight == null || s.weightKg > maxWeight)) {
      maxWeight = s.weightKg;
      maxWeightSet = s;
    }
    if (s.weightKg == null && (maxReps == null || s.reps > maxReps)) {
      maxReps = s.reps;
    }
  }
  return { sets, maxWeight, maxWeightSet, maxReps, hasHistory: sets.length > 0 };
}

export function sessionVolume(exerciseEntry) {
  return round1(
    exerciseEntry.sets.reduce((sum, s) => {
      if (s.reps == null) return sum;
      const w = s.weightKg != null ? s.weightKg : 0;
      return sum + w * s.reps;
    }, 0)
  );
}

// Compares a just-completed entry's sets against prior history and returns
// the list of exerciseIds that hit a new all-time best. Call BEFORE saving
// the entry, or pass entry.id as excludingEntryId when re-completing an
// already-saved entry.
export async function detectPRs(entry) {
  const prIds = [];
  for (const ee of entry.exerciseEntries) {
    const stats = await getExerciseStats(ee.exerciseId, entry.id);
    if (!stats.hasHistory) continue; // first time on this exercise — nothing to beat yet
    for (const s of ee.sets) {
      if (s.reps == null) continue;
      if (s.weightKg != null && stats.maxWeight != null && s.weightKg > stats.maxWeight) {
        prIds.push(ee.exerciseId);
        break;
      }
      if (s.weightKg == null && stats.maxReps != null && s.reps > stats.maxReps) {
        prIds.push(ee.exerciseId);
        break;
      }
    }
  }
  return prIds;
}

export async function volumeSince(exerciseId, sinceDateKey) {
  const entries = await listEntriesForExercise(exerciseId);
  let total = 0;
  for (const entry of entries) {
    if (entry.date < sinceDateKey) continue;
    const ee = entry.exerciseEntries.find((x) => x.exerciseId === exerciseId);
    if (ee) total += sessionVolume(ee);
  }
  return round1(total);
}

export async function fullExerciseHistory(exerciseId) {
  const entries = await listEntriesForExercise(exerciseId);
  return entries.map((entry) => {
    const ee = entry.exerciseEntries.find((x) => x.exerciseId === exerciseId);
    return {
      date: entry.date,
      entryId: entry.id,
      sets: ee.sets,
      notes: ee.notes,
      volume: sessionVolume(ee),
      isPR: (entry.prExerciseIds || []).includes(exerciseId),
    };
  });
}

// ---------- Settings ----------

export async function getSetting(key, fallback) {
  const rec = await db.get('settings', key);
  return rec ? rec.value : fallback;
}

export async function setSetting(key, value) {
  await db.put('settings', { key, value });
}

// ---------- Seed data (first run only) ----------

export async function seedIfEmpty() {
  const existing = await listCategories();
  if (existing.length > 0) return;

  const defs = [
    { name: 'Chest', color: 'rust', hasExercises: true, exercises: ['Bench Press', 'Incline DB Press', 'Chest Fly'] },
    { name: 'Back', color: 'steel', hasExercises: true, exercises: ['Pull-Up', 'Barbell Row', 'EZ Bar Curl'] },
    { name: 'Shoulders', color: 'amber', hasExercises: true, exercises: ['Overhead Press', 'Lateral Raise'] },
    { name: 'Triceps', color: 'plum', hasExercises: true, exercises: ['Tricep Dip', 'Skull Crusher', 'Tricep Pushdown'] },
    { name: 'Legs', color: 'moss', hasExercises: true, exercises: ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'] },
    { name: 'Badminton', color: 'sky', hasExercises: false },
    { name: 'Stretching', color: 'teal', hasExercises: false },
    { name: 'Outdoor Run', color: 'coral', hasExercises: false },
  ];

  for (const def of defs) {
    const cat = await saveCategory({ name: def.name, color: def.color, hasExercises: def.hasExercises });
    for (const exName of def.exercises || []) {
      await saveExercise({ categoryId: cat.id, name: exName, trackWeight: true });
    }
  }
}
