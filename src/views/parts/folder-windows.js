// The windows opened from a folder's cover: Overview and Learning goals (and
// Vocabulary, in vocabulary-window.js, which is built with openWindow here)
// (Jesse, 2026-12-26; mockups/folder-cover.html). The cover is a summary to
// read; the writing happens here. Both look the same: the name on top, the
// boxes, then a message line and Done. Everything saves as it's typed.
//
//   await openGraspsWindow({ unit, name, autosave, start: "product" });
//   await openGoalsWindow({ name, tree, buttons, start, add: true });
//
// Done, Esc, or the key that opened the window closes it.
//
// Undo and Redo work in here as everywhere in the app (added, removed, moved
// and typed), back to when the window opened. The browser's own text undo
// can't be used: it forgets whenever the goals are drawn again.
// control: { flush() } from the page; reload() and close() are put on it, for
// the page to call when Undo has changed the folder.

import { h, fill, keyed, keyCaps, autoGrow } from "../../ui/dom.js";
import { keyFor, keyName, isTyping } from "../../ui/keyboard.js";
import { bindText } from "../../ui/autosave.js";
import { openUndoScope } from "../../data/undo.js";
import { undoNow, redoNow } from "../../ui/undo-buttons.js";
import { cantDo } from "../../ui/toolbar.js";
import { GRASPS } from "../../data/classwork.js";

// keyId: the shortcut that opens (and closes) it. onKey(name): other keys,
// when not typing. afterOpen(): puts the keyboard somewhere. hint: the
// bottom line until there's a message.
export function openWindow({ id, title, name, hint = "Saves as you type", buttons = null, body, keyId, onKey = null, afterOpen, beforeClose, control, reload }) {
  return new Promise((resolve) => {
    const message = h("span", { class: "muted small", role: "status" }, keyed(hint));
    // Messages ("Already the first…") usually show in the toolbar, which is
    // behind the window: show them here too.
    const onAnnounce = (e) => fill(message, keyed(e.detail));
    const dialog = h(
      "dialog",
      { class: `folder-window ${id}-window`, "aria-labelledby": `${id}-title` },
      h("div", { class: "folder-window-head" }, h("h2", { id: `${id}-title` }, title, " ", h("span", { class: "muted" }, name)), buttons),
      h("div", { class: "folder-window-body", id }, body),
      h("div", { class: "folder-window-foot" }, message, h("button", { type: "button", class: "button-strong", onclick: () => dialog.close() }, "Done ", keyCaps("Escape"))),
    );
    const undoScope = openUndoScope();
    let undoing = Promise.resolve(); // pressed quickly: one after the other
    const step = (redo) => {
      undoing = undoing.then(async () => {
        await control.flush(); // what's just been typed is a step too
        if (redo) return undoScope.canRedo() ? redoNow() : cantDo("Nothing to redo here.");
        return undoScope.canUndo() ? undoNow() : cantDo("Nothing more to undo here. Changes from before are undone after closing this.");
      });
    };
    // On the document: after a × the keyboard may be nowhere in particular.
    const onKeydown = (e) => {
      if (e.defaultPrevented || [...document.querySelectorAll("dialog[open]:not(.tour-box)")].pop() !== dialog) return;
      const key = keyName(e);
      const redo = [keyFor("redo"), keyFor("redo-2")].includes(key);
      if (redo || key === keyFor("undo")) {
        // A new target not added yet isn't saved: the browser undoes that.
        if (e.target.matches?.("textarea.goals-new") && e.target.value) return;
        e.preventDefault();
        return step(redo);
      }
      if (isTyping(e.target) || e.repeat) return;
      if (key === keyFor(keyId)) dialog.close();
      else if (!onKey?.(key)) return;
      e.preventDefault();
    };
    control.reload = reload;
    control.close = () => dialog.close();
    document.addEventListener("keydown", onKeydown);
    dialog.addEventListener("close", async () => {
      document.removeEventListener("announce", onAnnounce);
      dialog.remove();
      document.removeEventListener("keydown", onKeydown);
      await beforeClose();
      undoScope.close();
      resolve();
    });
    document.addEventListener("announce", onAnnounce);
    document.body.append(dialog);
    dialog.showModal();
    afterOpen(dialog);
  });
}

// Six optional parts. Only the one you're on shows in full; the others
// shrink to one line, so they don't distract. It stays open when the
// keyboard leaves the list (clicking Done must not move Done away).
export function openGraspsWindow({ unit, name, autosave, control, start = null }) {
  const rows = GRASPS.map((g) => {
    const preview = h("span", { class: "grasps-preview", "aria-hidden": "true" });
    const showPreview = () => {
      const text = unit.grasps[g.key]?.trim();
      preview.textContent = text || g.question;
      preview.classList.toggle("muted", !text);
    };
    const box = bindText(autoGrow(h("textarea", { id: `u-grasps-${g.key}`, rows: 1, placeholder: g.question })), unit.grasps, g.key, { onEdit: showPreview, autosave });
    showPreview();
    const row = h("div", { class: "grasps-row" }, h("label", { class: "label", for: box.id }, g.label), h("div", { class: "grasps-text" }, preview, box));
    box.addEventListener("focus", () => {
      for (const r of rows) r.row.classList.toggle("is-current", r.row === row);
      box.fit?.();
    });
    return { key: g.key, row, box, showPreview };
  });
  return openWindow({
    id: "u-grasps",
    title: "Overview",
    name,
    body: [rows.map((r) => r.row), h("p", { class: "muted small grasps-note" }, "Planning a performance task? These six parts cover GRASPS.")],
    keyId: "classwork-grasps",
    control,
    // Undo changed the parts: show them, and go to the one that changed.
    reload: () => {
      const changed = rows.filter((r) => r.box.value !== (unit.grasps[r.key] ?? ""));
      for (const r of changed) {
        r.box.value = unit.grasps[r.key] ?? "";
        r.showPreview();
        r.box.fit?.();
      }
      if (changed.length && !changed.some((r) => r.box === document.activeElement)) changed[0].box.focus();
    },
    afterOpen: () => (rows.find((r) => r.key === start) ?? rows[0]).box.focus(),
    beforeClose: () => autosave.flush(),
  });
}

// tree: from goalsTree() (views/parts/goals-tree.js). start: an objective's
// id. add: start by adding an objective.
export function openGoalsWindow({ name, tree, buttons, control, start = null, add = false }) {
  return openWindow({
    id: "u-goals",
    title: "Learning goals",
    name,
    buttons: h("span", { class: "goals-dt-buttons" }, buttons, tree.chooseButton),
    body: tree.element,
    keyId: "classwork-goals-page",
    control,
    reload: tree.reload,
    onKey: (key) => {
      if (key !== keyFor("classwork-add-objective")) return false;
      tree.addObjective();
      return true;
    },
    afterOpen: () => {
      const box = (start && document.getElementById(`goal-obj-${start}`)) || tree.element.querySelector("textarea[data-objective]") || tree.chooseButton;
      box.focus();
      if (add) tree.addObjective();
    },
    beforeClose: () => tree.flush(),
  });
}
