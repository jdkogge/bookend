// A list of chosen things (standards, targets) shown as removable chips,
// with multi-select: click, Shift-click, ⌘-click, Shift+↑/↓, ⌘A, then
// Delete or "Remove selected" removes them all at once.

import { h, fill } from "../../ui/dom.js";
import { createSelection, attachListKeys, restoreFocus, selectOnClick } from "../../ui/selection.js";

// Selection state survives redraws: it's kept on the box, per list name.
function stateFor(box, name) {
  box.chipState ??= {};
  if (!box.chipState[name]) {
    const state = { ids: [], selection: null, redraw: null };
    state.selection = createSelection({ order: () => state.ids, onChange: () => state.redraw?.() });
    box.chipState[name] = state;
  }
  return box.chipState[name];
}

// chips: [{ id, code?, text }]. Returns an element to place in the box.
export function chipList(box, name, { chips, onRemove, removeLabel = (c) => `Remove ${c.code ?? c.text}` }) {
  const state = stateFor(box, name);
  state.ids = chips.map((c) => c.id);
  state.selection.prune();
  const holder = h("div", { class: "chip-holder" });

  function draw() {
    const hadFocus = holder.contains(document.activeElement);
    const sel = state.selection;
    const list = h(
      "ul",
      { class: "chip-list", "aria-label": name },
      chips.map((c) =>
        h(
          "li",
          { class: sel.has(c.id) ? "chip selected" : "chip" },
          h(
            "button",
            {
              type: "button",
              class: "chip-main",
              "data-id": c.id,
              "aria-pressed": String(sel.has(c.id)),
              onclick: selectOnClick(sel, c.id),
            },
            c.code ? h("span", { class: "chip-code" }, c.code) : null,
            h("span", { class: "chip-text" }, c.text),
          ),
          h("button", { type: "button", class: "chip-remove", "aria-label": removeLabel(c), onclick: () => onRemove([c.id]) }, "×"),
        ),
      ),
    );
    attachListKeys(list, sel, { onDelete: (ids) => onRemove(ids) });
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
    if (hadFocus) restoreFocus(holder, sel);
  }
  state.redraw = draw;
  draw();
  return holder;
}
