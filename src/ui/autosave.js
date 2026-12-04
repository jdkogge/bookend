// Save-as-you-type for one record (a unit, a classwork item...).
//
//   const autosave = createAutosave(() => saveUnit(unit));
//   autosave.changed();   // after each edit: saves 400 ms after typing stops
//   autosave.save();      // after an edit that should be saved right away
//   autosave.flush();     // save now if anything is unsaved (leaving a field,
//                         // switching records); does nothing otherwise
//   autosave.status       // a small element showing "Editing…" / "Saved"
//
// "Saved" only shows when nothing newer is waiting to be saved.

import { h } from "./dom.js";

const DELAY = 400;

export function createAutosave(save) {
  const status = h("span", { class: "muted small save-status", role: "status" });
  let timer = null;
  let dirty = false; // edited since the last save
  let chain = Promise.resolve();

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!dirty) return chain; // nothing new: no save (and no empty Undo step)
    dirty = false;
    chain = chain.then(async () => {
      await save();
      if (!timer && !dirty) status.textContent = "Saved";
    });
    return chain;
  }

  function changed() {
    dirty = true;
    clearTimeout(timer);
    status.textContent = "Editing…";
    timer = setTimeout(flush, DELAY);
  }

  function saveNow() {
    dirty = true;
    return flush();
  }

  return { status, changed, flush, save: saveNow, get pending() { return dirty; } };
}

// Bind a text field or textarea to obj[prop]; edits call onEdit().
export function bindText(control, obj, prop, { onEdit, autosave }) {
  control.value = obj[prop] ?? "";
  control.addEventListener("input", () => {
    obj[prop] = control.value;
    onEdit?.(prop);
    autosave.changed();
  });
  control.addEventListener("change", () => autosave.flush()); // leaving the field saves now
  return control;
}
