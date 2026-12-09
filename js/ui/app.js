// @ts-check
// Entry point: load storage, create the store, mount the views, place the registers list for the
// current layout, wire the tab bar, sheet and dialogs.

import { createStore } from '../state/store.js';
import { reduce, initialState } from '../state/reducer.js';
import { getStorage, loadState, createPersister } from '../state/storage.js';
import { query } from './dom.js';
import { mountKeypad } from './keypad.js';
import { mountKeyboard } from './keyboard.js';
import { mountDisplay } from './display.js';
import { mountHistory } from './history.js';
import { mountRegisters } from './registers.js';
import { mountRecall } from './recall.js';
import { mountNameRegister } from './name-register.js';
import { mountConvert } from './convert.js';
import { mountTriangle } from './triangle-view.js';
import { mountSettings } from './settings.js';

/** Same breakpoint as the container query in css/layout.css (694px). */
const WIDE = '(min-width: 694px)';

const storage = getStorage();
const store = createStore(reduce, initialState(loadState(storage)));
store.subscribe(createPersister(storage, store.getState()));

const wide = matchMedia(WIDE);
const panel = query('#panel', HTMLElement);
const sheet = query('#sheet', HTMLDialogElement);
const registersSection = query('.registers', HTMLElement);
const calculatorTab = query('input[name="view"][value="calc"]', HTMLInputElement);

/** Selects the Calculator tab (after "Use in calculator" or the triangle's send). */
const showCalculator = () => {
  calculatorTab.checked = true;
};

/**
 * Narrow: the registers go into the sheet. Wide: they are in the sidebar. The node moves, so the list
 * exists once and keeps its state.
 */
function placeLists() {
  if (wide.matches) panel.append(registersSection);
  else query('.surface', HTMLElement, sheet).append(registersSection);
}

/** Closes the registers sheet after a register was inserted. */
function closeRegisters() {
  if (sheet.open) sheet.close();
}

/** Long-press on RCL: the registers sheet when narrow; the sidebar already shows them when wide. */
function openRegisters() {
  if (!wide.matches) openSheet(sheet);
}

placeLists();
wide.addEventListener('change', () => {
  if (wide.matches) closeRegisters();
  placeLists();
});

const nameRegister = mountNameRegister(store);
// The ribbon renders before the display scrolls to its bottom line.
mountHistory(store, query('#history-list', HTMLOListElement));
mountDisplay(store, query('.display', HTMLElement));
mountKeypad(store, query('.calc', HTMLElement), nameRegister);
mountKeyboard(store);
mountRegisters(store, registersSection, closeRegisters);
mountRecall(store, query('#rcl', HTMLButtonElement), openRegisters);
mountConvert(store, query('#view-convert', HTMLElement), showCalculator, nameRegister);
mountTriangle(store, query('#view-triangle', HTMLElement), showCalculator, nameRegister);
mountSettings(store, query('#view-settings', HTMLElement));

/**
 * Opens a sheet with its surface fully in view. The dialog is a scroll-snap container whose dismissed
 * position is the surface scrolled off the bottom; a dialog that was swiped away may reopen at that offset.
 * @param {HTMLDialogElement} dialog
 */
function openSheet(dialog) {
  dialog.showModal();
  dialog.scrollTo({ top: dialog.scrollHeight, behavior: 'instant' });
}

/**
 * Closes each sheet once a swipe has scrolled its surface off the bottom. The negative bottom margin is
 * needed because a surface that only touches the edge still counts as intersecting.
 */
function mountSheetDismiss() {
  for (const dialog of document.querySelectorAll('dialog.sheet')) {
    if (!(dialog instanceof HTMLDialogElement)) continue;
    const observer = new IntersectionObserver(
      (entries) => {
        const latest = entries.at(-1);
        if (latest && !latest.isIntersecting && dialog.open) dialog.close();
      },
      { root: dialog, rootMargin: '0px 0px -1px 0px' },
    );
    observer.observe(query('.surface', HTMLElement, dialog));
  }
}

/** A click on a dialog's backdrop closes it. */
function mountDialogs() {
  document.addEventListener('click', (e) => {
    if (e.target instanceof HTMLDialogElement) e.target.close();
  });
}

/** Registers the offline cache worker; the page keeps working without it if registration fails. */
function registerServiceWorker() {
  navigator.serviceWorker
    .register('./sw.js')
    .catch((e) => console.error('Service worker registration failed', e));
}

mountSheetDismiss();
mountDialogs();
registerServiceWorker();
