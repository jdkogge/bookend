// Collapsible sections: a header row you click to show or hide what's under
// it. Which ones are open is remembered on this computer.
//
//   makeCollapsible(section, { description })   a <section> with an <h2>
//   disclosure({ id, label, content })          a smaller one inside a section
//
// Both give the element open() / close() / isOpen(), so links and
// "Expand all" can open them.

import { h } from "./dom.js";

const STORE_KEY = "openSections"; // this computer only

function loadOpen() {
  try {
    return new Set(JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

function remember(id, open) {
  const ids = loadOpen();
  if (open) ids.add(id);
  else ids.delete(id);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify([...ids]));
  } catch {
    // not remembered; still works
  }
}

// The shared part: a toggle button that shows/hides `body`.
function wire(element, id, button, body) {
  let open = loadOpen().has(id); // closed unless opened before
  const set = (next, { save = true } = {}) => {
    open = next;
    body.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    element.classList.toggle("is-collapsed", !open);
    if (save) remember(id, open);
  };
  button.addEventListener("click", () => set(!open));
  set(open, { save: false });
  element.open = () => set(true);
  element.close = () => set(false);
  element.isOpen = () => open;
  return element;
}

// Turn a settings-style section (<section> > <h2> + content) into a
// collapsible one. The heading's own children (and any element code keeps a
// reference to, like a title <span>) are moved into the button, not copied.
export function makeCollapsible(section, { glyph = "", description = "" } = {}) {
  const heading = section.querySelector(":scope > h2");
  const id = section.id;
  const body = h("div", { class: "collapsible-body", id: `${id}-body` });
  for (const child of [...section.childNodes]) if (child !== heading) body.append(child);
  const button = h(
    "button",
    { type: "button", class: "collapsible-toggle", "aria-controls": body.id },
    h("span", { class: "collapsible-caret", "aria-hidden": "true" }),
    glyph ? h("span", { class: "collapsible-glyph", "aria-hidden": "true" }, glyph) : null,
    h("span", { class: "collapsible-title", id: `${id}-title` }, ...heading.childNodes),
    description ? h("span", { class: "collapsible-description muted small" }, description) : null,
  );
  heading.append(button);
  section.classList.add("collapsible");
  section.setAttribute("aria-labelledby", `${id}-title`); // named by its title alone
  section.append(h("div", { class: "collapsible-head" }, heading), body);
  return wire(section, id, button, body);
}

// A smaller collapsible part inside a section (e.g. the standards list).
export function disclosure({ id, label, content, headingLevel = 3 }) {
  const body = h("div", { class: "disclosure-body", id: `${id}-body` }, content);
  const labelSpan = h("span", { class: "disclosure-label" }, label);
  const button = h(
    "button",
    { type: "button", class: "collapsible-toggle disclosure-toggle", "aria-controls": body.id },
    h("span", { class: "collapsible-caret", "aria-hidden": "true" }),
    labelSpan,
  );
  const element = h("div", { class: "disclosure", id }, h(`h${headingLevel}`, { class: "disclosure-heading" }, button), body);
  wire(element, id, button, body);
  element.setLabel = (text) => (labelSpan.textContent = text);
  return element;
}
