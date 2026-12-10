// @ts-check
// State shapes and actions. Ids and timestamps come from the dispatcher, never the reducer.

/** @typedef {import('../core/types.js').Token} Token */
/** @typedef {import('../core/types.js').Quantity} Quantity */
/** @typedef {import('../core/types.js').StoredValue} StoredValue */
/** @typedef {import('../core/types.js').DisplayFormat} DisplayFormat */
/** @typedef {import('../core/types.js').FractionPrecision} FractionPrecision */
/** @typedef {import('../core/types.js').AngleFormat} AngleFormat */
/** @typedef {import('../core/types.js').UnitCategory} UnitCategory */

/**
 * @typedef {{
 *   readonly precision: FractionPrecision,
 *   readonly defaultFormat: DisplayFormat,
 *   readonly angleFormat: AngleFormat,
 *   readonly convertCategory: UnitCategory,
 * }} Settings
 */

/**
 * @typedef {{
 *   readonly id: string,
 *   readonly expression: string,
 *   readonly result: Quantity,
 *   readonly format: DisplayFormat,
 *   readonly resultText: string,
 *   readonly timestamp: number,
 * }} HistoryEntry
 */

/** @typedef {{ readonly id: string, readonly label: string, readonly value: StoredValue }} Register */

/**
 * The part of the calculator that an undo restores. `q` is the live result (null while incomplete
 * or invalid); `error` is set by a failed `=`; `format` null means Settings.defaultFormat. `cursor` is
 * the token boundary typing inserts at, 0..tokens.length; it is never between a `func` and its `(`.
 * @typedef {{
 *   readonly tokens: readonly Token[],
 *   readonly q: Quantity | null,
 *   readonly error: string | null,
 *   readonly committed: boolean,
 *   readonly format: DisplayFormat | null,
 *   readonly cursor: number,
 * }} CalcSnapshot
 */

/**
 * `undo` holds the snapshots taken before each edit since the last clear or successful `=`, oldest
 * first. Only the reducer writes it, and it is never persisted.
 * @typedef {CalcSnapshot & { readonly undo: readonly CalcSnapshot[] }} Calc
 */

/**
 * @typedef {{
 *   readonly settings: Settings,
 *   readonly history: readonly HistoryEntry[],
 *   readonly registers: readonly Register[],
 *   readonly calc: Calc,
 * }} State
 */

/** @typedef {import('./store.js').Store<State, Action>} AppStore */

/** @typedef {{ settings: Settings, history: readonly HistoryEntry[], registers: readonly Register[] }} Data */

/**
 * `calc/cycleFormat` is the tap on the result and steps through every available format; with
 * `key: true` it is the a⇄b key and steps through the shorter key cycle. `calc/store` is STO and
 * `calc/recallLast` is RCL. `registers/move` swaps with a neighbour; `registers/moveTo` puts the
 * register at `index` of the resulting list (clamped to the ends) and shifts the ones in between.
 * `calc/moveCursor` is a tap on the expression: it puts the cursor at token boundary `index`
 * (clamped), and on a finished calculation reopens it for editing.
 * @typedef {{ type: 'calc/input', tokens: Token[] }
 *   | { type: 'calc/func', f: 'sqrt' | 'recip' }
 *   | { type: 'calc/neg' }
 *   | { type: 'calc/backspace' }
 *   | { type: 'calc/moveCursor', index: number }
 *   | { type: 'calc/clear' }
 *   | { type: 'calc/evaluate', id: string, timestamp: number }
 *   | { type: 'calc/cycleFormat', key?: boolean }
 *   | { type: 'calc/store', id: string }
 *   | { type: 'calc/recallLast' }
 *   | { type: 'calc/insertHistory', id: string }
 *   | { type: 'calc/insertRegister', id: string }
 *   | { type: 'calc/insertValue', value: StoredValue }
 *   | { type: 'history/delete', id: string }
 *   | { type: 'history/clear' }
 *   | { type: 'registers/add', id: string, label: string, value: StoredValue }
 *   | { type: 'registers/overwrite', id: string, value: StoredValue }
 *   | { type: 'registers/rename', id: string, label: string }
 *   | { type: 'registers/move', id: string, delta: -1 | 1 }
 *   | { type: 'registers/moveTo', id: string, index: number }
 *   | { type: 'registers/delete', id: string }
 *   | { type: 'registers/clear' }
 *   | { type: 'settings/update', patch: Partial<Settings> }
 *   | { type: 'settings/setConvertCategory', category: UnitCategory }
 *   | { type: 'data/import', data: Data }} Action
 */

export {};
