// A list of chosen things (standards, targets) shown as removable chips,
// with multi-select: click, Shift-click, ⌘-click, Shift+↑/↓, ⌘A, then
// Delete or "Remove selected" removes them all at once. A click outside
// the list clears its selection. Lists given
// onEdit (targets) also edit a chip's text: double-click it, or Enter.

import { h, fill, autoGrow } from "../../ui/dom.js";
import { createSelection, attachListKeys, restoreFocus, selectOnClick } from "../../ui/selection.js";

// Selection state survives redraws: it's kept on the box, per list name.
function stateFor(box, name) {
  box.chipState ??= {};
  if (!box.chipState[name]) {
    const state = { ids: [], selection: null, redraw: null, editing: null };
    state.selection = createSelection({ order: () => state.ids, onChange: () => state.redraw?.() });
    box.chipState[name] = state;
    // Clicking anywhere outside the list lets go of its selection.
    const away = (event) => {
      if (!box.isConnected) return document.removeEventListener("pointerdown", away, true);
      if (state.holder && !state.holder.contains(event.target)) state.selection.clear();
    };
    document.addEventListener("pointerdown", away, true);
  }
  return box.chipState[name];
}

// chips: [{ id, code?, text }]. Returns an element to place in the box.
// onEdit(id, text), if given, saves a chip's edited text.
export function chipList(box, name, { chips, onRemove, onEdit, editLabel = "Edit", removeLabel = (c) => `Remove ${c.code ?? c.text}` }) {
  const state = stateFor(box, name);
  state.ids = chips.map((c) => c.id);
  state.selection.prune();
  if (state.editing && !state.ids.includes(state.editing.id)) state.editing = null;
  state.onEdit = onEdit;
  const holder = h("div", { class: "chip-holder" });
  state.holder = holder;

  // The edit box is made once per edit and kept across redraws (a
  // background save can redraw the list), so typing is never lost.
  function startEdit(id) {
    if (!onEdit) return;
    const c = chips.find((x) => x.id === id);
    if (!c) return;
    // A box that grows with the text, so long wording is all in view.
    const input = autoGrow(h("textarea", { rows: 1, class: "chip-edit wide-input", "aria-label": `${editLabel}: ${c.text}` }));
    input.value = c.text;
    const finish = (save) => {
      if (state.editing?.input !== input) return;
      state.editing = null;
      const text = input.value.trim();
      state.selection.only(id, { silent: true });
      if (save && text && text !== c.text) {
        state.onEdit(id, text);
        c.text = text;
      }
      state.redraw();
      restoreFocus(state.holder, state.selection);
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        finish(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      }
    });
    // A redraw moves the box and puts focus back; only a real blur saves.
    input.addEventListener("blur", () => setTimeout(() => {
      if (document.activeElement !== input) finish(true);
    }));
    state.editing = { id, input };
    draw();
    input.focus();
    input.select();
  }

  function draw() {
    const active = document.activeElement;
    // Focus may be in this list's previous holder, when the box redraws.
    const hadFocus = holder.contains(active) || (box.contains(active) && active.closest(".chip-list")?.getAttribute("aria-label") === name);
    const sel = state.selection;
    const list = h(
      "ul",
      { class: "chip-list", "aria-label": name },
      chips.map((c) =>
        state.editing?.id === c.id
          ? h("li", { class: "chip editing" }, state.editing.input)
          : h(
          "li",
          { class: sel.has(c.id) ? "chip selected" : "chip" },
          h(
            "button",
            {
              type: "button",
              class: "chip-main",
              "data-id": c.id,
              "aria-pressed": String(sel.has(c.id)),
              // The list is redrawn on every click, so a double-click is
              // a second click (detail 2) rather than a dblclick event.
              onclick: (event) => {
                if (onEdit && event.detail === 2 && !event.shiftKey && !event.metaKey && !event.ctrlKey) startEdit(c.id);
                else selectOnClick(sel, c.id)(event);
              },
              title: onEdit ? "Double-click to edit" : null,
            },
            c.code ? h("span", { class: "chip-code" }, c.code) : null,
            h("span", { class: "chip-text" }, c.text),
          ),
          h("button", { type: "button", class: "chip-remove", "aria-label": removeLabel(c), onclick: () => onRemove([c.id]) }, "×"),
        ),
      ),
    );
    attachListKeys(list, sel, { onDelete: (ids) => onRemove(ids), onEnter: onEdit ? startEdit : undefined });
    const many = sel.size > 1;
    fill(holder,
      list,
      many
        ? h(
            "p",
            { class: "selection-bar" },
            h("span", { class: "muted small" }, `${sel.size} selected `),
            h("button", { type: "button", class: "small-button", onclick: () => onRemove(sel.list()) }, `Remove ${sel.size}`),
            h("button", { type: "button", class: "small-button", onclick: () => sel.clear() }, "Clear"),
          )
        : null,
    );
    if (hadFocus) {
      const put = () => (state.editing ? state.editing.input.focus() : restoreFocus(holder, sel));
      if (holder.isConnected) put();
      else queueMicrotask(put); // a new holder isn't on the page yet
    }
  }
  state.redraw = draw;
  draw();
  return holder;
}
