// @ts-check
// Registers: named stored values. Store the current result as a new one or overwrite one in a tap,
// tap a row to insert it as an operand, rename in place, swipe a row to delete it, long-press a row and
// drag to reorder it (Move up and Move down stay as screen-reader buttons), clear all.

import { currentValue, valueText } from '../state/reducer.js';
import { query, hit, cloneTemplate, newId } from './dom.js';
import { createClickSwallow, watchLongPress } from './longpress.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').State} State */

/**
 * The order after a dragged row takes the slot of the row it is over; rows in between shift by one.
 * @param {readonly string[]} ids the current order
 * @param {string} draggedId
 * @param {string} overId
 * @returns {readonly string[]} `ids` itself when nothing moves (same row, or an unknown id)
 */
export function reorderOver(ids, draggedId, overId) {
  const from = ids.indexOf(draggedId);
  const to = ids.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = [...ids];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/**
 * @param {AppStore} store
 * @param {HTMLElement} section the registers section, wherever it currently sits (sheet or sidebar)
 * @param {() => void} onInsert runs after a tap inserted a register, so a narrow layout can close the sheet
 */
export function mountRegisters(store, section, onInsert) {
  const { dispatch, getState } = store;
  const list = query('#register-list', HTMLUListElement, section);
  const clearDialog = query('#clear-registers-dialog', HTMLDialogElement);

  /** @param {State} s */
  const render = (s) => {
    const hasResult = s.calc.q !== null;
    list.replaceChildren(
      ...s.registers.map((r, i) => {
        const li = cloneTemplate('register-row');
        li.dataset.id = r.id;
        query('.name', HTMLInputElement, li).value = r.label;
        query('.value', HTMLElement, li).textContent = valueText(r.value, s.settings);
        query('[data-a="over"]', HTMLButtonElement, li).disabled = !hasResult;
        query('[data-a="up"]', HTMLButtonElement, li).disabled = i === 0;
        query('[data-a="down"]', HTMLButtonElement, li).disabled = i === s.registers.length - 1;
        return li;
      }),
    );
    query('[data-a="add"]', HTMLButtonElement, section).disabled = !hasResult;
    query('[data-a="clear"]', HTMLButtonElement, section).disabled = s.registers.length === 0;
  };
  render(getState());
  store.subscribe((s, prev) => {
    const hadResult = prev.calc.q !== null;
    if (s.registers !== prev.registers || s.settings !== prev.settings || (s.calc.q !== null) !== hadResult) render(s);
  });

  section.addEventListener('click', (e) => {
    const btn = hit(e, '[data-a]');
    const a = btn?.dataset.a;
    const id = hit(e, 'li')?.dataset.id ?? '';
    const value = currentValue(getState());
    if (a === 'add' && value) dispatch({ type: 'registers/add', id: newId(), label: '', value });
    else if (a === 'over' && value) dispatch({ type: 'registers/overwrite', id, value });
    else if (a === 'insert') {
      dispatch({ type: 'calc/insertRegister', id });
      onInsert();
    } else if (a === 'clear') {
      clearDialog.returnValue = '';
      clearDialog.showModal();
    } else if (a === 'up' || a === 'down') dispatch({ type: 'registers/move', id, delta: a === 'up' ? -1 : 1 });
    else if (a === 'del') dispatch({ type: 'registers/delete', id });
  });
  clearDialog.addEventListener('close', () => {
    if (clearDialog.returnValue === 'clear') dispatch({ type: 'registers/clear' });
  });
  list.addEventListener('change', (e) => {
    const input = hit(e, '.name');
    const id = hit(e, 'li')?.dataset.id;
    if (input instanceof HTMLInputElement && id) dispatch({ type: 'registers/rename', id, label: input.value.trim() });
  });

  mountDrag(list, (id, index) => dispatch({ type: 'registers/moveTo', id, index }));
}

/**
 * Long-press a row's value, then drag: the row is marked data-dragging and takes the slot of the row under
 * the pointer one step at a time, by moving the node itself, which never leaves the DOM. Releasing commits
 * the row's final index. Scrolling is stopped with a non-passive touchmove listener, since a stationary
 * hold has not started a scroll yet; pointer events drive the mouse, touch events the finger (a moved node
 * can lose its pointer events, but a touch keeps its first target).
 * @param {HTMLUListElement} list
 * @param {(id: string, index: number) => void} commit
 */
function mountDrag(list, commit) {
  const swallow = createClickSwallow();
  /** @type {HTMLElement | null} */
  let pressed = null;
  /** @type {HTMLElement | null} */
  let dragging = null;

  const rows = () => [...list.children].filter((c) => c instanceof HTMLElement);
  const ids = () => rows().map((r) => r.dataset.id ?? '');

  /**
   * @param {number} x
   * @param {number} y
   */
  const dragTo = (x, y) => {
    if (!dragging) return;
    const over = document.elementFromPoint(x, y)?.closest('li');
    if (!(over instanceof HTMLElement) || over.parentElement !== list || over === dragging) return;
    const id = dragging.dataset.id ?? '';
    const order = reorderOver(ids(), id, over.dataset.id ?? '');
    const following = order[order.indexOf(id) + 1];
    list.insertBefore(dragging, rows().find((r) => r.dataset.id === following) ?? null);
  };

  const drop = () => {
    const row = dragging;
    if (!row) return;
    dragging = null;
    delete row.dataset.dragging;
    commit(row.dataset.id ?? '', ids().indexOf(row.dataset.id ?? ''));
  };

  list.addEventListener('pointerdown', (e) => {
    pressed = e.button === 0 ? hit(e, 'li') : null;
  });
  watchLongPress(list, '.value', () => {
    if (!pressed) return;
    dragging = pressed;
    dragging.dataset.dragging = '';
    swallow.arm();
  });
  document.addEventListener('pointermove', (e) => {
    if (e.buttons === 0 && e.pointerType !== 'touch') {
      drop();
      return;
    }
    dragTo(e.clientX, e.clientY);
  });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (!dragging) return;
      if (e.cancelable) e.preventDefault();
      const touch = e.touches[0];
      if (touch) dragTo(touch.clientX, touch.clientY);
    },
    { passive: false },
  );
  for (const type of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) document.addEventListener(type, drop);
}
