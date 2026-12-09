// @ts-check
// History (tape): tap inserts the result; long-press, right-click or the "..." button opens the
// popover menu (copy, save to register, delete); swiping a row (CSS scroll-snap) reveals Delete.

import { query, hit, cloneTemplate, newId } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').HistoryEntry} HistoryEntry */

const LONG_PRESS_MS = 500;

/**
 * @param {AppStore} store
 * @param {HTMLElement} panel
 */
export function mountHistory(store, panel) {
  const { dispatch, getState } = store;
  const list = query('#history-list', HTMLUListElement, panel);
  const menu = query('#entry-menu', HTMLElement, panel);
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
    if (!id) return;
    menu.dataset.id = id;
    menu.showPopover();
  };

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let pressTimer;
  let longPressed = false;
  const cancelPress = () => clearTimeout(pressTimer);
  list.addEventListener('pointerdown', (e) => {
    const li = hit(e, 'li');
    longPressed = false;
    if (!li || !hit(e, '.entry')) return;
    pressTimer = setTimeout(() => {
      longPressed = true;
    }, LONG_PRESS_MS);
  });
  list.addEventListener('pointerup', cancelPress);
  list.addEventListener('pointercancel', cancelPress);
  list.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openMenu(hit(e, 'li')?.dataset.id);
  });
  list.addEventListener('click', (e) => {
    const btn = hit(e, '[data-a]');
    const id = hit(e, 'li')?.dataset.id;
    if (!btn || !id) return;
    // The menu opens on the click that ends a long press: a popover opened before the pointer is
    // released would be light-dismissed by that same pointerup.
    if (longPressed) {
      longPressed = false;
      openMenu(id);
      return;
    }
    if (btn.dataset.a === 'insert') dispatch({ type: 'calc/insertHistory', id });
    else if (btn.dataset.a === 'more') openMenu(id);
    else if (btn.dataset.a === 'del') dispatch({ type: 'history/delete', id });
  });

  menu.addEventListener('click', (e) => {
    const action = hit(e, '[data-a]')?.dataset.a;
    const id = menu.dataset.id ?? '';
    const entry = getState().history.find((h) => h.id === id);
    menu.hidePopover();
    if (!entry) return;
    if (action === 'copy') navigator.clipboard.writeText(entry.resultText).catch(() => {});
    else if (action === 'save') {
      const value = /** @type {const} */ ({ kind: 'quantity', q: entry.result, format: entry.format });
      dispatch({ type: 'registers/add', id: newId(), label: '', value });
    } else if (action === 'del') dispatch({ type: 'history/delete', id });
  });

  query('[data-a="clear"]', HTMLElement, panel).addEventListener('click', () => {
    clearDialog.returnValue = '';
    clearDialog.showModal();
  });
  clearDialog.addEventListener('close', () => {
    if (clearDialog.returnValue === 'clear') dispatch({ type: 'history/clear' });
  });
}
