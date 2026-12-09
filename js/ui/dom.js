// @ts-check
// Small typed DOM helpers shared by the views.

/**
 * The one element matching `selector`; throws if the markup does not have it.
 * @template {Element} T
 * @param {string} selector
 * @param {new () => T} type
 * @param {ParentNode} [root]
 * @returns {T}
 */
export function query(selector, type, root = document) {
  const el = root.querySelector(selector);
  if (!(el instanceof type)) throw new Error(`Missing ${selector} in index.html`);
  return el;
}

/**
 * The nearest element at or above the event target that matches `selector`.
 * @param {Event} e
 * @param {string} selector
 * @returns {HTMLElement | null}
 */
export function hit(e, selector) {
  const el = e.target instanceof Element ? e.target.closest(selector) : null;
  return el instanceof HTMLElement ? el : null;
}

/**
 * A copy of the single element inside a <template>.
 * @param {string} id
 * @returns {HTMLElement}
 */
export function cloneTemplate(id) {
  const first = query(`#${id}`, HTMLTemplateElement).content.firstElementChild;
  const copy = first?.cloneNode(true);
  if (!(copy instanceof HTMLElement)) throw new Error(`Template ${id} is empty`);
  return copy;
}

/** @returns {string} a fresh id for a history entry or register */
export function newId() {
  return crypto.randomUUID();
}
