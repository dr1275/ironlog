// main.js — app bootstrap.
import { seedIfEmpty } from './store.js';
import { initTheme } from './theme.js';
import { route, startRouter } from './router.js';

import * as dashboard from './views/dashboard.js';
import * as schedule from './views/schedule.js';
import * as session from './views/session.js';
import * as analytics from './views/analytics.js';
import * as settings from './views/settings.js';

async function main() {
  await initTheme();
  await seedIfEmpty();

  route('#/', dashboard.render);
  route('#/schedule', schedule.renderMonth);
  route('#/day/:date', schedule.renderDay);
  route('#/session/:entryId', session.render);
  route('#/analytics', analytics.renderList);
  route('#/analytics/:exerciseId', analytics.renderExercise);
  route('#/settings', settings.renderMain);
  route('#/settings/category/:id', settings.renderCategory);

  startRouter();

  if ('serviceWorker' in navigator) {
    // Registered relative to the deployed path so it works from a GitHub
    // Pages project subpath (e.g. username.github.io/ironlog/) too.
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker registration failed:', err));
  }
}

main();
