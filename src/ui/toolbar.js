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
// Actions side by side with the same `group` (a word, like "Class") share
// one box to save space: "Class ← →", each key its own button. When both
// keys start the same way (Shift+←, Shift+→), the shared part shows once.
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
  const groupBox = (list) => {
    const keys = list.map((a) => keyFor(a.id) ?? "");
    const parts = keys.map((k) => k.split("+"));
    const shared = parts.every((p) => p.length > 1 && p[0] === parts[0][0]) ? parts[0][0] : null;
    return h(
      "span",
      { class: `toolbar-group${list.some((a) => a.private) ? " private" : ""}`, role: "group", "aria-label": list[0].group },
      h("span", { "aria-hidden": "true" }, list[0].group, " "),
      shared ? h("span", { "aria-hidden": "true" }, keyCaps(shared)) : null,
      list.map((a, i) =>
        h(
          "button",
          { type: "button", "data-action": a.id, "aria-label": a.description, title: a.description, onclick: () => runAction(a.id) },
          keys[i] ? keyCaps(shared ? parts[i].slice(1).join("+") : keys[i]) : a.label,
        ),
      ),
    );
  };
  const main = [];
  const rest = actions.filter((action) => !isEscape(action));
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.group) {
      main.push(button(a));
      continue;
    }
    const list = [a];
    while (rest[i + 1]?.group === a.group) list.push(rest[++i]);
    main.push(groupBox(list));
  }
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
