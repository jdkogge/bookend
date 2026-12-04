// Dropdowns in the app's own style, for every <select>.
//
// The dropdown box itself is the browser's <select>, styled like our other
// fields. Only its pop-up menu is replaced: the browser's menu looks out of
// place, so clicking the box (or ↓ ↑ Space Enter when it has focus) opens a
// list drawn by the app instead. The <select> is still the control: it
// holds the value, is named by its label, fires "change" like before, and
// is what screen readers use. So code that builds dropdowns doesn't change.
//
//   in the list: ↑ ↓ Home End move, Enter/Space choose, Esc close,
//                letters jump to the next choice starting with them
//
// initDropdowns() runs once; it works for dropdowns added later too.

import { h } from "./dom.js";

let openList = null; // { select, list, items, active, setActive, choose, close }

const isMenuSelect = (el) => el instanceof HTMLSelectElement && !el.multiple && !(el.size > 1);
const optionText = (option) => option?.label || option?.textContent || "";

export function initDropdowns() {
  // Clicking a dropdown opens our list instead of the browser's.
  document.addEventListener("mousedown", (event) => {
    const select = event.target.closest?.("select");
    if (!isMenuSelect(select) || select.disabled || event.button !== 0) return;
    event.preventDefault();
    if (openList?.select === select) {
      openList.close();
      return;
    }
    select.focus({ preventScroll: true });
    open(select);
  }, true);

  document.addEventListener("keydown", (event) => {
    if (isMenuSelect(event.target)) onKey(event.target, event);
  }, true);

  // Clicking anywhere else, resizing, or scrolling the page closes the list.
  document.addEventListener("pointerdown", (event) => {
    if (openList && !openList.list.contains(event.target) && event.target !== openList.select) openList.close();
  }, true);
  window.addEventListener("resize", () => openList?.close());
  document.addEventListener("scroll", (event) => {
    if (openList && !openList.list.contains(event.target)) openList.close();
  }, true);
  document.addEventListener("focusout", (event) => {
    if (openList && event.target === openList.select) openList.close();
  });
}

function open(select) {
  openList?.close();
  const options = [...select.options];
  const current = select.selectedIndex;

  const items = options.map((option, i) =>
    h(
      "li",
      {
        class: [i === current ? "is-current" : "", option.disabled ? "is-disabled" : ""].join(" ").trim() || null,
        onmousedown: (event) => event.preventDefault(), // focus stays on the dropdown
        onclick: () => {
          if (!option.disabled) choose(i, { byPointer: true });
        },
        onmousemove: () => setActive(i, { scroll: false }),
      },
      optionText(option),
    ),
  );
  // Hidden from screen readers: they use the <select> itself.
  const list = h("ul", { class: "dropdown-list", "aria-hidden": "true" }, items);

  // Inside a dialog the list has to live in the dialog (dialogs sit on top
  // of everything else).
  (select.closest("dialog") ?? document.body).append(list);

  // Just below the box, or above it if there's more room there.
  const rect = select.getBoundingClientRect();
  list.style.font = getComputedStyle(select).font;
  list.style.minWidth = `${rect.width}px`;
  list.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - list.offsetWidth - 4))}px`;
  const below = window.innerHeight - rect.bottom - 8;
  const above = rect.top - 8;
  const goBelow = below >= Math.min(list.scrollHeight, 200) || below >= above;
  const height = Math.min(list.scrollHeight, goBelow ? below : above);
  list.style.maxHeight = `${height}px`;
  list.style.top = `${goBelow ? rect.bottom - 1 : rect.top - height + 1}px`;

  let active = current;
  function setActive(i, { scroll = true } = {}) {
    if (i < 0 || i >= items.length) return;
    items[active]?.classList.remove("is-active");
    active = i;
    items[active].classList.add("is-active");
    if (scroll) items[active].scrollIntoView({ block: "nearest" });
  }

  function choose(i, { byPointer = false } = {}) {
    close();
    if (i !== select.selectedIndex) {
      select.selectedIndex = i;
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    // Picked with the mouse (outside a dialog): let go of the keyboard so
    // one-letter shortcuts work again.
    if (byPointer && !select.closest("dialog") && document.activeElement === select) select.blur();
  }

  function close() {
    if (openList?.list !== list) return;
    list.remove();
    select.classList.remove("is-open");
    openList = null;
  }

  select.classList.add("is-open");
  openList = { select, list, items, get active() { return active; }, setActive, choose, close };
  setActive(Math.max(0, current));
}

let typed = "";
let typedTimer = null;

// The next choice starting with what's been typed (or -1).
function typeAhead(select, key, from) {
  clearTimeout(typedTimer);
  typed += key.toLowerCase();
  typedTimer = setTimeout(() => (typed = ""), 700);
  const options = [...select.options];
  const start = typed.length > 1 ? from : from + 1;
  for (let n = 0; n < options.length; n++) {
    const i = (start + n) % options.length;
    if (!options[i].disabled && optionText(options[i]).toLowerCase().startsWith(typed)) return i;
  }
  return -1;
}

function onKey(select, event) {
  const key = event.key;
  const handled = () => {
    event.preventDefault();
    event.stopImmediatePropagation(); // page and guide shortcuts don't see it
  };

  if (openList?.select !== select) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (key === "ArrowDown" || key === "ArrowUp" || key === " " || key === "Enter") {
      if (select.disabled) return;
      handled();
      open(select);
    }
    return; // letters change the value directly, as usual
  }

  const list = openList;
  const count = list.items.length;
  if (key === "ArrowDown") {
    handled();
    list.setActive(Math.min(count - 1, list.active + 1));
  } else if (key === "ArrowUp") {
    handled();
    list.setActive(Math.max(0, list.active - 1));
  } else if (key === "Home" || key === "PageUp") {
    handled();
    list.setActive(0);
  } else if (key === "End" || key === "PageDown") {
    handled();
    list.setActive(count - 1);
  } else if (key === "Enter" || key === " ") {
    handled();
    if (!select.options[list.active]?.disabled) list.choose(list.active);
  } else if (key === "Escape") {
    handled(); // closes the list only (not the dialog), focus stays
    list.close();
  } else if (key === "Tab") {
    list.close();
  } else if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
    handled();
    const i = typeAhead(select, key, list.active);
    if (i >= 0) list.setActive(i);
  }
}
