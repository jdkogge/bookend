// The ? cheat sheet: the shortcuts for this page, in small groups, then the
// ones that work everywhere. It's rebuilt each time it opens, so it always
// shows the current keys.
//
// Each page describes its groups (page.cheatSheet), e.g.
//   [{ title: "Grading", rows: [
//       { ids: ["grades-up", "grades-down"], text: "Previous / next student" },
//       { keys: "0–9", text: "Set the level" },   // keys shown as written
//   ] }]
// Rows with several ids show their keys on one line. A shortcut a page doesn't
// mention still appears, under "More", so nothing goes missing.
// Keep the words few: the sheet is for a quick look (a test checks).

import { h, keyCaps, keyed, fill } from "./dom.js";
import { activeShortcuts, getActiveScope, displayKeys } from "./keyboard.js";

let dialog = null;
const layouts = new Map(); // page path -> { title, sections }
let everywhere = [];

export function setCheatSheetLayout(scope, title, sections) {
  layouts.set(scope, { title, sections });
}

export function setEverywhereLayout(sections) {
  everywhere = sections;
}

// Several keys on one line. Shared modifiers are shown once:
// Shift+↑ and Shift+↓ become "Shift ↑ ↓".
function keysFor(keys) {
  const parts = keys.filter(Boolean).map((k) => k.split("+"));
  if (!parts.length) return h("span", { class: "muted" }, "none");
  const prefix = parts[0].slice(0, -1).join("+");
  const shared = parts.every((p) => p.slice(0, -1).join("+") === prefix);
  const span = h("span", { class: "keys" });
  const add = (label) => {
    if (span.childNodes.length) span.append(" ");
    span.append(h("kbd", {}, label));
  };
  if (shared && parts.length > 1) {
    if (prefix) displayKeys(prefix).forEach(add);
    parts.forEach((p) => displayKeys(p[p.length - 1]).forEach(add));
  } else {
    keys.forEach((k, i) => {
      if (i > 0) span.append(" / ");
      span.append(keyCaps(k));
    });
  }
  return span;
}

function section(title, rows) {
  if (!rows.length) return null;
  return h(
    "section",
    { class: "shortcut-group" },
    title ? h("h4", { class: "label" }, title) : null,
    h(
      "dl",
      { class: "shortcut-list" },
      rows.flatMap((r) => [h("dt", {}, r.keys), h("dd", {}, keyed(r.text))]),
    ),
  );
}

// Turn a layout into sections, using the shortcuts that work right now.
function build(sections, available, used) {
  const byId = new Map(available.map((s) => [s.id, s]));
  return sections.map((sec) => {
    const rows = [];
    for (const row of sec.rows) {
      if (row.keys) {
        rows.push({ keys: h("span", { class: "keys" }, h("kbd", {}, row.keys)), text: row.text });
        row.covers?.forEach((id) => used.add(id));
        continue;
      }
      const found = row.ids.map((id) => byId.get(id)).filter(Boolean);
      if (!found.length) continue;
      found.forEach((s) => used.add(s.id));
      rows.push({ keys: keysFor(found.map((s) => s.key)), text: row.text ?? found[0].description });
    }
    return section(sec.title, rows);
  });
}

export function openCheatSheet() {
  if (!dialog) {
    dialog = h("dialog", { id: "cheatsheet", class: "cheatsheet", "aria-labelledby": "cheatsheet-title" });
    // Click on the dark backdrop closes it, like Esc.
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    document.body.append(dialog);
  }

  const scope = getActiveScope();
  const pageShortcuts = activeShortcuts().filter((s) => s.scope === scope);
  const globalShortcuts = activeShortcuts().filter((s) => s.scope === "global");
  const used = new Set();
  const layout = layouts.get(scope);

  const pageSections = layout ? build(layout.sections, pageShortcuts, used) : [];
  const leftover = pageShortcuts.filter((s) => !used.has(s.id) && !s.hidden);
  pageSections.push(section(layout ? "More" : "This page", leftover.map((s) => ({ keys: keysFor([s.key]), text: s.description }))));

  const globalSections = build(everywhere, globalShortcuts, used);
  const globalLeft = globalShortcuts.filter((s) => !used.has(s.id) && !s.hidden);
  globalSections.push(section("More", globalLeft.map((s) => ({ keys: keysFor([s.key]), text: s.description }))));

  const pagePart = pageSections.some(Boolean)
    ? h("div", { class: "cheat-part" }, h("div", { class: "cheat-columns" }, pageSections))
    : null;

  fill(
    dialog,
    h(
      "div",
      { class: "dialog-header" },
      h("h2", { id: "cheatsheet-title" }, layout && pagePart ? `Keyboard shortcuts · ${layout.title}` : "Keyboard shortcuts"),
      h("button", { type: "button", onclick: () => dialog.close() }, "Close ", h("kbd", {}, "Esc")),
    ),
    pagePart,
    h("div", { class: "cheat-part" }, h("h3", { class: "cheat-heading" }, "Everywhere"), h("div", { class: "cheat-columns" }, globalSections)),
    h("p", { class: "muted small" }, keyed("One-letter keys work when you’re not typing in a box. Press {key:Escape} to leave a box.")),
  );
  dialog.showModal();
}
