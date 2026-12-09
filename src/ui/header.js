// The top bar: app name, page tabs (glyph above label),
// and on the right Undo/Redo, the student view toggle, About, Setup, and
// the shortcuts button. (Light/dark is in Setup → Appearance and on a
// shortcut.)

import { h, fill, keyCaps } from "./dom.js";
import { keyFor } from "./keyboard.js";
import { isStudentView, toggleStudentView } from "./student-view.js";
import { openCheatSheet } from "./cheatsheet.js";
import { createUndoButtons } from "./undo-buttons.js";

export function renderHeader(tabs, settingsPage) {
  // "○ Student view" when off, "● Student view" when on (pressed).
  const studentButton = h("button", { type: "button", id: "student-view-toggle", class: "student-view-toggle", onclick: toggleStudentView });
  const updateStudentButton = () => {
    const on = isStudentView();
    fill(studentButton, on ? "● " : "○ ", "Student view ", keyCaps(keyFor("student-view")));
    studentButton.setAttribute("aria-pressed", String(on));
    studentButton.title = on ? "Grades, notes, flags and each student’s data are hidden. Click to leave." : "Hide grades, notes, flags and each student’s data, to show this screen to a class";
  };
  updateStudentButton();
  document.addEventListener("studentviewchange", updateStudentButton);

  return h(
    "header",
    { class: "app-header" },
    // The logo and name open Setup.
    h(
      "p",
      { class: "app-title" },
      h("a", { href: `#/${settingsPage.path}`, title: "Open Setup", "aria-label": "Bookended: open Setup" }, h("span", { class: "app-logo", "aria-hidden": "true" }), "Bookended"),
    ),
    h(
      "nav",
      { class: "app-tabs", "aria-label": "Main" },
      h(
        "ul",
        {},
        tabs.map((page) =>
          h(
            "li",
            // Pages marked private (Grades) hide in student view.
            { class: page.private ? "private" : null },
            h(
              "a",
              { href: `#/${page.path}`, "data-path": page.path },
              // "\uFE0E" asks for the plain text glyph, never a color emoji.
              h("span", { class: "tab-glyph", "aria-hidden": "true" }, page.glyph + "\uFE0E"),
              h("span", { class: "tab-label" }, page.title),
            ),
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "header-tools" },
      createUndoButtons(),
      studentButton,
      h("a", { class: "header-link", href: "#/about", "data-path": "about" }, "About"),
      h("a", { class: "header-link", href: `#/${settingsPage.path}`, "data-path": settingsPage.path }, "Setup"),
      h("button", { type: "button", onclick: openCheatSheet }, "Shortcuts ", keyCaps(keyFor("cheatsheet"))),
    ),
  );
}

// Mark the tab (or Setup link) for the page being shown.
export function markCurrentPage(path) {
  for (const link of document.querySelectorAll(".app-header a[data-path]")) {
    if (link.dataset.path === path) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
