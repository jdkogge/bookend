// The toolbar row under the tabs: quick actions for the current page,
// each showing its shortcut key.
// A small status area announces messages (also read by screen readers).

import { h, keyCaps, fill, keyed } from "./dom.js";
import { keyFor } from "./keyboard.js";

// Shown (by CSS) only while the cursor is in a text field.
const typingHint = () => h("p", { class: "typing-hint muted small" }, "Typing · ", keyCaps("Escape"), " to use shortcuts");

const status = h("p", { class: "toolbar-status muted", role: "status" });

// Messages can name shortcuts as {key:id} (see keyed() in dom.js); they
// show as bordered keys.
export function announce(message) {
  fill(status, keyed(message));
  // Pages that hide the toolbar can show the message elsewhere.
  document.dispatchEvent(new CustomEvent("announce", { detail: message }));
}

// When a shortcut (or button) can't do anything yet, say why in the
// toolbar row instead of doing nothing, e.g. "No jobs yet. Add them in
// Setup → Jobs."
export function cantDo(message) {
  announce(message);
  return false;
}

// actions: [{ id, label }] — ids match registered shortcuts.
// Each action's click runs the same thing as its shortcut.
// Actions marked `toolbar: false` (like arrow keys) only appear in the ? cheat sheet.
export function renderToolbar(allActions, runAction) {
  status.textContent = "";
  const actions = allActions.filter((action) => action.toolbar !== false);
  const button = (action) => {
    const key = keyFor(action.id);
    // Private actions (Export grades…) hide in student view (see student-view.js).
    return h("button", { type: "button", class: action.private ? "private" : null, "data-action": action.id, onclick: () => runAction(action.id) }, action.label, key ? [" ", keyCaps(key)] : null);
  };
  // Esc actions (Back) always come first, at the left of the row under
  // the app's name, in the same place on every page, so the way out is
  // easy to find.
  const isEscape = (action) => keyFor(action.id) === "Escape";
  const main = actions.filter((action) => !isEscape(action)).map(button);
  const escape = actions.filter(isEscape).map(button);
  // A page with no actions gets no toolbar row, but keeps the status
  // area so messages can still be announced.
  return h(
    "div",
    { class: actions.length ? "toolbar" : "toolbar toolbar-empty" },
    escape.length ? h("div", { class: "toolbar-actions toolbar-escape" }, escape) : null,
    h("div", { class: "toolbar-actions" }, main),
    status,
    typingHint(),
  );
}
