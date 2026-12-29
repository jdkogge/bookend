// Getting started: a checklist for a new teacher, shown the first time
// the app opens. Each item ticks itself off as things are set up.

import { toursOn, startTour, maybePageTour } from "../ui/tour.js";
import { h, keyed, whileConnected, fill } from "../ui/dom.js";
import { goTo } from "../ui/navigate.js";
import { getSetting, getAll } from "../data/db.js";
import { loadSchedule, scheduleWords } from "../data/schedule.js";
import { editScheduleSettings } from "./schedule-settings.js";
import { cloudFolderTip } from "../ui/cloud-tip.js";
import { DONATE_URL, donateLink } from "../ui/donate.js";

function item(done, title, detail, action) {
  return h(
    "li",
    { class: done ? "check-item done" : "check-item" },
    h("span", { class: "check-mark", "aria-hidden": "true" }, done ? "✓" : "○"),
    h(
      "div",
      {},
      h("p", { class: "check-title" }, title, h("span", { class: "visually-hidden" }, done ? " (done)" : " (to do)")),
      detail ? h("p", { class: "muted small" }, detail) : null,
      action,
    ),
  );
}

const link = (href, text) => h("a", { href }, text);

// The welcome box: opens once on a computer where the app is empty (the
// first visit, over Calendar, or after Start over). Remembered in localStorage
// "welcomeSeen", which Start over removes.
export async function maybeWelcome() {
  try {
    if (localStorage.getItem("welcomeSeen")) return;
  } catch {
    return;
  }
  if (!(await shouldShowWelcome())) return;
  openWelcome();
}

function openWelcome() {
  const choose = (where) => {
    try {
      localStorage.setItem("welcomeSeen", "1");
    } catch {
      // fine
    }
    dialog.close();
    if (where) goTo(where);
  };
  const start = h("button", { type: "button", class: "button-strong", onclick: () => choose("welcome") }, "Start setup");
  // Look around first: the app tour (if tours are on), then this page's.
  const lookAround = () => {
    choose(null);
    if (!toursOn()) return;
    const page = document.title.split(" ·")[0];
    startTour("App", { then: () => maybePageTour(page) });
  };
  const dialog = h(
    "dialog",
    { class: "welcome-dialog", "aria-labelledby": "welcome-title" },
    h("h2", { id: "welcome-title" }, "Welcome to Bookended"),
    h(
      "ul",
      { class: "welcome-list" },
      // "\uFE0E" asks for the plain text glyph, never a color emoji.
      [
        ["✎", "Plan classwork, quickly grade student work, and see smart insights on how each student is doing."],
        ["⚙", "Setup takes about ten minutes: your school year, bell schedule, classes, and rosters. The rest can wait."],
        ["▣", "Everything stays in this browser on this computer: there’s no account, and nothing is sent anywhere. Another computer or browser starts empty: load a backup there to move your work."],
      ].map(([glyph, text]) => h("li", {}, h("span", { class: "welcome-glyph", "aria-hidden": "true" }, glyph + "\uFE0E"), h("span", {}, text))),
    ),
    h(
      "p",
      { class: "welcome-note" },
      h("a", { href: "#/about", onclick: () => choose(null) }, "About Bookended"),
      ": who made it, how your data is kept private, and the source code. It’s always in the header.",
    ),
    DONATE_URL ? h("p", { class: "welcome-box" }, "Bookended is 100% free and open-source. If you find it helpful, consider ", donateLink("buying me a coffee"), ". Thanks!") : null,
    h("p", { class: "muted small" }, keyed("Press {key:cheatsheet} any time to see the keyboard shortcuts.")),
    h(
      "div",
      { class: "dialog-actions" },
      h("button", { type: "button", onclick: () => lookAround() }, "Look around first"),
      h("button", { type: "button", onclick: () => choose("settings/backup") }, "Load a backup or setup file"),
      start,
    ),
  );
  dialog.addEventListener("cancel", () => choose(null)); // Esc
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  start.focus({ preventScroll: true });
  dialog.scrollTop = 0; // on a small screen, open at the title
}

export async function shouldShowWelcome() {
  const [classes, periods] = await Promise.all([getAll("classes"), getAll("periods")]);
  return !classes.length && !periods.length;
}

function welcomeContent() {
  const needed = h("ol", { class: "checklist" });
  const later = h("ol", { class: "checklist" });
  const list = h("div", {}, h("h3", { class: "label" }, "To start"), needed, h("h3", { class: "label checklist-later" }, "When you’re ready"), later);

  async function refresh() {
    const [schedule, classes, standards, lastBackupAt, grading] = await Promise.all([loadSchedule(), getAll("classes"), getAll("standards"), getSetting("lastBackupAt"), getSetting("grading")]);
    const { settings, periods, groups, noSchoolDays, terms } = schedule;
    const words = scheduleWords(settings.kind);
    fill(needed,
      item(
        Boolean(settings.yearStart && settings.yearEnd),
        "School year and schedule",
        "Your first and last day, and how your schedule works: the same classes every day, A/B days or a block schedule, or rotations.",
        h("button", { type: "button", onclick: () => editScheduleSettings(settings) }, "Set school year and schedule"),
      ),
      item(periods.length > 0, "Bell schedule", "Your periods and their times.", link("#/settings/bell-schedule", "Add periods")),
      item(classes.length > 0, "Classes", "Add each class you teach, then type or paste its roster.", link("#/classes", "Go to Students")),
      item(
        groups.length > 0,
        words.groups,
        settings.kind === "rotations"
          ? "Which classes come together, and in which period, for each rotation."
          : "Which class you teach in each period.",
        link("#/settings/rotation-groups", `Set up ${words.groups.toLowerCase()}`),
      ),
    );
    fill(later,
      item(
        noSchoolDays.length > 0 || terms.length > 0,
        "No-school days and grading periods",
        "These make the calendar and student-day counts right.",
        link("#/settings/no-school", "Add no-school days"),
      ),
      item(
        standards.length > 0,
        "Standards",
        "Add the free arts anchor standards, or import your state’s or district’s standards for any subject.",
        link("#/settings/standards", "Set up standards"),
      ),
      item(
        Boolean(grading),
        "Grading options",
        "What missing work counts as, and a minimum score. The usual rules work for most teachers.",
        link("#/settings/grading", "Check grading options"),
      ),
      item(
        Boolean(lastBackupAt),
        "A cloud folder for backups and scans",
        null,
        [cloudFolderTip({ lead: false }), h("p", { class: "small" }, "Then make your first backup and save it there: ", link("#/settings/backup", "Back up"), ".")],
      ),
    );
  }
  whileConnected(list, "datachange", refresh);
  whileConnected(list, "settingschange", refresh);
  refresh();
  return list;
}

export const welcomePage = {
  path: "welcome",
  title: "Getting started",
  actions: [],
  render: () => ({
    main: h(
      "div",
      {},
      h("h1", {}, "Getting started"),
      h(
        "p",
        {},
        "Bookended helps you plan lessons and assessments, grade student work, and see class data. ",
        "Everything stays in this browser on this computer: nothing is sent anywhere.",
      ),
      h("section", { class: "panel", "aria-labelledby": "checklist-heading" }, h("h2", { class: "visually-hidden", id: "checklist-heading" }, "Set up"), welcomeContent()),
      h(
        "section",
        { class: "panel", "aria-labelledby": "setup-file-heading" },
        h("h2", { class: "label", id: "setup-file-heading" }, "Have a setup file?"),
        h("p", {}, "If someone made a setup file with your schedule, import it instead: ", link("#/settings/backup", "Import a setup file"), "."),
      ),
      h(
        "button",
        {
          type: "button",
          onclick: () => goTo("calendar"),
        },
        "Done for now",
      ),
      h("p", { class: "muted small" }, "You can come back to this list from Setup."),
    ),
  }),
};
