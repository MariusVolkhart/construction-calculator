// @ts-check
// The ribbon of past calculations above the current entry, oldest first: tap a line to insert its
// result; long-press (while the finger is down) or right-click opens the menu (copy, save to register,
// delete). The menu is a modal dialog, so its placement does not depend on the line.

import { ribbonEntries } from '../state/reducer.js';
import { query, hit, cloneTemplate, newId } from './dom.js';
import { createClickSwallow, watchLongPress } from './longpress.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').HistoryEntry} HistoryEntry */

/**
 * @param {AppStore} store
 * @param {HTMLOListElement} list the ribbon
 */
export function mountHistory(store, list) {
  const { dispatch, getState } = store;
  const menu = query('#entry-menu', HTMLDialogElement);

  /** @param {HistoryEntry} e */
  const row = (e) => {
    const li = cloneTemplate('history-row');
    li.dataset.id = e.id;
    query('.what', HTMLElement, li).textContent = e.expression;
    query('.res', HTMLElement, li).textContent = e.resultText;
    return li;
  };
  list.replaceChildren(...ribbonEntries(getState()).map(row));
  store.subscribe((s, prev) => {
    if (s.history !== prev.history || s.calc.committed !== prev.calc.committed) list.replaceChildren(...ribbonEntries(s).map(row));
  });

  /** @param {string | undefined} id */
  const openMenu = (id) => {
    if (!id || menu.open) return;
    menu.dataset.id = id;
    const li = [...list.children].find((c) => c instanceof HTMLElement && c.dataset.id === id);
    if (li instanceof HTMLElement) li.dataset.menuOpen = '';
    menu.showModal();
  };
  menu.addEventListener('close', () => {
    for (const li of list.querySelectorAll('[data-menu-open]')) {
      if (li instanceof HTMLElement) delete li.dataset.menuOpen;
    }
  });

  const swallow = createClickSwallow();
  let pressedId = '';
  watchLongPress(list, '[data-a="insert"]', () => {
    openMenu(pressedId);
    swallow.arm();
  });
  list.addEventListener('pointerdown', (e) => {
    pressedId = hit(e, 'li')?.dataset.id ?? '';
  });
  list.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openMenu(hit(e, 'li')?.dataset.id);
  });
  list.addEventListener('click', (e) => {
    const id = hit(e, 'li')?.dataset.id;
    if (hit(e, '[data-a="insert"]') && id) dispatch({ type: 'calc/insertHistory', id });
  });

  menu.addEventListener('click', (e) => {
    const action = hit(e, '[data-a]')?.dataset.a;
    const id = menu.dataset.id ?? '';
    const entry = getState().history.find((h) => h.id === id);
    menu.close();
    if (!entry) return;
    if (action === 'copy') navigator.clipboard.writeText(entry.resultText).catch(() => {});
    else if (action === 'save') {
      const value = /** @type {const} */ ({ kind: 'quantity', q: entry.result, format: entry.format });
      dispatch({ type: 'registers/add', id: newId(), label: '', value });
    } else if (action === 'del') dispatch({ type: 'history/delete', id });
  });
}
