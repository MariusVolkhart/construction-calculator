// @ts-check
// Registers: named stored values. Store the current result as a new one or overwrite one in a tap,
// tap a row to insert it as an operand, rename in place, reorder with up/down, delete, clear all.

import { currentValue, valueText } from '../state/reducer.js';
import { query, hit, cloneTemplate, newId } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').State} State */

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
}
