// Undo and Redo buttons for the header, plus the actions shortcuts call.

import { h } from "./dom.js";
import { keyFor, displayKeys } from "./keyboard.js";
import { announce, cantDo } from "./toolbar.js";
import { undo, redo, canUndo, canRedo, nextUndoLabel, nextRedoLabel } from "../data/undo.js";

export async function undoNow() {
  const label = await undo();
  label ? announce(`Undid: ${label}`) : cantDo("Nothing to undo.");
}

export async function redoNow() {
  const label = await redo();
  label ? announce(`Redid: ${label}`) : cantDo("Nothing to redo.");
}

export function createUndoButtons() {
  const undoButton = h("button", { type: "button", class: "undo-button", onclick: undoNow }, "↶ Undo");
  const redoButton = h("button", { type: "button", class: "undo-button", onclick: redoNow }, "↷ Redo");

  function update() {
    undoButton.disabled = !canUndo();
    redoButton.disabled = !canRedo();
    // Say what will be undone, for the mouse (title) and screen readers.
    const u = nextUndoLabel();
    const r = nextRedoLabel();
    const keys = (id) => displayKeys(keyFor(id)).join("");
    undoButton.title = u ? `Undo: ${u} (${keys("undo")})` : "Nothing to undo";
    redoButton.title = r ? `Redo: ${r} (${keys("redo")})` : "Nothing to redo";
    undoButton.setAttribute("aria-label", u ? `Undo: ${u}` : "Undo (nothing to undo)");
    redoButton.setAttribute("aria-label", r ? `Redo: ${r}` : "Redo (nothing to redo)");
  }
  document.addEventListener("undochange", update);
  update();
  return h("div", { class: "undo-buttons" }, undoButton, redoButton);
}
