// "Other days and past scripts" on Teach (opened by clicking the date):
// choose any class and any day it meets, past or future, on a small
// two-month calendar. Classes are buttons; the ones in their stretch of
// meetings now (this rotation, for example) are marked ● in the accent
// color, the rest ○. The class's stretches of meetings are buttons that
// turn the calendar to them, and its past scripts are listed newest
// first beside the calendar. Clicking a day or a script goes there.
//
//   const spot = await openGoToDay({ classes, schedule, classId, date, scriptsFor });
//     scriptsFor(classId, dates) -> Map(date -> [script title]), for the dots
//   // { classId, date }, or null if cancelled

import { h, fill } from "../../ui/dom.js";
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
          onclick: () => {
            id = c.id;
            for (const b of classButtons) b.setAttribute("aria-pressed", String(b === classButtons[classes.indexOf(c)]));
            showClass();
          },
        },
        h("span", { "aria-hidden": "true" }, active.has(c.id) ? "● " : "○ "),
        classLabel(c),
        active.has(c.id) ? h("span", { class: "visually-hidden" }, ", meeting now") : null,
      ),
    );
    const pastBox = h("div", { class: "go-to-past" });
    const runsBox = h("div", { class: "go-to-runs" });
    const calendarBox = h("div", {});

    // Starts the calendar at the class's stretch of meetings nearest the day on screen.
    function showClass() {
      runs = meetingRuns(id, schedule, from);
      const daysAway = (r) => (date < r.start ? Date.parse(r.start) - Date.parse(date) : date > r.end ? Date.parse(date) - Date.parse(r.end) : 0);
      const nearest = [...runs].sort((a, b) => daysAway(a) - daysAway(b))[0];
      month = monthOf(!nearest || daysAway(nearest) === 0 ? date : date < nearest.start ? nearest.start : nearest.end);
      fill(
        runsBox,
        runs.length
          ? runs.map((r) => h("button", { type: "button", class: "small-button num", onclick: () => showMonth(monthOf(r.start)) }, formatRange(r.start, r.end)))
          : h("p", { class: "muted small" }, "No meetings found this school year. Class schedules are in Setup."),
      );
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
      ),
      h("div", { class: "go-to-top" }, runsBox),
      h("div", { class: "go-to-body" }, calendarBox, pastBox),
      h("div", { class: "dialog-actions" }, cancel),
    );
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
