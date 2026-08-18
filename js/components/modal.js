// components/modal.js
import { icons } from '../icons.js';

export function openSheet(title, bodyHtml, { onMount, onClose } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="${title}">
        <div class="modal-grip"></div>
        <div class="modal-head">
          <h2>${title}</h2>
          <button type="button" id="modal-close" aria-label="Close">${icons.close}</button>
        </div>
        <div id="modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;

  function close() {
    root.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    if (onClose) onClose();
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
  }

  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') close();
  });
  document.getElementById('modal-close').addEventListener('click', close);
  document.addEventListener('keydown', onKey);

  if (onMount) onMount(document.getElementById('modal-body'), close);
  return close;
}

export function closeSheet() {
  document.getElementById('modal-root').innerHTML = '';
}
