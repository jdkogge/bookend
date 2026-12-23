// App start: draw the header, show the right page, set up shortcuts.
//
// Pages are chosen by the part of the address after "#", for example
// #/calendar. This works on any simple web host with no server setup.
//
// Each page (in src/views) describes:
//   path, title, glyph, shortcut   for its tab
//   actions                        toolbar buttons, each with a shortcut
//   render({ showDetail, setPanels })       returns what goes in the left panel,
//                                  main view, and right panel

import "./styles/theme.css";
import "./styles/base.css";

import { h, fill } from "./ui/dom.js";
import { initTheme, toggleTheme } from "./ui/theme.js";
import { initKeyboard, registerShortcut, setActiveScope } from "./ui/keyboard.js";
import { openCheatSheet } from "./ui/cheatsheet.js";
import { renderHeader, markCurrentPage } from "./ui/header.js";
import { setTabPages } from "./ui/page-order.js";
import { renderToolbar } from "./ui/toolbar.js";
import { createWorkspace } from "./ui/layout.js";
import { goTo, onNavigate } from "./ui/navigate.js";
import { createBackupReminder } from "./ui/backup-reminder.js";
import { createUpdateNotice } from "./ui/offline.js";
import { requestPersistentStorage } from "./data/db.js";
import { emptyOldTrash } from "./data/trash.js";
import { loadTargetWords } from "./data/target-words.js";
import { createProblemNotices } from "./ui/problems.js";
import { exportWorkspace } from "./data/backup.js";
import { openManageStorage } from "./views/parts/storage-dialog.js";
import { undoNow, redoNow } from "./ui/undo-buttons.js";
import { isMac } from "./ui/selection.js";
import { initDropdowns } from "./ui/dropdown.js";
import { initTabSync } from "./ui/other-tabs.js";
import { isStudentView, toggleStudentView, hiddenInStudentView } from "./ui/student-view.js";
import { calendarPage } from "./views/calendar.js";
import { classworkPage } from "./views/classwork.js";
import { teachPage } from "./views/teach.js";
import { classesPage } from "./views/classes.js";
import { gradesPage } from "./views/grades.js";
import { dataPage } from "./views/data.js";
import { settingsPage } from "./views/settings.js";
import { welcomePage, maybeWelcome } from "./views/welcome.js";
import { maybePageTour } from "./ui/tour.js";
import { aboutPage, isPhone, showPhonePage } from "./views/about.js";
import { licensesPage } from "./views/licenses.js";
import { setCheatSheetLayout, setEverywhereLayout } from "./ui/cheatsheet.js";

const tabs = [calendarPage, teachPage, classworkPage, classesPage, gradesPage, dataPage];
const pages = [...tabs, settingsPage, welcomePage, aboutPage, licensesPage];
const defaultPage = calendarPage;
setTabPages(tabs); // the teacher can reorder them (ui/page-order.js)

let workspace = null; // the current page's panels, if it has them
let currentPath = null; // the page being shown

// ── Shortcuts ──────────────────────────────
registerShortcut({ id: "cheatsheet", key: "?", description: "Show keyboard shortcuts", action: openCheatSheet });
registerShortcut({ id: "student-view", key: "Shift+X", description: "Student view on/off (hides grades and each student’s data)", action: toggleStudentView });
registerShortcut({ id: "theme", key: "Shift+T", description: "Switch light/dark theme", action: toggleTheme });
registerShortcut({ id: "backup", key: "Shift+B", description: "Back up now (export everything)", action: exportWorkspace });
registerShortcut({ id: "manage-storage", key: "Shift+U", description: "Manage storage (clear out large scans)", action: openManageStorage });
// Undo/redo app changes (inside a text box, the browser undoes typing instead).
registerShortcut({ id: "undo", key: isMac ? "Meta+z" : "Ctrl+z", description: "Undo the last change", action: undoNow });
registerShortcut({ id: "redo", key: isMac ? "Meta+Shift+Z" : "Ctrl+y", description: "Redo", action: redoNow });
if (!isMac) registerShortcut({ id: "redo-2", key: "Ctrl+Shift+Z", description: "Redo", action: redoNow, hidden: true });
registerShortcut({
  id: "toggle-left",
  key: "[",
  group: "Panels",
  description: "Hide or show the left panel",
  action: () => workspace?.togglePanel("left"),
});
registerShortcut({
  id: "toggle-right",
  key: "]",
  group: "Panels",
  description: "Hide or show the right panel",
  action: () => workspace?.togglePanel("right"),
});

// How the ? sheet groups the shortcuts that work on every page.
setEverywhereLayout([
  { title: "Go to", rows: pages.filter((p) => p.shortcut).map((p) => ({ ids: [`go-${p.path}`], text: p.title })) },
  {
    title: "General",
    rows: [
      { ids: ["undo", "redo"], text: "Undo / redo" },
      { ids: ["cheatsheet"], text: "This list of shortcuts" },
      { ids: ["student-view"], text: "Student view on / off" },
      { ids: ["theme"], text: "Light / dark theme" },
      { ids: ["backup"], text: "Back up now" },
      { ids: ["manage-storage"], text: "Manage storage" },
    ],
  },
  { title: "Panels", rows: [{ ids: ["toggle-left", "toggle-right"], text: "Hide or show the left / right panel" }] },
]);

for (const page of pages) {
  setCheatSheetLayout(page.path, `On this page: ${page.title}`, page.cheatSheet ?? []);
  if (page.shortcut) {
    registerShortcut({
      id: `go-${page.path}`,
      key: page.shortcut,
      group: "Go to",
      description: page.title,
      action: () => (page.private && isStudentView() ? hiddenInStudentView() : goTo(page.path)),
    });
  }
  for (const action of page.actions) {
    registerShortcut({
      id: action.id,
      key: action.key,
      group: page.title,
      scope: page.path,
      description: action.description,
      hidden: action.hidden,
      // Actions marked private (like Export grades) say why they can't
      // run in student view (their toolbar buttons hide).
      action: action.private ? () => (isStudentView() ? hiddenInStudentView() : action.run()) : action.run,
    });
  }
}

// ── Layout ─────────────────────────────────
const toolbarSlot = h("div", { class: "toolbar-slot" });
const main = h("main", { id: "main", tabindex: "-1" });
document
  .getElementById("app")
  .append(renderHeader(settingsPage), toolbarSlot, ...createProblemNotices(), createUpdateNotice(), createBackupReminder(), main);

// Ask the browser not to clear our data when space is low.
requestPersistentStorage().catch(() => {});

// Scroll to a section of the page, e.g. #/settings/bell-schedule.
function showSection(id) {
  const target = id && document.getElementById(id);
  if (!target) return;
  // Collapsed settings sections (around or at the target) open.
  for (let el = target; el; el = el.parentElement) if (typeof el.open === "function") el.open();
  target.scrollIntoView({ block: "start" });
  const toggle = target.querySelector(".collapsible-toggle");
  if (toggle) {
    toggle.focus({ preventScroll: true });
    return;
  }
  const heading = target.querySelector("h2");
  heading?.setAttribute("tabindex", "-1");
  heading?.focus({ preventScroll: true });
}

function showPage() {
  // "#/settings/bell-schedule" -> page "settings", section "bell-schedule"
  const [path, section] = location.hash.replace(/^#\/?/, "").split("/");
  let page = pages.find((p) => p.path === path || p.aliases?.includes(path)) ?? defaultPage;
  // A private page (Grades) can't open in student view: Calendar instead.
  if (page.private && isStudentView()) {
    page = defaultPage;
    if (location.hash !== `#/${page.path}`) history.replaceState(null, "", `#/${page.path}`);
    queueMicrotask(hiddenInStudentView);
  }
  if (page.path === currentPath) {
    showSection(section); // same page: just move to the section
    return;
  }
  currentPath = page.path;
  setActiveScope(page.path);
  document.body.dataset.page = page.path; // lets CSS style one page (e.g. Grades)

  const runAction = (id) => {
    const action = page.actions.find((a) => a.id === id);
    if (action?.private && isStudentView()) return hiddenInStudentView();
    action?.run();
  };
  fill(toolbarSlot, renderToolbar(page.actions, runAction));

  // showDetail is passed to the page before its workspace exists, so it
  // looks it up when it's actually called. It reaches only this page's own
  // panels: a page that is still loading after you leave it can't write
  // into the next page's.
  let own = null;
  const parts = page.render({ showDetail: (content) => own?.showDetail(content), setPanels: (use) => own?.setPanels(use) });
  if (parts.left || parts.right) {
    workspace = own = createWorkspace(page.path, parts);
    fill(main, workspace.element);
  } else {
    workspace = null;
    fill(main, h("div", { class: "single-page" }, parts.main));
  }

  markCurrentPage(page.path);
  document.title = `${page.title} · Bookended`;
  maybePageTour(page.title); // the first time this page opens (tour.md)
  // Move focus to the new page so screen readers and Tab start there.
  main.focus({ preventScroll: true });
  if (section) showSection(section);
  else window.scrollTo(0, 0);
}

window.addEventListener("hashchange", showPage);
// Student view on or off: draw the page again, so it shows or hides
// what's private.
document.addEventListener("studentviewchange", () => {
  currentPath = null;
  showPage();
});
onNavigate(showPage);
// Another tab saved something: draw this page again from the database,
// keeping the scroll position (ui/other-tabs.js decides when).
initTabSync(async () => {
  const scroll = window.scrollY;
  await loadTargetWords().catch(() => {});
  document.dispatchEvent(new CustomEvent("datachange", { detail: { store: "all" } }));
  currentPath = null;
  showPage();
  window.scrollTo(0, scroll);
});
initTheme();
initKeyboard();
initDropdowns();
// Labels say "learning targets" or "success criteria" (Setup → Standards),
// so that choice is read before the first page draws. (Storage problems
// are explained elsewhere, so a failed or stuck read just keeps the usual
// words after a moment.)
Promise.race([loadTargetWords(), new Promise((resolve) => setTimeout(resolve, 1500))])
  .catch(() => {})
  .then(() => {
    showPage();
    // A brand-new teacher (an empty app) gets the welcome box, over Calendar.
    // Not over About (someone sent its link wants to read it): its Open
    // Bookended button brings the welcome box. On a phone, it waits for the
    // phone page's Continue anyway.
    if (currentPath !== "about" && !isPhone()) maybeWelcome().catch(() => {});
    showPhonePage();
    emptyOldTrash().catch(() => {}); // Plans → Recently deleted keeps things 30 days
  });
