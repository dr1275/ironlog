// components/chart.js — loads Chart.js from CDN on first use only, so the
// dashboard/schedule tabs never pay for it.

let chartLibPromise = null;

function loadChartLib() {
  if (window.Chart) return Promise.resolve(window.Chart);
  if (chartLibPromise) return chartLibPromise;
  chartLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.4/chart.umd.min.js';
    s.onload = () => resolve(window.Chart);
    s.onerror = () => reject(new Error('Could not load chart library — check your connection.'));
    document.head.appendChild(s);
  });
  return chartLibPromise;
}

const instances = new WeakMap();

export async function drawTrendChart(canvas, { labels, values, color, valueSuffix = '' }) {
  const Chart = await loadChartLib().catch(() => null);
  if (!Chart) {
    canvas.replaceWith(Object.assign(document.createElement('div'), { className: 'hint', textContent: 'Chart unavailable offline on first load.' }));
    return;
  }
  const existing = instances.get(canvas);
  if (existing) existing.destroy();

  const styles = getComputedStyle(document.body);
  const ink = styles.getPropertyValue('--ink-muted').trim() || '#888';
  const grid = styles.getPropertyValue('--border').trim() || '#333';

  const chart = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          data: values,
          borderColor: color,
          backgroundColor: color + '26',
          borderWidth: 2,
          pointRadius: 3,
          pointBackgroundColor: color,
          fill: true,
          tension: 0.3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => ctx.parsed.y + valueSuffix } } },
      scales: {
        x: { ticks: { color: ink, font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { color: ink, font: { size: 10 } }, grid: { color: grid } },
      },
    },
  });
  instances.set(canvas, chart);
}
