// The toolbar row under the tabs: quick actions for the current page,
// each showing its shortcut key.
// A small status area announces messages (also read by screen readers).

import { h, keyCaps } from "./dom.js";
import { keyFor } from "./keyboard.js";

// Shown (by CSS) only while the cursor is in a text field.
const typingHint = () => h("p", { class: "typing-hint muted small" }, "Typing · ", keyCaps("Escape"), " to use shortcuts");

const status = h("p", { class: "toolbar-status muted", role: "status" });

export function announce(message) {
  status.textContent = message;
  // Pages that hide the toolbar can show the message elsewhere.
  document.dispatchEvent(new CustomEvent("announce", { detail: message }));
}

// When a shortcut (or button) can't do anything yet, say why, in a box
// that's easy to see near the top of the window (the toolbar's status line
// is easy to miss). E.g. "No jobs yet: add them in Setup → Jobs."
// Screen readers hear it once, from the status area. Goes away after a
// few seconds, or on the next key or click.
const notice = h("div", { class: "cant-do", "aria-hidden": "true", hidden: true });
let noticeTimer = null;
let shownAt = 0;
const hideNotice = (event) => {
  // The key press that showed it is still on its way: ignore it.
  if (event && event.timeStamp <= shownAt) return;
  notice.hidden = true;
  document.removeEventListener("keydown", hideNotice, true);
  document.removeEventListener("pointerdown", hideNotice, true);
};

export function cantDo(message) {
  announce(message);
  notice.textContent = message;
  // In the top layer when a dialog is open, so it shows above it.
  const host = document.querySelector("dialog[open]") ?? document.body;
  if (notice.parentNode !== host) host.append(notice);
  // Just under the header and toolbar (whichever is lower and showing),
  // so it never covers them; at the top in full-screen grading.
  let top = 16;
  if (!document.body.classList.contains("grades-focus")) {
    for (const el of document.querySelectorAll(".app-header, .toolbar")) {
      const r = el.getBoundingClientRect();
      if (r.height > 2) top = Math.max(top, r.bottom + 8);
    }
  }
  notice.style.top = `${Math.round(top)}px`;
  notice.hidden = false;
  shownAt = performance.now();
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(hideNotice, 5000);
  document.addEventListener("keydown", hideNotice, true);
  document.addEventListener("pointerdown", hideNotice, true);
  return false;
}

// actions: [{ id, label }] — ids match registered shortcuts.
// Each action's click runs the same thing as its shortcut.
// Actions marked `toolbar: false` (like arrow keys) only appear in the ? cheat sheet.
export function renderToolbar(allActions, runAction) {
  status.textContent = "";
  const actions = allActions.filter((action) => action.toolbar !== false);
  const buttons = actions.map((action) => {
    const key = keyFor(action.id);
    return h("button", { type: "button", onclick: () => runAction(action.id) }, action.label, key ? [" ", keyCaps(key)] : null);
  });
  // A page with no actions gets no toolbar row, but keeps the status
  // area so messages can still be announced.
  return h("div", { class: actions.length ? "toolbar" : "toolbar toolbar-empty" }, h("div", { class: "toolbar-actions" }, buttons), status, typingHint());
}
