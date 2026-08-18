// views/shared.js — small helpers reused across Dashboard / Schedule / Analytics
// so entry cards look and behave consistently everywhere.

import { colorHex, sessionVolume } from '../store.js';
import { formatDuration, escapeHtml } from '../utils/helpers.js';
import { icons } from '../icons.js';

export function entryStatus(entry) {
  if (entry.completedAt) return 'completed';
  if (entry.startedAt) return 'in-progress';
  return 'planned';
}

export function topSet(sets) {
  if (!sets || sets.length === 0) return null;
  let best = sets[0];
  for (const s of sets) {
    if (s.weightKg != null && best.weightKg != null && s.weightKg > best.weightKg) best = s;
    else if (s.weightKg == null && best.weightKg == null && s.reps > best.reps) best = s;
  }
  return best;
}

export function formatSets(sets) {
  if (!sets || sets.length === 0) return 'No sets logged';
  const top = topSet(sets);
  const topText = top.weightKg != null ? `${top.weightKg}kg × ${top.reps}` : `${top.reps} reps`;
  return `${sets.length} set${sets.length === 1 ? '' : 's'} · top ${topText}`;
}

export function categoryDot(category) {
  return `<span class="dot" style="background:${colorHex(category.color)}"></span>`;
}

// Renders one entry as a compact card. `exercisesById` is a Map. Returns
// {html, actionRoute, actionLabel} so the caller can wire up the click.
export function entryCard(entry, category, exercisesById) {
  const status = entryStatus(entry);
  const exNames = (entry.plannedExerciseIds || [])
    .map((id) => exercisesById.get(id))
    .filter(Boolean)
    .map((e) => e.name);

  let actionLabel = 'Plan';
  let actionRoute = `#/day/${entry.date}`;
  if (category.hasExercises || status !== 'planned') {
    if (status === 'planned') actionLabel = 'Start Workout';
    else if (status === 'in-progress') actionLabel = 'Continue';
    else actionLabel = 'View Log';
    actionRoute = `#/session/${entry.id}`;
  }

  const prCount = (entry.prExerciseIds || []).length;
  const statusBadge =
    status === 'completed'
      ? `<span class="badge badge-moss">${icons.check} Done</span>`
      : status === 'in-progress'
        ? `<span class="badge badge-muted">In progress</span>`
        : `<span class="badge badge-muted">Planned</span>`;

  const detailLine = category.hasExercises
    ? exNames.length
      ? escapeHtml(exNames.join(', '))
      : status === 'planned'
        ? 'No exercises picked yet'
        : `${entry.exerciseEntries.length} exercise${entry.exerciseEntries.length === 1 ? '' : 's'} logged`
    : entry.durationMinutes != null
      ? `${formatDuration(entry.durationMinutes)}${entry.notes ? ' · ' + escapeHtml(entry.notes) : ''}`
      : entry.notes
        ? escapeHtml(entry.notes)
        : 'Standalone session';

  const html = `
    <div class="card entry-card" data-entry-id="${entry.id}" data-action-route="${actionRoute}">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
        <div style="min-width:0;">
          <div style="display:flex; align-items:center; gap:7px;">
            ${categoryDot(category)}
            <span style="font-weight:600; font-size:15px;">${escapeHtml(category.name)}</span>
            ${prCount > 0 ? `<span class="pr-medal" title="${prCount} personal record${prCount > 1 ? 's' : ''}">${icons.trophy}</span>` : ''}
          </div>
          <div class="hint" style="margin-top:3px;">${detailLine}</div>
        </div>
        ${statusBadge}
      </div>
      <button type="button" class="btn btn-secondary btn-block" style="margin-top:12px;" data-goto="${actionRoute}">${actionLabel}</button>
    </div>
  `;
  return { html, actionRoute, actionLabel };
}

export function wireGotoButtons(container, navigate) {
  container.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.goto));
  });
}

export function exerciseVolumeForEntry(entry) {
  return entry.exerciseEntries.reduce((sum, ee) => sum + sessionVolume(ee), 0);
}
