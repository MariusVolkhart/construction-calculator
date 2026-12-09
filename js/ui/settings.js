// @ts-check
// Settings: precision, default display format, angle format, clearing the history, JSON
// export/import and the calculator's QR code. Controls apply as soon as they change; clearing and
// import ask for confirmation first.

import { cleanSettings, serializeExport, parseImport } from '../state/storage.js';
import { query } from './dom.js';

/** @typedef {import('../state/actions.js').AppStore} AppStore */
/** @typedef {import('../state/actions.js').State} State */
/** @typedef {import('../state/actions.js').Data} Data */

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
 * @param {HTMLElement} root the Settings view
 */
export function mountSettings(store, root) {
  const { dispatch, getState } = store;
  const precision = query('#st-precision', HTMLSelectElement, root);
  const format = query('#st-format', HTMLSelectElement, root);
  const angle = query('#st-angle', HTMLSelectElement, root);
  const fileInput = query('#st-file', HTMLInputElement, root);
  const dataMsg = query('#st-msg', HTMLElement, root);
  const confirm = query('#import-dialog', HTMLDialogElement);
  const confirmText = query('#import-summary', HTMLElement, confirm);
  const clearDialog = query('#clear-dialog', HTMLDialogElement);

  /** @type {Data | null} */
  let pending = null;

  /** @param {State} s */
  const render = ({ settings }) => {
    precision.value = String(settings.precision);
    format.value = settings.defaultFormat;
    angle.value = settings.angleFormat;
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

  query('#st-export', HTMLButtonElement, root).addEventListener('click', async () => {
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

  query('#st-clear-history', HTMLButtonElement, root).addEventListener('click', () => {
    clearDialog.returnValue = '';
    clearDialog.showModal();
  });
  clearDialog.addEventListener('close', () => {
    if (clearDialog.returnValue === 'clear') dispatch({ type: 'history/clear' });
  });

  query('#st-import', HTMLButtonElement, root).addEventListener('click', () => fileInput.click());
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
