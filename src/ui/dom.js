import { displayKeys } from "./keyboard.js";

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

// Show a shortcut as bordered keys, e.g. <kbd>Shift</kbd><kbd>C</kbd>.

export function keyCaps(key) {
  const parts = displayKeys(key);
  const span = h("span", { class: "keys" });
  parts.forEach((part, i) => {
    if (i > 0) span.append(" ");
    span.append(h("kbd", {}, part));
  });
  return span;
}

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
