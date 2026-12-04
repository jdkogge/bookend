// Selecting several things at once, the same way everywhere
// (like Finder or Lightroom's grid):
//
//   click            select just this one
//   Shift-click      select the range from the last clicked one to this one
//   ⌘-click (Ctrl)   add or remove this one
//   ↑ / ↓            move to the previous/next one
//   Shift+↑ / ↓      grow or shrink the selection
//   ⌘A (Ctrl+A)      select all in this list
//   Esc              clear the selection
//   Delete           act on everything selected (the list decides what)
//
//   const selection = createSelection({ order: () => ids, onChange: render });
//   button.onclick = (event) => selection.click(id, event);
//   attachListKeys(listElement, selection, { onDelete: (ids) => ... });

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// ⌘ on a Mac, Ctrl elsewhere.
export const modKey = (event) => (isMac ? event.metaKey : event.ctrlKey);

export function createSelection({ order, onChange }) {
  let selected = new Set();
  let anchor = null; // where a Shift-range starts
  let focus = null; // the most recent one (for keyboard moves)

  const ids = () => order();
  const changed = () => onChange?.();

  function range(from, to) {
    const list = ids();
    const a = list.indexOf(from);
    const b = list.indexOf(to);
    if (a === -1 || b === -1) return [to];
    return list.slice(Math.min(a, b), Math.max(a, b) + 1);
  }

  const api = {
    has: (id) => selected.has(id),
    get size() {
      return selected.size;
    },
    get focus() {
      return focus;
    },
    // Selected ids in display order.
    list: () => ids().filter((id) => selected.has(id)),

    click(id, event = {}) {
      if (event.shiftKey && anchor !== null) {
        const r = range(anchor, id);
        selected = modKey(event) ? new Set([...selected, ...r]) : new Set(r);
      } else if (modKey(event)) {
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        anchor = id;
      } else {
        selected = new Set([id]);
        anchor = id;
      }
      focus = id;
      changed();
    },

    // ↑/↓ (direction -1/+1); with extend, Shift grows the range.
    step(direction, extend = false) {
      const list = ids();
      if (!list.length) return;
      const at = list.indexOf(focus);
      const next = list[at === -1 ? (direction > 0 ? 0 : list.length - 1) : Math.min(Math.max(at + direction, 0), list.length - 1)];
      if (extend && anchor !== null) {
        selected = new Set(range(anchor, next));
      } else {
        selected = new Set([next]);
        anchor = next;
      }
      focus = next;
      changed();
    },

    // Select just this one (or none). With { silent: true }, no redraw.
    only(id, { silent = false } = {}) {
      selected = id === null || id === undefined ? new Set() : new Set([id]);
      anchor = id ?? null;
      focus = id ?? null;
      if (!silent) changed();
    },

    all() {
      selected = new Set(ids());
      changed();
    },

    clear() {
      if (!selected.size) return;
      selected = new Set();
      changed();
    },

    // Drop ids that no longer exist (e.g. after a delete), without redrawing.
    prune() {
      const list = new Set(ids());
      selected = new Set([...selected].filter((id) => list.has(id)));
      if (!list.has(anchor)) anchor = null;
      if (!list.has(focus)) focus = null;
    },
  };
  return api;
}

// A click handler for a selectable item. It also gives the item keyboard
// focus, which Safari doesn't do on click, so Delete and arrows then work.
export function selectOnClick(selection, id) {
  return (event) => {
    event.currentTarget.focus({ preventScroll: true });
    selection.click(id, event);
  };
}

// Keyboard handling for a list while focus is inside it. Keys handled
// here don't reach the page's own shortcuts.
export function attachListKeys(container, selection, { onDelete, onEnter, vertical = true } = {}) {
  container.addEventListener("keydown", (event) => {
    const t = event.target;
    if (t instanceof HTMLElement && (t.tagName === "INPUT" && t.type !== "checkbox" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
    const prev = vertical ? "ArrowUp" : "ArrowLeft";
    const next = vertical ? "ArrowDown" : "ArrowRight";
    let handled = true;
    if ((event.key === prev || event.key === next) && !event.altKey && !modKey(event)) {
      selection.step(event.key === next ? 1 : -1, event.shiftKey);
    } else if (event.key.toLowerCase() === "a" && modKey(event)) {
      selection.all();
    } else if (event.key === "Escape" && selection.size) {
      selection.clear();
    } else if ((event.key === "Delete" || event.key === "Backspace") && selection.size && onDelete) {
      onDelete(selection.list());
    } else if (event.key === "Enter" && onEnter && selection.focus !== null) {
      onEnter(selection.focus);
    } else {
      handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
}

// After a list is redrawn, put keyboard focus back on the focused item.
export function restoreFocus(container, selection, attr = "data-id") {
  if (selection.focus === null) return;
  container.querySelector(`[${attr}="${CSS.escape(selection.focus)}"]`)?.focus({ preventScroll: false });
}
