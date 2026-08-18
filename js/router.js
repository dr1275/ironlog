// router.js
const routes = [];

export function route(pattern, handler) {
  // pattern like '#/day/:date' -> regex with named groups
  const paramNames = [];
  const regexStr = pattern
    .replace(/^#/, '')
    .split('/')
    .map((seg) => {
      if (seg.startsWith(':')) {
        paramNames.push(seg.slice(1));
        return '([^/]+)';
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  routes.push({ regex: new RegExp(`^${regexStr}$`), paramNames, handler });
}

let currentTitle = '';
export function setTitle(title) {
  currentTitle = title;
  document.getElementById('page-title').textContent = title;
}

export function setTopbarAction(html, onClick) {
  const el = document.getElementById('topbar-action');
  el.innerHTML = html || '';
  if (onClick && el.firstElementChild) el.firstElementChild.addEventListener('click', onClick);
}

function updateActiveTab(hash) {
  // First path segment decides which tab lights up, e.g. '#/day/2026-08-17' -> dashboard's
  // sibling tab 'schedule' should stay active since day detail lives under Schedule.
  const seg = hash.replace(/^#\//, '').split('/')[0] || '';
  const tabForSegment = { '': '#/', day: '#/schedule', session: '#/schedule', schedule: '#/schedule', analytics: '#/analytics', settings: '#/settings' };
  const active = tabForSegment[seg] || '#/';
  document.querySelectorAll('.tabbar button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === active);
  });
}

async function resolve() {
  const hash = location.hash || '#/';
  const path = hash.replace(/^#/, '');
  for (const r of routes) {
    const test = path.match(r.regex);
    if (test) {
      const params = {};
      r.paramNames.forEach((name, i) => (params[name] = decodeURIComponent(test[i + 1])));
      const root = document.getElementById('view-root');
      setTopbarAction('');
      try {
        await r.handler(root, params);
      } catch (err) {
        console.error('View render failed:', err);
        root.innerHTML = `<div class="empty-state"><p>Something went wrong loading this screen. Pull to refresh, or check the console for details.</p></div>`;
      }
      updateActiveTab(hash);
      window.scrollTo(0, 0);
      return;
    }
  }
  navigate('#/');
}

export function navigate(hash) {
  if (location.hash === hash) {
    resolve();
  } else {
    location.hash = hash;
  }
}

export function startRouter() {
  window.addEventListener('hashchange', resolve);
  document.getElementById('tabbar').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-route]');
    if (btn) navigate(btn.dataset.route);
  });
  resolve();
}
