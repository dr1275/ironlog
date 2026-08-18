// components/timer.js
import { formatClock } from '../utils/helpers.js';

// A tiny stateful timer bound to a container element. It renders itself and
// re-renders every second while running. `entry.startedAt` (epoch ms) is the
// source of truth so the elapsed time survives a page refresh mid-workout.

export function mountTimer(container, entry, { onChange } = {}) {
  let tickHandle = null;

  function elapsedSeconds() {
    if (!entry.startedAt) return 0;
    const end = entry.completedAt || Date.now();
    return Math.max(0, Math.floor((end - entry.startedAt) / 1000));
  }

  function render() {
    const running = entry.startedAt && !entry.completedAt;
    container.innerHTML = `
      <div class="timer-display">${formatClock(elapsedSeconds())}</div>
      <div style="display:flex; gap:10px; margin-top:14px;">
        ${
          !entry.startedAt
            ? `<button type="button" class="btn btn-primary btn-block" id="timer-start">Start Workout</button>`
            : running
              ? `<button type="button" class="btn btn-secondary btn-block" id="timer-pause-note">Timer running — log your sets below</button>`
              : `<span class="hint" style="text-align:center; display:block; width:100%;">Stopped at ${formatClock(elapsedSeconds())}</span>`
        }
      </div>
    `;
    const startBtn = container.querySelector('#timer-start');
    if (startBtn) {
      startBtn.addEventListener('click', () => {
        entry.startedAt = Date.now();
        onChange && onChange(entry);
        startTicking();
        render();
      });
    }
  }

  function startTicking() {
    stopTicking();
    tickHandle = setInterval(() => {
      if (entry.completedAt) {
        stopTicking();
        return;
      }
      const el = container.querySelector('.timer-display');
      if (el) el.textContent = formatClock(elapsedSeconds());
    }, 1000);
  }

  function stopTicking() {
    if (tickHandle) clearInterval(tickHandle);
    tickHandle = null;
  }

  render();
  if (entry.startedAt && !entry.completedAt) startTicking();

  return {
    stop: stopTicking,
    elapsedMinutes: () => Math.round((elapsedSeconds() / 60) * 10) / 10,
    destroy: stopTicking,
  };
}
