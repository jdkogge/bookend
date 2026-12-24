// "Choose date…" on Teach: the window "Other days and past scripts".
// Choose any class and any day it meets, past or future. Three columns
// on one grid, each with its heading on the same line:
//
//   CLASS      │ ‹ › Nov 30 – Dec 18  Apr 5 – Apr 23 │ PAST SCRIPTS
//   ● 3A       │ two months; days it meets are       │ Dec 10 · Coils
//   ○ 4B       │ buttons, • has a script             │ Dec 8 · Wedging
//   ──────────────────────────────────────────────────────────────
//   ● meeting now · • has a script · keys                  Cancel
//
// Classes meeting now (in their stretch of meetings today; a weekend
// inside a rotation counts) are ● in the accent color, the rest ○. The
// class's stretches of meetings (rotations) are buttons that turn the
// calendar to them; the one shown is filled in. Clicking a day or a past
// script goes there. Teach's keys work here with the same meaning, as
// the teacher has set them: previous / next class picks another class,
// this class's previous / next meeting turns to its previous / next
// stretch of meetings.
//
//   const spot = await openGoToDay({ classes, schedule, classId, date, scriptsFor });
//     scriptsFor(classId, dates) -> Map(date -> [script title]), for the dots
//   // { classId, date }, or null if cancelled

import { h, fill, keyed } from "../../ui/dom.js";
import { keyName, keyFor } from "../../ui/keyboard.js";
import { classLabel } from "../../data/classes.js";
import { addDays, formatRange, formatShort, todayIso } from "../../data/dates.js";
import { meetingRuns } from "../../data/availability.js";
import { meetsOn } from "../../data/scheduling.js";
import { classCalendar, monthOf, addMonths, monthDays } from "./class-calendar.js";

export function openGoToDay({ classes, schedule, classId, date, scriptsFor }) {
  return new Promise((resolve) => {
    let id = classId;
    let month = null; // the first of the two months shown
    let runs = [];
    let runAt = -1; // which stretch of meetings the calendar shows
    let result = null;
    const go = (d) => {
      result = { classId: id, date: d };
      dialog.close();
    };

    const today = todayIso();
    const from = schedule.settings.yearStart || addDays(today, -200);
    const runsOf = new Map(classes.map((c) => [c.id, meetingRuns(c.id, schedule, from)]));
    const active = new Set(classes.filter((c) => runsOf.get(c.id).some((r) => r.start <= today && today <= r.end)).map((c) => c.id));
    const severalRuns = classes.some((c) => runsOf.get(c.id).length > 1);

    // ── Class column ──
    const classButtons = classes.map((c) =>
      h(
        "button",
        {
          type: "button",
          class: `go-to-class${active.has(c.id) ? " active" : ""}`,
          "aria-pressed": String(c.id === id),
          onclick: () => chooseClass(c.id),
        },
        h("span", { class: "go-to-mark", "aria-hidden": "true" }, active.has(c.id) ? "●" : "○"),
        classLabel(c),
        active.has(c.id) ? h("span", { class: "visually-hidden" }, ", meeting now") : null,
      ),
    );
    function chooseClass(next) {
      id = next;
      classButtons.forEach((b, i) => b.setAttribute("aria-pressed", String(classes[i].id === id)));
      showClass();
    }

    const calendarBox = h("div", { class: "go-to-calendar" });
    const pastList = h("div", { class: "go-to-past" });

    // Starts the calendar at the class's stretch of meetings nearest the day on screen.
    function showClass() {
      runs = runsOf.get(id) ?? meetingRuns(id, schedule, from);
      const daysAway = (r) => (date < r.start ? Date.parse(r.start) - Date.parse(date) : date > r.end ? Date.parse(date) - Date.parse(r.end) : 0);
      const nearest = [...runs].sort((a, b) => daysAway(a) - daysAway(b))[0];
      month = monthOf(!nearest || daysAway(nearest) === 0 ? date : date < nearest.start ? nearest.start : nearest.end);
      runAt = runs.indexOf(nearest);
      // Past scripts, newest first (today counts as past).
      const past = runs.flatMap((r) => r.days).filter((d) => d <= today);
      const ready = [...scriptsFor(id, past)].sort(([a], [b]) => b.localeCompare(a));
      fill(
        pastList,
        ready.length
          ? h(
              "ul",
              { class: "go-to-past-list", "aria-labelledby": "go-to-past-title" },
              ready.map(([d, [title]]) =>
                h("li", {}, h("button", { type: "button", class: "go-to-past-item", onclick: () => go(d) }, h("span", { class: "num" }, formatShort(d)), " · ", title)),
              ),
            )
          : h("p", { class: "muted small" }, "None yet."),
      );
      draw();
    }
    function showRun(i) {
      runAt = i;
      showMonth(monthOf(runs[i].start));
    }
    function showMonth(m) {
      month = m;
      draw();
    }
    // The calendar, with the class's stretches of meetings after ‹ ›
    // (only when there are several: a class meeting all year has one).
    function draw() {
      const focused = document.activeElement?.closest(".cc-nav") ? document.activeElement.getAttribute("aria-label") : null;
      const runButtons =
        runs.length > 1
          ? h(
              "span",
              { class: "go-to-runs", role: "group", "aria-label": "Stretches of meetings" },
              runs.map((r, i) =>
                h("button", { type: "button", class: "small-button num go-to-run", "aria-label": formatRange(r.start, r.end), "aria-pressed": String(i === runAt), onclick: () => showRun(i) }, formatRange(r.start, r.end)),
              ),
            )
          : runs.length
            ? null
            : h("span", { class: "muted small" }, "No meetings this school year. Class schedules are in Setup.");
      fill(
        calendarBox,
        classCalendar({
          classId: id,
          schedule,
          busy: scriptsFor(id, [...monthDays(month), ...monthDays(addMonths(month, 1))]),
          span: id === classId ? [date] : [],
          month,
          meets: meetsOn, // sub days too: the sub may teach from the script
          words: { span: "on screen", busy: "has a script", none: "No script yet" },
          extra: runButtons ?? h("span", {}),
          onPick: go,
          onMonth: showMonth,
        }),
      );
      if (focused) calendarBox.querySelector(`[aria-label="${focused}"]`)?.focus();
    }

    const cancel = h("button", { type: "button", onclick: () => dialog.close() }, "Cancel");
    const dialog = h(
      "dialog",
      { class: "go-to-dialog", "aria-labelledby": "go-to-title" },
      h("h2", { id: "go-to-title" }, "Other days and past scripts"),
      h(
        "div",
        { class: "go-to-grid" },
        // Each column's first line is its heading, level with the calendar's ‹ › row.
        h("div", {}, h("h3", { class: "label go-to-head", id: "go-to-class-label" }, "Class"), h("div", { class: "go-to-classes", role: "group", "aria-labelledby": "go-to-class-label" }, classButtons)),
        calendarBox,
        h("div", {}, h("h3", { class: "label go-to-head", id: "go-to-past-title" }, "Past scripts"), pastList),
      ),
      h(
        "div",
        { class: "go-to-foot" },
        h(
          "p",
          { class: "muted small" },
          active.size ? [h("span", { class: "go-to-active-key", "aria-hidden": "true" }, "●"), " meeting now · "] : null,
          "• has a script · ",
          keyed("{key:teach-prev-class} {key:teach-next-class} class"),
          severalRuns ? keyed(" · {key:teach-prev-meeting} {key:teach-next-meeting} rotation") : null,
        ),
        cancel,
      ),
    );
    // Teach's arrow keys, as the teacher has set them.
    dialog.addEventListener("keydown", (event) => {
      const key = keyName(event);
      const step = { [keyFor("teach-prev-class")]: ["class", -1], [keyFor("teach-next-class")]: ["class", 1], [keyFor("teach-prev-meeting")]: ["run", -1], [keyFor("teach-next-meeting")]: ["run", 1] }[key];
      if (!step) return;
      event.preventDefault();
      const [what, by] = step;
      if (what === "class") {
        const i = classes.findIndex((c) => c.id === id) + by;
        if (classes[i]) {
          chooseClass(classes[i].id);
          classButtons[i].focus();
        }
      } else if (runs[runAt + by]) showRun(runAt + by);
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });
    showClass();
    document.body.append(dialog);
    dialog.showModal();
    classButtons[Math.max(0, classes.findIndex((c) => c.id === id))].focus();
  });
}
