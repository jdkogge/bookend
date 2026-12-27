// Keyboard shortcuts.
//
// Every shortcut is registered here with an id, a default key, a
// description (for the ? cheat sheet), and an action.
// Users will be able to change keys later: their choices are kept in
// `overrides` and always win over the defaults.
//
// Key names look like "c", "Shift+C", "?", "Escape", "ArrowRight".
// Letters are written lowercase unless Shift is part of the shortcut.
//
// A shortcut's scope is "global" (works everywhere) or a page path like
// "calendar" (works only on that page). Page shortcuts win over global ones.

import { isMac } from "./selection.js";

const shortcuts = new Map(); // id -> { id, key, description, group, scope, action }
let overrides = {}; // id -> key, filled from saved settings later
let activeScope = "global";

// hidden: works, but isn't listed on the cheat sheet (e.g. keys 1-9 when 0 stands for them all).
export function registerShortcut({ id, key, description, group = "General", scope = "global", action, hidden = false }) {
  shortcuts.set(id, { id, key, description, group, scope, action, hidden });
}

// Called when the page changes, so only that page's shortcuts are active.
export function setActiveScope(scope) {
  activeScope = scope;
}

export const getActiveScope = () => activeScope;

// Every shortcut that works right now (for the cheat sheet), with its current key.
export function activeShortcuts() {
  return [...shortcuts.values()].filter(isActive).map((s) => ({ ...s, key: keyFor(s.id) }));
}

function isActive(shortcut) {
  return shortcut.scope === "global" || shortcut.scope === activeScope;
}

export function setShortcutOverrides(newOverrides) {
  overrides = { ...newOverrides };
}

export function keyFor(id) {
  return overrides[id] ?? shortcuts.get(id)?.key ?? null;
}

// For the cheat sheet: active shortcuts grouped by section.
// The current page's shortcuts are listed first.
export function listShortcuts() {
  const groups = new Map();
  const active = [...shortcuts.values()].filter((s) => isActive(s) && !s.hidden);
  const ordered = [...active.filter((s) => s.scope !== "global"), ...active.filter((s) => s.scope === "global")];
  for (const shortcut of ordered) {
    if (!groups.has(shortcut.group)) groups.set(shortcut.group, []);
    groups.get(shortcut.group).push({ ...shortcut, key: keyFor(shortcut.id) });
  }
  return groups;
}

// Turn a key event into a name like "Shift+C" or "?".
export function keyName(event) {
  let key = event.key;
  const parts = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.metaKey) parts.push("Meta");

  if (key.length === 1 && /[a-z]/i.test(key)) {
    // Letters: Shift shows as "Shift+C", plain as "c".
    if (event.shiftKey) {
      parts.push("Shift");
      key = key.toUpperCase();
    } else {
      key = key.toLowerCase();
    }
  } else if (key.length > 1 && event.shiftKey) {
    // Named keys like "Shift+ArrowRight". Symbols like "?" already include Shift.
    parts.push("Shift");
  }
  parts.push(key === " " ? "Space" : key);
  return parts.join("+");
}

// Symbols that need Shift on a standard US keyboard.
const SHIFTED_SYMBOLS = '~!@#$%^&*()_+{}|:"<>?';

// How a key is shown on screen, e.g. "c" -> ["C"], "Shift+C" -> ["Shift", "C"], "?" -> ["Shift", "?"].
export function displayKeys(key) {
  if (!key) return [];
  const pretty = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Escape: "Esc", Meta: "⌘", Backspace: "⌫", Enter: "↵" };
  const parts = key.split("+").map((part) => pretty[part] ?? (part.length === 1 ? part.toUpperCase() : part));
  // Symbols like "?" are typed with Shift, so show the Shift key too
  // (otherwise "?" reads as "press the / key").
  if (key.length === 1 && SHIFTED_SYMBOLS.includes(key)) parts.unshift("Shift");
  return parts;
}

export function isTyping(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const nonText = ["button", "checkbox", "radio", "range", "submit", "reset", "color", "file"];
    return !nonText.includes(target.type);
  }
  return false;
}

// What Esc does in a dialog: ask it to close (it can say no, or ask first).
export function escapeDialog(dialog) {
  if (dialog.requestClose) dialog.requestClose();
  else if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
}

// The dialog an Esc belongs to: the one it was pressed in, else the one on
// top. None if that one has just closed by itself.
function dialogForEscape(event) {
  const own = event.target instanceof Element ? event.target.closest("dialog") : null;
  if (own) return own.open ? own : null;
  return [...document.querySelectorAll("dialog[open]:not(.tour-box)")].pop() ?? null;
}

export function initKeyboard() {
  // A menu picked with the mouse lets go of the keyboard afterwards, so
  // one-letter shortcuts work again (instead of jumping in the menu).
  // Menus used with the keyboard, and menus in dialogs, keep focus.
  document.addEventListener("pointerdown", (event) => {
    const select = event.target.closest?.("select");
    if (select) select.dataset.pickedWithPointer = "1";
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLSelectElement) delete event.target.dataset.pickedWithPointer;
  }, true);
  document.addEventListener("change", (event) => {
    const t = event.target;
    if (t instanceof HTMLSelectElement && t.dataset.pickedWithPointer && !t.closest("dialog")) {
      delete t.dataset.pickedWithPointer;
      queueMicrotask(() => t.blur());
    }
  }, true);

  // While typing in a field, show a hint that Esc gets back to shortcuts.
  const updateTyping = () => {
    const el = document.activeElement;
    document.body.classList.toggle("is-typing", isTyping(el) && el.tagName !== "SELECT" && !el.closest("dialog"));
  };
  document.addEventListener("focusin", updateTyping);
  document.addEventListener("focusout", () => setTimeout(updateTyping));

  document.addEventListener("keydown", (event) => {
    const handled = event.defaultPrevented;
    // On a Mac, an Esc the page doesn't claim also takes the browser out of
    // full screen (Safari). So every Esc is claimed here, and dialogs, which
    // the browser would have closed, are closed by us. Not while the page
    // itself went full screen (Grades, class check): there Esc leaves that.
    const claimed = event.key === "Escape" && isMac && !event.isComposing && !document.fullscreenElement && !document.webkitFullscreenElement;
    if (claimed) event.preventDefault();
    const closeDialog = () => {
      const dialog = claimed && !handled && !event.repeat ? dialogForEscape(event) : null;
      if (dialog) escapeDialog(dialog);
    };
    // Don't steal keys while the user is typing in a field, except Esc,
    // which leaves the field so shortcuts work again.
    // Also leave keys alone while a dialog is open (it handles its own, like Esc).
    if (isTyping(event.target)) {
      if (event.key === "Escape" && !event.target.closest("dialog")) event.target.blur();
      else closeDialog();
      return;
    }
    // The tour's popup (dialog.tour-box) doesn't count: it sits beside the
    // page, so the shortcuts it mentions work while it's open. Its own keys
    // (→ ← Esc, and Enter or Space on its buttons) stay with it.
    if (document.querySelector("dialog[open]:not(.tour-box)")) return closeDialog();
    // A key pressed inside a dialog belongs to it, even if the dialog just closed.
    if (event.target instanceof Element && event.target.closest("dialog:not(.tour-box)")) return;
    if (handled) return;
    if (event.target instanceof Element && event.target.closest(".tour-box") && ["Enter", " "].includes(event.key)) return;
    if (event.repeat) return;

    const name = keyName(event);
    const matches = [...shortcuts.values()].filter((s) => isActive(s) && keyFor(s.id) === name);
    const match = matches.find((s) => s.scope !== "global") ?? matches[0];
    if (match) {
      event.preventDefault();
      match.action();
    }
  });
}
