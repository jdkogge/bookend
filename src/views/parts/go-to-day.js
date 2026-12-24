// "Other days and past scripts" on Teach (opened by clicking the date):
// choose any class and any day it meets, past or future, on a small
// two-month calendar. Classes are buttons; the ones in their stretch of
// meetings now (this rotation, for example) are marked ● in the accent
// color, the rest ○. The class's stretches of meetings are buttons that
// turn the calendar to them, and its past scripts are listed newest
// first beside the calendar. Clicking a day or a script goes there.
// Teach's own keys work here with the same meaning: previous / next
// class (←/→) picks another class, and this class's previous / next
// meeting (Shift+←/→) turns the calendar to its previous / next stretch
// of meetings (another rotation, for example).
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

    const today = todayIso();
    const from = schedule.settings.yearStart || addDays(today, -200);
    // In its stretch of meetings now (weekends inside a rotation count).
    const active = new Set(classes.filter((c) => meetingRuns(c.id, schedule, from).some((r) => r.start <= today && today <= r.end)).map((c) => c.id));
    const classButtons = classes.map((c) =>
      h(
        "button",
        {
          type: "button",
          class: `small-button go-to-class${active.has(c.id) ? " active" : ""}`,
          "aria-pressed": String(c.id === id),
          title: active.has(c.id) ? "Meeting now (this stretch of meetings)" : "Not meeting now",
          onclick: () => chooseClass(c.id),
        },
        h("span", { "aria-hidden": "true" }, active.has(c.id) ? "● " : "○ "),
        classLabel(c),
        active.has(c.id) ? h("span", { class: "visually-hidden" }, ", meeting now") : null,
      ),
    );
    function chooseClass(next) {
      id = next;
      classButtons.forEach((b, i) => b.setAttribute("aria-pressed", String(classes[i].id === id)));
      showClass();
    }
    const pastBox = h("div", { class: "go-to-past" });
    const runsBox = h("div", { class: "go-to-runs" });
    const calendarBox = h("div", {});

    // Starts the calendar at the class's stretch of meetings nearest the day on screen.
    function showClass() {
      runs = meetingRuns(id, schedule, from);
      const daysAway = (r) => (date < r.start ? Date.parse(r.start) - Date.parse(date) : date > r.end ? Date.parse(date) - Date.parse(r.end) : 0);
      const nearest = [...runs].sort((a, b) => daysAway(a) - daysAway(b))[0];
      month = monthOf(!nearest || daysAway(nearest) === 0 ? date : date < nearest.start ? nearest.start : nearest.end);
      runAt = runs.indexOf(nearest);
      drawRuns();
      // Past scripts, newest first (today counts as past).
      const past = runs.flatMap((r) => r.days).filter((d) => d <= today);
      const ready = [...scriptsFor(id, past)].sort(([a], [b]) => b.localeCompare(a));
      fill(
        pastBox,
        h("h3", { class: "label", id: "go-to-past-title" }, "Past scripts"),
        ready.length
          ? h(
              "ul",
              { class: "go-to-past-list", "aria-labelledby": "go-to-past-title" },
              ready.map(([d, [title]]) =>
                h(
                  "li",
                  {},
                  h(
                    "button",
                    {
                      type: "button",
                      class: "go-to-past-item",
                      onclick: () => {
                        result = { classId: id, date: d };
                        dialog.close();
                      },
                    },
                    h("span", { class: "num" }, formatShort(d)),
                    ` · ${title}`,
                  ),
                ),
              ),
            )
          : h("p", { class: "muted small" }, "None yet for this class."),
      );
      draw();
    }
    // One button per stretch of meetings; the one shown is filled in.
    function drawRuns() {
      fill(
        runsBox,
        runs.length
          ? [
              ...runs.map((r, i) =>
                h("button", { type: "button", class: "small-button num go-to-run", "aria-pressed": String(i === runAt), onclick: () => showRun(i) }, formatRange(r.start, r.end)),
              ),
              runs.length > 1 ? h("span", { class: "muted small" }, keyed("{key:teach-prev-meeting} {key:teach-next-meeting} previous / next")) : null,
            ]
          : h("p", { class: "muted small" }, "No meetings found this school year. Class schedules are in Setup."),
      );
    }
    function showRun(i) {
      runAt = i;
      drawRuns();
      showMonth(monthOf(runs[i].start));
    }
    function showMonth(m) {
      month = m;
      draw();
    }
    function draw() {
      // Keep the focus on ‹ or › while turning months from the keyboard.
      const focused = document.activeElement?.closest(".cc-nav") ? document.activeElement.getAttribute("aria-label") : null;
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
          onPick: (d) => {
            result = { classId: id, date: d };
            dialog.close();
          },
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
        { class: "go-to-top", role: "group", "aria-labelledby": "go-to-class-label" },
        h("span", { id: "go-to-class-label", class: "label" }, "Class"),
        classButtons,
        active.size ? h("span", { class: "muted small" }, h("span", { class: "go-to-active-key", "aria-hidden": "true" }, "●"), " meeting now") : null,
        classes.length > 1 ? h("span", { class: "muted small" }, keyed("{key:teach-prev-class} {key:teach-next-class} previous / next")) : null,
      ),
      h("div", { class: "go-to-top" }, runsBox),
      h("div", { class: "go-to-body" }, calendarBox, pastBox),
      h("div", { class: "dialog-actions" }, cancel),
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
