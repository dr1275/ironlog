// views/settings.js
import * as store from '../store.js';
import { colorHex, PALETTE } from '../store.js';
import { escapeHtml } from '../utils/helpers.js';
import { setTitle, setTopbarAction, navigate } from '../router.js';
import { openSheet } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { setTheme } from '../theme.js';
import { icons } from '../icons.js';

const MAX_CATEGORIES = 15;
const MAX_EXERCISES = 10;

export async function renderMain(container) {
  setTitle('Settings');
  setTopbarAction('');
  const categories = await store.listCategories();
  const theme = await store.getSetting('theme', 'auto');

  container.innerHTML = `
    <div class="section">
      <div class="section-head">
        <h2>Categories (${categories.length}/${MAX_CATEGORIES})</h2>
        <button type="button" class="link-btn" id="add-cat" ${categories.length >= MAX_CATEGORIES ? 'disabled' : ''}>+ Add</button>
      </div>
      <div class="card" style="padding:0 16px;" id="cat-list"></div>
      ${categories.length >= MAX_CATEGORIES ? '<p class="hint">You\'re at the 15-category limit.</p>' : ''}
    </div>

    <div class="section">
      <div class="section-head"><h2>Appearance</h2></div>
      <div class="card">
        <div class="segmented" id="theme-seg">
          <button type="button" data-theme="light" class="${theme === 'light' ? 'active' : ''}">Light</button>
          <button type="button" data-theme="dark" class="${theme === 'dark' ? 'active' : ''}">Dark</button>
          <button type="button" data-theme="auto" class="${theme === 'auto' ? 'active' : ''}">Auto</button>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="section-head"><h2>Data</h2></div>
      <div class="card">
        <p class="hint" style="margin-bottom:12px;">Everything is stored only on this device, in this browser. Nothing is sent anywhere.</p>
        <button type="button" class="btn btn-danger btn-block" id="clear-data">Clear all data</button>
      </div>
    </div>

    <div class="section" style="margin-bottom:20px;">
      <p class="hint" style="text-align:center;">IronLog · v1.0 · private &amp; offline</p>
    </div>
  `;

  renderCategoryList(container, categories);

  container.querySelector('#add-cat').addEventListener('click', () => openCategoryModal(container, null));
  container.querySelectorAll('#theme-seg button').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await setTheme(btn.dataset.theme);
      container.querySelectorAll('#theme-seg button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
  container.querySelector('#clear-data').addEventListener('click', async () => {
    if (!confirm('This deletes every category, exercise, and logged workout on this device. This cannot be undone. Continue?')) return;
    const { db } = await import('../db.js');
    await db.clearAll();
    showToast('All data cleared');
    navigate('#/');
  });
}

function renderCategoryList(container, categories) {
  const listEl = container.querySelector('#cat-list');
  if (categories.length === 0) {
    listEl.innerHTML = `<div class="empty-state" style="padding:20px 0;"><p>No categories yet — add your first muscle group or activity.</p></div>`;
    return;
  }
  listEl.innerHTML = categories
    .map(
      (c, i) => `
    <div class="category-row" data-id="${c.id}">
      <span class="swatch-sm" style="background:${colorHex(c.color)}"></span>
      <span class="meta">
        <span class="name">${escapeHtml(c.name)}</span>
        <span class="sub">${c.hasExercises ? 'Exercise-based' : 'Standalone activity'}</span>
      </span>
      <span class="actions">
        <button type="button" class="icon-btn" data-up ${i === 0 ? 'disabled' : ''} aria-label="Move up">${icons.arrowUp}</button>
        <button type="button" class="icon-btn" data-down ${i === categories.length - 1 ? 'disabled' : ''} aria-label="Move down">${icons.arrowDown}</button>
        <button type="button" class="icon-btn" data-open aria-label="Open">${icons.chevronRight}</button>
      </span>
    </div>`
    )
    .join('');

  listEl.querySelectorAll('[data-up]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      await store.reorderCategory(btn.closest('.category-row').dataset.id, -1);
      renderMain(container);
    })
  );
  listEl.querySelectorAll('[data-down]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      await store.reorderCategory(btn.closest('.category-row').dataset.id, 1);
      renderMain(container);
    })
  );
  listEl.querySelectorAll('[data-open]').forEach((btn) =>
    btn.addEventListener('click', () => navigate(`#/settings/category/${btn.closest('.category-row').dataset.id}`))
  );
}

function openCategoryModal(container, existing, onSaved) {
  const done = onSaved || (() => renderMain(container));
  const bodyHtml = `
    <div class="field">
      <label>Name</label>
      <input type="text" id="cat-name" maxlength="30" placeholder="e.g. Triceps" value="${existing ? escapeHtml(existing.name) : ''}">
    </div>
    <div class="field">
      <label>Type</label>
      <div class="segmented" id="cat-type">
        <button type="button" data-val="true" class="${!existing || existing.hasExercises ? 'active' : ''}">Weight &amp; reps</button>
        <button type="button" data-val="false" class="${existing && !existing.hasExercises ? 'active' : ''}">Standalone</button>
      </div>
      <p class="hint">Standalone activities (badminton, a run, stretching) log duration and notes instead of individual exercises.</p>
    </div>
    <div class="field">
      <label>Color</label>
      <div class="swatches" id="cat-color">
        ${PALETTE.map((p) => `<button type="button" class="swatch ${(existing ? existing.color : PALETTE[0].key) === p.key ? 'active' : ''}" data-key="${p.key}" style="background:${p.hex}"></button>`).join('')}
      </div>
    </div>
    <div class="field">
      <label>Notes</label>
      <textarea id="cat-notes" rows="2" placeholder="Optional">${existing ? escapeHtml(existing.notes || '') : ''}</textarea>
    </div>
    <button type="button" class="btn btn-primary btn-block" id="save-cat">${existing ? 'Save changes' : 'Add category'}</button>
    ${existing ? `<button type="button" class="btn btn-danger btn-block" style="margin-top:8px;" id="delete-cat">Delete category</button>` : ''}
  `;

  openSheet(existing ? 'Edit category' : 'New category', bodyHtml, {
    onMount: (body, close) => {
      let hasExercises = existing ? existing.hasExercises : true;
      let color = existing ? existing.color : PALETTE[0].key;

      body.querySelectorAll('#cat-type button').forEach((btn) =>
        btn.addEventListener('click', () => {
          hasExercises = btn.dataset.val === 'true';
          body.querySelectorAll('#cat-type button').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
        })
      );
      body.querySelectorAll('.swatch').forEach((btn) =>
        btn.addEventListener('click', () => {
          color = btn.dataset.key;
          body.querySelectorAll('.swatch').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
        })
      );

      body.querySelector('#save-cat').addEventListener('click', async () => {
        const name = body.querySelector('#cat-name').value.trim();
        if (!name) {
          showToast('Give the category a name');
          return;
        }
        await store.saveCategory({
          id: existing ? existing.id : undefined,
          name,
          color,
          hasExercises,
          notes: body.querySelector('#cat-notes').value.trim(),
        });
        close();
        showToast('Saved');
        done();
      });

      const delBtn = body.querySelector('#delete-cat');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          if (!confirm(`Delete "${existing.name}"? This also deletes its exercises and every logged workout in this category. This cannot be undone.`)) return;
          await store.deleteCategory(existing.id);
          close();
          showToast('Category deleted');
          navigate('#/settings');
        });
      }
    },
  });
}

export async function renderCategory(container, { id }) {
  const category = await store.getCategory(id);
  if (!category) {
    container.innerHTML = `<div class="empty-state"><p>This category no longer exists.</p></div>`;
    return;
  }
  setTitle(category.name);
  setTopbarAction(icons.pencil, () => openCategoryModal(container, category, () => renderCategory(container, { id })));

  if (!category.hasExercises) {
    container.innerHTML = `
      <div class="card">
        <p class="hint">${escapeHtml(category.name)} is a standalone activity — sessions log duration and notes rather than individual exercises.</p>
        ${category.notes ? `<p class="notes-preview" style="margin-top:10px;">${escapeHtml(category.notes)}</p>` : ''}
      </div>
      <button type="button" class="btn btn-secondary btn-block" style="margin-top:16px;" id="edit-cat-2">Edit category</button>
    `;
    container.querySelector('#edit-cat-2').addEventListener('click', () => openCategoryModal(container, category, () => renderCategory(container, { id })));
    return;
  }

  const exercises = await store.listExercises(id);
  container.innerHTML = `
    <div class="section">
      <div class="section-head">
        <h2>Exercises (${exercises.length}/${MAX_EXERCISES})</h2>
        <button type="button" class="link-btn" id="add-ex" ${exercises.length >= MAX_EXERCISES ? 'disabled' : ''}>+ Add</button>
      </div>
      <div class="card" style="padding:0 16px;" id="ex-list"></div>
      ${exercises.length >= MAX_EXERCISES ? '<p class="hint">You\'re at the 10-exercise limit for this category.</p>' : ''}
    </div>
  `;

  function renderExerciseList(list) {
    const el = container.querySelector('#ex-list');
    if (list.length === 0) {
      el.innerHTML = `<div class="empty-state" style="padding:20px 0;"><p>No exercises yet.</p></div>`;
      return;
    }
    el.innerHTML = list
      .map(
        (e, i) => `
      <div class="category-row" data-id="${e.id}">
        <span class="meta">
          <span class="name">${escapeHtml(e.name)}</span>
          <span class="sub">${e.trackWeight ? 'Tracks weight' : 'Bodyweight / reps only'}</span>
        </span>
        <span class="actions">
          <button type="button" class="icon-btn" data-up ${i === 0 ? 'disabled' : ''} aria-label="Move up">${icons.arrowUp}</button>
          <button type="button" class="icon-btn" data-down ${i === list.length - 1 ? 'disabled' : ''} aria-label="Move down">${icons.arrowDown}</button>
          <button type="button" class="icon-btn" data-edit aria-label="Edit">${icons.pencil}</button>
        </span>
      </div>`
      )
      .join('');

    el.querySelectorAll('[data-up]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        await store.reorderExercise(btn.closest('.category-row').dataset.id, -1);
        renderCategory(container, { id });
      })
    );
    el.querySelectorAll('[data-down]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        await store.reorderExercise(btn.closest('.category-row').dataset.id, 1);
        renderCategory(container, { id });
      })
    );
    el.querySelectorAll('[data-edit]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const ex = await store.getExercise(btn.closest('.category-row').dataset.id);
        openExerciseModal(container, id, ex, () => renderCategory(container, { id }));
      })
    );
  }

  renderExerciseList(exercises);
  container.querySelector('#add-ex').addEventListener('click', () => openExerciseModal(container, id, null, () => renderCategory(container, { id })));
}

function openExerciseModal(container, categoryId, existing, onSaved) {
  const bodyHtml = `
    <div class="field">
      <label>Name</label>
      <input type="text" id="ex-name" maxlength="40" placeholder="e.g. Tricep Dip" value="${existing ? escapeHtml(existing.name) : ''}">
    </div>
    <div class="toggle-row">
      <div>
        <div class="toggle-label">Track weight</div>
        <div class="toggle-sub">Off for bodyweight moves like pull-ups</div>
      </div>
      <label class="switch"><input type="checkbox" id="ex-trackweight" ${!existing || existing.trackWeight ? 'checked' : ''}><span class="track"></span></label>
    </div>
    <div class="field">
      <label>Notes</label>
      <textarea id="ex-notes" rows="2" placeholder="Optional, e.g. target rep range">${existing ? escapeHtml(existing.notes || '') : ''}</textarea>
    </div>
    <button type="button" class="btn btn-primary btn-block" id="save-ex">${existing ? 'Save changes' : 'Add exercise'}</button>
    ${existing ? `<button type="button" class="btn btn-danger btn-block" style="margin-top:8px;" id="delete-ex">Delete exercise</button>` : ''}
  `;

  openSheet(existing ? 'Edit exercise' : 'New exercise', bodyHtml, {
    onMount: (body, close) => {
      body.querySelector('#save-ex').addEventListener('click', async () => {
        const name = body.querySelector('#ex-name').value.trim();
        if (!name) {
          showToast('Give the exercise a name');
          return;
        }
        await store.saveExercise({
          id: existing ? existing.id : undefined,
          categoryId,
          name,
          trackWeight: body.querySelector('#ex-trackweight').checked,
          notes: body.querySelector('#ex-notes').value.trim(),
        });
        close();
        showToast('Saved');
        onSaved && onSaved();
      });
      const delBtn = body.querySelector('#delete-ex');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          if (!confirm(`Delete "${existing.name}"? It will be removed from any planned or logged workouts.`)) return;
          await store.deleteExercise(existing.id);
          close();
          showToast('Exercise deleted');
          onSaved && onSaved();
        });
      }
    },
  });
}
