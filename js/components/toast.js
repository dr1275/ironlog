// components/toast.js
let hideTimer = null;

export function showToast(message, { icon = '' } = {}) {
  const root = document.getElementById('toast-root');
  root.innerHTML = `<div class="toast" role="status">${icon}<span>${message}</span></div>`;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    root.innerHTML = '';
  }, 2600);
}
