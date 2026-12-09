// @ts-check
// Settings: precision, default display format, quick-fraction keys, angle format, and JSON
// export/import. Controls apply as soon as they change; import asks for confirmation first.

import { parseQuickFraction } from '../core/fraction.js';
import { err } from '../core/types.js';
import { cleanSettings, serializeExport, parseImport } from '../state/storage.js';
import { query, hit } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').State} State */
/** @typedef {import('../state/actions.js').Data} Data */

/** The keypad row has room for this many quick-fraction keys on the narrowest phone. */
const MAX_QUICK = 6;

/**
 * @param {Data} d
 * @returns {string}
 */
const summary = (d) => `${d.history.length} history entries and ${d.registers.length} registers`;

/**
 * Hands the export to the user: the share sheet on touch devices (iOS saves or sends a File from
 * it), a download link elsewhere.
 * @param {File} file
 * @returns {Promise<void>}
 */
async function deliver(file) {
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * @param {AppStore} store
 * @param {HTMLDialogElement} dialog
 */
export function mountSettings(store, dialog) {
  const { dispatch, getState } = store;
  const precision = query('#st-precision', HTMLSelectElement, dialog);
  const format = query('#st-format', HTMLSelectElement, dialog);
  const angle = query('#st-angle', HTMLSelectElement, dialog);
  const fractions = query('#st-fractions', HTMLUListElement, dialog);
  const fractionInput = query('#st-newfrac', HTMLInputElement, dialog);
  const fractionMsg = query('#st-fracmsg', HTMLElement, dialog);
  const fileInput = query('#st-file', HTMLInputElement, dialog);
  const dataMsg = query('#st-msg', HTMLElement, dialog);
  const confirm = query('#import-dialog', HTMLDialogElement);
  const confirmText = query('#import-summary', HTMLElement, confirm);

  /** @type {Data | null} */
  let pending = null;

  /** @param {State} s */
  const render = ({ settings }) => {
    precision.value = String(settings.precision);
    format.value = settings.defaultFormat;
    angle.value = settings.angleFormat;
    fractions.replaceChildren(
      ...settings.quickFractions.map((f) => {
        const li = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = f;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.dataset.remove = f;
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', `Remove ${f}`);
        li.append(label, remove);
        return li;
      }),
    );
  };
  render(getState());
  store.subscribe((s, prev) => {
    if (s.settings !== prev.settings) render(s);
  });

  const choose = () => {
    const next = cleanSettings({
      ...getState().settings,
      precision: Number(precision.value),
      defaultFormat: format.value,
      angleFormat: angle.value,
    });
    dispatch({ type: 'settings/update', patch: { precision: next.precision, defaultFormat: next.defaultFormat, angleFormat: next.angleFormat } });
  };
  for (const select of [precision, format, angle]) select.addEventListener('change', choose);

  /** @param {readonly string[]} quickFractions */
  const setFractions = (quickFractions) => dispatch({ type: 'settings/update', patch: { quickFractions } });

  query('#st-addfrac', HTMLButtonElement, dialog).addEventListener('click', () => {
    const current = getState().settings.quickFractions;
    const r = current.length >= MAX_QUICK ? err(`The keypad has room for ${MAX_QUICK} quick fractions`) : parseQuickFraction(fractionInput.value, current);
    fractionMsg.textContent = r.ok ? '' : r.error;
    if (!r.ok) return;
    setFractions([...current, r.value]);
    fractionInput.value = '';
  });
  fractions.addEventListener('click', (e) => {
    const remove = hit(e, '[data-remove]')?.dataset.remove;
    if (remove === undefined) return;
    fractionMsg.textContent = '';
    setFractions(getState().settings.quickFractions.filter((f) => f !== remove));
  });

  query('#st-export', HTMLButtonElement, dialog).addEventListener('click', async () => {
    const { settings, history, registers } = getState();
    const name = `construction-calculator-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([serializeExport({ settings, history, registers })], name, { type: 'application/json' });
    try {
      await deliver(file);
      dataMsg.textContent = `Exported ${name}`;
    } catch (e) {
      dataMsg.textContent = e instanceof DOMException && e.name === 'AbortError' ? '' : 'The export could not be saved';
    }
  });

  query('#st-import', HTMLButtonElement, dialog).addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    pending = null;
    if (!file) return;
    const r = parseImport(await file.text());
    if (!r.ok) {
      dataMsg.textContent = `Nothing was imported. ${r.error}.`;
      return;
    }
    pending = r.value;
    dataMsg.textContent = '';
    confirmText.textContent = `Replace your settings, history and registers with ${file.name}? It has ${summary(r.value)}. This cannot be undone.`;
    confirm.returnValue = '';
    confirm.showModal();
  });
  confirm.addEventListener('close', () => {
    if (confirm.returnValue === 'replace' && pending) {
      dispatch({ type: 'data/import', data: pending });
      dataMsg.textContent = `Imported ${summary(pending)}`;
    }
    pending = null;
  });
}
