// @ts-check
// History (tape): tap inserts the result; long-press, right-click or the "..." button opens the
// menu (copy, save to register, delete); swiping a row (CSS scroll-snap) reveals Delete.

import { query, hit, cloneTemplate, newId } from './dom.js';
import { createClickSwallow, watchLongPress } from './longpress.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').HistoryEntry} HistoryEntry */

/**
 * @param {AppStore} store
 * @param {HTMLElement} section the history section, wherever it currently sits (tape or sidebar)
 * @param {() => void} onInsert runs after a tap inserted an entry's result, so a narrow layout can collapse the tape
 */
export function mountHistory(store, section, onInsert) {
  const { dispatch, getState } = store;
  const list = query('#history-list', HTMLUListElement, section);
  const menu = query('#entry-menu', HTMLDialogElement);
  const clearDialog = query('#clear-dialog', HTMLDialogElement);
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' });

  /** @param {HistoryEntry} e */
  const row = (e) => {
    const li = cloneTemplate('history-row');
    li.dataset.id = e.id;
    query('.what', HTMLElement, li).textContent = e.expression;
    query('.res', HTMLElement, li).textContent = e.resultText;
    const time = query('time', HTMLTimeElement, li);
    time.dateTime = new Date(e.timestamp).toISOString();
    time.textContent = when.format(e.timestamp);
    return li;
  };
  list.replaceChildren(...getState().history.map(row));
  store.subscribe((s, prev) => {
    if (s.history !== prev.history) list.replaceChildren(...s.history.map(row));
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
  watchLongPress(list, '.entry', () => {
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
    const btn = hit(e, '[data-a]');
    const id = hit(e, 'li')?.dataset.id;
    if (!btn || !id) return;
    if (btn.dataset.a === 'insert') {
      dispatch({ type: 'calc/insertHistory', id });
      onInsert();
    } else if (btn.dataset.a === 'more') openMenu(id);
    else if (btn.dataset.a === 'del') dispatch({ type: 'history/delete', id });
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

  query('[data-a="clear"]', HTMLElement, section).addEventListener('click', () => {
    clearDialog.returnValue = '';
    clearDialog.showModal();
  });
  clearDialog.addEventListener('close', () => {
    if (clearDialog.returnValue === 'clear') dispatch({ type: 'history/clear' });
  });
}
