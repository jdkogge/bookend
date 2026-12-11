// The top bar: app name, page tabs (glyph above label, in the teacher's
// order: drag a tab to move it, see page-order.js),
// and on the right Undo/Redo, the student view toggle, About, Setup, and
// the shortcuts button. (Light/dark is in Setup → Appearance and on a
// shortcut.)

import { h, fill, keyCaps } from "./dom.js";
import { keyFor } from "./keyboard.js";
import { isStudentView, toggleStudentView } from "./student-view.js";
import { openCheatSheet } from "./cheatsheet.js";
import { createUndoButtons } from "./undo-buttons.js";
import { orderedTabs, moveTabBefore } from "./page-order.js";

let currentPath = null; // the page being shown, to mark its tab again after a move
let dragging = null; // the path of the tab being dragged

// One tab. It can be dragged onto another tab: it lands before that tab
// when dropped on its left half, after it on its right half.
function tabItem(page) {
  const li = h(
    "li",
    // Pages marked private (Students, Grades) hide in student view.
    { class: page.private ? "private" : null },
    h(
      "a",
      { href: `#/${page.path}`, "data-path": page.path, draggable: "true" },
      // "\uFE0E" asks for the plain text glyph, never a color emoji.
      h("span", { class: "tab-glyph", "aria-hidden": "true" }, page.glyph + "\uFE0E"),
      h("span", { class: "tab-label" }, page.title),
    ),
  );
  const side = (e) => {
    const box = li.getBoundingClientRect();
    return e.clientX < box.left + box.width / 2 ? "before" : "after";
  };
  const clearMarks = () => li.classList.remove("drop-before", "drop-after");
  li.addEventListener("dragstart", (e) => {
    dragging = page.path;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", page.path);
    li.classList.add("dragging");
  });
  li.addEventListener("dragend", () => {
    dragging = null;
    li.classList.remove("dragging");
  });
  li.addEventListener("dragover", (e) => {
    if (!dragging || dragging === page.path) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    clearMarks();
    li.classList.add(side(e) === "before" ? "drop-before" : "drop-after");
  });
  li.addEventListener("dragleave", clearMarks);
  li.addEventListener("drop", (e) => {
    clearMarks();
    if (!dragging || dragging === page.path) return;
    e.preventDefault();
    const order = orderedTabs().map((p) => p.path);
    const before = side(e) === "before" ? page.path : (order[order.indexOf(page.path) + 1] ?? null);
    if (before !== dragging) moveTabBefore(dragging, before);
    dragging = null;
  });
  return li;
}

export function renderHeader(settingsPage) {
  const tabList = h("ul", {});
  const drawTabs = () => {
    fill(tabList, orderedTabs().map(tabItem));
    if (currentPath) markCurrentPage(currentPath);
  };
  drawTabs();
  document.addEventListener("taborderchange", drawTabs);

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
      tabList,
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
  currentPath = path;
  for (const link of document.querySelectorAll(".app-header a[data-path]")) {
    if (link.dataset.path === path) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
