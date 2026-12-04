// Undo and redo for everything saved through write() in db.js.
//
// Each save is one step ("Delete 3 classwork items", "Schedule"...).
// Rapid edits to the same record (autosave while typing) are merged into
// one step, so Undo doesn't creep back a few letters at a time.
// Steps live in memory for this tab only, and are cleared when a backup
// is imported (the data underneath changed completely).

import { onUndoableChange, restore } from "./db.js";

const LIMIT = 100;
const MERGE_WINDOW = 4000; // ms
const undoStack = [];
const redoStack = [];
const beforeHooks = new Set(); // e.g. "save what's being typed first"

function announce() {
  document.dispatchEvent(new CustomEvent("undochange"));
}

const sameSingleRecord = (a, b) =>
  a.changes.length === 1 && b.changes.length === 1 && a.changes[0].store === b.changes[0].store && a.changes[0].key === b.changes[0].key;

onUndoableChange((step) => {
  const last = undoStack[undoStack.length - 1];
  if (last && step.label === "Edit" && last.label === "Edit" && sameSingleRecord(step, last) && step.at - last.at < MERGE_WINDOW) {
    last.at = step.at; // keep the oldest "before", so one Undo restores it
  } else {
    undoStack.push(step);
    if (undoStack.length > LIMIT) undoStack.shift();
  }
  redoStack.length = 0;
  announce();
});

// Run before undoing, e.g. to save text that's still waiting to be saved.
// Returns a function to stop.
export function beforeUndo(hook) {
  beforeHooks.add(hook);
  return () => beforeHooks.delete(hook);
}

export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;
export const nextUndoLabel = () => undoStack[undoStack.length - 1]?.label ?? null;
export const nextRedoLabel = () => redoStack[redoStack.length - 1]?.label ?? null;

let busy = false;
async function move(from, to) {
  if (busy) return null;
  busy = true;
  try {
    for (const hook of [...beforeHooks]) await hook();
    const step = from.pop();
    if (!step) return null;
    const reversed = await restore(step.changes, step.label);
    to.push({ label: step.label, changes: reversed, at: Date.now() });
    document.dispatchEvent(new CustomEvent("undoapplied"));
    announce();
    return step.label;
  } finally {
    busy = false;
  }
}

// Returns the label of what was undone/redone, or null if nothing was.
export const undo = () => move(undoStack, redoStack);
export const redo = () => move(redoStack, undoStack);

export function clearUndo() {
  undoStack.length = 0;
  redoStack.length = 0;
  announce();
}
