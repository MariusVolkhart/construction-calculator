// @ts-check
// The register name box, shared by STO, the triangle's "Save to register" and the converter's. A long
// press on a watched control asks its owner what to store, opens the box while the finger is still down
// and drops the click that ends the press. autofocus focuses the input on desktop; on touch the keyboard
// only appears for a focus() made in the pointer or touch release, so that one re-focuses the input.

import { query, hit, newId } from './dom.js';
import { createClickSwallow, watchLongPress } from './longpress.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../core/types.js').StoredValue} StoredValue */

/**
 * What a long press should store. `label` pre-fills the name box; `onSaved` runs with the trimmed name
 * after Save.
 * @typedef {{ value: StoredValue, label: string, onSaved?: (label: string) => void }} NameRequest
 */

/**
 * @typedef {object} NameRegister
 * @property {(root: HTMLElement, selector: string | undefined, request: (pressed: HTMLElement) => NameRequest | null) => void} watch
 *   a long press on `root` (or on its descendants matching `selector`) asks `request` with the pressed
 *   element; null opens nothing
 */

/**
 * @param {StoredValue} value
 * @param {string} id
 * @param {string} text the name as typed; blank gives an unnamed register
 * @returns {Extract<import('../state/actions.js').Action, { type: 'registers/add' }>}
 */
export function registerAction(value, id, text) {
  return { type: 'registers/add', id, label: text.trim(), value };
}

/**
 * @param {AppStore} store
 * @returns {NameRegister}
 */
export function mountNameRegister(store) {
  const dialog = query('#name-dialog', HTMLDialogElement);
  const input = query('input', HTMLInputElement, dialog);
  const swallow = createClickSwallow();
  /** @type {NameRequest | null} */
  let pending = null;
  let awaitingRelease = false;

  /** @param {NameRequest} request */
  const open = (request) => {
    pending = request;
    dialog.returnValue = '';
    input.value = request.label;
    dialog.showModal();
    input.select();
    awaitingRelease = true;
  };

  const release = () => {
    if (!awaitingRelease) return;
    awaitingRelease = false;
    input.blur();
    input.focus();
    input.select();
  };
  for (const type of ['pointerup', 'touchend']) document.addEventListener(type, release, { capture: true });
  document.addEventListener('pointercancel', () => (awaitingRelease = false), { capture: true });

  query('[data-a="cancel"]', HTMLButtonElement, dialog).addEventListener('click', () => dialog.close('cancel'));
  dialog.addEventListener('close', () => {
    const request = pending;
    pending = null;
    awaitingRelease = false;
    if (!request || dialog.returnValue !== 'save') return;
    store.dispatch(registerAction(request.value, newId(), input.value));
    request.onSaved?.(input.value.trim());
  });

  return {
    watch(root, selector, request) {
      /** @type {HTMLElement | null} */
      let pressed = null;
      root.addEventListener('pointerdown', (e) => {
        pressed = e.button === 0 ? (selector ? hit(e, selector) : root) : null;
      });
      watchLongPress(root, selector, () => {
        swallow.arm();
        const asked = pressed && request(pressed);
        if (asked) open(asked);
      });
    },
  };
}
