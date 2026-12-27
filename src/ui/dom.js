import { displayKeys, keyFor, escapeDialog } from "./keyboard.js";

// Tiny helper for building page elements without a framework.
//
//   h("p", { class: "muted" }, "Hello")
//   h("button", { onclick: save }, "Save")
//
// Text is always inserted as text (never as HTML), so names and notes
// typed by the user can't break the page.

export function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (name.startsWith("on") && typeof value === "function") {
      element.addEventListener(name.slice(2), value);
    } else if (value === true) {
      element.setAttribute(name, "");
    } else {
      element.setAttribute(name, value);
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : String(child));
  }
  return element;
}

// A one-line box for a name (a student's, a flag's, a class's…). Safari
// offers your Contacts on anything that looks like a name field and ignores
// autocomplete="off" for that, but mostly not on search boxes. So this is a search
// box (class plain-search makes it look like any other box). Esc would empty
// a search box (and in Chrome, not close its dialog); here it keeps the text,
// and closes the dialog it's in as Esc does anywhere else in a dialog.
export function nameBox(attributes = {}) {
  // Safari still offers Contacts when the id or label says "name" (or a big text box
  // sits next to it, like a contact form). A "search" name attribute is one more
  // signal it respects; callers should also keep "name" out of id, label and placeholder.
  const box = h("input", {
    name: "search",
    autocomplete: "off",
    autocorrect: "off",
    ...attributes,
    type: "search",
    class: ["plain-search", attributes.class].filter(Boolean).join(" "),
  });
  box.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    const dialog = box.closest("dialog[open]");
    if (dialog) escapeDialog(dialog);
  });
  return box;
}

// A shortcut id's current key; anything else is already a key name.
function keyOf(idOrKey) {
  return (idOrKey && keyFor(idOrKey)) ?? idOrKey;
}

// Show a shortcut as bordered keys, e.g. <kbd>Shift</kbd><kbd>C</kbd>.
// Takes a shortcut's id ("data-curve": its current key) or a key name.

export function keyCaps(key) {
  const parts = displayKeys(keyOf(key));
  const span = h("span", { class: "keys" });
  parts.forEach((part, i) => {
    if (i > 0) span.append(" ");
    span.append(h("kbd", {}, part));
  });
  return span;
}

// Shortcuts in text: write {key:id} with a shortcut's id ("data-curve"),
// or a key name for keys that aren't shortcuts ({key:Enter}, {key:Escape}).
// They show as the shortcut's current key (customizable), so text never
// goes stale. Never type a shortcut's letter into text.
//   keyed("Press {key:data-curve} to curve.") -> ["Press ", <span.keys>, " to curve."]
//   keyText("data-curve") -> "Shift+C" (for plain text: titles, placeholders)
const KEY_TOKEN = /\{key:([^}]+)\}/g;

export function keyText(idOrKey) {
  return displayKeys(keyOf(idOrKey)).join("+").replace(/⌘\+/g, "⌘");
}

export function keyed(text) {
  if (typeof text !== "string") return text;
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(KEY_TOKEN)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(keyCaps(keyOf(match[1])));
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

// The same text with keys written out, for plain text ("Press Shift+C").
export const keyedText = (text) => (typeof text === "string" ? text.replace(KEY_TOKEN, (_, id) => keyText(id)) : text);

// The choices after a first key (L for color labels, F for flags): each
// number as a bordered key beside its name, with a wide gap between them.
// For announce(): "{key:1} High rigor   {key:2} Non-academic".
export const numberedChoices = (list) => list.map((x, i) => `{key:${i + 1}}\u00a0${x.name}`).join("\u2003 ");

// Listen for an app-wide event only while `element` is on screen.
// Pages are rebuilt when you switch tabs; this stops old pages from
// reacting to events after they're gone.
export function whileConnected(element, eventName, handler) {
  const listener = (event) => {
    if (!element.isConnected) {
      document.removeEventListener(eventName, listener);
      return;
    }
    handler(event);
  };
  document.addEventListener(eventName, listener);
}

// Replace an element's contents. Like the browser's replaceChildren, but
// empty slots (null, false, undefined) are skipped and lists are
// flattened. The browser's own version would show them as the text "null".
export function fill(element, ...children) {
  element.replaceChildren(
    ...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false).map((c) => (c instanceof Node ? c : String(c))),
  );
  return element;
}

// A textarea that grows to show all its text, so nothing long is hidden
// behind a scrollbar or needs dragging open. CSS field-sizing does it where
// the browser has it; elsewhere the height follows the text as it changes
// and when the box's width changes.
export function autoGrow(box) {
  box.classList.add("auto-grow");
  // The browser's gray predicted text counts toward the box's height, so it
  // could add an empty line after a finished sentence. Off in these boxes.
  box.setAttribute("writingsuggestions", "false");
  if (globalThis.CSS?.supports?.("field-sizing", "content")) return box;
  let width = 0;
  const fit = () => {
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
  };
  box.addEventListener("input", fit);
  box.addEventListener("blur", fit);
  new ResizeObserver(() => {
    if (box.clientWidth === width) return;
    width = box.clientWidth;
    fit();
  }).observe(box);
  box.fit = fit; // for code that sets .value
  return box;
}

// A text box that adds or saves one entry (a note in a log, say): Enter
// saves, Shift+Enter starts a new line, like most chat and comment boxes.
// Long autosaving fields (lesson notes, About) keep Enter as a new line.
export function enterSaves(box, save) {
  box.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    save();
  });
}
