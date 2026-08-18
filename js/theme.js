// theme.js
import { getSetting, setSetting } from './store.js';

const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function apply(mode) {
  const resolved = mode === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : mode;
  document.body.setAttribute('data-theme', resolved);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#14161A' : '#F0F1F3');
}

export async function initTheme() {
  const mode = await getSetting('theme', 'auto');
  apply(mode);
  if (mq) {
    mq.addEventListener('change', async () => {
      const current = await getSetting('theme', 'auto');
      if (current === 'auto') apply('auto');
    });
  }
  return mode;
}

export async function setTheme(mode) {
  await setSetting('theme', mode);
  apply(mode);
}
