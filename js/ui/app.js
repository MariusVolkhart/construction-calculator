// @ts-check
// Entry point: load storage, create the store, mount the views, wire the sheet and dialogs.

import { createStore } from '../state/store.js';
import { reduce, initialState } from '../state/reducer.js';
import { getStorage, loadState, createPersister } from '../state/storage.js';
import { query, hit } from './dom.js';
import { mountKeypad } from './keypad.js';
import { mountKeyboard } from './keyboard.js';
import { mountDisplay } from './display.js';
import { mountHistory } from './history.js';
import { mountRegisters } from './registers.js';
import { mountConvert } from './convert.js';
import { mountTriangle } from './triangle-view.js';
import { mountSettings } from './settings.js';

/** Same breakpoint as the container query in css/layout.css (694px). */
const WIDE = '(min-width: 694px)';

const storage = getStorage();
const store = createStore(reduce, initialState(loadState(storage)));
store.subscribe(createPersister(storage, store.getState()));

const shell = query('.shell', HTMLElement);
const panel = query('#panel', HTMLElement);
const sheet = query('#sheet', HTMLDialogElement);

mountDisplay(store, query('.display', HTMLElement));
mountKeypad(store, query('.calc', HTMLElement));
mountKeyboard(store);
mountHistory(store, panel);
mountRegisters(store, panel);
mountConvert(store, query('#convert-dialog', HTMLDialogElement));
mountTriangle(store, query('#triangle-dialog', HTMLDialogElement));
mountSettings(store, query('#settings-dialog', HTMLDialogElement));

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
 * The history/registers panel is one node. On a narrow layout it moves into the sheet's surface while
 * the dialog is open and back to the shell when it closes; widening the window closes the sheet.
 */
function mountSheet() {
  const wide = matchMedia(WIDE);
  const surface = query('.surface', HTMLElement, sheet);
  query('#sheet-btn', HTMLElement).addEventListener('click', () => {
    if (wide.matches) return;
    surface.append(panel);
    openSheet(sheet);
  });
  sheet.addEventListener('close', () => shell.append(panel));
  wide.addEventListener('change', (e) => {
    if (e.matches) sheet.close();
  });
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

/** Buttons with data-dialog open that sheet; a click on a dialog's backdrop closes it. */
function mountDialogs() {
  document.addEventListener('click', (e) => {
    const opener = hit(e, '[data-dialog]');
    if (opener?.dataset.dialog) openSheet(query(`#${opener.dataset.dialog}`, HTMLDialogElement));
    else if (e.target instanceof HTMLDialogElement) e.target.close();
  });
}

/** Registers the offline cache worker; the page keeps working without it if registration fails. */
function registerServiceWorker() {
  navigator.serviceWorker
    .register('./sw.js')
    .catch((e) => console.error('Service worker registration failed', e));
}

mountSheet();
mountSheetDismiss();
mountDialogs();
registerServiceWorker();
